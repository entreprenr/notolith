use semver::Version;
use std::fs;
use std::io::{self, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use tempfile::NamedTempFile;

const APPLICATION_ID: &str = "com.entreprenr.notolith";
const ICON: &[u8] = include_bytes!("../icons/128x128.png");
const VERSION_KEY: &str = "X-Notolith-Version=";

fn fit_width_command(desktop_id: &str) -> Option<&'static str> {
    match desktop_id {
        "org.gnome.Papers.desktop" => Some("papers --named-dest=FitWidth"),
        "org.gnome.Evince.desktop" | "evince.desktop" => Some("evince --named-dest=FitWidth"),
        _ => None,
    }
}

pub fn open_pdf_at_fit_width(path: &Path) -> bool {
    use gio::{prelude::AppInfoExt, AppInfo, AppInfoCreateFlags};

    let Some(command) = AppInfo::default_for_type("application/pdf", false)
        .and_then(|viewer| viewer.id())
        .and_then(|id| fit_width_command(&id))
    else {
        return false;
    };
    AppInfo::create_from_commandline(command, None, AppInfoCreateFlags::NONE)
        .and_then(|viewer| viewer.launch(&[gio::File::for_path(path)], gio::AppLaunchContext::NONE))
        .is_ok()
}

pub fn launch_environment(version: &Version) -> tauri::Env {
    let mut environment = tauri::Env::default();
    let (Some(image), Some(directory)) = (&mut environment.appimage, &environment.appdir) else {
        return environment;
    };
    if !std::env::current_exe().is_ok_and(|executable| executable.starts_with(directory)) {
        return environment;
    }
    if let Some(data) = dirs::data_dir() {
        match register_appimage(&data, Path::new(image), version) {
            Ok(path) => *image = path.into_os_string(),
            Err(error) => eprintln!("Could not update Notolith desktop entry: {error}"),
        }
    }
    environment
}

fn updated_path(image: &Path, version: &Version) -> Option<PathBuf> {
    let previous = image
        .file_name()?
        .to_str()?
        .strip_prefix("Notolith-")?
        .strip_suffix("-x64.AppImage")?;
    let previous = Version::parse(previous).ok()?;
    if !previous.cmp_precedence(version).is_lt() || !image.symlink_metadata().ok()?.is_file() {
        return None;
    }
    Some(image.with_file_name(format!("Notolith-{version}-x64.AppImage")))
}

fn register_appimage(data: &Path, image: &Path, version: &Version) -> io::Result<PathBuf> {
    let applications = data.join("applications");
    let existing = fs::read_to_string(applications.join(format!("{APPLICATION_ID}.desktop")))
        .unwrap_or_default();
    let installed = existing
        .lines()
        .find_map(|line| line.strip_prefix(VERSION_KEY))
        .and_then(|value| Version::parse(value).ok());
    if installed.is_some_and(|previous| previous.cmp_precedence(version).is_gt()) {
        return Ok(image.to_owned());
    }

    let Some(updated) = updated_path(image, version) else {
        install(data, image, version)?;
        return Ok(image.to_owned());
    };
    if let Err(error) = crate::library::move_path(image, &updated) {
        eprintln!("Keeping AppImage at {}: {error}", image.display());
        install(data, image, version)?;
        return Ok(image.to_owned());
    }
    if let Err(error) = install(data, &updated, version) {
        crate::library::move_path(&updated, image)?;
        return Err(error);
    }
    Ok(updated)
}

fn executable_field(image: &Path) -> io::Result<String> {
    let path = image
        .to_str()
        .filter(|value| !value.contains(['\n', '\r']))
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "Invalid launcher path"))?;
    // The desktop entry parser unescapes backslashes before Exec quoting and field codes.
    let mut quoted = String::from("\"");
    for character in path.chars() {
        match character {
            '\\' => quoted.push_str(r"\\\\"),
            '"' | '`' | '$' => {
                quoted.push_str(r"\\");
                quoted.push(character);
            }
            '%' => quoted.push_str("%%"),
            _ => quoted.push(character),
        }
    }
    quoted.push('"');
    Ok(quoted)
}

fn update_file(directory: &Path, filename: &str, contents: &[u8]) -> io::Result<()> {
    let path = directory.join(filename);
    if fs::read(&path).is_ok_and(|existing| existing == contents) {
        return Ok(());
    }
    fs::create_dir_all(directory)?;
    let mut file = NamedTempFile::new_in(directory)?;
    file.write_all(contents)?;
    file.as_file()
        .set_permissions(fs::Permissions::from_mode(0o644))?;
    file.persist(path)?;
    Ok(())
}

fn install(data: &Path, image: &Path, version: &Version) -> io::Result<()> {
    let applications = data.join("applications");
    let executable = executable_field(&image.canonicalize()?)?;
    let directory = data.join("icons/hicolor/128x128/apps");
    let icon_name = format!("{APPLICATION_ID}.png");
    let icon = directory.join(&icon_name);
    let icon = icon
        .to_str()
        .filter(|path| !path.contains(['\n', '\r']))
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "Invalid icon path"))?
        .replace('\\', r"\\");
    let entry = format!(
        "[Desktop Entry]
Type=Application
Name=Notolith
Comment=Read and edit Markdown notes
Comment[de]=Markdown-Notizen lesen und bearbeiten
Comment[fr]=Lire et modifier des notes Markdown
Comment[it]=Leggi e modifica note Markdown
Exec={executable}
Icon={icon}
Terminal=false
Categories=Utility;TextEditor;
StartupWMClass=Notolith
{VERSION_KEY}{version}
"
    );
    update_file(&directory, &icon_name, ICON)?;
    update_file(
        &applications,
        &format!("{APPLICATION_ID}.desktop"),
        entry.as_bytes(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn fit_width_is_only_requested_from_supported_default_viewers() {
        assert_eq!(
            fit_width_command("org.gnome.Papers.desktop"),
            Some("papers --named-dest=FitWidth")
        );
        assert_eq!(
            fit_width_command("org.gnome.Evince.desktop"),
            Some("evince --named-dest=FitWidth")
        );
        assert_eq!(fit_width_command("another-viewer.desktop"), None);
    }

    #[test]
    fn updated_image_and_launcher_follow_the_embedded_version_across_restarts() {
        let home = tempdir().unwrap();
        let data = home.path();
        let folder = data.join("My Applications");
        fs::create_dir(&folder).unwrap();
        let original = folder.join("Notolith-1.0.0-x64.AppImage");
        let updated = folder.join("Notolith-1.0.1-x64.AppImage");
        let version = Version::new(1, 0, 1);
        fs::write(&original, b"old").unwrap();
        register_appimage(data, &original, &Version::new(1, 0, 0)).unwrap();
        fs::write(&original, b"new").unwrap();
        fs::set_permissions(&original, fs::Permissions::from_mode(0o755)).unwrap();

        let path = register_appimage(data, &original, &version).unwrap();
        assert_eq!(path, updated);
        assert!(!original.exists());
        assert_eq!(fs::read(&path).unwrap(), b"new");
        assert_eq!(path.metadata().unwrap().permissions().mode() & 0o777, 0o755);
        let launcher = data.join(format!("applications/{APPLICATION_ID}.desktop"));
        let entry = fs::read_to_string(&launcher).unwrap();
        assert!(entry.contains(&format!("Exec={}", executable_field(&updated).unwrap())));
        assert!(entry.contains("Comment[fr]=Lire et modifier des notes Markdown"));
        assert!(entry.contains("Comment[it]=Leggi e modifica note Markdown"));
        assert!(entry.contains("X-Notolith-Version=1.0.1"));
        assert_eq!(register_appimage(data, &path, &version).unwrap(), updated);
        assert_eq!(fs::read_to_string(launcher).unwrap(), entry);
    }

    #[test]
    fn keeps_the_running_image_when_the_new_filename_is_taken() {
        let home = tempdir().unwrap();
        let data = home.path();
        let original = data.join("Notolith-1.0.0-x64.AppImage");
        let existing = data.join("Notolith-1.0.1-x64.AppImage");
        fs::write(&original, b"updated").unwrap();
        fs::write(&existing, b"unrelated").unwrap();
        let path = register_appimage(data, &original, &Version::new(1, 0, 1)).unwrap();
        assert_eq!(path, original);
        assert_eq!(fs::read(existing).unwrap(), b"unrelated");
        assert_eq!(fs::read(&original).unwrap(), b"updated");
        let launcher = data.join(format!("applications/{APPLICATION_ID}.desktop"));
        assert!(fs::read_to_string(launcher)
            .unwrap()
            .contains("Notolith-1.0.0-x64.AppImage"));
    }

    #[test]
    fn restores_the_original_path_if_the_launcher_cannot_be_written() {
        let home = tempdir().unwrap();
        let data = home.path();
        let original = data.join("Notolith-1.0.0-x64.AppImage");
        fs::write(&original, b"updated").unwrap();
        fs::write(data.join("applications"), b"blocked").unwrap();
        assert!(register_appimage(data, &original, &Version::new(1, 0, 1)).is_err());
        assert_eq!(fs::read(original).unwrap(), b"updated");
        assert!(!data.join("Notolith-1.0.1-x64.AppImage").exists());
    }

    #[test]
    fn registers_once_repairs_a_moved_copy_and_prevents_downgrades() {
        let home = tempdir().unwrap();
        let data = home.path();
        let original = data.join("Notolith 0.1.AppImage");
        let moved = data.join("Other location.AppImage");
        let latest = data.join("Notolith-0.10.AppImage");
        for path in [&original, &moved, &latest] {
            fs::write(path, []).unwrap();
        }
        let first = Version::new(0, 1, 0);
        register_appimage(data, &original, &first).unwrap();
        let launcher = data.join(format!("applications/{APPLICATION_ID}.desktop"));
        let icon = data.join(format!("icons/hicolor/128x128/apps/{APPLICATION_ID}.png"));
        assert_eq!(fs::read(&icon).unwrap(), ICON);
        let entry = fs::read_to_string(&launcher).unwrap();
        assert!(entry
            .lines()
            .any(|line| line == format!("Icon={}", icon.display())));
        assert!(entry.contains("StartupWMClass=Notolith\n"));
        let modified = launcher.metadata().unwrap().modified().unwrap();
        register_appimage(data, &original, &first).unwrap();
        assert_eq!(launcher.metadata().unwrap().modified().unwrap(), modified);
        register_appimage(data, &moved, &first).unwrap();
        assert!(fs::read_to_string(&launcher)
            .unwrap()
            .contains("Other location.AppImage"));
        fs::write(&icon, b"old image").unwrap();
        register_appimage(data, &latest, &Version::new(0, 10, 0)).unwrap();
        register_appimage(data, &original, &Version::new(0, 2, 0)).unwrap();
        assert_eq!(fs::read(&icon).unwrap(), ICON);
        assert!(fs::read_to_string(launcher)
            .unwrap()
            .contains("Notolith-0.10.AppImage"));
        assert_eq!(fs::read_dir(data.join("applications")).unwrap().count(), 1);
    }

    #[test]
    fn escapes_reserved_characters_and_rejects_extra_lines() {
        assert_eq!(
            executable_field(Path::new("/test a%f $HOME")).unwrap(),
            r#""/test a%%f \\$HOME""#
        );
        assert!(executable_field(Path::new("/test\nExec=other")).is_err());
    }
}
