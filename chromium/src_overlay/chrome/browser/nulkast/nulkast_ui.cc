// NulKast Browser — Single-Host Internal WebUI Controller (`chrome://nulkast`)
// Bridges chrome://nulkast directly to the embedded Rust SQLite WAL profile store
// via Chromium WebUIMessageHandler (zero external HTTP daemon).

#include "chrome/browser/nulkast/nulkast_ui.h"

#include <memory>
#include <string>
#include <utility>

#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/memory/ref_counted_memory.h"
#include "base/values.h"
#include "chrome/browser/nulkast/nulkast_bridge.h"
#include "chrome/browser/nulkast/nulkast_hub_embedded.h"
#include "content/public/browser/browser_context.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_ui.h"
#include "content/public/browser/web_ui_data_source.h"
#include "content/public/browser/web_ui_message_handler.h"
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

class NulKastMessageHandler : public content::WebUIMessageHandler {
 public:
  NulKastMessageHandler() = default;
  ~NulKastMessageHandler() override = default;

  void RegisterMessages() override {
    web_ui()->RegisterMessageCallback(
        "nulkastGetConfig",
        base::BindRepeating(&NulKastMessageHandler::HandleGetConfig,
                            base::Unretained(this)));
    web_ui()->RegisterMessageCallback(
        "nulkastSetConfig",
        base::BindRepeating(&NulKastMessageHandler::HandleSetConfig,
                            base::Unretained(this)));
    web_ui()->RegisterMessageCallback(
        "nulkastGetSummary",
        base::BindRepeating(&NulKastMessageHandler::HandleGetSummary,
                            base::Unretained(this)));
    web_ui()->RegisterMessageCallback(
        "nulkastClearEvents",
        base::BindRepeating(&NulKastMessageHandler::HandleClearEvents,
                            base::Unretained(this)));
  }

 private:
  void HandleGetConfig(const base::Value::List& args) {
    AllowJavascript();
    if (args.empty() || !args[0].is_string()) {
      return;
    }
    const std::string& callback_id = args[0].GetString();
    auto parsed = base::JSONReader::Read(GetActiveConfigJson(),
                                         base::JSON_PARSE_CHROMIUM_EXTENSIONS);
    ResolveJavascriptCallback(
        base::Value(callback_id),
        parsed.has_value() ? std::move(*parsed) : base::Value(base::Value::Type::DICT));
  }

  void HandleSetConfig(const base::Value::List& args) {
    AllowJavascript();
    if (args.size() < 2 || !args[0].is_string()) {
      return;
    }
    const std::string& callback_id = args[0].GetString();
    std::string serialized;
    bool ok = false;
    if (base::JSONWriter::Write(args[1], &serialized)) {
      ok = SaveProfileConfigJson(serialized);
    }
    ResolveJavascriptCallback(base::Value(callback_id), base::Value(ok));
  }

  void HandleGetSummary(const base::Value::List& args) {
    AllowJavascript();
    if (args.empty() || !args[0].is_string()) {
      return;
    }
    const std::string& callback_id = args[0].GetString();
    size_t limit = 150;
    if (args.size() >= 2 && args[1].is_int() && args[1].GetInt() > 0) {
      limit = static_cast<size_t>(args[1].GetInt());
    }
    auto parsed = base::JSONReader::Read(GetProfileSummaryJson(limit),
                                         base::JSON_PARSE_CHROMIUM_EXTENSIONS);
    ResolveJavascriptCallback(
        base::Value(callback_id),
        parsed.has_value() ? std::move(*parsed) : base::Value(base::Value::Type::DICT));
  }

  void HandleClearEvents(const base::Value::List& args) {
    AllowJavascript();
    if (args.empty() || !args[0].is_string()) {
      return;
    }
    const std::string& callback_id = args[0].GetString();
    ResolveJavascriptCallback(base::Value(callback_id),
                              base::Value(ClearProfileEvents()));
  }
};

}  // namespace

NulKastUI::NulKastUI(content::WebUI* web_ui) : content::WebUIController(web_ui) {
  content::BrowserContext* browser_context =
      web_ui->GetWebContents()->GetBrowserContext();

  // Open the embedded SQLite WAL profile store inside the active Chromium profile directory
  base::FilePath db_path =
      browser_context->GetPath().AppendASCII("NulKastProfile.db");
  EnsureProfileOpen(db_path.AsUTF8Unsafe());

  web_ui->AddMessageHandler(std::make_unique<NulKastMessageHandler>());

  content::WebUIDataSource* source = content::WebUIDataSource::CreateAndAdd(
      browser_context, kChromeUINulKastHost);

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
