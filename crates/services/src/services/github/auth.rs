//! GitHub sign-in without any server in between.
//!
//! The app connects with a token the person already has: the one the GitHub
//! CLI (`gh`) stores after `gh auth login`, or a personal access token they
//! paste. The token is checked once against the GitHub API and then kept in
//! the local encrypted token store; nothing else sees it.

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use reqwest::StatusCode;
use secrecy::SecretString;
use serde::{Deserialize, Serialize};
use thiserror::Error;
use ts_rs::TS;

use super::token_store::{
    GitHubStoredAccount, GitHubStoredToken, GitHubTokenStoreError, LocalEncryptedGitHubTokenStore,
};

const GITHUB_API_USER_URL: &str = "https://api.github.com/user";
const USER_AGENT: &str = "OneBrain-Rooms";

#[derive(Debug, Clone)]
pub struct GitHubAccessToken {
    pub token: SecretString,
    pub scopes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS, PartialEq, Eq)]
pub struct GitHubAccount {
    pub login: String,
    pub id: i64,
    pub avatar_url: Option<String>,
    pub html_url: Option<String>,
    pub scopes: Vec<String>,
    #[ts(type = "Date")]
    pub connected_at: DateTime<Utc>,
}

/// A personal access token pasted by the person.
#[derive(Debug, Clone, Deserialize, TS)]
pub struct GitHubConnectTokenRequest {
    pub token: String,
}

#[derive(Debug, Error)]
pub enum GitHubAuthError {
    #[error("GitHub auth required")]
    AuthRequired,
    #[error(
        "The GitHub CLI (gh) is not installed. Install it, run `gh auth login`, then try again."
    )]
    GhCliMissing,
    #[error("The GitHub CLI is not signed in. Run `gh auth login`, then try again.")]
    GhCliNotSignedIn,
    #[error("The GitHub CLI could not be run: {0}")]
    GhCliFailed(String),
    #[error("GitHub did not accept this token.")]
    InvalidToken,
    #[error(transparent)]
    Store(#[from] GitHubTokenStoreError),
    #[error(transparent)]
    Http(#[from] reqwest::Error),
}

#[async_trait]
pub trait GitHubAuthProvider: Send + Sync {
    async fn access_token(&self) -> Result<GitHubAccessToken, GitHubAuthError>;
    async fn current_account(&self) -> Result<Option<GitHubAccount>, GitHubAuthError>;
}

/// Reads and writes the GitHub token kept on this machine.
#[derive(Clone)]
pub struct LocalGitHubAuthProvider {
    client: reqwest::Client,
    store: LocalEncryptedGitHubTokenStore,
}

impl LocalGitHubAuthProvider {
    pub fn new(store: LocalEncryptedGitHubTokenStore) -> Self {
        Self {
            client: reqwest::Client::new(),
            store,
        }
    }

    pub fn from_env() -> Result<Self, GitHubAuthError> {
        Ok(Self::new(LocalEncryptedGitHubTokenStore::new_default()?))
    }

    /// Use the account the GitHub CLI is signed in to.
    pub async fn connect_from_gh_cli(&self) -> Result<GitHubAccount, GitHubAuthError> {
        // Resolved through the login shell too, so an app started from Finder
        // still finds a Homebrew-installed `gh`.
        let gh = utils::shell::resolve_executable_path("gh")
            .await
            .ok_or(GitHubAuthError::GhCliMissing)?;
        let output = tokio::process::Command::new(gh)
            .args(["auth", "token", "--hostname", "github.com"])
            .output()
            .await
            .map_err(|err| GitHubAuthError::GhCliFailed(err.to_string()))?;
        let token = token_from_gh_output(output.status.success(), &output.stdout)?;
        self.connect_with_token(&token).await
    }

    /// Check a token against GitHub and keep it locally.
    pub async fn connect_with_token(&self, token: &str) -> Result<GitHubAccount, GitHubAuthError> {
        let token = token.trim();
        if token.is_empty() {
            return Err(GitHubAuthError::InvalidToken);
        }
        let account = match self.fetch_account(token).await {
            Err(GitHubAuthError::AuthRequired) => return Err(GitHubAuthError::InvalidToken),
            other => other?,
        };
        self.store.store(GitHubStoredToken {
            access_token: token.to_string().into(),
            scopes: account.scopes.clone(),
            account: Some((&account).into()),
        })?;
        Ok(account)
    }

    pub fn disconnect(&self) -> Result<(), GitHubAuthError> {
        self.store.clear()?;
        Ok(())
    }

    async fn fetch_account(&self, token: &str) -> Result<GitHubAccount, GitHubAuthError> {
        let response = self
            .client
            .get(GITHUB_API_USER_URL)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28")
            .header("User-Agent", USER_AGENT)
            .bearer_auth(token)
            .send()
            .await?;
        if response.status() == StatusCode::UNAUTHORIZED {
            return Err(GitHubAuthError::AuthRequired);
        }
        // Classic tokens list their scopes here; fine-grained tokens do not.
        let scopes = parse_scopes(
            response
                .headers()
                .get("x-oauth-scopes")
                .and_then(|value| value.to_str().ok()),
        );
        let user = response
            .error_for_status()?
            .json::<GitHubUserResponse>()
            .await?;
        Ok(GitHubAccount {
            login: user.login,
            id: user.id,
            avatar_url: user.avatar_url,
            html_url: user.html_url,
            scopes,
            connected_at: Utc::now(),
        })
    }
}

fn token_from_gh_output(success: bool, stdout: &[u8]) -> Result<String, GitHubAuthError> {
    let token = String::from_utf8_lossy(stdout).trim().to_string();
    if !success || token.is_empty() {
        return Err(GitHubAuthError::GhCliNotSignedIn);
    }
    Ok(token)
}

fn parse_scopes(header: Option<&str>) -> Vec<String> {
    header
        .unwrap_or_default()
        .split(',')
        .map(str::trim)
        .filter(|scope| !scope.is_empty())
        .map(str::to_string)
        .collect()
}

#[async_trait]
impl GitHubAuthProvider for LocalGitHubAuthProvider {
    async fn access_token(&self) -> Result<GitHubAccessToken, GitHubAuthError> {
        let stored = self.store.load()?.ok_or(GitHubAuthError::AuthRequired)?;
        Ok(GitHubAccessToken {
            token: stored.access_token,
            scopes: stored.scopes,
        })
    }

    async fn current_account(&self) -> Result<Option<GitHubAccount>, GitHubAuthError> {
        Ok(self
            .store
            .load()?
            .and_then(|stored| stored.account.map(Into::into)))
    }
}

#[derive(Debug, Deserialize)]
struct GitHubUserResponse {
    login: String,
    id: i64,
    avatar_url: Option<String>,
    html_url: Option<String>,
}

impl From<GitHubStoredAccount> for GitHubAccount {
    fn from(value: GitHubStoredAccount) -> Self {
        Self {
            login: value.login,
            id: value.id,
            avatar_url: value.avatar_url,
            html_url: value.html_url,
            scopes: value.scopes,
            connected_at: value.connected_at,
        }
    }
}

impl From<&GitHubAccount> for GitHubStoredAccount {
    fn from(value: &GitHubAccount) -> Self {
        Self {
            login: value.login.clone(),
            id: value.id,
            avatar_url: value.avatar_url.clone(),
            html_url: value.html_url.clone(),
            scopes: value.scopes.clone(),
            connected_at: value.connected_at,
        }
    }
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::{
        GitHubAuthError, GitHubAuthProvider, LocalGitHubAuthProvider, parse_scopes,
        token_from_gh_output,
    };
    use crate::services::github::token_store::{GitHubStoredToken, LocalEncryptedGitHubTokenStore};

    #[tokio::test]
    async fn auth_provider_reads_token_without_exposing_it_in_account() {
        let dir = tempdir().expect("tempdir");
        let store = LocalEncryptedGitHubTokenStore::new_for_path(dir.path().join("token.json"));
        store
            .store(GitHubStoredToken {
                access_token: "secret".to_string().into(),
                scopes: vec!["repo".to_string()],
                account: None,
            })
            .expect("store token");
        let provider = LocalGitHubAuthProvider::new(store);

        let token = provider.access_token().await.expect("access token");
        assert_eq!(token.scopes, vec!["repo"]);
        assert!(provider.current_account().await.unwrap().is_none());
    }

    #[tokio::test]
    async fn empty_token_is_rejected_before_any_request() {
        let dir = tempdir().expect("tempdir");
        let provider = LocalGitHubAuthProvider::new(LocalEncryptedGitHubTokenStore::new_for_path(
            dir.path().join("token.json"),
        ));
        assert!(matches!(
            provider.connect_with_token("   ").await,
            Err(GitHubAuthError::InvalidToken)
        ));
        assert!(provider.current_account().await.unwrap().is_none());
    }

    #[test]
    fn gh_output_needs_success_and_a_token() {
        assert_eq!(
            token_from_gh_output(true, b"gho_abc123\n").unwrap(),
            "gho_abc123"
        );
        assert!(matches!(
            token_from_gh_output(false, b"gho_abc123"),
            Err(GitHubAuthError::GhCliNotSignedIn)
        ));
        assert!(matches!(
            token_from_gh_output(true, b"  \n"),
            Err(GitHubAuthError::GhCliNotSignedIn)
        ));
    }

    #[test]
    fn scopes_come_from_the_header_when_present() {
        assert_eq!(
            parse_scopes(Some("repo, read:org ,gist")),
            ["repo", "read:org", "gist"]
        );
        assert!(parse_scopes(None).is_empty());
        assert!(parse_scopes(Some("")).is_empty());
    }
}
