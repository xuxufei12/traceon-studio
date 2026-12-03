use crate::runtime::{err, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{ImageFormat, RgbaImage};
use std::{
    io::Cursor,
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

#[derive(Default)]
struct Session {
    restore_main: bool,
    frame: Option<Arc<RgbaImage>>,
}
#[derive(Default)]
pub struct Capture(Mutex<Option<Session>>);

fn data_url(img: &RgbaImage) -> Result<String> {
    let mut out = Cursor::new(Vec::new());
    img.write_to(&mut out, ImageFormat::Png).map_err(err)?;
    Ok(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(out.into_inner())
    ))
}
pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}
pub fn overlay_closed(app: &AppHandle) {
    let state = app.state::<Capture>();
    let restore = state
        .0
        .lock()
        .ok()
        .and_then(|mut s| s.take())
        .is_some_and(|s| s.restore_main);
    if restore {
        show_main(app);
    }
}
pub fn trigger(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let focused = app
            .get_webview_window("main")
            .is_some_and(|w| w.is_focused().unwrap_or(false));
        if let Err(e) = begin_snip(app.clone(), focused).await {
            let _ = app.emit_to("main", "studio-error", e);
        }
    });
}
#[tauri::command]
pub async fn begin_snip(app: AppHandle, hide_main: bool) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(w) = app.get_webview_window("snip-overlay") {
            return w.set_focus().map_err(err);
        }
        let capture = app.state::<Capture>();
        {
            let mut slot = capture.0.lock().map_err(err)?;
            if slot.is_some() {
                return Ok(());
            }
            *slot = Some(Session::default());
        }
        let result = (|| {
            let pos = app.cursor_position().map_err(err)?;
            let display = app
                .monitor_from_point(pos.x, pos.y)
                .map_err(err)?
                .ok_or("当前显示器不可用")?;
            let scale = if cfg!(target_os = "macos") {
                display.scale_factor()
            } else {
                1.0
            };
            let monitor = xcap::Monitor::from_point((pos.x / scale) as i32, (pos.y / scale) as i32)
                .map_err(err)?;
            if let Some(main) = app
                .get_webview_window("main")
                .filter(|w| hide_main && w.is_visible().unwrap_or(false))
            {
                main.hide().map_err(err)?;
                capture
                    .0
                    .lock()
                    .map_err(err)?
                    .as_mut()
                    .ok_or("截图已取消")?
                    .restore_main = true;
                std::thread::sleep(Duration::from_millis(180));
            }
            let frame = monitor.capture_image().map_err(|e| {
                if cfg!(target_os = "macos") {
                    format!("请在系统设置中允许屏幕录制，然后重启应用。{e}")
                } else {
                    err(e)
                }
            })?;
            capture
                .0
                .lock()
                .map_err(err)?
                .as_mut()
                .ok_or("截图已取消")?
                .frame = Some(Arc::new(frame));
            let w = WebviewWindowBuilder::new(
                &app,
                "snip-overlay",
                WebviewUrl::App("index.html?snip=1".into()),
            )
            .title("TraceOn · 框选截图")
            .decorations(false)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .build()
            .map_err(err)?;
            w.set_position(*display.position()).map_err(err)?;
            w.set_size(*display.size()).map_err(err)?;
            w.show().map_err(err)?;
            // Mapping a hidden HWND onto a monitor with a different DPI may resize it.
            w.set_position(*display.position()).map_err(err)?;
            w.set_size(*display.size()).map_err(err)?;
            w.set_focus().map_err(err)
        })();
        if result.is_err() {
            let _ = cancel_snip(app.clone());
        }
        result
    })
    .await
    .map_err(err)?
}
#[tauri::command]
pub fn snip_frame(app: AppHandle) -> Result<serde_json::Value> {
    let frame = app
        .state::<Capture>()
        .0
        .lock()
        .map_err(err)?
        .as_ref()
        .and_then(|s| s.frame.clone())
        .ok_or("截图已关闭")?;
    Ok(serde_json::json!({"src":data_url(&frame)?,"width":frame.width(),"height":frame.height()}))
}
#[tauri::command]
pub fn cancel_snip(app: AppHandle) -> Result<()> {
    if let Some(window) = app.get_webview_window("snip-overlay") {
        // Keep the session reserved until this window's Destroyed event. A delayed
        // event from a closing overlay must never discard a newly captured frame.
        if let Err(e) = window.close() {
            overlay_closed(&app);
            return Err(err(e));
        }
        return Ok(());
    }
    overlay_closed(&app);
    Ok(())
}
#[tauri::command]
pub fn finish_snip(app: AppHandle, x: u32, y: u32, width: u32, height: u32) -> Result<()> {
    let frame = app
        .state::<Capture>()
        .0
        .lock()
        .map_err(err)?
        .as_ref()
        .and_then(|s| s.frame.clone())
        .ok_or("没有截图")?;
    let w = width.min(frame.width().saturating_sub(x));
    let h = height.min(frame.height().saturating_sub(y));
    if w == 0 || h == 0 {
        return cancel_snip(app);
    }
    let clip = image::imageops::crop_imm(frame.as_ref(), x, y, w, h).to_image();
    let url = data_url(&clip)?;
    cancel_snip(app.clone())?;
    show_main(&app);
    app.emit_to("main", "snip-image", url).map_err(err)
}
