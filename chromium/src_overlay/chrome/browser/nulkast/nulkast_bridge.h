// NulKast Browser — Thin C++ Bridge to Memory-Safe Rust Core (libnulkast_ffi)
// Zero custom C++ parsing of untrusted web inputs: all decisions happen in safe Rust.

#ifndef CHROME_BROWSER_NULKAST_NULKAST_BRIDGE_H_
#define CHROME_BROWSER_NULKAST_NULKAST_BRIDGE_H_

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>

namespace nulkast {

struct EvaluatedDecision {
  std::string action;          // "allow", "allow_cleaned_url", "block", "redirect_surrogate"
  std::string rule_id;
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

// Fast-path evaluator using cached runtime config; returns std::nullopt on Allow (zero JSON work).
std::optional<EvaluatedDecision> EvaluateRequestFast(
    const std::string& url,
    const std::string& page_host,
    const std::string& resource_type);

// Embedded SQLite WAL profile store + live config bridge (zero external server).
bool EnsureProfileOpen(const std::string& db_path);
std::string GetDefaultConfigJson();
std::string GetActiveConfigJson();
bool SaveProfileConfigJson(const std::string& config_json);
int64_t RecordProfileEvent(int64_t ts_ms,
                           const std::string& page_host,
                           const std::string& category,
                           const std::string& what,
                           const std::string& how,
                           const std::string& why,
                           uint64_t est_bytes_saved);
std::string GetProfileSummaryJson(size_t recent_limit = 100);
bool ClearProfileEvents();

}  // namespace nulkast

#endif  // CHROME_BROWSER_NULKAST_NULKAST_BRIDGE_H_
