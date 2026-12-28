#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod assistant;
mod clipboard;
#[cfg(target_os = "linux")]
mod data;
#[cfg(target_os = "linux")]
mod desktop;
mod index;
mod library;
mod mcp;
mod recovery;
mod settings;
mod window;

use library::{attachments, Change, Info, Snapshot};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
struct Desk {
    active: Mutex<Option<(PathBuf, Option<RecommendedWatcher>)>>,
}
type Result<T> = std::result::Result<T, String>;
fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}
fn storage(app: &AppHandle) -> Result<PathBuf> {
    #[cfg(target_os = "linux")]
    let folder = data::directory(app).map_err(message)?;
    #[cfg(not(target_os = "linux"))]
    let folder = app.path().app_data_dir().map_err(message)?;
    fs::create_dir_all(&folder).map_err(message)?;
    Ok(folder)
}
fn cache(app: &AppHandle) -> Result<PathBuf> {
    let directory = app.path().cache_dir().map_err(message)?.join("notolith");
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .recursive(true)
        .create(&directory)
        .map_err(message)?;
    Ok(directory)
}
fn database(app: &AppHandle, root: &str) -> Result<PathBuf> {
    Ok(cache(app)?.join(format!("{}.sqlite", blake3::hash(root.as_bytes()).to_hex())))
}
impl Desk {
    fn activate(&self, root: PathBuf, watcher: notify::Result<RecommendedWatcher>) -> Result<()> {
        let watcher = match watcher {
            Ok(watcher) => Some(watcher),
            Err(error) if watch_limit_reached(&error) => None,
            Err(error) => return Err(message(error)),
        };
        *self.active.lock().map_err(message)? = Some((root, watcher));
        Ok(())
    }

    fn with_library<T>(&self, root: &str, work: impl FnOnce(&Path) -> Result<T>) -> Result<T> {
        let guard = self.active.lock().map_err(message)?;
        let (current, _) = guard.as_ref().ok_or("No active library")?;
        if current != Path::new(root) {
            return Err("Library changed".into());
        }
        work(current)
    }
}
#[tauri::command]
fn libraries(app: AppHandle) -> Result<Vec<String>> {
    settings::libraries(&settings::registry(&app)?)
}
#[tauri::command]
async fn configure(app: AppHandle, remove: Option<String>) -> Result<Vec<String>> {
    let registry = settings::registry(&app)?;
    let previous = settings::libraries(&registry)?;
    let mut paths = previous.clone();
    if let Some(root) = &remove {
        paths.retain(|entry| entry != root);
    } else if let Some(folder) = app.dialog().file().blocking_pick_folder() {
        let path = folder
            .into_path()
            .map_err(message)?
            .canonicalize()
            .map_err(message)?;
        if storage(&app)?
            .canonicalize()
            .map_err(message)?
            .starts_with(&path)
            || cache(&app)?
                .canonicalize()
                .map_err(message)?
                .starts_with(&path)
            || settings::directory(&app)?
                .canonicalize()
                .map_err(message)?
                .starts_with(&path)
        {
            return Err("Library includes application data".into());
        }
        let root = path
            .into_os_string()
            .into_string()
            .map_err(|_| "Invalid path")?;
        if !paths.contains(&root) {
            paths.push(root);
        }
    }
    settings::update_libraries(&registry, &previous, &paths)?;
    if let Some(root) = remove {
        let state = app.state::<Desk>();
        let mut guard = state.active.lock().map_err(message)?;
        if guard
            .as_ref()
            .is_some_and(|(path, _)| path == Path::new(&root))
        {
            *guard = None;
        }
    }
    Ok(paths)
}
fn watch_limit_reached(error: &notify::Error) -> bool {
    match &error.kind {
        notify::ErrorKind::MaxFilesWatch => true,
        #[cfg(target_os = "linux")]
        notify::ErrorKind::Io(source) => source.raw_os_error() == Some(libc::EMFILE),
        _ => false,
    }
}

fn watch_library(app: AppHandle, root: &Path) -> notify::Result<RecommendedWatcher> {
    let watched_root = root.to_owned();
    let mut watcher = RecommendedWatcher::new(
        move |event: notify::Result<notify::Event>| {
            if event
                .as_ref()
                .map_or(true, |event| needs_rescan(&watched_root, event))
            {
                let _ = app.emit("library-change", ());
            }
        },
        notify::Config::default().with_follow_symlinks(false),
    )?;
    watcher.watch(root, RecursiveMode::Recursive)?;
    Ok(watcher)
}

fn needs_rescan(root: &Path, event: &notify::Event) -> bool {
    if event.need_rescan() {
        return true;
    }
    if matches!(event.kind, notify::EventKind::Access(_)) {
        return false;
    }
    event.paths.is_empty()
        || event.paths.iter().any(|path| {
            let Ok(relative) = path.strip_prefix(root) else {
                return true;
            };
            !relative.parent().is_some_and(|parent| {
                parent
                    .iter()
                    .any(|name| name.as_encoded_bytes().starts_with(b"."))
            })
        })
}

#[test]
fn watcher_ignores_dot_folder_contents_but_detects_moves_across_the_boundary() {
    let root = Path::new(".library");
    let event = notify::Event::default().add_path(root.join("Notes/.cache/Folder/A.md"));
    assert!(!needs_rescan(root, &event));
    assert!(needs_rescan(
        root,
        &event.add_path(root.join("Notes/.draft.md"))
    ));
    assert!(needs_rescan(root, &notify::Event::default()));
}

#[test]
fn watch_limit_allows_opening_and_rescanning_the_library() {
    let folder = tempfile::tempdir().unwrap();
    let root = folder.path().canonicalize().unwrap();
    let note = root.join("Note.md");
    fs::write(&note, "original").unwrap();
    let desk = Desk::default();
    let limit = notify::Error::new(notify::ErrorKind::MaxFilesWatch);
    desk.activate(root.clone(), Err(limit)).unwrap();
    let scan = || {
        desk.with_library(root.to_str().unwrap(), |path| {
            library::scan(path).map_err(message)
        })
        .unwrap()
    };
    assert_eq!(scan().notes["Note.md"].text, "original");
    fs::write(&note, "external edit").unwrap();
    let modified = note.metadata().unwrap().modified().unwrap();
    assert_eq!(scan().notes["Note.md"].text, "external edit");
    assert_eq!(note.metadata().unwrap().modified().unwrap(), modified);
}

#[cfg(target_os = "linux")]
#[test]
fn inotify_instance_limit_also_allows_periodic_scans() {
    let limit = notify::Error::io(std::io::Error::from_raw_os_error(libc::EMFILE));
    assert!(watch_limit_reached(&limit));
}

#[test]
fn other_watcher_errors_preserve_the_active_library() {
    let desk = Desk::default();
    let limit = notify::Error::new(notify::ErrorKind::MaxFilesWatch);
    desk.activate("current".into(), Err(limit)).unwrap();
    let missing = notify::Error::new(notify::ErrorKind::PathNotFound);
    assert!(desk.activate("missing".into(), Err(missing)).is_err());
    assert!(desk.with_library("current", |_| Ok(())).is_ok());
    assert!(desk.with_library("missing", |_| Ok(())).is_err());
}

#[tauri::command]
async fn scan(
    app: AppHandle,
    desk: State<'_, Desk>,
    root: String,
    activate: bool,
) -> Result<Snapshot> {
    if activate {
        if !libraries(app.clone())?.contains(&root) {
            return Err("Unknown library".into());
        }
        let path = PathBuf::from(&root);
        let watcher = watch_library(app.clone(), &path);
        desk.activate(path, watcher)?;
    }
    desk.with_library(&root, |path| {
        let mut snapshot = library::scan(path).map_err(message)?;
        if let Err(error) = index::refresh(&database(&app, &root)?, &snapshot) {
            snapshot.errors.push(message(error));
        }
        Ok(snapshot)
    })
}
#[tauri::command]
async fn search(
    app: AppHandle,
    desk: State<'_, Desk>,
    root: String,
    query: String,
) -> Result<Vec<String>> {
    desk.with_library(&root, |_| {
        index::search(&database(&app, &root)?, query).map_err(message)
    })
}
#[tauri::command]
async fn deletion_inventory(
    desk: State<'_, Desk>,
    root: String,
    path: String,
) -> Result<library::Inventory> {
    desk.with_library(&root, |folder| {
        library::deletion_inventory(folder, &path).map_err(message)
    })
}

#[tauri::command]
async fn change(
    app: AppHandle,
    desk: State<'_, Desk>,
    root: String,
    path: String,
    change: Change,
) -> Result<Option<Info>> {
    let recovery = storage(&app)?.join("recovery");
    desk.with_library(&root, |folder| {
        library::change(folder, &path, change, &recovery)
            .map_err(|error| format!("{path}: {error}"))
    })
}

#[tauri::command]
async fn clipboard_files(
    webview: tauri::Webview,
    move_files: bool,
) -> Result<Option<tauri::ResourceId>> {
    let (send, receive) = tokio::sync::oneshot::channel();
    webview
        .run_on_main_thread(move || {
            let _ = send.send(clipboard::read(move_files));
        })
        .map_err(message)?;
    let files = receive.await.map_err(message)??;
    if files.paths.is_empty() && files.png.is_none() {
        return Ok(None);
    }
    Ok(Some(webview.resources_table().add(files)))
}

#[tauri::command]
async fn paste_files(
    webview: tauri::Webview,
    desk: State<'_, Desk>,
    root: String,
    note: String,
    selection: tauri::ResourceId,
) -> Result<Vec<Result<attachments::Imported>>> {
    let files = webview
        .resources_table()
        .take::<clipboard::Files>(selection)
        .map_err(message)?;
    desk.with_library(&root, |folder| {
        if let Some(png) = &files.png {
            let path = attachments::from_bytes(folder, "image.png", png).map_err(message)?;
            return Ok(vec![Ok(attachments::Imported::saved(path))]);
        }
        Ok(files
            .paths
            .iter()
            .map(|source| attachments::from_file(folder, &note, source, files.cut).map_err(message))
            .collect())
    })
}

#[tauri::command]
async fn paste_attachment(
    desk: State<'_, Desk>,
    request: tauri::ipc::Request<'_>,
) -> Result<String> {
    let header = |name: &str| {
        let encoded = request
            .headers()
            .get(name)
            .ok_or("Missing attachment header")?;
        percent_encoding::percent_decode(encoded.as_bytes())
            .decode_utf8()
            .map_err(message)
    };
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Missing attachment data".into());
    };
    let name = header("name")?;
    desk.with_library(&header("root")?, |folder| {
        attachments::from_bytes(folder, &name, bytes).map_err(message)
    })
}

#[tauri::command]
async fn trash_attachments(
    desk: State<'_, Desk>,
    root: String,
    paths: Vec<String>,
    revision: String,
) -> Result<()> {
    desk.with_library(&root, |folder| {
        attachments::trash_attachments(folder, &paths, &revision).map_err(message)
    })
}

#[tauri::command]
async fn rename_attachment(
    app: AppHandle,
    desk: State<'_, Desk>,
    root: String,
    path: String,
    name: String,
    revision: String,
    updates: Vec<attachments::LinkUpdate>,
) -> Result<()> {
    let recovery = storage(&app)?.join("recovery");
    desk.with_library(&root, |folder| {
        attachments::rename(folder, &path, &name, &revision, &updates, &recovery).map_err(message)
    })
}

#[tauri::command]
async fn attachment(
    desk: State<'_, Desk>,
    root: String,
    path: String,
) -> Result<tauri::ipc::Response> {
    desk.with_library(&root, |folder| {
        let file = library::resolve(folder, &path, true).map_err(message)?;
        Ok(tauri::ipc::Response::new(fs::read(file).map_err(message)?))
    })
}
fn open_file(file: &Path) -> Result<()> {
    tauri_plugin_opener::open_path(file, None::<&str>).map_err(message)
}
fn reveal_file(file: &Path) -> Result<()> {
    tauri_plugin_opener::reveal_item_in_dir(file)
        .or_else(|_| open_file(file.parent().ok_or("Invalid path")?))
}
#[tauri::command]
async fn show_file(desk: State<'_, Desk>, root: String, path: String, open: bool) -> Result<()> {
    desk.with_library(&root, |folder| {
        let file = library::resolve(folder, &path, open).map_err(message)?;
        if !file.is_file() {
            return Err("Missing file".into());
        }
        if open {
            return open_file(&file);
        }
        reveal_file(&file)
    })
}
#[tauri::command]
async fn recover(app: AppHandle, text: String) -> Result<String> {
    recovery::preserve(&storage(&app)?.join("recovery"), text.as_bytes()).map_err(message)
}
#[tauri::command]
async fn interrupted_saves(app: AppHandle) -> Result<Vec<recovery::InterruptedSave>> {
    let directory = storage(&app)?.join("recovery");
    recovery::pending(&directory, &libraries(app)?).map_err(message)
}
#[tauri::command]
async fn resolve_interrupted_save(
    app: AppHandle,
    item: recovery::InterruptedSave,
    restore: bool,
) -> Result<()> {
    let directory = storage(&app)?.join("recovery");
    recovery::resolve(&directory, &libraries(app)?, item, restore).map_err(message)
}
#[tauri::command]
fn reveal_copy(app: AppHandle, name: String) -> Result<()> {
    let recovery = storage(&app)?
        .join("recovery")
        .canonicalize()
        .map_err(message)?;
    let path = library::resolve(&recovery, &name, false).map_err(message)?;
    app.opener().reveal_item_in_dir(path).map_err(message)
}
fn open_exported_pdf(path: &Path) -> Result<()> {
    #[cfg(target_os = "linux")]
    if desktop::open_pdf_at_fit_width(path) {
        return Ok(());
    }
    open_file(path)
}

#[derive(Debug, serde::Serialize)]
struct SavedPdf {
    directory: Option<String>,
    opened: bool,
}

fn save_and_open_pdf(
    destination: &Path,
    bytes: &[u8],
    confirm_replace: impl FnOnce(&Path) -> bool,
    open: impl FnOnce(&Path) -> Result<()>,
    reveal: impl FnOnce(&Path) -> Result<()>,
) -> Result<Option<SavedPdf>> {
    let path = if destination
        .extension()
        .is_some_and(|extension| extension.eq_ignore_ascii_case("pdf"))
    {
        destination.to_owned()
    } else {
        destination.with_extension("pdf")
    };
    let replacing = path.exists();
    if replacing && path != destination && !confirm_replace(&path) {
        return Ok(None);
    }
    let directory = path.parent().ok_or("Invalid path")?;
    let mut temporary = tempfile::NamedTempFile::new_in(directory).map_err(message)?;
    std::io::Write::write_all(&mut temporary, bytes).map_err(message)?;
    if replacing {
        temporary.persist(&path).map_err(message)?;
    } else {
        temporary.persist_noclobber(&path).map_err(message)?;
    }
    Ok(Some(SavedPdf {
        directory: directory.to_str().map(str::to_owned),
        opened: open(&path).or_else(|_| reveal(&path)).is_ok(),
    }))
}

fn pdf_directory(path: &Path) -> Option<&Path> {
    (path.is_absolute() && path.is_dir()).then_some(path)
}

#[tauri::command]
async fn export_pdf(
    app: AppHandle,
    name: String,
    bytes: Vec<u8>,
    directory: PathBuf,
) -> Result<Option<SavedPdf>> {
    use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind};
    let mut dialog = app
        .dialog()
        .file()
        .set_file_name(name)
        .add_filter("PDF", &["pdf"]);
    if let Some(folder) = pdf_directory(&directory) {
        dialog = dialog.set_directory(folder);
    }
    let Some(file) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    save_and_open_pdf(
        &file.into_path().map_err(message)?,
        &bytes,
        |path| {
            app.dialog()
                .message(format!("Replace / Ersetzen? {}", path.display()))
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::OkCancel)
                .blocking_show()
        },
        open_exported_pdf,
        reveal_file,
    )
}
fn main() {
    let mut context = tauri::generate_context!();
    context.config_mut().app.windows[0].create = false;
    let builder = tauri::Builder::default();
    #[cfg(target_os = "linux")]
    let builder = builder.manage(desktop::launch_environment(&context.package_info().version));
    builder
        .setup(|app| Ok(window::create(app)?))
        .manage(Desk::default())
        .manage(assistant::Assistant::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            window::window_ready,
            assistant::permission,
            assistant::connect_mcp,
            mcp::forget_mcp,
            assistant::provider,
            assistant::tool_result,
            settings::load_document,
            settings::save_document,
            libraries,
            settings::reorder_libraries,
            configure,
            scan,
            deletion_inventory,
            search,
            change,
            clipboard_files,
            paste_files,
            paste_attachment,
            trash_attachments,
            rename_attachment,
            attachment,
            show_file,
            recover,
            interrupted_saves,
            resolve_interrupted_save,
            reveal_copy,
            export_pdf
        ])
        .build(context)
        .expect("Could not start Notolith")
        .run(window::on_event);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pdf_save_dialog_only_reuses_existing_absolute_directories() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("Note.pdf");
        fs::write(&file, "test").unwrap();
        assert_eq!(pdf_directory(folder.path()), Some(folder.path()));
        assert!(pdf_directory(&file).is_none());
        assert!(pdf_directory(&folder.path().join("missing")).is_none());
        assert!(pdf_directory(Path::new(".")).is_none());
        assert!(pdf_directory(Path::new("")).is_none());
    }

    #[test]
    fn replacing_the_pdf_selected_in_the_save_dialog_does_not_ask_again() {
        let folder = tempfile::tempdir().unwrap();
        for name in ["Existing.pdf", "Uppercase.PDF"] {
            let destination = folder.path().join(name);
            fs::write(&destination, "original").unwrap();
            save_and_open_pdf(
                &destination,
                b"replacement",
                |_| panic!("the save dialog already confirmed this replacement"),
                |path| {
                    assert_eq!(path, destination);
                    Ok(())
                },
                |_| panic!("the viewer already opened the file"),
            )
            .unwrap();
            assert_eq!(fs::read(&destination).unwrap(), b"replacement");
        }
    }

    #[test]
    fn pdf_viewer_receives_the_final_file_after_save_and_replacement() {
        let folder = tempfile::tempdir().unwrap();
        let destination = folder.path().join("Meeting notes.txt");
        let pdf = folder.path().join("Meeting notes.pdf");
        for content in ["first", "updated"] {
            let mut opened = false;
            save_and_open_pdf(
                &destination,
                content.as_bytes(),
                |path| {
                    assert_eq!(path, pdf);
                    assert_eq!(fs::read_to_string(path).unwrap(), "first");
                    true
                },
                |path| {
                    assert_eq!(path, pdf);
                    assert_eq!(fs::read_to_string(path).unwrap(), content);
                    opened = true;
                    Ok(())
                },
                |_| panic!("the viewer already opened the file"),
            )
            .unwrap();
            assert!(opened);
        }
    }

    #[test]
    fn declined_replacement_after_adding_pdf_or_failed_save_does_not_launch_the_viewer() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("Existing.pdf");
        fs::write(&path, "original").unwrap();
        let unexpected_open = |_: &Path| -> Result<()> { panic!("unexpected viewer launch") };
        let saved = save_and_open_pdf(
            &folder.path().join("Existing"),
            b"replacement",
            |target| {
                assert_eq!(target, path);
                false
            },
            unexpected_open,
            unexpected_open,
        )
        .unwrap();
        assert!(saved.is_none());
        assert_eq!(fs::read_to_string(&path).unwrap(), "original");
        let missing = folder.path().join("missing/Note.pdf");
        assert!(
            save_and_open_pdf(&missing, b"new", |_| true, unexpected_open, unexpected_open)
                .is_err()
        );
    }

    #[test]
    fn missing_pdf_viewer_reveals_the_saved_pdf() {
        let folder = tempfile::tempdir().unwrap();
        let destination = folder.path().join("Report");
        let mut revealed = None;
        save_and_open_pdf(
            &destination,
            b"saved",
            |_| true,
            |_| Err("No viewer".into()),
            |path| {
                revealed = Some(path.to_owned());
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(revealed.unwrap(), folder.path().join("Report.pdf"));
    }

    #[test]
    fn pdf_launch_failures_preserve_the_saved_file() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("Note.pdf");
        let saved = save_and_open_pdf(
            &path,
            b"saved",
            |_| true,
            |_| Err("No viewer".into()),
            |_| Err("No file manager".into()),
        )
        .unwrap()
        .unwrap();
        assert!(!saved.opened);
        assert_eq!(saved.directory.as_deref(), folder.path().to_str());
        assert_eq!(fs::read(&path).unwrap(), b"saved");
    }
}
