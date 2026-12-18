use semver::Version;
use std::fs;
use std::io::{self, Write};
use std::os::unix::fs::PermissionsExt;
use std::path::Path;
use tauri::Manager;
use tempfile::NamedTempFile;

const APPLICATION_ID: &str = "com.entreprenr.notolith";
const ICON: &[u8] = include_bytes!("../icons/128x128.png");
const VERSION_KEY: &str = "X-Notolith-Version=";

pub fn register_appimage(app: &tauri::App) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window("main") {
        window.set_icon(tauri::include_image!("icons/128x128.png"))?;
    }
    let environment = app.env();
    if let (Some(image), Some(directory)) = (environment.appimage, environment.appdir) {
        let executable = std::env::current_exe()?;
        if executable.starts_with(directory) {
            install(
                &app.path().data_dir()?,
                Path::new(&image),
                &app.package_info().version,
            )?;
        }
    }
    Ok(())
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
    let filename = format!("{APPLICATION_ID}.desktop");
    let existing = fs::read_to_string(applications.join(&filename)).unwrap_or_default();
    let installed = existing
        .lines()
        .find_map(|line| line.strip_prefix(VERSION_KEY))
        .and_then(|value| Version::parse(value).ok());
    if installed.is_some_and(|previous| previous.cmp_precedence(version).is_gt()) {
        return Ok(());
    }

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
Exec={executable}
Icon={icon}
Terminal=false
Categories=Utility;TextEditor;
StartupWMClass=Notolith
{VERSION_KEY}{version}
"
    );
    update_file(&directory, &icon_name, ICON)?;
    update_file(&applications, &filename, entry.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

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
        install(data, &original, &first).unwrap();
        let launcher = data.join(format!("applications/{APPLICATION_ID}.desktop"));
        let icon = data.join(format!("icons/hicolor/128x128/apps/{APPLICATION_ID}.png"));
        assert_eq!(fs::read(&icon).unwrap(), ICON);
        let entry = fs::read_to_string(&launcher).unwrap();
        assert!(entry
            .lines()
            .any(|line| line == format!("Icon={}", icon.display())));
        assert!(entry.contains("StartupWMClass=Notolith\n"));
        let modified = launcher.metadata().unwrap().modified().unwrap();
        install(data, &original, &first).unwrap();
        assert_eq!(launcher.metadata().unwrap().modified().unwrap(), modified);
        install(data, &moved, &first).unwrap();
        assert!(fs::read_to_string(&launcher)
            .unwrap()
            .contains("Other location.AppImage"));
        fs::write(&icon, b"old image").unwrap();
        install(data, &latest, &Version::new(0, 10, 0)).unwrap();
        install(data, &original, &Version::new(0, 2, 0)).unwrap();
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
