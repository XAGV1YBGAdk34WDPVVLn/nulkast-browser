#![forbid(unsafe_code)]

use crate::config::ModuleConfig;
use rusqlite::{params, Connection, Result as SqlResult};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EventCategory {
    AdBlocked,
    TrackerBlocked,
    FakeAdSurrogate,
    AntiAdblockDefused,
    FingerprintGuard,
    DataLeakBlocked,
    UrlScrubbed,
    CookieConsentHandled,
    PerfThrottle,
}

impl EventCategory {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::AdBlocked => "ad_blocked",
            Self::TrackerBlocked => "tracker_blocked",
            Self::FakeAdSurrogate => "fake_ad_surrogate",
            Self::AntiAdblockDefused => "anti_adblock_defused",
            Self::FingerprintGuard => "fingerprint_guard",
            Self::DataLeakBlocked => "data_leak_blocked",
            Self::UrlScrubbed => "url_scrubbed",
            Self::CookieConsentHandled => "cookie_consent_handled",
            Self::PerfThrottle => "perf_throttle",
        }
    }

    pub fn from_label(s: &str) -> Self {
        match s {
            "ad_blocked" => Self::AdBlocked,
            "tracker_blocked" => Self::TrackerBlocked,
            "fake_ad_surrogate" => Self::FakeAdSurrogate,
            "anti_adblock_defused" => Self::AntiAdblockDefused,
            "fingerprint_guard" => Self::FingerprintGuard,
            "data_leak_blocked" => Self::DataLeakBlocked,
            "url_scrubbed" => Self::UrlScrubbed,
            "cookie_consent_handled" => Self::CookieConsentHandled,
            _ => Self::PerfThrottle,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalyticsEvent {
    pub id: i64,
    pub ts_ms: i64,
    pub page_host: String,
    pub category: EventCategory,
    pub what: String,
    pub how: String,
    pub why: String,
    pub est_bytes_saved: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SiteStat {
    pub page_host: String,
    pub total_events: u64,
    pub fake_ads_faked: u64,
    pub trackers_blocked: u64,
    pub leaks_stopped: u64,
    pub cookies_handled: u64,
    pub est_bytes_saved: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventSummary {
    pub total_events: u64,
    pub total_bytes_saved: u64,
    pub by_site: Vec<SiteStat>,
    pub recent: Vec<AnalyticsEvent>,
}

/// Embedded browser-profile SQLite WAL store.
/// Lives directly inside `<UserDataDir>/Default/NulKastProfile.db` — zero external server required.
pub struct AnalyticsStore {
    conn: Connection,
}

impl AnalyticsStore {
    pub fn open<P: AsRef<Path>>(path: P) -> SqlResult<Self> {
        let conn = Connection::open(path)?;
        Self::init(conn)
    }

    pub fn open_in_memory() -> SqlResult<Self> {
        let conn = Connection::open_in_memory()?;
        Self::init(conn)
    }

    fn init(conn: Connection) -> SqlResult<Self> {
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA temp_store = MEMORY;

             CREATE TABLE IF NOT EXISTS nk_config (
                 id INTEGER PRIMARY KEY CHECK (id = 1),
                 json TEXT NOT NULL
             );

             CREATE TABLE IF NOT EXISTS nk_events (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 ts_ms INTEGER NOT NULL,
                 page_host TEXT NOT NULL,
                 category TEXT NOT NULL,
                 what TEXT NOT NULL,
                 how TEXT NOT NULL,
                 why TEXT NOT NULL,
                 est_bytes_saved INTEGER NOT NULL DEFAULT 0
             );

             CREATE INDEX IF NOT EXISTS idx_nk_events_host ON nk_events(page_host);
             CREATE INDEX IF NOT EXISTS idx_nk_events_ts ON nk_events(ts_ms DESC);",
        )?;
        Ok(Self { conn })
    }

    pub fn load_config(&self) -> SqlResult<ModuleConfig> {
        let mut stmt = self.conn.prepare("SELECT json FROM nk_config WHERE id = 1")?;
        let mut rows = stmt.query([])?;
        if let Some(row) = rows.next()? {
            let raw: String = row.get(0)?;
            if let Ok(cfg) = serde_json::from_str::<ModuleConfig>(&raw) {
                return Ok(cfg);
            }
        }
        Ok(ModuleConfig::default())
    }

    pub fn save_config(&self, cfg: &ModuleConfig) -> SqlResult<()> {
        let json = serde_json::to_string(cfg).unwrap_or_else(|_| "{}".into());
        self.conn.execute(
            "INSERT INTO nk_config (id, json) VALUES (1, ?1)
             ON CONFLICT(id) DO UPDATE SET json = excluded.json",
            params![json],
        )?;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn record_event(
        &self,
        ts_ms: i64,
        page_host: &str,
        category: EventCategory,
        what: &str,
        how: &str,
        why: &str,
        est_bytes_saved: u64,
        max_events: usize,
    ) -> SqlResult<i64> {
        self.conn.execute(
            "INSERT INTO nk_events (ts_ms, page_host, category, what, how, why, est_bytes_saved)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                ts_ms,
                ModuleConfig::normalize_host(page_host),
                category.as_str(),
                what,
                how,
                why,
                est_bytes_saved as i64
            ],
        )?;
        let id = self.conn.last_insert_rowid();

        // Bounded ring-buffer prune using O(log N) primary-key OFFSET lookup.
        // For large limits, batch pruning every 64 inserts to avoid write amplification.
        if max_events > 0 && (max_events <= 64 || id % 64 == 0) {
            self.prune_events(max_events)?;
        }
        Ok(id)
    }

    pub fn prune_events(&self, max_events: usize) -> SqlResult<usize> {
        if max_events == 0 {
            return Ok(0);
        }
        self.conn.execute(
            "DELETE FROM nk_events WHERE id <= (
                SELECT id FROM nk_events ORDER BY id DESC LIMIT 1 OFFSET ?1
             )",
            params![max_events as i64],
        )
    }

    pub fn query_events(
        &self,
        host_filter: Option<&str>,
        category_filter: Option<&str>,
        limit: usize,
    ) -> SqlResult<Vec<AnalyticsEvent>> {
        let host_pat = host_filter
            .map(|h| format!("%{}%", ModuleConfig::normalize_host(h)))
            .unwrap_or_else(|| "%".to_string());
        let cat_exact = category_filter.unwrap_or("");
        let mut stmt = self.conn.prepare(
            "SELECT id, ts_ms, page_host, category, what, how, why, est_bytes_saved
             FROM nk_events
             WHERE page_host LIKE ?1
               AND (?2 = '' OR category = ?2)
             ORDER BY id DESC
             LIMIT ?3",
        )?;
        let rows = stmt
            .query_map(params![host_pat, cat_exact, limit as i64], |r| {
                let cat_s: String = r.get(3)?;
                Ok(AnalyticsEvent {
                    id: r.get(0)?,
                    ts_ms: r.get(1)?,
                    page_host: r.get(2)?,
                    category: EventCategory::from_label(&cat_s),
                    what: r.get(4)?,
                    how: r.get(5)?,
                    why: r.get(6)?,
                    est_bytes_saved: r.get::<_, i64>(7)? as u64,
                })
            })?
            .collect::<SqlResult<Vec<_>>>()?;
        Ok(rows)
    }

    pub fn clear_events(&self) -> SqlResult<()> {
        self.conn.execute("DELETE FROM nk_events", [])?;
        Ok(())
    }

    pub fn summary(&self, recent_limit: usize) -> SqlResult<EventSummary> {
        let (total_events, total_bytes_saved): (i64, i64) = self.conn.query_row(
            "SELECT COUNT(*), COALESCE(SUM(est_bytes_saved), 0) FROM nk_events",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        let mut site_stmt = self.conn.prepare(
            "SELECT page_host,
                    COUNT(*) AS total,
                    SUM(CASE WHEN category IN ('fake_ad_surrogate','anti_adblock_defused') THEN 1 ELSE 0 END) AS faked,
                    SUM(CASE WHEN category IN ('ad_blocked','tracker_blocked') THEN 1 ELSE 0 END) AS blocked,
                    SUM(CASE WHEN category IN ('fingerprint_guard','data_leak_blocked','url_scrubbed') THEN 1 ELSE 0 END) AS leaks,
                    SUM(CASE WHEN category = 'cookie_consent_handled' THEN 1 ELSE 0 END) AS cookies,
                    COALESCE(SUM(est_bytes_saved), 0) AS saved
             FROM nk_events
             GROUP BY page_host
             ORDER BY total DESC
             LIMIT 50",
        )?;

        let by_site = site_stmt
            .query_map([], |r| {
                Ok(SiteStat {
                    page_host: r.get(0)?,
                    total_events: r.get::<_, i64>(1)? as u64,
                    fake_ads_faked: r.get::<_, i64>(2)? as u64,
                    trackers_blocked: r.get::<_, i64>(3)? as u64,
                    leaks_stopped: r.get::<_, i64>(4)? as u64,
                    cookies_handled: r.get::<_, i64>(5)? as u64,
                    est_bytes_saved: r.get::<_, i64>(6)? as u64,
                })
            })?
            .collect::<SqlResult<Vec<_>>>()?;

        let mut recent_stmt = self.conn.prepare(
            "SELECT id, ts_ms, page_host, category, what, how, why, est_bytes_saved
             FROM nk_events
             ORDER BY id DESC
             LIMIT ?1",
        )?;

        let recent = recent_stmt
            .query_map(params![recent_limit as i64], |r| {
                let cat_s: String = r.get(3)?;
                Ok(AnalyticsEvent {
                    id: r.get(0)?,
                    ts_ms: r.get(1)?,
                    page_host: r.get(2)?,
                    category: EventCategory::from_label(&cat_s),
                    what: r.get(4)?,
                    how: r.get(5)?,
                    why: r.get(6)?,
                    est_bytes_saved: r.get::<_, i64>(7)? as u64,
                })
            })?
            .collect::<SqlResult<Vec<_>>>()?;

        Ok(EventSummary {
            total_events: total_events as u64,
            total_bytes_saved: total_bytes_saved as u64,
            by_site,
            recent,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persists_config_and_ring_buffers_events() {
        let store = AnalyticsStore::open_in_memory().unwrap();
        let cfg = ModuleConfig {
            fake_ads_enabled: false,
            ..Default::default()
        };
        store.save_config(&cfg).unwrap();
        assert!(!store.load_config().unwrap().fake_ads_enabled);

        for i in 0..5 {
            store
                .record_event(
                    1000 + i,
                    "news.example.com",
                    EventCategory::FakeAdSurrogate,
                    "fetch() canary to googlesyndication.com",
                    "Returned synthetic 200 OK (0 bytes sent)",
                    "Anti-adblock canary check",
                    48_000,
                    3,
                )
                .unwrap();
        }
        let s = store.summary(10).unwrap();
        assert_eq!(s.total_events, 3);
        assert_eq!(s.by_site[0].fake_ads_faked, 3);
    }
}
