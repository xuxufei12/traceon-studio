use crate::runtime::{err, Result};
use resvg::{tiny_skia, usvg};
use std::path::{Path, PathBuf};

pub fn render(svg: &str, format: &str, scale: u32) -> Result<Vec<u8>> {
    let mut opts = usvg::Options::default();
    opts.fontdb_mut().load_system_fonts();
    opts.font_family = if cfg!(windows) {
        "Microsoft YaHei"
    } else {
        "Helvetica"
    }
    .into();
    // Native rasterizers must never resolve file paths supplied by the input SVG.
    opts.image_href_resolver.resolve_string = Box::new(|_, _| None);
    let tree = usvg::Tree::from_str(svg, &opts).map_err(err)?;
    match format {
        "pdf" => svg2pdf::to_pdf(
            &tree,
            svg2pdf::ConversionOptions::default(),
            svg2pdf::PageOptions::default(),
        )
        .map_err(err),
        "png" if [1, 2, 4, 8].contains(&scale) => {
            let size = tree.size().to_int_size();
            let w = size.width().checked_mul(scale).ok_or("图片过大")?;
            let h = size.height().checked_mul(scale).ok_or("图片过大")?;
            if u64::from(w) * u64::from(h) > 100_000_000 {
                return Err("导出超过一亿像素，请降低倍率。".into());
            }
            let mut pixmap = tiny_skia::Pixmap::new(w, h).ok_or("无法创建画布")?;
            resvg::render(
                &tree,
                tiny_skia::Transform::from_scale(scale as f32, scale as f32),
                &mut pixmap.as_mut(),
            );
            pixmap.encode_png().map_err(err)
        }
        _ => Err("不支持的导出格式或倍率".into()),
    }
}
#[tauri::command]
pub async fn export_vector(path: PathBuf, svg: String, format: String, scale: u32) -> Result<()> {
    tauri::async_runtime::spawn_blocking(move || {
        std::fs::write(path, render(&svg, &format, scale)?).map_err(err)
    })
    .await
    .map_err(err)?
}
#[tauri::command]
pub fn save_bytes(path: PathBuf, bytes: Vec<u8>) -> Result<()> {
    std::fs::write(path, bytes).map_err(err)
}
fn batch_stem(name: &str) -> String {
    let base = Path::new(name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("trace");
    let base = base
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || "-_ .".contains(c) {
                c
            } else {
                '_'
            }
        })
        .collect::<String>();
    let base = base.trim_matches(|c| c == ' ' || c == '.');
    if base.is_empty() {
        return "trace".into();
    }
    let device = base
        .split('.')
        .next()
        .unwrap()
        .trim_end()
        .to_ascii_uppercase();
    if matches!(device.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || device
            .strip_prefix("COM")
            .or_else(|| device.strip_prefix("LPT"))
            .is_some_and(|n| {
                matches!(
                    n,
                    "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
                )
            })
    {
        return format!("_{base}");
    }
    base.to_owned()
}
#[tauri::command]
pub fn save_batch_item(directory: PathBuf, name: String, svg: String) -> Result<String> {
    let base = batch_stem(&name);
    for i in 0..10000 {
        let name = if i == 0 {
            format!("{base}.svg")
        } else {
            format!("{base}-{i}.svg")
        };
        let p = directory.join(name);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&p)
        {
            Ok(mut f) => {
                use std::io::Write;
                if let Err(error) = f.write_all(svg.as_bytes()) {
                    drop(f);
                    let _ = std::fs::remove_file(&p);
                    return Err(err(error));
                }
                return Ok(p.to_string_lossy().into_owned());
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(err(e)),
        }
    }
    Err("同名文件过多".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    const SVG: &str = r##"<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"><rect width="8" height="8" fill="#4689aa"/></svg>"##;
    #[test]
    fn windows_batch_names() {
        for (name, expected) in [
            (".. .png", "trace"),
            ("  .name. .png", "name"),
            ("con.png", "_con"),
            ("CON.extra.png", "_CON.extra"),
            (" AUX .jpg", "_AUX"),
            ("COM10.png", "COM10"),
            ("路:径.png", "路_径"),
            ("NUL.png", "_NUL"),
            ("PrN.jpg", "_PrN"),
        ] {
            assert_eq!(batch_stem(name), expected);
        }
        for i in 1..=9 {
            for prefix in ["com", "LpT"] {
                let s = format!("{prefix}{i}");
                assert_eq!(batch_stem(&format!("{s}.png")), format!("_{s}"));
            }
        }
    }
    #[test]
    fn png_pixels_and_alpha() {
        let v = render(SVG, "png", 4).unwrap();
        let i = image::load_from_memory(&v).unwrap().to_rgba8();
        assert_eq!(i.dimensions(), (96, 64));
        assert_eq!(i.get_pixel(95, 63)[3], 0);
    }
    #[test]
    fn vector_pdf() {
        let v = render(SVG, "pdf", 1).unwrap();
        assert!(v.starts_with(b"%PDF-"));
        assert!(!String::from_utf8_lossy(&v).contains("/Subtype /Image"));
    }
}
