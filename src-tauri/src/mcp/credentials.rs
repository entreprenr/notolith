use keyring::Entry;
use rmcp::transport::auth::{AuthError, CredentialStore, StoredCredentials};
use std::sync::Mutex;
use tokio_util::sync::CancellationToken;

pub const STORE_ERROR: &str = "Could not access the system credential store";

pub struct Credentials {
    account: String,
    cancellation: CancellationToken,
}

impl Credentials {
    pub fn new(root: &str, url: &str, cancellation: CancellationToken) -> Self {
        let account = blake3::hash(format!("{root}\0{url}").as_bytes())
            .to_hex()
            .to_string();
        Self {
            account,
            cancellation,
        }
    }

    async fn access<T: Send + 'static>(
        &self,
        operation: impl FnOnce(Entry) -> Option<T> + Send + 'static,
    ) -> Result<T, AuthError> {
        // A late token refresh must never put credentials back after Disconnect.
        static LOCK: Mutex<()> = Mutex::new(());
        let account = self.account.clone();
        let cancellation = self.cancellation.clone();
        tokio::task::spawn_blocking(move || {
            let _guard = LOCK.lock().ok()?;
            if cancellation.is_cancelled() {
                return None;
            }
            operation(Entry::new("com.entreprenr.notolith.mcp", &account).ok()?)
        })
        .await
        .ok()
        .flatten()
        .ok_or_else(|| AuthError::CredentialStoreError(STORE_ERROR.into()))
    }
}

#[async_trait::async_trait]
impl CredentialStore for Credentials {
    async fn load(&self) -> Result<Option<StoredCredentials>, AuthError> {
        self.access(|entry| match entry.get_secret() {
            Ok(data) => serde_json::from_slice(&data).ok().map(Some),
            Err(keyring::Error::NoEntry) => Some(None),
            Err(_) => None,
        })
        .await
    }

    async fn save(&self, credentials: StoredCredentials) -> Result<(), AuthError> {
        self.access(move |entry| {
            entry
                .set_secret(&serde_json::to_vec(&credentials).ok()?)
                .ok()
        })
        .await
    }

    async fn clear(&self) -> Result<(), AuthError> {
        self.access(|entry| match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Some(()),
            Err(_) => None,
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accounts_are_scoped_to_library_and_endpoint() {
        let account = |root, url| Credentials::new(root, url, CancellationToken::new()).account;
        assert_ne!(account("one", "https://a"), account("two", "https://a"));
        assert_ne!(account("one", "https://a"), account("one", "https://b"));
        assert_eq!(account("one", "https://a"), account("one", "https://a"));
    }
}
