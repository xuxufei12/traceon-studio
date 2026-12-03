use crate::runtime::{data_root, err, Result};
use serde::{Deserialize, Serialize};
use std::fs;
#[derive(Serialize, Deserialize)]
pub struct Entry {
    id: String,
    name: String,
    date: String,
    thumbnail: String,
    raw: String,
    meta: serde_json::Value,
    #[serde(default)]
    source: String,
    #[serde(default)]
    crop: bool,
    #[serde(default)]
    strip: bool,
}
#[tauri::command]
pub fn history_save(entry: Entry) -> Result<()> {
    uuid::Uuid::parse_str(&entry.id).map_err(err)?;
    let dir = data_root()?.join("history");
    fs::create_dir_all(&dir).map_err(err)?;
    let file = dir.join(format!("{}.json", entry.id));
    let tmp = dir.join(format!("{}.tmp", uuid::Uuid::new_v4()));
    fs::write(&tmp, serde_json::to_vec(&entry).map_err(err)?).map_err(err)?;
    fs::rename(tmp, file).map_err(err)
}
#[tauri::command]
pub fn history_list() -> Result<Vec<serde_json::Value>> {
    let dir = data_root()?.join("history");
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut rows = Vec::new();
    for f in fs::read_dir(dir).map_err(err)?.flatten() {
        if f.path().extension().and_then(|s| s.to_str()) != Some("json") {
            continue;
        }
        if let Ok(row) = serde_json::from_slice::<Entry>(&fs::read(f.path()).map_err(err)?) {
            rows.push(serde_json::json!({"id":row.id,"name":row.name,"date":row.date,"thumbnail":row.thumbnail}));
        }
    }
    rows.sort_by(|a, b| b["date"].as_str().cmp(&a["date"].as_str()));
    Ok(rows)
}
#[tauri::command]
pub fn history_get(id: String) -> Result<Entry> {
    uuid::Uuid::parse_str(&id).map_err(err)?;
    serde_json::from_slice(
        &fs::read(data_root()?.join("history").join(format!("{id}.json"))).map_err(err)?,
    )
    .map_err(err)
}
#[tauri::command]
pub fn history_clear() -> Result<()> {
    let dir = data_root()?.join("history");
    if !dir.is_dir() {
        return Ok(());
    }
    for e in fs::read_dir(dir).map_err(err)?.flatten() {
        let p = e.path();
        if p.extension().and_then(|s| s.to_str()) == Some("json")
            && p.file_stem()
                .and_then(|s| s.to_str())
                .and_then(|s| uuid::Uuid::parse_str(s).ok())
                .is_some()
        {
            fs::remove_file(p).map_err(err)?;
        }
    }
    Ok(())
}
