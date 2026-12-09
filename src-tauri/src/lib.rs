//! Tauri layer of market-terminal-desktop.
//!
//! The logic lives in `mtd-core` and is tested there. This crate wires it to the platform:
//! the store plugin ([`store::PluginStore`]), windows and tray ([`effects`], [`tray`]), the
//! monitor thread and the commands the two local pages call ([`commands`]).

mod commands;
mod effects;
mod store;
mod tray;

use std::sync::{mpsc, Mutex};
use std::time::Duration;

use mtd_core::backoff::Backoff;
use mtd_core::connection::{Connection, ConnectionState};
use mtd_core::{monitor, probe, Controller, MonitorCmd};
use tauri::{Emitter, Manager, WindowEvent};

pub use effects::AppEffects;

/// Shared state behind every command.
pub struct AppState {
    pub controller: Mutex<Controller<store::PluginStore, AppEffects>>,
    pub connection: Mutex<ConnectionState>,
}

/// Probe timeout. GitHub Pages answers in well under a second; 8 s leaves room for slow networks.
const PROBE_TIMEOUT: Duration = Duration::from_secs(8);

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            effects::show_main(app);
        }))
        .plugin(tauri_plugin_store::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::set_ticker,
            commands::set_ticker_on_top,
            commands::connection_state,
            commands::retry_now,
            commands::network_changed,
            commands::app_info,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let (tx, rx) = mpsc::channel::<MonitorCmd>();
            let store = store::PluginStore::open(&handle)?;
            let controller = Controller::new(store, AppEffects::new(handle.clone(), tx));
            let settings = controller.settings().clone();
            app.manage(AppState {
                controller: Mutex::new(controller),
                connection: Mutex::new(ConnectionState::Checking),
            });

            tray::create(&handle, &settings)?;

            // Connection monitor thread.
            let mon_handle = handle.clone();
            let conn = Connection::new(
                Duration::from_secs(settings.health_interval_secs.into()),
                Backoff::default(),
                seed(),
            );
            let url = settings.terminal_url.clone();
            std::thread::Builder::new()
                .name("connection-monitor".into())
                .spawn(move || {
                    monitor::run(
                        url,
                        conn,
                        rx,
                        |u| probe::probe(u, PROBE_TIMEOUT),
                        |step| {
                            if let Some(state) = mon_handle.try_state::<AppState>() {
                                *state.connection.lock().unwrap() = step.state.clone();
                            }
                            let _ = mon_handle.emit("connection", &step.state);
                            if step.reload {
                                let _ = mon_handle.emit("reload-terminal", ());
                            }
                            tray::set_status(&mon_handle, &step.state);
                        },
                    );
                })?;

            {
                let state = handle.state::<AppState>();
                let ctl = state.controller.lock().unwrap();
                if let Err(e) = ctl.start() {
                    eprintln!("mini ticker could not open: {e}");
                }
            }
            if !settings.start_hidden {
                effects::show_main(&handle);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let Some(state) = app.try_state::<AppState>() else {
                    return;
                };
                match window.label() {
                    "main" => {
                        let to_tray = state.controller.lock().unwrap().settings().close_to_tray;
                        if to_tray {
                            api.prevent_close();
                            let _ = window.hide();
                            tray::sync_visibility(app);
                        } else {
                            app.exit(0);
                        }
                    }
                    "ticker" => {
                        api.prevent_close();
                        let _ = state.controller.lock().unwrap().set_ticker(false);
                    }
                    _ => {}
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running market-terminal-desktop");
}

fn seed() -> u64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(1)
}
