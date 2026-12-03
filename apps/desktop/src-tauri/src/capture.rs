use crate::runtime::{err, Result};
use base64::{engine::general_purpose::STANDARD, Engine};
use image::{DynamicImage, ImageFormat, RgbaImage};
use std::{io::Cursor, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
#[derive(Default)]
pub struct Capture(Mutex<Option<RgbaImage>>);
fn data_url(img: &RgbaImage) -> Result<String> {
    let mut out = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(img.clone())
        .write_to(&mut out, ImageFormat::Png)
        .map_err(err)?;
    Ok(format!(
        "data:image/png;base64,{}",
        STANDARD.encode(out.into_inner())
    ))
}
pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
pub fn trigger(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        if let Err(e) = begin_snip(app.clone()).await {
            show_main(&app);
            let _ = app.emit_to("main", "studio-error", e);
        }
    });
}
#[tauri::command]
pub async fn begin_snip(app: AppHandle) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move ||{
        if let Some(win)=app.get_webview_window("snip-overlay"){return win.set_focus().map_err(err)}
        let pos=app.cursor_position().map_err(err)?;
        let display=app.monitor_from_point(pos.x,pos.y).map_err(err)?.ok_or("当前显示器不可用")?;
        let scale=if cfg!(target_os="macos") {display.scale_factor()} else {1.0};
        let monitor=xcap::Monitor::from_point((pos.x/scale) as i32,(pos.y/scale) as i32).map_err(err)?;
        let shot=monitor.capture_image().map_err(|e|if cfg!(target_os="macos") {
            format!("无法截屏，请在「系统设置 → 隐私与安全性 → 屏幕录制」允许 TraceOn Studio，然后重启应用。{e}")
        } else {err(e)})?;
        *app.state::<Capture>().0.lock().map_err(err)?=Some(shot);
        let w=WebviewWindowBuilder::new(&app,"snip-overlay",WebviewUrl::App("index.html?snip=1".into()))
            .title("TraceOn · 框选截图").decorations(false).always_on_top(true).skip_taskbar(true).resizable(false).visible(false).build().map_err(err)?;
        w.set_position(*display.position()).map_err(err)?;
        w.set_size(*display.size()).map_err(err)?;
        w.show().map_err(err)?;w.set_focus().map_err(err)
    }).await.map_err(err)?
}
#[tauri::command]
pub fn snip_frame(app: AppHandle) -> Result<serde_json::Value> {
    let cap = app.state::<Capture>();
    let guard = cap.0.lock().map_err(err)?;
    let frame = guard.as_ref().ok_or("截图已关闭")?;
    Ok(serde_json::json!({"src":data_url(frame)?,"width":frame.width(),"height":frame.height()}))
}
#[tauri::command]
pub fn cancel_snip(app: AppHandle) -> Result<()> {
    app.state::<Capture>().0.lock().map_err(err)?.take();
    if let Some(w) = app.get_webview_window("snip-overlay") {
        w.close().map_err(err)?;
    }
    Ok(())
}
#[tauri::command]
pub fn finish_snip(app: AppHandle, x: u32, y: u32, width: u32, height: u32) -> Result<()> {
    let frame = app
        .state::<Capture>()
        .0
        .lock()
        .map_err(err)?
        .take()
        .ok_or("没有截图")?;
    let w = width.min(frame.width().saturating_sub(x));
    let h = height.min(frame.height().saturating_sub(y));
    if w == 0 || h == 0 {
        return cancel_snip(app);
    }
    let clip = image::imageops::crop_imm(&frame, x, y, w, h).to_image();
    if let Some(win) = app.get_webview_window("snip-overlay") {
        win.close().map_err(err)?;
    }
    show_main(&app);
    app.emit_to("main", "snip-image", data_url(&clip)?)
        .map_err(err)
}
