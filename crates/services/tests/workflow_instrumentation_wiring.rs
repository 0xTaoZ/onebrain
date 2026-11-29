use std::path::PathBuf;

use services::services::config::Config;

fn repo_relative(path: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("..")
        .join("..")
        .join(path)
}

fn read_repo_file(path: &str) -> String {
    let full_path = repo_relative(path);
    std::fs::read_to_string(&full_path)
        .unwrap_or_else(|err| panic!("failed to read {}: {}", full_path.display(), err))
}

#[test]
fn error_reporting_is_not_built_in() {
    // No error-reporting client ships in the app, so nothing can be sent to a
    // third-party crash service, and no setting suggests otherwise.
    assert!(!repo_relative("crates/utils/src/sentry.rs").exists());
    for manifest in [
        "crates/utils/Cargo.toml",
        "crates/server/Cargo.toml",
        "crates/local-deployment/Cargo.toml",
    ] {
        assert!(
            !read_repo_file(manifest).contains("sentry"),
            "{manifest} still depends on sentry"
        );
    }
    let server_main = read_repo_file("crates/server/src/main.rs");
    assert!(!server_main.contains("sentry"));
    let config = serde_json::to_value(Config::default()).expect("serialize config");
    assert!(config.get("error_reporting_enabled").is_none());
}

#[test]
fn product_analytics_is_not_built_in() {
    // No product-analytics client ships in the app, so no usage events leave
    // the machine and no setting suggests otherwise.
    assert!(!repo_relative("crates/services/src/services/analytics.rs").exists());
    for crate_dir in ["crates/server", "crates/local-deployment"] {
        for path in rust_and_manifest_files(&repo_relative(crate_dir)) {
            let content = std::fs::read_to_string(&path)
                .unwrap_or_else(|err| panic!("failed to read {}: {}", path.display(), err));
            assert!(
                !content.to_lowercase().contains("posthog"),
                "{} still references posthog",
                path.display()
            );
        }
    }
    let config = serde_json::to_value(Config::default()).expect("serialize config");
    assert!(config.get("analytics_enabled").is_none());
}

fn rust_and_manifest_files(dir: &std::path::Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let mut pending = vec![dir.to_path_buf()];
    while let Some(current) = pending.pop() {
        let entries = std::fs::read_dir(&current)
            .unwrap_or_else(|err| panic!("failed to list {}: {}", current.display(), err));
        for entry in entries {
            let path = entry.expect("directory entry").path();
            if path.is_dir() {
                pending.push(path);
            } else if path.extension().is_some_and(|ext| ext == "rs")
                || path.file_name().is_some_and(|name| name == "Cargo.toml")
            {
                files.push(path);
            }
        }
    }
    files
}

#[test]
fn unconfirmed_generate_and_run_route_stays_removed() {
    // Plan generation flows through the chat `workflow_generate` -> preview ->
    // execute chain; the unconfirmed generate-and-run REST entry must not return.
    let workflow_route = read_repo_file("crates/server/src/routes/chat/workflow.rs");
    assert!(
        !workflow_route.contains("generate_plan_and_run"),
        "generate_plan_and_run handler must stay removed"
    );
}

#[test]
fn workflow_runner_persists_run_completion() {
    let runner = read_repo_file("crates/services/src/services/workflow/runtime/runner.rs");
    assert!(runner.contains("ChatRun::update_after_run_completion("));
    assert!(!runner.contains(
        "io_log.log_output(&latest_assistant, Some(&message));\n                return Err(error);"
    ));
}
