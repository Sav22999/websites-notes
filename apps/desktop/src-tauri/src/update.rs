//! New versions of the app. The list is on the website; a package is installed only when it is signed with the key of Notefox
//! (see `plugins.updater` in tauri.conf.json) and only when the user asks for it.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::utils::{config::BundleType, platform::bundle_type};
use tauri::{ipc::Channel, AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

const PACKAGE: &str = "package";
/// Left before an update: the window has to come back also when Notefox had been started hidden
const REOPEN: &str = "reopen";

#[derive(Default)]
pub struct Updates(Mutex<Option<Update>>);

impl Updates {
    fn found(&self) -> Result<Update, String> {
        self.0.lock().unwrap().clone().ok_or_else(|| "no update".into())
    }
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_cache_dir().map_err(text)?.join("update"))
}

fn text(error: impl std::fmt::Display) -> String {
    error.to_string()
}

/// Not in the development builds, in the packages made by others, or in an app opened from the disk image without installing it
#[tauri::command]
pub fn can_update() -> bool {
    let is_installed = !cfg!(target_os = "macos")
        || std::env::current_exe().is_ok_and(|path| !path.starts_with("/Volumes") && !path.to_string_lossy().contains("/AppTranslocation/"));
    let is_ours = matches!(bundle_type(), Some(BundleType::App | BundleType::Nsis | BundleType::Deb | BundleType::AppImage));
    !cfg!(debug_assertions) && is_installed && is_ours
}

/// The new version, if there is one
#[tauri::command]
pub async fn update_check(app: AppHandle, updates: State<'_, Updates>) -> Result<Option<String>, String> {
    let found = app.updater_builder().timeout(Duration::from_secs(30)).build().map_err(text)?.check().await.map_err(text)?;
    if found.is_none() {
        // What had been downloaded is now this version
        let _ = std::fs::remove_dir_all(folder(&app)?);
    }
    let version = found.as_ref().map(|update| update.version.clone());
    *updates.0.lock().unwrap() = found;
    Ok(version)
}

/// Kept on the disk, so that it is downloaded only once. `progress` goes from 0 to 100
#[tauri::command]
pub async fn update_download(app: AppHandle, updates: State<'_, Updates>, progress: Channel<u64>) -> Result<(), String> {
    let mut update = updates.found()?;
    let folder = folder(&app)?;
    let package = folder.join(PACKAGE);
    if std::fs::read(&package).is_ok_and(|bytes| update.verify(&bytes).is_ok()) {
        return Ok(());
    }
    update.timeout = Some(Duration::from_secs(30 * 60));
    let (mut received, mut last) = (0, 0);
    let bytes = update
        .download(
            |size, total| {
                received += size as u64;
                let percent = total.filter(|total| *total > 0).map_or(0, |total| (received * 100 / total).min(100));
                if percent > last {
                    last = percent;
                    let _ = progress.send(percent);
                }
            },
            || (),
        )
        .await
        .map_err(text)?;
    std::fs::create_dir_all(&folder).map_err(text)?;
    std::fs::write(&package, bytes).map_err(text)
}

/// On Windows it ends the program, and the installer starts the new one; elsewhere the program has to be started again
#[tauri::command]
pub async fn update_install(app: AppHandle, updates: State<'_, Updates>) -> Result<(), String> {
    let update = updates.found()?;
    let folder = folder(&app)?;
    let (package, reopen) = (folder.join(PACKAGE), folder.join(REOPEN));
    std::fs::write(&reopen, "").map_err(text)?;
    let result = tauri::async_runtime::spawn_blocking(move || install(&update, &package)).await.map_err(text)?;
    if result.is_err() {
        let _ = std::fs::remove_file(reopen);
    }
    result
}

fn install(update: &Update, package: &Path) -> Result<(), String> {
    let bytes = std::fs::read(package).map_err(text)?;
    #[cfg(target_os = "linux")]
    if matches!(bundle_type(), Some(BundleType::Deb)) {
        update.verify(&bytes).map_err(text)?;
        return install_deb(package);
    }
    // The signature is verified here too
    update.install(&bytes).map_err(text)
}

/// The system asks for the password in its own window. The plugin would go on with a window of its own when the user gives up
#[cfg(target_os = "linux")]
fn install_deb(package: &Path) -> Result<(), String> {
    let status = std::process::Command::new("pkexec").args(["/usr/bin/dpkg", "-i"]).arg(package).status().map_err(text)?;
    match status.code() {
        Some(0) => Ok(()),
        Some(126) => Err("cancelled".into()),
        code => Err(format!("dpkg ended with {code:?}")),
    }
}

/// True only once, at the first start after an update
pub fn take_reopen(app: &AppHandle) -> bool {
    folder(app).is_ok_and(|folder| std::fs::remove_file(folder.join(REOPEN)).is_ok())
}

#[tauri::command]
pub fn restart(app: AppHandle) {
    #[cfg(target_os = "macos")]
    if open_after_the_end().is_ok() {
        return app.exit(0);
    }
    app.request_restart();
}

/// macOS opens the app, as with a double click: an app started by another one can stay behind the other windows, without the keyboard
#[cfg(target_os = "macos")]
fn open_after_the_end() -> Result<(), String> {
    let program = std::env::current_exe().map_err(text)?;
    let app = program.ancestors().nth(3).filter(|path| path.extension().is_some_and(|end| end == "app")).ok_or("not in an .app")?;
    std::process::Command::new("/bin/sh")
        .args(["-c", r#"while kill -0 "$1" 2> /dev/null; do sleep 0.1; done; exec /usr/bin/open "$2""#, "sh", &std::process::id().to_string()])
        .arg(app)
        .spawn()
        .map(|_| ())
        .map_err(text)
}
