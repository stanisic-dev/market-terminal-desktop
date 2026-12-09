//! The persisted settings model.
//!
//! Settings come from a JSON store on disk that a user (or an older version of the app) may have
//! edited. [`Settings::sanitize`] therefore never fails: it repairs what it can, falls back to the
//! default for what it cannot, and reports every repair so the UI can say what changed.

use serde::{Deserialize, Serialize};

use crate::symbols;
use crate::url_policy::{self, DEFAULT_TERMINAL_URL};

/// Current settings schema version, stored next to the settings.
pub const SCHEMA_VERSION: u32 = 2;

/// Health-check interval bounds while online, in seconds.
pub const HEALTH_MIN_SECS: u32 = 10;
pub const HEALTH_MAX_SECS: u32 = 600;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Dark,
    Light,
}

/// Where the mini ticker reads prices from. Both are public WebSocket streams, no key needed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Venue {
    #[default]
    Binance,
    Bybit,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TickerSettings {
    pub enabled: bool,
    pub always_on_top: bool,
    pub venue: Venue,
    pub symbols: Vec<String>,
}

impl Default for TickerSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            always_on_top: true,
            venue: Venue::Binance,
            symbols: symbols::default_symbols(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub terminal_url: String,
    /// Closing the main window hides it to the tray instead of quitting.
    pub close_to_tray: bool,
    /// Start with the main window hidden (useful with "start at login").
    pub start_hidden: bool,
    pub theme: Theme,
    /// Seconds between health checks while the terminal is reachable.
    pub health_interval_secs: u32,
    pub ticker: TickerSettings,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            terminal_url: DEFAULT_TERMINAL_URL.to_string(),
            close_to_tray: true,
            start_hidden: false,
            theme: Theme::System,
            health_interval_secs: 30,
            ticker: TickerSettings::default(),
        }
    }
}

/// One repair made by [`Settings::sanitize`], phrased for the user.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Repair {
    pub field: &'static str,
    pub message: String,
}

/// Hard validation errors returned when the user *saves* settings (as opposed to loading them).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldError {
    pub field: &'static str,
    pub message: String,
}

impl Settings {
    /// Repair a loaded settings value. Never fails.
    pub fn sanitize(mut self) -> (Self, Vec<Repair>) {
        let mut repairs = Vec::new();
        match url_policy::validate_terminal_url(&self.terminal_url) {
            Ok(u) => self.terminal_url = u.to_string(),
            Err(e) => {
                repairs.push(Repair {
                    field: "terminalUrl",
                    message: format!("{e}; using the default terminal"),
                });
                self.terminal_url = DEFAULT_TERMINAL_URL.to_string();
            }
        }
        let clamped = self.health_interval_secs.clamp(HEALTH_MIN_SECS, HEALTH_MAX_SECS);
        if clamped != self.health_interval_secs {
            repairs.push(Repair {
                field: "healthIntervalSecs",
                message: format!("health check interval set to {clamped} s"),
            });
            self.health_interval_secs = clamped;
        }
        let (clean, rejected) = symbols::normalize_list(&self.ticker.symbols);
        if !rejected.is_empty() {
            repairs.push(Repair {
                field: "ticker.symbols",
                message: format!("ignored invalid symbols: {}", rejected.join(", ")),
            });
        }
        self.ticker.symbols = if clean.is_empty() {
            symbols::default_symbols()
        } else {
            clean
        };
        (self, repairs)
    }

    /// Strict check used when the user saves the settings form: every problem is an error the form
    /// shows next to its field, nothing is silently changed except normalisation.
    pub fn validate(self) -> Result<Self, Vec<FieldError>> {
        let mut errors = Vec::new();
        if let Err(e) = url_policy::validate_terminal_url(&self.terminal_url) {
            errors.push(FieldError {
                field: "terminalUrl",
                message: e.to_string(),
            });
        }
        if !(HEALTH_MIN_SECS..=HEALTH_MAX_SECS).contains(&self.health_interval_secs) {
            errors.push(FieldError {
                field: "healthIntervalSecs",
                message: format!("pick a value between {HEALTH_MIN_SECS} and {HEALTH_MAX_SECS} seconds"),
            });
        }
        let (_, rejected) = symbols::normalize_list(&self.ticker.symbols);
        if !rejected.is_empty() {
            errors.push(FieldError {
                field: "ticker.symbols",
                message: format!("not a symbol: {}", rejected.join(", ")),
            });
        } else if self.ticker.symbols.is_empty() {
            errors.push(FieldError {
                field: "ticker.symbols",
                message: "add at least one symbol".into(),
            });
        } else if self.ticker.symbols.len() > symbols::MAX_SYMBOLS {
            errors.push(FieldError {
                field: "ticker.symbols",
                message: format!("at most {} symbols", symbols::MAX_SYMBOLS),
            });
        }
        if errors.is_empty() {
            Ok(self.sanitize().0)
        } else {
            Err(errors)
        }
    }

    /// Read settings from a JSON value of any shape: unknown keys are ignored, missing keys take
    /// their default, wrong types fall back to the default for that whole value.
    pub fn from_json(value: serde_json::Value) -> (Self, Vec<Repair>) {
        match serde_json::from_value::<Settings>(value) {
            Ok(s) => s.sanitize(),
            Err(e) => {
                let (s, mut r) = Settings::default().sanitize();
                r.insert(
                    0,
                    Repair {
                        field: "settings",
                        message: format!("settings file was unreadable ({e}); reset to defaults"),
                    },
                );
                (s, r)
            }
        }
    }
}

#[cfg(test)]
#[allow(clippy::field_reassign_with_default)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn defaults_are_clean() {
        let (s, r) = Settings::default().sanitize();
        assert!(r.is_empty(), "{r:?}");
        assert_eq!(s, Settings::default());
        assert!(Settings::default().validate().is_ok());
    }

    #[test]
    fn camel_case_round_trip() {
        let v = serde_json::to_value(Settings::default()).unwrap();
        assert_eq!(v["terminalUrl"], DEFAULT_TERMINAL_URL);
        assert_eq!(v["ticker"]["alwaysOnTop"], true);
        assert_eq!(v["ticker"]["venue"], "binance");
        assert_eq!(v["theme"], "system");
        let (back, r) = Settings::from_json(v);
        assert!(r.is_empty());
        assert_eq!(back, Settings::default());
    }

    #[test]
    fn partial_and_unknown_keys() {
        let (s, r) = Settings::from_json(
            json!({ "theme": "light", "somethingNew": 1, "ticker": { "venue": "bybit" } }),
        );
        assert!(r.is_empty());
        assert_eq!(s.theme, Theme::Light);
        assert_eq!(s.ticker.venue, Venue::Bybit);
        assert_eq!(s.ticker.symbols, symbols::default_symbols());
        assert!(s.close_to_tray);
    }

    #[test]
    fn repairs_bad_values_on_load() {
        let (s, r) = Settings::from_json(json!({
            "terminalUrl": "http://evil.example/",
            "healthIntervalSecs": 1,
            "ticker": { "symbols": ["eth", "!!", "eth", "btc"] }
        }));
        assert_eq!(s.terminal_url, DEFAULT_TERMINAL_URL);
        assert_eq!(s.health_interval_secs, HEALTH_MIN_SECS);
        assert_eq!(s.ticker.symbols, vec!["ETHUSDT", "BTCUSDT"]);
        let fields: Vec<_> = r.iter().map(|x| x.field).collect();
        assert_eq!(
            fields,
            vec!["terminalUrl", "healthIntervalSecs", "ticker.symbols"]
        );
    }

    #[test]
    fn unreadable_file_resets() {
        let (s, r) = Settings::from_json(json!({ "theme": 42 }));
        assert_eq!(s, Settings::default());
        assert_eq!(r[0].field, "settings");
        let (s2, _) = Settings::from_json(json!("not an object"));
        assert_eq!(s2, Settings::default());
    }

    #[test]
    fn validate_reports_every_field() {
        let mut s = Settings::default();
        s.terminal_url = "ftp://x".into();
        s.health_interval_secs = 5000;
        s.ticker.symbols = vec!["??".into()];
        let errs = s.validate().unwrap_err();
        let fields: Vec<_> = errs.iter().map(|e| e.field).collect();
        assert_eq!(
            fields,
            vec!["terminalUrl", "healthIntervalSecs", "ticker.symbols"]
        );
    }

    #[test]
    fn validate_normalises_on_success() {
        let mut s = Settings::default();
        s.terminal_url = " localhost:5173 ".into();
        s.ticker.symbols = vec!["btc".into(), "sol/usdt".into()];
        // `localhost:5173` without a scheme becomes https://, which is allowed.
        let ok = s.validate().unwrap();
        assert_eq!(ok.terminal_url, "https://localhost:5173/");
        assert_eq!(ok.ticker.symbols, vec!["BTCUSDT", "SOLUSDT"]);
    }

    #[test]
    fn validate_rejects_empty_and_too_many_symbols() {
        let mut s = Settings::default();
        s.ticker.symbols = vec![];
        assert_eq!(s.clone().validate().unwrap_err()[0].field, "ticker.symbols");
        s.ticker.symbols = (0..7).map(|i| format!("AA{i}")).collect();
        assert!(s.validate().unwrap_err()[0].message.contains("at most"));
    }
}
