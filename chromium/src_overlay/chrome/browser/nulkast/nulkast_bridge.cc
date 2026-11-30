// NulKast Browser — Thin C++ Bridge to Memory-Safe Rust Core (libnulkast_ffi)

#include "chrome/browser/nulkast/nulkast_bridge.h"

#include "base/json/json_reader.h"
#include "base/values.h"
#include "third_party/nulkast/include/nulkast_core.h"

namespace nulkast {

std::optional<EvaluatedDecision> EvaluateRequest(
    const std::string& url,
    const std::string& page_host,
    const std::string& resource_type,
    const std::string& config_json) {
  const char* cfg_ptr = config_json.empty() ? nullptr : config_json.c_str();
  char* raw = nk_evaluate_request(url.c_str(), page_host.c_str(),
                                  resource_type.c_str(), cfg_ptr);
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
  if (const std::string* s = parsed->FindString("cleaned_url")) out.cleaned_url = *s;
  if (const std::string* s = parsed->FindString("surrogate_mime")) out.surrogate_mime = *s;
  if (const std::string* s = parsed->FindString("surrogate_body")) out.surrogate_body = *s;
  if (const std::string* s = parsed->FindString("reason_what")) out.reason_what = *s;
  if (const std::string* s = parsed->FindString("reason_how")) out.reason_how = *s;
  if (const std::string* s = parsed->FindString("reason_why")) out.reason_why = *s;
  return out;
}

std::string GetDefaultConfigJson() {
  char* raw = nk_default_config_json();
  if (!raw) {
    return "{}";
  }
  std::string out(raw);
  nk_free_string(raw);
  return out;
}

}  // namespace nulkast
