mod capture;
mod clipboard;
mod export;
mod history;
mod runtime;
mod sidecar;
#[cfg(windows)]
mod windows_frame;

use runtime::{data_root, err, Result};
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;

#[derive(Default, Clone, Copy, serde::Serialize, serde::Deserialize)]
#[serde(default)]
struct CloseOptions {
    close_to_tray: bool,
    notified: bool,
}
struct CloseSettings(Mutex<CloseOptions>);
fn save_close(options: &CloseOptions) -> Result<()> {
    let dir = data_root()?;
    let tmp = dir.join("window-preferences.tmp");
    std::fs::write(&tmp, serde_json::to_vec(options).map_err(err)?).map_err(err)?;
    std::fs::rename(tmp, dir.join("window-preferences.json")).map_err(err)
}
#[tauri::command]
fn get_close_to_tray(state: tauri::State<'_, CloseSettings>) -> Result<bool> {
    Ok(state.0.lock().map_err(err)?.close_to_tray)
}
#[tauri::command]
fn set_close_to_tray(state: tauri::State<'_, CloseSettings>, enabled: bool) -> Result<()> {
    let mut options = state.0.lock().map_err(err)?;
    let updated = CloseOptions {
        close_to_tray: enabled,
        ..*options
    };
    save_close(&updated)?;
    *options = updated;
    Ok(())
}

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
#[cfg(windows)]
#[tauri::command]
fn set_maximize_hitbox(bounds: Option<[i32; 4]>) {
    if let Ok(mut current) = windows_frame::MAXIMIZE.lock() {
        *current = bounds;
    }
}

pub fn run() {
    // The project shortcut explicitly selects its prepared runtime. A plain
    // distributed executable uses its portable marker or the installed location.
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() == Some(std::ffi::OsStr::new("--data-dir")) {
        if let Some(path) = args
            .next()
            .map(std::path::PathBuf::from)
            .filter(|p| p.is_absolute())
        {
            std::env::set_var("TRACEON_DATA_DIR", path);
        }
    }
    #[cfg(windows)]
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        if let Ok(root) = data_root() {
            std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", root.join("webview"));
        }
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| capture::show_main(app)))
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
            let close = data_root().ok()
                .and_then(|root| std::fs::read(root.join("window-preferences.json")).ok())
                .and_then(|v| serde_json::from_slice(&v).ok()).unwrap_or_default();
            app.manage(CloseSettings(Mutex::new(close)));
            #[cfg(not(target_os = "macos"))]
            if let Some(window) = app.get_webview_window("main") {
                window.set_decorations(false)?;
                #[cfg(windows)]
                windows_frame::configure(&window)?;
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
            if window.label() == "snip-overlay" && matches!(event, tauri::WindowEvent::Destroyed) {
                capture::overlay_closed(window.app_handle());
            }
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let state = window.state::<CloseSettings>();
                    if let Ok(mut options) = state.0.lock() {
                        if options.close_to_tray && window.hide().is_ok() {
                            if !options.notified && window.app_handle().notification().builder()
                                .title("TraceOn Studio 已收起到托盘")
                                .body("再次打开快捷方式即可返回工作台。要完全退出，请在托盘菜单中选择退出。")
                                .show().is_ok() {
                                options.notified = true;
                                let _ = save_close(&options);
                            }
                            return;
                        }
                    }
                    window.app_handle().exit(0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            #[cfg(windows)]
            set_maximize_hitbox,
            quit_app,
            get_close_to_tray,
            set_close_to_tray,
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
