//! Thin C ABI FFI bridge linking memory-safe `nulkast-core` into Chromium/Cromite C++.
//! Generated header: `dist/ffi/nulkast_core.h` via `cbindgen`.

use nulkast_core::{ModuleConfig, RequestContext, ShieldEngine};
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::OnceLock;

static ENGINE: OnceLock<ShieldEngine> = OnceLock::new();

fn engine() -> &'static ShieldEngine {
    ENGINE.get_or_init(ShieldEngine::new)
}

/// Evaluate a network request from Chromium's URLLoader hook.
/// Returns a newly allocated JSON string (`ShieldDecision`) that MUST be freed with `nk_free_string`.
///
/// # Safety
/// All pointer arguments must be valid null-terminated UTF-8 C strings (or null for default config).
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

    let cfg: ModuleConfig = if config_json_ptr.is_null() {
        ModuleConfig::default()
    } else {
        CStr::from_ptr(config_json_ptr)
            .to_str()
            .ok()
            .and_then(|s| serde_json::from_str(s).ok())
            .unwrap_or_default()
    };

    let decision = engine().evaluate(
        &RequestContext {
            url,
            page_host,
            resource_type,
        },
        &cfg,
    );

    match serde_json::to_string(&decision).ok().and_then(|s| CString::new(s).ok()) {
        Some(cstr) => cstr.into_raw(),
        None => std::ptr::null_mut(),
    }
}

/// Returns the default `ModuleConfig` as a JSON string. Caller MUST free with `nk_free_string`.
#[no_mangle]
pub extern "C" fn nk_default_config_json() -> *mut c_char {
    let json = serde_json::to_string(&ModuleConfig::default()).unwrap_or_else(|_| "{}".into());
    match CString::new(json) {
        Ok(cstr) => cstr.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

/// Frees a string returned by `nk_evaluate_request` or `nk_default_config_json`.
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
        let url = CString::new("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js").unwrap();
        let host = CString::new("news.example.com").unwrap();
        let rtype = CString::new("script").unwrap();
        unsafe {
            let out_ptr = nk_evaluate_request(url.as_ptr(), host.as_ptr(), rtype.as_ptr(), std::ptr::null());
            assert!(!out_ptr.is_null());
            let json = CStr::from_ptr(out_ptr).to_str().unwrap();
            assert!(json.contains("redirect_surrogate"));
            assert!(json.contains("adsbygoogle"));
            nk_free_string(out_ptr);
        }
    }
}
