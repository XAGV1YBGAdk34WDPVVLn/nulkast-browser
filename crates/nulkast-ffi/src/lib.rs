//! Thin C ABI FFI bridge linking memory-safe `nulkast-core` into Chromium/Cromite C++.
//! Generated header: `dist/ffi/nulkast_core.h` via `cbindgen`.

use nulkast_core::{
    AnalyticsStore, DecisionAction, EventCategory, ModuleConfig, RequestContext, ShieldEngine,
};
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::{Arc, Mutex, OnceLock, RwLock};

static ENGINE: OnceLock<RwLock<ShieldEngine>> = OnceLock::new();
static CACHED_CONFIG: OnceLock<RwLock<Arc<ModuleConfig>>> = OnceLock::new();
static PROFILE_STORE: OnceLock<Mutex<Option<AnalyticsStore>>> = OnceLock::new();

fn engine() -> &'static RwLock<ShieldEngine> {
    ENGINE.get_or_init(|| RwLock::new(ShieldEngine::new()))
}

fn cached_config() -> &'static RwLock<Arc<ModuleConfig>> {
    CACHED_CONFIG.get_or_init(|| RwLock::new(Arc::new(ModuleConfig::default())))
}

fn profile_store() -> &'static Mutex<Option<AnalyticsStore>> {
    PROFILE_STORE.get_or_init(|| Mutex::new(None))
}

fn apply_config_to_runtime(cfg: ModuleConfig) {
    if let Ok(mut eng) = engine().write() {
        eng.clear_custom_filter_rules();
        if !cfg.custom_filter_rules.is_empty() {
            let joined = cfg.custom_filter_rules.join("\n");
            eng.load_filter_list(&joined);
        }
    }
    if let Ok(mut guard) = cached_config().write() {
        *guard = Arc::new(cfg);
    }
}

fn to_c_string_ptr(s: String) -> *mut c_char {
    match CString::new(s) {
        Ok(cstr) => cstr.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Evaluate a network request from Chromium's URLLoader hook.
/// Returns a newly allocated JSON string (`ShieldDecision`) that MUST be freed with `nk_free_string`.
///
/// # Safety
/// All pointer arguments must be valid null-terminated UTF-8 C strings (or null for cached/default config).
#[no_mangle]
pub unsafe extern "C" fn nk_evaluate_request(
    url_ptr: *const c_char,
    page_host_ptr: *const c_char,
    resource_type_ptr: *const c_char,
    config_json_ptr: *const c_char,
) -> *mut c_char {
    if url_ptr.is_null() || page_host_ptr.is_null() {
        return std::ptr::null_mut();
    }

    let url = match CStr::from_ptr(url_ptr).to_str() {
        Ok(s) => s.to_string(),
        Err(_) => return std::ptr::null_mut(),
    };
    let page_host = match CStr::from_ptr(page_host_ptr).to_str() {
        Ok(s) => s.to_string(),
        Err(_) => return std::ptr::null_mut(),
    };
    let resource_type = if resource_type_ptr.is_null() {
        "other".to_string()
    } else {
        CStr::from_ptr(resource_type_ptr)
            .to_str()
            .unwrap_or("other")
            .to_string()
    };

    let cfg: Arc<ModuleConfig> = if config_json_ptr.is_null() {
        cached_config()
            .read()
            .map(|g| Arc::clone(&g))
            .unwrap_or_else(|_| Arc::new(ModuleConfig::default()))
    } else {
        CStr::from_ptr(config_json_ptr)
            .to_str()
            .ok()
            .and_then(|s| serde_json::from_str::<ModuleConfig>(s).ok())
            .map(Arc::new)
            .unwrap_or_else(|| {
                cached_config()
                    .read()
                    .map(|g| Arc::clone(&g))
                    .unwrap_or_else(|_| Arc::new(ModuleConfig::default()))
            })
    };

    let decision = match engine().read() {
        Ok(eng) => eng.evaluate(
            &RequestContext {
                url,
                page_host,
                resource_type,
            },
            &cfg,
        ),
        Err(_) => return std::ptr::null_mut(),
    };

    match serde_json::to_string(&decision) {
        Ok(s) => to_c_string_ptr(s),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Fast-path request evaluator using the cached runtime `ModuleConfig`.
/// Returns `NULL` immediately when the decision is `Allow` (zero JSON allocation for ~95% of requests).
/// For `Block`, `AllowCleanedUrl`, or `RedirectSurrogate`, returns a JSON string that MUST be freed with `nk_free_string`.
///
/// # Safety
/// `url_ptr`, `page_host_ptr`, and optional `resource_type_ptr` must be valid null-terminated UTF-8 C strings.
#[no_mangle]
pub unsafe extern "C" fn nk_evaluate_request_fast(
    url_ptr: *const c_char,
    page_host_ptr: *const c_char,
    resource_type_ptr: *const c_char,
) -> *mut c_char {
    if url_ptr.is_null() || page_host_ptr.is_null() {
        return std::ptr::null_mut();
    }

    let url = match CStr::from_ptr(url_ptr).to_str() {
        Ok(s) => s.to_string(),
        Err(_) => return std::ptr::null_mut(),
    };
    let page_host = match CStr::from_ptr(page_host_ptr).to_str() {
        Ok(s) => s.to_string(),
        Err(_) => return std::ptr::null_mut(),
    };
    let resource_type = if resource_type_ptr.is_null() {
        "other".to_string()
    } else {
        CStr::from_ptr(resource_type_ptr)
            .to_str()
            .unwrap_or("other")
            .to_string()
    };

    let cfg = cached_config()
        .read()
        .map(|g| Arc::clone(&g))
        .unwrap_or_else(|_| Arc::new(ModuleConfig::default()));

    let decision = match engine().read() {
        Ok(eng) => eng.evaluate(
            &RequestContext {
                url,
                page_host,
                resource_type,
            },
            &cfg,
        ),
        Err(_) => return std::ptr::null_mut(),
    };

    if decision.action == DecisionAction::Allow {
        return std::ptr::null_mut();
    }

    match serde_json::to_string(&decision) {
        Ok(s) => to_c_string_ptr(s),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Update the live cached `ModuleConfig` from JSON (and reload `custom_filter_rules`).
/// Returns `1` on success, `0` on parse/null error.
///
/// # Safety
/// `config_json_ptr` must be a valid null-terminated UTF-8 C string.
#[no_mangle]
pub unsafe extern "C" fn nk_set_config_json(config_json_ptr: *const c_char) -> i32 {
    if config_json_ptr.is_null() {
        return 0;
    }
    let raw = match CStr::from_ptr(config_json_ptr).to_str() {
        Ok(s) => s,
        Err(_) => return 0,
    };
    let cfg: ModuleConfig = match serde_json::from_str(raw) {
        Ok(c) => c,
        Err(_) => return 0,
    };
    apply_config_to_runtime(cfg);
    1
}

/// Return the active cached `ModuleConfig` as JSON. Caller MUST free with `nk_free_string`.
#[no_mangle]
pub extern "C" fn nk_get_config_json() -> *mut c_char {
    let cfg = cached_config()
        .read()
        .map(|g| Arc::clone(&g))
        .unwrap_or_else(|_| Arc::new(ModuleConfig::default()));
    let json = serde_json::to_string(cfg.as_ref()).unwrap_or_else(|_| "{}".into());
    to_c_string_ptr(json)
}

/// Load Adblock Plus / EasyList / EasyPrivacy rules into the live `ShieldEngine`.
/// Returns JSON `FilterLoadStats` (caller MUST free with `nk_free_string`), or NULL on error.
///
/// # Safety
/// `rules_ptr` must be a valid null-terminated UTF-8 C string.
#[no_mangle]
pub unsafe extern "C" fn nk_load_filter_list(rules_ptr: *const c_char) -> *mut c_char {
    if rules_ptr.is_null() {
        return std::ptr::null_mut();
    }
    let raw = match CStr::from_ptr(rules_ptr).to_str() {
        Ok(s) => s,
        Err(_) => return std::ptr::null_mut(),
    };
    let stats = match engine().write() {
        Ok(mut eng) => eng.load_filter_list(raw),
        Err(_) => return std::ptr::null_mut(),
    };
    match serde_json::to_string(&stats) {
        Ok(s) => to_c_string_ptr(s),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Open (or create) the embedded browser-profile SQLite WAL store at `db_path_ptr`
/// (or `":memory:"` for in-memory testing) and hydrate the live cached `ModuleConfig`.
/// Returns `1` on success, `0` on failure.
///
/// # Safety
/// `db_path_ptr` must be a valid null-terminated UTF-8 C string.
#[no_mangle]
pub unsafe extern "C" fn nk_profile_open(db_path_ptr: *const c_char) -> i32 {
    if db_path_ptr.is_null() {
        return 0;
    }
    let path = match CStr::from_ptr(db_path_ptr).to_str() {
        Ok(s) => s,
        Err(_) => return 0,
    };
    let opened = if path == ":memory:" {
        AnalyticsStore::open_in_memory()
    } else {
        AnalyticsStore::open(path)
    };
    let store = match opened {
        Ok(s) => s,
        Err(_) => return 0,
    };
    if let Ok(cfg) = store.load_config() {
        apply_config_to_runtime(cfg);
    }
    if let Ok(mut guard) = profile_store().lock() {
        *guard = Some(store);
        1
    } else {
        0
    }
}

/// Save `ModuleConfig` JSON to both the live cached runtime and the embedded SQLite WAL profile store.
/// Returns `1` on success, `0` on error.
///
/// # Safety
/// `config_json_ptr` must be a valid null-terminated UTF-8 C string.
#[no_mangle]
pub unsafe extern "C" fn nk_profile_save_config_json(config_json_ptr: *const c_char) -> i32 {
    if config_json_ptr.is_null() {
        return 0;
    }
    let raw = match CStr::from_ptr(config_json_ptr).to_str() {
        Ok(s) => s,
        Err(_) => return 0,
    };
    let cfg: ModuleConfig = match serde_json::from_str(raw) {
        Ok(c) => c,
        Err(_) => return 0,
    };
    if let Ok(guard) = profile_store().lock() {
        if let Some(store) = guard.as_ref() {
            if store.save_config(&cfg).is_err() {
                return 0;
            }
        }
    }
    apply_config_to_runtime(cfg);
    1
}

/// Record a local plain-English X-Ray analytics event into the embedded SQLite WAL profile store.
/// Returns the inserted row ID (`> 0`), or `0` if logging is disabled or store is not open.
///
/// # Safety
/// All string pointers must be valid null-terminated UTF-8 C strings.
#[no_mangle]
pub unsafe extern "C" fn nk_profile_record_event(
    ts_ms: i64,
    page_host_ptr: *const c_char,
    category_ptr: *const c_char,
    what_ptr: *const c_char,
    how_ptr: *const c_char,
    why_ptr: *const c_char,
    est_bytes_saved: u64,
) -> i64 {
    if page_host_ptr.is_null()
        || category_ptr.is_null()
        || what_ptr.is_null()
        || how_ptr.is_null()
        || why_ptr.is_null()
    {
        return 0;
    }
    let cfg = cached_config()
        .read()
        .map(|g| Arc::clone(&g))
        .unwrap_or_else(|_| Arc::new(ModuleConfig::default()));
    if !cfg.analytics_logging_enabled {
        return 0;
    }
    let (Ok(host), Ok(cat), Ok(what), Ok(how), Ok(why)) = (
        CStr::from_ptr(page_host_ptr).to_str(),
        CStr::from_ptr(category_ptr).to_str(),
        CStr::from_ptr(what_ptr).to_str(),
        CStr::from_ptr(how_ptr).to_str(),
        CStr::from_ptr(why_ptr).to_str(),
    ) else {
        return 0;
    };

    if let Ok(guard) = profile_store().lock() {
        if let Some(store) = guard.as_ref() {
            return store
                .record_event(
                    ts_ms,
                    host,
                    EventCategory::from_label(cat),
                    what,
                    how,
                    why,
                    est_bytes_saved,
                    cfg.analytics_max_events,
                )
                .unwrap_or(0);
        }
    }
    0
}

/// Return the embedded SQLite WAL `EventSummary` JSON (`total_events`, `total_bytes_saved`, `by_site`, `recent`).
/// Caller MUST free with `nk_free_string`.
#[no_mangle]
pub extern "C" fn nk_profile_summary_json(recent_limit: usize) -> *mut c_char {
    let limit = if recent_limit == 0 { 100 } else { recent_limit };
    if let Ok(guard) = profile_store().lock() {
        if let Some(store) = guard.as_ref() {
            if let Ok(summary) = store.summary(limit) {
                if let Ok(json) = serde_json::to_string(&summary) {
                    return to_c_string_ptr(json);
                }
            }
        }
    }
    to_c_string_ptr(
        r#"{"total_events":0,"total_bytes_saved":0,"by_site":[],"recent":[]}"#.to_string(),
    )
}

/// Clear all local X-Ray events in the embedded SQLite WAL profile store.
/// Returns `1` on success, `0` if store is not open or error.
#[no_mangle]
pub extern "C" fn nk_profile_clear_events() -> i32 {
    if let Ok(guard) = profile_store().lock() {
        if let Some(store) = guard.as_ref() {
            return if store.clear_events().is_ok() { 1 } else { 0 };
        }
    }
    0
}

/// Returns the default `ModuleConfig` as a JSON string. Caller MUST free with `nk_free_string`.
#[no_mangle]
pub extern "C" fn nk_default_config_json() -> *mut c_char {
    let json = serde_json::to_string(&ModuleConfig::default()).unwrap_or_else(|_| "{}".into());
    to_c_string_ptr(json)
}

/// Frees a string returned by any `nk_*` FFI function.
///
/// # Safety
/// `ptr` must have been returned by a `nk_*` FFI function and not previously freed.
#[no_mangle]
pub unsafe extern "C" fn nk_free_string(ptr: *mut c_char) {
    if !ptr.is_null() {
        drop(CString::from_raw(ptr));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ffi_evaluates_surrogate_and_frees_cleanly() {
        let url = CString::new("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js")
            .unwrap();
        let host = CString::new("news.example.com").unwrap();
        let rtype = CString::new("script").unwrap();
        unsafe {
            let out_ptr =
                nk_evaluate_request(url.as_ptr(), host.as_ptr(), rtype.as_ptr(), std::ptr::null());
            assert!(!out_ptr.is_null());
            let json = CStr::from_ptr(out_ptr).to_str().unwrap();
            assert!(json.contains("redirect_surrogate"));
            assert!(json.contains("adsbygoogle"));
            nk_free_string(out_ptr);
        }
    }

    #[test]
    fn ffi_fast_path_returns_null_on_allow_and_persists_profile_events() {
        let mem = CString::new(":memory:").unwrap();
        let ok_url = CString::new("https://example.org/app.js").unwrap();
        let host = CString::new("example.org").unwrap();
        let rtype = CString::new("script").unwrap();
        let cat = CString::new("cookie_consent_handled").unwrap();
        let what = CString::new("OneTrust cookie banner").unwrap();
        let how = CString::new("Auto-clicked Reject All").unwrap();
        let why = CString::new("User default cookie policy is reject_all").unwrap();

        unsafe {
            assert_eq!(nk_profile_open(mem.as_ptr()), 1);

            // Fast-path returns NULL for clean Allow requests (zero JSON allocation)
            let fast = nk_evaluate_request_fast(ok_url.as_ptr(), host.as_ptr(), rtype.as_ptr());
            assert!(fast.is_null());

            let row_id = nk_profile_record_event(
                1700000000,
                host.as_ptr(),
                cat.as_ptr(),
                what.as_ptr(),
                how.as_ptr(),
                why.as_ptr(),
                0,
            );
            assert!(row_id > 0);

            let summary_ptr = nk_profile_summary_json(10);
            assert!(!summary_ptr.is_null());
            let summary_json = CStr::from_ptr(summary_ptr).to_str().unwrap();
            assert!(summary_json.contains("cookie_consent_handled"));
            assert!(summary_json.contains("\"cookies_handled\":1"));
            nk_free_string(summary_ptr);

            assert_eq!(nk_profile_clear_events(), 1);
        }
    }
}
