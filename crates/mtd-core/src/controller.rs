//! The settings controller behind the Tauri commands.
//!
//! Every native command that changes settings goes through [`Controller`]: it validates, persists,
//! and then asks [`Effects`] to make the world match — open or close the ticker window, tell the
//! connection monitor about a new URL or interval, broadcast the new settings to every window.
//! The Tauri crate implements `Effects` with real windows; the tests below use a recorder.

use std::time::Duration;

use crate::monitor::MonitorCmd;
use crate::settings::{FieldError, Repair, Settings, TickerSettings};
use crate::store::{self, KvStore};

/// Side effects of a settings change.
pub trait Effects {
    /// Open (sized for its symbols, pinned or not) or close the mini ticker window, following
    /// `ticker.enabled`.
    fn ticker(&self, ticker: &TickerSettings) -> Result<(), String>;
    /// Send the new settings to every window and update the tray.
    fn broadcast(&self, settings: &Settings);
    /// Forward a command to the connection monitor.
    fn monitor(&self, cmd: MonitorCmd);
}

pub struct Controller<S: KvStore, E: Effects> {
    store: S,
    effects: E,
    settings: Settings,
    repairs: Vec<Repair>,
}

impl<S: KvStore, E: Effects> Controller<S, E> {
    /// Load settings from the store (migrating and repairing them).
    pub fn new(mut store: S, effects: E) -> Self {
        let (settings, repairs) = store::load(&mut store);
        Self {
            store,
            effects,
            settings,
            repairs,
        }
    }

    pub fn settings(&self) -> &Settings {
        &self.settings
    }

    /// Repairs made while loading, shown once by the UI.
    pub fn repairs(&self) -> &[Repair] {
        &self.repairs
    }

    pub fn effects(&self) -> &E {
        &self.effects
    }

    /// Apply the loaded settings at start-up.
    pub fn start(&self) -> Result<(), String> {
        if self.settings.ticker.enabled {
            self.effects.ticker(&self.settings.ticker)?;
        }
        Ok(())
    }

    /// Validate, persist and apply a full settings document from the settings dialog.
    pub fn save(&mut self, next: Settings) -> Result<Settings, Vec<FieldError>> {
        let next = next.validate()?;
        self.commit(next).map_err(|e| {
            vec![FieldError {
                field: "settings",
                message: e,
            }]
        })
    }

    /// Turn the mini ticker on or off (title-bar button, tray menu, ticker close button).
    pub fn set_ticker(&mut self, enabled: bool) -> Result<Settings, String> {
        let mut next = self.settings.clone();
        next.ticker.enabled = enabled;
        self.commit(next)
    }

    /// Pin or unpin the ticker window.
    pub fn set_ticker_on_top(&mut self, on_top: bool) -> Result<Settings, String> {
        let mut next = self.settings.clone();
        next.ticker.always_on_top = on_top;
        self.commit(next)
    }

    fn commit(&mut self, next: Settings) -> Result<Settings, String> {
        let prev = std::mem::replace(&mut self.settings, next.clone());
        if let Err(e) = store::save(&mut self.store, &next) {
            self.settings = prev;
            return Err(format!("could not write settings: {e}"));
        }
        if prev.terminal_url != next.terminal_url {
            self.effects.monitor(MonitorCmd::Reset(next.terminal_url.clone()));
        }
        if prev.health_interval_secs != next.health_interval_secs {
            self.effects.monitor(MonitorCmd::Interval(Duration::from_secs(
                next.health_interval_secs.into(),
            )));
        }
        if prev.ticker.enabled != next.ticker.enabled
            || (next.ticker.enabled && prev.ticker.always_on_top != next.ticker.always_on_top)
        {
            self.effects.ticker(&next.ticker)?;
        }
        self.effects.broadcast(&next);
        Ok(next)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::Theme;
    use crate::store::MemoryStore;
    use std::cell::RefCell;

    #[derive(Default)]
    struct Recorder {
        log: RefCell<Vec<String>>,
        fail_ticker: bool,
    }

    impl Effects for Recorder {
        fn ticker(&self, t: &TickerSettings) -> Result<(), String> {
            let (open, on_top) = (t.enabled, t.always_on_top);
            self.log
                .borrow_mut()
                .push(format!("ticker open={open} top={on_top}"));
            if self.fail_ticker {
                Err("no display".into())
            } else {
                Ok(())
            }
        }
        fn broadcast(&self, s: &Settings) {
            self.log
                .borrow_mut()
                .push(format!("broadcast theme={:?}", s.theme));
        }
        fn monitor(&self, cmd: MonitorCmd) {
            self.log.borrow_mut().push(format!("monitor {cmd:?}"));
        }
    }

    fn log(c: &Controller<MemoryStore, Recorder>) -> Vec<String> {
        c.effects().log.borrow_mut().drain(..).collect()
    }

    #[test]
    fn start_opens_the_ticker_only_when_enabled() {
        let c = Controller::new(MemoryStore::default(), Recorder::default());
        c.start().unwrap();
        assert!(log(&c).is_empty());

        let mut st = MemoryStore::default();
        let mut s = Settings::default();
        s.ticker.enabled = true;
        store::save(&mut st, &s).unwrap();
        let c = Controller::new(st, Recorder::default());
        c.start().unwrap();
        assert_eq!(log(&c), vec!["ticker open=true top=true"]);
    }

    #[test]
    fn save_persists_and_applies_only_what_changed() {
        let mut c = Controller::new(MemoryStore::default(), Recorder::default());
        let mut s = c.settings().clone();
        s.theme = Theme::Light;
        c.save(s.clone()).unwrap();
        assert_eq!(log(&c), vec!["broadcast theme=Light"]);

        s.terminal_url = "http://localhost:5173/".into();
        s.health_interval_secs = 60;
        c.save(s).unwrap();
        assert_eq!(
            log(&c),
            vec![
                "monitor Reset(\"http://localhost:5173/\")",
                "monitor Interval(60s)",
                "broadcast theme=Light"
            ]
        );
        assert_eq!(
            c.store.get("settings").unwrap()["terminalUrl"],
            "http://localhost:5173/"
        );
    }

    #[test]
    fn save_rejects_without_side_effects() {
        let mut c = Controller::new(MemoryStore::default(), Recorder::default());
        let mut s = c.settings().clone();
        s.terminal_url = "http://example.com/".into();
        let errs = c.save(s).unwrap_err();
        assert_eq!(errs[0].field, "terminalUrl");
        assert!(log(&c).is_empty());
        assert_eq!(c.store.flushes, 0);
        assert_eq!(c.settings(), &Settings::default());
    }

    #[test]
    fn ticker_toggles_and_pin() {
        let mut c = Controller::new(MemoryStore::default(), Recorder::default());
        assert!(c.set_ticker(true).unwrap().ticker.enabled);
        assert_eq!(
            log(&c),
            vec!["ticker open=true top=true", "broadcast theme=System"]
        );
        c.set_ticker_on_top(false).unwrap();
        assert_eq!(
            log(&c),
            vec!["ticker open=true top=false", "broadcast theme=System"]
        );
        c.set_ticker(false).unwrap();
        assert_eq!(
            log(&c),
            vec!["ticker open=false top=false", "broadcast theme=System"]
        );
        // Pinning while closed only stores the preference.
        c.set_ticker_on_top(true).unwrap();
        assert_eq!(log(&c), vec!["broadcast theme=System"]);
    }

    #[test]
    fn effect_errors_surface_but_the_choice_is_kept() {
        let rec = Recorder {
            fail_ticker: true,
            ..Recorder::default()
        };
        let mut c = Controller::new(MemoryStore::default(), rec);
        assert_eq!(c.set_ticker(true).unwrap_err(), "no display");
        assert!(
            c.settings().ticker.enabled,
            "stored so the next start tries again"
        );
    }

    #[test]
    fn exposes_load_repairs() {
        let mut st = MemoryStore::default();
        st.set("settings", serde_json::json!({ "healthIntervalSecs": 0 }));
        st.set("schemaVersion", serde_json::json!(2));
        let c = Controller::new(st, Recorder::default());
        assert_eq!(c.repairs().len(), 1);
    }
}
