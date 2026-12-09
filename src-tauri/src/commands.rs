//! Commands called by the shell and ticker pages. Each is a thin wrapper over the controller in
//! `mtd-core`; the logic is tested there.

use mtd_core::settings::{FieldError, Repair};
use mtd_core::{ConnectionState, Effects, MonitorCmd, Settings};
use serde::Serialize;
use tauri::{AppHandle, State};

use crate::AppState;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedSettings {
    settings: Settings,
    repairs: Vec<Repair>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: String,
    tauri: &'static str,
    platform: &'static str,
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<LoadedSettings, String> {
    let ctl = state.controller.lock().map_err(|e| e.to_string())?;
    Ok(LoadedSettings {
        settings: ctl.settings().clone(),
        repairs: ctl.repairs().to_vec(),
    })
}

#[tauri::command]
pub async fn save_settings(
    state: State<'_, AppState>,
    settings: Settings,
) -> Result<Settings, Vec<FieldError>> {
    let mut ctl = state.controller.lock().map_err(|e| {
        vec![FieldError {
            field: "settings",
            message: e.to_string(),
        }]
    })?;
    ctl.save(settings)
}

#[tauri::command]
pub async fn set_ticker(state: State<'_, AppState>, enabled: bool) -> Result<Settings, String> {
    state
        .controller
        .lock()
        .map_err(|e| e.to_string())?
        .set_ticker(enabled)
}

#[tauri::command]
pub async fn set_ticker_on_top(state: State<'_, AppState>, on_top: bool) -> Result<Settings, String> {
    state
        .controller
        .lock()
        .map_err(|e| e.to_string())?
        .set_ticker_on_top(on_top)
}

#[tauri::command]
pub async fn connection_state(state: State<'_, AppState>) -> Result<ConnectionState, String> {
    Ok(state.connection.lock().map_err(|e| e.to_string())?.clone())
}

#[tauri::command]
pub async fn retry_now(state: State<'_, AppState>) -> Result<(), String> {
    let ctl = state.controller.lock().map_err(|e| e.to_string())?;
    ctl.effects().monitor(MonitorCmd::RetryNow);
    Ok(())
}

#[tauri::command]
pub async fn network_changed(state: State<'_, AppState>, online: bool) -> Result<(), String> {
    let ctl = state.controller.lock().map_err(|e| e.to_string())?;
    ctl.effects().monitor(MonitorCmd::Network(online));
    Ok(())
}

#[tauri::command]
pub async fn app_info(app: AppHandle) -> Result<AppInfo, String> {
    Ok(AppInfo {
        version: app.package_info().version.to_string(),
        tauri: tauri::VERSION,
        platform: std::env::consts::OS,
    })
}
