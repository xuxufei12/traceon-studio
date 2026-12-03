mod capture;
mod clipboard;
mod export;
mod history;
mod runtime;
mod sidecar;

use runtime::{data_root, err, Result};
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(Default)]
struct Keys(Mutex<String>);
#[tauri::command]
fn set_shortcut(app: tauri::AppHandle, shortcut: String) -> Result<()> {
    let keys = app.state::<Keys>();
    let mut old = keys.0.lock().map_err(err)?;
    if *old == shortcut {
        return Ok(());
    }
    app.global_shortcut()
        .register(shortcut.as_str())
        .map_err(err)?;
    if !old.is_empty() {
        let _ = app.global_shortcut().unregister(old.as_str());
    }
    *old = shortcut;
    std::fs::write(data_root()?.join("shortcut.txt"), old.as_bytes()).map_err(err)
}
#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

pub fn run() {
    #[cfg(windows)]
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        if let Ok(root) = data_root() {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", root.join("webview"));
        }
    }
    let app = tauri::Builder::default()
        .manage(sidecar::Service::default())
        .manage(runtime::Installer::default())
        .manage(capture::Capture::default())
        .manage(Keys::default())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        capture::trigger(app.clone());
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            #[cfg(not(target_os = "macos"))]
            if let Some(window) = app.get_webview_window("main") {
                window.set_decorations(false)?;
            }
            let handle = app.handle();
            let shortcut = data_root()
                .ok()
                .and_then(|p| std::fs::read_to_string(p.join("shortcut.txt")).ok())
                .unwrap_or_else(|| {
                    if cfg!(target_os = "macos") {
                        "Super+Shift+V"
                    } else {
                        "Alt+Shift+V"
                    }
                    .into()
                });
            if let Err(e) = set_shortcut(handle.clone(), shortcut) {
                eprintln!("global shortcut: {e}");
            }
            let open = MenuItem::with_id(app, "show", "打开 TraceOn Studio", true, None::<&str>)?;
            let snip = MenuItem::with_id(app, "snip", "截图转矢量", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &snip, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .tooltip("TraceOn Studio")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|a, e| match e.id.as_ref() {
                    "show" => capture::show_main(a),
                    "snip" => capture::trigger(a.clone()),
                    "quit" => a.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone())
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            quit_app,
            runtime::probe_runtime,
            runtime::install_runtime,
            runtime::set_data_directory,
            sidecar::start_sidecar,
            capture::begin_snip,
            capture::snip_frame,
            capture::finish_snip,
            capture::cancel_snip,
            set_shortcut,
            export::export_vector,
            export::save_bytes,
            export::save_batch_item,
            clipboard::copy_text,
            history::history_save,
            history::history_list,
            history::history_get,
            history::history_clear
        ])
        .build(tauri::generate_context!())
        .expect("TraceOn Studio startup");
    app.run(|handle, event| {
        if let tauri::RunEvent::Exit = event {
            sidecar::shutdown(handle)
        }
    });
}
