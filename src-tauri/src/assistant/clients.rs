use super::Provider;
use crate::{message, Result};
use flate2::read::GzDecoder;
use serde::Deserialize;
use sha2::{Digest, Sha256, Sha512};
use std::{
    env::consts::{ARCH, EXE_SUFFIX, OS},
    fs::{self, File},
    io::{self, BufReader, BufWriter, Seek, Write},
    path::{Path, PathBuf},
    time::Duration,
};
use tokio_util::sync::CancellationToken;

const DOWNLOAD_ERROR: &str =
    "Could not download the AI client. Check your connection and try again.";
const VERIFY_ERROR: &str = "The AI client failed verification. Try again or update Notolith.";
const INSTALL_ERROR: &str = "Could not install the AI client. Check free disk space and try again.";
const LIMIT: u64 = 512 * 1024 * 1024;

#[derive(Deserialize)]
struct Package {
    url: String,
    digest: String,
}

impl Package {
    fn for_provider(provider: Provider) -> Result<Self> {
        let name = match provider {
            Provider::Codex => "Codex",
            Provider::Mistral => "Mistral",
            Provider::Claude => "Claude",
            Provider::Ollama => return Err("Ollama runs locally".into()),
        };
        let manifest: serde_json::Value =
            serde_json::from_str(include_str!("../../clients.json")).map_err(message)?;
        serde_json::from_value(manifest[format!("{OS}-{ARCH}")][name].clone())
            .map_err(|_| "This AI client is unavailable on this platform.".into())
    }

    fn filename(&self) -> &str {
        self.url.rsplit('/').next().unwrap()
    }

    fn mirror(&self) -> String {
        format!(
            "https://github.com/entreprenr/notolith/releases/download/v{}/{}",
            env!("CARGO_PKG_VERSION"),
            self.filename()
        )
    }

    fn verify(&self, file: &mut File) -> io::Result<bool> {
        file.rewind()?;
        let digest = if self.digest.len() == 128 {
            let mut hash = Sha512::new();
            io::copy(file, &mut hash)?;
            format!("{:x}", hash.finalize())
        } else {
            let mut hash = Sha256::new();
            io::copy(file, &mut hash)?;
            format!("{:x}", hash.finalize())
        };
        file.rewind()?;
        Ok(digest == self.digest)
    }
}

fn executables(provider: Provider) -> Vec<String> {
    let names: &[&str] = match provider {
        Provider::Codex => &["codex", "codex-code-mode-host"],
        Provider::Mistral => &["vibe-app-server"],
        Provider::Claude => &["ant"],
        Provider::Ollama => &[],
    };
    names
        .iter()
        .map(|name| format!("{name}{EXE_SUFFIX}"))
        .collect()
}

pub(super) fn resolve(
    root: &Path,
    provider: Provider,
    cancellation: &CancellationToken,
    progress: impl Fn(Option<u64>),
) -> Result<PathBuf> {
    let package = Package::for_provider(provider)?;
    let binary = install(root, provider, &package, cancellation, |url, file| {
        let client = reqwest::Client::builder()
            .user_agent(concat!("Notolith/", env!("CARGO_PKG_VERSION")))
            .https_only(true)
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(45))
            .timeout(Duration::from_secs(900))
            .build()
            .map_err(|_| DOWNLOAD_ERROR)?;
        tauri::async_runtime::block_on(async {
            tokio::select! {
                biased;
                _ = cancellation.cancelled() => Err("Cancelled"),
                result = download(&client, url, file, &progress) => result,
            }
        })
    })?;
    if cancellation.is_cancelled() {
        return Err("Cancelled".into());
    }
    progress(None);
    Ok(binary)
}

async fn download(
    client: &reqwest::Client,
    url: &str,
    file: &mut File,
    progress: &impl Fn(Option<u64>),
) -> std::result::Result<(), &'static str> {
    progress(Some(0));
    let mut response = client.get(url).send().await.map_err(|_| DOWNLOAD_ERROR)?;
    if !response.status().is_success() || response.content_length().is_some_and(|size| size > LIMIT)
    {
        return Err(DOWNLOAD_ERROR);
    }
    let mut writer = BufWriter::new(file);
    let mut received = 0;
    while let Some(chunk) = response.chunk().await.map_err(|_| DOWNLOAD_ERROR)? {
        let previous = received;
        received += chunk.len() as u64;
        if received > LIMIT {
            return Err(DOWNLOAD_ERROR);
        }
        writer.write_all(&chunk).map_err(|_| INSTALL_ERROR)?;
        if received / 1_000_000 != previous / 1_000_000 {
            progress(Some(received / 1_000_000));
        }
    }
    writer.flush().map_err(|_| INSTALL_ERROR)
}

fn install(
    root: &Path,
    provider: Provider,
    package: &Package,
    cancellation: &CancellationToken,
    mut fetch: impl FnMut(&str, &mut File) -> std::result::Result<(), &'static str>,
) -> Result<PathBuf> {
    let names = executables(provider);
    let directory = root.join(&package.digest);
    let binary = directory.join(&names[0]);
    fs::create_dir_all(root).map_err(|_| INSTALL_ERROR)?;
    let lock = File::options()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(directory.with_extension("lock"))
        .map_err(|_| INSTALL_ERROR)?;
    while !cancellation.is_cancelled() {
        match lock.try_lock() {
            Ok(()) => break,
            Err(fs::TryLockError::WouldBlock) => std::thread::sleep(Duration::from_millis(100)),
            Err(_) => return Err(INSTALL_ERROR.into()),
        }
    }
    if cancellation.is_cancelled() {
        return Err("Cancelled".into());
    }
    if valid(&directory, &names) {
        return Ok(binary);
    }

    let mut failure = DOWNLOAD_ERROR;
    for url in [&package.url, &package.mirror()] {
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        let mut archive = tempfile::tempfile_in(root).map_err(|_| INSTALL_ERROR)?;
        match fetch(url, &mut archive) {
            Err(DOWNLOAD_ERROR) => continue,
            Err(error) => return Err(error.into()),
            Ok(()) => {}
        }
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        if !package.verify(&mut archive).map_err(|_| INSTALL_ERROR)? {
            failure = VERIFY_ERROR;
            continue;
        }
        let staging = tempfile::tempdir_in(root).map_err(|_| INSTALL_ERROR)?;
        unpack(archive, staging.path(), provider, &names).map_err(|_| INSTALL_ERROR)?;
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        if directory.exists() {
            let damaged = tempfile::tempdir_in(root).map_err(|_| INSTALL_ERROR)?;
            fs::rename(&directory, damaged.path().join("damaged")).map_err(|_| INSTALL_ERROR)?;
        }
        fs::rename(staging.path(), &directory).map_err(|_| INSTALL_ERROR)?;
        return Ok(binary);
    }
    Err(failure.into())
}

fn unpack(
    archive: File,
    destination: &Path,
    provider: Provider,
    names: &[String],
) -> io::Result<()> {
    match provider {
        Provider::Mistral => zip::ZipArchive::new(archive)?.extract(destination)?,
        Provider::Claude if OS != "linux" => {
            let mut archive = zip::ZipArchive::new(archive)?;
            let mut entry = archive.by_name(&names[0])?;
            io::copy(&mut entry, &mut File::create(destination.join(&names[0]))?)?;
        }
        _ => {
            let mut archive = tar::Archive::new(GzDecoder::new(BufReader::new(archive)));
            for entry in archive.entries()? {
                let mut entry = entry?;
                if !entry.header().entry_type().is_file() {
                    continue;
                }
                let path = entry.path()?;
                if let Some(name) = names.iter().find(|name| path.ends_with(name)) {
                    io::copy(&mut entry, &mut File::create(destination.join(name))?)?;
                }
            }
        }
    }
    for name in names {
        let path = destination.join(name);
        if !path.is_file() || path.metadata()?.len() == 0 {
            return Err(io::Error::other("Missing executable"));
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(path, fs::Permissions::from_mode(0o755))?;
        }
    }
    fs::write(destination.join(".checksum"), fingerprint(destination)?)
}

fn fingerprint(directory: &Path) -> io::Result<String> {
    let mut hash = blake3::Hasher::new();
    let checksum = directory.join(".checksum");
    for entry in walkdir::WalkDir::new(directory).sort_by_file_name() {
        let entry = entry?;
        let path = entry.path();
        if entry.file_type().is_dir() || path == checksum {
            continue;
        }
        hash.update(
            path.strip_prefix(directory)
                .unwrap()
                .as_os_str()
                .as_encoded_bytes(),
        );
        if entry.file_type().is_symlink() {
            hash.update(fs::read_link(path)?.as_os_str().as_encoded_bytes());
        } else {
            let file = File::open(path)?;
            hash.update(&file.metadata()?.len().to_le_bytes());
            hash.update_reader(file)?;
        }
    }
    Ok(hash.finalize().to_hex().to_string())
}

fn valid(directory: &Path, names: &[String]) -> bool {
    let Ok(expected) = fs::read_to_string(directory.join(".checksum")) else {
        return false;
    };
    names.iter().all(|name| {
        let path = directory.join(name);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if !path
                .metadata()
                .is_ok_and(|metadata| metadata.permissions().mode() & 0o100 != 0)
            {
                return false;
            }
        }
        path.is_file()
    }) && fingerprint(directory).is_ok_and(|actual| expected == actual)
}

#[cfg(test)]
pub(super) fn test_binary(provider: Provider, root: &Path) -> PathBuf {
    let package = Package::for_provider(provider).unwrap();
    let archive = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("target/client-assets")
        .join(package.filename());
    install(
        root,
        provider,
        &package,
        &CancellationToken::new(),
        |_, file| {
            io::copy(&mut File::open(&archive).unwrap(), file).unwrap();
            Ok(())
        },
    )
    .unwrap()
}

#[cfg(test)]
mod tests;
