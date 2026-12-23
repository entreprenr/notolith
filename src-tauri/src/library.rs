pub mod attachments;
mod trash;

use crate::recovery::Backup;
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::{self, Seek, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tempfile::NamedTempFile;

#[derive(Serialize, Default, Debug)]
pub struct Snapshot {
    pub revision: String,
    pub notes: BTreeMap<String, Note>,
    pub attachments: BTreeMap<String, Info>,
    pub folders: BTreeMap<String, Inventory>,
    pub errors: Vec<String>,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Info {
    size: u64,
    modified: Option<u64>,
    created: Option<u64>,
}
#[derive(Serialize, Debug)]
pub struct Note {
    pub text: String,
    #[serde(flatten)]
    info: Info,
}
#[derive(Serialize, Default, Debug)]
pub struct Inventory {
    notes: u32,
    folders: u32,
    others: u32,
    revision: String,
}
#[derive(Deserialize)]
pub struct MergeCheck {
    source: String,
    destination: String,
    visible: String,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Change {
    Save {
        before: String,
        after: String,
    },
    Create {
        text: String,
        parents: bool,
    },
    Directory,
    CreateFolder,
    Move {
        before: String,
        destination: String,
    },
    MoveDirectory {
        merge: Option<MergeCheck>,
        revision: String,
        destination: String,
    },
    Delete {
        before: String,
    },
    DeleteDirectory {
        revision: String,
    },
    RemoveEmpty,
}

fn millis(value: io::Result<SystemTime>) -> Option<u64> {
    Some(value.ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}
fn info(metadata: &fs::Metadata) -> Info {
    Info {
        size: metadata.len(),
        modified: millis(metadata.modified()),
        created: millis(metadata.created()),
    }
}
fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, message)
}
pub(crate) fn is_note(path: &Path) -> bool {
    path.extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
}

pub fn resolve(root: &Path, relative: &str, attachment: bool) -> io::Result<PathBuf> {
    if root.canonicalize()? != root
        || relative
            .split('/')
            .next()
            .is_some_and(|part| part.eq_ignore_ascii_case("Attachments"))
            != attachment
    {
        return Err(invalid("Invalid library path"));
    }
    let mut path = root.to_owned();
    let mut parts = relative.split('/').peekable();
    while let Some(part) = parts.next() {
        if (part.starts_with('.') && parts.peek().is_some())
            || part.trim().is_empty()
            || part.ends_with(['.', ' '])
            || part.contains(['\\', ':', '\0', '*', '?', '"', '<', '>', '|'])
        {
            return Err(invalid("Invalid path segment"));
        }
        path.push(part);
        match path.symlink_metadata() {
            Ok(metadata) if metadata.is_symlink() || path.canonicalize()? != path => {
                return Err(invalid("Linked path"))
            }
            Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
            _ => {}
        }
    }
    Ok(path)
}

fn read_stable(path: &Path, before: &fs::Metadata) -> io::Result<String> {
    let text = fs::read_to_string(path)?;
    let after = path.symlink_metadata()?;
    if !after.is_file()
        || before.modified().ok() != after.modified().ok()
        || before.len() != after.len()
        || text.len() as u64 != after.len()
    {
        return Err(invalid("File changed while scanning"));
    }
    Ok(text)
}

fn resolve_folder(root: &Path, relative: &str) -> io::Result<PathBuf> {
    if relative.rsplit('/').next().unwrap().starts_with('.') {
        return Err(invalid("Invalid folder name"));
    }
    resolve(root, relative, false)
}

#[derive(Clone, Copy, PartialEq)]
enum Visit {
    Notes,
    Attachments,
    Deletion,
}

fn visit(
    directory: &Path,
    prefix: &str,
    mode: Visit,
    snapshot: &mut Snapshot,
) -> io::Result<Inventory> {
    let mut inventory = Inventory::default();
    let mut digest = blake3::Hasher::new();
    let mut entries = fs::read_dir(directory)?.collect::<io::Result<Vec<_>>>()?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| invalid("Invalid UTF-8 filename"))?;
        let relative = format!("{prefix}{name}");
        let path = entry.path();
        let metadata = path.symlink_metadata()?;
        digest.update(name.as_bytes());
        digest.update(format!("{:?} {:?}", metadata.len(), metadata.modified()).as_bytes());
        if metadata.is_dir() && !metadata.is_symlink() {
            if mode != Visit::Deletion && name.starts_with('.') {
                inventory.folders += 1;
                continue;
            }
            let nested_mode = if prefix.is_empty() && name.eq_ignore_ascii_case("Attachments") {
                Visit::Attachments
            } else {
                mode
            };
            let nested = visit(&path, &format!("{relative}/"), nested_mode, snapshot)?;
            inventory.folders += 1 + nested.folders;
            inventory.notes += nested.notes;
            inventory.others += nested.others;
            digest.update(nested.revision.as_bytes());
            if nested_mode == Visit::Notes {
                snapshot.folders.insert(relative, nested);
            }
        } else if metadata.is_file() && mode == Visit::Attachments {
            snapshot.attachments.insert(relative, info(&metadata));
        } else if metadata.is_file() && is_note(&path) {
            inventory.notes += 1;
            if mode == Visit::Deletion {
                digest.update_reader(fs::File::open(&path)?)?;
                continue;
            }
            match read_stable(&path, &metadata) {
                Ok(text) => {
                    digest.update(text.as_bytes());
                    snapshot.notes.insert(
                        relative,
                        Note {
                            text,
                            info: info(&metadata),
                        },
                    );
                }
                Err(error) => snapshot.errors.push(format!("{relative}: {error}")),
            }
        } else {
            inventory.others += 1;
        }
    }
    inventory.revision = digest.finalize().to_hex().to_string();
    Ok(inventory)
}

pub fn scan(root: &Path) -> io::Result<Snapshot> {
    if root.canonicalize()? != root {
        return Err(invalid("Library moved"));
    }
    let mut snapshot = Snapshot::default();
    snapshot.revision = visit(root, "", Visit::Notes, &mut snapshot)?.revision;
    Ok(snapshot)
}

fn verify(path: &Path, before: &str) -> io::Result<()> {
    if fs::read_to_string(path)? != before {
        return Err(invalid("File changed on disk"));
    }
    Ok(())
}
pub fn deletion_inventory(root: &Path, relative: &str) -> io::Result<Inventory> {
    let path = resolve_folder(root, relative)?;
    visit(&path, "./", Visit::Deletion, &mut Snapshot::default())
}

fn verify_directory(path: &Path, revision: &str, mode: Visit) -> io::Result<()> {
    let mut snapshot = Snapshot::default();
    let actual = visit(path, "./", mode, &mut snapshot)?;
    if actual.revision != revision || !snapshot.errors.is_empty() {
        return Err(invalid("Directory changed on disk"));
    }
    Ok(())
}

pub fn atomic_write(path: &Path, bytes: &[u8], before: Option<&str>) -> io::Result<()> {
    atomic_write_bytes(path, bytes, before.map(str::as_bytes))
}

pub(crate) fn atomic_write_bytes(
    path: &Path,
    bytes: &[u8],
    before: Option<&[u8]>,
) -> io::Result<()> {
    let mut temporary = NamedTempFile::new_in(
        path.parent()
            .ok_or_else(|| invalid("Invalid destination"))?,
    )?;
    temporary.write_all(bytes)?;
    if let Some(expected) = before {
        let metadata = path.metadata()?;
        let permissions = metadata.permissions();
        if permissions.readonly() {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        #[cfg(any(windows, target_os = "macos"))]
        if is_note(path) {
            #[cfg(target_os = "macos")]
            use std::os::macos::fs::FileTimesExt;
            #[cfg(windows)]
            use std::os::windows::fs::FileTimesExt;
            if let Ok(created) = metadata.created() {
                temporary
                    .as_file()
                    .set_times(fs::FileTimes::new().set_created(created))?;
            }
        }
        temporary.as_file().set_permissions(permissions)?;
        temporary.as_file().sync_all()?;
        if fs::read(path)? != expected {
            return Err(invalid("File changed on disk"));
        }
        temporary.persist(path)?;
    } else {
        temporary.as_file().sync_all()?;
        temporary.persist_noclobber(path)?;
    }
    Ok(())
}

fn overwrite(mut file: &fs::File, text: &str) -> io::Result<()> {
    file.rewind()?;
    file.write_all(text.as_bytes())?;
    file.set_len(text.len() as u64)?;
    file.sync_all()
}

fn open_note_for_update(path: &Path) -> io::Result<fs::File> {
    let mut options = fs::OpenOptions::new();
    options.read(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;
        const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x00200000;
        // Allow readers, but prevent other writers and renames until this handle closes.
        options
            .share_mode(FILE_SHARE_READ)
            .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
    }
    options.open(path)
}

#[cfg(unix)]
fn link_count(file: &fs::File) -> io::Result<u64> {
    use std::os::unix::fs::MetadataExt;
    Ok(file.metadata()?.nlink())
}

#[cfg(windows)]
fn link_count(file: &fs::File) -> io::Result<u64> {
    Ok(winapi_util::file::information(file)?.number_of_links())
}

fn verify_note(path: &Path, file: &fs::File, expected: &str) -> io::Result<()> {
    verify(path, expected)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let current = path.symlink_metadata()?;
        let original = file.metadata()?;
        if current.ino() != original.ino() || current.dev() != original.dev() {
            return Err(invalid("File changed on disk"));
        }
    }
    if link_count(file)? != 1 {
        return Err(invalid("File changed on disk"));
    }
    Ok(())
}

fn save_note(
    root: &Path,
    relative: &str,
    path: &Path,
    before: &str,
    after: &str,
    recovery: &Path,
) -> io::Result<()> {
    let file = open_note_for_update(path)?;
    let original = file.metadata()?;
    if !original.is_file() || original.permissions().readonly() {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    // Replacing a hard link keeps edits from reaching other paths outside the library.
    if link_count(&file)? > 1 || original.created().is_err() {
        drop(file);
        return atomic_write(path, after.as_bytes(), Some(before));
    }
    #[cfg(unix)]
    file.try_lock()?;
    let mut backup = Backup::create(recovery, root, relative, before, after)?;
    verify_note(path, &file, before)?;
    overwrite_with_rollback(&file, before, &mut backup, || overwrite(&file, after))?;
    if let Err(error) = verify_note(path, &file, after) {
        backup.retain();
        return Err(error);
    }
    Ok(())
}

fn overwrite_with_rollback(
    file: &fs::File,
    before: &str,
    backup: &mut Backup,
    write: impl FnOnce() -> io::Result<()>,
) -> io::Result<()> {
    if let Err(error) = write() {
        if let Err(restore) = overwrite(file, before) {
            backup.retain();
            return Err(io::Error::other(format!(
                "{error}. Restore failed: {restore}. Original saved at {}",
                backup.path().display()
            )));
        }
        return Err(error);
    }
    Ok(())
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
pub(crate) fn move_path(source: &Path, destination: &Path) -> io::Result<()> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};
    let source = CString::new(source.as_os_str().as_bytes())?;
    let destination = CString::new(destination.as_os_str().as_bytes())?;
    // Standard rename may replace a destination created by a sync client after preflight.
    #[cfg(target_os = "linux")]
    let result = unsafe {
        libc::renameat2(
            libc::AT_FDCWD,
            source.as_ptr(),
            libc::AT_FDCWD,
            destination.as_ptr(),
            libc::RENAME_NOREPLACE,
        )
    };
    #[cfg(target_os = "macos")]
    let result =
        unsafe { libc::renamex_np(source.as_ptr(), destination.as_ptr(), libc::RENAME_EXCL) };
    if result == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}
#[cfg(windows)]
pub(crate) fn move_path(source: &Path, destination: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileExW;
    let wide = |path: &Path| {
        path.as_os_str()
            .encode_wide()
            .chain([0])
            .collect::<Vec<_>>()
    };
    if unsafe { MoveFileExW(wide(source).as_ptr(), wide(destination).as_ptr(), 0) } == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}

type Move = (PathBuf, PathBuf);

fn directory_steps(source: &Path, target: &Path) -> Vec<Move> {
    if source.components().count() != target.components().count() {
        return vec![(source.to_owned(), target.to_owned())];
    }

    let mut steps = Vec::new();
    for (current, requested) in source.ancestors().zip(target.ancestors()) {
        if current == requested {
            break;
        }
        if current.file_name() != requested.file_name() {
            let destination = current.with_file_name(requested.file_name().unwrap());
            steps.push((current.to_owned(), destination));
        }
    }
    steps
}

fn move_directory(
    source: &Path,
    target: &Path,
    revision: &str,
    merge: Option<MergeCheck>,
) -> io::Result<()> {
    if target.starts_with(source) || source.starts_with(target) || !source.is_dir() {
        return Err(invalid("Invalid destination"));
    }
    let mut steps = directory_steps(source, target);
    let (ancestor, destination) = steps.pop().ok_or_else(|| invalid("Invalid destination"))?;
    for (_, path) in &steps {
        if path.try_exists()? {
            return Err(invalid("Invalid destination"));
        }
    }
    verify_directory(&ancestor, revision, Visit::Notes)?;
    let mut empty = Vec::new();
    if let Some(check) = merge {
        verify_directory(&destination, &check.visible, Visit::Notes)?;
        verify_directory(&ancestor, &check.source, Visit::Deletion)?;
        verify_directory(&destination, &check.destination, Visit::Deletion)?;
        let mut moves = Vec::new();
        plan_merge(
            &ancestor,
            &ancestor,
            &destination,
            &steps,
            &mut moves,
            &mut empty,
        )?;
        steps.extend(moves);
    } else {
        if destination.try_exists()? {
            return Err(invalid("Invalid destination"));
        }
        fs::create_dir_all(destination.parent().unwrap())?;
        steps.push((ancestor, destination));
    }
    apply_directory_renames(&steps, &empty)
}

fn plan_merge(
    source: &Path,
    renamed: &Path,
    target: &Path,
    renames: &[Move],
    moves: &mut Vec<Move>,
    empty: &mut Vec<PathBuf>,
) -> io::Result<()> {
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let path = entry.path();
        let name = renames
            .iter()
            .find(|(from, _)| *from == path)
            .map(|(_, to)| to.file_name().unwrap().to_owned())
            .unwrap_or_else(|| entry.file_name());
        let projected = renamed.join(&name);
        let destination = target.join(name);
        match destination.symlink_metadata() {
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                moves.push((projected, destination))
            }
            Err(error) => return Err(error),
            Ok(metadata) if metadata.is_dir() && entry.file_type()?.is_dir() => {
                plan_merge(&path, &projected, &destination, renames, moves, empty)?;
            }
            Ok(_) => {
                return Err(invalid(&format!(
                    "Already exists: {}",
                    destination.display()
                )))
            }
        }
    }
    empty.push(renamed.to_owned());
    Ok(())
}

fn restore_moves(steps: &[Move]) -> io::Result<()> {
    for (original, moved) in steps.iter().rev() {
        move_path(moved, original).map_err(|error| {
            io::Error::other(format!("Could not restore {}: {error}", original.display()))
        })?;
    }
    Ok(())
}

fn apply_directory_renames(steps: &[Move], empty: &[PathBuf]) -> io::Result<()> {
    for (index, (from, to)) in steps.iter().enumerate() {
        if let Err(error) = move_path(from, to) {
            restore_moves(&steps[..index])?;
            return Err(error);
        }
    }
    for (index, directory) in empty.iter().enumerate() {
        if let Err(error) = fs::remove_dir(directory) {
            for removed in empty[..index].iter().rev() {
                fs::create_dir(removed)?;
            }
            restore_moves(steps)?;
            return Err(error);
        }
    }
    Ok(())
}

pub fn change(
    root: &Path,
    relative: &str,
    change: Change,
    recovery: &Path,
) -> io::Result<Option<Info>> {
    let path = match change {
        Change::Directory
        | Change::CreateFolder
        | Change::RemoveEmpty
        | Change::DeleteDirectory { .. }
        | Change::MoveDirectory { .. } => resolve_folder(root, relative)?,
        _ => resolve(root, relative, false)?,
    };
    match change {
        Change::CreateFolder => fs::create_dir(path)?,
        Change::Directory => {
            if path.try_exists()? {
                return Err(io::ErrorKind::AlreadyExists.into());
            }
            fs::create_dir_all(path)?;
        }
        Change::RemoveEmpty => fs::remove_dir(path)?,
        Change::DeleteDirectory { revision } => {
            verify_directory(&path, &revision, Visit::Deletion)?;
            trash::move_to_trash(&path)?;
        }
        Change::MoveDirectory {
            merge,
            revision,
            destination,
        } => {
            let target = resolve_folder(root, &destination)?;
            move_directory(&path, &target, &revision, merge)?;
        }
        _ if !is_note(&path) => return Err(invalid("Expected Markdown")),
        Change::Create { text, parents } => {
            if parents {
                fs::create_dir_all(path.parent().unwrap())?;
            }
            atomic_write(&path, text.as_bytes(), None)?;
            return Ok(Some(info(&path.metadata()?)));
        }
        Change::Delete { before } => {
            verify(&path, &before)?;
            trash::move_to_trash(&path)?;
        }
        Change::Move {
            before,
            destination,
        } => {
            let target = resolve(root, &destination, false)?;
            if !is_note(&target) {
                return Err(invalid("Expected Markdown"));
            }
            verify(&path, &before)?;
            move_path(&path, &target)?;
        }
        Change::Save { before, after } => {
            let actual = fs::read_to_string(&path)?;
            if actual != after {
                if actual != before {
                    return Err(invalid("File changed on disk"));
                }
                save_note(root, relative, &path, &before, &after, recovery)?;
            }
            return Ok(Some(info(&path.metadata()?)));
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn change(root: &Path, relative: &str, change: Change) -> io::Result<Option<Info>> {
        super::change(root, relative, change, &root.join(".recovery"))
    }

    #[test]
    fn read_only_discovery_and_private_index() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        fs::create_dir_all(root.join("Meeting  Notes/Empty")).unwrap();
        fs::create_dir(root.join("Attachments")).unwrap();
        let note = root.join("Meeting  Notes/A.MD");
        fs::write(&note, "Discuss plans").unwrap();
        fs::write(root.join("Attachments/B.md"), "private").unwrap();
        fs::write(root.join("ignored.txt"), "plans").unwrap();
        let modified = note.metadata().unwrap().modified().unwrap();
        let index = tempdir().unwrap();
        let database = index.path().join("search.db");
        for _ in 0..2 {
            let snapshot = scan(&root).unwrap();
            assert_eq!(snapshot.notes.len(), 1);
            assert_eq!(snapshot.attachments.len(), 1);
            assert_eq!(snapshot.folders.len(), 2);
            crate::index::refresh(&database, &snapshot).unwrap();
            assert_eq!(
                crate::index::search(&database, "plans".into()).unwrap(),
                ["Meeting  Notes/A.MD"]
            );
        }
        assert_eq!(modified, note.metadata().unwrap().modified().unwrap());
        assert_eq!(fs::read_to_string(note).unwrap(), "Discuss plans");
    }
    #[test]
    fn discovery_skips_dot_folders_and_removes_old_search_results() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        let index = tempdir().unwrap();
        let database = index.path().join("search.db");
        fs::create_dir_all(root.join("Config/Plugins")).unwrap();
        fs::write(root.join("Config/Plugins/Plan.md"), "secret").unwrap();
        crate::index::refresh(&database, &scan(&root).unwrap()).unwrap();
        fs::rename(root.join("Config"), root.join(".obsidian")).unwrap();
        fs::create_dir_all(root.join("Work.v2/.cache/Sub")).unwrap();
        fs::write(root.join("Work.v2/.cache/Sub/Invalid.md"), [0xff]).unwrap();
        fs::write(root.join("Work.v2/.draft.md"), "visible").unwrap();
        fs::create_dir_all(root.join("Attachments/.trash")).unwrap();
        fs::write(root.join("Attachments/.trash/File.pdf"), "secret").unwrap();

        let snapshot = scan(&root).unwrap();
        assert!(snapshot.errors.is_empty());
        assert!(snapshot.attachments.is_empty());
        assert_eq!(snapshot.folders.len(), 1);
        assert_eq!(snapshot.folders["Work.v2"].notes, 1);
        assert_eq!(snapshot.notes.len(), 1);
        assert_eq!(snapshot.notes["Work.v2/.draft.md"].text, "visible");
        crate::index::refresh(&database, &snapshot).unwrap();
        assert!(crate::index::search(&database, "secret".into())
            .unwrap()
            .is_empty());
    }

    #[test]
    fn deletion_checks_contents_skipped_by_discovery() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        fs::create_dir_all(root.join("Work/.cache/Sub")).unwrap();
        let hidden = root.join("Work/.cache/Sub/Plan.md");
        fs::write(&hidden, "before").unwrap();
        let snapshot = scan(&root).unwrap();
        let folder = &snapshot.folders["Work"];
        assert_eq!((folder.notes, folder.folders), (0, 1));
        let inventory = deletion_inventory(&root, "Work").unwrap();
        assert_eq!((inventory.notes, inventory.folders), (1, 2));
        fs::write(&hidden, "edited").unwrap();
        assert!(change(
            &root,
            "Work",
            Change::DeleteDirectory {
                revision: inventory.revision
            }
        )
        .is_err());
        assert!(hidden.exists());
    }

    #[test]
    fn adding_a_folder_requires_an_existing_parent() {
        let library = tempdir().unwrap();
        let root = library.path().canonicalize().unwrap();
        assert!(change(&root, "KB/Guides", Change::CreateFolder).is_err());
        assert!(!root.join("KB").exists());
        change(&root, "KB", Change::CreateFolder).unwrap();
        change(&root, "KB/Guides", Change::CreateFolder).unwrap();
        assert!(root.join("KB/Guides").is_dir());
    }

    #[test]
    fn changes_cannot_clobber_or_escape() {
        let folder = tempdir().unwrap();
        let root = folder.path().canonicalize().unwrap();
        let create = || Change::Create {
            text: "one".into(),
            parents: true,
        };
        assert!(change(&root, "A/.hidden", Change::Directory).is_err());
        for name in [
            "A/.hidden/x.md",
            "../x.md",
            "/x.md",
            "Attachments/x.md",
            "x.txt",
            "a\\b.md",
        ] {
            assert!(change(&root, name, create()).is_err());
        }
        change(&root, "x.md", create()).unwrap();
        change(&root, "y.md", create()).unwrap();
        assert!(change(&root, "x.md", create()).is_err());
        assert!(change(
            &root,
            "x.md",
            Change::Move {
                before: "one".into(),
                destination: "y.md".into()
            }
        )
        .is_err());
        fs::write(root.join("x.md"), "external").unwrap();
        assert!(change(
            &root,
            "x.md",
            Change::Delete {
                before: "one".into()
            }
        )
        .is_err());
        assert!(change(
            &root,
            "x.md",
            Change::Save {
                before: "one".into(),
                after: "two".into()
            }
        )
        .is_err());
        assert_eq!(fs::read_to_string(root.join("x.md")).unwrap(), "external");
        change(
            &root,
            "x.md",
            Change::Save {
                before: "external".into(),
                after: "two".into(),
            },
        )
        .unwrap();
        assert_eq!(fs::read_to_string(root.join("x.md")).unwrap(), "two");
    }
    #[test]
    fn recheck_hidden_entries_before_delete() {
        let folder = tempdir().unwrap();
        let root = folder.path().canonicalize().unwrap();
        fs::create_dir_all(root.join("A/B")).unwrap();
        let revision = || deletion_inventory(&root, "A").unwrap().revision;
        let initial = revision();
        fs::write(root.join("A/B/.hidden"), "a").unwrap();
        assert!(change(&root, "A", Change::DeleteDirectory { revision: initial }).is_err());
        assert!(root.join("A/B/.hidden").exists());
        verify_directory(&root.join("A"), &revision(), Visit::Deletion).unwrap();
        assert!(change(&root, "A", Change::RemoveEmpty).is_err());
        fs::create_dir(root.join("Empty")).unwrap();
        change(&root, "Empty", Change::RemoveEmpty).unwrap();
        assert!(!root.join("Empty").exists());
    }
    #[cfg(unix)]
    #[test]
    fn reject_symlinks() {
        let folder = tempdir().unwrap();
        let root = folder.path().canonicalize().unwrap();
        std::os::unix::fs::symlink(folder.path(), root.join("link")).unwrap();
        assert!(resolve(&root, "link/A.md", false).is_err());
        assert!(scan(&root).unwrap().folders.is_empty());
    }

    #[test]
    fn folder_rename_checks_inventory_and_preserves_bytes() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        let text = "---\r\ntags: [Old]\r\n---\r\nLeave me.\r\n";
        change(
            &root,
            "Old/Sub/Plan.md",
            Change::Create {
                text: text.into(),
                parents: true,
            },
        )
        .unwrap();
        let snapshot = scan(&root).unwrap();
        let source = snapshot.folders.get("Old").unwrap();
        assert_eq!((source.notes, source.folders, source.others), (1, 1, 0));
        let rename = |destination: &str| {
            change(
                &root,
                "Old",
                Change::MoveDirectory {
                    merge: None,
                    revision: source.revision.clone(),
                    destination: destination.into(),
                },
            )
        };
        assert!(rename("Old/Nested").is_err());
        assert!(rename("Attachments/Old").is_err());
        rename("New Parent/Work").unwrap();
        assert_eq!(
            fs::read_to_string(root.join("New Parent/Work/Sub/Plan.md")).unwrap(),
            text
        );
    }
    #[test]
    fn renaming_multiple_levels_preserves_parent_notes_and_siblings() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        let parent = root.join("Research & Development");
        fs::create_dir_all(parent.join("Knowledge Base/Guides")).unwrap();
        fs::create_dir(parent.join("Experiments")).unwrap();
        fs::create_dir(parent.join(".private")).unwrap();
        fs::write(parent.join("Overview.md"), "overview").unwrap();
        fs::write(parent.join(".private/file"), "hidden").unwrap();
        fs::write(parent.join("Experiments/Results.md"), "results").unwrap();
        fs::write(parent.join("Knowledge Base/Guides/A.md"), "guide").unwrap();

        let rename = |destination: &str, revision: &str| {
            change(
                &root,
                "Research & Development/Knowledge Base/Guides",
                Change::MoveDirectory {
                    merge: None,
                    revision: revision.into(),
                    destination: destination.into(),
                },
            )
        };
        let initial = scan(&root).unwrap();
        let revision = &initial.folders["Research & Development"].revision;
        fs::write(parent.join("Overview.md"), "changed").unwrap();
        assert!(rename("R&D/KB/Guides", revision).is_err());
        assert!(parent.join("Knowledge Base/Guides/A.md").is_file());
        assert!(!root.join("R&D").exists());

        let current = scan(&root).unwrap();
        let revision = &current.folders["Research & Development"].revision;
        fs::create_dir(root.join("Existing")).unwrap();
        assert!(rename("Existing/KB/New", revision).is_err());
        assert!(rename("R&D/Experiments/New", revision).is_err());
        assert!(parent.join("Knowledge Base/Guides/A.md").is_file());
        rename("R&D/KB/Guides", revision).unwrap();
        assert!(!parent.exists());
        assert_eq!(
            fs::read_to_string(root.join("R&D/Overview.md")).unwrap(),
            "changed"
        );
        assert_eq!(
            fs::read_to_string(root.join("R&D/KB/Guides/A.md")).unwrap(),
            "guide"
        );
        assert!(root.join("R&D/Experiments/Results.md").is_file());
        assert!(root.join("R&D/.private/file").is_file());
    }

    fn confirmed_merge(root: &Path, from: &str, to: &str) -> Change {
        let snapshot = scan(root).unwrap();
        Change::MoveDirectory {
            revision: snapshot.folders[from].revision.clone(),
            destination: to.into(),
            merge: Some(MergeCheck {
                visible: snapshot.folders[to].revision.clone(),
                source: deletion_inventory(root, from).unwrap().revision,
                destination: deletion_inventory(root, to).unwrap().revision,
            }),
        }
    }

    #[test]
    fn merges_folders_recursively_preserving_both_trees() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        for folder in ["Research & Development", "R&D"] {
            fs::create_dir_all(root.join(folder).join("KB/.private")).unwrap();
        }
        let source = root.join("Research & Development");
        let target = root.join("R&D");
        fs::write(source.join("Overview.md"), "overview").unwrap();
        fs::write(source.join("KB/.private/data.bin"), [0, 255]).unwrap();
        fs::create_dir(source.join("Empty")).unwrap();
        fs::write(target.join("KB/Guide.md"), "guide").unwrap();
        fs::write(target.join("KB/.private/old"), "old").unwrap();
        let merge = confirmed_merge(&root, "Research & Development", "R&D");
        change(&root, "Research & Development", merge).unwrap();
        assert!(!source.exists());
        assert_eq!(
            fs::read(target.join("KB/.private/data.bin")).unwrap(),
            [0, 255]
        );
        assert!(target.join("Empty").is_dir());
        assert_eq!(
            fs::read_to_string(target.join("Overview.md")).unwrap(),
            "overview"
        );
        assert_eq!(
            fs::read_to_string(target.join("KB/Guide.md")).unwrap(),
            "guide"
        );
        assert!(target.join("KB/.private/old").exists());
    }

    #[test]
    fn merge_checks_both_inventories_and_conflicts_before_moving_anything() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        for path in ["A/Shared/.private", "B/Shared/.private"] {
            fs::create_dir_all(root.join(path)).unwrap();
        }
        fs::write(root.join("A/First.md"), "first").unwrap();
        for path in ["A/Shared/.private/Test.md", "B/Shared/.private/Test.md"] {
            let merge = confirmed_merge(&root, "A", "B");
            fs::write(root.join(path), path).unwrap();
            assert!(change(&root, "A", merge).is_err());
        }
        let merge = confirmed_merge(&root, "A", "B");
        let error = change(&root, "A", merge).unwrap_err();
        assert!(error.to_string().contains("Test.md"));
        assert!(root.join("A/First.md").exists());
        assert!(!root.join("B/First.md").exists());
        for path in ["A/Shared/.private/Test.md", "B/Shared/.private/Test.md"] {
            assert_eq!(fs::read_to_string(root.join(path)).unwrap(), path);
        }
    }

    #[test]
    fn confirmed_parent_merge_applies_child_renames() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        fs::create_dir_all(root.join("Research/Knowledge Base")).unwrap();
        fs::create_dir_all(root.join("R&D/KB")).unwrap();
        fs::write(root.join("Research/Knowledge Base/A.md"), "a").unwrap();
        fs::write(root.join("R&D/KB/B.md"), "b").unwrap();
        let mut merge = confirmed_merge(&root, "Research", "R&D");
        if let Change::MoveDirectory { destination, .. } = &mut merge {
            *destination = "R&D/KB".into();
        }
        change(&root, "Research/Knowledge Base", merge).unwrap();
        assert!(!root.join("Research").exists());
        assert!(root.join("R&D/KB/A.md").exists());
        assert!(root.join("R&D/KB/B.md").exists());
    }

    #[cfg(unix)]
    #[test]
    fn merge_does_not_follow_a_destination_link() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        let outside = tempdir().unwrap();
        fs::create_dir_all(root.join("A/Sub")).unwrap();
        fs::write(root.join("A/Sub/First.md"), "first").unwrap();
        fs::create_dir(root.join("B")).unwrap();
        std::os::unix::fs::symlink(outside.path(), root.join("B/Sub")).unwrap();
        let merge = confirmed_merge(&root, "A", "B");
        assert!(change(&root, "A", merge).is_err());
        assert!(root.join("A/Sub/First.md").is_file());
        assert!(!outside.path().join("First.md").exists());
    }

    #[test]
    fn failed_parent_rename_restores_already_renamed_children() {
        let directory = tempdir().unwrap();
        let root = directory.path();
        let parent = root.join("Research");
        let child = parent.join("Knowledge Base");
        fs::create_dir_all(&child).unwrap();
        fs::write(child.join("Plan.md"), "plan").unwrap();
        let steps = [
            (child.clone(), parent.join("KB")),
            (parent.clone(), root.join("R&D")),
        ];
        fs::create_dir(root.join("R&D")).unwrap();
        assert!(apply_directory_renames(&steps, &[]).is_err());
        assert!(child.join("Plan.md").is_file());
        assert!(!parent.join("KB").exists());
        assert!(root.join("R&D").is_dir());
    }

    #[test]
    fn edits_preserve_creation_time_on_disk_and_after_rescan() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        let path = root.join("Edited.md");
        fs::write(&path, "original").unwrap();
        let original = fs::File::open(&path).unwrap();
        let created = original.metadata().unwrap().created().ok();
        for (before, after) in [
            ("original", "a longer note"),
            ("a longer note", "short"),
            ("short", ""),
        ] {
            let old = path.metadata().unwrap().modified().unwrap();
            std::thread::sleep(std::time::Duration::from_millis(20));
            let saved = change(
                &root,
                "Edited.md",
                Change::Save {
                    before: before.into(),
                    after: after.into(),
                },
            )
            .unwrap()
            .unwrap();
            let metadata = path.metadata().unwrap();
            if created.is_some() {
                assert_eq!(original.metadata().unwrap().len(), after.len() as u64);
                assert_eq!(fs::read_dir(root.join(".recovery")).unwrap().count(), 0);
            }
            assert_eq!(created, metadata.created().ok());
            assert!(metadata.modified().unwrap() > old);
            let scanned = scan(&root).unwrap().notes.remove("Edited.md").unwrap();
            assert_eq!(scanned.text, after);
            assert_eq!(scanned.info.created, saved.created);
            assert_eq!(scanned.info.modified, saved.modified);
        }
    }

    #[test]
    fn failed_in_place_save_restores_the_original_contents() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("Existing.md");
        fs::write(&path, "original").unwrap();
        let file = fs::OpenOptions::new().write(true).open(&path).unwrap();
        let mut backup = Backup::create(
            directory.path(),
            directory.path(),
            "Existing.md",
            "original",
            "edit",
        )
        .unwrap();
        let result = overwrite_with_rollback(&file, "original", &mut backup, || {
            overwrite(&file, "part of a longer note")?;
            Err(io::ErrorKind::StorageFull.into())
        });
        assert_eq!(result.unwrap_err().kind(), io::ErrorKind::StorageFull);
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
        drop(backup);
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
    }

    #[test]
    fn failed_rollback_keeps_the_recovery_copy() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("Existing.md");
        fs::write(&path, "partial").unwrap();
        let read_only = fs::File::open(path).unwrap();
        let mut backup = Backup::create(
            directory.path(),
            directory.path(),
            "Existing.md",
            "original",
            "edit",
        )
        .unwrap();
        let copy = backup.path().to_owned();
        let result = overwrite_with_rollback(&read_only, "original", &mut backup, || {
            Err(io::ErrorKind::StorageFull.into())
        });
        drop(backup);
        assert!(result
            .unwrap_err()
            .to_string()
            .contains(&*copy.to_string_lossy()));
        assert_eq!(fs::read_to_string(copy).unwrap(), "original");
    }

    #[test]
    fn save_checks_the_disk_and_does_not_edit_other_hard_links() {
        let directory = tempdir().unwrap();
        let path = directory.path().join("Existing.md");
        let recovery = directory.path().join("recovery");
        fs::write(&path, "original").unwrap();
        assert!(save_note(
            directory.path(),
            "Existing.md",
            &path,
            "stale",
            "edit",
            &recovery
        )
        .is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "original");
        let other = directory.path().join("Other.md");
        fs::hard_link(&path, &other).unwrap();
        save_note(
            directory.path(),
            "Existing.md",
            &path,
            "original",
            "edit",
            &recovery,
        )
        .unwrap();
        assert_eq!(fs::read_to_string(other).unwrap(), "original");
        assert_eq!(fs::read_to_string(path).unwrap(), "edit");
    }

    #[test]
    fn simultaneous_equal_edits_do_not_rewrite_or_recreate() {
        let directory = tempdir().unwrap();
        let root = directory.path().canonicalize().unwrap();
        let path = root.join("Same.md");
        fs::write(&path, "new").unwrap();
        let original = path.metadata().unwrap().modified().unwrap();
        let save = || {
            change(
                &root,
                "Same.md",
                Change::Save {
                    before: "old".into(),
                    after: "new".into(),
                },
            )
        };
        save().unwrap();
        assert_eq!(original, path.metadata().unwrap().modified().unwrap());
        fs::remove_file(&path).unwrap();
        assert!(save().is_err());
        assert!(!path.exists());
    }
}
