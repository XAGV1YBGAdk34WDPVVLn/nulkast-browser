#![forbid(unsafe_code)]

//! NulKast Browser Core — Memory-safe modular engine for:
//! 1. Ad & Tracker Shield + 53-param URL scrubber
//! 2. Toggleable Fake-Ad Surrogate & Anti-Adblock Defuser Engine
//! 3. Leak & Fingerprint Guard
//! 4. Site Profiles & Google Vault container preservation
//! 5. Bloat, RAM & CPU optimization + embedded SQLite WAL X-Ray Analytics

pub mod analytics;
pub mod compiler;
pub mod config;
pub mod shield;
pub mod surrogates;

pub use analytics::{AnalyticsEvent, AnalyticsStore, EventCategory, EventSummary};
pub use config::{CookieConsentMode, EffectiveSitePolicy, ModuleConfig, SiteOverride};
pub use shield::{DecisionAction, FilterLoadStats, RequestContext, ShieldDecision, ShieldEngine};
pub use surrogates::{SurrogateEntry, SurrogateKind, SurrogateRegistry};
