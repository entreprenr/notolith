use super::{RECONNECT, UNAVAILABLE};
use crate::Result;
use reqwest::RequestBuilder;
use serde::Deserialize;
use std::{
    fs,
    path::PathBuf,
    process::{Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::async_runtime::block_on;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio_util::sync::CancellationToken;

const START_ERROR: &str = "Could not start the bundled Anthropic client";
const STORE_ERROR: &str = "Could not access the Claude sign-in profile";
const SIGN_IN_ERROR: &str = "Claude sign-in failed";
const AUTHORIZE: &str = "https://platform.claude.com/oauth/authorize?";

pub(super) struct Profile {
    binary: PathBuf,
    directory: PathBuf,
}

#[derive(Deserialize)]
pub(super) struct Credentials {
    access_token: String,
    expires_at: u64,
    #[serde(default)]
    account_email: String,
    #[serde(default)]
    organization_name: String,
    #[serde(default)]
    workspace_name: String,
    #[serde(default)]
    workspace_id: String,
}

impl Credentials {
    pub(super) fn label(&self) -> String {
        let label = [
            &self.account_email,
            &self.organization_name,
            &self.workspace_name,
        ]
        .into_iter()
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>()
        .join(" · ");
        if label.is_empty() {
            "Claude Console".into()
        } else {
            label
        }
    }

    pub(super) fn authorize(&self, request: RequestBuilder) -> RequestBuilder {
        let request = request
            .bearer_auth(&self.access_token)
            .header("anthropic-beta", "oauth-2025-04-20")
            .header("anthropic-version", "2026-10-21");
        if self.workspace_id.is_empty() {
            request
        } else {
            request.header("anthropic-workspace-id", &self.workspace_id)
        }
    }
}

impl Profile {
    pub(super) fn new(binary: PathBuf, directory: PathBuf) -> Result<Self> {
        let mut builder = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder
            .recursive(true)
            .create(&directory)
            .map_err(|_| STORE_ERROR)?;
        Ok(Self { binary, directory })
    }

    fn command(&self) -> Command {
        let mut command = Command::new(&self.binary);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        for (key, _) in std::env::vars_os() {
            let name = key.to_string_lossy().to_ascii_uppercase();
            if name.starts_with("ANTHROPIC_") || name.starts_with("CLAUDE_") {
                command.env_remove(key);
            }
        }
        command
            .current_dir(&self.directory)
            .env("ANTHROPIC_CONFIG_DIR", &self.directory)
            .env("NO_COLOR", "1")
            .stdin(Stdio::null())
            .args(["--profile", "notolith", "auth"]);
        command
    }

    pub(super) fn login(
        &self,
        api: &str,
        cancellation: &CancellationToken,
        open: impl FnOnce(&str) -> Result<()>,
    ) -> Result<()> {
        let mut command = self.command();
        // An explicit ephemeral callback port keeps the CLI's PKCE listener
        // active while Notolith opens the URL with the desktop browser.
        command.args([
            "login",
            "--no-browser",
            "--callback-port",
            "0",
            "--base-url",
            api,
        ]);
        block_on(cancellation.run_until_cancelled(browser_login(command, open)))
            .ok_or("Cancelled")?
    }

    pub(super) fn credentials(&self) -> Result<Credentials> {
        // Let the client finish persisting any rotated tokens even after Cancel.
        let output = self
            .command()
            .arg("print-credentials")
            .output()
            .map_err(|_| START_ERROR)?;
        let diagnostics = String::from_utf8_lossy(&output.stderr);
        if !output.status.success() {
            if diagnostics.contains("file does not exist") || diagnostics.contains("no such file") {
                return Err(RECONNECT.into());
            }
            return Err(STORE_ERROR.into());
        }
        // print-credentials can exit successfully with an expired token and a refresh warning.
        if diagnostics.contains("refresh failed") {
            if diagnostics.contains("invalid_grant")
                || diagnostics.contains("token endpoint returned 401")
            {
                return Err(RECONNECT.into());
            }
            return Err(UNAVAILABLE.into());
        }
        let credentials: Credentials =
            serde_json::from_slice(&output.stdout).map_err(|_| STORE_ERROR)?;
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| UNAVAILABLE)?;
        if credentials.access_token.is_empty() || credentials.expires_at <= now.as_secs() {
            return Err(RECONNECT.into());
        }
        Ok(credentials)
    }

    pub(super) fn logout(&self) -> Result<()> {
        let output = self
            .command()
            .args(["logout", "--all"])
            .output()
            .map_err(|_| START_ERROR)?;
        if !output.status.success() {
            return Err(STORE_ERROR.into());
        }
        Ok(())
    }
}

async fn browser_login(command: Command, open: impl FnOnce(&str) -> Result<()>) -> Result<()> {
    let mut child = tokio::process::Command::from(command)
        .kill_on_drop(true)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| START_ERROR)?;
    let mut lines = BufReader::new(child.stderr.take().ok_or(START_ERROR)?).lines();
    let mut open = Some(open);
    while let Some(line) = lines.next_line().await.map_err(|_| SIGN_IN_ERROR)? {
        if line.trim().starts_with(AUTHORIZE) {
            if let Some(open) = open.take() {
                open(line.trim())?;
            }
        }
    }
    if !child.wait().await.map_err(|_| SIGN_IN_ERROR)?.success() || open.is_some() {
        return Err(SIGN_IN_ERROR.into());
    }
    Ok(())
}
