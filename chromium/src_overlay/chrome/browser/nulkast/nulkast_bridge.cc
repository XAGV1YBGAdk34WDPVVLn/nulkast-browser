// NulKast Browser — Thin C++ Bridge to Memory-Safe Rust Core (libnulkast_ffi)

#include "chrome/browser/nulkast/nulkast_bridge.h"

#include <mutex>

#include "base/json/json_reader.h"
#include "base/values.h"
#include "third_party/nulkast/include/nulkast_core.h"

namespace nulkast {

namespace {

std::optional<EvaluatedDecision> ParseDecisionJson(char* raw) {
  if (!raw) {
    return std::nullopt;
  }
  std::string json_str(raw);
  nk_free_string(raw);

  auto parsed = base::JSONReader::ReadDict(
      json_str, base::JSON_PARSE_CHROMIUM_EXTENSIONS);
  if (!parsed.has_value()) {
    return std::nullopt;
  }

  EvaluatedDecision out;
  if (const std::string* s = parsed->FindString("action")) out.action = *s;
  if (const std::string* s = parsed->FindString("rule_id")) out.rule_id = *s;
  if (const std::string* s = parsed->FindString("cleaned_url")) out.cleaned_url = *s;
  if (const std::string* s = parsed->FindString("surrogate_mime")) out.surrogate_mime = *s;
  if (const std::string* s = parsed->FindString("surrogate_body")) out.surrogate_body = *s;
  if (const std::string* s = parsed->FindString("reason_what")) out.reason_what = *s;
  if (const std::string* s = parsed->FindString("reason_how")) out.reason_how = *s;
  if (const std::string* s = parsed->FindString("reason_why")) out.reason_why = *s;
  return out;
}

std::string ConsumeOwnedString(char* raw, const char* fallback) {
  if (!raw) {
    return fallback;
  }
  std::string out(raw);
  nk_free_string(raw);
  return out;
}

}  // namespace

std::optional<EvaluatedDecision> EvaluateRequest(
    const std::string& url,
    const std::string& page_host,
    const std::string& resource_type,
    const std::string& config_json) {
  const char* cfg_ptr = config_json.empty() ? nullptr : config_json.c_str();
  char* raw = nk_evaluate_request(url.c_str(), page_host.c_str(),
                                  resource_type.c_str(), cfg_ptr);
  return ParseDecisionJson(raw);
}

std::optional<EvaluatedDecision> EvaluateRequestFast(
    const std::string& url,
    const std::string& page_host,
    const std::string& resource_type) {
  char* raw = nk_evaluate_request_fast(url.c_str(), page_host.c_str(),
                                       resource_type.c_str());
  return ParseDecisionJson(raw);
}

bool EnsureProfileOpen(const std::string& db_path) {
  static std::once_flag open_once;
  static bool opened_ok = false;
  std::call_once(open_once, [&db_path]() {
    opened_ok = nk_profile_open(db_path.c_str()) == 1;
  });
  return opened_ok;
}

std::string GetDefaultConfigJson() {
  return ConsumeOwnedString(nk_default_config_json(), "{}");
}

std::string GetActiveConfigJson() {
  return ConsumeOwnedString(nk_get_config_json(), "{}");
}

bool SaveProfileConfigJson(const std::string& config_json) {
  return nk_profile_save_config_json(config_json.c_str()) == 1;
}

int64_t RecordProfileEvent(int64_t ts_ms,
                           const std::string& page_host,
                           const std::string& category,
                           const std::string& what,
                           const std::string& how,
                           const std::string& why,
                           uint64_t est_bytes_saved) {
  return nk_profile_record_event(ts_ms, page_host.c_str(), category.c_str(),
                                 what.c_str(), how.c_str(), why.c_str(),
                                 est_bytes_saved);
}

std::string GetProfileSummaryJson(size_t recent_limit) {
  return ConsumeOwnedString(
      nk_profile_summary_json(recent_limit),
      "{\"total_events\":0,\"total_bytes_saved\":0,\"by_site\":[],\"recent\":[]}");
}

bool ClearProfileEvents() {
  return nk_profile_clear_events() == 1;
}

}  // namespace nulkast
