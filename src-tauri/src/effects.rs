//! Real side effects: the mini ticker window, broadcasts and the monitor channel.

use std::sync::mpsc::Sender;

use mtd_core::{Effects, MonitorCmd, Settings, TickerSettings};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

use crate::tray;

pub const TICKER: &str = "ticker";
const TICKER_WIDTH: f64 = 320.0;
const TICKER_BAR: f64 = 33.0;
const TICKER_ROW: f64 = 36.0;

pub struct AppEffects {
    app: AppHandle,
    monitor: Sender<MonitorCmd>,
}

impl AppEffects {
    pub fn new(app: AppHandle, monitor: Sender<MonitorCmd>) -> Self {
        Self { app, monitor }
    }
}

/// Height of the ticker window for `rows` symbols (bar + rows + padding).
pub fn ticker_height(rows: usize) -> f64 {
    TICKER_BAR + 8.0 + TICKER_ROW * rows.max(1) as f64
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    tray::sync_visibility(app);
}

impl Effects for AppEffects {
    fn ticker(&self, ticker: &TickerSettings) -> Result<(), String> {
        let (open, always_on_top) = (ticker.enabled, ticker.always_on_top);
        let existing = self.app.get_webview_window(TICKER);
        if !open {
            // destroy() skips CloseRequested, so this cannot loop back into the controller.
            if let Some(w) = existing {
                w.destroy().map_err(|e| e.to_string())?;
            }
            tray::set_ticker_checked(&self.app, false);
            return Ok(());
        }
        let window = match existing {
            Some(w) => w,
            None => {
                let rows = ticker.symbols.len();
                let mut b =
                    WebviewWindowBuilder::new(&self.app, TICKER, WebviewUrl::App("ticker.html".into()))
                        .title("Mini ticker")
                        .inner_size(TICKER_WIDTH, ticker_height(rows))
                        .resizable(false)
                        .decorations(false)
                        .skip_taskbar(true)
                        .always_on_top(always_on_top)
                        .visible(true);
                if let Ok(Some(m)) = self.app.primary_monitor() {
                    let scale = m.scale_factor();
                    let size = m.size().to_logical::<f64>(scale);
                    b = b.position(size.width - TICKER_WIDTH - 24.0, 64.0);
                }
                b.build().map_err(|e| e.to_string())?
            }
        };
        window
            .set_always_on_top(always_on_top)
            .map_err(|e| e.to_string())?;
        let _ = window.show();
        tray::set_ticker_checked(&self.app, true);
        Ok(())
    }

    fn broadcast(&self, settings: &Settings) {
        let _ = self.app.emit("settings", settings);
        tray::set_ticker_checked(&self.app, settings.ticker.enabled);
        if let Some(w) = self.app.get_webview_window(TICKER) {
            let _ = w.set_size(tauri::LogicalSize::new(
                TICKER_WIDTH,
                ticker_height(settings.ticker.symbols.len()),
            ));
        }
    }

    fn monitor(&self, cmd: MonitorCmd) {
        let _ = self.monitor.send(cmd);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ticker_height_grows_with_rows() {
        assert_eq!(ticker_height(0), ticker_height(1));
        assert_eq!(ticker_height(4) - ticker_height(3), TICKER_ROW);
        assert_eq!(ticker_height(1), 77.0);
    }
}
