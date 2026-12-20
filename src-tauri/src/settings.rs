use crate::{library, message, storage, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

pub fn directory(app: &AppHandle) -> Result<PathBuf> {
    let directory = app.path().config_dir().map_err(message)?.join("notolith");
    fs::create_dir_all(&directory).map_err(message)?;
    Ok(directory)
}

pub(super) fn read(path: &Path) -> Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("{}: {error}", path.display())),
    }
}

pub(super) fn parse<T: serde::de::DeserializeOwned>(path: &Path, text: &str) -> Result<T> {
    serde_json::from_str(text).map_err(|error| format!("{}: {error}", path.display()))
}

pub(super) fn write(path: &Path, value: &impl Serialize, previous: Option<&str>) -> Result<String> {
    let mut text = serde_json::to_string_pretty(value).map_err(message)?;
    text.push('\n');
    if Some(text.as_str()) != previous {
        library::atomic_write(path, text.as_bytes(), previous)
            .map_err(|error| format!("{}: {error}", path.display()))?;
    }
    Ok(text)
}

pub fn registry(app: &AppHandle) -> Result<PathBuf> {
    let path = directory(app)?.join("libraries.json");
    if !path.try_exists().map_err(message)? {
        write(&path, &Vec::<String>::new(), None)?;
    }
    Ok(path)
}

pub fn libraries(path: &Path) -> Result<Vec<String>> {
    parse(path, &fs::read_to_string(path).map_err(message)?)
}

pub fn update_libraries(path: &Path, roots: &[String], updated: &[String]) -> Result<()> {
    let previous = fs::read_to_string(path).map_err(message)?;
    if parse::<Vec<String>>(path, &previous)? != roots {
        return Err("Library list changed on disk".into());
    }
    write(path, &updated, Some(&previous))?;
    Ok(())
}

fn save_library_order(path: &Path, roots: &[String], order: &[String]) -> Result<()> {
    let mut existing = roots.to_vec();
    let mut proposed = order.to_vec();
    existing.sort_unstable();
    proposed.sort_unstable();
    if existing != proposed {
        return Err("Invalid library order".into());
    }
    update_libraries(path, roots, order)
}

#[tauri::command]
pub fn reorder_libraries(app: AppHandle, roots: Vec<String>, order: Vec<String>) -> Result<()> {
    save_library_order(&registry(&app)?, &roots, &order)
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Document {
    Settings,
    Drafts,
}

impl Document {
    fn path(self, app: &AppHandle) -> Result<PathBuf> {
        match self {
            Self::Settings => Ok(directory(app)?.join("settings.json")),
            Self::Drafts => Ok(storage(app)?.join("drafts.json")),
        }
    }
}

#[derive(Serialize)]
pub struct Stored {
    value: Value,
    revision: String,
}

fn revision(text: &str) -> String {
    blake3::hash(text.as_bytes()).to_hex().to_string()
}

fn load(path: &Path) -> Result<Option<Stored>> {
    let Some(text) = read(path)? else {
        return Ok(None);
    };
    Ok(Some(Stored {
        value: parse(path, &text)?,
        revision: revision(&text),
    }))
}

fn save(path: &Path, value: &Value, expected: Option<&str>) -> Result<String> {
    let previous = read(path)?;
    if previous.as_deref().map(revision).as_deref() != expected {
        return Err(format!("{}: File changed on disk", path.display()));
    }
    Ok(revision(&write(path, value, previous.as_deref())?))
}

#[tauri::command]
pub async fn load_document(app: AppHandle, document: Document) -> Result<Option<Stored>> {
    load(&document.path(&app)?)
}

#[tauri::command]
pub async fn save_document(
    app: AppHandle,
    document: Document,
    value: Value,
    expected: Option<String>,
) -> Result<String> {
    save(&document.path(&app)?, &value, expected.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::tempdir;

    #[test]
    fn registry_keeps_removals_and_rejects_stale_changes() {
        let folder = tempdir().unwrap();
        let path = folder.path().join("libraries.json");
        fs::write(&path, r#"["/Work","/Personal"]"#).unwrap();
        let roots = libraries(&path).unwrap();
        assert_eq!(roots, ["/Work", "/Personal"]);
        update_libraries(&path, &roots, &[]).unwrap();
        assert!(libraries(&path).unwrap().is_empty());
        assert!(update_libraries(&path, &roots, &roots).is_err());
    }

    #[test]
    fn library_order_only_allows_existing_paths_and_rejects_stale_changes() {
        let folder = tempdir().unwrap();
        let path = folder.path().join("libraries.json");
        let roots = vec![String::from("/Work/Notes"), String::from("/Home/Notes")];
        let order = vec![roots[1].clone(), roots[0].clone()];
        assert!(save_library_order(&path, &roots, &order).is_err());
        write(&path, &roots, None).unwrap();
        save_library_order(&path, &roots, &order).unwrap();
        assert_eq!(libraries(&path).unwrap(), order);
        assert!(save_library_order(&path, &roots, &roots).is_err());
        assert!(save_library_order(&path, &order, &roots[..1]).is_err());
        let duplicate = vec![roots[0].clone(), roots[0].clone()];
        assert!(save_library_order(&path, &order, &duplicate).is_err());
        let replacement = vec![roots[0].clone(), String::from("/Unregistered")];
        assert!(save_library_order(&path, &order, &replacement).is_err());
        assert_eq!(libraries(&path).unwrap(), order);
        fs::write(&path, "{broken").unwrap();
        assert!(save_library_order(&path, &order, &roots).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "{broken");
    }

    #[test]
    fn pretty_prints_private_json_and_protects_external_edits() {
        let folder = tempdir().unwrap();
        let path = folder.path().join("settings.json");
        assert!(load(&path).unwrap().is_none());
        let value = json!({"general": {"automatic": false}});
        let first = save(&path, &value, None).unwrap();
        let loaded = load(&path).unwrap().unwrap();
        assert_eq!(loaded.value, value);
        assert_eq!(loaded.revision, first);
        assert!(fs::read_to_string(&path)
            .unwrap()
            .contains("\n  \"general\""));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(path.metadata().unwrap().permissions().mode() & 0o077, 0);
        }
        save(&path, &json!({}), Some(&first)).unwrap();
        assert!(save(&path, &value, Some(&first)).is_err());
        fs::write(&path, "{broken").unwrap();
        assert!(load(&path).is_err());
        assert!(save(&path, &value, None).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "{broken");
    }
}
