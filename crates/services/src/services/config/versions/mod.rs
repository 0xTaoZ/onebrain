pub(super) mod v1;
pub(super) mod v10;
pub(super) mod v2;
pub(super) mod v3;
pub(super) mod v4;
pub(super) mod v5;
pub(super) mod v6;
pub(super) mod v7;
pub(super) mod v8;
pub(super) mod v9;

use executors::{executors::BaseCodingAgent, profile::ExecutorProfileId};
use serde::{Deserialize, Deserializer};

/// Executor used when a config has none, or names one this build no longer ships.
pub(super) fn default_executor_profile() -> ExecutorProfileId {
    ExecutorProfileId::new(BaseCodingAgent::ClaudeCode)
}

/// Reads a stored executor profile, falling back to the default executor when the
/// stored executor is unknown (for example a runtime that has been removed), so the
/// rest of the config still loads.
pub(super) fn deserialize_executor_profile<'de, D>(de: D) -> Result<ExecutorProfileId, D::Error>
where
    D: Deserializer<'de>,
{
    let value = serde_json::Value::deserialize(de)?;
    match ExecutorProfileId::deserialize(&value) {
        Ok(profile) => Ok(profile),
        Err(error) => {
            tracing::warn!(%error, "Unsupported executor profile in config, using default");
            Ok(default_executor_profile())
        }
    }
}

#[cfg(test)]
mod tests {
    use serde::Deserialize;

    use super::*;

    #[derive(Deserialize)]
    struct Holder {
        #[serde(deserialize_with = "deserialize_executor_profile")]
        executor_profile: ExecutorProfileId,
    }

    #[test]
    fn unknown_executor_profile_falls_back_to_default() {
        let holder: Holder =
            serde_json::from_str(r#"{"executor_profile":{"executor":"OPEN_TEAMS_CLI"}}"#)
                .expect("unknown executor must not fail the config");
        assert_eq!(holder.executor_profile, default_executor_profile());
    }

    #[test]
    fn known_executor_profile_is_kept() {
        let holder: Holder =
            serde_json::from_str(r#"{"executor_profile":{"executor":"CODEX","variant":"HIGH"}}"#)
                .unwrap();
        assert_eq!(holder.executor_profile.executor, BaseCodingAgent::Codex);
        assert_eq!(holder.executor_profile.variant.as_deref(), Some("HIGH"));
    }
}
