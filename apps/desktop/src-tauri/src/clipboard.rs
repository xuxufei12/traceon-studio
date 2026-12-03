use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;
#[tauri::command]
pub fn copy_text(app: AppHandle, text: String) -> Result<(), String> {
    if text.trim_start().starts_with("<svg") {
        if app
            .clipboard()
            .write_html(text.as_str(), Some(text.as_str()))
            .is_ok()
        {
            return Ok(());
        }
    }
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}
