use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tempfile::NamedTempFile;

#[derive(Serialize, Default, Debug)]
pub struct Snapshot {
    pub notes: BTreeMap<String, Note>,
    pub attachments: BTreeMap<String, Info>,
    pub folders: BTreeMap<String, Inventory>,
    pub errors: Vec<String>,
}
#[derive(Serialize, Debug)]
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
fn is_note(path: &Path) -> bool {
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
        let metadata = entry.metadata()?;
        let path = entry.path();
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
    visit(root, "", Visit::Notes, &mut snapshot)?;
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
    let mut temporary = NamedTempFile::new_in(
        path.parent()
            .ok_or_else(|| invalid("Invalid destination"))?,
    )?;
    temporary.write_all(bytes)?;
    if let Some(expected) = before {
        let permissions = path.metadata()?.permissions();
        if permissions.readonly() {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        temporary.as_file().set_permissions(permissions)?;
        temporary.as_file().sync_all()?;
        verify(path, expected)?;
        temporary.persist(path)?;
    } else {
        temporary.as_file().sync_all()?;
        temporary.persist_noclobber(path)?;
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
fn move_path(source: &Path, destination: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn MoveFileW(existing: *const u16, new: *const u16) -> i32;
    }
    let wide = |path: &Path| {
        path.as_os_str()
            .encode_wide()
            .chain([0])
            .collect::<Vec<_>>()
    };
    if unsafe { MoveFileW(wide(source).as_ptr(), wide(destination).as_ptr()) } == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}

pub fn change(root: &Path, relative: &str, change: Change) -> io::Result<Option<Info>> {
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
            fs::remove_dir_all(path)?;
        }
        Change::MoveDirectory {
            revision,
            destination,
        } => {
            let target = resolve_folder(root, &destination)?;
            if target.starts_with(&path) || target.try_exists()? {
                return Err(invalid("Invalid destination"));
            }
            verify_directory(&path, &revision, Visit::Notes)?;
            fs::create_dir_all(target.parent().unwrap())?;
            move_path(&path, &target)?;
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
            fs::remove_file(path)?;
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
                atomic_write(&path, after.as_bytes(), Some(&before))?;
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
        let revision = || scan(&root).unwrap().folders.remove("A").unwrap().revision;
        let initial = revision();
        fs::write(root.join("A/B/.hidden"), "a").unwrap();
        assert!(change(&root, "A", Change::DeleteDirectory { revision: initial }).is_err());
        assert!(root.join("A/B/.hidden").exists());
        change(
            &root,
            "A",
            Change::DeleteDirectory {
                revision: revision(),
            },
        )
        .unwrap();
        assert!(!root.join("A").exists());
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
