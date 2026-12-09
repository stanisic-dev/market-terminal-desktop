//! A key/value store abstraction and the settings repository on top of it.
//!
//! The app uses `tauri-plugin-store` (a JSON file in the app data directory). Hiding it behind
//! [`KvStore`] lets the load / migrate / save logic be tested with an in-memory map.

use std::collections::BTreeMap;

use serde_json::{json, Value};

use crate::settings::{Repair, Settings, SCHEMA_VERSION};

/// Minimal store interface.
pub trait KvStore {
    fn get(&self, key: &str) -> Option<Value>;
    fn set(&mut self, key: &str, value: Value);
    /// Flush to disk. In-memory stores do nothing.
    fn flush(&mut self) -> Result<(), String>;
}

/// An in-memory store for tests and for the browser preview of the UI.
#[derive(Debug, Default, Clone)]
pub struct MemoryStore {
    pub map: BTreeMap<String, Value>,
    pub flushes: u32,
}

impl KvStore for MemoryStore {
    fn get(&self, key: &str) -> Option<Value> {
        self.map.get(key).cloned()
    }
    fn set(&mut self, key: &str, value: Value) {
        self.map.insert(key.to_string(), value);
    }
    fn flush(&mut self) -> Result<(), String> {
        self.flushes += 1;
        Ok(())
    }
}

pub const KEY_SETTINGS: &str = "settings";
pub const KEY_VERSION: &str = "schemaVersion";

/// Migrate an older settings document to the current schema.
///
/// * v1 (0.2.x) stored the ticker as flat keys `tickerEnabled` / `tickerSymbols` and called the
///   URL `url`.
pub fn migrate(version: u32, mut doc: Value) -> Value {
    if version < 2 {
        if let Some(obj) = doc.as_object_mut() {
            if let Some(url) = obj.remove("url") {
                obj.entry("terminalUrl").or_insert(url);
            }
            let enabled = obj.remove("tickerEnabled");
            let symbols = obj.remove("tickerSymbols");
            if enabled.is_some() || symbols.is_some() {
                let ticker = obj.entry("ticker").or_insert_with(|| json!({}));
                if let Some(t) = ticker.as_object_mut() {
                    if let Some(e) = enabled {
                        t.insert("enabled".into(), e);
                    }
                    if let Some(s) = symbols {
                        t.insert("symbols".into(), s);
                    }
                }
            }
        }
    }
    doc
}

/// Load settings, migrating and repairing as needed. If anything was migrated or repaired, the
/// clean document is written back so the next start is quiet.
pub fn load(store: &mut impl KvStore) -> (Settings, Vec<Repair>) {
    let Some(doc) = store.get(KEY_SETTINGS) else {
        return (Settings::default(), Vec::new());
    };
    let version = store.get(KEY_VERSION).and_then(|v| v.as_u64()).unwrap_or(1) as u32;
    let migrated = migrate(version, doc.clone());
    let (settings, repairs) = Settings::from_json(migrated.clone());
    if version != SCHEMA_VERSION || !repairs.is_empty() {
        let _ = save(store, &settings);
    }
    (settings, repairs)
}

/// Persist settings with the current schema version.
pub fn save(store: &mut impl KvStore, settings: &Settings) -> Result<(), String> {
    let doc = serde_json::to_value(settings).map_err(|e| e.to_string())?;
    store.set(KEY_SETTINGS, doc);
    store.set(KEY_VERSION, json!(SCHEMA_VERSION));
    store.flush()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::Venue;

    #[test]
    fn empty_store_gives_defaults_without_writing() {
        let mut st = MemoryStore::default();
        let (s, r) = load(&mut st);
        assert_eq!(s, Settings::default());
        assert!(r.is_empty());
        assert_eq!(st.flushes, 0);
    }

    #[test]
    fn save_then_load_round_trips() {
        let mut st = MemoryStore::default();
        let mut s = Settings::default();
        s.ticker.venue = Venue::Bybit;
        s.ticker.enabled = true;
        save(&mut st, &s).unwrap();
        assert_eq!(st.get(KEY_VERSION), Some(json!(SCHEMA_VERSION)));
        let (back, r) = load(&mut st);
        assert_eq!(back, s);
        assert!(r.is_empty());
        assert_eq!(st.flushes, 1, "a clean load does not rewrite the file");
    }

    #[test]
    fn migrates_v1_and_writes_back() {
        let mut st = MemoryStore::default();
        st.set(
            KEY_SETTINGS,
            json!({ "url": "https://example.com/t/", "tickerEnabled": true, "tickerSymbols": ["btc", "eth"] }),
        );
        let (s, r) = load(&mut st);
        assert!(r.is_empty(), "{r:?}");
        assert_eq!(s.terminal_url, "https://example.com/t/");
        assert!(s.ticker.enabled);
        assert_eq!(s.ticker.symbols, vec!["BTCUSDT", "ETHUSDT"]);
        assert_eq!(st.get(KEY_VERSION), Some(json!(2)));
        assert_eq!(
            st.get(KEY_SETTINGS).unwrap()["terminalUrl"],
            "https://example.com/t/"
        );
        assert!(st.get(KEY_SETTINGS).unwrap().get("url").is_none());
    }

    #[test]
    fn repaired_documents_are_written_back() {
        let mut st = MemoryStore::default();
        st.set(KEY_SETTINGS, json!({ "terminalUrl": "ftp://example.com/" }));
        st.set(KEY_VERSION, json!(2));
        let (_, r) = load(&mut st);
        assert_eq!(r.len(), 1);
        assert_eq!(st.flushes, 1);
        let (_, r2) = load(&mut st);
        assert!(r2.is_empty());
    }
}
