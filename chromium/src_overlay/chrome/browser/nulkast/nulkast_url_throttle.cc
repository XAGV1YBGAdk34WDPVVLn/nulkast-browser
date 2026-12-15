// NulKast Browser — Chromium URLLoaderThrottle Calling Memory-Safe Rust Core

#include "chrome/browser/nulkast/nulkast_url_throttle.h"

#include <utility>

#include "base/base64.h"
#include "base/time/time.h"
#include "chrome/browser/nulkast/nulkast_bridge.h"
#include "net/base/net_errors.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/mojom/fetch_api.mojom-shared.h"
#include "third_party/blink/public/mojom/loader/resource_type.mojom-shared.h"
#include "url/gurl.h"

namespace nulkast {

namespace {

std::string ResourceTypeToString(int resource_type) {
  switch (static_cast<blink::mojom::ResourceType>(resource_type)) {
    case blink::mojom::ResourceType::kMainFrame:
    case blink::mojom::ResourceType::kSubFrame:
      return "document";
    case blink::mojom::ResourceType::kScript:
      return "script";
    case blink::mojom::ResourceType::kPing:
      return "ping";
    case blink::mojom::ResourceType::kCspReport:
      return "csp_report";
    case blink::mojom::ResourceType::kXhr:
      return "xhr";
    default:
      return "other";
  }
}

std::string CategoryForDecision(const EvaluatedDecision& d) {
  if (d.action == "redirect_surrogate") {
    return "fake_ad_surrogate";
  }
  if (d.action == "allow_cleaned_url") {
    return "url_scrubbed";
  }
  if (d.rule_id.rfind("anti-adblock:", 0) == 0) {
    return "anti_adblock_defused";
  }
  if (d.rule_id.rfind("ad-network:", 0) == 0) {
    return "ad_blocked";
  }
  if (d.rule_id == "shield:beacon-ping") {
    return "data_leak_blocked";
  }
  return "tracker_blocked";
}

}  // namespace

NulKastURLLoaderThrottle::NulKastURLLoaderThrottle(std::string page_host,
                                                   std::string config_json)
    : page_host_(std::move(page_host)),
      config_json_(std::move(config_json)) {}

NulKastURLLoaderThrottle::~NulKastURLLoaderThrottle() = default;

void NulKastURLLoaderThrottle::WillStartRequest(
    network::ResourceRequest* request,
    bool* defer) {
  if (!request || !request->url.SchemeIsHTTPOrHTTPS()) {
    return;
  }

  const std::string host =
      page_host_.empty() ? std::string(request->url.host()) : page_host_;
  const std::string rtype = ResourceTypeToString(request->resource_type);

  // Use zero-allocation fast-path when using the live cached profile config
  auto decision = config_json_.empty()
                      ? EvaluateRequestFast(request->url.spec(), host, rtype)
                      : EvaluateRequest(request->url.spec(), host, rtype,
                                        config_json_);
  if (!decision.has_value() || decision->action == "allow") {
    return;
  }

  const int64_t now_ms =
      base::Time::Now().InMillisecondsSinceUnixEpoch();
  const uint64_t est_bytes =
      decision->action == "block" ? 32768 : (decision->action == "redirect_surrogate" ? 24576 : 0);

  RecordProfileEvent(now_ms, host, CategoryForDecision(*decision),
                     decision->reason_what, decision->reason_how,
                     decision->reason_why, est_bytes);

  if (decision->action == "block") {
    delegate_->CancelWithError(net::ERR_BLOCKED_BY_CLIENT, "NulKastShield");
    return;
  }

  if (decision->action == "allow_cleaned_url" && !decision->cleaned_url.empty()) {
    GURL cleaned(decision->cleaned_url);
    if (cleaned.is_valid()) {
      request->url = cleaned;
    }
    return;
  }

  if (decision->action == "redirect_surrogate" &&
      !decision->surrogate_body.empty()) {
    // Serve synthetic 200 OK local surrogate with 0 network bytes sent.
    // Note: For strict script-src CSP pages without data:, the DocumentStart
    // UserScript Module 2A/2B simultaneously provides in-page SDK stubs & fetch/XHR faking.
    const std::string mime = decision->surrogate_mime.empty()
                                 ? "application/javascript"
                                 : decision->surrogate_mime;
    std::string encoded = base::Base64Encode(decision->surrogate_body);
    request->url = GURL("data:" + mime + ";base64," + encoded);
  }
}

}  // namespace nulkast
