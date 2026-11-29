#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Global configuration for NulKast Browser's 5 independent toggleable modules.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct ModuleConfig {
    /// Module 1: Network Ad & Tracker Shield + URL param scrubbing
    pub shield_enabled: bool,
    pub strip_tracking_params: bool,
    pub block_beacons_and_pings: bool,

    /// Module 2: Toggleable Fake-Ad & Anti-Adblock Engine
    pub fake_ads_enabled: bool,
    pub fake_fetch_canaries: bool,
    pub spoof_bait_elements: bool,
    pub kill_adblock_overlays: bool,

    /// Module 3: Leak & Fingerprint Guard
    pub leak_guard_enabled: bool,
    pub block_webrtc_local_ip: bool,
    pub fingerprint_noise_enabled: bool,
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
    pub block_beacons_and_pings: bool,
    pub fake_ads_enabled: bool,
    pub fake_fetch_canaries: bool,
    pub spoof_bait_elements: bool,
    pub kill_adblock_overlays: bool,
    pub leak_guard_enabled: bool,
    pub block_webrtc_local_ip: bool,
    pub fingerprint_noise_enabled: bool,
    pub sanitize_referer_and_hints: bool,
    pub analytics_logging_enabled: bool,
}

/// First-party Google web app origins preserved inside the Google Vault container
/// so Gmail, Drive, Photos, Docs, Calendar, and YouTube work seamlessly with one login
/// while Google's ad/tracker domains remain blocked everywhere else.
pub const GOOGLE_VAULT_DOMAINS: &[&str] = &[
    "accounts.google.com",
    "mail.google.com",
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
            block_beacons_and_pings: true,

            fake_ads_enabled: true,
            fake_fetch_canaries: true,
            spoof_bait_elements: true,
            kill_adblock_overlays: true,

            leak_guard_enabled: true,
            block_webrtc_local_ip: true,
            fingerprint_noise_enabled: true,
            sanitize_referer_and_hints: true,

            google_vault_enabled: true,

            perf_optimizer_enabled: true,
            idle_tab_freeze_minutes: 10,
            disable_prefetch_prerender: true,
            block_autoplay_media: true,

            analytics_logging_enabled: true,
            analytics_max_events: 5000,

            site_overrides: BTreeMap::new(),
        }
    }
}

impl ModuleConfig {
    pub fn normalize_host(host: &str) -> String {
        host.trim()
            .trim_end_matches('.')
            .to_ascii_lowercase()
    }

    pub fn is_google_vault_host(host: &str) -> bool {
        let norm = Self::normalize_host(host);
        GOOGLE_VAULT_DOMAINS
            .iter()
            .any(|d| norm == *d || norm.ends_with(&format!(".{d}")))
    }

    /// Resolve effective policy for `host`, checking exact host match then parent domain match.
    pub fn resolve_for_host(&self, host: &str) -> EffectiveSitePolicy {
        let norm = Self::normalize_host(host);
        let is_google = self.google_vault_enabled && Self::is_google_vault_host(&norm);

        let override_match = self.find_override(&norm);
        let compat = override_match.map(|o| o.compat_mode).unwrap_or(false);

        if compat {
            return EffectiveSitePolicy {
                host: norm,
                is_google_vault_origin: is_google,
                compat_mode: true,
                shield_enabled: false,
                strip_tracking_params: false,
                block_beacons_and_pings: false,
                fake_ads_enabled: false,
                fake_fetch_canaries: false,
                spoof_bait_elements: false,
                kill_adblock_overlays: false,
                leak_guard_enabled: false,
                block_webrtc_local_ip: self.block_webrtc_local_ip,
                fingerprint_noise_enabled: false,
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
            leak_guard_enabled: leak_guard,
            block_webrtc_local_ip: leak_guard && self.block_webrtc_local_ip,
            fingerprint_noise_enabled: leak_guard
                && override_match
                    .and_then(|o| o.fingerprint_noise_enabled)
                    .unwrap_or(fp_default),
            sanitize_referer_and_hints: leak_guard && self.sanitize_referer_and_hints,
            analytics_logging_enabled: self.analytics_logging_enabled,
        }
    }

    fn find_override(&self, norm_host: &str) -> Option<&SiteOverride> {
        if let Some(exact) = self.site_overrides.get(norm_host) {
            return Some(exact);
        }
        let mut parts = norm_host.split('.');
        let _ = parts.next();
        let remainder: Vec<&str> = parts.collect();
        if remainder.len() >= 2 {
            let parent = remainder.join(".");
            if let Some(parent_ov) = self.site_overrides.get(&parent) {
                return Some(parent_ov);
            }
        }
        None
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
        let p = cfg.resolve_for_host("login.fragile-bank.example");
        assert!(p.compat_mode);
        assert!(!p.shield_enabled);
        assert!(!p.fake_ads_enabled);
        assert!(!p.fingerprint_noise_enabled);
    }
}
