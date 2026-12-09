//! `KvStore` on top of `tauri-plugin-store` (settings.json in the app data directory).

use std::sync::Arc;

use mtd_core::store::KvStore;
use serde_json::Value;
use tauri::{AppHandle, Wry};
use tauri_plugin_store::{Store, StoreExt};

pub const FILE: &str = "settings.json";

pub struct PluginStore(Arc<Store<Wry>>);

impl PluginStore {
    pub fn open(app: &AppHandle) -> Result<Self, Box<dyn std::error::Error>> {
        Ok(Self(app.store(FILE)?))
    }
}

impl KvStore for PluginStore {
    fn get(&self, key: &str) -> Option<Value> {
        self.0.get(key)
    }
    fn set(&mut self, key: &str, value: Value) {
        self.0.set(key, value);
    }
    fn flush(&mut self) -> Result<(), String> {
        self.0.save().map_err(|e| e.to_string())
    }
}
