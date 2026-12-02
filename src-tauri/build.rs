fn main() {
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons/32x32.png");
    println!("cargo:rerun-if-changed=icons/128x128.png");
    println!("cargo:rerun-if-changed=icons/128x128@2x.png");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    tauri_build::build();

    // When building on x86_64-pc-windows-gnu, webview2-com-sys links dynamically against
    // WebView2Loader.dll. Copy it next to the built binary if found in Cargo's build tree.
    #[cfg(all(target_os = "windows", target_env = "gnu"))]
    {
        use std::env;
        use std::fs;
        use std::path::{Path, PathBuf};

        fn find_webview2_dll(dir: &Path, depth: usize) -> Option<PathBuf> {
            if depth == 0 {
                return None;
            }
            let entries = fs::read_dir(dir).ok()?;
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        if name.eq_ignore_ascii_case("WebView2Loader.dll") {
                            let s = path.to_string_lossy().to_lowercase();
                            if s.contains("x64") {
                                return Some(path);
                            }
                        }
                    }
                } else if path.is_dir() {
                    if let Some(found) = find_webview2_dll(&path, depth - 1) {
                        return Some(found);
                    }
                }
            }
            None
        }

        if let Ok(out_dir) = env::var("OUT_DIR") {
            let out_path = PathBuf::from(&out_dir);
            // target/<profile>/build/<crate>/out -> walk up 3 levels to target/<profile>
            if let Some(profile_dir) = out_path.ancestors().nth(3) {
                let build_dir = profile_dir.join("build");
                let dst = profile_dir.join("WebView2Loader.dll");
                if !dst.exists() {
                    if let Some(src) = find_webview2_dll(&build_dir, 6) {
                        let _ = fs::copy(src, dst);
                    }
                }
            }
        }
    }
}
