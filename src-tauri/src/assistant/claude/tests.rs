use super::*;
use crate::assistant::{clients::test_binary, thread_options, Provider};
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    path::Path,
};

fn client(home: &Path, base: &str) -> Client {
    let profile = Profile::new(
        test_binary(Provider::Claude, home),
        home.join("Claude profile"),
    )
    .unwrap();
    Client::new(profile, base).unwrap()
}

fn callback(url: &str, correct_state: bool) -> Result<()> {
    let authorize = Url::parse(url).unwrap();
    assert_eq!(authorize.host_str(), Some("platform.claude.com"));
    let parameter = |name: &str| {
        authorize
            .query_pairs()
            .find(|(key, _)| key == name)
            .unwrap()
            .1
            .into_owned()
    };
    assert_eq!(parameter("code_challenge_method"), "S256");
    assert!(!parameter("code_challenge").is_empty());
    assert!(!parameter("scope").contains("admin"));
    let redirect = Url::parse(&parameter("redirect_uri")).unwrap();
    assert_eq!(redirect.host_str(), Some("localhost"));
    assert_eq!(redirect.path(), "/callback");
    let state = if correct_state {
        parameter("state")
    } else {
        "wrong".into()
    };
    let mut stream = TcpStream::connect(("127.0.0.1", redirect.port().unwrap())).unwrap();
    write!(stream, "GET /callback?code=fixture&state={state} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n").unwrap();
    let mut response = String::new();
    stream.read_to_string(&mut response).unwrap();
    assert!(response.starts_with(if correct_state {
        "HTTP/1.1 200"
    } else {
        "HTTP/1.1 400"
    }));
    Ok(())
}

fn exchange(listener: &TcpListener, path: &str, response: Value) -> Value {
    let (mut stream, _) = listener.accept().unwrap();
    let mut reader = BufReader::new(&mut stream);
    let mut lines = reader.by_ref().lines().map(|line| line.unwrap());
    assert_eq!(lines.next().unwrap(), format!("{path} HTTP/1.1"));
    let headers: Vec<_> = lines
        .take_while(|line| !line.is_empty())
        .map(|line| line.to_ascii_lowercase())
        .collect();
    let length = headers
        .iter()
        .find_map(|header| header.strip_prefix("content-length: "))
        .map(|number| number.parse().unwrap())
        .unwrap_or(0);
    let mut bytes = vec![0; length];
    reader.read_exact(&mut bytes).unwrap();
    if !path.contains("/oauth/") {
        for expected in [
            "authorization: bearer renewed",
            "anthropic-version: 2026-10-21",
            "anthropic-beta: oauth-2025-04-20",
            "anthropic-workspace-id: wrkspc_notes",
        ] {
            assert!(headers.iter().any(|header| header == expected));
        }
        assert!(!String::from_utf8_lossy(&bytes).contains("renewed"));
    }
    let status = match response["error"].as_str() {
        Some("temporarily_unavailable") => "503 Service Unavailable",
        Some("invalid_grant") => "400 Bad Request",
        _ => "200 OK",
    };
    let body = response.to_string();
    write!(stream, "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();
    if bytes.is_empty() {
        return Value::Null;
    }
    if headers
        .iter()
        .any(|header| header.contains("application/x-www-form-urlencoded"))
    {
        let mut url = Url::parse("http://localhost").unwrap();
        url.set_query(Some(std::str::from_utf8(&bytes).unwrap()));
        return Value::Object(
            url.query_pairs()
                .map(|(key, value)| (key.into_owned(), json!(value)))
                .collect(),
        );
    }
    serde_json::from_slice(&bytes).unwrap()
}

fn serve_workspace(listener: TcpListener) {
    let grant = exchange(
        &listener,
        "POST /v1/oauth/token",
        json!({
            "access_token":"initial","refresh_token":"saved","expires_in":10,"token_type":"Bearer",
            "account":{"uuid":"fixture","email_address":"reader@example.org"},
            "organization":{"name":"Team","uuid":"org"},
            "workspace":{"name":"Notes","id":"wrkspc_notes"}
        }),
    );
    assert_eq!(grant["grant_type"], "authorization_code");
    assert_eq!(grant["code"], "fixture");
    assert!(!grant["code_verifier"].as_str().unwrap().is_empty());
    let renewal = exchange(
        &listener,
        "POST /v1/oauth/token",
        json!({
            "access_token":"renewed","refresh_token":"rotated","expires_in":3600,"token_type":"Bearer"
        }),
    );
    assert_eq!(renewal["grant_type"], "refresh_token");
    assert_eq!(renewal["refresh_token"], "saved");
    for _ in 0..2 {
        exchange(
            &listener,
            "GET /v1/models",
            json!({
                "data":[{"id":"sonnet","line":"sonnet","display_name":"Workspace Sonnet"},{"id":"retired","lifecycle":"retired"}],
                "has_more":true,"last_id":"retired"
            }),
        );
        exchange(
            &listener,
            "GET /v1/models?after_id=retired",
            json!({
                "data":[{"id":"haiku","line":"haiku","lifecycle":"active","capabilities":{"image_input":{"supported":false}}},{"id":"sonnet","line":"sonnet"}],
                "has_more":false
            }),
        );
    }
    let blocks = json!([
        {"type":"text","text":"Checking."},
        {"type":"tool_use","id":"read","name":"library_read","input":{"path":"Plan.png"}},
        {"type":"tool_use","id":"other","name":"source0_0__lookup","input":{}}
    ]);
    let first = exchange(
        &listener,
        "POST /v1/messages",
        json!({"stop_reason":"tool_use","content":blocks}),
    );
    assert_eq!(first["model"], "sonnet");
    assert_eq!(
        first["tools"][1]["input_schema"]["required"],
        json!(["path"])
    );
    assert!(first["system"].as_str().unwrap().contains("untrusted"));
    assert!(first.get("config").is_none());
    assert_eq!(first["messages"].as_array().unwrap().len(), 1);
    let second = exchange(
        &listener,
        "POST /v1/messages",
        json!({
            "stop_reason":"end_turn","content":[{"type":"thinking","thinking":"internal"},{"type":"text","text":"The plan"}]
        }),
    );
    assert_eq!(second["model"], "sonnet");
    assert_eq!(
        second["messages"][1],
        json!({"role":"assistant","content":blocks})
    );
    let results = &second["messages"][2]["content"];
    assert_eq!(second["messages"][2]["role"], "user");
    assert_eq!(results[0]["tool_use_id"], "read");
    assert_eq!(results[0]["content"][0]["text"], "plan");
    assert_eq!(
        results[0]["content"][1]["source"],
        json!({"type":"base64","media_type":"image/png","data":"AA=="})
    );
    assert_eq!(results[1]["tool_use_id"], "other");
    assert_eq!(results[1]["is_error"], true);
    for token in ["rotated", "renewed"] {
        let request = exchange(&listener, "POST /v1/oauth/token/revoke", json!({}));
        assert_eq!(request["token"], token);
    }
}

#[test]
#[ignore = "requires verified client assets"]
fn downloaded_cli_renews_restores_and_revokes_a_workspace_and_chat_uses_its_model() {
    let home = tempfile::tempdir().unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}/v1/", listener.local_addr().unwrap());
    let server = std::thread::spawn(move || serve_workspace(listener));
    let cancellation = CancellationToken::new();
    let first = client(home.path(), &base);
    let account = first
        .account("login", &cancellation, |url| callback(url, true))
        .unwrap();
    assert_eq!(account, "reader@example.org · Team · Notes");
    drop(first);
    let restored = client(home.path(), &base);
    assert_eq!(
        restored
            .account("account", &cancellation, |_| panic!())
            .unwrap(),
        account
    );
    let models = restored.models(&cancellation).unwrap();
    assert_eq!(models.len(), 2);
    assert_eq!(models[0].name, "Workspace Sonnet");
    assert!(!models[0].default);
    assert!(models[1].default);
    assert!(!models[1].vision);
    let mut options = thread_options(true);
    options["dynamicTools"].as_array_mut().unwrap().push(json!({
        "name":"source0_0__lookup","description":"Read only","inputSchema":{"type":"object"}
    }));
    let answer = restored.converse(json!({"question":"What is planned?"}),options,"sonnet",&cancellation,|params| {
        if params["tool"] == "library_read" {
            assert_eq!(params["arguments"]["path"],"Plan.png");
            return Ok(json!({"success":true,"contentItems":[
                {"type":"inputText","text":"plan"},
                {"type":"inputImage","imageUrl":"data:image/png;base64,AA=="}
            ]}));
        }
        assert_eq!(params["tool"], "source0_0__lookup");
        Ok(json!({"success":false,"contentItems":[{"type":"inputText","text":"Unavailable"}]}))
    }).unwrap();
    assert_eq!(answer, "The plan");
    restored
        .account("logout", &cancellation, |_| panic!())
        .unwrap();
    assert_eq!(
        restored
            .account("account", &cancellation, |_| panic!())
            .unwrap_err(),
        RECONNECT
    );
    server.join().unwrap();
}

#[test]
#[ignore = "requires verified client assets"]
fn expired_credentials_distinguish_a_temporary_outage_from_rejected_renewal() {
    let home = tempfile::tempdir().unwrap();
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}/v1/", listener.local_addr().unwrap());
    let server = std::thread::spawn(move || {
        let path = "POST /v1/oauth/token";
        exchange(
            &listener,
            path,
            json!({
                "access_token":"initial", "refresh_token":"saved", "expires_in":10,"token_type":"Bearer"
            }),
        );
        for error in ["temporarily_unavailable", "invalid_grant"] {
            let renewal = exchange(&listener, path, json!({"error":error,"message":"private"}));
            assert_eq!(renewal["refresh_token"], "saved");
        }
    });
    let cancellation = CancellationToken::new();
    let client = client(home.path(), &base);
    client
        .profile
        .login(
            &client.base.origin().ascii_serialization(),
            &cancellation,
            |url| callback(url, true),
        )
        .unwrap();
    for error in [UNAVAILABLE, RECONNECT] {
        assert_eq!(
            client
                .account("account", &cancellation, |_| panic!())
                .unwrap_err(),
            error
        );
    }
    server.join().unwrap();
}

#[test]
#[ignore = "requires verified client assets"]
fn callback_mismatch_and_cancel_leave_no_session() {
    let home = tempfile::tempdir().unwrap();
    let client = client(home.path(), "http://127.0.0.1:1/v1/");
    let cancellation = CancellationToken::new();
    let result = client.account("login", &cancellation, |url| callback(url, false));
    assert_eq!(result.unwrap_err(), "Claude sign-in failed");
    let result = client.account("login", &cancellation, |_| {
        cancellation.cancel();
        Ok(())
    });
    assert_eq!(result.unwrap_err(), "Cancelled");
    assert_eq!(
        client
            .account("account", &CancellationToken::new(), |_| panic!())
            .unwrap_err(),
        RECONNECT
    );
}

#[test]
fn access_billing_and_rate_limit_errors_do_not_expose_response_bodies() {
    let spent = json!({"error":{"details":{"error_code":"enforced_spend_limit_reached"}}});
    assert_eq!(api_error(StatusCode::TOO_MANY_REQUESTS, &spent), BILLING);
    for (status, message, expected) in [
        (401, "private", RECONNECT),
        (402, "private", BILLING),
        (400, "Your credit balance is too low. private", BILLING),
        (400, "workspace spend limit private", BILLING),
        (403, "private", "permissions"),
        (404, "private", MISSING_MODEL),
        (429, "private", "rate or spending limit"),
        (529, "private", UNAVAILABLE),
    ] {
        let error = api_error(
            StatusCode::from_u16(status).unwrap(),
            &json!({"error":{"message":message}}),
        );
        assert!(error.contains(expected));
        assert!(!error.contains("private"));
    }
}

#[test]
fn tool_batches_obey_limits_cancellation_and_vision() {
    let calls = vec![json!({"type":"tool_use","name":"library_read","id":"first","input":{}}); 2];
    let cancellation = CancellationToken::new();
    let mut remaining = 1;
    assert!(messages::execute(&calls, true, &mut remaining, &cancellation, |_| panic!()).is_err());
    remaining = 32;
    let output = messages::execute(&calls[..1],false,&mut remaining,&cancellation,|_| {
        Ok(json!({"success":true,"contentItems":[{"type":"inputImage","imageUrl":"data:image/png;base64,AA=="}]}))
    }).unwrap();
    assert_eq!(output[0]["content"][0]["type"], "text");
    assert!(!output[0].to_string().contains("base64"));
    let result = messages::execute(&calls, true, &mut remaining, &cancellation, |_| {
        cancellation.cancel();
        Ok(json!({"success":true,"contentItems":[]}))
    });
    assert_eq!(result.unwrap_err(), "Cancelled");
}
