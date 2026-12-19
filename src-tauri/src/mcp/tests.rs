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
async fn oauth_fixture() -> (tokio::process::Child, String) {
    use tokio::io::{AsyncBufReadExt, BufReader};
    let mut fixture = Command::new("python3")
        .arg("../tests/mcp-oauth.py")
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
    let (_fixture, url) = oauth_fixture().await;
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
    let (_fixture, url) = oauth_fixture().await;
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
    let revoke = Url::parse(&url).unwrap().join("/revoke").unwrap();
    reqwest::Client::new()
        .post(revoke)
        .body("")
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap();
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
