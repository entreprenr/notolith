use std::{io, path::Path};

#[cfg(target_os = "linux")]
pub(super) fn move_to_trash(path: &Path) -> io::Result<()> {
    use gio::prelude::FileExt;

    gio::File::for_path(path)
        .trash(gio::Cancellable::NONE)
        .map_err(io::Error::other)
}

#[cfg(target_os = "macos")]
pub(super) fn move_to_trash(path: &Path) -> io::Result<()> {
    use objc2_foundation::{NSFileManager, NSURL};

    objc2::rc::autoreleasepool(|_| {
        let url = NSURL::from_file_path(path).ok_or_else(|| super::invalid("Invalid path"))?;
        NSFileManager::defaultManager()
            .trashItemAtURL_resultingItemURL_error(&url, None)
            .map_err(|error| io::Error::other(error.to_string()))
    })
}

#[cfg(windows)]
pub(super) fn move_to_trash(path: &Path) -> io::Result<()> {
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};

    unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()? };
    let result = recycle_item(path);
    unsafe { CoUninitialize() };
    result.map_err(io::Error::other)
}

#[cfg(windows)]
fn recycle_item(path: &Path) -> windows::core::Result<()> {
    use windows::{
        core::HSTRING,
        Win32::UI::Shell::{
            BHID_Transfer, FOLDERID_RecycleBinFolder, IShellItem, ITransferSource,
            SHCreateItemFromParsingName, SHGetKnownFolderItem, KF_FLAG_DEFAULT, TSF_NORMAL,
        },
    };

    let name = HSTRING::from(dunce::simplified(path));
    unsafe {
        let file: IShellItem = SHCreateItemFromParsingName(&name, None)?;
        let folder = file.GetParent()?;
        let source: ITransferSource = folder.BindToHandler(None, &BHID_Transfer)?;
        let bin: IShellItem =
            SHGetKnownFolderItem(&FOLDERID_RecycleBinFolder, KF_FLAG_DEFAULT, None)?;
        source.RecycleItem(&file, &bin, TSF_NORMAL.0 as u32)?;
    }
    Ok(())
}

#[cfg(all(test, target_os = "linux"))]
#[test]
fn moves_to_the_desktop_trash_with_restore_information() -> io::Result<()> {
    use super::{change, deletion_inventory, Change};
    use std::{env, fs, process::Command};

    let Some(profile) = env::var_os("NOTOLITH_TEST_TRASH") else {
        // GIO caches the user data directory for the lifetime of the process.
        let directory = tempfile::tempdir()?;
        let root = directory.path();
        let status = Command::new(env::current_exe()?)
            .args(["--exact", std::thread::current().name().unwrap()])
            .env("NOTOLITH_TEST_TRASH", root)
            .env("HOME", root)
            .env("XDG_DATA_HOME", root)
            .env("GIO_USE_VFS", "local")
            .status()?;
        assert!(status.success());
        let files = root.join("Trash/files");
        assert_eq!(fs::read(files.join("example.txt"))?, b"keep these bytes");
        assert_eq!(fs::read(files.join("Plan.md"))?, b"Plan");
        assert_eq!(fs::read(files.join("Work/Notes/Idea.md"))?, b"Idea");
        assert_eq!(fs::read(files.join("Work/.private/data.bin"))?, [0xff, 0]);
        return Ok(());
    };

    assert_eq!(env::var_os("XDG_DATA_HOME"), Some(profile.clone()));
    let directory = tempfile::tempdir_in(&profile)?;
    let root = directory.path().canonicalize()?;
    let recovery = root.join(".recovery");
    fs::write(root.join("Plan.md"), "Plan")?;
    fs::create_dir_all(root.join("Work/Notes"))?;
    fs::create_dir_all(root.join("Work/.private"))?;
    fs::write(root.join("Work/Notes/Idea.md"), "Idea")?;
    fs::write(root.join("Work/.private/data.bin"), [0xff, 0])?;
    let revision = deletion_inventory(&root, "Work")?.revision;
    let delete_note = || Change::Delete {
        before: "Plan".into(),
    };
    let delete_folder = || Change::DeleteDirectory {
        revision: revision.clone(),
    };

    let trash = Path::new(&profile).join("Trash");
    fs::create_dir(&trash)?;
    fs::write(trash.join("info"), "blocked")?;
    assert!(change(&root, "Plan.md", delete_note(), &recovery).is_err());
    assert!(change(&root, "Work", delete_folder(), &recovery).is_err());
    assert_eq!(fs::read(root.join("Plan.md"))?, b"Plan");
    assert_eq!(deletion_inventory(&root, "Work")?.revision, revision);

    fs::remove_file(trash.join("info"))?;
    change(&root, "Plan.md", delete_note(), &recovery)?;
    change(&root, "Work", delete_folder(), &recovery)?;
    let file = root.join("example.txt");
    fs::write(&file, "keep these bytes")?;
    move_to_trash(&file)?;

    for name in ["example.txt", "Plan.md", "Work"] {
        let original = root.join(name);
        assert!(!original.exists());
        let info = fs::read_to_string(trash.join(format!("info/{name}.trashinfo")))?;
        let info = percent_encoding::percent_decode_str(&info).decode_utf8_lossy();
        assert!(info.contains(&format!("Path={}", original.display())));
    }

    Ok(())
}
