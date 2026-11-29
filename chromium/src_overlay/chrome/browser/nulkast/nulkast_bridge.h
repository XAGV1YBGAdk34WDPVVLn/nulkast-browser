// NulKast Browser — Thin C++ Bridge to Memory-Safe Rust Core (libnulkast_ffi)
// Zero custom C++ parsing of untrusted web inputs: all decisions happen in safe Rust.

#ifndef CHROME_BROWSER_NULKAST_NULKAST_BRIDGE_H_
#define CHROME_BROWSER_NULKAST_NULKAST_BRIDGE_H_

#include <optional>
#include <string>

namespace nulkast {

struct EvaluatedDecision {
  std::string action;          // "allow", "allow_cleaned_url", "block", "redirect_surrogate"
  std::string cleaned_url;
  std::string surrogate_mime;
  std::string surrogate_body;
  std::string reason_what;
  std::string reason_how;
  std::string reason_why;
};

// Calls memory-safe Rust `nk_evaluate_request()` and frees the returned C string safely.
std::optional<EvaluatedDecision> EvaluateRequest(
    const std::string& url,
    const std::string& page_host,
    const std::string& resource_type,
    const std::string& config_json);

// Returns default NulKast 5-module config JSON from Rust core.
std::string GetDefaultConfigJson();

}  // namespace nulkast

#endif  // CHROME_BROWSER_NULKAST_NULKAST_BRIDGE_H_
