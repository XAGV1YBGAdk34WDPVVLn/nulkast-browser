// NulKast Browser — Chromium URLLoaderThrottle Calling Memory-Safe Rust Core

#include "chrome/browser/nulkast/nulkast_url_throttle.h"

#include <utility>

#include "base/base64.h"
#include "chrome/browser/nulkast/nulkast_bridge.h"
#include "net/base/net_errors.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/mojom/fetch_api.mojom-shared.h"
#include "url/gurl.h"

namespace nulkast {

namespace {

std::string ResourceTypeToString(int resource_type) {
  // Matches blink::mojom::ResourceType integer values without heavy header coupling
  switch (resource_type) {
    case 0:
      return "document";
    case 3:
      return "script";
    case 11:
      return "ping";
    case 15:
      return "csp_report";
    default:
      return "other";
  }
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
  auto decision = EvaluateRequest(request->url.spec(), host,
                                  ResourceTypeToString(request->resource_type),
                                  config_json_);
  if (!decision.has_value()) {
    return;
  }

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
    // Serve synthetic 200 OK local surrogate directly via data: URL (0 bytes sent to network)
    const std::string mime = decision->surrogate_mime.empty()
                                 ? "application/javascript"
                                 : decision->surrogate_mime;
    std::string encoded = base::Base64Encode(decision->surrogate_body);
    request->url = GURL("data:" + mime + ";base64," + encoded);
  }
}

}  // namespace nulkast
