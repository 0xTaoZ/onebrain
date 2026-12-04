CREATE TABLE IF NOT EXISTS runtime_quota_state (
    scope_key TEXT PRIMARY KEY NOT NULL,
    runner TEXT NOT NULL,
    model_name TEXT,
    window_minutes INTEGER NOT NULL DEFAULT 300,
    window_started_at TEXT NOT NULL,
    window_tokens INTEGER NOT NULL DEFAULT 0,
    window_turns INTEGER NOT NULL DEFAULT 0,
    learned_token_limit REAL,
    learned_turn_limit REAL,
    sample_count INTEGER NOT NULL DEFAULT 0,
    cooldown_until TEXT,
    consecutive_hits INTEGER NOT NULL DEFAULT 0,
    last_hit_kind TEXT,
    last_hit_message TEXT,
    last_hit_at TEXT,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runtime_quota_state_runner
    ON runtime_quota_state(runner);
