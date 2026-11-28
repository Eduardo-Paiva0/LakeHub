// Comandos Tauri para gerenciar/abrir atalhos e ler a pasta `app-logos/` (delegam para launcher_service).
use crate::db::DbState;
use crate::error::AppError;
use crate::models::launcher::{CustomAppLogo, Shortcut, UpsertShortcutInput};
use crate::services::launcher_service;
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub fn list_shortcuts(state: State<'_, DbState>) -> Result<Vec<Shortcut>, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    launcher_service::list_shortcuts(&conn)
}

#[tauri::command]
pub fn upsert_shortcut(
    state: State<'_, DbState>,
    input: UpsertShortcutInput,
) -> Result<Shortcut, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    launcher_service::upsert_shortcut(&conn, input)
}

#[tauri::command]
pub fn delete_shortcut(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    launcher_service::delete_shortcut(&conn, &id)
}

#[tauri::command]
pub fn open_shortcut(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    launcher_service::open_shortcut(&conn, &id)
}

#[tauri::command]
pub fn list_custom_app_logos(app: AppHandle) -> Result<Vec<CustomAppLogo>, AppError> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Other(e.to_string()))?;
    Ok(launcher_service::list_custom_app_logos(&app_data))
}

#[tauri::command]
pub fn open_logos_folder(app: AppHandle) -> Result<String, AppError> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Other(e.to_string()))?;
    launcher_service::open_logos_folder(&app_data)
}
