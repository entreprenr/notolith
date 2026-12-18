use std::{
    fs, io,
    os::unix::fs::{symlink, DirBuilderExt},
    path::{Path, PathBuf},
};
use tauri::{App, AppHandle, Manager, WebviewWindowBuilder};

pub fn directory(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().data_dir()?.join("notolith"))
}

pub fn create_window(app: &App) -> tauri::Result<()> {
    let profile = directory(app.handle())?;
    let cache = crate::cache(app.handle()).map_err(io::Error::other)?;
    prepare_profile(&profile, &cache)?;
    WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
        .data_directory(profile)
        .build()?;
    Ok(())
}

fn prepare_profile(profile: &Path, cache: &Path) -> io::Result<()> {
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(profile)?;
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(cache)?;
    if profile.canonicalize()? == cache.canonicalize()? {
        return Ok(());
    }
    // Wry gives WebKitGTK one base directory for both persistent state and caches.
    for name in ["WebKitCache", "CacheStorage"] {
        let link = profile.join(name);
        let target = cache.join(name);
        if link.is_dir() && !link.is_symlink() {
            if target.try_exists()? {
                eprintln!("Keeping existing WebKit directory at {}", link.display());
                continue;
            }
            crate::library::move_path(&link, &target)?;
        }
        fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&target)?;
        if link.is_symlink() {
            if fs::read_link(&link)? == target {
                continue;
            }
            fs::remove_file(&link)?;
        }
        symlink(&target, &link)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn redirects_existing_webkit_cache_without_losing_files() {
        let home = tempdir().unwrap();
        let profile = home.path().join("data");
        let cache = home.path().join("cache");
        fs::create_dir_all(profile.join("WebKitCache")).unwrap();
        fs::write(profile.join("WebKitCache/test"), "cached").unwrap();
        prepare_profile(&profile, &cache).unwrap();
        assert!(profile.join("WebKitCache").is_symlink());
        assert_eq!(
            fs::read_to_string(cache.join("WebKitCache/test")).unwrap(),
            "cached"
        );
    }

    #[test]
    fn clearing_or_changing_cache_preserves_the_profile() {
        let home = tempdir().unwrap();
        let profile = home.path().join("data");
        let cache = home.path().join("cache");
        prepare_profile(&profile, &cache).unwrap();
        fs::write(profile.join("drafts.json"), "{}").unwrap();
        fs::write(profile.join("cookies"), "session").unwrap();
        for name in ["WebKitCache", "CacheStorage"] {
            fs::write(profile.join(name).join("test"), "cached").unwrap();
            assert!(cache.join(name).join("test").exists());
        }
        fs::remove_dir_all(&cache).unwrap();
        prepare_profile(&profile, &cache).unwrap();
        assert!(profile.join("WebKitCache").is_dir());
        let other = home.path().join("other");
        prepare_profile(&profile, &other).unwrap();
        assert_eq!(
            fs::read_link(profile.join("CacheStorage")).unwrap(),
            other.join("CacheStorage")
        );
        assert_eq!(
            fs::read_to_string(profile.join("cookies")).unwrap(),
            "session"
        );
        assert_eq!(
            fs::read_to_string(profile.join("drafts.json")).unwrap(),
            "{}"
        );
    }
}
