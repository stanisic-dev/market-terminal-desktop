//! A small HTTP reachability check.
//!
//! The shell does not need to know whether the page *works* — the terminal handles its own feeds —
//! only whether the server answers at all. Any HTTP response below 500 counts as reachable; 5xx,
//! timeouts, DNS and TLS errors count as down. Redirects are followed (GitHub Pages redirects the
//! bare path to the trailing slash).

use std::time::{Duration, Instant};

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub ok: bool,
    pub status: Option<u16>,
    pub latency_ms: u64,
    pub error: Option<String>,
}

/// Probe `url` with a GET (some static hosts answer HEAD with 405) and read at most a few bytes.
pub fn probe(url: &str, timeout: Duration) -> ProbeResult {
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(timeout)
        .timeout(timeout)
        .redirects(5)
        .user_agent(concat!("market-terminal-desktop/", env!("CARGO_PKG_VERSION")))
        .build();
    let started = Instant::now();
    let res = agent.get(url).call();
    let latency_ms = started.elapsed().as_millis() as u64;
    match res {
        Ok(r) => ProbeResult {
            ok: r.status() < 500,
            status: Some(r.status()),
            latency_ms,
            error: None,
        },
        Err(ureq::Error::Status(code, _)) => ProbeResult {
            ok: code < 500,
            status: Some(code),
            latency_ms,
            error: (code >= 500).then(|| format!("server answered {code}")),
        },
        Err(ureq::Error::Transport(t)) => ProbeResult {
            ok: false,
            status: None,
            latency_ms,
            error: Some(short_transport_error(&t)),
        },
    }
}

fn short_transport_error(t: &ureq::Transport) -> String {
    use ureq::ErrorKind::*;
    match t.kind() {
        Dns => "host not found".into(),
        ConnectionFailed => "connection refused".into(),
        Io => {
            if is_timeout(t) {
                "timed out".into()
            } else {
                "network error".into()
            }
        }
        InvalidUrl | UnknownScheme => "invalid URL".into(),
        TooManyRedirects => "too many redirects".into(),
        _ => "network error".into(),
    }
}

/// A read/connect timeout, judged by the `io::ErrorKind` underneath rather than the message:
/// Windows reports WSAETIMEDOUT as "A connection attempt failed because the connected party did
/// not properly respond…", which never contains the words "timed out".
fn is_timeout(t: &ureq::Transport) -> bool {
    use std::error::Error as _;
    use std::io::ErrorKind;
    let mut src = t.source();
    while let Some(e) = src {
        if let Some(io) = e.downcast_ref::<std::io::Error>() {
            if matches!(io.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) {
                return true;
            }
        }
        src = e.source();
    }
    t.to_string().to_ascii_lowercase().contains("timed out")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    /// Serve `responses.len()` connections, one canned response each, and return the base URL.
    fn serve(responses: Vec<&'static str>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        thread::spawn(move || {
            for resp in responses {
                let (mut s, _) = listener.accept().unwrap();
                let mut buf = [0u8; 1024];
                let _ = s.read(&mut buf);
                let _ = s.write_all(resp.as_bytes());
            }
        });
        format!("http://{addr}/")
    }

    #[test]
    fn ok_page() {
        let url = serve(vec![
            "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok",
        ]);
        let r = probe(&url, Duration::from_secs(2));
        assert!(r.ok, "{r:?}");
        assert_eq!(r.status, Some(200));
    }

    #[test]
    fn not_found_still_counts_as_reachable() {
        let url = serve(vec![
            "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        ]);
        let r = probe(&url, Duration::from_secs(2));
        assert!(r.ok);
        assert_eq!(r.status, Some(404));
    }

    #[test]
    fn server_error_is_down() {
        let url = serve(vec![
            "HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        ]);
        let r = probe(&url, Duration::from_secs(2));
        assert!(!r.ok);
        assert_eq!(r.error.as_deref(), Some("server answered 503"));
    }

    #[test]
    fn follows_redirects() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        thread::spawn(move || {
            let resps = [
                format!("HTTP/1.1 301 Moved\r\nLocation: http://{addr}/t/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"),
                "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string(),
            ];
            for resp in resps {
                let (mut s, _) = listener.accept().unwrap();
                let mut buf = [0u8; 1024];
                let _ = s.read(&mut buf);
                let _ = s.write_all(resp.as_bytes());
            }
        });
        let r = probe(&format!("http://{addr}/t"), Duration::from_secs(2));
        assert_eq!(r.status, Some(200), "{r:?}");
    }

    #[test]
    fn refused_connection_is_down() {
        // Bind and drop to get a port nothing listens on.
        let port = TcpListener::bind("127.0.0.1:0")
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        let r = probe(&format!("http://127.0.0.1:{port}/"), Duration::from_secs(2));
        assert!(!r.ok);
        assert_eq!(r.error.as_deref(), Some("connection refused"));
    }

    #[test]
    fn timeout_is_down() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        // Accept but never answer.
        thread::spawn(move || {
            let (_s, _) = listener.accept().unwrap();
            thread::sleep(Duration::from_secs(3));
        });
        let r = probe(&format!("http://{addr}/"), Duration::from_millis(300));
        assert!(!r.ok);
        assert_eq!(r.error.as_deref(), Some("timed out"));
    }
}
