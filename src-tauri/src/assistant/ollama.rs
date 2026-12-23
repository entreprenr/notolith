mod messages;
#[cfg(test)]
mod tests;

use super::ChatTools;
use crate::Result;
use reqwest::{redirect::Policy, RequestBuilder, StatusCode};
use serde::Serialize;
use serde_json::{json, Value};
use std::{collections::BTreeMap, net::SocketAddr, time::Duration};
use tauri::async_runtime::block_on;
use tokio_util::sync::CancellationToken;

const INVALID_ADDRESS: &str = "Enter a local Ollama address such as http://127.0.0.1:11434.";
const UNAVAILABLE: &str =
    "Could not reach Ollama. Start Ollama and check the local server address.";
const INVALID: &str = "Invalid response from Ollama";
const MISSING: &str =
    "This local model is unavailable. Refresh models in AI integration and choose another model.";
const TIMEOUT: &str = "Ollama timed out. Try a smaller model or a shorter question.";
const METADATA_TIMEOUT: Duration = Duration::from_secs(8);

pub(super) struct Client {
    http: reqwest::Client,
    address: String,
}

#[derive(Serialize)]
pub(super) struct Model {
    id: String,
    pub(super) tools: bool,
    vision: bool,
    #[serde(skip)]
    reference: String,
}

fn local_address(address: &str) -> Result<String> {
    let address = address.trim().trim_end_matches('/');
    let address = address.strip_prefix("http://").unwrap_or(address);
    let address = address.replacen("localhost:", "127.0.0.1:", 1);
    let socket = address.parse::<SocketAddr>().map_err(|_| INVALID_ADDRESS)?;
    if !socket.ip().is_loopback() || socket.port() == 0 {
        return Err(INVALID_ADDRESS.into());
    }
    Ok(format!("http://{socket}"))
}

fn remote(entry: &Value) -> bool {
    ["remote_model", "remote_host"]
        .iter()
        .any(|key| !entry[key].is_null() && entry[key] != "")
}

fn local_tag(entry: &Value) -> Option<&str> {
    let id = entry["model"].as_str().or_else(|| entry["name"].as_str())?;
    let tag = id.rsplit(':').next()?.trim().to_ascii_lowercase();
    if id.trim().is_empty() || remote(entry) || tag == "cloud" || tag.ends_with("-cloud") {
        return None;
    }
    Some(id)
}

impl Client {
    pub(super) fn new(address: &str) -> Result<Self> {
        let address = local_address(address)?;
        let http = reqwest::Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(600))
            .build()
            .map_err(|_| UNAVAILABLE)?;
        Ok(Self { http, address })
    }

    pub(super) fn account(&self, action: &str, cancellation: &CancellationToken) -> Result<Value> {
        match action {
            "login" | "account" => {
                let version = self.get("version", cancellation)?;
                if version["version"].as_str().is_none_or(str::is_empty) {
                    return Err(INVALID.into());
                }
                Ok(json!(self.address))
            }
            "models" => Ok(json!(self.models(cancellation)?)),
            _ => Err("Invalid action".into()),
        }
    }

    fn send(&self, request: RequestBuilder, cancellation: &CancellationToken) -> Result<Value> {
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        block_on(cancellation.run_until_cancelled(async {
            let response = request.send().await.map_err(|error| {
                if error.is_timeout() {
                    TIMEOUT
                } else {
                    UNAVAILABLE
                }
            })?;
            let status = response.status();
            let data = response.json::<Value>().await;
            if !status.is_success() {
                return Err(api_error(status, &data.unwrap_or_default()).into());
            }
            let data = data.map_err(|_| INVALID)?;
            if data["error"].is_string() {
                return Err(INVALID.into());
            }
            Ok(data)
        }))
        .ok_or("Cancelled")?
    }

    fn get(&self, path: &str, cancellation: &CancellationToken) -> Result<Value> {
        let request = self
            .http
            .get(format!("{}/api/{path}", self.address))
            .timeout(METADATA_TIMEOUT);
        self.send(request, cancellation)
    }

    fn tags(&self, cancellation: &CancellationToken) -> Result<Vec<Value>> {
        let mut data = self.get("tags", cancellation)?;
        match data["models"].take() {
            Value::Array(models) => Ok(models),
            _ => Err(INVALID.into()),
        }
    }

    fn model(
        &self,
        id: &str,
        entry: &Value,
        cancellation: &CancellationToken,
    ) -> Result<Option<Model>> {
        // Newer Ollama versions include capabilities in /api/tags and accept an
        // explicit :local source. Older versions report capabilities via /api/show.
        let (reference, capabilities) = if entry["capabilities"].is_array() {
            (format!("{id}:local"), entry["capabilities"].clone())
        } else {
            let request = self
                .http
                .post(format!("{}/api/show", self.address))
                .timeout(METADATA_TIMEOUT)
                .json(&json!({"model":id}));
            let details = match self.send(request, cancellation) {
                Ok(details) => details,
                Err(error) if error == MISSING => return Ok(None),
                Err(error) => return Err(error),
            };
            if remote(&details) {
                return Ok(None);
            }
            (id.to_string(), details["capabilities"].clone())
        };
        let Some(capabilities) = capabilities.as_array() else {
            return Ok(None);
        };
        let supports = |feature: &str| capabilities.iter().any(|value| value == feature);
        if !supports("completion") {
            return Ok(None);
        }
        Ok(Some(Model {
            id: id.into(),
            reference,
            tools: supports("tools"),
            vision: supports("vision"),
        }))
    }

    fn models(&self, cancellation: &CancellationToken) -> Result<Vec<Model>> {
        let tags = self.tags(cancellation)?;
        let mut models = BTreeMap::new();
        for entry in &tags {
            let Some(id) = local_tag(entry) else { continue };
            if let Some(model) = self.model(id, entry, cancellation)? {
                models.insert(id, model);
            }
        }
        Ok(models.into_values().collect())
    }

    pub(super) fn selected(
        &self,
        selected: &str,
        cancellation: &CancellationToken,
    ) -> Result<Model> {
        if selected.is_empty() {
            return Err("Choose a local Ollama model in AI integration.".into());
        }
        let tags = self.tags(cancellation)?;
        let entry = tags
            .iter()
            .find(|entry| local_tag(entry) == Some(selected))
            .ok_or(MISSING)?;
        self.model(selected, entry, cancellation)?
            .ok_or(MISSING.into())
    }

    pub(super) fn ask(
        &self,
        mut prompt: Value,
        mut tools: ChatTools,
        model: &Model,
    ) -> Result<Value> {
        let request = if let Some(action) = tools.note_action {
            messages::request(model, prompt, action.instructions())
        } else if model.tools {
            let options = tools.options(&mut prompt);
            messages::with_tools(model, prompt, options)
        } else {
            let result = tools.library(&json!({
                "tool":"note_excerpts", "callId":"ollama-context",
                "arguments":{"query":prompt["question"], "path":prompt["currentNote"]}
            }))?;
            messages::with_excerpts(model, prompt, result)?
        };
        let cancellation = tools.cancellation.clone();
        let answer = self.converse(model, request, &cancellation, |call| tools.execute(call))?;
        Ok(json!({"answer":answer,"calls":tools.calls}))
    }

    fn converse(
        &self,
        model: &Model,
        mut body: Value,
        cancellation: &CancellationToken,
        mut execute: impl FnMut(&Value) -> Result<Value>,
    ) -> Result<String> {
        let mut remaining = 32;
        loop {
            let request = self
                .http
                .post(format!("{}/api/chat", self.address))
                .json(&body);
            let response = self.send(request, cancellation)?;
            if response["done_reason"] == "length" {
                return Err("Ollama reached its token limit. Try a shorter question.".into());
            }
            let message = &response["message"];
            if remote(&response) || response["done"] != true || message["role"] != "assistant" {
                return Err(INVALID.into());
            }
            let calls = &message["tool_calls"];
            if calls.is_null() || calls.as_array().is_some_and(Vec::is_empty) {
                return message["content"]
                    .as_str()
                    .filter(|text| !text.trim().is_empty())
                    .map(String::from)
                    .ok_or("Ollama returned no answer".into());
            }
            let calls = calls.as_array().ok_or(INVALID)?;
            if !model.tools {
                return Err(INVALID.into());
            }
            if calls.len() > remaining {
                return Err("Ollama reached the tool call limit".into());
            }
            let history = body["messages"].as_array_mut().ok_or(INVALID)?;
            history.push(message.clone());
            for call in calls {
                if cancellation.is_cancelled() {
                    return Err("Cancelled".into());
                }
                let result = messages::tool_result(call, remaining, model.vision, &mut execute)?;
                history.push(result);
                remaining -= 1;
            }
        }
    }
}

fn api_error(status: StatusCode, body: &Value) -> &'static str {
    let error = body["error"].as_str().unwrap_or_default().to_lowercase();
    match status {
        StatusCode::NOT_FOUND => MISSING,
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
            "Ollama denied access. Check that the address points to your local Ollama server."
        }
        _ if error.contains("memory") || error.contains("vram") => {
            "Ollama needs more memory. Try a smaller model."
        }
        _ if error.contains("context length") || error.contains("context window") => {
            "Ollama reached its token limit. Try a shorter question."
        }
        _ => "Ollama request failed. Check the model and the local server.",
    }
}
