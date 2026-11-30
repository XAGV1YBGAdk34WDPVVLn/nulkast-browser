// NulKast Browser — No-op stubs for upstream Chromium 153 Android Safe Browsing
// symbols that remain referenced when safe_browsing_mode = 0.
// Guarded so this file compiles to empty whenever SAFE_BROWSING_AVAILABLE is on.

#include <cstdint>
#include <string>

#include "components/safe_browsing/buildflags.h"

#if !BUILDFLAG(SAFE_BROWSING_AVAILABLE)

class GURL;
class Profile;

namespace base {
class FilePath;
}  // namespace base

namespace content {
class BrowserContext;
}  // namespace content

namespace ui {
class WindowAndroid;
class ModalDialogWrapper {
 public:
  enum class DismissalCause : int;
};
}  // namespace ui

class ChromePasswordReuseDetectionManagerClient {
 public:
  static const int kUserDataKey;
};
const int ChromePasswordReuseDetectionManagerClient::kUserDataKey = 0;

namespace component_updater {
class ComponentUpdateService;
void RegisterRealTimeUrlChecksAllowlistComponent(ComponentUpdateService*) {}
}  // namespace component_updater

namespace safe_browsing {

enum class SettingsAccessPoint : int;
enum class SuspiciousSiteWarningUserInteraction : int;
class SafeBrowsingNavigationObserverManager;

class PasswordReuseControllerAndroid {
 public:
  void ShowCheckPasswords();
  void IgnoreDialog();
  void CloseDialog();
};
void PasswordReuseControllerAndroid::ShowCheckPasswords() {}
void PasswordReuseControllerAndroid::IgnoreDialog() {}
void PasswordReuseControllerAndroid::CloseDialog() {}

class SuspiciousSiteControllerAndroid {
 public:
  static const int kUserDataKey;
  void CloseDialog(ui::ModalDialogWrapper::DismissalCause);
  void OnContinueButtonClicked();
  void HandleBackNavigation(SuspiciousSiteWarningUserInteraction);
  void OnHelpCenterLinkClicked();
};
const int SuspiciousSiteControllerAndroid::kUserDataKey = 0;
void SuspiciousSiteControllerAndroid::CloseDialog(
    ui::ModalDialogWrapper::DismissalCause) {}
void SuspiciousSiteControllerAndroid::OnContinueButtonClicked() {}
void SuspiciousSiteControllerAndroid::HandleBackNavigation(
    SuspiciousSiteWarningUserInteraction) {}
void SuspiciousSiteControllerAndroid::OnHelpCenterLinkClicked() {}

class FileTypePolicies {
 public:
  static FileTypePolicies* GetInstance();
  int64_t UmaValueForFile(const base::FilePath&) const;
};
FileTypePolicies* FileTypePolicies::GetInstance() {
  static FileTypePolicies instance;
  return &instance;
}
int64_t FileTypePolicies::UmaValueForFile(const base::FilePath&) const {
  return 0;
}

class NotificationContentDetectionUkmUtil {
 public:
  static void RecordSuspiciousNotificationInteractionUkm(int,
                                                         const GURL&,
                                                         std::string,
                                                         Profile*);
};
void NotificationContentDetectionUkmUtil::
    RecordSuspiciousNotificationInteractionUkm(int,
                                               const GURL&,
                                               std::string,
                                               Profile*) {}

class SafeBrowsingNavigationObserverManagerFactory {
 public:
  static SafeBrowsingNavigationObserverManager* GetForBrowserContext(
      content::BrowserContext*);
};
SafeBrowsingNavigationObserverManager*
SafeBrowsingNavigationObserverManagerFactory::GetForBrowserContext(
    content::BrowserContext*) {
  return nullptr;
}

void ShowSafeBrowsingSettings(ui::WindowAndroid*, SettingsAccessPoint) {}
void ShowAdvancedProtectionSettings(ui::WindowAndroid*) {}

}  // namespace safe_browsing

#endif  // !BUILDFLAG(SAFE_BROWSING_AVAILABLE)
