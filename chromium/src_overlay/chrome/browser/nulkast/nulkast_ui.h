// NulKast Browser — Single-Host Internal WebUI Controller (`chrome://nulkast`)
// Routes `/`, `/config`, `/analytics`, `/surrogates`, and any future pluggable view
// without needing additional Chromium C++ WebUI host registrations.

#ifndef CHROME_BROWSER_NULKAST_NULKAST_UI_H_
#define CHROME_BROWSER_NULKAST_NULKAST_UI_H_

#include "content/public/browser/web_ui_controller.h"
#include "content/public/browser/webui_config.h"
#include "content/public/common/url_constants.h"

namespace nulkast {

inline constexpr char kChromeUINulKastHost[] = "nulkast";
inline constexpr char kChromeUINulKastURL[] = "chrome://nulkast/";

class NulKastUI : public content::WebUIController {
 public:
  explicit NulKastUI(content::WebUI* web_ui);
  NulKastUI(const NulKastUI&) = delete;
  NulKastUI& operator=(const NulKastUI&) = delete;
  ~NulKastUI() override;
};

class NulKastUIConfig : public content::DefaultWebUIConfig<NulKastUI> {
 public:
  NulKastUIConfig()
      : DefaultWebUIConfig(content::kChromeUIScheme, kChromeUINulKastHost) {}
};

}  // namespace nulkast

#endif  // CHROME_BROWSER_NULKAST_NULKAST_UI_H_
