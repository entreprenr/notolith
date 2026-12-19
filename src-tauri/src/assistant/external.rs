use crate::{
    mcp::{Connection, Failure, Server},
    message, Result,
};
use rmcp::model::CallToolResult;
use serde_json::{json, Value};
use std::{path::Path, time::Duration};
use tauri::{async_runtime::block_on, ipc::Channel};
use tokio_util::sync::CancellationToken;

pub(super) struct External {
    server: Server,
    connection: Connection,
    functions: Vec<String>,
}

fn unavailable(channel: &Channel<Value>, url: &str, failure: &Failure) -> Result<()> {
    channel
        .send(json!({
            "kind":"mcpUnavailable","url":url,"message":failure.message(),
            "reconnect":matches!(failure, Failure::Authorization(_))
        }))
        .map_err(message)
}

impl External {
    pub fn load(
        storage: &Path,
        root: &str,
        servers: Vec<Server>,
        cancellation: &CancellationToken,
        channel: &Channel<Value>,
    ) -> Result<Vec<Self>> {
        let mut available = Vec::new();
        let open = Connection::for_chat(storage, root, servers, cancellation);
        let connections = block_on(cancellation.run_until_cancelled(open)).ok_or("Cancelled")?;
        for (index, (server, result)) in connections.into_iter().enumerate() {
            match result {
                Ok(connection) => available.push(Self::new(index, server, connection)),
                Err(error) => unavailable(channel, &server.url, &error)?,
            }
        }
        Ok(available)
    }

    fn new(index: usize, server: Server, connection: Connection) -> Self {
        let functions = connection
            .tools()
            .iter()
            .enumerate()
            .map(|(number, tool)| {
                let suffix: String = tool
                    .name
                    .chars()
                    .map(|letter| {
                        if letter.is_ascii_alphanumeric() {
                            letter
                        } else {
                            '_'
                        }
                    })
                    .collect();
                let mut name = format!("source{index}_{number}__{suffix}");
                name.truncate(64);
                name
            })
            .collect();
        Self {
            server,
            connection,
            functions,
        }
    }

    pub fn offer(&self, options: &mut Value, names: &mut Value) {
        let functions = options["dynamicTools"].as_array_mut().unwrap();
        for (tool, name) in self.connection.tools().iter().zip(&self.functions) {
            names[name] = json!(self.server.name);
            functions.push(json!({
                "type": "function", "name": name,
                "description": format!("{} / {} (read-only). {}", self.server.name, tool.name, tool.description.as_deref().unwrap_or_default()),
                "inputSchema": tool.input_schema.as_ref()
            }));
        }
    }

    pub fn find(&self, function: &str) -> Option<&str> {
        let index = self.functions.iter().position(|name| name == function)?;
        Some(&self.connection.tools()[index].name)
    }

    pub fn execute(
        &self,
        tool: &str,
        arguments: &Value,
        cancellation: &CancellationToken,
        channel: &Channel<Value>,
        check_access: impl Fn() -> bool,
    ) -> Result<(Value, Value)> {
        if !check_access() {
            return Err("MCP server disabled".into());
        }
        let work = self.connection.call(tool, arguments, check_access);
        let result = block_on(cancellation.run_until_cancelled(async {
            tokio::time::timeout(Duration::from_secs(60), work).await
        }))
        .ok_or("Cancelled")?
        .unwrap_or(Err(Failure::Message("MCP server unavailable")));
        if let Err(error @ Failure::Authorization(_)) = &result {
            unavailable(channel, &self.server.url, error)?;
        }
        Ok(response(&self.server.url, tool, result))
    }

    pub fn url(&self) -> &str {
        &self.server.url
    }
}

fn response(
    url: &str,
    tool: &str,
    result: std::result::Result<CallToolResult, Failure>,
) -> (Value, Value) {
    let mut items = Vec::new();
    let (success, text) = match result {
        Err(error) => (false, error.message().to_owned()),
        Ok(result) => {
            let mut texts = Vec::new();
            for part in &result.content {
                if let Some(text) = part.as_text() {
                    texts.push(text.text.clone());
                } else if let Some(image) = part.as_image() {
                    if matches!(
                        image.mime_type.as_str(),
                        "image/png" | "image/jpeg" | "image/webp" | "image/gif"
                    ) {
                        items.push(json!({"type":"inputImage","imageUrl":format!("data:{};base64,{}",image.mime_type,image.data)}));
                    }
                } else if let Some(resource) = part.as_resource() {
                    texts.push(json!(resource.resource).to_string());
                }
            }
            if let Some(data) = result.structured_content {
                let value = data.to_string();
                if !texts.contains(&value) {
                    texts.insert(0, value);
                }
            }
            (result.is_error != Some(true), texts.join("\n"))
        }
    };
    let mut preview: String = text.chars().take(2000).collect();
    if preview.len() < text.len() {
        preview.push('…');
    }
    if !text.is_empty() || items.is_empty() {
        items.insert(0, json!({"type":"inputText","text":text}));
    }
    (
        json!({"success":success, "contentItems":items}),
        json!({"url":url,"tool":tool,"success":success,"preview":preview}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(unix)]
    use crate::assistant::thread_options;

    #[cfg(unix)]
    #[test]
    fn only_verified_functions_can_read_the_recorded_random_code() {
        use std::os::unix::fs::PermissionsExt;
        let profile = tempfile::tempdir().unwrap();
        let storage = profile.path();
        let executable = storage.join("servers/codes");
        std::fs::create_dir(storage.join("servers")).unwrap();
        std::fs::write(&executable, include_str!("../../../tests/mcp-example.py")).unwrap();
        std::fs::set_permissions(&executable, std::fs::Permissions::from_mode(0o700)).unwrap();
        let server = Server {
            name: "Codes".into(),
            url: "stdio:codes".into(),
            oauth: false,
        };
        let cancellation = CancellationToken::new();
        let channel = Channel::new(|_| Ok(()));
        let missing = Server {
            name: "Offline".into(),
            url: "stdio:offline".into(),
            oauth: false,
        };
        let mut available = External::load(
            storage,
            "library",
            vec![missing, server],
            &cancellation,
            &channel,
        )
        .unwrap();
        assert_eq!(available.len(), 1);
        let external = available.pop().unwrap();
        let mut options = thread_options(true);
        let mut names = json!({});
        external.offer(&mut options, &mut names);
        assert_eq!(options["dynamicTools"].as_array().unwrap().len(), 3);
        assert_eq!(names, json!({"source1_0__fresh_code":"Codes"}));
        assert!(!options.to_string().contains("stdio:"));
        let name = external.find("source1_0__fresh_code").unwrap();
        assert!(external
            .execute(name, &json!({}), &cancellation, &channel, || false)
            .is_err());
        for blocked in ["write_example", "unmarked_example"] {
            assert!(external.find(blocked).is_none());
            assert!(block_on(external.connection.call(blocked, &json!({}), || true)).is_err());
        }
        let (result, receipt) = external
            .execute(name, &json!({}), &cancellation, &channel, || true)
            .unwrap();
        let code = result["contentItems"][0]["text"].as_str().unwrap();
        assert_eq!(code.len(), 32);
        assert_eq!(
            receipt,
            json!({"url":"stdio:codes","tool":"fresh_code","success":true,"preview":code})
        );
        cancellation.cancel();
        assert!(external
            .execute(name, &json!({}), &cancellation, &channel, || true)
            .is_err());
        assert_eq!(
            std::fs::read_to_string(executable.with_extension("log")).unwrap(),
            format!("fresh_code {code}\n")
        );
    }

    #[test]
    fn receipts_bound_previews_and_report_errors() {
        let failed = serde_json::from_value(
            json!({"isError":true,"content":[{"type":"text","text":"ü".repeat(2010)}]}),
        )
        .unwrap();
        let (result, receipt) = response("stdio:test", "read", Ok(failed));
        assert_eq!(result["success"], false);
        assert_eq!(receipt["success"], false);
        assert_eq!(receipt["preview"].as_str().unwrap().chars().count(), 2001);
        let (_, receipt) = response(
            "stdio:test",
            "read",
            Err(Failure::Authorization("secret challenge".into())),
        );
        assert!(!receipt.to_string().contains("secret"));
    }
}
