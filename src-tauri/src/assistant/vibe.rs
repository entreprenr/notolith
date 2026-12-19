use super::{mistral, Session};
use crate::{cache, message, storage, Result};
use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Cursor,
    path::{Path, PathBuf},
    process::Command,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

const DIGEST: &str = env!("VIBE_SHA256");
const START_ERROR: &str = "Could not start bundled Mistral Vibe";
const AUTH_ERROR: &str = "Could not access Mistral. Check your connection and try again.";
pub(super) const RECONNECT: &str =
    "Your Mistral session is no longer valid. Sign in again in AI integration.";
const STORE_ERROR: &str = "Could not access the system credential store";
const TIMEOUT: &str = "Mistral timed out";

fn unpack(archive: &Path, cache: &Path) -> Result<PathBuf> {
    let directory = cache.join(format!("vibe-{DIGEST}"));
    let binary = directory.join(format!("vibe-app-server{}", std::env::consts::EXE_SUFFIX));
    if binary.is_file() {
        return Ok(binary);
    }

    let bytes = fs::read(archive).map_err(message)?;
    if format!("{:x}", Sha256::digest(&bytes)) != DIGEST {
        return Err(START_ERROR.into());
    }
    let staging = tempfile::tempdir_in(cache).map_err(message)?;
    zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(message)?
        .extract(staging.path())
        .map_err(message)?;
    if let Err(error) = fs::rename(staging.path(), &directory) {
        if !binary.is_file() {
            return Err(message(error));
        }
    }
    Ok(binary)
}

pub(super) fn bundled_command(app: &AppHandle) -> Result<Command> {
    let archive = app
        .path()
        .resource_dir()
        .map_err(message)?
        .join("target/sidecars/vibe.zip");
    let binary = unpack(&archive, &cache(app)?)?;
    command(&binary, &storage(app)?.join("vibe"))
}

fn command(binary: &Path, home: &Path) -> Result<Command> {
    let workspace = home.join("empty");
    fs::create_dir_all(&workspace).map_err(message)?;
    let mut command = Command::new(binary);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    for (key, _) in std::env::vars_os() {
        let name = key.to_string_lossy().to_ascii_uppercase();
        if name.starts_with("VIBE_") || name.starts_with("MISTRAL_") || name.starts_with("PYTHON") {
            command.env_remove(key);
        }
    }
    command
        .current_dir(workspace)
        .env("VIBE_HOME", home)
        .env("VIBE_CLI_OIDC_ENABLED", "1")
        .env("VIBE_TOKEN_STORE", "keyring")
        .args(["--no-target-preload", "--disable-external-monitoring"]);
    Ok(command)
}

fn call(session: &mut Session, method: &str, params: Value) -> Result<Value> {
    session.sequence += 1;
    session.send(json!({"jsonrpc":"2.0","id":session.sequence,"method":method,"params":params}))?;
    loop {
        let event = session
            .output
            .recv_timeout(Duration::from_secs(60))
            .map_err(|error| match error {
                std::sync::mpsc::RecvTimeoutError::Timeout => TIMEOUT,
                std::sync::mpsc::RecvTimeoutError::Disconnected => START_ERROR,
            })?;
        if event["id"] != session.sequence || event.get("method").is_some() {
            continue;
        }
        if let Some(result) = event.get("result") {
            return Ok(result.clone());
        }
        let error = event["error"]["message"].as_str().unwrap_or_default();
        return Err(auth_error(error).into());
    }
}

fn auth_error(error: &str) -> &'static str {
    if error.starts_with("OIDC re-login required:")
        || error == "OIDC access token rejected; re-login required"
        || error == "OIDC refresh changed the authenticated identity"
    {
        RECONNECT
    } else if error.to_ascii_lowercase().contains("keyring") {
        STORE_ERROR
    } else if error.starts_with("No accessible OIDC workspace found") {
        mistral::DENIED
    } else {
        AUTH_ERROR
    }
}

pub(super) fn initialize(session: &mut Session) -> Result<()> {
    let result = call(
        session,
        "initialize",
        json!({
            "clientInfo":{"name":"notolith","version":env!("CARGO_PKG_VERSION")}
        }),
    )?;
    if result["serverInfo"]["name"] != "vibe-app-server" || result["protocolVersion"] != 1 {
        return Err(START_ERROR.into());
    }
    session.send(json!({"jsonrpc":"2.0","method":"initialized","params":{}}))
}

fn login(session: &mut Session, open: impl FnOnce(&str) -> Result<()>) -> Result<()> {
    let start = call(session, "setup/oidc-start", json!({"flow":"browser"}))?;
    let attempt = start["attemptId"].as_str().ok_or("Sign-in failed")?;
    let mut open = Some(open);
    let deadline = Instant::now() + Duration::from_secs(300);
    while Instant::now() < deadline {
        let poll = call(session, "setup/oidc-poll", json!({"attemptId":attempt}))?;
        match poll["status"].as_str() {
            Some("completed") if open.is_none() => return Ok(()),
            Some("waiting" | "exchanging") => {
                if let Some(url) = poll["authorizationUrl"].as_str() {
                    if !url.starts_with("https://auth.mistral.ai/oauth2/auth?") {
                        return Err("Invalid sign-in URL".into());
                    }
                    if let Some(open) = open.take() {
                        open(url)?;
                    }
                }
            }
            _ if poll["errorType"] == "storage_error" => return Err(STORE_ERROR.into()),
            _ => return Err("Sign-in failed".into()),
        }
        std::thread::sleep(Duration::from_millis(350));
    }
    Err(TIMEOUT.into())
}

fn api_headers(response: &Value) -> Result<HeaderMap> {
    let values = &response["headers"];
    let mut headers = HeaderMap::new();
    let bearer = values["Authorization"]
        .as_str()
        .filter(|value| value.starts_with("Bearer ") && value.len() > 7)
        .ok_or(AUTH_ERROR)?;
    let mut authorization = HeaderValue::from_str(bearer).map_err(|_| AUTH_ERROR)?;
    authorization.set_sensitive(true);
    headers.insert(AUTHORIZATION, authorization);
    for key in ["x-external-organization-id", "x-external-workspace-id"] {
        if let Some(value) = values[key].as_str() {
            headers.insert(key, HeaderValue::from_str(value).map_err(|_| AUTH_ERROR)?);
        }
    }
    Ok(headers)
}

pub(super) fn headers(session: &mut Session, url: &str) -> Result<HeaderMap> {
    let _guard = session.credential_update.lock().map_err(message)?;
    let response = call(session, "setup/oidc-headers", json!({"url":url}))?;
    api_headers(&response)
}

pub(super) fn account(
    session: &mut Session,
    action: &str,
    open: impl FnOnce(&str) -> Result<()>,
) -> Result<Value> {
    match action {
        "logout" => {
            call(session, "setup/oidc-clear", json!({}))?;
            return Ok(json!(""));
        }
        "login" => login(session, open)?,
        "account" => {}
        _ => return Err("Invalid action".into()),
    }
    let headers = headers(session, mistral::IDENTITY)?;
    Ok(json!(mistral::identity(headers)?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assistant::{Assistant, Provider};

    #[test]
    fn bundled_server_handles_oidc_without_system_vibe_or_python() {
        let directory = tempfile::tempdir().unwrap();
        let archive = Path::new(env!("CARGO_MANIFEST_DIR")).join("target/sidecars/vibe.zip");
        let binary = unpack(&archive, directory.path()).unwrap();
        assert_eq!(unpack(&archive, directory.path()).unwrap(), binary);
        let mut command = command(&binary, &directory.path().join("profile")).unwrap();
        command
            .env("PATH", directory.path())
            .env("VIBE_TOKEN_STORE", "memory")
            .env("VIBE_TEST_DISABLE_KEYRING", "1");
        let assistant = Assistant::default();
        let mut session = Session::spawn(command, &assistant, Provider::Mistral).unwrap();
        session.initialize().unwrap();
        assert_eq!(
            account(&mut session, "account", |_| panic!()).unwrap_err(),
            RECONNECT
        );
        assert_eq!(account(&mut session, "logout", |_| panic!()).unwrap(), "");
        assistant.interrupt();
        assert!(assistant.child.lock().unwrap().is_none());
    }

    #[cfg(unix)]
    #[test]
    fn interrupt_waits_for_the_pending_credential_exchange_before_cleanup() {
        let assistant = Assistant::default();
        let mut session =
            Session::spawn(Command::new("cat"), &assistant, Provider::Mistral).unwrap();
        let (reply, responses) = std::sync::mpsc::channel();
        let requests = std::mem::replace(&mut session.output, responses);
        std::thread::scope(|scope| {
            let assistant = &assistant;
            scope.spawn(move || {
                let request = requests.recv_timeout(Duration::from_secs(5)).unwrap();
                assert_eq!(request["method"], "setup/oidc-headers");
                assistant.interrupt();
                assert!(assistant.child.lock().unwrap().is_some());
                reply
                    .send(json!({
                        "id":request["id"],
                        "result":{"headers":{"Authorization":"Bearer renewed"}}
                    }))
                    .unwrap();
            });
            assert!(headers(&mut session, mistral::IDENTITY).is_ok());
        });
        assistant.stop();
        assert!(assistant.child.lock().unwrap().is_none());
    }

    #[test]
    fn refresh_failures_distinguish_rejected_credentials_from_retryable_errors() {
        for reason in [
            "refresh token rejected",
            "no refresh token",
            "ID token was not renewed",
        ] {
            assert_eq!(
                auth_error(&format!("OIDC re-login required: {reason}")),
                RECONNECT
            );
        }
        assert_eq!(auth_error("system keyring is locked"), STORE_ERROR);
        for reason in [
            "OIDC refresh temporarily unavailable; retry later",
            "OIDC credentials changed during refresh; retry or re-login",
            "unknown failure with private details",
        ] {
            assert_eq!(auth_error(reason), AUTH_ERROR);
        }
    }

    #[test]
    fn credentials_are_sensitive_and_limited_to_mistral_headers() {
        let mut response = json!({"headers":{
            "Authorization":"Bearer example", "x-external-organization-id":"org",
            "x-external-workspace-id":"workspace", "other":"ignored"
        }});
        let headers = api_headers(&response).unwrap();
        assert_eq!(headers.len(), 3);
        assert!(headers[AUTHORIZATION].is_sensitive());
        assert_eq!(headers["x-external-workspace-id"], "workspace");
        response["headers"]["Authorization"] = json!("invalid");
        assert!(api_headers(&response).is_err());
    }
}
