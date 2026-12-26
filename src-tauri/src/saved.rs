//! Opening a file that the app saved, and showing where it is. The page names the file, and the core
//! agrees only to files that the app wrote or the person opened in it.

use crate::AppState;
use tauri::State;
use thesis_studio_core::CoreError;

/// Opens a saved file in the program that this computer uses for its kind.
#[tauri::command(async)]
pub fn open_saved(state: State<'_, AppState>, path: String) -> Result<(), String> {
    state.service.may_open_saved(&path)?;
    launch(&path)
}

/// Opens the folder of a saved file, with the file chosen in it.
#[tauri::command(async)]
pub fn show_saved(state: State<'_, AppState>, path: String) -> Result<(), String> {
    state.service.may_show_saved(&path)?;
    show(&path).map_err(|e| failed(&e.to_string()))
}

fn failed(why: &str) -> String {
    CoreError::data("saved_failed", why).into()
}

#[cfg(windows)]
fn launch(path: &str) -> Result<(), String> {
    use windows_sys::Win32::System::Com::{
        CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };
    use windows_sys::Win32::UI::Shell::SE_ERR_NOASSOC;
    // SAFETY: every start that worked is ended on the same thread. Some programs are started through COM.
    let answer = unsafe {
        let began = CoInitializeEx(
            std::ptr::null(),
            (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32,
        );
        let answer = crate::start::execute(path);
        if began >= 0 {
            CoUninitialize();
        }
        answer
    };
    match answer {
        Ok(()) => Ok(()),
        Err(code) if code == SE_ERR_NOASSOC as usize => {
            Err(CoreError::data("saved_no_program", "").into())
        }
        Err(code) => Err(failed(&code.to_string())),
    }
}

#[cfg(not(windows))]
fn launch(path: &str) -> Result<(), String> {
    crate::start::execute(path).map_err(|e| failed(&e))
}

#[cfg(windows)]
fn show(path: &str) -> std::io::Result<()> {
    use std::os::windows::process::CommandExt;
    // Explorer reads this argument in its own way, so it is given as it is. A name cannot hold a quote.
    std::process::Command::new("explorer.exe")
        .raw_arg(format!("/select,\"{path}\""))
        .spawn()
        .map(|_| ())
}

#[cfg(not(windows))]
fn show(path: &str) -> std::io::Result<()> {
    let folder = std::path::Path::new(path)
        .parent()
        .unwrap_or(std::path::Path::new("/"));
    std::process::Command::new("xdg-open")
        .arg(folder)
        .spawn()
        .map(|_| ())
}
