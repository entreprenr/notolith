use super::{info, invalid, move_path, resolve, save_note, scan, trash, Snapshot};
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

fn existing_attachment(root: &Path, source: &Path) -> Option<String> {
    let relative = source
        .strip_prefix(root)
        .ok()?
        .to_str()?
        .replace(std::path::MAIN_SEPARATOR, "/");
    if !relative.contains('/') {
        return None;
    }
    resolve(root, &relative, true).ok()?;
    Some(relative)
}

pub fn from_file(root: &Path, note: &str, source: &Path, cut: bool) -> io::Result<Imported> {
    if !source.is_absolute() || !source.symlink_metadata()?.is_file() {
        return Err(invalid("Expected a regular file"));
    }
    let source = source.canonicalize()?;
    if cut && source == root.join(note) {
        return Err(invalid("Cannot move a note into itself."));
    }
    if let Some(path) = existing_attachment(root, &source) {
        return Ok(Imported::saved(path));
    }
    let name = attachment_name(
        source
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or_else(|| invalid("Invalid filename"))?,
    )?;
    let directory = folder(root)?;
    if cut {
        match place(&directory, &name, |destination| {
            move_path(&source, destination)
        }) {
            Err(error) if error.kind() == ErrorKind::CrossesDevices => {}
            result => return result.map(Imported::saved),
        }
    }
    copy_file(&directory, &name, &source, cut)
}

fn reviewed_library(root: &Path, revision: &str) -> io::Result<Snapshot> {
    let snapshot = scan(root)?;
    if !snapshot.errors.is_empty() {
        return Err(invalid("Could not check all notes for attachment links."));
    }
    if revision != snapshot.revision {
        return Err(invalid("Library changed. Review the attachments again."));
    }
    Ok(snapshot)
}

fn reviewed_file(root: &Path, relative: &str, snapshot: &Snapshot) -> io::Result<PathBuf> {
    let expected = snapshot
        .attachments
        .get(relative)
        .ok_or_else(|| invalid("Missing file"))?;
    let path = resolve(root, relative, true)?;
    let metadata = path.symlink_metadata()?;
    if !metadata.is_file() || info(&metadata) != *expected {
        return Err(invalid("File changed on disk"));
    }
    Ok(path)
}

pub fn trash_attachments(root: &Path, paths: &[String], revision: &str) -> io::Result<()> {
    trash_reviewed(root, paths, revision, trash::move_to_trash)
}

fn trash_reviewed(
    root: &Path,
    paths: &[String],
    revision: &str,
    move_to_trash: impl Fn(&Path) -> io::Result<()>,
) -> io::Result<()> {
    let snapshot = reviewed_library(root, revision)?;
    let mut unique = HashSet::new();
    for path in paths {
        if !unique.insert(path) {
            return Err(invalid("Duplicate attachment"));
        }
        reviewed_file(root, path, &snapshot)?;
    }
    let mut failures = Vec::new();
    for path in paths {
        let file = reviewed_file(root, path, &snapshot)?;
        if let Err(error) = move_to_trash(&file) {
            failures.push(format!("{path}: {error}"));
        }
    }
    if !failures.is_empty() {
        return Err(io::Error::other(failures.join("\n")));
    }
    Ok(())
}

#[derive(serde::Deserialize)]
pub struct LinkUpdate {
    path: String,
    before: String,
    after: String,
}

impl LinkUpdate {
    fn write(&self, root: &Path, recovery: &Path, undo: bool) -> io::Result<()> {
        let path = resolve(root, &self.path, false)?;
        let (before, after) = if undo {
            (&self.after, &self.before)
        } else {
            (&self.before, &self.after)
        };
        save_note(root, &self.path, &path, before, after, recovery)
            .map_err(|error| io::Error::other(format!("{}: {error}", self.path)))
    }
}

pub fn rename(
    root: &Path,
    relative: &str,
    name: &str,
    revision: &str,
    updates: &[LinkUpdate],
    recovery: &Path,
) -> io::Result<()> {
    if attachment_name(name)? != name || name.chars().any(char::is_control) {
        return Err(invalid("Invalid name"));
    }
    let snapshot = reviewed_library(root, revision)?;
    let source = reviewed_file(root, relative, &snapshot)?;
    let (folder, original) = relative.rsplit_once('/').unwrap();
    let requested = key(name);
    for entry in fs::read_dir(source.parent().unwrap())? {
        let entry = entry?.file_name();
        if entry != original && key(&entry.to_string_lossy()) == requested {
            return Err(invalid("Already exists"));
        }
    }
    let destination = resolve(root, &format!("{folder}/{name}"), true)?;
    for update in updates {
        if !snapshot
            .notes
            .get(&update.path)
            .is_some_and(|note| note.text == update.before)
        {
            return Err(invalid("File changed on disk"));
        }
    }
    move_path(&source, &destination)?;
    for (index, update) in updates.iter().enumerate() {
        if let Err(error) = update.write(root, recovery, false) {
            let mut errors = vec![error.to_string()];
            for previous in updates[..index].iter().rev() {
                if let Err(restore) = previous.write(root, recovery, true) {
                    errors.push(format!("Could not restore {restore}"));
                }
            }
            if let Err(restore) = move_path(&destination, &source) {
                errors.push(format!("Could not restore {relative}: {restore}"));
            }
            return Err(io::Error::other(errors.join("\n")));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, UNIX_EPOCH};
    use tempfile::tempdir;

    #[test]
    fn rename_changes_only_the_filename_and_reviewed_notes() -> io::Result<()> {
        let library = tempdir()?;
        let root = library.path().canonicalize()?;
        let old = "attachments/Plans/Trip.md";
        let bytes = [0, 255, 24];
        fs::create_dir_all(root.join("attachments/Plans"))?;
        fs::write(root.join(old), bytes)?;
        fs::write(root.join("attachments/Plans/New.md"), "other")?;
        fs::write(root.join("List.md"), "[[Trip.md]]")?;
        let updates = [LinkUpdate {
            path: "List.md".into(),
            before: "[[Trip.md]]".into(),
            after: "[[My trip.md]]".into(),
        }];
        let revision = scan(&root)?.revision;
        let rename_file = |name| {
            rename(
                &root,
                old,
                name,
                &revision,
                &updates,
                &root.join(".recovery"),
            )
        };
        for name in [
            "../New.md",
            "New.md",
            "NEW.md",
            "Bad#anchor",
            "x]y",
            "x/y",
            ".",
        ] {
            assert!(rename_file(name).is_err());
        }
        assert_eq!(fs::read_to_string(root.join("List.md"))?, "[[Trip.md]]");
        rename_file("My trip.md")?;
        assert!(!root.join(old).exists());
        assert_eq!(fs::read(root.join("attachments/Plans/My trip.md"))?, bytes);
        assert_eq!(fs::read(root.join("attachments/Plans/New.md"))?, b"other");
        assert_eq!(fs::read_to_string(root.join("List.md"))?, "[[My trip.md]]");
        Ok(())
    }

    #[test]
    fn failed_link_update_restores_the_file_and_previous_notes() -> io::Result<()> {
        let library = tempdir()?;
        let root = library.path().canonicalize()?;
        let path = from_bytes(&root, "Map.png", b"map")?;
        let updates = ["First.md", "Second.md"].map(|note| LinkUpdate {
            path: note.into(),
            before: "[[Map.png]]".into(),
            after: "[[Site.png]]".into(),
        });
        for update in &updates {
            fs::write(root.join(&update.path), &update.before)?;
        }
        let locked = root.join("Second.md");
        let mut permissions = locked.metadata()?.permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&locked, permissions)?;
        let revision = scan(&root)?.revision;
        let result = rename(
            &root,
            &path,
            "Site.png",
            &revision,
            &updates,
            &root.join(".recovery"),
        );
        assert!(result.unwrap_err().to_string().contains("Second.md"));
        assert_eq!(fs::read(root.join(path))?, b"map");
        assert!(!root.join("Attachments/Site.png").exists());
        for update in updates {
            assert_eq!(fs::read_to_string(root.join(update.path))?, update.before);
        }
        Ok(())
    }

    #[test]
    fn trash_validates_the_entire_selection_before_moving_any_files() -> io::Result<()> {
        let library = tempdir()?;
        let root = library.path().canonicalize()?;
        let first = from_bytes(&root, "Example.txt", b"first")?;
        let second = from_bytes(&root, "Example.md", b"second")?;
        fs::write(root.join("Note.md"), "note")?;
        fs::create_dir(root.join("Attachments/.hidden"))?;
        fs::write(root.join("Attachments/.hidden/File.txt"), "private")?;
        #[cfg(unix)]
        std::os::unix::fs::symlink(root.join("Note.md"), root.join("Attachments/Link"))?;
        let revision = scan(&root)?.revision;
        for invalid in [
            "Note.md",
            "Attachments",
            "Attachments/Link",
            "Attachments/../Note.md",
            "Attachments/.hidden/File.txt",
            &first,
        ] {
            let paths = [first.clone(), invalid.into()];
            assert!(
                trash_reviewed(&root, &paths, &revision, |_| panic!("unexpected trash")).is_err()
            );
        }
        let trash = tempdir()?;
        trash_reviewed(&root, &[first, second], &revision, |file| {
            fs::rename(file, trash.path().join(file.file_name().unwrap()))
        })?;
        assert!(scan(&root)?.attachments.is_empty());
        assert_eq!(fs::read(trash.path().join("Example.txt"))?, b"first");
        assert_eq!(fs::read(trash.path().join("Example.md"))?, b"second");
        assert_eq!(fs::read(root.join("Note.md"))?, b"note");
        assert_eq!(
            fs::read(root.join("Attachments/.hidden/File.txt"))?,
            b"private"
        );
        Ok(())
    }

    #[test]
    fn unavailable_trash_preserves_the_failed_file_and_reports_its_path() -> io::Result<()> {
        let library = tempdir()?;
        let root = library.path().canonicalize()?;
        let unavailable = from_bytes(&root, "Offline.pdf", b"keep")?;
        let other = from_bytes(&root, "Map.png", b"map")?;
        let revision = scan(&root)?.revision;
        let trash = tempdir()?;
        let result = trash_reviewed(&root, &[unavailable.clone(), other], &revision, |file| {
            if file == root.join(&unavailable) {
                return Err(ErrorKind::Unsupported.into());
            }
            fs::rename(file, trash.path().join("Map.png"))
        });
        assert!(result.unwrap_err().to_string().contains(&unavailable));
        assert_eq!(fs::read(root.join(unavailable))?, b"keep");
        assert_eq!(fs::read(trash.path().join("Map.png"))?, b"map");
        Ok(())
    }

    #[test]
    fn attachment_actions_stop_on_new_links_changed_files_and_unreadable_notes() -> io::Result<()> {
        let library = tempdir()?;
        let root = library.path().canonicalize()?;
        let path = from_bytes(&root, "Example.txt", b"before")?;
        let check = |revision: &str| {
            assert!(
                trash_reviewed(&root, std::slice::from_ref(&path), revision, |_| panic!(
                    "unexpected trash"
                ))
                .is_err()
            );
            assert!(rename(
                &root,
                &path,
                "New.txt",
                revision,
                &[],
                &root.join(".recovery")
            )
            .is_err());
        };
        let initial = scan(&root)?.revision;
        fs::write(root.join("Plan.md"), "[[Example.txt]]")?;
        check(&initial);
        let revised = scan(&root)?.revision;
        fs::write(root.join(&path), "replacement")?;
        check(&revised);
        fs::write(root.join("Plan.md"), [255])?;
        check(&scan(&root)?.revision);
        assert_eq!(fs::read(root.join(path))?, b"replacement");
        Ok(())
    }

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
    fn copies_and_cuts_reuse_existing_attachments_in_place() -> io::Result<()> {
        let library = tempdir()?;
        let root = library.path().canonicalize()?;
        fs::create_dir_all(root.join("attachments/Trip plans"))?;
        let paths = [
            "attachments/Map.png",
            "attachments/Trip plans/Map.png",
            "attachments/Trip plans/Plan #1.pdf",
        ];
        for path in paths {
            fs::write(root.join(path), path)?;
        }
        let before = scan(&root)?;
        for path in paths {
            for cut in [false, true] {
                let imported = from_file(&root, "Main.md", &root.join(path), cut)?;
                assert_eq!(imported.path, path);
                assert!(!imported.retained);
            }
        }
        assert_eq!(scan(&root)?.revision, before.revision);
        Ok(())
    }

    #[test]
    fn files_outside_the_visible_attachment_tree_still_get_new_names() -> io::Result<()> {
        let library = tempdir()?;
        let root = library.path().canonicalize()?;
        let other = tempdir()?;
        let path = from_bytes(&root, "Map.png", b"map")?;
        for (folder, number) in [
            (other.path().join("Attachments"), 1),
            (root.join("Notes/Attachments"), 2),
            (root.join("Attachments/.hidden"), 3),
        ] {
            fs::create_dir_all(&folder)?;
            let source = folder.join("Map.png");
            fs::write(&source, b"map")?;
            let imported = from_file(&root, "Main.md", &source, false)?;
            assert_eq!(imported.path, format!("Attachments/Map ({number}).png"));
            assert!(source.exists());
        }
        assert_eq!(fs::read(root.join(path))?, b"map");
        Ok(())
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
