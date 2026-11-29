#![forbid(unsafe_code)]

use crate::config::ModuleConfig;
use crate::surrogates::SurrogateRegistry;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RequestContext {
    pub url: String,
    pub page_host: String,
    pub resource_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DecisionAction {
    Allow,
    AllowCleanedUrl,
    Block,
    RedirectSurrogate,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShieldDecision {
    pub action: DecisionAction,
    pub rule_id: Option<String>,
    pub cleaned_url: Option<String>,
    pub surrogate_id: Option<String>,
    pub surrogate_mime: Option<String>,
    pub surrogate_body: Option<String>,
    pub reason_what: String,
    pub reason_how: String,
    pub reason_why: String,
}

/// Core ad, tracker, session-replay, and anti-adblock vendor domains.
pub const BLOCKED_AD_DOMAINS: &[&str] = &[
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "adservice.google.com",
    "pagead2.googlesyndication.com",
    "tpc.googlesyndication.com",
    "securepubads.g.doubleclick.net",
    "imasdk.googleapis.com",
    "amazon-adsystem.com",
    "adnxs.com",
    "criteo.com",
    "criteo.net",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "casalemedia.com",
    "taboola.com",
    "outbrain.com",
    "revcontent.com",
    "mgid.com",
    "popads.net",
    "propellerads.com",
    "adsrvr.org",
    "moatads.com",
    "media.net",
    "bidswitch.net",
    "indexww.com",
    "3lift.com",
    "sharethrough.com",
    "yieldmo.com",
];

pub const BLOCKED_TRACKER_DOMAINS: &[&str] = &[
    "google-analytics.com",
    "googletagmanager.com",
    "analytics.google.com",
    "connect.facebook.net",
    "pixel.facebook.com",
    "hotjar.com",
    "static.hotjar.com",
    "fullstory.com",
    "clarity.ms",
    "mouseflow.com",
    "logrocket.com",
    "adobedtm.com",
    "omtrdc.net",
    "demdex.net",
    "scorecardresearch.com",
    "quantserve.com",
    "segment.io",
    "mixpanel.com",
    "amplitude.com",
    "newrelic.com",
    "nr-data.net",
    "bat.bing.com",
    "analytics.tiktok.com",
    "tr.snapchat.com",
    "ct.pinterest.com",
];

pub const BLOCKED_ANTI_ADBLOCK_DOMAINS: &[&str] = &[
    "getadmiral.com",
    "fundingchoicesmessages.google.com",
    "blockthrough.com",
    "pagefair.com",
    "adrecover.com",
    "chalkdream.com",
    "succeedscene.com",
    "detectadblock.com",
];

/// 53+ tracking & attribution query parameters stripped inline before requests leave the browser.
pub const TRACKING_QUERY_PARAMS: &[&str] = &[
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "utm_id",
    "utm_source_platform",
    "utm_creative_format",
    "utm_marketing_tactic",
    "fbclid",
    "gclid",
    "gclsrc",
    "dclid",
    "gbraid",
    "wbraid",
    "msclkid",
    "twclid",
    "ttclid",
    "igshid",
    "igsh",
    "si",
    "srsltid",
    "irclickid",
    "cjevent",
    "epik",
    "rdt_cid",
    "sccid",
    "mc_eid",
    "mc_cid",
    "_ga",
    "_gl",
    "_hsenc",
    "_hsmi",
    "hsCtaTracking",
    "mkt_tok",
    "yclid",
    "oly_anon_id",
    "oly_enc_id",
    "vero_id",
    "wickedid",
    "s_cid",
    "rb_clickid",
    "spm",
    "ref_src",
    "ref_url",
    "feature",
    "pp",
    "ved",
    "ei",
    "oq",
    "gs_lcrp",
    "sca_esv",
    "sxsrf",
];

pub struct ShieldEngine {
    ad_domains: HashSet<String>,
    tracker_domains: HashSet<String>,
    anti_adblock_domains: HashSet<String>,
    tracking_params: HashSet<String>,
    surrogates: SurrogateRegistry,
}

impl Default for ShieldEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl ShieldEngine {
    pub fn new() -> Self {
        Self {
            ad_domains: BLOCKED_AD_DOMAINS.iter().map(|s| s.to_string()).collect(),
            tracker_domains: BLOCKED_TRACKER_DOMAINS
                .iter()
                .map(|s| s.to_string())
                .collect(),
            anti_adblock_domains: BLOCKED_ANTI_ADBLOCK_DOMAINS
                .iter()
                .map(|s| s.to_string())
                .collect(),
            tracking_params: TRACKING_QUERY_PARAMS
                .iter()
                .map(|s| s.to_ascii_lowercase())
                .collect(),
            surrogates: SurrogateRegistry::default(),
        }
    }

    pub fn surrogates(&self) -> &SurrogateRegistry {
        &self.surrogates
    }

    /// Evaluate a network request against active global + per-site policies.
    pub fn evaluate(&self, ctx: &RequestContext, cfg: &ModuleConfig) -> ShieldDecision {
        let policy = cfg.resolve_for_host(&ctx.page_host);

        if !policy.shield_enabled && !policy.fake_ads_enabled {
            return ShieldDecision {
                action: DecisionAction::Allow,
                rule_id: None,
                cleaned_url: None,
                surrogate_id: None,
                surrogate_mime: None,
                surrogate_body: None,
                reason_what: format!("Allowed {}", ctx.url),
                reason_how: "Bypassed by per-site or global override".to_string(),
                reason_why: "User disabled Shield & Fake-Ad modules for this site".to_string(),
            };
        }

        // 1. Check Fake-Ad Synthetic 200 OK Surrogates first (when enabled)
        if policy.fake_ads_enabled {
            if let Some(surr) = self.surrogates.match_url(&ctx.url) {
                return ShieldDecision {
                    action: DecisionAction::RedirectSurrogate,
                    rule_id: Some(format!("surrogate:{}", surr.id)),
                    cleaned_url: None,
                    surrogate_id: Some(surr.id.clone()),
                    surrogate_mime: Some(surr.mime_type.clone()),
                    surrogate_body: Some(surr.body.clone()),
                    reason_what: format!("Requested {} ({})", surr.label, ctx.url),
                    reason_how: format!(
                        "Returned synthetic 200 OK local surrogate '{}' (0 bytes sent to network)",
                        surr.id
                    ),
                    reason_why: surr.why_explanation.clone(),
                };
            }
        }

        // 2. Network-layer blocking (ads, trackers, anti-adblock walls, beacons)
        if policy.shield_enabled {
            if policy.block_beacons_and_pings
                && (ctx.resource_type == "ping" || ctx.resource_type == "csp_report")
            {
                return ShieldDecision {
                    action: DecisionAction::Block,
                    rule_id: Some("shield:beacon-ping".to_string()),
                    cleaned_url: None,
                    surrogate_id: None,
                    surrogate_mime: None,
                    surrogate_body: None,
                    reason_what: format!("Background {} beacon to {}", ctx.resource_type, ctx.url),
                    reason_how: "Dropped before leaving browser".to_string(),
                    reason_why: "Sites use invisible ping/beacon requests to track clicks and page exits in the background.".to_string(),
                };
            }

            if let Some(req_host) = extract_host(&ctx.url) {
                if self.matches_domain_set(&req_host, &self.anti_adblock_domains) {
                    return ShieldDecision {
                        action: DecisionAction::Block,
                        rule_id: Some(format!("anti-adblock:{req_host}")),
                        cleaned_url: None,
                        surrogate_id: None,
                        surrogate_mime: None,
                        surrogate_body: None,
                        reason_what: format!("Anti-adblock vendor script at {req_host}"),
                        reason_how: "Blocked network load cleanly".to_string(),
                        reason_why: "Vendor exists specifically to detect ad blockers and lock pages behind 'Turn off your ad blocker' modals.".to_string(),
                    };
                }
                if self.matches_domain_set(&req_host, &self.ad_domains) {
                    return ShieldDecision {
                        action: DecisionAction::Block,
                        rule_id: Some(format!("ad-network:{req_host}")),
                        cleaned_url: None,
                        surrogate_id: None,
                        surrogate_mime: None,
                        surrogate_body: None,
                        reason_what: format!("Ad exchange request to {req_host}"),
                        reason_how: "Blocked before TCP/TLS connection (saves RAM, CPU & bandwidth)".to_string(),
                        reason_why: "Programmatic ad network serving intrusive ads and real-time bidding trackers.".to_string(),
                    };
                }
                if self.matches_domain_set(&req_host, &self.tracker_domains) {
                    return ShieldDecision {
                        action: DecisionAction::Block,
                        rule_id: Some(format!("tracker:{req_host}")),
                        cleaned_url: None,
                        surrogate_id: None,
                        surrogate_mime: None,
                        surrogate_body: None,
                        reason_what: format!("Third-party tracker/session-replay script at {req_host}"),
                        reason_how: "Blocked before sending cookies or device telemetry".to_string(),
                        reason_why: "Cross-site behavioral analytics or keystroke/session-replay tracker.".to_string(),
                    };
                }
            }

            // 3. URL Tracking Parameter Scrubbing
            if policy.strip_tracking_params {
                if let Some((cleaned, removed)) = self.scrub_url(&ctx.url) {
                    return ShieldDecision {
                        action: DecisionAction::AllowCleanedUrl,
                        rule_id: Some("shield:url-param-scrub".to_string()),
                        cleaned_url: Some(cleaned),
                        surrogate_id: None,
                        surrogate_mime: None,
                        surrogate_body: None,
                        reason_what: format!(
                            "Tracking parameters in URL: {}",
                            removed.join(", ")
                        ),
                        reason_how: format!(
                            "Stripped {} tracking parameter(s) before navigation",
                            removed.len()
                        ),
                        reason_why: "Sites append unique click IDs (fbclid, gclid, utm_*) to follow your identity across websites.".to_string(),
                    };
                }
            }
        }

        ShieldDecision {
            action: DecisionAction::Allow,
            rule_id: None,
            cleaned_url: None,
            surrogate_id: None,
            surrogate_mime: None,
            surrogate_body: None,
            reason_what: "Clean request".to_string(),
            reason_how: "Allowed".to_string(),
            reason_why: "No tracker, ad, or leak pattern matched".to_string(),
        }
    }

    /// Remove tracking query parameters from `url`. Returns `Some((cleaned_url, removed_keys))` if modified.
    pub fn scrub_url(&self, url: &str) -> Option<(String, Vec<String>)> {
        let (before_hash, hash_part) = match url.find('#') {
            Some(idx) => (&url[..idx], Some(&url[idx..])),
            None => (url, None),
        };
        let q_idx = before_hash.find('?')?;
        let base = &before_hash[..q_idx];
        let query = &before_hash[q_idx + 1..];

        let mut kept: Vec<&str> = Vec::new();
        let mut removed: Vec<String> = Vec::new();

        for pair in query.split('&') {
            if pair.is_empty() {
                continue;
            }
            let key = pair.split('=').next().unwrap_or("");
            let key_lower = key.to_ascii_lowercase();
            if self.tracking_params.contains(&key_lower) {
                removed.push(key.to_string());
            } else {
                kept.push(pair);
            }
        }

        if removed.is_empty() {
            return None;
        }

        let mut out = String::from(base);
        if !kept.is_empty() {
            out.push('?');
            out.push_str(&kept.join("&"));
        }
        if let Some(h) = hash_part {
            out.push_str(h);
        }
        Some((out, removed))
    }

    fn matches_domain_set(&self, host: &str, set: &HashSet<String>) -> bool {
        let norm = host.to_ascii_lowercase();
        if set.contains(&norm) {
            return true;
        }
        let mut slice = norm.as_str();
        while let Some(dot) = slice.find('.') {
            slice = &slice[dot + 1..];
            if set.contains(slice) {
                return true;
            }
        }
        false
    }
}

pub fn extract_host(url: &str) -> Option<String> {
    let after_scheme = match url.find("://") {
        Some(idx) => &url[idx + 3..],
        None => url,
    };
    let authority = after_scheme.split('/').next()?;
    let without_creds = authority.rsplit('@').next()?;
    let host_port = without_creds.split('?').next()?;
    let host = if host_port.starts_with('[') {
        host_port.split(']').next()?.trim_start_matches('[')
    } else {
        host_port.split(':').next()?
    };
    if host.is_empty() {
        None
    } else {
        Some(host.to_ascii_lowercase())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::SiteOverride;

    #[test]
    fn redirects_adsbygoogle_to_fake_200_surrogate() {
        let engine = ShieldEngine::new();
        let cfg = ModuleConfig::default();
        let d = engine.evaluate(
            &RequestContext {
                url: "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js".into(),
                page_host: "news.example.com".into(),
                resource_type: "script".into(),
            },
            &cfg,
        );
        assert_eq!(d.action, DecisionAction::RedirectSurrogate);
        assert_eq!(d.surrogate_id.as_deref(), Some("adsbygoogle"));
        assert!(d.surrogate_body.unwrap().contains("adsbygoogle"));
    }

    #[test]
    fn disabling_fake_ads_per_site_stops_surrogate() {
        let engine = ShieldEngine::new();
        let mut cfg = ModuleConfig::default();
        cfg.site_overrides.insert(
            "news.example.com".into(),
            SiteOverride {
                fake_ads_enabled: Some(false),
                shield_enabled: Some(false),
                ..Default::default()
            },
        );
        let d = engine.evaluate(
            &RequestContext {
                url: "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js".into(),
                page_host: "news.example.com".into(),
                resource_type: "script".into(),
            },
            &cfg,
        );
        assert_eq!(d.action, DecisionAction::Allow);
    }

    #[test]
    fn scrubs_tracking_params_while_preserving_functional_query() {
        let engine = ShieldEngine::new();
        let cfg = ModuleConfig::default();
        let d = engine.evaluate(
            &RequestContext {
                url: "https://shop.example.com/item?id=42&fbclid=abc123&utm_source=email#reviews".into(),
                page_host: "shop.example.com".into(),
                resource_type: "document".into(),
            },
            &cfg,
        );
        assert_eq!(d.action, DecisionAction::AllowCleanedUrl);
        assert_eq!(
            d.cleaned_url.as_deref(),
            Some("https://shop.example.com/item?id=42#reviews")
        );
    }

    #[test]
    fn google_drive_requests_stay_allowed() {
        let engine = ShieldEngine::new();
        let cfg = ModuleConfig::default();
        let d = engine.evaluate(
            &RequestContext {
                url: "https://drive.google.com/drive/my-drive".into(),
                page_host: "drive.google.com".into(),
                resource_type: "document".into(),
            },
            &cfg,
        );
        assert_eq!(d.action, DecisionAction::Allow);
    }
}
