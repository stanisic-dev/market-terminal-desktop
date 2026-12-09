//! Platform-independent core of **market-terminal-desktop**.
//!
//! Everything here is plain Rust with no Tauri or WebView dependency, so it builds and tests on any
//! machine with `cargo test -p mtd-core`. The Tauri crate is a thin layer that wires these pieces
//! to windows, the tray and the store plugin.
//!
//! * [`settings`] — the persisted settings model, its validation and repair.
//! * [`url_policy`] — which terminal URLs the shell is allowed to load.
//! * [`symbols`] — normalising ticker symbols typed by a user.
//! * [`backoff`] — exponential backoff with bounded jitter.
//! * [`connection`] — the reconnect state machine driven by probe results.
//! * [`monitor`] — the probe loop that drives the state machine on a background thread.
//! * [`controller`] — validate → persist → apply, behind every settings command.
//! * [`probe`] — a small HTTP reachability check with a timeout.
//! * [`store`] — a key/value store abstraction and the settings repository on top of it.

pub mod backoff;
pub mod connection;
pub mod controller;
pub mod monitor;
pub mod probe;
pub mod settings;
pub mod store;
pub mod symbols;
pub mod url_policy;

pub use backoff::Backoff;
pub use connection::{Connection, ConnectionState};
pub use controller::{Controller, Effects};
pub use monitor::MonitorCmd;
pub use settings::{Settings, Theme, TickerSettings, Venue};
