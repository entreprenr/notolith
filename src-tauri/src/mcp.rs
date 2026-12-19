mod credentials;
mod oauth;

use credentials::{Credentials, STORE_ERROR};
use futures_util::{stream, StreamExt};
use rmcp::{
    model::{
        CallToolRequestParams, CallToolResult, ClientConfig, Implementation, ProtocolVersion, Tool,
    },
    service::{ClientInitializeError, RunningService},
    transport::{
        auth::{AuthClient, AuthorizationManager, CredentialStore, InMemoryCredentialStore},
        streamable_http_client::StreamableHttpClientTransportConfig,
        StreamableHttpClientTransport, TokioChildProcess,
    },
    ClientCacheConfig, RoleClient, ServiceError, ServiceExt,
};
use serde_json::Value;
use std::{collections::HashSet, path::Path, process::Stdio, time::Duration};
use tauri::Url;
use tokio::{process::Command, time::timeout};
use tokio_util::sync::CancellationToken;

#[derive(serde::Deserialize)]
pub struct Server {
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub oauth: bool,
}

#[derive(Debug)]
pub enum Failure {
    Authorization(String),
    Message(&'static str),
}

const UNAVAILABLE: Failure = Failure::Message("MCP server unavailable");
const DENIED: Failure = Failure::Message("MCP tool permissions changed");
const INVALID: Failure = Failure::Message("Invalid URL");

impl Failure {
    fn reconnect() -> Self {
        Self::Authorization(String::new())
    }

    pub fn message(&self) -> &'static str {
        match self {
            Self::Authorization(_) => "Reconnect this server in MCP settings",
            Self::Message(message) => message,
        }
    }

    fn challenge(header: Option<&str>, required: bool) -> Self {
        match header {
            Some(header) => Self::Authorization(header.to_owned()),
            None if required => Self::reconnect(),
            None => UNAVAILABLE,
        }
    }
}

impl From<ClientInitializeError> for Failure {
    fn from(error: ClientInitializeError) -> Self {
        Self::challenge(error.auth_challenge(), error.is_authorization_required())
    }
}

impl From<ServiceError> for Failure {
    fn from(error: ServiceError) -> Self {
        Self::challenge(error.auth_challenge(), error.is_authorization_required())
    }
}

type Client = RunningService<RoleClient, ClientConfig>;

fn client() -> ClientConfig {
    ClientConfig::new(
        Default::default(),
        Implementation::new("Notolith", env!("CARGO_PKG_VERSION")),
    )
    .with_protocol_version(ProtocolVersion::LATEST_WITH_INITIALIZE)
}

fn endpoint(url: &str) -> Result<Url, Failure> {
    let endpoint = Url::parse(url).map_err(|_| INVALID)?;
    if !(endpoint.scheme() == "https"
        || (endpoint.scheme() == "http" && endpoint.host_str() == Some("localhost")))
        || !endpoint.username().is_empty()
        || endpoint.password().is_some()
        || endpoint.fragment().is_some()
    {
        return Err(INVALID);
    }
    Ok(endpoint)
}

fn executable(storage: &Path, id: &str) -> Result<Command, Failure> {
    if id.is_empty()
        || !id
            .chars()
            .all(|letter| letter.is_ascii_alphanumeric() || letter == '-')
    {
        return Err(INVALID);
    }
    let directory = storage.join("servers");
    let path = directory
        .join(id)
        .with_extension(std::env::consts::EXE_EXTENSION);
    if directory.is_symlink() || !path.is_file() || path.is_symlink() {
        return Err(Failure::Message("Trusted server missing"));
    }
    let mut command = Command::new(path);
    command
        .current_dir(directory)
        .env_remove("OPENAI_API_KEY")
        .env_remove("CODEX_API_KEY");
    #[cfg(target_os = "linux")]
    if std::env::var_os("APPIMAGE").is_some() {
        for variable in ["PYTHONHOME", "PYTHONPATH", "LD_LIBRARY_PATH"] {
            command.env_remove(variable);
        }
    }
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    Ok(command)
}

async fn http(
    endpoint: &Url,
    authorization: Option<AuthorizationManager>,
) -> Result<Client, Failure> {
    let http = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(10))
        .build()
        .map_err(|_| UNAVAILABLE)?;
    let config = StreamableHttpClientTransportConfig::with_uri(endpoint.as_str());
    if let Some(manager) = authorization {
        let transport =
            StreamableHttpClientTransport::with_client(AuthClient::new(http, manager), config);
        Ok(client().serve(transport).await?)
    } else {
        let transport = StreamableHttpClientTransport::with_client(http, config);
        Ok(client().serve(transport).await?)
    }
}

fn read_only(tools: Vec<Tool>) -> Result<Vec<Tool>, Failure> {
    let mut names = HashSet::new();
    if tools
        .iter()
        .any(|tool| tool.name.is_empty() || !names.insert(&tool.name))
    {
        return Err(DENIED);
    }
    let tools: Vec<_> = tools
        .into_iter()
        .filter(|tool| {
            tool.annotations.as_ref().is_some_and(|annotations| {
                annotations.read_only_hint == Some(true)
                    && annotations.destructive_hint != Some(true)
            })
        })
        .collect();
    if tools.is_empty() {
        return Err(Failure::Message("No tools marked read-only"));
    }
    Ok(tools)
}

pub struct Connection {
    client: Client,
    tools: Vec<Tool>,
}

impl Connection {
    async fn discover(client: Client) -> Result<Self, Failure> {
        client
            .set_response_cache_config(ClientCacheConfig::disabled())
            .await;
        let tools = read_only(client.list_all_tools().await?)?;
        Ok(Self { client, tools })
    }

    async fn open(
        storage: &Path,
        url: &str,
        store: Option<impl CredentialStore + 'static>,
    ) -> Result<Self, Failure> {
        let client = if let Some(id) = url.strip_prefix("stdio:") {
            let (transport, _) = TokioChildProcess::builder(executable(storage, id)?)
                .stderr(Stdio::null())
                .spawn()
                .map_err(|_| UNAVAILABLE)?;
            client().serve(transport).await?
        } else {
            let url = endpoint(url)?;
            let authorization = if let Some(store) = store {
                Some(oauth::restore(&url, store).await?)
            } else {
                None
            };
            http(&url, authorization).await?
        };
        Self::discover(client).await
    }

    pub async fn for_chat(
        storage: &Path,
        root: &str,
        servers: Vec<Server>,
        cancellation: &CancellationToken,
    ) -> Vec<(Server, Result<Self, Failure>)> {
        stream::iter(servers)
            .map(|server| async move {
                let store = server
                    .oauth
                    .then(|| Credentials::new(root, &server.url, cancellation.clone()));
                let discovery = Self::open(storage, &server.url, store);
                let result = timeout(Duration::from_secs(30), discovery)
                    .await
                    .unwrap_or(Err(UNAVAILABLE));
                (server, result)
            })
            .buffered(4)
            .collect()
            .await
    }

    pub fn tools(&self) -> &[Tool] {
        &self.tools
    }

    pub async fn call(
        &self,
        name: &str,
        arguments: &Value,
        check_access: impl FnOnce() -> bool,
    ) -> Result<CallToolResult, Failure> {
        let arguments = arguments.as_object().ok_or(DENIED)?.clone();
        let original = self
            .tools
            .iter()
            .find(|tool| tool.name == name)
            .ok_or(DENIED)?;
        let current = read_only(self.client.list_all_tools().await?)?;
        if !current
            .iter()
            .any(|tool| tool.name == name && tool.input_schema == original.input_schema)
            || !check_access()
        {
            return Err(DENIED);
        }
        let request = CallToolRequestParams::new(name.to_owned()).with_arguments(arguments);
        Ok(self.client.peer().call_tool(request).await?)
    }
}

async fn connect(
    storage: &Path,
    url: &str,
    store: impl CredentialStore,
    open: impl FnOnce(&str) -> crate::Result<()>,
) -> Result<bool, Failure> {
    let memory = InMemoryCredentialStore::new();
    let anonymous = timeout(
        Duration::from_secs(30),
        Connection::open(storage, url, None::<InMemoryCredentialStore>),
    )
    .await
    .map_err(|_| UNAVAILABLE)?;
    let challenge = match anonymous {
        Ok(_) => return Ok(false),
        Err(Failure::Authorization(challenge)) => challenge,
        Err(error) => return Err(error),
    };
    let endpoint = endpoint(url)?;
    let manager = oauth::sign_in(&endpoint, &challenge, memory.clone(), open).await?;
    let client = http(&endpoint, Some(manager)).await?;
    Connection::discover(client).await?;
    let credentials = memory
        .load()
        .await
        .ok()
        .flatten()
        .ok_or(Failure::Message(STORE_ERROR))?;
    store
        .save(credentials)
        .await
        .map_err(|_| Failure::Message(STORE_ERROR))?;
    Ok(true)
}

pub async fn sign_in(
    storage: &Path,
    root: &str,
    url: &str,
    cancellation: &CancellationToken,
    open: impl FnOnce(&str) -> crate::Result<()>,
) -> crate::Result<bool> {
    let store = Credentials::new(root, url, cancellation.clone());
    let work = timeout(Duration::from_secs(300), connect(storage, url, store, open));
    tokio::select! {
        biased;
        _ = cancellation.cancelled() => Err("Cancelled".into()),
        result = work => result.map_err(|_| "MCP sign-in timed out")?.map_err(|error| error.message().into()),
    }
}

#[tauri::command]
pub async fn forget_mcp(
    app: tauri::AppHandle,
    root: String,
    url: String,
) -> crate::Result<Option<&'static str>> {
    if !crate::libraries(app)?.contains(&root) {
        return Err("Unknown library".into());
    }
    let store = Credentials::new(&root, &url, CancellationToken::new());
    oauth::disconnect(&url, store).await
}

#[cfg(test)]
mod tests;
