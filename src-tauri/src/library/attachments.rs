use super::{invalid, move_path, resolve};
use same_file::Handle;
use std::{
    collections::HashSet,
    fs::{self, File, FileTimes, Metadata},
    io::{self, ErrorKind, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;
use unicode_normalization::UnicodeNormalization;

fn folder(root: &Path) -> io::Result<PathBuf> {
    let mut name = String::from("Attachments");
    for entry in fs::read_dir(root)? {
        let candidate = entry?.file_name();
        if candidate == "Attachments" {
            return resolve(root, "Attachments", true);
        }
        if candidate.eq_ignore_ascii_case("Attachments") {
            name = candidate.to_string_lossy().into_owned();
        }
    }
    let directory = resolve(root, &name, true)?;
    if !directory.exists() {
        fs::create_dir(&directory)?;
    }
    resolve(root, &name, true)
}

fn attachment_name(name: &str) -> io::Result<String> {
    let name = name.trim().trim_end_matches(['.', ' ']);
    if name.is_empty() || name.contains(['/', '\\', '\0']) {
        return Err(invalid("Invalid filename"));
    }
    Ok(name.replace(
        ['#', ']', '`', '|', '\n', '\r', ':', '*', '?', '"', '<', '>'],
        "_",
    ))
}

fn key(name: &str) -> String {
    name.nfc().collect::<String>().to_lowercase()
}

fn place(
    directory: &Path,
    name: &str,
    mut save: impl FnMut(&Path) -> io::Result<()>,
) -> io::Result<String> {
    let existing = fs::read_dir(directory)?
        .map(|entry| Ok(key(&entry?.file_name().to_string_lossy())))
        .collect::<io::Result<HashSet<_>>>()?;
    let folder = directory.file_name().unwrap().to_str().unwrap();
    let stem = Path::new(name).file_stem().unwrap().to_str().unwrap();
    let extension = &name[stem.len()..];
    let mut number = 0;
    let mut candidate = name.to_owned();
    loop {
        if !existing.contains(&key(&candidate)) {
            match save(&directory.join(&candidate)) {
                Ok(()) => return Ok(format!("{folder}/{candidate}")),
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
                Err(error) => return Err(error),
            }
        }
        number += 1;
        candidate = format!("{stem} ({number}){extension}");
    }
}

fn publish(directory: &Path, name: &str, temporary: NamedTempFile) -> io::Result<String> {
    temporary.as_file().sync_all()?;
    let mut pending = Some(temporary.into_temp_path());
    place(directory, name, |destination| {
        pending
            .take()
            .unwrap()
            .persist_noclobber(destination)
            .map_err(|error| {
                pending = Some(error.path);
                error.error
            })
    })
}

pub fn from_bytes(root: &Path, name: &str, bytes: &[u8]) -> io::Result<String> {
    let name = attachment_name(name)?;
    let directory = folder(root)?;
    let mut temporary = NamedTempFile::new_in(&directory)?;
    temporary.write_all(bytes)?;
    publish(&directory, &name, temporary)
}

fn preserve_times(file: &File, original: &Metadata) -> io::Result<()> {
    let mut times = FileTimes::new();
    if let Ok(modified) = original.modified() {
        times = times.set_modified(modified);
    }
    #[cfg(any(windows, target_os = "macos"))]
    if let Ok(created) = original.created() {
        #[cfg(target_os = "macos")]
        use std::os::macos::fs::FileTimesExt;
        #[cfg(windows)]
        use std::os::windows::fs::FileTimesExt;
        times = times.set_created(created);
    }
    file.set_times(times)
}

fn unchanged(source: &Path, handle: &Handle, original: &Metadata) -> io::Result<()> {
    let current = source.symlink_metadata()?;
    if !current.is_file()
        || current.len() != original.len()
        || current.modified().ok() != original.modified().ok()
        || Handle::from_path(source)? != *handle
    {
        return Err(invalid("File changed on disk"));
    }
    Ok(())
}

#[derive(serde::Serialize)]
pub struct Imported {
    path: String,
    retained: bool,
}

impl Imported {
    pub fn saved(path: String) -> Self {
        Self {
            path,
            retained: false,
        }
    }
}

fn copy_file(directory: &Path, name: &str, source: &Path, cut: bool) -> io::Result<Imported> {
    let mut handle = Handle::from_file(File::open(source)?)?;
    let original = handle.as_file().metadata()?;
    let mut temporary = NamedTempFile::new_in(directory)?;
    let bytes = io::copy(handle.as_file_mut(), &mut temporary)?;
    if bytes != original.len() {
        return Err(invalid("File changed on disk"));
    }
    if cut {
        preserve_times(temporary.as_file(), &original)?;
    }
    unchanged(source, &handle, &original)?;
    let path = publish(directory, name, temporary)?;
    let retained = cut
        && unchanged(source, &handle, &original)
            .and_then(|()| fs::remove_file(source))
            .is_err();
    Ok(Imported { path, retained })
}

pub fn from_file(root: &Path, note: &str, source: &Path, cut: bool) -> io::Result<Imported> {
    if !source.is_absolute() || !source.symlink_metadata()?.is_file() {
        return Err(invalid("Expected a regular file"));
    }
    let name = attachment_name(
        source
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or_else(|| invalid("Invalid filename"))?,
    )?;
    let source = source.canonicalize()?;
    if cut && source == root.join(note) {
        return Err(invalid("Cannot move a note into itself."));
    }
    let directory = folder(root)?;
    if cut {
        if source == directory.join(&name) {
            let path = format!(
                "{}/{}",
                directory.file_name().unwrap().to_string_lossy(),
                name
            );
            return Ok(Imported::saved(path));
        }
        match place(&directory, &name, |destination| {
            move_path(&source, destination)
        }) {
            Err(error) if error.kind() == ErrorKind::CrossesDevices => {}
            result => return result.map(Imported::saved),
        }
    }
    copy_file(&directory, &name, &source, cut)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, UNIX_EPOCH};
    use tempfile::tempdir;

    #[test]
    fn copies_bytes_without_replacing_files_or_directories() {
        let library = tempdir().unwrap();
        let root = library.path().canonicalize().unwrap();
        let outside = tempdir().unwrap();
        let source = outside.path().join("Trip notes.v1.md");
        let bytes = [0xff, 0, 42];
        fs::write(&source, bytes).unwrap();
        let first = from_file(&root, "Main.md", &source, false).unwrap().path;
        assert_eq!(first, "Attachments/Trip notes.v1.md");
        fs::create_dir(root.join("Attachments/Trip notes.v1 (1).md")).unwrap();
        let second = from_bytes(&root, "Trip notes.v1.md", b"second").unwrap();
        assert_eq!(second, "Attachments/Trip notes.v1 (2).md");
        assert_eq!(fs::read(source).unwrap(), bytes);
        assert_eq!(fs::read(root.join(&first)).unwrap(), bytes);
        assert_eq!(fs::read(root.join(&second)).unwrap(), b"second");
        let snapshot = crate::library::scan(&root).unwrap();
        assert!(snapshot.notes.is_empty());
        assert_eq!(snapshot.attachments.len(), 2);
    }

    #[test]
    fn cuts_preserve_timestamps_and_reuse_the_existing_attachment_folder() {
        let library = tempdir().unwrap();
        let root = library.path().canonicalize().unwrap();
        let source = root.join("Image.PNG");
        fs::write(&source, b"new").unwrap();
        File::options()
            .write(true)
            .open(&source)
            .unwrap()
            .set_modified(UNIX_EPOCH + Duration::from_secs(1234567890))
            .unwrap();
        let before = source.metadata().unwrap();
        fs::create_dir(root.join("attachments")).unwrap();
        fs::write(root.join("attachments/image.png"), b"existing").unwrap();
        let path = from_file(&root, "Main.md", &source, true).unwrap().path;
        assert_eq!(path, "attachments/Image (1).PNG");
        assert!(!source.exists());
        let destination = root.join(&path);
        let after = destination.metadata().unwrap();
        assert_eq!(before.created().ok(), after.created().ok());
        assert_eq!(before.modified().unwrap(), after.modified().unwrap());
        assert_eq!(fs::read(&destination).unwrap(), b"new");
        assert_eq!(
            fs::read(root.join("attachments/image.png")).unwrap(),
            b"existing"
        );
        assert_eq!(
            from_file(&root, "Main.md", &destination, true)
                .unwrap()
                .path,
            path
        );
    }

    #[test]
    fn cross_device_fallback_only_removes_the_source_after_a_successful_copy() {
        let library = tempdir().unwrap();
        let root = library.path().canonicalize().unwrap();
        let source = root.join("README");
        fs::write(&source, b"text").unwrap();
        let before = source.metadata().unwrap().modified().unwrap();
        let directory = root.join("Attachments");
        assert!(copy_file(&directory, "README", &source, true).is_err());
        assert_eq!(fs::read(&source).unwrap(), b"text");
        from_bytes(&root, "README", b"previous").unwrap();
        let path = copy_file(&directory, "README", &source, true).unwrap().path;
        assert_eq!(path, "Attachments/README (1)");
        assert_eq!(
            root.join(&path).metadata().unwrap().modified().unwrap(),
            before
        );
        assert_eq!(fs::read(root.join(path)).unwrap(), b"text");
        assert!(!source.exists());
    }

    #[test]
    fn cannot_cut_the_note_receiving_the_paste() {
        let library = tempdir().unwrap();
        let root = library.path().canonicalize().unwrap();
        let source = root.join("Main.md");
        fs::write(&source, b"current note").unwrap();
        assert!(from_file(&root, "Main.md", &source, true).is_err());
        assert_eq!(fs::read(source).unwrap(), b"current note");
        assert!(!root.join("Attachments").exists());
    }

    #[test]
    fn rejects_paths_and_non_files_and_keeps_wikilinks_parseable() {
        let library = tempdir().unwrap();
        let root = library.path().canonicalize().unwrap();
        for name in ["", ".", "..", "/outside", "../note.md", "a\\b"] {
            assert!(from_bytes(&root, name, b"").is_err());
        }
        assert!(from_file(&root, "Main.md", &root, true).is_err());
        assert!(!root.join("Attachments").exists());
        assert_eq!(
            from_bytes(&root, "A#1].txt", b"").unwrap(),
            "Attachments/A_1_.txt"
        );
    }

    #[cfg(unix)]
    #[test]
    fn never_follows_symlinked_sources_or_attachment_directories() {
        use std::os::unix::fs::symlink;
        let library = tempdir().unwrap();
        let root = library.path().canonicalize().unwrap();
        let outside = tempdir().unwrap();
        let file = outside.path().join("file");
        fs::write(&file, b"original").unwrap();
        symlink(&file, root.join("link")).unwrap();
        assert!(from_file(&root, "Main.md", &root.join("link"), true).is_err());
        symlink(outside.path(), root.join("Attachments")).unwrap();
        assert!(from_file(&root, "Main.md", &file, true).is_err());
        assert!(from_bytes(&root, "other", b"").is_err());
        assert_eq!(fs::read(file).unwrap(), b"original");
        assert!(!outside.path().join("other").exists());
    }
}
