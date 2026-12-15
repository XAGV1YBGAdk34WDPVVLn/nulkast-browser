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
    "doubleverify.com",
    "adsafeprotected.com",
    "ads-twitter.com",
    "smartadserver.com",
    "connatix.com",
    "adform.net",
    "33across.com",
    "sonobi.com",
    "lijit.com",
    "turn.com",
    "gumgum.com",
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
    "parsely.com",
    "permutive.app",
    "permutive.com",
    "analytics.twitter.com",
    "t.co",
    "rlcdn.com",
    "tapad.com",
    "exelator.com",
    "sail-horizon.com",
    "optimizely.com",
    "zephr.com",
    "liadm.com",
    "id5-sync.com",
    "jwpltx.com",
    "bugsnag.com",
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

/// Global safe tracking & attribution query parameters stripped inline before requests leave the browser.
/// Generic short parameters (`si`, `pp`, `feature`, `ved`, `ei`, `oq`, `spm`, etc.) are host-scoped
/// in `HOST_SCOPED_TRACKING_PARAMS` so they never break unrelated web apps.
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
    "ref_src",
    "ref_url",
];

/// Host-scoped tracking parameters (only stripped on matching domains to prevent false breakage).
pub const HOST_SCOPED_TRACKING_PARAMS: &[(&str, &[&str])] = &[
    ("youtube.com", &["si", "pp", "feature"]),
    ("youtu.be", &["si", "feature"]),
    (
        "google.com",
        &["ved", "ei", "oq", "gs_lcrp", "sca_esv", "sxsrf"],
    ),
    ("aliexpress.com", &["spm"]),
    ("alibaba.com", &["spm"]),
    ("taobao.com", &["spm"]),
];

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct FilterLoadStats {
    pub blocked_domains_added: usize,
    pub third_party_domains_added: usize,
    pub exception_domains_added: usize,
    pub ignored_lines: usize,
}

pub struct ShieldEngine {
    ad_domains: HashSet<String>,
    tracker_domains: HashSet<String>,
    anti_adblock_domains: HashSet<String>,
    custom_block_domains: HashSet<String>,
    custom_third_party_domains: HashSet<String>,
    custom_allow_domains: HashSet<String>,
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
            custom_block_domains: HashSet::new(),
            custom_third_party_domains: HashSet::new(),
            custom_allow_domains: HashSet::new(),
            tracking_params: TRACKING_QUERY_PARAMS
                .iter()
                .map(|s| s.to_ascii_lowercase())
                .collect(),
            surrogates: SurrogateRegistry::default(),
        }
    }

    /// Parse and load standard Adblock Plus / EasyList / EasyPrivacy domain rules:
    /// - `||domain.example^` (block anywhere)
    /// - `||domain.example^$third-party` (block third-party only)
    /// - `@@||domain.example^` (exception / allowlist)
    pub fn load_filter_list(&mut self, rules_text: &str) -> FilterLoadStats {
        let mut stats = FilterLoadStats::default();
        for raw_line in rules_text.lines() {
            let line = raw_line.trim();
            if line.is_empty() || line.starts_with('!') || line.starts_with('[') {
                stats.ignored_lines += 1;
                continue;
            }
            if let Some(rest) = line.strip_prefix("@@||") {
                if let Some(dom) = extract_abp_domain(rest) {
                    if self.custom_allow_domains.insert(dom) {
                        stats.exception_domains_added += 1;
                    }
                    continue;
                }
            }
            if let Some(rest) = line.strip_prefix("||") {
                let (dom_part, opts) = match rest.split_once('$') {
                    Some((d, o)) => (d, o.to_ascii_lowercase()),
                    None => (rest, String::new()),
                };
                if let Some(dom) = extract_abp_domain(dom_part) {
                    if opts.contains("third-party") || opts.contains("3p") {
                        if self.custom_third_party_domains.insert(dom) {
                            stats.third_party_domains_added += 1;
                        }
                    } else if self.custom_block_domains.insert(dom) {
                        stats.blocked_domains_added += 1;
                    }
                    continue;
                }
            }
            stats.ignored_lines += 1;
        }
        stats
    }

    pub fn clear_custom_filter_rules(&mut self) {
        self.custom_block_domains.clear();
        self.custom_third_party_domains.clear();
        self.custom_allow_domains.clear();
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

        // 0. Respect custom filter exception rules (`@@||domain^`)
        if let Some(req_host) = extract_host(&ctx.url) {
            if self.matches_domain_set(&req_host, &self.custom_allow_domains) {
                return ShieldDecision {
                    action: DecisionAction::Allow,
                    rule_id: Some(format!("filter-allow:{req_host}")),
                    cleaned_url: None,
                    surrogate_id: None,
                    surrogate_mime: None,
                    surrogate_body: None,
                    reason_what: format!("Exception allowlist matched {req_host}"),
                    reason_how: "Allowed by custom @@|| filter exception rule".to_string(),
                    reason_why: "User or subscription exception rule explicitly allowed this domain.".to_string(),
                };
            }
        }

        // 1. Check Fake-Ad Synthetic 200 OK Surrogates first (when enabled)
        if policy.fake_ads_enabled {
            if let Some(surr) = self.surrogates.match_url(&ctx.url, &ctx.resource_type) {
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
                if self.matches_domain_set(&req_host, &self.custom_block_domains) {
                    return ShieldDecision {
                        action: DecisionAction::Block,
                        rule_id: Some(format!("custom-filter:{req_host}")),
                        cleaned_url: None,
                        surrogate_id: None,
                        surrogate_mime: None,
                        surrogate_body: None,
                        reason_what: format!("Custom filter rule matched {req_host}"),
                        reason_how: "Blocked by loaded EasyList / custom filter rule".to_string(),
                        reason_why: "Domain matched a user or subscription Adblock Plus filter rule.".to_string(),
                    };
                }
                let is_third_party = !is_same_site_host(&req_host, &policy.host);
                if is_third_party
                    && self.matches_domain_set(&req_host, &self.custom_third_party_domains)
                {
                    return ShieldDecision {
                        action: DecisionAction::Block,
                        rule_id: Some(format!("custom-filter-3p:{req_host}")),
                        cleaned_url: None,
                        surrogate_id: None,
                        surrogate_mime: None,
                        surrogate_body: None,
                        reason_what: format!("Third-party filter rule matched {req_host}"),
                        reason_how: "Blocked third-party request via loaded filter list".to_string(),
                        reason_why: "Third-party domain matched an EasyList/EasyPrivacy $third-party rule.".to_string(),
                    };
                }
            }

            // 2.5. Tracking-Redirect / Bounce-Link Unwrapping (Layer 1 Onion Defense)
            if policy.unwrap_tracking_redirects {
                if let Some((unwrapped, wrapper_host)) = self.unwrap_redirect_url(&ctx.url) {
                    let final_url = if policy.strip_tracking_params {
                        self.scrub_url(&unwrapped)
                            .map(|(c, _)| c)
                            .unwrap_or(unwrapped)
                    } else {
                        unwrapped
                    };
                    return ShieldDecision {
                        action: DecisionAction::AllowCleanedUrl,
                        rule_id: Some(format!("shield:redirect-unwrap:{wrapper_host}")),
                        cleaned_url: Some(final_url),
                        surrogate_id: None,
                        surrogate_mime: None,
                        surrogate_body: None,
                        reason_what: format!("Bounce-tracking redirect wrapper via {wrapper_host}"),
                        reason_how: "Unwrapped destination URL directly & stripped tracking params (bypassed redirect tracker)".to_string(),
                        reason_why: "Platforms wrap outbound links through click-redirectors (l.facebook.com, google.com/url, out.reddit.com) to log every external site you visit.".to_string(),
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

    /// Unwraps known click/bounce tracking redirect URLs (e.g. l.facebook.com/l.php?u=..., google.com/url?q=...).
    pub fn unwrap_redirect_url(&self, url: &str) -> Option<(String, String)> {
        let host = extract_host(url)?;
        let target_param = match host.as_str() {
            "l.facebook.com" | "lm.facebook.com" | "l.instagram.com" => "u",
            "www.google.com" | "google.com" if url.contains("/url?") => "q",
            "out.reddit.com" => "url",
            "t.umblr.com" => "z",
            _ => return None,
        };
        let q_idx = url.find('?')?;
        let query = &url[q_idx + 1..].split('#').next()?;
        for pair in query.split('&') {
            let mut kv = pair.splitn(2, '=');
            let k = kv.next().unwrap_or("");
            let v = kv.next().unwrap_or("");
            if k == target_param && !v.is_empty() {
                let decoded = percent_decode(v);
                if decoded.starts_with("https://") || decoded.starts_with("http://") {
                    return Some((decoded, host));
                }
            }
        }
        None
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

        let url_host = extract_host(url).unwrap_or_default();
        let mut kept: Vec<&str> = Vec::new();
        let mut removed: Vec<String> = Vec::new();

        for pair in query.split('&') {
            if pair.is_empty() {
                continue;
            }
            let key = pair.split('=').next().unwrap_or("");
            let key_lower = key.to_ascii_lowercase();
            let is_host_scoped = HOST_SCOPED_TRACKING_PARAMS.iter().any(|(dom, params)| {
                host_matches_domain(&url_host, dom) && params.contains(&key_lower.as_str())
            });
            if self.tracking_params.contains(&key_lower) || is_host_scoped {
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

    fn matches_domain_set(&self, lowercase_host: &str, set: &HashSet<String>) -> bool {
        if set.contains(lowercase_host) {
            return true;
        }
        let mut slice = lowercase_host;
        while let Some(dot) = slice.find('.') {
            slice = &slice[dot + 1..];
            if set.contains(slice) {
                return true;
            }
        }
        false
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn extract_abp_domain(raw: &str) -> Option<String> {
    let trimmed = raw
        .trim()
        .trim_end_matches('^')
        .trim_end_matches('/')
        .to_ascii_lowercase();
    if trimmed.is_empty() || trimmed.contains('/') || trimmed.contains('*') || !trimmed.contains('.') {
        return None;
    }
    Some(trimmed)
}

fn host_matches_domain(host: &str, domain: &str) -> bool {
    host == domain
        || (host.len() > domain.len()
            && host.ends_with(domain)
            && host.as_bytes()[host.len() - domain.len() - 1] == b'.')
}

fn is_same_site_host(a: &str, b: &str) -> bool {
    if a.is_empty() || b.is_empty() {
        return false;
    }
    host_matches_domain(a, b) || host_matches_domain(b, a)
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
    fn unwraps_bounce_redirect_and_scrubs_destination() {
        let engine = ShieldEngine::new();
        let cfg = ModuleConfig::default();
        let d = engine.evaluate(
            &RequestContext {
                url: "https://l.facebook.com/l.php?u=https%3A%2F%2Farticle.example%2Fstory%3Fid%3D7%26fbclid%3Dxyz999&h=AT123".into(),
                page_host: "facebook.com".into(),
                resource_type: "document".into(),
            },
            &cfg,
        );
        assert_eq!(d.action, DecisionAction::AllowCleanedUrl);
        assert_eq!(
            d.cleaned_url.as_deref(),
            Some("https://article.example/story?id=7")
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

    #[test]
    fn host_scoped_params_do_not_break_unrelated_apps() {
        let engine = ShieldEngine::new();
        let cfg = ModuleConfig::default();

        // `si` and `feature` on YouTube ARE stripped
        let yt = engine.evaluate(
            &RequestContext {
                url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=track123&feature=share".into(),
                page_host: "www.youtube.com".into(),
                resource_type: "document".into(),
            },
            &cfg,
        );
        assert_eq!(yt.action, DecisionAction::AllowCleanedUrl);
        assert_eq!(
            yt.cleaned_url.as_deref(),
            Some("https://www.youtube.com/watch?v=dQw4w9WgXcQ")
        );

        // `si`, `pp`, `feature` on an unrelated app are PRESERVED
        let app = engine.evaluate(
            &RequestContext {
                url: "https://shop.example.com/search?q=shoes&pp=2&feature=dark&si=42".into(),
                page_host: "shop.example.com".into(),
                resource_type: "document".into(),
            },
            &cfg,
        );
        assert_eq!(app.action, DecisionAction::Allow);
    }

    #[test]
    fn loads_abp_filter_list_with_third_party_and_exceptions() {
        let mut engine = ShieldEngine::new();
        let stats = engine.load_filter_list(
            "! Custom EasyList sample\n\
             ||evil-tracker.test^\n\
             ||thirdparty-only.test^$third-party\n\
             @@||allowed-partner.test^\n",
        );
        assert_eq!(stats.blocked_domains_added, 1);
        assert_eq!(stats.third_party_domains_added, 1);
        assert_eq!(stats.exception_domains_added, 1);

        let cfg = ModuleConfig::default();

        let d1 = engine.evaluate(
            &RequestContext {
                url: "https://cdn.evil-tracker.test/a.js".into(),
                page_host: "news.example.com".into(),
                resource_type: "script".into(),
            },
            &cfg,
        );
        assert_eq!(d1.action, DecisionAction::Block);

        // Third-party rule blocks on foreign page, allows on first-party
        let d_3p = engine.evaluate(
            &RequestContext {
                url: "https://thirdparty-only.test/p.js".into(),
                page_host: "news.example.com".into(),
                resource_type: "script".into(),
            },
            &cfg,
        );
        assert_eq!(d_3p.action, DecisionAction::Block);

        let d_1p = engine.evaluate(
            &RequestContext {
                url: "https://thirdparty-only.test/p.js".into(),
                page_host: "thirdparty-only.test".into(),
                resource_type: "script".into(),
            },
            &cfg,
        );
        assert_eq!(d_1p.action, DecisionAction::Allow);

        // Exception overrides blocking
        let d_allow = engine.evaluate(
            &RequestContext {
                url: "https://allowed-partner.test/sdk.js".into(),
                page_host: "news.example.com".into(),
                resource_type: "script".into(),
            },
            &cfg,
        );
        assert_eq!(d_allow.action, DecisionAction::Allow);
    }
}
