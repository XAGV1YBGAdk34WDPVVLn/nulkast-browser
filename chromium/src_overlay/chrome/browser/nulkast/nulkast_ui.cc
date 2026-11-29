// NulKast Browser — Single-Host Internal WebUI Controller (`chrome://nulkast`)

#include "chrome/browser/nulkast/nulkast_ui.h"

#include "content/public/browser/browser_context.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_ui.h"
#include "content/public/browser/web_ui_data_source.h"
#include "services/network/public/mojom/content_security_policy.mojom.h"

namespace nulkast {

NulKastUI::NulKastUI(content::WebUI* web_ui) : content::WebUIController(web_ui) {
  content::WebUIDataSource* source = content::WebUIDataSource::CreateAndAdd(
      web_ui->GetWebContents()->GetBrowserContext(), kChromeUINulKastHost);

  // Strict zero-CDN, zero-outbound CSP for chrome://nulkast
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::DefaultSrc, "default-src 'self';");
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::ScriptSrc, "script-src 'self';");
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::ConnectSrc, "connect-src 'none';");
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::StyleSrc, "style-src 'self' 'unsafe-inline';");

  // Single-host SPA fallback: chrome://nulkast/config, /analytics, /surrogates all resolve cleanly
  source->SetDefaultResource(0);  // Bound to IDR_NULKAST_HUB_HTML in pak resource map
}

NulKastUI::~NulKastUI() = default;

}  // namespace nulkast
