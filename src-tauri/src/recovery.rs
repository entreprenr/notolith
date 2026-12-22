use crate::library;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
use tempfile::{NamedTempFile, TempPath};

const PREFIX: &str = "Notolith-save-";

fn digest(bytes: &[u8]) -> String {
    blake3::hash(bytes).to_hex().to_string()
}

#[derive(Serialize, Deserialize)]
struct Record {
    root: String,
    path: String,
    before: String,
    after: String,
}

fn copy(directory: &Path, prefix: &str, bytes: &[u8]) -> io::Result<NamedTempFile> {
    fs::create_dir_all(directory)?;
    let mut file = tempfile::Builder::new()
        .prefix(prefix)
        .suffix(".md")
        .tempfile_in(directory)?;
    file.as_file().try_lock()?;
    file.write_all(bytes)?;
    file.as_file().sync_all()?;
    Ok(file)
}

fn sync_directory(directory: &Path) -> io::Result<()> {
    #[cfg(target_os = "linux")]
    fs::File::open(directory)?.sync_all()?;
    #[cfg(not(target_os = "linux"))]
    let _ = directory;
    Ok(())
}

pub fn preserve(directory: &Path, bytes: &[u8]) -> io::Result<String> {
    let (_, path) = copy(directory, "Notolith-", bytes)?.keep()?;
    sync_directory(directory)?;
    Ok(path.file_name().unwrap().to_string_lossy().into_owned())
}

pub struct Backup {
    original: NamedTempFile,
    record: TempPath,
}

impl Backup {
    pub fn create(
        directory: &Path,
        root: &Path,
        path: &str,
        before: &str,
        after: &str,
    ) -> io::Result<Self> {
        let original = copy(directory, PREFIX, before.as_bytes())?;
        let metadata = Record {
            root: root.to_string_lossy().into_owned(),
            path: path.to_owned(),
            before: digest(before.as_bytes()),
            after: digest(after.as_bytes()),
        };
        let companion = original.path().with_extension("json");
        library::atomic_write(&companion, &serde_json::to_vec(&metadata)?, None)?;
        let record = TempPath::try_from_path(companion)?;
        sync_directory(directory)?;
        Ok(Self { original, record })
    }

    pub fn retain(&mut self) {
        self.original.disable_cleanup(true);
        self.record.disable_cleanup(true);
        let _ = self.original.as_file().unlock();
    }

    pub fn path(&self) -> &Path {
        self.original.path()
    }
}

#[derive(Serialize, Debug, PartialEq, Deserialize)]
pub struct InterruptedSave {
    name: String,
    target: Target,
}

#[derive(Serialize, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Target {
    root: String,
    path: String,
    original: String,
    current: Option<String>,
    preview: String,
    disk_preview: Option<String>,
}

struct LockedCopy(fs::File);

impl Drop for LockedCopy {
    fn drop(&mut self) {
        // Closing the file alone leaves the lock held by a concurrently forked child.
        let _ = self.0.unlock();
    }
}

struct Review {
    _lock: LockedCopy,
    copy: PathBuf,
    original: String,
    disk: Option<Vec<u8>>,
    item: InterruptedSave,
}

fn valid_name(name: &str) -> bool {
    name.strip_prefix(PREFIX)
        .and_then(|suffix| suffix.strip_suffix(".md"))
        .is_some_and(|id| !id.is_empty() && id.bytes().all(|byte| byte.is_ascii_alphanumeric()))
}

fn preview(text: &str) -> String {
    let mut characters = text.chars();
    let mut excerpt: String = characters.by_ref().take(300).collect();
    if characters.next().is_some() {
        excerpt.push('…');
    }
    excerpt
}

fn read_target(copy: &Path, roots: &[String]) -> io::Result<(Record, Option<Vec<u8>>)> {
    let companion = copy.with_extension("json");
    if !companion.symlink_metadata()?.is_file() {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let record: Record = serde_json::from_slice(&fs::read(companion)?)?;
    if !roots.contains(&record.root) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let path = library::resolve(Path::new(&record.root), &record.path, false)?;
    if !library::is_note(&path) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let disk = match path.symlink_metadata() {
        Ok(metadata) if metadata.is_file() => Some(fs::read(path)?),
        Err(error)
            if error.kind() == io::ErrorKind::NotFound && path.parent().unwrap().is_dir() =>
        {
            None
        }
        _ => return Err(io::ErrorKind::InvalidData.into()),
    };
    Ok((record, disk))
}

impl Review {
    fn open(directory: &Path, name: &str, roots: &[String]) -> io::Result<Option<Self>> {
        if !valid_name(name) {
            return Err(io::ErrorKind::InvalidInput.into());
        }
        let copy = directory.join(name);
        if !copy.symlink_metadata()?.is_file() {
            return Ok(None);
        }
        let file = fs::File::open(&copy)?;
        match file.try_lock() {
            Ok(()) => {}
            Err(fs::TryLockError::WouldBlock) => return Ok(None),
            Err(error) => return Err(error.into()),
        }
        let mut lock = LockedCopy(file);
        let Ok((record, disk)) = read_target(&copy, roots) else {
            return Ok(None);
        };
        let mut original = String::new();
        lock.0.read_to_string(&mut original)?;
        if digest(original.as_bytes()) != record.before {
            return Ok(None);
        }
        let current = disk.as_deref().map(digest);
        if current
            .as_ref()
            .is_some_and(|hash| hash == &record.before || hash == &record.after)
        {
            archive(&copy, name)?;
            return Ok(None);
        }
        let target = Target {
            root: record.root,
            path: record.path,
            original: record.before,
            current,
            preview: preview(&original),
            disk_preview: disk
                .as_deref()
                .map(|bytes| preview(&String::from_utf8_lossy(bytes))),
        };
        Ok(Some(Self {
            _lock: lock,
            copy,
            original,
            disk,
            item: InterruptedSave {
                name: name.to_owned(),
                target,
            },
        }))
    }
}

fn archive(copy: &Path, name: &str) -> io::Result<()> {
    let archived = name.replacen(PREFIX, "Notolith-", 1);
    library::move_path(copy, &copy.with_file_name(archived))?;
    let _ = fs::remove_file(copy.with_extension("json"));
    Ok(())
}

pub fn pending(directory: &Path, roots: &[String]) -> io::Result<Vec<InterruptedSave>> {
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error),
    };
    let mut items = Vec::new();
    for entry in entries {
        let name = entry?.file_name();
        let Some(name) = name.to_str().filter(|name| valid_name(name)) else {
            continue;
        };
        match Review::open(directory, name, roots) {
            Ok(Some(review)) => items.push(review.item),
            Ok(None) => {}
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
    }
    items.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(items)
}

pub fn resolve(
    directory: &Path,
    roots: &[String],
    item: InterruptedSave,
    restore: bool,
) -> io::Result<()> {
    let changed = || io::Error::other("File changed on disk");
    let review = Review::open(directory, &item.name, roots)?.ok_or_else(changed)?;
    if review.item != item {
        return Err(changed());
    }
    if restore {
        let target = item.target;
        let root = Path::new(&target.root);
        let path = library::resolve(root, &target.path, false)?;
        if let Some(current) = review.disk.as_deref() {
            preserve(directory, current)?;
            if let Ok(before) = std::str::from_utf8(current) {
                let change = library::Change::Save {
                    before: before.to_owned(),
                    after: review.original.clone(),
                };
                library::change(root, &target.path, change, directory)?;
            } else {
                library::atomic_write_bytes(&path, review.original.as_bytes(), Some(current))?;
            }
        } else {
            library::atomic_write(&path, review.original.as_bytes(), None)?;
        }
    }
    archive(&review.copy, &item.name)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fixture {
        _directory: tempfile::TempDir,
        roots: Vec<String>,
        recovery: PathBuf,
        note: PathBuf,
    }

    impl Fixture {
        fn new() -> Self {
            let directory = tempfile::tempdir().unwrap();
            let root = directory.path().canonicalize().unwrap();
            fs::create_dir(root.join("Folder")).unwrap();
            Self {
                _directory: directory,
                roots: vec![root.to_str().unwrap().into()],
                recovery: root.join(".recovery"),
                note: root.join("Folder/Note.md"),
            }
        }

        fn interrupted(&self) -> PathBuf {
            let mut backup = Backup::create(
                &self.recovery,
                Path::new(&self.roots[0]),
                "Folder/Note.md",
                "original",
                "edited",
            )
            .unwrap();
            assert!(self.list().is_empty());
            backup.retain();
            backup.path().to_owned()
        }

        fn list(&self) -> Vec<InterruptedSave> {
            pending(&self.recovery, &self.roots).unwrap()
        }

        fn decide(&self, restore: bool) -> io::Result<()> {
            let [item] = self.list().try_into().unwrap();
            resolve(&self.recovery, &self.roots, item, restore)
        }
    }

    #[test]
    fn recovery_restores_partial_or_missing_notes_and_preserves_displaced_bytes() {
        for disk in [Some(&b"part"[..]), Some(&b"text\xf0\x9f"[..]), None] {
            let fixture = Fixture::new();
            if let Some(bytes) = disk {
                fs::write(&fixture.note, bytes).unwrap();
            }
            let copy = fixture.interrupted();
            let items = fixture.list();
            let target = &items[0].target;
            assert_eq!(target.current.is_some(), disk.is_some());
            assert_eq!(target.path, "Folder/Note.md");
            assert_eq!(target.preview, "original");
            fixture.decide(true).unwrap();
            assert_eq!(fs::read(&fixture.note).unwrap(), b"original");
            assert!(fixture.list().is_empty());
            assert!(!copy.exists() && !copy.with_extension("json").exists());
            if let Some(bytes) = disk {
                assert!(fs::read_dir(&fixture.recovery)
                    .unwrap()
                    .any(|entry| { fs::read(entry.unwrap().path()).unwrap() == bytes }));
            }
        }
    }

    #[test]
    fn recovery_ignores_complete_saves_rollbacks_and_permanent_copies() {
        let fixture = Fixture::new();
        assert!(fixture.list().is_empty());
        let permanent = preserve(&fixture.recovery, b"conflict").unwrap();
        for text in ["edited", "original"] {
            fs::write(&fixture.note, text).unwrap();
            fixture.interrupted();
            assert!(fixture.list().is_empty());
        }
        fs::write(&fixture.note, "later edit").unwrap();
        assert!(fixture.list().is_empty());
        assert_eq!(
            fs::read(fixture.recovery.join(permanent)).unwrap(),
            b"conflict"
        );
    }

    #[cfg(unix)]
    #[test]
    fn review_unlocks_even_when_a_child_inherits_the_file_descriptor() {
        let fixture = Fixture::new();
        fixture.interrupted();
        let item = fixture.list().pop().unwrap();
        let review = Review::open(&fixture.recovery, &item.name, &fixture.roots)
            .unwrap()
            .unwrap();
        let _inherited = review._lock.0.try_clone().unwrap();
        assert!(fixture.list().is_empty());
        drop(review);
        assert_eq!(fixture.list(), [item]);
    }

    #[test]
    fn recovery_rechecks_registration_disk_copy_and_missing_files() {
        let fixture = Fixture::new();
        let copy = fixture.interrupted();
        let restore = |item| resolve(&fixture.recovery, &fixture.roots, item, true);
        let missing = fixture.list().pop().unwrap();
        fs::write(&fixture.note, "partial").unwrap();
        assert!(restore(missing).is_err());
        let initial = fixture.list().pop().unwrap();
        fs::write(&fixture.note, "new external edit").unwrap();
        assert!(restore(initial).is_err());
        assert!(resolve(&fixture.recovery, &[], fixture.list().pop().unwrap(), true).is_err());
        let item = fixture.list().pop().unwrap();
        fs::write(copy, "damaged").unwrap();
        assert!(restore(item).is_err());
        assert!(fixture.list().is_empty());
        assert_eq!(fs::read(&fixture.note).unwrap(), b"new external edit");
    }

    #[test]
    fn recovery_archive_keeps_the_note_and_copy() {
        let fixture = Fixture::new();
        fs::write(&fixture.note, "external edit").unwrap();
        fixture.interrupted();
        fixture.decide(false).unwrap();
        assert!(fixture.list().is_empty());
        let archived = fs::read_dir(&fixture.recovery)
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        assert_eq!(fs::read(archived).unwrap(), b"original");
        assert_eq!(fs::read(&fixture.note).unwrap(), b"external edit");
        assert!(!valid_name("Notolith-save-../../outside.md"));
    }

    #[cfg(unix)]
    #[test]
    fn recovery_rejects_linked_notes_and_copies() {
        use std::os::unix::fs::symlink;
        let fixture = Fixture::new();
        let copy = fixture.interrupted();
        let outside = fixture.recovery.join("outside");
        fs::write(&outside, "other").unwrap();
        symlink(&outside, &fixture.note).unwrap();
        assert!(fixture.list().is_empty());
        fs::remove_file(&copy).unwrap();
        symlink(&outside, copy).unwrap();
        assert!(fixture.list().is_empty());
        assert_eq!(fs::read(outside).unwrap(), b"other");
    }
}
