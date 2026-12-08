#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    inkdown_tauri_lib::run()
}
