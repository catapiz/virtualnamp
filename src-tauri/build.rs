const COMMANDS: &[&str] = &["server_info", "music_dir", "allow_roots", "scan_dir", "stat_files", "tray_now", "global_keys", "open_external"];

fn main() {
    // Los comandos propios se declaran para poder permitirlos en capabilities/default.json
    // (la interfaz se carga desde http://127.0.0.1, que Tauri trata como origen remoto).
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("error al preparar la compilación");
}
