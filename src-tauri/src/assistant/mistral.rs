mod catalog;

use super::{vibe, ChatTools, Session};
use crate::Result;
use catalog::Model;
use reqwest::{header::HeaderMap, redirect::Policy, Client, RequestBuilder, StatusCode};
use serde_json::{json, Value};
use std::time::Duration;
use tauri::async_runtime::block_on;
use tokio_util::sync::CancellationToken;

pub(super) const IDENTITY: &str = "https://api.mistral.ai/v1/users/me";
const MODELS: &str = "https://api.mistral.ai/v1/models";
const RESPONSES: &str = "https://api.mistral.ai/v1/responses";
const UNAVAILABLE: &str = "Could not reach Mistral Cloud";
pub(super) const DENIED: &str =
    "Mistral denied access. Check your workspace and model permissions.";
const INVALID: &str = "Invalid response from Mistral";
const LIMIT: &str = "Mistral reached the tool call limit";

fn client() -> Result<Client> {
    Client::builder()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|_| UNAVAILABLE.into())
}

pub(super) fn identity(headers: HeaderMap) -> Result<String> {
    block_on(async {
        let response = client()?
            .get(IDENTITY)
            .headers(headers)
            .timeout(Duration::from_secs(8))
            .send()
            .await;
        let response = match response {
            Ok(response) if response.status() == StatusCode::UNAUTHORIZED => {
                return Err(vibe::RECONNECT.into())
            }
            Ok(response) if response.status().is_success() => response,
            _ => return Ok("Mistral Cloud".into()),
        };
        let profile = response.json::<Value>().await.unwrap_or_default();
        let label = [
            profile["email"].as_str(),
            profile["organization"]["name"].as_str(),
            profile["workspace"]["name"].as_str(),
        ]
        .into_iter()
        .flatten()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" · ");
        Ok(if label.is_empty() {
            "Mistral Cloud".into()
        } else {
            label
        })
    })
}

async fn send(request: RequestBuilder) -> Result<Value> {
    let response = request.send().await.map_err(|error| {
        if error.is_timeout() {
            "Mistral timed out"
        } else {
            UNAVAILABLE
        }
    })?;
    let status = response.status();
    if status == StatusCode::OK {
        return response.json().await.map_err(|_| INVALID.into());
    }
    if status == StatusCode::TOO_MANY_REQUESTS
        && response
            .headers()
            .get("x-ratelimit-limit-req-minute")
            .is_some_and(|limit| limit == "0")
    {
        return Err("Mistral allows no requests for this model. Check your API plan.".into());
    }
    let body = response.json::<Value>().await.unwrap_or_default();
    Err(api_error(status, &body).into())
}

fn api_error(status: StatusCode, body: &Value) -> &'static str {
    let code = body.get("code").unwrap_or(&body["error"]["code"]);
    let code = code.as_u64().or_else(|| code.as_str()?.parse().ok());
    match (status, code) {
        (StatusCode::BAD_REQUEST, Some(1500)) => catalog::UNAVAILABLE,
        (StatusCode::UNAUTHORIZED, _) => vibe::RECONNECT,
        (StatusCode::PAYMENT_REQUIRED, Some(2314)) =>
            "Your Mistral plan has no API usage. Enable pay-as-you-go with credits or choose a plan with API access.",
        (StatusCode::PAYMENT_REQUIRED, Some(2303)) => "Your Mistral API budget is exhausted.",
        (StatusCode::PAYMENT_REQUIRED, Some(2308)) => "Your Mistral prepaid credits have run out.",
        (StatusCode::PAYMENT_REQUIRED, Some(2300 | 2309..=2313)) => "Mistral spending limit reached.",
        (StatusCode::PAYMENT_REQUIRED, _) => "Mistral blocked this request for billing reasons. Check your plan and credits.",
        (StatusCode::FORBIDDEN, Some(2306)) => "Mistral API access is pending activation.",
        (StatusCode::FORBIDDEN, _) => DENIED,
        (StatusCode::TOO_MANY_REQUESTS, _) => "Mistral rate limit reached. Try again later.",
        _ => "Mistral request failed",
    }
}

pub(super) fn models(
    session: &mut Session,
    cancellation: &CancellationToken,
) -> Result<Vec<Model>> {
    let client = client()?;
    let headers = vibe::headers(session, MODELS)?;
    fetch_models(&client, MODELS, headers, cancellation)
}

fn fetch_models(
    client: &Client,
    url: &str,
    headers: HeaderMap,
    cancellation: &CancellationToken,
) -> Result<Vec<Model>> {
    let request = client
        .get(url)
        .headers(headers)
        .timeout(Duration::from_secs(12));
    let response =
        block_on(cancellation.run_until_cancelled(send(request))).ok_or("Cancelled")??;
    catalog::parse(&response)
}

pub(super) fn ask(
    session: &mut Session,
    mut prompt: Value,
    mut tools: ChatTools,
    selected: &str,
) -> Result<Value> {
    let options = tools.options(&mut prompt);
    let client = client()?;
    let cancellation = tools.cancellation.clone();
    let headers = vibe::headers(session, MODELS)?;
    let catalog = fetch_models(&client, MODELS, headers, &cancellation)?;
    let model = catalog::select(&catalog, selected)?;
    let answer = converse(
        model,
        prompt,
        options,
        &cancellation,
        |request| {
            let headers = vibe::headers(session, RESPONSES)?;
            let request = client.post(RESPONSES).headers(headers).json(request);
            block_on(cancellation.run_until_cancelled(send(request))).ok_or("Cancelled")?
        },
        |call| tools.execute(call),
    )?;
    Ok(json!({"answer":answer,"calls":tools.calls}))
}

fn converse(
    model: &Model,
    prompt: Value,
    options: Value,
    cancellation: &CancellationToken,
    mut complete: impl FnMut(&Value) -> Result<Value>,
    mut execute: impl FnMut(&Value) -> Result<Value>,
) -> Result<String> {
    let functions: Vec<_> = options["dynamicTools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|tool| {
            json!({
                "type":"function", "name":tool["name"], "description":tool["description"],
                "parameters":tool["inputSchema"], "strict":false
            })
        })
        .collect();
    let mut request = json!({
        "model":model.id,
        "store":false,
        "instructions":options["baseInstructions"],
        "input":[{"role":"user","content":prompt.to_string()}],
        "tools":functions
    });
    let mut remaining = 32;
    loop {
        if cancellation.is_cancelled() {
            return Err("Cancelled".into());
        }
        let response = complete(&request)?;
        if response["status"] != "completed" {
            return Err("Mistral request failed".into());
        }
        let output = response["output"].as_array().ok_or(INVALID)?;
        let calls: Vec<_> = output
            .iter()
            .filter(|item| item["type"] == "function_call")
            .collect();
        if calls.is_empty() {
            return answer(output);
        }
        if calls.len() > remaining {
            return Err(LIMIT.into());
        }
        remaining -= calls.len();
        let history = request["input"].as_array_mut().unwrap();
        history.extend_from_slice(output);
        for call in calls {
            if cancellation.is_cancelled() {
                return Err("Cancelled".into());
            }
            let params = tool_call(call)?;
            let result = execute(&params)?;
            history.push(tool_output(&call["call_id"], result, model.vision)?);
        }
    }
}

fn tool_call(call: &Value) -> Result<Value> {
    let arguments: Value =
        serde_json::from_str(call["arguments"].as_str().ok_or(INVALID)?).map_err(|_| INVALID)?;
    if !arguments.is_object() {
        return Err(INVALID.into());
    }
    Ok(json!({
        "tool":call["name"].as_str().ok_or(INVALID)?,
        "callId":call["call_id"].as_str().ok_or(INVALID)?,
        "arguments":arguments
    }))
}

fn tool_output(id: &Value, result: Value, vision: bool) -> Result<Value> {
    let mut output = Vec::new();
    for item in result["contentItems"].as_array().ok_or(INVALID)? {
        match item["type"].as_str() {
            Some("inputText") => output.push(json!({"type":"input_text","text":item["text"]})),
            Some("inputImage") if vision => {
                output.push(json!({"type":"input_image","image_url":item["imageUrl"]}))
            }
            Some("inputImage") => output.push(json!({
                "type":"input_text","text":"Image omitted because this model cannot read images."
            })),
            _ => return Err(INVALID.into()),
        }
    }
    if result["success"] != true {
        output.insert(0, json!({"type":"input_text","text":"Tool call failed."}));
    }
    Ok(json!({"type":"function_call_output","call_id":id,"output":output}))
}

fn answer(output: &[Value]) -> Result<String> {
    let text = output
        .iter()
        .filter(|item| item["type"] == "message" && item["role"] == "assistant")
        .filter_map(|item| item["content"].as_array())
        .flatten()
        .filter(|part| part["type"] == "output_text")
        .filter_map(|part| part["text"].as_str())
        .collect::<Vec<_>>()
        .join("\n");
    if text.trim().is_empty() {
        return Err("Mistral returned no answer".into());
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assistant::thread_options;
    use std::{
        io::{BufRead, BufReader, Read, Write},
        net::{TcpListener, TcpStream},
    };

    fn read_request(stream: &mut TcpStream, expected: &str) -> Value {
        let mut reader = BufReader::new(stream);
        let mut lines = reader.by_ref().lines().map(|line| line.unwrap());
        assert_eq!(lines.next().unwrap(), format!("{expected} HTTP/1.1"));
        let mut size = 0;
        let mut authorized = false;
        let mut workspace = false;
        for line in lines.take_while(|line| !line.is_empty()) {
            if let Some(length) = line.to_ascii_lowercase().strip_prefix("content-length: ") {
                size = length.parse().unwrap();
            }
            authorized |= line.eq_ignore_ascii_case("authorization: Bearer fixture");
            workspace |= line.eq_ignore_ascii_case("x-external-workspace-id: notes");
        }
        assert!(authorized && workspace);
        if size == 0 {
            return Value::Null;
        }
        let mut request = vec![0; size];
        reader.read_exact(&mut request).unwrap();
        assert!(!String::from_utf8_lossy(&request).contains("Bearer fixture"));
        serde_json::from_slice(&request).unwrap()
    }

    fn response(output: Value) -> Value {
        json!({"status":"completed","output":output})
    }

    fn model() -> Model {
        Model {
            id: "fixture".into(),
            default: true,
            vision: true,
        }
    }

    fn reply(stream: &mut TcpStream, body: Value) {
        let body = body.to_string();
        write!(
            stream,
            "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
            body.len()
        )
        .unwrap();
    }

    #[test]
    fn cloud_uses_scoped_tools_and_replays_images_and_text_without_codex_settings() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/v1", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            assert_eq!(read_request(&mut stream, "GET /v1/models"), Value::Null);
            let capabilities =
                json!({"completion_chat":true,"function_calling":true,"vision":true});
            reply(
                &mut stream,
                json!({"data":[
                    {"id":"mistral-small-latest","capabilities":capabilities},
                    {"id":"workspace-model","capabilities":capabilities}
                ]}),
            );
            for step in 0..2 {
                let (mut stream, _) = listener.accept().unwrap();
                let request = read_request(&mut stream, "POST /v1/responses");
                assert_eq!(request["model"], "workspace-model");
                assert_eq!(request["store"], false);
                assert_eq!(request["tools"].as_array().unwrap().len(), 2);
                assert_eq!(
                    request["tools"][1]["parameters"]["required"],
                    json!(["path"])
                );
                assert!(request.get("config").is_none());
                let output = if step == 0 {
                    assert_eq!(request["input"].as_array().unwrap().len(), 1);
                    json!([{"type":"function_call","call_id":"read","name":"library_read",
                        "arguments":r#"{"path":"Attachments/Plan.png"}"#}])
                } else {
                    let result = &request["input"][2];
                    assert_eq!(result["call_id"], "read");
                    assert_eq!(result["type"], "function_call_output");
                    assert_eq!(result["output"][0]["text"], "plan");
                    assert_eq!(
                        result["output"][1]["image_url"],
                        "data:image/png;base64,AA=="
                    );
                    json!([{"type":"reasoning","summary":[]},{"type":"message","role":"assistant",
                        "content":[{"type":"output_text","text":"The plan"}]}])
                };
                reply(&mut stream, response(output));
            }
        });
        let client = client().unwrap();
        let mut headers = HeaderMap::new();
        headers.insert("authorization", "Bearer fixture".parse().unwrap());
        headers.insert("x-external-workspace-id", "notes".parse().unwrap());
        let cancellation = CancellationToken::new();
        let models = fetch_models(
            &client,
            &format!("{base}/models"),
            headers.clone(),
            &cancellation,
        )
        .unwrap();
        assert_eq!(
            catalog::select(&models, "").unwrap().id,
            "mistral-small-latest"
        );
        let selected = catalog::select(&models, "workspace-model").unwrap();
        let result = converse(
            selected,
            json!({"question":"Find the plan"}),
            thread_options(false),
            &cancellation,
            |request| {
                block_on(send(
                    client
                        .post(format!("{base}/responses"))
                        .headers(headers.clone())
                        .json(request),
                ))
            },
            |call| {
                assert_eq!(call["tool"], "library_read");
                assert_eq!(call["arguments"]["path"], "Attachments/Plan.png");
                Ok(json!({"success":true,"contentItems":[
                    {"type":"inputText","text":"plan"},
                    {"type":"inputImage","imageUrl":"data:image/png;base64,AA=="}
                ]}))
            },
        );
        assert_eq!(result.unwrap(), "The plan");
        server.join().unwrap();
    }

    #[test]
    fn text_models_receive_a_notice_instead_of_image_bytes() {
        let result = json!({"success":true,"contentItems":[
            {"type":"inputText","text":"page 4"},
            {"type":"inputImage","imageUrl":"private"}
        ]});
        let output = tool_output(&json!("call"), result, false).unwrap();
        assert_eq!(output["output"][0]["text"], "page 4");
        assert_eq!(output["output"][1]["type"], "input_text");
        assert!(!output.to_string().contains("private"));
    }

    #[test]
    fn billing_and_permissions_have_distinct_errors_without_server_details() {
        for (status, code, expected) in [
            (401, 0, vibe::RECONNECT),
            (402, 2314, "no API usage"),
            (402, 2308, "prepaid credits"),
            (402, 2303, "budget"),
            (402, 2311, "spending limit"),
            (402, 0, "billing"),
            (403, 0, "permissions"),
            (403, 2306, "pending activation"),
            (400, 1500, "model is unavailable"),
        ] {
            let status = StatusCode::from_u16(status).unwrap();
            let error = api_error(status, &json!({"code":code, "message":"private"}));
            assert!(error.contains(expected));
            assert!(!error.contains("private"));
            assert_eq!(
                error,
                api_error(status, &json!({"error":{"code":code.to_string()}}))
            );
        }
    }

    #[test]
    fn cancellation_in_a_batch_stops_calls_and_follow_up_requests() {
        let cancellation = CancellationToken::new();
        let call = json!({"type":"function_call","name":"library_search","call_id":"one","arguments":"{}"});
        let mut count = 0;
        let result = converse(
            &model(),
            json!({}),
            thread_options(false),
            &cancellation,
            |_| Ok(response(json!([call, call]))),
            |_| {
                count += 1;
                cancellation.cancel();
                Ok(json!({"success":true,"contentItems":[]}))
            },
        );
        assert_eq!(count, 1);
        assert_eq!(result.unwrap_err(), "Cancelled");
    }

    #[test]
    fn failed_empty_or_malformed_responses_never_run_tools_or_save_answers() {
        for reply in [
            json!({"status":"failed","error":{"message":"private"}}),
            json!({"status":"incomplete","output":[{"type":"message"}]}),
            response(json!([])),
            response(
                json!([{"type":"function_call","arguments":"[]","call_id":"1","name":"library_search"}]),
            ),
        ] {
            let result = converse(
                &model(),
                json!({}),
                thread_options(false),
                &CancellationToken::new(),
                |_| Ok(reply.clone()),
                |_| panic!(),
            );
            assert!(!result.unwrap_err().contains("private"));
        }
    }
}
