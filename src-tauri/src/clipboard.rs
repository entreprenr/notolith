use crate::Result;
use std::path::PathBuf;

#[derive(Default)]
pub struct Files {
    pub paths: Vec<PathBuf>,
    pub cut: bool,
    pub png: Option<Vec<u8>>,
}

impl tauri::Resource for Files {}

#[cfg(unix)]
fn local_file(uri: &str) -> Option<PathBuf> {
    let url = tauri::Url::parse(uri).ok()?;
    if url.scheme() != "file" || url.host().is_some() {
        return None;
    }
    url.to_file_path().ok()
}

#[cfg(target_os = "linux")]
fn gnome_files(data: &str) -> Option<Files> {
    let mut lines = data.trim_end_matches('\0').lines();
    let cut = match lines.next()? {
        "cut" => true,
        "copy" => false,
        _ => return None,
    };
    Some(Files {
        paths: lines.filter_map(local_file).collect(),
        cut,
        png: None,
    })
}

#[cfg(target_os = "linux")]
pub fn read(_move_files: bool) -> Result<Files> {
    use gtk::{gdk, Clipboard};

    let clipboard = Clipboard::get(&gdk::SELECTION_CLIPBOARD);
    let contents = |name| {
        clipboard
            .wait_for_contents(&gdk::Atom::intern(name))
            .map(|selection| selection.data())
    };
    if let Some(data) = contents("x-special/gnome-copied-files") {
        if let Some(files) = gnome_files(&String::from_utf8_lossy(&data)) {
            return Ok(files);
        }
    }
    let paths = clipboard
        .wait_for_uris()
        .iter()
        .filter_map(|uri| local_file(uri))
        .collect::<Vec<_>>();
    if paths.is_empty() {
        return Ok(Files {
            png: contents("image/png").filter(|bytes| !bytes.is_empty()),
            ..Files::default()
        });
    }
    let cut = contents("application/x-kde-cutselection").is_some_and(|data| data.starts_with(b"1"));
    Ok(Files {
        paths,
        cut,
        png: None,
    })
}

#[cfg(target_os = "macos")]
pub fn read(move_files: bool) -> Result<Files> {
    use objc2_app_kit::{NSPasteboard, NSPasteboardTypeFileURL};

    let Some(items) = NSPasteboard::generalPasteboard().pasteboardItems() else {
        return Ok(Files::default());
    };
    let paths = items
        .iter()
        .filter_map(|item| item.stringForType(unsafe { NSPasteboardTypeFileURL }))
        .filter_map(|url| local_file(&url.to_string()))
        .collect();
    Ok(Files {
        paths,
        cut: move_files,
        png: None,
    })
}

#[cfg(windows)]
pub fn read(_move_files: bool) -> Result<Files> {
    use std::{ffi::OsString, os::windows::ffi::OsStringExt, ptr::null_mut};
    use windows_sys::{
        core::w,
        Win32::{
            System::{
                DataExchange::{
                    CloseClipboard, GetClipboardData, OpenClipboard, RegisterClipboardFormatW,
                },
                Memory::{GlobalLock, GlobalSize, GlobalUnlock},
                Ole::{CF_HDROP, DROPEFFECT_MOVE},
            },
            UI::Shell::DragQueryFileW,
        },
    };

    unsafe {
        if OpenClipboard(null_mut()) == 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        let mut files = Files::default();
        let drop = GetClipboardData(CF_HDROP.into());
        if !drop.is_null() {
            let count = DragQueryFileW(drop, u32::MAX, null_mut(), 0);
            for index in 0..count {
                let length = DragQueryFileW(drop, index, null_mut(), 0);
                let mut buffer = vec![0; length as usize + 1];
                if length > 0
                    && DragQueryFileW(drop, index, buffer.as_mut_ptr(), length + 1) == length
                {
                    files
                        .paths
                        .push(OsString::from_wide(&buffer[..length as usize]).into());
                }
            }
            let format = RegisterClipboardFormatW(w!("Preferred DropEffect"));
            let effect = GetClipboardData(format);
            if !effect.is_null() && GlobalSize(effect) >= size_of::<u32>() {
                let value = GlobalLock(effect).cast::<u32>();
                if !value.is_null() {
                    files.cut = value.read_unaligned() == DROPEFFECT_MOVE;
                    GlobalUnlock(effect);
                }
            }
        }
        CloseClipboard();
        Ok(files)
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn clipboard_requires_an_explicit_cut_and_local_file_urls() {
        let files = gnome_files(
            "cut\nfile:///tmp/My%20file%23.png\nhttps://example.com\nfile:///tmp/two\0",
        )
        .unwrap();
        assert!(files.cut);
        assert_eq!(
            files.paths,
            [
                PathBuf::from("/tmp/My file#.png"),
                PathBuf::from("/tmp/two")
            ]
        );
        assert!(!gnome_files("copy\r\nfile:///tmp/one").unwrap().cut);
        assert!(gnome_files("cut\n/tmp/one\nfile://remote/private")
            .unwrap()
            .paths
            .is_empty());
        assert!(gnome_files("file:///tmp/one").is_none());
    }
}
