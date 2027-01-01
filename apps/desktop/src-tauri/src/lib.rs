mod api;
mod files;
#[cfg(target_os = "macos")]
mod mac;
mod storage;
mod tray;
mod update;

use std::collections::HashMap;
use tauri::{ipc::Response, AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const HIDDEN: &str = "--hidden";
/// Name of the entry in the Keychain, the Credential Manager or the Secret Service
const SERVICE: &str = "eu.notefox.desktop";

/// Another folder only in the development builds, so that the tests never touch the real notes and the real account
fn test_folder() -> Option<std::path::PathBuf> {
    if cfg!(debug_assertions) { std::env::var_os("NOTEFOX_DATA_DIR").map(Into::into) } else { None }
}

#[tauri::command]
fn get_os() -> &'static str {
    match std::env::consts::OS {
        "macos" => "mac",
        "windows" => "windows",
        _ => "linux",
    }
}

#[tauri::command]
fn is_started_hidden(app: AppHandle) -> bool {
    let is_updated = update::take_reopen(&app);
    !is_updated && std::env::args().any(|argument| argument == HIDDEN)
}

#[tauri::command]
async fn kv_read(storage: State<'_, storage::Storage>, keys: Vec<String>) -> Result<HashMap<String, String>, String> {
    storage.read(&keys).map_err(|error| error.to_string())
}

#[tauri::command]
async fn kv_write(storage: State<'_, storage::Storage>, changes: HashMap<String, Option<String>>) -> Result<(), String> {
    storage.write(&changes).map_err(|error| error.to_string())
}

fn secret(key: &str) -> Result<keyring::Entry, String> {
    // Each test folder has its own session: a copy for tests never finds the account used in another one
    let service = test_folder().map_or_else(|| SERVICE.into(), |folder| format!("{SERVICE}.test:{}", folder.display()));
    keyring::Entry::new(&service, key).map_err(|error| error.to_string())
}

#[tauri::command]
async fn secret_get(key: String) -> Result<Option<String>, String> {
    match secret(&key)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
async fn secret_set(key: String, value: String) -> Result<(), String> {
    secret(&key)?.set_password(&value).map_err(|error| error.to_string())
}

#[tauri::command]
async fn secret_remove(key: String) -> Result<(), String> {
    match secret(&key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

#[tauri::command]
async fn api_call(api: State<'_, api::Api>, request: api::Request) -> Result<api::Response, String> {
    api.call(request).await
}

#[tauri::command]
fn tray_icon(app: AppHandle, choice: String) -> Response {
    Response::new(tray::icon(&app, &choice).to_vec())
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

/// With a new title macOS puts the three buttons of the window back in its corner. Drawing the window again moves them where they were.
#[tauri::command]
fn set_title(window: WebviewWindow, title: String) -> Result<(), String> {
    window.set_title(&title).map_err(|error| error.to_string())?;
    #[cfg(target_os = "macos")]
    mac::draw_again(&window)?;
    Ok(())
}

/// Only on macOS: elsewhere the page knows by itself where the pointer is
#[tauri::command]
fn watch_pointer(window: WebviewWindow, tooltip: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return mac::watch_pointer(&window, tooltip);
    #[cfg(not(target_os = "macos"))]
    Err(format!("not needed by {} for {tooltip:?}", window.label()))
}

/// Only on macOS, for the windows without a frame
#[tauri::command]
fn refresh_shadow(window: WebviewWindow) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return mac::refresh_shadow(&window);
    #[cfg(not(target_os = "macos"))]
    Err(format!("not needed by {}", window.label()))
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn create_main_window(app: &AppHandle) -> tauri::Result<()> {
    // Shown by the interface when it is ready, so that an empty window is never seen
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Notefox")
        .inner_size(1280.0, 800.0)
        .min_inner_size(400.0, 480.0)
        .center()
        .visible(false)
        .disable_drag_drop_handler();
    #[cfg(target_os = "macos")]
    let window = window
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(20.0, 26.0));
    // The bar with the menus is drawn by the interface
    #[cfg(not(target_os = "macos"))]
    let window = window.decorations(false).shadow(true);
    window.background_throttling(tauri::utils::config::BackgroundThrottlingPolicy::Disabled).build()?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // The first plugin: a second start only wakes up the app which is already open
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_main(app)))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_autostart::Builder::new().args([HIDDEN]).build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let folder = match test_folder() {
                Some(folder) => folder,
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&folder)?;
            app.manage(storage::Storage::open(&folder.join("notefox.db"))?);
            app.manage(api::Api::new());
            app.manage(update::Updates::default());
            // Installed packages register it by themselves; this covers the AppImage and the development builds
            #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let _ = app.deep_link().register_all();
            }
            #[cfg(windows)]
            tray::watch(app.handle().clone());
            create_main_window(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_os, is_started_hidden, kv_read, kv_write, secret_get, secret_set, secret_remove, api_call, files::save_file, files::open_file,
            files::pick_image, files::can_capture, files::capture_area, files::open_capture_settings, refresh_shadow, set_title, tray_icon, watch_pointer, quit,
            update::can_update, update::update_check, update::update_download, update::update_install, update::restart
        ])
        .build(tauri::generate_context!())
        .expect("Notefox cannot start")
        .run(|app, event| match event {
            // Without a code it was not asked by quit(): the interface saves everything first
            RunEvent::ExitRequested { code: None, api, .. } => {
                api.prevent_exit();
                let _ = app.emit("quit-request", ());
            }
            #[cfg(target_os = "macos")]
            // A click on the Dock. The sticky notes do not count: they stay on the screen when the main window is closed
            RunEvent::Reopen { .. } => {
                if app.get_webview_window("main").is_some_and(|window| !window.is_visible().unwrap_or(true)) {
                    show_main(app);
                }
            }
            _ => {}
        });
}
