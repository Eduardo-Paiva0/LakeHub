fn main() {
    tauri_build::build();

    #[cfg(target_os = "windows")]
    {
        if let Ok(out_dir) = std::env::var("OUT_DIR") {
            let out_path = std::path::Path::new(&out_dir);
            for candidate in ["libresource.a", "resource.lib"] {
                let res_lib = out_path.join(candidate);
                if res_lib.exists() {
                    println!("cargo:rustc-link-arg-tests={}", res_lib.display());
                    break;
                }
            }
        }
    }
}
