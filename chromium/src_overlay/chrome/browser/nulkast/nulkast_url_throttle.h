// NulKast Browser — Chromium URLLoaderThrottle Calling Memory-Safe Rust Core
// Handles native network-level tracker blocking, 53-param URL scrubbing,
// bounce-redirect unwrapping, and synthetic 200 OK local fake-ad surrogates (0 bytes sent).

#ifndef CHROME_BROWSER_NULKAST_NULKAST_URL_THROTTLE_H_
#define CHROME_BROWSER_NULKAST_NULKAST_URL_THROTTLE_H_

#include <string>

#include "third_party/blink/public/common/loader/url_loader_throttle.h"

namespace nulkast {

class NulKastURLLoaderThrottle : public blink::URLLoaderThrottle {
 public:
  explicit NulKastURLLoaderThrottle(std::string page_host,
                                    std::string config_json = "");
  NulKastURLLoaderThrottle(const NulKastURLLoaderThrottle&) = delete;
  NulKastURLLoaderThrottle& operator=(const NulKastURLLoaderThrottle&) = delete;
  ~NulKastURLLoaderThrottle() override;

  // blink::URLLoaderThrottle:
  void WillStartRequest(network::ResourceRequest* request,
                        bool* defer) override;

 private:
  std::string page_host_;
  std::string config_json_;
};

}  // namespace nulkast

#endif  // CHROME_BROWSER_NULKAST_NULKAST_URL_THROTTLE_H_
