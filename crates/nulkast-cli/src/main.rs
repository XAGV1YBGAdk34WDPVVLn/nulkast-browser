use nulkast_core::{
    compiler, ModuleConfig, RequestContext, ShieldEngine, SurrogateRegistry,
};
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process;

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() < 2 {
        print_usage();
        process::exit(1);
    }

    match args[1].as_str() {
        "compile" => {
            let out_dir = arg_value(&args, "--out").unwrap_or_else(|| "dist/standalone".into());
            if let Err(e) = cmd_compile(&PathBuf::from(out_dir)) {
                eprintln!("[error] compile failed: {e}");
                process::exit(1);
            }
        }
        "package-all" => {
            let out_dir = arg_value(&args, "--out").unwrap_or_else(|| "dist".into());
            if let Err(e) = cmd_package_all(&PathBuf::from(out_dir)) {
                eprintln!("[error] package-all failed: {e}");
                process::exit(1);
            }
        }
        "check-url" => {
            let url = args.get(2).cloned().unwrap_or_default();
            let host = arg_value(&args, "--host").unwrap_or_else(|| "example.com".into());
            let rtype = arg_value(&args, "--type").unwrap_or_else(|| "script".into());
            let engine = ShieldEngine::new();
            let cfg = ModuleConfig::default();
            let d = engine.evaluate(
                &RequestContext {
                    url,
                    page_host: host,
                    resource_type: rtype,
                },
                &cfg,
            );
            println!("{}", serde_json::to_string_pretty(&d).unwrap());
        }
        "list-surrogates" => {
            let reg = SurrogateRegistry::default();
            println!("{}", serde_json::to_string_pretty(reg.list()).unwrap());
        }
        _ => {
            print_usage();
            process::exit(1);
        }
    }
}

fn print_usage() {
    eprintln!("nulkast-cli commands:");
    eprintln!("  compile --out <dir>            Compile native Cromite filter list, UserScript & default config");
    eprintln!("  package-all --out <dir>        Stage Windows 11, Linux & Android self-contained bundles");
    eprintln!("  check-url <url> [--host H]     Evaluate a URL against NulKast Shield & Surrogate engine");
    eprintln!("  list-surrogates                Print all built-in synthetic 200 OK surrogates as JSON");
}

fn arg_value(args: &[String], flag: &str) -> Option<String> {
    args.iter()
        .position(|a| a == flag)
        .and_then(|i| args.get(i + 1).cloned())
}

fn cmd_compile(out_dir: &Path) -> std::io::Result<()> {
    fs::create_dir_all(out_dir)?;
    let cfg = ModuleConfig::default();

    let filter_list = compiler::compile_cromite_filter_list();
    fs::write(out_dir.join("nulkast-filters.txt"), filter_list)?;

    let userscript = compiler::compile_document_start_userscript(&cfg);
    fs::write(out_dir.join("nulkast-shield.user.js"), userscript)?;

    let cfg_json = serde_json::to_string_pretty(&cfg).unwrap();
    fs::write(out_dir.join("nulkast-default-config.json"), cfg_json)?;

    let surrogates_json = serde_json::to_string_pretty(SurrogateRegistry::default().list()).unwrap();
    fs::write(out_dir.join("nulkast-surrogates.json"), surrogates_json)?;

    println!("[ok] Compiled NulKast shield assets to {}", out_dir.display());
    Ok(())
}

fn cmd_package_all(out_root: &Path) -> std::io::Result<()> {
    let standalone = out_root.join("standalone");
    cmd_compile(&standalone)?;

    for target in ["windows", "linux", "android"] {
        let dir = out_root.join(target);
        fs::create_dir_all(&dir)?;
        fs::copy(
            standalone.join("nulkast-filters.txt"),
            dir.join("nulkast-filters.txt"),
        )?;
        fs::copy(
            standalone.join("nulkast-shield.user.js"),
            dir.join("nulkast-shield.user.js"),
        )?;
        fs::copy(
            standalone.join("nulkast-default-config.json"),
            dir.join("nulkast-default-config.json"),
        )?;
    }

    // Copy platform installers and managed policy if present
    let copies = [
        (
            "packaging/policies/nulkast_managed_policy.json",
            "windows/nulkast_managed_policy.json",
        ),
        (
            "packaging/windows/install-nulkast-browser.ps1",
            "windows/install-nulkast-browser.ps1",
        ),
        (
            "packaging/policies/nulkast_managed_policy.json",
            "linux/nulkast_managed_policy.json",
        ),
        (
            "packaging/linux/install-nulkast-browser.sh",
            "linux/install-nulkast-browser.sh",
        ),
        (
            "packaging/android/provision-android.sh",
            "android/provision-android.sh",
        ),
    ];

    for (src, rel_dst) in copies {
        let src_path = PathBuf::from(src);
        if src_path.exists() {
            fs::copy(src_path, out_root.join(rel_dst))?;
        }
    }

    // Bundle zero-CDN chrome://nulkast Hub WebUI into each platform package
    // Also generate a zero-CORS single-file `nulkast-hub.html` and MV3 DNR ruleset +
    // content script inside `webui/` so `--load-extension=.../webui` provides live
    // network blocking, in-page shield injection, and real-time Threat Radar telemetry.
    let webui_src = PathBuf::from("webui");
    if webui_src.exists() {
        let single_html = build_single_file_hub_html(&webui_src)?;
        let dnr_json = compiler::compile_mv3_dnr_rules_json();
        for target in ["windows", "linux", "android"] {
            let webui_dst = out_root.join(target).join("webui");
            copy_dir_recursive(&webui_src, &webui_dst)?;
            fs::write(webui_dst.join("nulkast-hub.html"), &single_html)?;
            fs::write(webui_dst.join("dnr-rules.json"), &dnr_json)?;
            fs::copy(
                standalone.join("nulkast-shield.user.js"),
                webui_dst.join("nulkast-shield.user.js"),
            )?;
        }
    }

    println!(
        "[ok] Staged Windows 11, Linux & Android bundles in {}",
        out_root.display()
    );
    Ok(())
}

fn discover_registry_view_files(registry_src: &str) -> Vec<String> {
    let mut files = Vec::new();
    for line in registry_src.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with("import ") {
            continue;
        }
        if let Some(from_idx) = trimmed.find("from ") {
            let tail = trimmed[from_idx + 5..].trim();
            let quote = tail.chars().next();
            if quote == Some('\'') || quote == Some('"') {
                let q = quote.unwrap();
                if let Some(end_idx) = tail[1..].find(q) {
                    let rel = &tail[1..1 + end_idx];
                    if let Some(fname) = rel.strip_prefix("./") {
                        files.push(fname.to_string());
                    }
                }
            }
        }
    }
    files
}

fn build_single_file_hub_html(webui_dir: &Path) -> std::io::Result<String> {
    let css = fs::read_to_string(webui_dir.join("styles.css"))?;
    let registry_raw = fs::read_to_string(webui_dir.join("views/registry.js"))?;
    let view_files = discover_registry_view_files(&registry_raw);

    let mut bundled_views = String::new();
    for fname in &view_files {
        let view_src = fs::read_to_string(webui_dir.join("views").join(fname))?;
        bundled_views.push_str(&strip_es_module_syntax(&view_src));
        bundled_views.push('\n');
    }
    let registry_js = strip_es_module_syntax(&registry_raw);
    let app_js = strip_es_module_syntax(&fs::read_to_string(webui_dir.join("app.js"))?);

    Ok(format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'none'; img-src 'self' data:;" />
  <title>NulKast Browser Hub (chrome://nulkast)</title>
  <style>{css}</style>
</head>
<body>
  <header class="nk-topbar">
    <div class="nk-topbar-inner">
      <div class="nk-brand">
        <span class="nk-logo" aria-hidden="true">NK</span>
        <div class="nk-brand-text">
          <div class="nk-brand-row">
            <h1>NulKast</h1>
            <span class="nk-brand-tag">LOCAL</span>
          </div>
          <p class="nk-sub">Zero-Telemetry Privacy Shield &amp; Start Hub</p>
        </div>
      </div>
      <nav id="nk-nav" class="nk-nav" aria-label="NulKast views"></nav>
    </div>
  </header>

  <main id="nk-view-root" class="nk-main"></main>

  <footer class="nk-footer">
    <div class="nk-footer-inner">
      <span>NulKast Browser · Zero Telemetry · Zero Cloud Sync · Google Vault Ready</span>
      <span id="nk-transport-badge" class="nk-badge"></span>
    </div>
  </footer>

  <script>
(function() {{
  'use strict';
  {bundled_views}
  {registry_js}
  {app_js}
}})();
  </script>
</body>
</html>
"#
    ))
}

fn strip_es_module_syntax(src: &str) -> String {
    let mut out = Vec::new();
    let mut in_multiline_import = false;
    for line in src.lines() {
        let trimmed = line.trim();
        if in_multiline_import {
            if trimmed.ends_with(';') || trimmed.contains(" from ") {
                in_multiline_import = false;
            }
            continue;
        }
        if trimmed.starts_with("import ") {
            if !trimmed.ends_with(';') && !trimmed.contains(" from ") {
                in_multiline_import = true;
            }
            continue;
        }
        let cleaned = line
            .replace("export default ", "")
            .replace("export const ", "const ")
            .replace("export let ", "let ")
            .replace("export function ", "function ");
        out.push(cleaned);
    }
    out.join("\n")
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let target = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovers_views_from_registry_dynamically() {
        let sample = "import { aView } from './a.js';\nimport { bView } from \"./b.js\";\nexport const VIEW_REGISTRY = [aView, bView];\n";
        assert_eq!(
            discover_registry_view_files(sample),
            vec!["a.js".to_string(), "b.js".to_string()]
        );
    }

    #[test]
    fn strips_single_and_multiline_imports_and_exports() {
        let sample = "import {\n  foo,\n  bar\n} from './x.js';\nexport const x = 1;\nexport function f() {}\n";
        let stripped = strip_es_module_syntax(sample);
        assert!(!stripped.contains("import"));
        assert!(stripped.contains("const x = 1;"));
        assert!(stripped.contains("function f() {}"));
    }
}
