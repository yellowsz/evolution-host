// src-tauri/src/main.rs
// Tauri 2.x entry point for evolution-host desktop app.
//
// When the user double-clicks the app icon, this launches the
// embedded server (src/server.ts via tsx) in a background thread,
// then opens a WebView pointing at http://localhost:3939.
//
// Data lives in the OS-standard app-data dir (managed by Tauri),
// so uninstalling doesn't drop user data into the trash by accident.

use std::process::{Child, Command};
use std::sync::Mutex;

static SERVER: Mutex<Option<Child>> = Mutex::new(None);

fn spawn_server(app: &tauri::AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    // Resolve a per-user data directory; on macOS ~/Library/Application Support,
    // on Linux ~/.local/share, on Windows %APPDATA%.
    let data_dir = app
        .path_resolver()
        .app_data_dir()
        .ok_or("could not resolve app data dir")?;
    std::fs::create_dir_all(&data_dir)?;
    let port = 3939u16;

    let mut cmd = Command::new("npx");
    cmd.args(["tsx", "src/server.ts"])
        .env("PORT", port.to_string())
        .env("WEB_BOOT", "1")
        .env("NODE_ENV", "production")
        // Tauri doesn't chdir for us — keep the project root.
        .current_dir(app.package_info().crate_name.clone_or("."))
        // Inherit stdout/stderr so users see logs in the terminal.
        .stdout(std::process::Stdio::inherit())
        .stderr(std::process::Stdio::inherit());

    let child = cmd.spawn()?;
    *SERVER.lock().unwrap() = Some(child);
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            spawn_server(&app.handle()).expect("failed to spawn server");
            Ok(())
        })
        .on_window_event(|event| {
            // On window close, terminate the server child.
            if let tauri::WindowEvent::CloseRequested { .. } = event.event() {
                if let Ok(mut guard) = SERVER.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
