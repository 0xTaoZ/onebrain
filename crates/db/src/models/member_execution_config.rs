use executors::{
    executors::{BaseCodingAgent, acp::AcpExecutionOptions},
    mcp_config::MemberMcpConfig,
};
use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum FailoverMode {
    Manual,
    #[default]
    OnLimit,
    Preemptive,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export)]
pub struct FailoverTarget {
    pub runner_type: BaseCodingAgent,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_effort: Option<String>,
}

impl FailoverTarget {
    pub fn normalized(mut self) -> Self {
        self.model_name = normalize_optional_string(self.model_name);
        self.thinking_effort = normalize_optional_string(self.thinking_effort);
        self
    }
}

fn default_preempt_threshold_percent() -> u8 {
    90
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export)]
pub struct MemberFailoverConfig {
    #[serde(default)]
    pub mode: FailoverMode,
    #[serde(default = "default_preempt_threshold_percent")]
    pub preempt_threshold_percent: u8,
    #[serde(default)]
    pub chain: Vec<FailoverTarget>,
}

impl Default for MemberFailoverConfig {
    fn default() -> Self {
        Self {
            mode: FailoverMode::OnLimit,
            preempt_threshold_percent: default_preempt_threshold_percent(),
            chain: Vec::new(),
        }
    }
}

impl MemberFailoverConfig {
    pub fn normalized(mut self) -> Self {
        self.preempt_threshold_percent = self.preempt_threshold_percent.clamp(50, 99);
        self.chain = self
            .chain
            .into_iter()
            .map(FailoverTarget::normalized)
            .take(5)
            .collect();
        self
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq, TS)]
#[ts(export)]
pub struct MemberExecutionConfig {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub runner_type: Option<BaseCodingAgent>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_effort: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model_variant: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub acp: Option<AcpExecutionOptions>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mcp: Option<MemberMcpConfig>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub failover: Option<MemberFailoverConfig>,
}

impl MemberExecutionConfig {
    pub fn has_overrides(&self) -> bool {
        self.runner_type.is_some()
            || is_present(self.model_name.as_deref())
            || is_present(self.thinking_effort.as_deref())
            || is_present(self.model_variant.as_deref())
            || self.acp.is_some()
    }

    pub fn normalized(mut self) -> Self {
        self.model_name = normalize_optional_string(self.model_name);
        self.thinking_effort = normalize_optional_string(self.thinking_effort);
        self.model_variant = normalize_optional_string(self.model_variant);
        self.failover = self.failover.map(MemberFailoverConfig::normalized);
        self
    }
}

fn is_present(value: Option<&str>) -> bool {
    value.map(str::trim).is_some_and(|value| !value.is_empty())
}

fn normalize_optional_string(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

#[cfg(test)]
mod tests {
    use executors::mcp_config::MemberMcpConfig;

    use super::MemberExecutionConfig;

    #[test]
    fn mcp_state_does_not_count_as_runner_or_profile_override() {
        let config = MemberExecutionConfig {
            mcp: Some(MemberMcpConfig::default()),
            ..Default::default()
        };

        assert!(!config.has_overrides());
    }

    #[test]
    fn legacy_none_and_explicit_empty_mcp_serialize_distinctly() {
        let legacy = serde_json::to_value(MemberExecutionConfig::default())
            .expect("serialize legacy member config");
        let explicit_empty = serde_json::to_value(MemberExecutionConfig {
            mcp: Some(MemberMcpConfig::default()),
            ..Default::default()
        })
        .expect("serialize explicit empty MCP config");

        assert!(legacy.get("mcp").is_none());
        assert_eq!(explicit_empty["mcp"], serde_json::json!({"mcpServers": {}}));
    }

    #[test]
    fn failover_normalization_clamps_threshold_and_does_not_flip_has_overrides() {
        use executors::executors::BaseCodingAgent;

        use super::{FailoverMode, FailoverTarget, MemberFailoverConfig};

        let config = MemberExecutionConfig {
            failover: Some(MemberFailoverConfig {
                mode: FailoverMode::Preemptive,
                preempt_threshold_percent: 120,
                chain: vec![FailoverTarget {
                    runner_type: BaseCodingAgent::Codex,
                    model_name: Some("  gpt-5.3-codex  ".to_string()),
                    thinking_effort: Some("   ".to_string()),
                }],
            }),
            ..Default::default()
        }
        .normalized();

        assert!(!config.has_overrides());
        let failover = config.failover.unwrap();
        assert_eq!(failover.preempt_threshold_percent, 99);
        assert_eq!(
            failover.chain[0].model_name.as_deref(),
            Some("gpt-5.3-codex")
        );
        assert_eq!(failover.chain[0].thinking_effort, None);
    }
}
