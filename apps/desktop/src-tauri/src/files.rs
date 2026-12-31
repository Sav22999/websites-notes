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

/// The user draws an area with the tool of macOS. Nothing when they press Esc.
#[tauri::command]
pub async fn capture_area() -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let path = std::env::temp_dir().join(format!("notefox-{}-{:?}.png", std::process::id(), std::time::Instant::now()).replace([' ', '{', '}', ':'], ""));
        let tool = path.clone();
        let result = tauri::async_runtime::spawn_blocking(move || std::process::Command::new("/usr/sbin/screencapture").args(["-i", "-x", "-t", "png"]).arg(tool).status()).await;
        let bytes = std::fs::read(&path).ok();
        let _ = std::fs::remove_file(&path);
        result.map_err(|error| error.to_string())?.map_err(|error| error.to_string())?;
        Ok(bytes.and_then(|bytes| to_data_url(&bytes)))
    }
    #[cfg(not(target_os = "macos"))]
    Err("not available on this system".into())
}

#[cfg(test)]
mod tests {
    use super::to_data_url;

    #[test]
    fn recognises_an_image_from_its_content() {
        assert_eq!(to_data_url(&[0x89, b'P', b'N', b'G', 1]).unwrap(), "data:image/png;base64,iVBORwE=");
        assert!(to_data_url(b"<svg onload=alert(1)>").is_none());
        assert!(to_data_url(b"").is_none());
    }
}
