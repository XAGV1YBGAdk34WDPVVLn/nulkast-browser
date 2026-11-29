use nulkast_core::{
    compiler, ModuleConfig, RequestContext, ShieldEngine, SurrogateRegistry,
};
use std::env;
use std::fs;
use std::path::PathBuf;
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

fn cmd_compile(out_dir: &PathBuf) -> std::io::Result<()> {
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

fn cmd_package_all(out_root: &PathBuf) -> std::io::Result<()> {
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
    let webui_src = PathBuf::from("webui");
    if webui_src.exists() {
        for target in ["windows", "linux", "android"] {
            copy_dir_recursive(&webui_src, &out_root.join(target).join("webui"))?;
        }
    }

    println!(
        "[ok] Staged Windows 11, Linux & Android bundles in {}",
        out_root.display()
    );
    Ok(())
}

fn copy_dir_recursive(src: &PathBuf, dst: &PathBuf) -> std::io::Result<()> {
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
