//! The reconnect state machine.
//!
//! A background thread in the app probes the terminal URL and feeds the results into
//! [`Connection`]. The machine decides what the shell shows and how long to wait before the next
//! probe. It never sleeps or does I/O itself, so every transition is unit-tested.
//!
//! ```text
//!            ok                       fail                      fail
//! Checking ─────▶ Online ──────────▶ Unstable ──────────────▶ Offline{attempt n}
//!    │  fail        ▲   ok (stays)       │ ok                     │ fail: n+1, backoff(n)
//!    └──────────────┼────────────────────┘                        │ ok
//!                   └─────────────── reload = true ◀──────────────┘
//! ```
//!
//! A single failed health check while online does not tear the terminal down: it moves to
//! `Unstable` and checks again after a short pause. Only a second consecutive failure takes the
//! shell to the offline screen. Coming back from offline asks the shell to reload the frame, because
//! the page inside may have given up on its own sockets in the meantime.

use std::time::Duration;

use serde::Serialize;

use crate::backoff::{Backoff, Jitter};

/// What the shell should show.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ConnectionState {
    /// First probe after start, after a URL change or after "Retry now".
    Checking,
    /// Reachable. `latency_ms` is the last probe's round trip.
    #[serde(rename_all = "camelCase")]
    Online { latency_ms: u64 },
    /// One failed health check while online; the terminal stays visible.
    #[serde(rename_all = "camelCase")]
    Unstable { error: String },
    /// Not reachable. `attempt` counts failed probes since the last success.
    #[serde(rename_all = "camelCase")]
    Offline {
        attempt: u32,
        retry_in_ms: u64,
        error: String,
    },
}

impl ConnectionState {
    /// Short label for the tray tooltip.
    pub fn label(&self) -> String {
        match self {
            Self::Checking => "Connecting…".into(),
            Self::Online { latency_ms } => format!("Online · {latency_ms} ms"),
            Self::Unstable { .. } => "Connection unstable".into(),
            Self::Offline { attempt, .. } => format!("Offline · retry {attempt}"),
        }
    }
}

/// The result of feeding an event into the machine.
#[derive(Debug, Clone, PartialEq)]
pub struct Step {
    pub state: ConnectionState,
    /// How long to wait before the next probe.
    pub wait: Duration,
    /// The shell should (re)load the terminal frame.
    pub reload: bool,
}

/// Reconnect state machine.
#[derive(Debug, Clone)]
pub struct Connection {
    state: ConnectionState,
    backoff: Backoff,
    jitter: Jitter,
    health_interval: Duration,
    unstable_recheck: Duration,
    failures: u32,
    ever_online: bool,
}

impl Connection {
    pub fn new(health_interval: Duration, backoff: Backoff, seed: u64) -> Self {
        Self {
            state: ConnectionState::Checking,
            backoff,
            jitter: Jitter::new(seed),
            health_interval,
            unstable_recheck: Duration::from_secs(3),
            failures: 0,
            ever_online: false,
        }
    }

    pub fn state(&self) -> &ConnectionState {
        &self.state
    }

    pub fn set_health_interval(&mut self, d: Duration) {
        self.health_interval = d;
    }

    /// Feed a successful probe.
    pub fn on_success(&mut self, latency: Duration) -> Step {
        let was_offline = matches!(self.state, ConnectionState::Offline { .. });
        let first = !self.ever_online;
        self.failures = 0;
        self.ever_online = true;
        self.state = ConnectionState::Online {
            latency_ms: latency.as_millis().min(u64::MAX as u128) as u64,
        };
        Step {
            state: self.state.clone(),
            wait: self.health_interval,
            reload: first || was_offline,
        }
    }

    /// Feed a failed probe.
    pub fn on_failure(&mut self, error: impl Into<String>) -> Step {
        let error = error.into();
        self.failures = self.failures.saturating_add(1);
        match self.state {
            ConnectionState::Online { .. } => {
                self.state = ConnectionState::Unstable { error };
                Step {
                    state: self.state.clone(),
                    wait: self.unstable_recheck,
                    reload: false,
                }
            }
            _ => {
                // `attempt` is the number of failed probes since the last success.
                let previous = match self.state {
                    ConnectionState::Offline { attempt, .. } => attempt,
                    _ => 0,
                };
                let wait = self.backoff.delay(previous, self.jitter.next_unit());
                self.state = ConnectionState::Offline {
                    attempt: previous + 1,
                    retry_in_ms: wait.as_millis() as u64,
                    error,
                };
                Step {
                    state: self.state.clone(),
                    wait,
                    reload: false,
                }
            }
        }
    }

    /// The user pressed "Retry now", or the OS reported the network is back: probe immediately.
    /// The attempt counter is kept so that a flapping network still backs off.
    pub fn retry_now(&mut self) -> Step {
        if !matches!(self.state, ConnectionState::Online { .. }) {
            if let ConnectionState::Offline { attempt, error, .. } = &self.state {
                self.state = ConnectionState::Offline {
                    attempt: *attempt,
                    retry_in_ms: 0,
                    error: error.clone(),
                };
            }
        }
        Step {
            state: self.state.clone(),
            wait: Duration::ZERO,
            reload: false,
        }
    }

    /// The terminal URL changed: start over and load the new page once it answers.
    pub fn reset(&mut self) -> Step {
        self.state = ConnectionState::Checking;
        self.failures = 0;
        self.ever_online = false;
        Step {
            state: self.state.clone(),
            wait: Duration::ZERO,
            reload: false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conn() -> Connection {
        let backoff = Backoff {
            jitter: 0.0,
            ..Backoff::default()
        };
        Connection::new(Duration::from_secs(30), backoff, 1)
    }

    #[test]
    fn first_success_goes_online_and_loads() {
        let mut c = conn();
        assert_eq!(c.state(), &ConnectionState::Checking);
        let s = c.on_success(Duration::from_millis(120));
        assert_eq!(s.state, ConnectionState::Online { latency_ms: 120 });
        assert!(s.reload);
        assert_eq!(s.wait, Duration::from_secs(30));
        // A routine health check does not reload.
        assert!(!c.on_success(Duration::from_millis(90)).reload);
    }

    #[test]
    fn one_failure_while_online_is_only_unstable() {
        let mut c = conn();
        c.on_success(Duration::from_millis(50));
        let s = c.on_failure("timeout");
        assert_eq!(
            s.state,
            ConnectionState::Unstable {
                error: "timeout".into()
            }
        );
        assert_eq!(s.wait, Duration::from_secs(3));
        let back = c.on_success(Duration::from_millis(60));
        assert!(!back.reload, "recovering from unstable keeps the page");
    }

    #[test]
    fn second_failure_goes_offline_with_backoff() {
        let mut c = conn();
        c.on_success(Duration::from_millis(50));
        c.on_failure("timeout");
        let waits: Vec<u64> = (0..8)
            .map(|_| match c.on_failure("refused") {
                Step {
                    state: ConnectionState::Offline { retry_in_ms, .. },
                    wait,
                    ..
                } => {
                    assert_eq!(retry_in_ms, wait.as_millis() as u64);
                    wait.as_secs()
                }
                other => panic!("{other:?}"),
            })
            .collect();
        assert_eq!(waits, vec![1, 2, 4, 8, 16, 32, 60, 60]);
        assert!(matches!(c.state(), ConnectionState::Offline { attempt: 8, .. }));
    }

    #[test]
    fn coming_back_from_offline_reloads() {
        let mut c = conn();
        c.on_failure("dns");
        assert!(matches!(c.state(), ConnectionState::Offline { attempt: 1, .. }));
        let s = c.on_success(Duration::from_millis(80));
        assert!(s.reload);
        assert!(matches!(s.state, ConnectionState::Online { .. }));
    }

    #[test]
    fn retry_now_probes_immediately_but_keeps_attempts() {
        let mut c = conn();
        c.on_failure("a");
        c.on_failure("b");
        let s = c.retry_now();
        assert_eq!(s.wait, Duration::ZERO);
        assert!(matches!(
            s.state,
            ConnectionState::Offline {
                attempt: 2,
                retry_in_ms: 0,
                ..
            }
        ));
        // The next failure continues the backoff rather than restarting it.
        assert_eq!(c.on_failure("c").wait, Duration::from_secs(4));
    }

    #[test]
    fn reset_starts_over_and_reloads_on_next_success() {
        let mut c = conn();
        c.on_success(Duration::from_millis(10));
        assert_eq!(c.reset().state, ConnectionState::Checking);
        assert!(c.on_success(Duration::from_millis(10)).reload);
    }

    #[test]
    fn serialises_for_the_ui() {
        let s = ConnectionState::Offline {
            attempt: 3,
            retry_in_ms: 4000,
            error: "refused".into(),
        };
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(json["kind"], "offline");
        assert_eq!(json["retryInMs"], 4000);
        assert_eq!(ConnectionState::Online { latency_ms: 5 }.label(), "Online · 5 ms");
    }
}
