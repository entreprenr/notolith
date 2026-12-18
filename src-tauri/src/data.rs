use crate::library::move_path;
use std::{
    fs, io,
    os::unix::fs::DirBuilderExt,
    path::{Path, PathBuf},
};
use tauri::{App, AppHandle, Manager, WebviewWindowBuilder};

pub fn directory(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().data_dir()?.join("notolith"))
}

pub fn create_window(app: &App) -> tauri::Result<()> {
    let destination = directory(app.handle())?;
    let legacy = app.path().app_data_dir()?;
    migrate(&legacy, &destination).map_err(|error| {
        io::Error::new(
            error.kind(),
            format!(
                "Cannot migrate {} to {}: {error}",
                legacy.display(),
                destination.display()
            ),
        )
    })?;
    WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
        .data_directory(destination)
        .build()?;
    Ok(())
}

fn is_directory(path: &Path) -> io::Result<bool> {
    match path.symlink_metadata() {
        Ok(metadata) if metadata.is_dir() => Ok(true),
        Ok(_) => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("Expected a directory at {}", path.display()),
        )),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

fn database_name(path: &Path) -> Option<String> {
    let name = path.file_name()?.to_str()?;
    for suffix in ["-wal", "-shm", "-journal", ""] {
        if let Some(database) = name.strip_suffix(suffix) {
            if database.ends_with(".sqlite") {
                return Some(database.to_owned());
            }
        }
    }
    None
}

fn migrate(legacy: &Path, destination: &Path) -> io::Result<()> {
    let exists = is_directory(destination)?;
    if !is_directory(legacy)? {
        if !exists {
            fs::DirBuilder::new()
                .recursive(true)
                .mode(0o700)
                .create(destination)?;
        }
        return Ok(());
    }
    if !exists {
        return move_path(legacy, destination);
    }

    // Never attach a legacy journal to a different SQLite database.
    let mut existing_databases = std::collections::HashSet::new();
    for entry in fs::read_dir(destination)? {
        if let Some(database) = database_name(&entry?.path()) {
            existing_databases.insert(database);
        }
    }
    for entry in fs::read_dir(legacy)? {
        let entry = entry?;
        let target = destination.join(entry.file_name());
        if database_name(&target).is_some_and(|name| existing_databases.contains(&name)) {
            continue;
        }
        match move_path(&entry.path(), &target) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
                eprintln!(
                    "Keeping conflicting application data at {}",
                    entry.path().display()
                );
            }
            Err(error) => return Err(error),
        }
    }
    if fs::read_dir(legacy)?.next().is_none() {
        fs::remove_dir(legacy)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn moves_complete_profile_once_before_webkit_starts() {
        let home = tempdir().unwrap();
        let old = home.path().join("com.entreprenr.notolith");
        let new = home.path().join("notolith");
        let files = [
            "drafts.json",
            "index.sqlite",
            "localstorage/webkit",
            "codex/state",
            "servers/tool",
            "recovery/one.md",
        ];
        for name in files {
            let path = old.join(name);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, name).unwrap();
        }
        migrate(&old, &new).unwrap();
        migrate(&old, &new).unwrap();
        assert!(!old.exists());
        for name in files {
            assert_eq!(fs::read_to_string(new.join(name)).unwrap(), name);
        }
    }

    #[test]
    fn merges_missing_entries_without_overwriting_or_combining_profiles() {
        let home = tempdir().unwrap();
        let old = home.path().join("old");
        let new = home.path().join("new");
        migrate(&old, &new).unwrap();
        assert!(new.is_dir());
        for path in [&old, &new] {
            fs::create_dir_all(path.join("codex")).unwrap();
            fs::write(path.join("drafts.json"), path.to_str().unwrap()).unwrap();
        }
        fs::write(new.join("index.sqlite"), "current").unwrap();
        fs::write(old.join("index.sqlite-wal"), "old").unwrap();
        fs::write(old.join("codex/state"), "private").unwrap();
        fs::write(old.join("libraries.json"), "[]").unwrap();
        migrate(&old, &new).unwrap();
        migrate(&old, &new).unwrap();
        assert!(new.join("libraries.json").exists());
        assert!(old.join("index.sqlite-wal").exists());
        assert!(old.join("codex/state").exists());
        for path in [&old, &new] {
            assert_eq!(
                fs::read_to_string(path.join("drafts.json")).unwrap(),
                path.to_str().unwrap()
            );
        }
    }

    #[test]
    fn unsafe_destination_leaves_legacy_profile_intact() {
        let home = tempdir().unwrap();
        let old = home.path().join("old");
        let new = home.path().join("new");
        fs::create_dir(&old).unwrap();
        fs::write(old.join("drafts.json"), "{}").unwrap();
        std::os::unix::fs::symlink(home.path(), &new).unwrap();
        assert!(migrate(&old, &new).is_err());
        assert!(old.join("drafts.json").exists());
    }
}
