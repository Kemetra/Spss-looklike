#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The Windows installer asks for R this way, before there is a window.
    if let Some(code) = thesis_studio_lib::get_r_for_installer() {
        std::process::exit(code);
    }
    thesis_studio_lib::run();
}
