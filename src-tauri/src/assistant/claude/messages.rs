use super::{Model, INVALID};
use crate::Result;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

pub(super) fn request(model: &Model, prompt: Value, options: Value) -> Value {
    let tools: Vec<_> = options["dynamicTools"].as_array().unwrap().iter().map(|tool| {
        json!({"name":tool["name"], "description":tool["description"], "input_schema":tool["inputSchema"]})
    }).collect();
    json!({
        "model":model.id, "max_tokens":model.max_tokens,
        "system":options["baseInstructions"],
        "messages":[{"role":"user","content":prompt.to_string()}],
        "tools":tools
    })
}

pub(super) fn answer(blocks: &[Value]) -> Result<String> {
    let text = blocks
        .iter()
        .filter(|item| item["type"] == "text")
        .filter_map(|item| item["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n");
    if text.trim().is_empty() {
        return Err("Claude returned no answer".into());
    }
    Ok(text)
}

pub(super) fn execute(
    blocks: &[Value],
    vision: bool,
    remaining: &mut usize,
    cancellation: &CancellationToken,
    mut execute: impl FnMut(&Value) -> Result<Value>,
) -> Result<Vec<Value>> {
    let calls: Vec<_> = blocks
        .iter()
        .filter(|block| block["type"] == "tool_use")
        .collect();
    if calls.is_empty() {
        return Err(INVALID.into());
    }
    if calls.len() > *remaining {
        return Err("Claude reached the tool call limit".into());
    }
    *remaining -= calls.len();
    let mut results = Vec::new();
    for call in calls {
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        let id = call["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or(INVALID)?;
        let params = json!({
            "callId":id, "tool":call["name"].as_str().ok_or(INVALID)?,
            "arguments":call["input"].as_object().ok_or(INVALID)?
        });
        let result = execute(&params)?;
        let content = result["contentItems"]
            .as_array()
            .ok_or(INVALID)?
            .iter()
            .map(|item| content_block(item, vision))
            .collect::<Result<Vec<_>>>()?;
        results.push(json!({
            "type":"tool_result","tool_use_id":id,"is_error":result["success"] != true,
            "content":content
        }));
    }
    Ok(results)
}

fn content_block(item: &Value, vision: bool) -> Result<Value> {
    match item["type"].as_str() {
        Some("inputText") => {
            let text = item["text"].as_str().ok_or(INVALID)?;
            let text = if text.trim().is_empty() {
                "No content."
            } else {
                text
            };
            Ok(json!({"type":"text","text":text}))
        }
        Some("inputImage") if !vision => {
            Ok(json!({"type":"text","text":"Image omitted because this model cannot read images."}))
        }
        Some("inputImage") => {
            let (mime, data) = item["imageUrl"]
                .as_str()
                .and_then(|url| url.strip_prefix("data:"))
                .and_then(|url| url.split_once(";base64,"))
                .filter(|(mime, data)| {
                    matches!(
                        *mime,
                        "image/png" | "image/jpeg" | "image/gif" | "image/webp"
                    ) && !data.is_empty()
                })
                .ok_or(INVALID)?;
            Ok(json!({"type":"image","source":{"type":"base64","media_type":mime,"data":data}}))
        }
        _ => Err(INVALID.into()),
    }
}
