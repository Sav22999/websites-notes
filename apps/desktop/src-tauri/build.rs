fn main() {
    // Declared here, every command needs a permission: see capabilities/
    let commands = &[
        "get_os", "is_started_hidden", "kv_read", "kv_write", "secret_get", "secret_set", "secret_remove", "api_call", "save_file", "open_file",
        "pick_image", "can_capture", "capture_area", "open_capture_settings", "refresh_shadow", "set_title", "tray_icon", "watch_pointer", "quit",
        "can_update", "update_check", "update_download", "update_install", "restart",
    ];
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(commands))).expect("build of Tauri");
}
