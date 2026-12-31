//! The icon in the menu bar or next to the clock: which drawing, how big, and the colour of the taskbar on Windows
use tauri::AppHandle;

#[cfg(target_os = "macos")]
macro_rules! sizes {
    ($name:literal) => {
        [(44, include_bytes!(concat!("../icons/tray/", $name, "-44.png")).as_slice())]
    };
}
#[cfg(not(target_os = "macos"))]
macro_rules! sizes {
    ($name:literal) => {
        [
            (16, include_bytes!(concat!("../icons/tray/", $name, "-16.png")).as_slice()),
            (20, include_bytes!(concat!("../icons/tray/", $name, "-20.png")).as_slice()),
            (24, include_bytes!(concat!("../icons/tray/", $name, "-24.png")).as_slice()),
            (32, include_bytes!(concat!("../icons/tray/", $name, "-32.png")).as_slice()),
            (48, include_bytes!(concat!("../icons/tray/", $name, "-48.png")).as_slice()),
        ]
    };
}

/// The PNG with at least these pixels, or the biggest one
fn find(choice: &str, is_bar_dark: bool, pixels: u32) -> &'static [u8] {
    let sizes = match choice {
        "white" => sizes!("white"),
        "black" => sizes!("black"),
        "orange" => sizes!("orange"),
        "green" => sizes!("green"),
        // The Mac gives its own colour to the black one
        _ if is_bar_dark && !cfg!(target_os = "macos") => sizes!("white"),
        _ => sizes!("black"),
    };
    sizes.iter().find(|(size, _)| *size >= pixels).unwrap_or(&sizes[sizes.len() - 1]).1
}

pub fn icon(app: &AppHandle, choice: &str) -> &'static [u8] {
    // Windows shows 16 px, more with a bigger scale. The panels of Linux make the biggest one smaller
    let pixels = if cfg!(windows) {
        let scale = app.primary_monitor().ok().flatten().map_or(1.0, |monitor| monitor.scale_factor());
        (16.0 * scale).round() as u32
    } else {
        u32::MAX
    };
    find(choice, is_bar_dark(), pixels)
}

/// On Linux the colour of the panel is not known: most of them are dark
#[cfg(not(windows))]
fn is_bar_dark() -> bool {
    true
}

#[cfg(windows)]
pub use taskbar::watch;
#[cfg(windows)]
use taskbar::is_dark as is_bar_dark;

/// The taskbar has a colour of its own, which can be different from the one of the apps
#[cfg(windows)]
mod taskbar {
    use tauri::{AppHandle, Emitter};
    use windows_sys::{
        core::{w, PCWSTR},
        Win32::System::Registry::{
            RegCloseKey, RegGetValueW, RegNotifyChangeKeyValue, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_NOTIFY, REG_NOTIFY_CHANGE_LAST_SET, RRF_RT_REG_DWORD,
        },
    };

    const COLORS: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");

    pub fn is_dark() -> bool {
        let mut is_light = 0u32;
        let mut size = size_of::<u32>() as u32;
        // SAFETY: the value is read in a number of four bytes, and `size` says so
        let result = unsafe {
            RegGetValueW(HKEY_CURRENT_USER, COLORS, w!("SystemUsesLightTheme"), RRF_RT_REG_DWORD, std::ptr::null_mut(), (&raw mut is_light).cast(), &mut size)
        };
        // Without the value the taskbar is dark, as in the first versions of Windows 10
        result != 0 || is_light == 0
    }

    /// Tells the interface when the colours of Windows change
    pub fn watch(app: AppHandle) {
        std::thread::spawn(move || {
            let mut key: HKEY = std::ptr::null_mut();
            // SAFETY: the key is used only by this thread, and closed at the end
            unsafe {
                if RegOpenKeyExW(HKEY_CURRENT_USER, COLORS, 0, KEY_NOTIFY, &mut key) != 0 {
                    return;
                }
                // It waits here until something changes
                while RegNotifyChangeKeyValue(key, 0, REG_NOTIFY_CHANGE_LAST_SET, std::ptr::null_mut(), 0) == 0 {
                    let _ = app.emit("taskbar-color", ());
                }
                RegCloseKey(key);
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::find;

    #[test]
    fn has_a_different_drawing_for_each_choice() {
        let all: std::collections::HashSet<_> = ["white", "black", "orange", "green"].map(|choice| find(choice, true, 16)).into();
        assert_eq!(all.len(), 4);
        for dark in [true, false] {
            assert_eq!(find("orange", dark, 16), find("orange", true, 16));
            let expected = if dark && !cfg!(target_os = "macos") { "white" } else { "black" };
            assert_eq!(find("auto", dark, 16), find(expected, dark, 16));
            assert_eq!(find("something else", dark, 16), find("auto", dark, 16));
        }
    }

    #[test]
    fn takes_the_size_of_the_screen() {
        let width = |pixels| u32::from_be_bytes(find("auto", true, pixels)[16..20].try_into().unwrap());
        #[cfg(target_os = "macos")]
        assert_eq!([16, 100].map(width), [44, 44]);
        #[cfg(not(target_os = "macos"))]
        assert_eq!([16, 18, 24, 28, 40, 100].map(width), [16, 20, 24, 32, 48, 48]);
    }
}
