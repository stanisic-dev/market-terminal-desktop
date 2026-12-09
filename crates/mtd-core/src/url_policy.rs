//! Which URLs the shell may load in its terminal frame.
//!
//! The rule is deliberately small: `https://` anywhere, or plain `http://` only for loopback hosts
//! (a terminal you are developing locally). Credentials in the URL, other schemes and empty hosts are
//! refused, because the frame would otherwise become a way to open arbitrary content in a window the
//! user trusts.

use thiserror::Error;
use url::{Host, Url};

/// The terminal loaded on first start.
pub const DEFAULT_TERMINAL_URL: &str = "https://stanisic-dev.github.io/market-terminal/";

/// Why a terminal URL was refused.
#[derive(Debug, Error, PartialEq, Eq, Clone)]
pub enum UrlError {
    #[error("enter a URL")]
    Empty,
    #[error("that is not a valid URL")]
    Invalid,
    #[error("only https:// URLs are allowed (http:// is fine for localhost)")]
    Scheme,
    #[error("the URL must not contain a user name or password")]
    Credentials,
    #[error("the URL has no host")]
    NoHost,
    #[error("the URL is longer than 2048 characters")]
    TooLong,
}

/// `true` for `localhost`, `127.0.0.0/8` and `::1`.
pub fn is_loopback(host: &Host<&str>) -> bool {
    match host {
        Host::Domain(d) => d.eq_ignore_ascii_case("localhost"),
        Host::Ipv4(ip) => ip.is_loopback(),
        Host::Ipv6(ip) => ip.is_loopback(),
    }
}

/// Parse and check a terminal URL. Leading and trailing whitespace is ignored; a missing scheme is
/// read as `https://` so that typing `example.com/terminal` works.
pub fn validate_terminal_url(raw: &str) -> Result<Url, UrlError> {
    let s = raw.trim();
    if s.is_empty() {
        return Err(UrlError::Empty);
    }
    if s.len() > 2048 {
        return Err(UrlError::TooLong);
    }
    let candidate = if s.contains("://") {
        s.to_string()
    } else {
        format!("https://{s}")
    };
    let url = Url::parse(&candidate).map_err(|_| UrlError::Invalid)?;
    if !url.username().is_empty() || url.password().is_some() {
        return Err(UrlError::Credentials);
    }
    if !matches!(url.scheme(), "https" | "http") {
        return Err(UrlError::Scheme);
    }
    let host = url.host().ok_or(UrlError::NoHost)?;
    if url.scheme() == "http" && !is_loopback(&host) {
        return Err(UrlError::Scheme);
    }
    Ok(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_is_valid() {
        assert!(validate_terminal_url(DEFAULT_TERMINAL_URL).is_ok());
    }

    #[test]
    fn accepts_https_and_adds_missing_scheme() {
        let u = validate_terminal_url("  example.com/terminal/?mode=replay ").unwrap();
        assert_eq!(u.as_str(), "https://example.com/terminal/?mode=replay");
    }

    #[test]
    fn http_only_for_loopback() {
        assert!(validate_terminal_url("http://localhost:5173/").is_ok());
        assert!(validate_terminal_url("http://127.0.0.1:8080/?mode=replay").is_ok());
        assert!(validate_terminal_url("http://[::1]:8080/").is_ok());
        assert_eq!(
            validate_terminal_url("http://example.com/"),
            Err(UrlError::Scheme)
        );
        assert_eq!(validate_terminal_url("http://10.0.0.5/"), Err(UrlError::Scheme));
    }

    #[test]
    fn refuses_other_schemes_and_credentials() {
        assert_eq!(validate_terminal_url("file:///etc/passwd"), Err(UrlError::Scheme));
        assert_eq!(
            validate_terminal_url("javascript:alert(1)"),
            Err(UrlError::Invalid)
        );
        assert_eq!(validate_terminal_url("ftp://example.com/"), Err(UrlError::Scheme));
        assert_eq!(
            validate_terminal_url("https://user:pw@example.com/"),
            Err(UrlError::Credentials)
        );
        assert_eq!(
            validate_terminal_url("https://user@example.com/"),
            Err(UrlError::Credentials)
        );
    }

    #[test]
    fn refuses_empty_and_huge() {
        assert_eq!(validate_terminal_url("   "), Err(UrlError::Empty));
        let long = format!("https://example.com/{}", "a".repeat(2100));
        assert_eq!(validate_terminal_url(&long), Err(UrlError::TooLong));
    }
}
