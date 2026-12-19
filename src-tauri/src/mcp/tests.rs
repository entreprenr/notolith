use super::*;
use serde_json::json;

#[test]
fn discovery_rejects_writes_missing_or_conflicting_hints_and_ambiguous_names() {
    let tool = |name: &str, annotations| -> Tool {
        serde_json::from_value(
            json!({"name":name,"inputSchema":{"type":"object"},"annotations":annotations}),
        )
        .unwrap()
    };
    let read = tool("read", json!({"readOnlyHint":true}));
    let others = vec![
        tool("write", json!({"readOnlyHint":false})),
        tool("unknown", Value::Null),
        tool(
            "conflict",
            json!({"readOnlyHint":true,"destructiveHint":true}),
        ),
    ];
    assert!(read_only(others.clone()).is_err());
    let mut tools = others;
    tools.push(read.clone());
    assert_eq!(read_only(tools).unwrap(), std::slice::from_ref(&read));
    assert!(read_only(vec![read, tool("read", Value::Null)]).is_err());
}

#[test]
fn only_https_localhost_or_trusted_executables_are_permitted() {
    let profile = tempfile::tempdir().unwrap();
    for url in [
        "http://example.org",
        "https://a:b@example.org",
        "https://host/#fragment",
        "file:///a",
    ] {
        assert!(endpoint(url).is_err());
    }
    for name in ["", "../bin", "not-installed"] {
        assert!(executable(profile.path(), name).is_err());
    }
    assert!(endpoint("https://example.org").is_ok());
    assert!(endpoint("http://localhost:3000/mcp").is_ok());
}

#[cfg(unix)]
async fn oauth_fixture(mode: &str) -> (tokio::process::Child, String) {
    use tokio::io::{AsyncBufReadExt, BufReader};
    let mut fixture = Command::new("python3")
        .arg("../tests/mcp-oauth.py")
        .arg(mode)
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .unwrap();
    let mut lines = BufReader::new(fixture.stdout.take().unwrap()).lines();
    let url = lines.next_line().await.unwrap().unwrap();
    (fixture, url)
}

#[cfg(unix)]
fn redirect_uri(authorization: &Url) -> String {
    authorization
        .query_pairs()
        .find(|(key, _)| key == "redirect_uri")
        .unwrap()
        .1
        .into_owned()
}

#[cfg(unix)]
#[tokio::test]
async fn cancelling_login_closes_the_loopback_listener() {
    let (_fixture, url) = oauth_fixture("supported").await;
    let profile = tempfile::tempdir().unwrap();
    let cancellation = CancellationToken::new();
    let mut redirect = None;
    let login = sign_in(
        profile.path(),
        "library",
        &url,
        &cancellation,
        |authorization| {
            redirect = Some(redirect_uri(&Url::parse(authorization).unwrap()));
            cancellation.cancel();
            Ok(())
        },
    );
    let result = timeout(Duration::from_secs(10), login).await.unwrap();
    assert_eq!(result.unwrap_err(), "Cancelled");
    assert!(reqwest::get(redirect.unwrap()).await.is_err());
}

#[cfg(unix)]
#[tokio::test]
async fn oauth_registers_notolith_rejects_wrong_state_restores_and_refreshes() {
    let (_fixture, url) = oauth_fixture("supported").await;
    let profile = tempfile::tempdir().unwrap();
    let saved = InMemoryCredentialStore::new();
    let mut browser = None;
    let login = connect(profile.path(), &url, saved.clone(), |authorization| {
        let url = Url::parse(authorization).unwrap();
        let redirect = redirect_uri(&url);
        browser = Some(tokio::spawn(async move {
            let wrong = reqwest::get(format!("{redirect}?state=wrong&code=bad"))
                .await
                .unwrap();
            assert_eq!(wrong.status(), 400);
            let correct = reqwest::get(url).await.unwrap();
            assert_eq!(correct.status(), 200);
        }));
        Ok(())
    });
    assert!(timeout(Duration::from_secs(10), login)
        .await
        .unwrap()
        .unwrap());
    browser.unwrap().await.unwrap();
    let mut credentials = saved.load().await.unwrap().unwrap();
    assert_eq!(credentials.client_id, "test-client");
    credentials.token_received_at = Some(1);
    saved.save(credentials).await.unwrap();
    let connection = Connection::open(profile.path(), &url, Some(saved.clone()))
        .await
        .unwrap();
    let result = connection.call("read", &json!({}), || true).await.unwrap();
    assert_eq!(
        result.content[0].as_text().unwrap().text,
        "Private result 2"
    );
    assert!(connection.call("read", &json!({}), || true).await.is_err());
    let refreshed = saved.load().await.unwrap().unwrap();
    assert!(refreshed.token_received_at.unwrap() > 1);
    assert_eq!(oauth::disconnect(&url, saved.clone()).await.unwrap(), None);
    assert!(saved.load().await.unwrap().is_none());
    assert_eq!(
        revocations(&url).await,
        json!(["refresh_token", "access_token"])
    );
    saved.save(refreshed).await.unwrap();
    assert!(matches!(
        Connection::open(profile.path(), &url, Some(saved.clone())).await,
        Err(Failure::Authorization(_))
    ));
    saved.clear().await.unwrap();
    assert!(matches!(
        Connection::open(profile.path(), &url, Some(saved)).await,
        Err(Failure::Authorization(_))
    ));
}

#[cfg(unix)]
async fn revocations(url: &str) -> Value {
    let status = Url::parse(url).unwrap().join("/revocations").unwrap();
    let data = reqwest::get(status).await.unwrap().bytes().await.unwrap();
    serde_json::from_slice(&data).unwrap()
}

#[cfg(unix)]
#[tokio::test]
async fn disconnect_clears_local_tokens_even_when_revocation_is_unavailable() {
    for mode in ["unsupported", "failure", "wrong-issuer", "offline"] {
        let (mut fixture, url) = oauth_fixture(mode).await;
        if mode == "offline" {
            fixture.kill().await.unwrap();
        }
        let issuer = if mode == "wrong-issuer" {
            "https://other.example"
        } else {
            url.strip_suffix("/mcp").unwrap()
        };
        let store = InMemoryCredentialStore::new();
        let credentials = serde_json::from_value(json!({
            "client_id":"test-client", "issuer":issuer,
            "token_response":{"access_token":"token-0","token_type":"Bearer"}
        }))
        .unwrap();
        store.save(credentials).await.unwrap();
        assert!(oauth::disconnect(&url, store.clone())
            .await
            .unwrap()
            .is_some());
        assert!(store.load().await.unwrap().is_none());
        if mode == "offline" {
            continue;
        }
        let expected = if mode == "failure" {
            json!(["access_token"])
        } else {
            json!([])
        };
        assert_eq!(revocations(&url).await, expected);
    }
}

#[tokio::test]
#[ignore = "uses the public Notion and Frankfurter endpoints without accounts"]
async fn public_servers() {
    let profile = tempfile::tempdir().unwrap();
    let connection = Connection::open(
        profile.path(),
        "https://mcp.frankfurter.dev/",
        None::<InMemoryCredentialStore>,
    )
    .await
    .unwrap();
    let result = connection
        .call(
            "convert",
            &json!({"amount":100,"from":"EUR","to":"CHF","date":"2025-02-04"}),
            || true,
        )
        .await
        .unwrap();
    assert_ne!(result.is_error, Some(true));
    assert!(json!(result).to_string().contains("CHF"));
    let endpoint = endpoint("https://mcp.notion.com/mcp").unwrap();
    let Err(Failure::Authorization(challenge)) = http(&endpoint, None).await else {
        panic!("Expected a Notion OAuth challenge")
    };
    let manager = AuthorizationManager::new(endpoint).await.unwrap();
    let metadata = manager
        .resolve_metadata_from_challenge(Some(&challenge))
        .await
        .unwrap();
    assert_eq!(
        metadata.metadata.registration_endpoint.as_deref(),
        Some("https://mcp.notion.com/register")
    );
}
