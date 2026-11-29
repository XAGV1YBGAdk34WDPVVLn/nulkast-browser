// NulKast Browser — Single-Host Internal WebUI Controller (`chrome://nulkast`)

#include "chrome/browser/nulkast/nulkast_ui.h"

#include "base/functional/bind.h"
#include "base/memory/ref_counted_memory.h"
#include "chrome/browser/nulkast/nulkast_hub_embedded.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_ui.h"
#include "content/public/browser/web_ui_data_source.h"
#include "services/network/public/mojom/content_security_policy.mojom.h"

namespace nulkast {

namespace {

bool ShouldHandleNulKastRequest(const std::string& /*path*/) {
  return true;
}

void HandleNulKastRequest(
    const std::string& /*path*/,
    content::WebUIDataSource::GotDataCallback callback) {
  auto bytes = base::MakeRefCounted<base::RefCountedString>(
      std::string(kNulKastHubHtml));
  std::move(callback).Run(std::move(bytes));
}

}  // namespace

NulKastUI::NulKastUI(content::WebUI* web_ui) : content::WebUIController(web_ui) {
  content::WebUIDataSource* source = content::WebUIDataSource::CreateAndAdd(
      web_ui->GetWebContents()->GetBrowserContext(), kChromeUINulKastHost);

  // Strict zero-CDN, zero-outbound CSP for chrome://nulkast
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::DefaultSrc, "default-src 'self';");
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::ScriptSrc,
      "script-src 'self' 'unsafe-inline';");
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::ConnectSrc, "connect-src 'none';");
  source->OverrideContentSecurityPolicy(
      network::mojom::CSPDirectiveName::StyleSrc,
      "style-src 'self' 'unsafe-inline';");

  // Serve the single-file zero-CDN Hub for chrome://nulkast and all sub-routes
  source->SetRequestFilter(base::BindRepeating(&ShouldHandleNulKastRequest),
                           base::BindRepeating(&HandleNulKastRequest));
}

NulKastUI::~NulKastUI() = default;

}  // namespace nulkast
