use std::{mem::size_of_val, sync::Mutex};
use tauri::WebviewWindow;
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
    Graphics::{
        Dwm::{
            DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND, DWMWCP_ROUND,
        },
        Gdi::ScreenToClient,
    },
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::*,
    },
};

// Physical client coordinates measured by the webview, including per-monitor DPI.
pub static MAXIMIZE: Mutex<Option<[i32; 4]>> = Mutex::new(None);

fn corners(hwnd: HWND, maximized: bool) {
    let pref = if maximized {
        DWMWCP_DONOTROUND
    } else {
        DWMWCP_ROUND
    };
    // Older DWM versions ignore this optional Windows 11 preference.
    unsafe {
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            (&pref as *const i32).cast(),
            size_of_val(&pref) as u32,
        );
    }
}

unsafe extern "system" fn frame(
    hwnd: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    id: usize,
    _: usize,
) -> LRESULT {
    match msg {
        WM_NCHITTEST => {
            let mut pt = POINT {
                x: lp as i16 as i32,
                y: (lp >> 16) as i16 as i32,
            };
            if ScreenToClient(hwnd, &mut pt) != 0 {
                if let Some([l, t, r, b]) = MAXIMIZE.lock().ok().and_then(|v| *v) {
                    if (l..r).contains(&pt.x) && (t..b).contains(&pt.y) {
                        return HTMAXBUTTON as LRESULT;
                    }
                }
            }
        }
        WM_SIZE if wp != SIZE_MINIMIZED as usize => corners(hwnd, wp == SIZE_MAXIMIZED as usize),
        WM_NCDESTROY => {
            RemoveWindowSubclass(hwnd, Some(frame), id);
        }
        _ => (),
    }
    // Tao sizes maximized clients to the monitor work area and Wry supplies DPI-aware resize grips.
    DefSubclassProc(hwnd, msg, wp, lp)
}

pub fn configure(window: &WebviewWindow) -> tauri::Result<()> {
    window.set_shadow(true)?;
    let hwnd = window.hwnd()?.0 as HWND;
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let native = style | (WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX) as isize;
        if style != native {
            SetWindowLongPtrW(hwnd, GWL_STYLE, native);
            SetWindowPos(
                hwnd,
                std::ptr::null_mut(),
                0,
                0,
                0,
                0,
                SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
            );
        }
        SetWindowSubclass(hwnd, Some(frame), 1, 0);
        corners(hwnd, IsZoomed(hwnd) != 0);
    }
    Ok(())
}
