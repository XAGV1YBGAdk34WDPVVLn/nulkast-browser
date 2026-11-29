#![forbid(unsafe_code)]

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SurrogateKind {
    AdSdkMock,
    VideoAdSdkMock,
    AnalyticsStub,
    AntiAdblockDefuser,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SurrogateEntry {
    pub id: String,
    pub label: String,
    pub kind: SurrogateKind,
    pub url_patterns: Vec<String>,
    pub mime_type: String,
    pub why_explanation: String,
    pub body: String,
}

pub struct SurrogateRegistry {
    entries: Vec<SurrogateEntry>,
}

impl Default for SurrogateRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl SurrogateRegistry {
    pub fn new() -> Self {
        Self {
            entries: vec![
                SurrogateEntry {
                    id: "adsbygoogle".into(),
                    label: "Google AdSense (adsbygoogle.js)".into(),
                    kind: SurrogateKind::AdSdkMock,
                    url_patterns: vec![
                        "googlesyndication.com/pagead/js/adsbygoogle.js".into(),
                        "googlesyndication.com/pagead/show_ads.js".into(),
                    ],
                    mime_type: "application/javascript".into(),
                    why_explanation: "Sites check whether adsbygoogle.js loaded cleanly; returning a local mock fools anti-adblock traps without contacting Google's ad servers.".into(),
                    body: r#"(function(){
  'use strict';
  var q = window.adsbygoogle || [];
  var stub = {
    loaded: true,
    push: function(item){
      try {
        if (item && typeof item.callback === 'function') item.callback();
      } catch(_) {}
      return 1;
    }
  };
  if (Array.isArray(q)) {
    q.forEach(function(item){ stub.push(item); });
  }
  window.adsbygoogle = stub;
  window.canRunAds = true;
  window.isAdBlockActive = false;
})();"#.into(),
                },
                SurrogateEntry {
                    id: "googletag_gpt".into(),
                    label: "Google Publisher Tags (gpt.js)".into(),
                    kind: SurrogateKind::AdSdkMock,
                    url_patterns: vec![
                        "securepubads.g.doubleclick.net/tag/js/gpt.js".into(),
                        "googletagservices.com/tag/js/gpt.js".into(),
                    ],
                    mime_type: "application/javascript".into(),
                    why_explanation: "News and publisher sites wait for GPT slotRenderEnded events before unlocking articles; this inert mock fires completion immediately with zero network traffic.".into(),
                    body: r#"(function(){
  'use strict';
  var noop = function(){ return this; };
  var makeSlot = function(path, size, id){
    return {
      addService: noop, setTargeting: noop, clearTargeting: noop,
      defineSizeMapping: noop, setCollapseEmptyDiv: noop,
      getAdUnitPath: function(){ return path || ''; },
      getSlotElementId: function(){ return id || ''; }
    };
  };
  var pubadsService = {
    enableSingleRequest: noop, collapseEmptyDivs: noop, disableInitialLoad: noop,
    refresh: noop, setTargeting: noop, setPrivacySettings: noop,
    addEventListener: function(evt, cb){
      if (evt === 'slotRenderEnded' && typeof cb === 'function') {
        setTimeout(function(){ cb({ isEmpty: false, slot: makeSlot('', [], '') }); }, 0);
      }
      return this;
    }
  };
  var gt = window.googletag || {};
  var prevCmd = Array.isArray(gt.cmd) ? gt.cmd.slice() : [];
  gt.apiReady = true;
  gt.pubadsReady = true;
  gt.pubads = function(){ return pubadsService; };
  gt.companionAds = function(){ return { addEventListener: noop }; };
  gt.defineSlot = makeSlot;
  gt.defineOutOfPageSlot = makeSlot;
  gt.enableServices = noop;
  gt.display = noop;
  gt.destroySlots = function(){ return true; };
  gt.cmd = { push: function(fn){ try { if (typeof fn === 'function') fn(); } catch(_) {} } };
  window.googletag = gt;
  prevCmd.forEach(function(fn){ gt.cmd.push(fn); });
})();"#.into(),
                },
                SurrogateEntry {
                    id: "google_ima3".into(),
                    label: "Google IMA3 Video Ad SDK (ima3.js)".into(),
                    kind: SurrogateKind::VideoAdSdkMock,
                    url_patterns: vec![
                        "imasdk.googleapis.com/js/sdkloader/ima3.js".into(),
                        "imasdk.googleapis.com/js/sdkloader/ima3_dai.js".into(),
                    ],
                    mime_type: "application/javascript".into(),
                    why_explanation: "Video players often refuse to start playback if ima3.js fails to load; this mock immediately emits ALL_ADS_COMPLETED so your video starts right away.".into(),
                    body: r#"(function(){
  'use strict';
  var g = window.google = window.google || {};
  var EventTypes = {
    LOADED: 'loaded', STARTED: 'start', COMPLETE: 'complete',
    ALL_ADS_COMPLETED: 'allAdsCompleted',
    CONTENT_PAUSE_REQUESTED: 'contentPauseRequested',
    CONTENT_RESUME_REQUESTED: 'contentResumeRequested'
  };
  function AdsManager(){ this._l = {}; }
  AdsManager.prototype.addEventListener = function(t, cb){ (this._l[t] = this._l[t] || []).push(cb); };
  AdsManager.prototype.init = function(){};
  AdsManager.prototype.start = function(){
    var self = this;
    setTimeout(function(){
      (self._l[EventTypes.CONTENT_RESUME_REQUESTED] || []).forEach(function(cb){ try{cb({});}catch(_){} });
      (self._l[EventTypes.ALL_ADS_COMPLETED] || []).forEach(function(cb){ try{cb({});}catch(_){} });
    }, 0);
  };
  AdsManager.prototype.destroy = function(){};
  function AdsLoader(){ this._l = {}; }
  AdsLoader.prototype.addEventListener = function(t, cb){ (this._l[t] = this._l[t] || []).push(cb); };
  AdsLoader.prototype.requestAds = function(){
    var self = this;
    setTimeout(function(){
      (self._l['adsManagerLoaded'] || []).forEach(function(cb){
        try { cb({ getAdsManager: function(){ return new AdsManager(); } }); } catch(_) {}
      });
    }, 0);
  };
  AdsLoader.prototype.contentComplete = function(){};
  g.ima = {
    AdEvent: { Type: EventTypes },
    AdErrorEvent: { Type: { AD_ERROR: 'adError' } },
    AdsManagerLoadedEvent: { Type: { ADS_MANAGER_LOADED: 'adsManagerLoaded' } },
    AdDisplayContainer: function(){ this.initialize = function(){}; },
    AdsLoader: AdsLoader,
    AdsRequest: function(){},
    AdsRenderingSettings: function(){},
    settings: { setVpaidMode: function(){}, setLocale: function(){} }
  };
})();"#.into(),
                },
                SurrogateEntry {
                    id: "google_analytics".into(),
                    label: "Google Analytics / GTM Stub".into(),
                    kind: SurrogateKind::AnalyticsStub,
                    url_patterns: vec![
                        "google-analytics.com/analytics.js".into(),
                        "google-analytics.com/ga.js".into(),
                        "googletagmanager.com/gtag/js".into(),
                        "googletagmanager.com/gtm.js".into(),
                    ],
                    mime_type: "application/javascript".into(),
                    why_explanation: "Some links wait for analytics hitCallback before navigating; this stub invokes callbacks immediately while sending zero tracking data.".into(),
                    body: r#"(function(){
  'use strict';
  var ga = function(){
    var args = Array.prototype.slice.call(arguments);
    args.forEach(function(a){
      if (a && typeof a.hitCallback === 'function') setTimeout(a.hitCallback, 0);
      if (a && typeof a.event_callback === 'function') setTimeout(a.event_callback, 0);
    });
  };
  ga.q = []; ga.l = Date.now(); ga.loaded = true;
  window.ga = window.ga || ga;
  window.gtag = window.gtag || ga;
  window.dataLayer = window.dataLayer || [];
})();"#.into(),
                },
                SurrogateEntry {
                    id: "fbevents".into(),
                    label: "Meta Pixel Stub (fbevents.js)".into(),
                    kind: SurrogateKind::AnalyticsStub,
                    url_patterns: vec!["connect.facebook.net/en_US/fbevents.js".into()],
                    mime_type: "application/javascript".into(),
                    why_explanation: "Neutralizes Meta's cross-site tracking pixel without breaking checkout buttons that call fbq().".into(),
                    body: r#"(function(){
  'use strict';
  var fbq = function(){};
  fbq.loaded = true; fbq.version = '2.0'; fbq.queue = [];
  window.fbq = window._fbq = fbq;
})();"#.into(),
                },
                SurrogateEntry {
                    id: "anti_adblock_defuser".into(),
                    label: "Anti-Adblock Vendor Defuser (Admiral / FundingChoices / BlockAdBlock)".into(),
                    kind: SurrogateKind::AntiAdblockDefuser,
                    url_patterns: vec![
                        "getadmiral.com/".into(),
                        "fundingchoicesmessages.google.com/".into(),
                        "blockthrough.com/".into(),
                        "pagefair.com/".into(),
                    ],
                    mime_type: "application/javascript".into(),
                    why_explanation: "Disarms third-party anti-adblock recovery scripts so the page never locks behind a 'Turn off your ad blocker' overlay.".into(),
                    body: r#"(function(){
  'use strict';
  window.canRunAds = true;
  window.isAdBlockActive = false;
  window.adblock = false;
  window.admiral = function(){};
  window.googlefc = window.googlefc || { controlledMessagingFunction: function(m){ if(m && m.proceed) m.proceed(false); } };
  window.blockAdBlock = window.fuckAdBlock = {
    onDetected: function(){ return this; },
    onNotDetected: function(cb){ if (typeof cb === 'function') setTimeout(cb, 0); return this; },
    on: function(detected, cb){ if (!detected && typeof cb === 'function') setTimeout(cb, 0); return this; },
    check: function(){ return false; }
  };
})();"#.into(),
                },
            ],
        }
    }

    pub fn list(&self) -> &[SurrogateEntry] {
        &self.entries
    }

    pub fn match_url(&self, url: &str) -> Option<&SurrogateEntry> {
        let lower = url.to_ascii_lowercase();
        self.entries
            .iter()
            .find(|e| e.url_patterns.iter().any(|pat| lower.contains(pat)))
    }
}
