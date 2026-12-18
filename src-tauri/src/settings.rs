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

fn read(path: &Path) -> Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("{}: {error}", path.display())),
    }
}

fn parse<T: serde::de::DeserializeOwned>(path: &Path, text: &str) -> Result<T> {
    serde_json::from_str(text).map_err(|error| format!("{}: {error}", path.display()))
}

fn write(path: &Path, value: &impl Serialize, previous: Option<&str>) -> Result<String> {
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
    migrate_registry(&path, &storage(app)?.join("libraries.json"))?;
    Ok(path)
}

fn migrate_registry(path: &Path, legacy: &Path) -> Result<()> {
    if !path.try_exists().map_err(message)? {
        let roots: Vec<String> = match read(legacy)? {
            Some(text) => parse(legacy, &text)?,
            None => vec![],
        };
        write(path, &roots, None)?;
    }
    Ok(())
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
    fn migrates_registry_only_once_and_keeps_removals() {
        let folder = tempdir().unwrap();
        let legacy = folder.path().join("old.json");
        let path = folder.path().join("libraries.json");
        fs::write(&legacy, r#"["/Work","/Personal"]"#).unwrap();
        migrate_registry(&path, &legacy).unwrap();
        let roots = libraries(&path).unwrap();
        assert_eq!(roots, ["/Work", "/Personal"]);
        update_libraries(&path, &roots, &[]).unwrap();
        migrate_registry(&path, &legacy).unwrap();
        assert!(libraries(&path).unwrap().is_empty());
        assert!(update_libraries(&path, &roots, &roots).is_err());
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
