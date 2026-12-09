//! The connection monitor loop.
//!
//! Runs on its own thread: probe → feed [`Connection`] → report the step → wait, where the wait can
//! be cut short by a [`MonitorCmd`]. The probe function and the reporter are injected, so the loop
//! is tested with a scripted probe and no network.

use std::sync::mpsc::{Receiver, RecvTimeoutError};
use std::time::{Duration, Instant};

use crate::connection::{Connection, Step};
use crate::probe::ProbeResult;

#[derive(Debug, Clone, PartialEq)]
pub enum MonitorCmd {
    /// New terminal URL: start over.
    Reset(String),
    /// New health-check interval while online.
    Interval(Duration),
    /// Probe now.
    RetryNow,
    /// The OS (or the web view) reported a network change.
    Network(bool),
    /// End the loop.
    Stop,
}

/// Run until `Stop` or until the sender is dropped.
pub fn run(
    mut url: String,
    mut conn: Connection,
    rx: Receiver<MonitorCmd>,
    probe: impl Fn(&str) -> ProbeResult,
    mut report: impl FnMut(&Step),
) {
    'probe: loop {
        let r = probe(&url);
        let step = if r.ok {
            conn.on_success(Duration::from_millis(r.latency_ms))
        } else {
            conn.on_failure(r.error.unwrap_or_else(|| "unreachable".into()))
        };
        report(&step);
        let mut deadline = Instant::now() + step.wait;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            match rx.recv_timeout(left) {
                Err(RecvTimeoutError::Timeout) => continue 'probe,
                Err(RecvTimeoutError::Disconnected) | Ok(MonitorCmd::Stop) => return,
                Ok(MonitorCmd::Reset(u)) => {
                    url = u;
                    report(&conn.reset());
                    continue 'probe;
                }
                Ok(MonitorCmd::RetryNow) | Ok(MonitorCmd::Network(true)) => {
                    report(&conn.retry_now());
                    continue 'probe;
                }
                Ok(MonitorCmd::Interval(d)) => {
                    conn.set_health_interval(d);
                    let capped = Instant::now() + d;
                    if capped < deadline {
                        deadline = capped;
                    }
                }
                Ok(MonitorCmd::Network(false)) => {
                    let step = conn.on_failure("network is offline");
                    report(&step);
                    deadline = Instant::now() + step.wait;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backoff::Backoff;
    use crate::connection::ConnectionState;
    use std::cell::RefCell;
    use std::sync::mpsc;
    use std::thread;

    fn ok() -> ProbeResult {
        ProbeResult {
            ok: true,
            status: Some(200),
            latency_ms: 42,
            error: None,
        }
    }
    fn down() -> ProbeResult {
        ProbeResult {
            ok: false,
            status: None,
            latency_ms: 1,
            error: Some("connection refused".into()),
        }
    }

    fn fast_conn() -> Connection {
        let b = Backoff {
            base: Duration::from_millis(5),
            max: Duration::from_millis(20),
            factor: 2.0,
            jitter: 0.0,
        };
        Connection::new(Duration::from_secs(3600), b, 1)
    }

    #[test]
    fn retries_with_backoff_until_reachable_then_reloads() {
        let (tx, rx) = mpsc::channel();
        let script = RefCell::new(vec![ok(), down(), down(), down()]); // popped from the end
        let urls = RefCell::new(Vec::new());
        let mut steps: Vec<Step> = Vec::new();
        run(
            "https://a/".into(),
            fast_conn(),
            rx,
            |u| {
                urls.borrow_mut().push(u.to_string());
                script.borrow_mut().pop().unwrap_or_else(ok)
            },
            |s| {
                steps.push(s.clone());
                if matches!(s.state, ConnectionState::Online { .. }) {
                    tx.send(MonitorCmd::Stop).unwrap();
                }
            },
        );
        let kinds: Vec<_> = steps.iter().map(|s| s.state.label()).collect();
        assert_eq!(
            kinds,
            vec![
                "Offline · retry 1",
                "Offline · retry 2",
                "Offline · retry 3",
                "Online · 42 ms"
            ]
        );
        assert!(steps.last().unwrap().reload);
        assert_eq!(urls.borrow().len(), 4);
    }

    #[test]
    fn reset_switches_url_and_retry_now_skips_the_wait() {
        let (tx, rx) = mpsc::channel();
        let seen = RefCell::new(Vec::<String>::new());
        let n = RefCell::new(0);
        let handle = {
            let tx = tx.clone();
            thread::spawn(move || {
                // Long health interval: without commands the loop would sit for an hour.
                tx.send(MonitorCmd::Reset("https://b/".into())).unwrap();
                tx.send(MonitorCmd::RetryNow).unwrap();
                tx.send(MonitorCmd::Interval(Duration::from_millis(1))).unwrap();
            })
        };
        handle.join().unwrap();
        let mut labels = Vec::new();
        run(
            "https://a/".into(),
            fast_conn(),
            rx,
            |u| {
                seen.borrow_mut().push(u.to_string());
                *n.borrow_mut() += 1;
                if *n.borrow() >= 4 {
                    tx.send(MonitorCmd::Stop).unwrap();
                }
                ok()
            },
            |s| labels.push(s.state.label()),
        );
        assert_eq!(seen.borrow()[0], "https://a/");
        assert!(seen.borrow()[1..].iter().all(|u| u == "https://b/"));
        assert!(labels.contains(&"Connecting…".to_string()));
    }

    #[test]
    fn os_offline_reports_immediately_and_online_probes() {
        let (tx, rx) = mpsc::channel();
        tx.send(MonitorCmd::Network(false)).unwrap();
        tx.send(MonitorCmd::Network(true)).unwrap();
        let probes = RefCell::new(0);
        let mut labels = Vec::new();
        run(
            "https://a/".into(),
            fast_conn(),
            rx,
            |_| {
                *probes.borrow_mut() += 1;
                if *probes.borrow() == 2 {
                    tx.send(MonitorCmd::Stop).unwrap();
                }
                ok()
            },
            |s| labels.push(s.state.label()),
        );
        assert_eq!(labels[0], "Online · 42 ms");
        assert_eq!(labels[1], "Connection unstable");
        assert_eq!(*probes.borrow(), 2);
    }

    #[test]
    fn dropping_the_sender_ends_the_loop() {
        let (tx, rx) = mpsc::channel::<MonitorCmd>();
        drop(tx);
        let mut n = 0;
        run("https://a/".into(), fast_conn(), rx, |_| ok(), |_| n += 1);
        assert_eq!(n, 1);
    }
}
