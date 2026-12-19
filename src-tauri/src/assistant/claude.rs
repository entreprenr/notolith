mod auth;
mod messages;
#[cfg(test)]
mod tests;

use super::{bundled_binary, ChatTools};
use crate::{storage, Result};
use auth::Profile;
use reqwest::{redirect::Policy, RequestBuilder, StatusCode, Url};
use serde::Serialize;
use serde_json::{json, Value};
use std::{collections::HashSet, time::Duration};
use tauri::{async_runtime::block_on, AppHandle};
use tokio_util::sync::CancellationToken;

const UNAVAILABLE: &str = "Could not reach Claude Console. Check your connection and try again.";
const RECONNECT: &str = "Your Claude session is no longer valid. Sign in again in AI integration.";
const INVALID: &str = "Invalid response from Claude";
const MISSING_MODEL: &str = "This Claude model is unavailable. Choose a model in AI integration.";
const BILLING: &str = "Check your Claude API credits and spending limits in Claude Console.";
const TIMEOUT: &str = "Claude timed out";

pub(super) struct Client {
    profile: Profile,
    http: reqwest::Client,
    base: Url,
}

#[derive(Debug, Serialize)]
struct Model {
    id: String,
    name: String,
    default: bool,
    vision: bool,
    #[serde(skip)]
    max_tokens: u64,
}

impl Client {
    pub(super) fn bundled(app: &AppHandle) -> Result<Self> {
        let profile = Profile::new(bundled_binary(app, "ant")?, storage(app)?.join("claude"))?;
        Self::new(profile, "https://api.anthropic.com/v1/")
    }

    fn new(profile: Profile, base: &str) -> Result<Self> {
        let http = reqwest::Client::builder()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(300))
            .build()
            .map_err(|_| UNAVAILABLE)?;
        Ok(Self {
            profile,
            http,
            base: Url::parse(base).map_err(|_| UNAVAILABLE)?,
        })
    }

    pub(super) fn account(
        &self,
        action: &str,
        cancellation: &CancellationToken,
        open: impl FnOnce(&str) -> Result<()>,
    ) -> Result<Value> {
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        match action {
            "logout" => {
                self.profile.logout()?;
                Ok(json!(""))
            }
            "models" => Ok(json!(self.models(cancellation)?)),
            "login" | "account" => {
                if action == "login" {
                    self.profile.login(
                        &self.base.origin().ascii_serialization(),
                        cancellation,
                        open,
                    )?;
                }
                Ok(json!(self.profile.credentials()?.label()))
            }
            _ => Err("Invalid action".into()),
        }
    }

    fn send(&self, request: RequestBuilder, cancellation: &CancellationToken) -> Result<Value> {
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        let request = self.profile.credentials()?.authorize(request);
        block_on(cancellation.run_until_cancelled(async {
            let response = request.send().await.map_err(|error| {
                if error.is_timeout() {
                    TIMEOUT
                } else {
                    UNAVAILABLE
                }
            })?;
            let status = response.status();
            let body = response.json::<Value>().await;
            if !status.is_success() {
                return Err(api_error(status, &body.unwrap_or_default()).into());
            }
            body.map_err(|_| INVALID.into())
        }))
        .ok_or("Cancelled")?
    }

    fn models(&self, cancellation: &CancellationToken) -> Result<Vec<Model>> {
        let mut models = Vec::new();
        let mut cursors = HashSet::new();
        let mut seen = HashSet::new();
        let mut has_default = false;
        let mut url = self.base.join("models").map_err(|_| INVALID)?;
        loop {
            let request = self.http.get(url.clone()).timeout(Duration::from_secs(12));
            let page = self.send(request, cancellation)?;
            for entry in page["data"].as_array().ok_or(INVALID)? {
                let Some(id) = entry["id"].as_str().filter(|id| !id.is_empty()) else {
                    continue;
                };
                if entry["lifecycle"] == "retired" || !seen.insert(id.to_string()) {
                    continue;
                }
                let default =
                    !has_default && entry["line"] == "haiku" && entry["lifecycle"] != "deprecated";
                has_default |= default;
                models.push(Model {
                    id: id.to_string(),
                    name: entry["display_name"].as_str().unwrap_or(id).to_string(),
                    default,
                    vision: entry["capabilities"]["image_input"]["supported"] != false,
                    max_tokens: entry["max_tokens"]
                        .as_u64()
                        .filter(|size| *size > 0)
                        .unwrap_or(8192)
                        .min(8192),
                });
            }
            if page["has_more"] != true {
                break;
            }
            let cursor = page["last_id"]
                .as_str()
                .filter(|id| !id.is_empty())
                .ok_or(INVALID)?;
            if !cursors.insert(cursor.to_string()) {
                return Err(INVALID.into());
            }
            url.query_pairs_mut()
                .clear()
                .append_pair("after_id", cursor);
        }
        if models.is_empty() {
            return Err("No Claude models are available in this workspace.".into());
        }
        Ok(models)
    }

    pub(super) fn ask(
        &self,
        mut prompt: Value,
        mut tools: ChatTools,
        selected: &str,
    ) -> Result<Value> {
        let options = tools.options(&mut prompt);
        let cancellation = tools.cancellation.clone();
        let answer = self.converse(prompt, options, selected, &cancellation, |call| {
            tools.execute(call)
        })?;
        Ok(json!({"answer":answer,"calls":tools.calls}))
    }

    fn converse(
        &self,
        prompt: Value,
        options: Value,
        selected: &str,
        cancellation: &CancellationToken,
        mut execute: impl FnMut(&Value) -> Result<Value>,
    ) -> Result<String> {
        let models = self.models(cancellation)?;
        let model = if selected.is_empty() {
            models
                .iter()
                .find(|model| model.default)
                .ok_or("Choose a Claude model in AI integration.")?
        } else {
            models
                .iter()
                .find(|model| model.id == selected)
                .ok_or(MISSING_MODEL)?
        };
        let url = self.base.join("messages").map_err(|_| INVALID)?;
        let mut request = messages::request(model, prompt, options);
        let mut remaining = 32;
        loop {
            let response = self.send(self.http.post(url.clone()).json(&request), cancellation)?;
            let blocks = response["content"].as_array().ok_or(INVALID)?;
            match response["stop_reason"].as_str() {
                Some("end_turn" | "stop_sequence") => return messages::answer(blocks),
                Some("tool_use") => {
                    let results = messages::execute(
                        blocks,
                        model.vision,
                        &mut remaining,
                        cancellation,
                        &mut execute,
                    )?;
                    let history = request["messages"].as_array_mut().unwrap();
                    history.push(json!({"role":"assistant", "content":blocks}));
                    history.push(json!({"role":"user", "content":results}));
                }
                Some("max_tokens" | "model_context_window_exceeded") => {
                    return Err("Claude reached its token limit. Try a narrower question.".into())
                }
                Some("refusal") => return Err("Claude declined this request.".into()),
                _ => return Err(INVALID.into()),
            }
        }
    }
}

fn api_error(status: StatusCode, body: &Value) -> &'static str {
    let message = body["error"]["message"]
        .as_str()
        .unwrap_or_default()
        .to_ascii_lowercase();
    match status {
        StatusCode::UNAUTHORIZED => RECONNECT,
        StatusCode::PAYMENT_REQUIRED => BILLING,
        StatusCode::BAD_REQUEST | StatusCode::TOO_MANY_REQUESTS
            if body["error"]["details"]["error_code"] == "enforced_spend_limit_reached"
                || body["error"]["type"] == "billing_error"
                || message.contains("credit balance")
                || message.contains("spend limit")
                || message.contains("spending limit") =>
        {
            BILLING
        }
        StatusCode::FORBIDDEN => {
            "Claude denied access. Check your workspace and model permissions."
        }
        StatusCode::NOT_FOUND => MISSING_MODEL,
        StatusCode::TOO_MANY_REQUESTS => {
            "Claude rate or spending limit reached. Check Claude Console or try again later."
        }
        StatusCode::PAYLOAD_TOO_LARGE => {
            "This request is too large for Claude. Try a narrower question."
        }
        status if status.is_server_error() => UNAVAILABLE,
        _ => "Claude request failed",
    }
}
