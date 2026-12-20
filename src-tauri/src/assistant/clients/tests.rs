use super::*;
use flate2::{write::GzEncoder, Compression};
use tempfile::tempdir;

fn fixture(version: &str) -> (Package, Vec<u8>) {
    let mut archive = tar::Builder::new(GzEncoder::new(Vec::new(), Compression::fast()));
    for name in executables(Provider::Codex) {
        let mut header = tar::Header::new_gnu();
        header.set_size(version.len() as u64);
        header.set_cksum();
        archive
            .append_data(
                &mut header,
                format!("package/vendor/platform/bin/{name}"),
                version.as_bytes(),
            )
            .unwrap();
    }
    let bytes = archive.into_inner().unwrap().finish().unwrap();
    let package = Package {
        url: "https://example.org/client.tgz".into(),
        digest: format!("{:x}", Sha512::digest(&bytes)),
    };
    (package, bytes)
}

#[test]
fn moved_url_and_app_update_reuse_the_verified_pair_without_network() {
    let root = tempdir().unwrap();
    let (mut package, archive) = fixture("one");
    let token = CancellationToken::new();
    let path = install(root.path(), Provider::Codex, &package, &token, |_, file| {
        file.write_all(&archive).unwrap();
        Ok(())
    })
    .unwrap();
    package.url = "https://other.example.org/renamed.tgz".into();
    assert_eq!(
        install(
            root.path(),
            Provider::Codex,
            &package,
            &token,
            |_, _| panic!("unexpected download")
        )
        .unwrap(),
        path
    );
    let host = path.with_file_name(format!("codex-code-mode-host{EXE_SUFFIX}"));
    fs::remove_file(&host).unwrap();
    install(root.path(), Provider::Codex, &package, &token, |_, file| {
        file.write_all(&archive).unwrap();
        Ok(())
    })
    .unwrap();
    assert_eq!(fs::read_to_string(host).unwrap(), "one");
    fs::write(&path, "bad").unwrap();
    assert!(
        install(root.path(), Provider::Codex, &package, &token, |_, _| Err(
            DOWNLOAD_ERROR
        ))
        .is_err()
    );
}

#[test]
fn failed_provider_download_returns_the_error_without_installing_partial_data() {
    let root = tempdir().unwrap();
    let token = CancellationToken::new();
    let (package, _) = fixture("first");
    let error = install(
        root.path(),
        Provider::Codex,
        &package,
        &token,
        |url, file| {
            assert_eq!(url, package.url);
            file.write_all(b"partial").unwrap();
            Err(DOWNLOAD_ERROR)
        },
    )
    .unwrap_err();
    assert_eq!(error, DOWNLOAD_ERROR);
    assert!(!root.path().join(&package.digest).exists());
}

#[test]
fn failed_verification_preserves_the_previous_client_and_allows_retry() {
    let root = tempdir().unwrap();
    let token = CancellationToken::new();
    let (package, archive) = fixture("first");
    let path = install(root.path(), Provider::Codex, &package, &token, |_, file| {
        file.write_all(&archive).unwrap();
        Ok(())
    })
    .unwrap();
    let (upgrade, new_archive) = fixture("second");
    let error = install(root.path(), Provider::Codex, &upgrade, &token, |_, file| {
        file.write_all(&archive).unwrap();
        Ok(())
    })
    .unwrap_err();
    assert_eq!(error, VERIFY_ERROR);
    assert!(!root.path().join(&upgrade.digest).exists());
    assert_eq!(fs::read_to_string(&path).unwrap(), "first");
    let new_path = install(root.path(), Provider::Codex, &upgrade, &token, |_, file| {
        file.write_all(&new_archive).unwrap();
        Ok(())
    })
    .unwrap();
    assert_ne!(new_path, path);
    assert_eq!(fs::read_to_string(new_path).unwrap(), "second");
}

#[test]
fn cancelled_download_does_not_retry_or_publish_partial_data() {
    let root = tempdir().unwrap();
    let token = CancellationToken::new();
    let (package, _) = fixture("cancel");
    let result = install(
        root.path(),
        Provider::Codex,
        &package,
        &token,
        |url, file| {
            assert_eq!(url, package.url);
            file.write_all(b"partial").unwrap();
            token.cancel();
            Ok(())
        },
    );
    assert_eq!(result.unwrap_err(), "Cancelled");
    assert!(!root.path().join(&package.digest).exists());
}

#[test]
fn only_cloud_providers_have_pinned_clients() {
    for provider in [Provider::Codex, Provider::Mistral, Provider::Claude] {
        let package = Package::for_provider(provider).unwrap();
        assert!(package.url.starts_with("https://"));
        assert!(package.digest.bytes().all(|byte| byte.is_ascii_hexdigit()));
        assert!(matches!(package.digest.len(), 64 | 128));
    }
    assert!(Package::for_provider(Provider::Ollama).is_err());
}

#[test]
#[ignore = "downloads public client archives"]
fn upstream_downloads_install_and_reuse_all_three_clients() {
    let root = tempdir().unwrap();
    for provider in [Provider::Codex, Provider::Mistral, Provider::Claude] {
        let token = CancellationToken::new();
        let path = resolve(root.path(), provider, &token, |_| {}).unwrap();
        assert_eq!(
            resolve(root.path(), provider, &token, |progress| assert!(
                progress.is_none()
            ))
            .unwrap(),
            path
        );
    }
}
