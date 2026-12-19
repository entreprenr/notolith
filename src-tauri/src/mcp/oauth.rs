use super::{credentials::STORE_ERROR, Failure};
use rmcp::transport::auth::{
    AuthError, AuthorizationManager, AuthorizationRequest, AuthorizationSession, CredentialStore,
    InMemoryCredentialStore,
};
use tauri::Url;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::{TcpListener, TcpStream},
    time::{timeout, Duration},
};

const SIGN_IN: Failure = Failure::Message("MCP sign-in failed");
const DISCOVERY: Failure = Failure::Message("Could not discover MCP sign-in settings");
const REGISTER: Failure = Failure::Message("Could not register Notolith with this MCP server");

pub async fn restore(
    endpoint: &Url,
    store: impl CredentialStore + 'static,
) -> Result<AuthorizationManager, Failure> {
    let mut manager = AuthorizationManager::new(endpoint.clone())
        .await
        .map_err(|_| DISCOVERY)?;
    manager.set_credential_store(store);
    match manager.initialize_from_store().await {
        Ok(true) => Ok(manager),
        Ok(false) => Err(Failure::reconnect()),
        Err(AuthError::CredentialStoreError(_)) => Err(Failure::Message(STORE_ERROR)),
        Err(_) => Err(DISCOVERY),
    }
}

pub async fn sign_in(
    endpoint: &Url,
    challenge: &str,
    store: InMemoryCredentialStore,
    open: impl FnOnce(&str) -> crate::Result<()>,
) -> Result<AuthorizationManager, Failure> {
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|_| SIGN_IN)?;
    let address = listener.local_addr().map_err(|_| SIGN_IN)?;
    let redirect = format!("http://{address}/callback");
    let mut manager = AuthorizationManager::new(endpoint.clone())
        .await
        .map_err(|_| DISCOVERY)?;
    let metadata = manager
        .resolve_metadata_from_challenge(Some(challenge))
        .await
        .map_err(|_| DISCOVERY)?;
    manager.set_metadata(metadata.metadata);
    manager.set_credential_store(store);
    let request = AuthorizationRequest::new(&redirect)
        .with_client_name("Notolith")
        .with_application_type("native")
        .with_initial_scope_selection();
    let session = AuthorizationSession::new(manager, request)
        .await
        .map_err(|_| REGISTER)?;
    let url = Url::parse(session.get_authorization_url()).map_err(|_| SIGN_IN)?;
    let local = endpoint.host_str() == Some("localhost") && url.host_str() == Some("localhost");
    if !(url.scheme() == "https" || (local && url.scheme() == "http"))
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(SIGN_IN);
    }
    let state = parameter(&url, "state").ok_or(SIGN_IN)?;
    open(url.as_str()).map_err(|_| SIGN_IN)?;
    loop {
        let (mut stream, _) = listener.accept().await.map_err(|_| SIGN_IN)?;
        let callback = timeout(
            Duration::from_secs(3),
            read_callback(&mut stream, &address.to_string(), &state),
        )
        .await;
        let Ok(Some(callback)) = callback else {
            respond(&mut stream, "400 Bad Request", "Invalid sign-in request.").await;
            continue;
        };
        if parameter(&callback, "error").is_some()
            || session
                .handle_callback_url(callback.as_str())
                .await
                .is_err()
        {
            respond(
                &mut stream,
                "400 Bad Request",
                "Sign-in failed. Return to Notolith.",
            )
            .await;
            return Err(SIGN_IN);
        }
        respond(
            &mut stream,
            "200 OK",
            "Signed in. You can close this tab and return to Notolith.",
        )
        .await;
        return Ok(session.auth_manager);
    }
}

fn parameter(url: &Url, name: &str) -> Option<String> {
    let mut values = url.query_pairs().filter(|(key, _)| key == name);
    let (_, value) = values.next()?;
    values.next().is_none().then(|| value.into_owned())
}

async fn read_callback(stream: &mut TcpStream, address: &str, state: &str) -> Option<Url> {
    let mut lines = BufReader::new(stream.take(16384)).lines();
    let request = lines.next_line().await.ok()??;
    let (path, version) = request.strip_prefix("GET ")?.split_once(' ')?;
    if !matches!(version, "HTTP/1.1" | "HTTP/1.0") || !path.starts_with("/callback?") {
        return None;
    }
    let mut host = None;
    loop {
        let line = lines.next_line().await.ok()??;
        if line.is_empty() {
            break;
        }
        let (name, value) = line.split_once(':')?;
        if name.eq_ignore_ascii_case("host") && host.replace(value.trim().to_owned()).is_some() {
            return None;
        }
    }
    let url = Url::parse(&format!("http://{address}{path}")).ok()?;
    if host.as_deref() != Some(address) || parameter(&url, "state")? != state {
        return None;
    }
    Some(url)
}

async fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let response = format!("HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}", body.len());
    let _ = stream.write_all(response.as_bytes()).await;
}
