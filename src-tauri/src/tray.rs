//! Tray icon and its menu.

use mtd_core::{ConnectionState, Settings};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::{effects, AppState};

const TRAY: &str = "main-tray";

/// Menu items we update later.
pub struct TrayItems {
    pub toggle: MenuItem<Wry>,
    pub ticker: CheckMenuItem<Wry>,
    pub status: MenuItem<Wry>,
}

pub fn create(app: &AppHandle, settings: &Settings) -> tauri::Result<()> {
    let status = MenuItem::with_id(app, "status", "Connecting…", false, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Hide terminal", true, None::<&str>)?;
    let ticker = CheckMenuItem::with_id(
        app,
        "ticker",
        "Mini ticker",
        true,
        settings.ticker.enabled,
        None::<&str>,
    )?;
    let settings_item = MenuItem::with_id(app, "settings", "Settings…", true, None::<&str>)?;
    let reconnect = MenuItem::with_id(app, "reconnect", "Reconnect now", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &status,
            &PredefinedMenuItem::separator(app)?,
            &toggle,
            &ticker,
            &settings_item,
            &reconnect,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    app.manage(TrayItems {
        toggle,
        ticker,
        status,
    });

    let mut builder = TrayIconBuilder::with_id(TRAY)
        .tooltip("Market Terminal · connecting…")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn on_menu(app: &AppHandle, id: &str) {
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    match id {
        "toggle" => toggle_main(app),
        "ticker" => {
            let mut ctl = state.controller.lock().unwrap();
            let enabled = !ctl.settings().ticker.enabled;
            if let Err(e) = ctl.set_ticker(enabled) {
                eprintln!("ticker: {e}");
            }
        }
        "settings" => {
            effects::show_main(app);
            let _ = app.emit_to("main", "open-settings", ());
        }
        "reconnect" => {
            let ctl = state.controller.lock().unwrap();
            mtd_core::Effects::monitor(ctl.effects(), mtd_core::MonitorCmd::RetryNow);
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

fn toggle_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            sync_visibility(app);
        } else {
            effects::show_main(app);
        }
    }
}

/// Keep the "Show / Hide terminal" label in step with the window.
pub fn sync_visibility(app: &AppHandle) {
    let visible = app
        .get_webview_window("main")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false);
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items
            .toggle
            .set_text(if visible { "Hide terminal" } else { "Show terminal" });
    }
}

pub fn set_ticker_checked(app: &AppHandle, on: bool) {
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.ticker.set_checked(on);
    }
}

pub fn set_status(app: &AppHandle, state: &ConnectionState) {
    let label = state.label();
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.status.set_text(&label);
    }
    if let Some(tray) = app.tray_by_id(TRAY) {
        let _ = tray.set_tooltip(Some(format!("Market Terminal · {label}")));
    }
}
