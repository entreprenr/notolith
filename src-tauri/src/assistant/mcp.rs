use super::Session;
use crate::Result;
use serde_json::{json, Value};
use std::{path::Path, process::Command};
use tauri::{ipc::Channel, AppHandle};

pub fn server_id(root: &str, url: &str) -> String {
    format!(
        "source_{}",
        &blake3::hash(format!("{root}\0{url}").as_bytes()).to_hex()[..16]
    )
}

pub fn configure(command: &mut Command, storage: &Path, root: &str, url: &str) -> Result<String> {
    let server = server_id(root, url);
    let transport = if let Some(id) = url.strip_prefix("stdio:") {
        if id.is_empty()
            || !id
                .chars()
                .all(|letter| letter.is_ascii_alphanumeric() || letter == '-')
        {
            return Err("Invalid server".into());
        }
        let path = storage
            .join("servers")
            .join(id)
            .with_extension(std::env::consts::EXE_EXTENSION);
        if !path.is_file() || path.is_symlink() {
            return Err("Trusted server missing".into());
        }
        format!("command={}", json!(path))
    } else {
        let endpoint = tauri::Url::parse(url).map_err(|_| "Invalid URL")?;
        if !(endpoint.scheme() == "https"
            || (endpoint.scheme() == "http" && endpoint.host_str() == Some("localhost")))
            || !endpoint.username().is_empty()
            || endpoint.password().is_some()
            || endpoint.fragment().is_some()
        {
            return Err("Invalid URL".into());
        }
        format!("url={}", json!(url))
    };
    // Ask Codex to route each call through our native read-only check.
    command.args([
        "-c",
        &format!("mcp_servers.{server}.{transport}"),
        "-c",
        &format!("mcp_servers.{server}.default_tools_approval_mode=\"prompt\""),
    ]);
    Ok(server)
}

pub fn unavailable(channel: &Channel<Value>, url: &str) -> Result<()> {
    channel
        .send(json!({"kind":"mcpUnavailable","url":url}))
        .map_err(crate::message)
}

fn inventory(session: &mut Session, name: &str, thread: Option<&str>) -> Result<Value> {
    let response = session.call(
        "mcpServerStatus/list",
        json!({
            "serverName": name, "threadId": thread, "detail": "toolsAndAuthOnly"
        }),
    )?;
    response["data"]
        .as_array()
        .and_then(|items| items.iter().find(|item| item["name"] == name))
        .cloned()
        .ok_or_else(|| "MCP server unavailable".into())
}

fn needs_login(status: &Value) -> bool {
    status["runtimeStatus"] == "authenticationRequired"
        || (status["authStatus"] == "notLoggedIn" && !has_tools(status))
}

fn has_tools(status: &Value) -> bool {
    status["tools"]
        .as_object()
        .is_some_and(|tools| !tools.is_empty())
        && status["toolsError"].is_null()
}

pub fn connect(session: &mut Session, app: &AppHandle, name: &str) -> Result<Value> {
    let mut status = inventory(session, name, None)?;
    if needs_login(&status) {
        session.login(app, Some(name))?;
        status = inventory(session, name, None)?;
    }
    read_only_tools(&status)?;
    Ok(Value::Null)
}

fn read_only(annotations: &Value) -> bool {
    annotations["readOnlyHint"] == true && annotations["destructiveHint"] != true
}

fn read_only_tools(status: &Value) -> Result<Vec<String>> {
    if !status["toolsError"].is_null() {
        return Err("MCP server unavailable".into());
    }
    let mut names = Vec::new();
    if let Some(tools) = status["tools"].as_object() {
        for (name, tool) in tools {
            if tool["name"] == name.as_str() && read_only(&tool["annotations"]) {
                names.push(name.clone());
            }
        }
    }
    if names.is_empty() {
        return Err("No tools marked read-only".into());
    }
    names.sort();
    Ok(names)
}

pub fn restrict(session: &mut Session, name: &str, config: &mut Value) -> bool {
    match inventory(session, name, None).and_then(|status| read_only_tools(&status)) {
        Ok(tools) => {
            config[format!("mcp_servers.{name}.enabled_tools")] = json!(tools);
            true
        }
        Err(_) => {
            config[format!("mcp_servers.{name}.enabled")] = json!(false);
            false
        }
    }
}

pub fn verify(session: &mut Session, thread: &str, name: &str) -> Result<Vec<String>> {
    let status = inventory(session, name, Some(thread))?;
    if status["runtimeStatus"] != "connected" || !has_tools(&status) {
        return Ok(Vec::new());
    }
    let tools = read_only_tools(&status)?;
    if status["tools"]
        .as_object()
        .is_some_and(|catalog| catalog.len() != tools.len())
    {
        return Err("MCP tool permissions changed".into());
    }
    Ok(tools)
}

pub fn allows_call(params: &Value, verified_tools: &[String]) -> bool {
    let metadata = &params["_meta"];
    params["mode"] == "form"
        && metadata["codex_approval_kind"] == "mcp_tool_call"
        && read_only(&metadata["tool_annotations"])
        && verified_tools
            .iter()
            .any(|name| metadata["tool_name"] == name.as_str())
}

pub fn receipt(item: &Value, url: &str) -> Value {
    let result = &item["result"];
    let success = item["status"] == "completed"
        && item["error"].is_null()
        && !result.is_null()
        && result["isError"] != true;
    let text = if let Some(error) = item["error"]["message"].as_str() {
        error.to_owned()
    } else if !result["structuredContent"].is_null() {
        result["structuredContent"].to_string()
    } else {
        result["content"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|part| part["text"].as_str())
            .collect::<Vec<_>>()
            .join("\n")
    };
    let mut preview: String = text.chars().take(2000).collect();
    if preview.len() < text.len() {
        preview.push('…');
    }
    json!({"url":url,"tool":item["tool"],"success":success,"preview":preview})
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_explicit_read_only_annotations_allow_discovery() {
        let mut status = json!({"authStatus":"unsupported","tools":{
            "read":{"name":"read","annotations":{"readOnlyHint":true}},
            "write":{"name":"write","annotations":{"readOnlyHint":false}},
            "unknown":{"name":"unknown"},
            "conflict":{"name":"conflict","annotations":{"readOnlyHint":true,"destructiveHint":true}}
        }});
        assert!(!needs_login(&status));
        assert_eq!(read_only_tools(&status).unwrap(), ["read"]);
        status["tools"].as_object_mut().unwrap().remove("read");
        assert!(read_only_tools(&status).is_err());
        assert!(needs_login(&json!({"authStatus":"notLoggedIn","tools":{}})));
    }

    #[test]
    fn automatic_approval_requires_a_verified_tool_and_current_read_only_annotation() {
        let tools = vec!["read".to_owned()];
        let mut params = json!({"mode":"form","_meta":{
            "codex_approval_kind":"mcp_tool_call","tool_name":"read",
            "tool_annotations":{"readOnlyHint":true}
        }});
        assert!(allows_call(&params, &tools));
        assert!(!allows_call(&params, &[]));
        assert!(!allows_call(&params, &["other".to_owned()]));
        params["mode"] = json!("url");
        assert!(!allows_call(&params, &tools));
        params["mode"] = json!("form");
        params["_meta"]["codex_approval_kind"] = Value::Null;
        assert!(!allows_call(&params, &tools));
        params["_meta"]["codex_approval_kind"] = json!("mcp_tool_call");
        for annotations in [
            Value::Null,
            json!({}),
            json!({"readOnlyHint":false}),
            json!({"readOnlyHint":"true"}),
            json!({"readOnlyHint":true,"destructiveHint":true}),
        ] {
            params["_meta"]["tool_annotations"] = annotations;
            assert!(!allows_call(&params, &tools));
        }
    }

    #[test]
    fn server_config_rejects_untrusted_endpoints_and_scopes_identifiers() {
        let profile = tempfile::tempdir().unwrap();
        let mut command = Command::new("codex");
        for url in [
            "http://example.org",
            "https://a:b@example.org",
            "stdio:../bin",
            "stdio:",
            "file:///a",
        ] {
            assert!(configure(&mut command, profile.path(), "library", url).is_err());
        }
        configure(
            &mut command,
            profile.path(),
            "library",
            "https://example.org",
        )
        .unwrap();
        assert!(command.get_args().any(|arg| arg
            .to_string_lossy()
            .ends_with("default_tools_approval_mode=\"prompt\"")));
        assert_ne!(
            server_id("first", "stdio:test"),
            server_id("second", "stdio:test")
        );
    }

    #[test]
    fn receipts_distinguish_results_from_failures_and_bound_saved_text() {
        let mut item = json!({"status":"completed","tool":"read","result":{"content":[{"text":"ü".repeat(2010)}]}});
        let complete = receipt(&item, "stdio:test");
        assert_eq!(complete["success"], true);
        assert_eq!(complete["preview"].as_str().unwrap().chars().count(), 2001);
        item["status"] = json!("failed");
        item["error"] = json!({"message":"Declined"});
        item["result"] = Value::Null;
        assert_eq!(
            receipt(&item, "stdio:test"),
            json!({"url":"stdio:test","success":false,"tool":"read","preview":"Declined"})
        );
    }
}
