//! Files chosen by the user in the windows of the system. The web view never sees a path it can use.

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use std::path::Path;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

/// Backups with screenshots are large, but a bigger file is not one of ours
const MAX_BACKUP: u64 = 512 * 1024 * 1024;
const MAX_IMAGE: u64 = 64 * 1024 * 1024;

#[derive(Serialize)]
pub struct TextFile {
    name: String,
    text: String,
}

fn check_size(path: &Path, max: u64) -> Result<(), String> {
    let size = std::fs::metadata(path).map_err(|error| error.to_string())?.len();
    if size > max { Err("file too large".into()) } else { Ok(()) }
}

fn name_of(path: &Path) -> String {
    path.file_name().map(|name| name.to_string_lossy().into_owned()).unwrap_or_default()
}

#[tauri::command]
pub async fn save_file(app: AppHandle, name: String, text: String) -> Result<Option<String>, String> {
    let chosen = app.dialog().file().set_file_name(&name).add_filter("Notefox", &["json"]).blocking_save_file();
    let Some(path) = chosen.and_then(|file| file.into_path().ok()) else { return Ok(None) };
    std::fs::write(&path, text).map_err(|error| error.to_string())?;
    Ok(Some(name_of(&path)))
}

#[tauri::command]
pub async fn open_file(app: AppHandle) -> Result<Option<TextFile>, String> {
    let chosen = app.dialog().file().add_filter("Notefox", &["json", "txt"]).blocking_pick_file();
    let Some(path) = chosen.and_then(|file| file.into_path().ok()) else { return Ok(None) };
    check_size(&path, MAX_BACKUP)?;
    let text = std::fs::read_to_string(&path).map_err(|error| error.to_string())?;
    Ok(Some(TextFile { name: name_of(&path), text }))
}

fn to_data_url(bytes: &[u8]) -> Option<String> {
    let kind = match bytes {
        [0x89, b'P', b'N', b'G', ..] => "png",
        [0xff, 0xd8, 0xff, ..] => "jpeg",
        [b'G', b'I', b'F', b'8', ..] => "gif",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "webp",
        [b'B', b'M', ..] => "bmp",
        _ => return None,
    };
    Some(format!("data:image/{kind};base64,{}", STANDARD.encode(bytes)))
}

#[tauri::command]
pub async fn pick_image(app: AppHandle) -> Result<Option<String>, String> {
    let chosen = app.dialog().file().add_filter("PNG, JPEG, WebP, GIF, BMP", &["png", "jpg", "jpeg", "webp", "gif", "bmp"]).blocking_pick_file();
    let Some(path) = chosen.and_then(|file| file.into_path().ok()) else { return Ok(None) };
    check_size(&path, MAX_IMAGE)?;
    let bytes = std::fs::read(&path).map_err(|error| error.to_string())?;
    to_data_url(&bytes).map(Some).ok_or_else(|| "not an image".into())
}

#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

/// Only in the development builds: "denied" for a Mac without the permission, or the path of a program which stands for the one of macOS
#[cfg(target_os = "macos")]
fn test_capture() -> Option<String> {
    if cfg!(debug_assertions) { std::env::var("NOTEFOX_CAPTURE").ok() } else { None }
}

/// Whether macOS lets Notefox see the screen. Without the permission it asks the user, only the first time, and lists Notefox in the settings
#[tauri::command]
pub async fn can_capture() -> bool {
    #[cfg(target_os = "macos")]
    {
        if let Some(test) = test_capture() {
            return test != "denied";
        }
        // SAFETY: two functions of the system without arguments, which can be called from any thread
        unsafe { CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() }
    }
    #[cfg(not(target_os = "macos"))]
    false
}

#[tauri::command]
pub async fn open_capture_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let page = "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture";
        std::process::Command::new("/usr/bin/open").arg(page).status().map(drop).map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    Err("not available on this system".into())
}

/// The tool writes nothing useful when the user presses Esc. The other lines can be remarks of the system, which are not a failure
#[cfg(any(target_os = "macos", test))]
fn find_failure(messages: &str) -> Option<&str> {
    messages.lines().map(str::trim).find(|line| {
        let line = line.to_lowercase();
        ["could not", "cannot", "error", "fail", "declined", "denied"].iter().any(|word| line.contains(word))
    })
}

/// The user draws an area with the tool of macOS. Nothing when they press Esc, an error when the tool cannot do it.
#[tauri::command]
pub async fn capture_area() -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let path = std::env::temp_dir().join(format!("notefox-{}-{:?}.png", std::process::id(), std::time::Instant::now()).replace([' ', '{', '}', ':'], ""));
        let tool = test_capture().unwrap_or_else(|| "/usr/sbin/screencapture".into());
        let file = path.clone();
        let result = tauri::async_runtime::spawn_blocking(move || std::process::Command::new(tool).args(["-i", "-x", "-t", "png"]).arg(file).output()).await;
        let bytes = std::fs::read(&path).ok();
        let _ = std::fs::remove_file(&path);
        let output = result.map_err(|error| error.to_string())?.map_err(|error| error.to_string())?;
        if let Some(bytes) = bytes {
            return to_data_url(&bytes).map(Some).ok_or_else(|| "the capture is not an image".into());
        }
        find_failure(&String::from_utf8_lossy(&output.stderr)).map_or(Ok(None), |failure| Err(failure.into()))
    }
    #[cfg(not(target_os = "macos"))]
    Err("not available on this system".into())
}

#[cfg(test)]
mod tests {
    use super::{find_failure, to_data_url};

    #[test]
    fn recognises_an_image_from_its_content() {
        assert_eq!(to_data_url(&[0x89, b'P', b'N', b'G', 1]).unwrap(), "data:image/png;base64,iVBORwE=");
        assert!(to_data_url(b"<svg onload=alert(1)>").is_none());
        assert!(to_data_url(b"").is_none());
    }

    #[test]
    fn tells_a_failed_capture_from_esc() {
        assert_eq!(find_failure("could not create image from rect\n"), Some("could not create image from rect"));
        assert_eq!(find_failure(""), None);
        assert_eq!(find_failure("2026-12-31 12:27:01.123 screencapture[123:456] a remark of the system\n"), None);
    }
}
