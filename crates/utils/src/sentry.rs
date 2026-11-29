use std::sync::OnceLock;

use sentry_tracing::{EventFilter, SentryLayer};
use tracing::Level;

/// Error reports go only to a Sentry project the person building or running
/// the app chose: `SENTRY_DSN` at build time, or in the environment at run
/// time. Without one nothing is initialised and nothing leaves the machine.
const BUILD_DSN: Option<&str> = option_env!("SENTRY_DSN");

static INIT_GUARD: OnceLock<sentry::ClientInitGuard> = OnceLock::new();

#[derive(Clone, Copy, Debug)]
pub enum SentrySource {
    Backend,
    Mcp,
    Remote,
}

impl SentrySource {
    fn tag(self) -> &'static str {
        match self {
            SentrySource::Backend => "backend",
            SentrySource::Mcp => "mcp",
            SentrySource::Remote => "remote",
        }
    }
}

fn environment() -> &'static str {
    if cfg!(debug_assertions) {
        "dev"
    } else {
        "production"
    }
}

fn configured_dsn() -> Option<String> {
    pick_dsn(BUILD_DSN, std::env::var("SENTRY_DSN").ok().as_deref())
}

fn pick_dsn(build: Option<&str>, runtime: Option<&str>) -> Option<String> {
    runtime
        .or(build)
        .map(str::trim)
        .filter(|dsn| !dsn.is_empty())
        .map(str::to_string)
}

/// Starts error reporting when a DSN is configured; returns whether it did.
pub fn init_once(source: SentrySource) -> bool {
    let Some(dsn) = configured_dsn() else {
        return false;
    };
    INIT_GUARD.get_or_init(|| {
        sentry::init((
            dsn,
            sentry::ClientOptions {
                release: sentry::release_name!(),
                environment: Some(environment().into()),
                ..Default::default()
            },
        ))
    });

    sentry::configure_scope(|scope| {
        scope.set_tag("source", source.tag());
    });
    true
}

pub fn sentry_layer<S>() -> SentryLayer<S>
where
    S: tracing::Subscriber,
    S: for<'a> tracing_subscriber::registry::LookupSpan<'a>,
{
    SentryLayer::default()
        .span_filter(|meta| {
            matches!(
                *meta.level(),
                Level::DEBUG | Level::INFO | Level::WARN | Level::ERROR
            )
        })
        .event_filter(|meta| match *meta.level() {
            Level::ERROR => EventFilter::Event,
            Level::DEBUG | Level::INFO | Level::WARN => EventFilter::Breadcrumb,
            Level::TRACE => EventFilter::Ignore,
        })
}

#[cfg(test)]
mod tests {
    use super::pick_dsn;

    #[test]
    fn no_dsn_means_no_reporting() {
        assert_eq!(pick_dsn(None, None), None);
        assert_eq!(pick_dsn(Some("  "), Some("")), None);
    }

    #[test]
    fn runtime_dsn_wins_over_build_dsn() {
        assert_eq!(
            pick_dsn(
                Some("https://build@example.invalid/1"),
                Some("https://run@example.invalid/2")
            ),
            Some("https://run@example.invalid/2".to_string())
        );
        assert_eq!(
            pick_dsn(Some("https://build@example.invalid/1"), None),
            Some("https://build@example.invalid/1".to_string())
        );
    }
}
