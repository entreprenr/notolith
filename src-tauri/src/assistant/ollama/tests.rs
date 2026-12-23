use super::*;
use crate::assistant::{tests::note_tools, thread_options, Assistant, NoteAction, Provider};
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    thread,
};

fn server() -> (Client, TcpListener) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let client = Client::new(&listener.local_addr().unwrap().to_string()).unwrap();
    (client, listener)
}

fn receive(listener: &TcpListener, expected: &str) -> (TcpStream, Value) {
    let (mut stream, _) = listener.accept().unwrap();
    let mut reader = BufReader::new(&mut stream);
    let mut lines = reader.by_ref().lines().map(|line| line.unwrap());
    assert_eq!(lines.next().unwrap(), format!("{expected} HTTP/1.1"));
    let mut length = 0;
    for header in lines.take_while(|line| !line.is_empty()) {
        let header = header.to_lowercase();
        assert!(!header.starts_with("authorization:"));
        if let Some(size) = header.strip_prefix("content-length: ") {
            length = size.parse().unwrap();
        }
    }
    let mut bytes = vec![0; length];
    reader.read_exact(&mut bytes).unwrap();
    let body = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap()
    };
    (stream, body)
}

fn exchange(listener: &TcpListener, path: &str, response: Value) -> Value {
    let (mut stream, body) = receive(listener, path);
    let data = response.to_string();
    write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{data}", data.len()).unwrap();
    body
}

#[test]
fn accepts_only_local_http_servers_without_credentials_paths_or_redirects() {
    for address in [
        "localhost:11434",
        "http://127.0.0.1:11434/",
        "127.0.0.1:11434",
    ] {
        assert_eq!(local_address(address).unwrap(), "http://127.0.0.1:11434");
    }
    assert_eq!(
        local_address("http://[::1]:4567").unwrap(),
        "http://[::1]:4567"
    );
    for address in [
        "",
        "http://localhost:0",
        "0.0.0.0:11434",
        "192.168.1.1:11434",
        "localhost.example.org:11434",
        "https://ollama.com:443",
        "file:///tmp",
        "http://user@localhost:11434",
        "http://localhost:11434/api",
        "http://localhost:11434?token=x",
    ] {
        assert_eq!(local_address(address).unwrap_err(), INVALID_ADDRESS);
    }
    let (client, listener) = server();
    let redirect = thread::spawn(move || {
        let (mut stream, _) = receive(&listener, "GET /api/version");
        write!(stream, "HTTP/1.1 307 Temporary Redirect\r\nLocation: http://{}/other\r\nContent-Length: 0\r\nConnection: close\r\n\r\n", listener.local_addr().unwrap()).unwrap();
    });
    assert_eq!(
        client
            .account("login", &CancellationToken::new())
            .unwrap_err(),
        "Ollama request failed. Check the model and the local server."
    );
    redirect.join().unwrap();
}

#[test]
fn detects_local_models_and_capabilities_and_rechecks_the_chosen_tag() {
    let (client, listener) = server();
    let requests = thread::spawn(move || {
        exchange(&listener, "GET /api/version", json!({"version":"0.40.25"}));
        exchange(&listener, "GET /api/tags", json!({"models":[]}));
        exchange(
            &listener,
            "GET /api/tags",
            json!({"models":[
                {"model":"local:8b","capabilities":["completion","vision","tools"]},
                {"model":"local:8b","capabilities":["completion","vision","tools"]},
                {"name":"embed","capabilities":["embedding"]},
                {"name":"big:cloud"},{"model":"big:120b-cloud"},
                {"model":"remote","remote_host":"https://ollama.com"},
                {"name":"alias","remote_model":"other"},
                {"name":"legacy-alias"},{"name":"draft:3b"}
            ]}),
        );
        let alias = exchange(
            &listener,
            "POST /api/show",
            json!({"remote_host":"https://ollama.com","capabilities":["completion"]}),
        );
        assert_eq!(alias["model"], "legacy-alias");
        let model = exchange(
            &listener,
            "POST /api/show",
            json!({"capabilities":["completion"]}),
        );
        assert_eq!(model["model"], "draft:3b");
        exchange(
            &listener,
            "GET /api/tags",
            json!({"models":[{"model":"local:8b","remote_model":"other"}]}),
        );
        exchange(&listener, "GET /api/tags", json!({"models":[]}));
    });
    let cancel = CancellationToken::new();
    assert_eq!(client.account("login", &cancel).unwrap(), client.address);
    assert_eq!(client.account("models", &cancel).unwrap(), json!([]));
    assert_eq!(
        client.account("models", &cancel).unwrap(),
        json!([
            {"id":"draft:3b","vision":false,"tools":false},
            {"id":"local:8b","vision":true,"tools":true}
        ])
    );
    assert!(client.selected("", &cancel).is_err());
    for tag in ["local:8b", "removed"] {
        assert_eq!(client.selected(tag, &cancel).err().unwrap(), MISSING);
    }
    requests.join().unwrap();
}

#[test]
fn chat_uses_the_local_tag_and_returns_text_images_and_multiple_tool_results() {
    let (client, listener) = server();
    let requests = thread::spawn(move || {
        exchange(
            &listener,
            "GET /api/tags",
            json!({"models":[
                {"model":"local:8b","capabilities":["completion","tools","vision"]}
            ]}),
        );
        let request = exchange(
            &listener,
            "POST /api/chat",
            json!({
                "done":true,"message":{"role":"assistant","content":"","thinking":"private reasoning","tool_calls":[
                    {"function":{"name":"library_search","arguments":{"query":"Cedar"}}},
                    {"id":"read","function":{"name":"library_read","arguments":{"path":"Cedar.png"}}}
                ]}
            }),
        );
        assert_eq!(request["model"], "local:8b:local");
        assert_eq!(request["stream"], false);
        assert_eq!(request["messages"][0]["role"], "system");
        assert!(request["messages"][1]["content"]
            .as_str()
            .unwrap()
            .contains("Where is Cedar?"));
        assert_eq!(
            request["tools"][1]["function"]["parameters"]["required"],
            json!(["path"])
        );
        let followup = exchange(
            &listener,
            "POST /api/chat",
            json!({
                "done":true,"message":{"role":"assistant","thinking":"private reasoning","content":"Found Cedar.png"}
            }),
        );
        assert_eq!(followup["model"], request["model"]);
        let history = &followup["messages"];
        assert_eq!(history[2]["tool_calls"].as_array().unwrap().len(), 2);
        assert_eq!(
            history[3],
            json!({"role":"tool","tool_name":"library_search","content":"Cedar.png"})
        );
        assert_eq!(history[4]["images"], json!(["AA=="]));
        assert_eq!(history[4]["tool_call_id"], "read");
    });
    let cancellation = CancellationToken::new();
    let model = client.selected("local:8b", &cancellation).unwrap();
    let request = messages::with_tools(
        &model,
        json!({"question":"Where is Cedar?"}),
        thread_options(false),
    );
    let mut ids = Vec::new();
    let answer = client
        .converse(&model, request, &cancellation, |call| {
            ids.push(call["callId"].clone());
            let content = match call["tool"].as_str().unwrap() {
                "library_search" => json!({"type":"inputText","text":"Cedar.png"}),
                "library_read" => {
                    assert_eq!(call["arguments"]["path"], "Cedar.png");
                    json!({"type":"inputImage","imageUrl":"data:image/png;base64,AA=="})
                }
                _ => panic!("unexpected tool"),
            };
            Ok(json!({"success":true,"contentItems":[content]}))
        })
        .unwrap();
    assert_eq!(answer, "Found Cedar.png");
    assert_ne!(ids[0], ids[1]);
    requests.join().unwrap();
}

#[test]
fn models_without_tools_receive_excerpts_and_cannot_request_tools() {
    let (client, listener) = server();
    let requests = thread::spawn(move || {
        exchange(
            &listener,
            "GET /api/tags",
            json!({"models":[{"name":"draft:3b"}]}),
        );
        exchange(
            &listener,
            "POST /api/show",
            json!({"capabilities":["completion"]}),
        );
        let request = exchange(
            &listener,
            "POST /api/chat",
            json!({
                "done":true,"message":{"role":"assistant","content":"Cedar"}
            }),
        );
        assert_eq!(request["model"], "draft:3b");
        assert!(request.get("tools").is_none());
        assert!(request["messages"][1]["content"]
            .as_str()
            .unwrap()
            .contains("Cedar"));
        exchange(
            &listener,
            "POST /api/chat",
            json!({
                "done":true,"message":{"role":"assistant","tool_calls":[{"function":{"name":"library_read","arguments":{}}}]}
            }),
        );
    });
    let cancellation = CancellationToken::new();
    let model = client.selected("draft:3b", &cancellation).unwrap();
    let context = json!([{"path":"Test.md","excerpt":"Cedar"}]);
    let request = messages::with_excerpts(
        &model,
        json!({"question":"What tree?"}),
        json!({"success":true,"contentItems":[{"text":context.to_string()}]}),
    )
    .unwrap();
    let chat = || {
        client.converse(&model, request.clone(), &cancellation, |_| {
            panic!("unexpected tool")
        })
    };
    assert_eq!(chat().unwrap(), "Cedar");
    assert_eq!(chat().unwrap_err(), INVALID);
    requests.join().unwrap();
}

#[test]
fn translation_skips_tools_and_note_excerpts_for_every_local_model() {
    let (client, listener) = server();
    let requests = thread::spawn(move || {
        for _ in 0..2 {
            let request = exchange(
                &listener,
                "POST /api/chat",
                json!({
                    "done":true,
                    "message":{"role":"assistant","content":r#"{"translation":"Bonjour"}"#}
                }),
            );
            assert!(request.get("tools").is_none());
            assert_eq!(
                request["messages"],
                json!([
                    {"role":"system","content":crate::assistant::TRANSLATION},
                    {"role":"user","content":json!({"body":"Hello","language":"French"}).to_string()}
                ])
            );
        }
    });
    let assistant = Assistant::default();
    let desk = crate::Desk::default();
    for supports_tools in [true, false] {
        let model = Model {
            id: "local".into(),
            reference: "local".into(),
            tools: supports_tools,
            vision: false,
        };
        let tools = note_tools(&assistant, &desk, Provider::Ollama, NoteAction::Translate);
        let answer = client
            .ask(json!({"body":"Hello","language":"French"}), tools, &model)
            .unwrap();
        assert_eq!(answer["answer"], r#"{"translation":"Bonjour"}"#);
        assert_eq!(answer["calls"], json!([]));
    }
    requests.join().unwrap();
}

#[test]
fn cancellation_stops_waiting_for_inference_and_errors_do_not_leak_data() {
    let (client, listener) = server();
    let cancellation = CancellationToken::new();
    let cancel = cancellation.clone();
    let request = thread::spawn(move || {
        let (mut stream, _) = receive(&listener, "POST /api/chat");
        cancel.cancel();
        stream
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        assert_eq!(stream.read(&mut [0; 1]).unwrap(), 0);
    });
    assert_eq!(
        client
            .send(
                client.http.post(format!("{}/api/chat", client.address)),
                &cancellation
            )
            .unwrap_err(),
        "Cancelled"
    );
    request.join().unwrap();
    assert_eq!(api_error(StatusCode::NOT_FOUND, &Value::Null), MISSING);
    assert_eq!(
        api_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            &json!({"error":"private path: out of memory"})
        ),
        "Ollama needs more memory. Try a smaller model."
    );
}
