#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Automatic Cookie-Consent Banner handling mode (global default + per-site override).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum CookieConsentMode {
    /// Default ("NO"): reject all non-essential cookies and send Global Privacy Control (GPC)
    #[default]
    RejectAll,
    /// "MINIMUM": accept only strictly necessary / essential cookies
    Minimum,
    /// "FULL": accept all cookies automatically (useful as a per-site override for sites that require cookies)
    AcceptAll,
    /// "OFF": do not auto-handle cookie consent banners
    Off,
}

/// Global configuration for NulKast Browser's 5 independent toggleable modules.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ModuleConfig {
    /// Module 1: Network Ad & Tracker Shield + URL param scrubbing + redirect unwrapping
    pub shield_enabled: bool,
    pub strip_tracking_params: bool,
    pub unwrap_tracking_redirects: bool,
    pub block_beacons_and_pings: bool,

    /// Module 2: Toggleable Fake-Ad & Anti-Adblock Engine
    pub fake_ads_enabled: bool,
    pub fake_fetch_canaries: bool,
    pub spoof_bait_elements: bool,
    pub kill_adblock_overlays: bool,

    /// Auto Cookie-Consent Banner handler (default: RejectAll / "NO")
    #[serde(default)]
    pub cookie_consent_mode: CookieConsentMode,

    /// Module 3: Leak & Fingerprint Guard (Layered Onion Defense — Blend In, Don't Stand Out)
    pub leak_guard_enabled: bool,
    pub block_webrtc_local_ip: bool,
    pub fingerprint_noise_enabled: bool,
    pub farble_per_site_seed: bool,
    pub bucket_hardware_profile: bool,
    pub coarsen_perf_timers: bool,
    pub sanitize_referer_and_hints: bool,

    /// Module 4: Site Profiles & Google Vault (single web login for Drive/Photos/Gmail/YouTube, zero Chrome Sync)
    pub google_vault_enabled: bool,

    /// Module 5: Bloat, RAM & CPU Optimizer
    pub perf_optimizer_enabled: bool,
    pub idle_tab_freeze_minutes: u32,
    pub disable_prefetch_prerender: bool,
    pub block_autoplay_media: bool,

    /// Built-in chrome://nulkast/analytics local profile logging
    pub analytics_logging_enabled: bool,
    pub analytics_max_events: usize,

    /// Per-domain surgical overrides (e.g. turning off fake_ads or shield for a fragile site)
    #[serde(default)]
    pub site_overrides: BTreeMap<String, SiteOverride>,

    /// Optional user-supplied Adblock Plus / EasyList rules (`||domain^`, `@@||allow^`)
    #[serde(default)]
    pub custom_filter_rules: Vec<String>,
}

/// Optional per-domain overrides; `None` inherits the global setting.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct SiteOverride {
    /// 1-click "Clean Compatibility Mode" (disables shield, fake-ads, and fingerprint noise for this domain)
    #[serde(default)]
    pub compat_mode: bool,
    pub shield_enabled: Option<bool>,
    pub fake_ads_enabled: Option<bool>,
    pub fake_fetch_canaries: Option<bool>,
    pub spoof_bait_elements: Option<bool>,
    pub kill_adblock_overlays: Option<bool>,
    pub leak_guard_enabled: Option<bool>,
    pub fingerprint_noise_enabled: Option<bool>,
    pub cookie_consent_mode: Option<CookieConsentMode>,
    pub note: Option<String>,
}

/// Resolved effective policy for a specific hostname.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EffectiveSitePolicy {
    pub host: String,
    pub is_google_vault_origin: bool,
    pub compat_mode: bool,
    pub shield_enabled: bool,
    pub strip_tracking_params: bool,
    pub unwrap_tracking_redirects: bool,
    pub block_beacons_and_pings: bool,
    pub fake_ads_enabled: bool,
    pub fake_fetch_canaries: bool,
    pub spoof_bait_elements: bool,
    pub kill_adblock_overlays: bool,
    pub cookie_consent_mode: CookieConsentMode,
    pub leak_guard_enabled: bool,
    pub block_webrtc_local_ip: bool,
    pub fingerprint_noise_enabled: bool,
    pub farble_per_site_seed: bool,
    pub bucket_hardware_profile: bool,
    pub coarsen_perf_timers: bool,
    pub sanitize_referer_and_hints: bool,
    pub analytics_logging_enabled: bool,
}

/// First-party Google web app origins preserved inside the Google Vault container
/// so Gmail, Drive, Photos, Docs, Calendar, and YouTube work seamlessly with one login
/// while Google's ad/tracker domains remain blocked everywhere else.
pub const GOOGLE_VAULT_DOMAINS: &[&str] = &[
    "accounts.google.com",
    "mail.google.com",
    "chat.google.com",
    "ogs.google.com",
    "drive.google.com",
    "photos.google.com",
    "docs.google.com",
    "sheets.google.com",
    "slides.google.com",
    "calendar.google.com",
    "contacts.google.com",
    "keep.google.com",
    "meet.google.com",
    "youtube.com",
    "www.youtube.com",
    "music.youtube.com",
    "studio.youtube.com",
    "myaccount.google.com",
];

impl Default for ModuleConfig {
    fn default() -> Self {
        Self {
            shield_enabled: true,
            strip_tracking_params: true,
            unwrap_tracking_redirects: true,
            block_beacons_and_pings: true,

            fake_ads_enabled: true,
            fake_fetch_canaries: true,
            spoof_bait_elements: true,
            kill_adblock_overlays: true,
            cookie_consent_mode: CookieConsentMode::RejectAll,

            leak_guard_enabled: true,
            block_webrtc_local_ip: true,
            fingerprint_noise_enabled: true,
            farble_per_site_seed: true,
            bucket_hardware_profile: true,
            coarsen_perf_timers: true,
            sanitize_referer_and_hints: true,

            google_vault_enabled: true,

            perf_optimizer_enabled: true,
            idle_tab_freeze_minutes: 10,
            disable_prefetch_prerender: true,
            block_autoplay_media: true,

            analytics_logging_enabled: true,
            analytics_max_events: 5000,

            site_overrides: BTreeMap::new(),
            custom_filter_rules: Vec::new(),
        }
    }
}

impl ModuleConfig {
    pub fn normalize_host(host: &str) -> String {
        host.trim()
            .trim_end_matches('.')
            .to_ascii_lowercase()
    }

    /// Zero-allocation check whether `host` belongs to a preserved Google Vault web app domain.
    pub fn is_google_vault_host(host: &str) -> bool {
        let norm = Self::normalize_host(host);
        Self::is_google_vault_host_normalized(&norm)
    }

    fn is_google_vault_host_normalized(norm: &str) -> bool {
        GOOGLE_VAULT_DOMAINS.iter().any(|d| {
            norm == *d
                || (norm.len() > d.len()
                    && norm.ends_with(d)
                    && norm.as_bytes()[norm.len() - d.len() - 1] == b'.')
        })
    }

    /// Resolve effective policy for `host`, checking exact host match then walking parent domains.
    pub fn resolve_for_host(&self, host: &str) -> EffectiveSitePolicy {
        let norm = Self::normalize_host(host);
        let is_google = self.google_vault_enabled && Self::is_google_vault_host_normalized(&norm);

        let override_match = self.find_override(&norm);
        let compat = override_match.map(|o| o.compat_mode).unwrap_or(false);

        if compat {
            return EffectiveSitePolicy {
                host: norm,
                is_google_vault_origin: is_google,
                compat_mode: true,
                shield_enabled: false,
                strip_tracking_params: false,
                unwrap_tracking_redirects: false,
                block_beacons_and_pings: false,
                fake_ads_enabled: false,
                fake_fetch_canaries: false,
                spoof_bait_elements: false,
                kill_adblock_overlays: false,
                cookie_consent_mode: override_match
                    .and_then(|o| o.cookie_consent_mode)
                    .unwrap_or(CookieConsentMode::Off),
                leak_guard_enabled: false,
                block_webrtc_local_ip: self.block_webrtc_local_ip,
                fingerprint_noise_enabled: false,
                farble_per_site_seed: false,
                bucket_hardware_profile: false,
                coarsen_perf_timers: false,
                sanitize_referer_and_hints: false,
                analytics_logging_enabled: self.analytics_logging_enabled,
            };
        }

        let shield = override_match
            .and_then(|o| o.shield_enabled)
            .unwrap_or(self.shield_enabled);
        let fake_ads = override_match
            .and_then(|o| o.fake_ads_enabled)
            .unwrap_or(self.fake_ads_enabled);
        let leak_guard = override_match
            .and_then(|o| o.leak_guard_enabled)
            .unwrap_or(self.leak_guard_enabled);

        // Inside Google Vault login flows, avoid noisy fingerprint perturbations that can trigger extra challenges
        let fp_default = if is_google {
            false
        } else {
            self.fingerprint_noise_enabled
        };

        EffectiveSitePolicy {
            host: norm,
            is_google_vault_origin: is_google,
            compat_mode: false,
            shield_enabled: shield,
            strip_tracking_params: shield && self.strip_tracking_params,
            unwrap_tracking_redirects: shield && self.unwrap_tracking_redirects,
            block_beacons_and_pings: shield && self.block_beacons_and_pings,
            fake_ads_enabled: fake_ads,
            fake_fetch_canaries: fake_ads
                && override_match
                    .and_then(|o| o.fake_fetch_canaries)
                    .unwrap_or(self.fake_fetch_canaries),
            spoof_bait_elements: fake_ads
                && override_match
                    .and_then(|o| o.spoof_bait_elements)
                    .unwrap_or(self.spoof_bait_elements),
            kill_adblock_overlays: fake_ads
                && override_match
                    .and_then(|o| o.kill_adblock_overlays)
                    .unwrap_or(self.kill_adblock_overlays),
            cookie_consent_mode: override_match
                .and_then(|o| o.cookie_consent_mode)
                .unwrap_or(self.cookie_consent_mode),
            leak_guard_enabled: leak_guard,
            block_webrtc_local_ip: leak_guard && self.block_webrtc_local_ip,
            fingerprint_noise_enabled: leak_guard
                && override_match
                    .and_then(|o| o.fingerprint_noise_enabled)
                    .unwrap_or(fp_default),
            farble_per_site_seed: leak_guard && !is_google && self.farble_per_site_seed,
            bucket_hardware_profile: leak_guard && self.bucket_hardware_profile,
            coarsen_perf_timers: leak_guard && self.coarsen_perf_timers,
            sanitize_referer_and_hints: leak_guard && self.sanitize_referer_and_hints,
            analytics_logging_enabled: self.analytics_logging_enabled,
        }
    }

    fn find_override(&self, norm_host: &str) -> Option<&SiteOverride> {
        if self.site_overrides.is_empty() {
            return None;
        }
        let mut slice = norm_host;
        loop {
            if let Some(ov) = self.site_overrides.get(slice) {
                return Some(ov);
            }
            let dot = slice.find('.')?;
            let next = &slice[dot + 1..];
            if !next.contains('.') {
                return None;
            }
            slice = next;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn google_vault_preserves_login_and_relaxes_fp_noise() {
        let cfg = ModuleConfig::default();
        let drive = cfg.resolve_for_host("drive.google.com");
        assert!(drive.is_google_vault_origin);
        assert!(drive.shield_enabled);
        assert!(!drive.fingerprint_noise_enabled);

        let chat = cfg.resolve_for_host("chat.google.com");
        assert!(chat.is_google_vault_origin);
        assert!(chat.shield_enabled);
        assert!(!chat.fingerprint_noise_enabled);

        let news = cfg.resolve_for_host("example-news.com");
        assert!(!news.is_google_vault_origin);
        assert!(news.fake_ads_enabled);
        assert!(news.fingerprint_noise_enabled);
    }

    #[test]
    fn per_site_override_disables_fake_ads_cleanly() {
        let mut cfg = ModuleConfig::default();
        cfg.site_overrides.insert(
            "fragile-bank.example".to_string(),
            SiteOverride {
                compat_mode: true,
                ..Default::default()
            },
        );
        let p = cfg.resolve_for_host("deep.login.fragile-bank.example");
        assert!(p.compat_mode);
        assert!(!p.shield_enabled);
        assert!(!p.fake_ads_enabled);
        assert!(!p.fingerprint_noise_enabled);
    }
}
