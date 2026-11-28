// Comandos Tauri do Organizador de Pastas: pastas, regras, simulação, execução e desfazer.
use crate::db::DbState;
use crate::error::AppError;
use crate::models::organizer::{
    AddFolderInput, ExecuteResult, ManagedFolder, OrganizerRule, OrganizerRun, PreviewResult,
    UndoResult, UpsertRuleInput,
};
use crate::services::organizer_service;
use tauri::State;

#[tauri::command]
pub fn list_managed_folders(state: State<'_, DbState>) -> Result<Vec<ManagedFolder>, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::list_managed_folders(&conn)
}

#[tauri::command]
pub fn add_managed_folder(
    state: State<'_, DbState>,
    input: AddFolderInput,
) -> Result<ManagedFolder, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::add_managed_folder(&conn, input)
}

#[tauri::command]
pub fn remove_managed_folder(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::remove_managed_folder(&conn, &id)
}

#[tauri::command]
pub fn list_organizer_rules(state: State<'_, DbState>) -> Result<Vec<OrganizerRule>, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::list_rules(&conn)
}

#[tauri::command]
pub fn upsert_organizer_rule(
    state: State<'_, DbState>,
    input: UpsertRuleInput,
) -> Result<OrganizerRule, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::upsert_rule(&conn, input)
}

#[tauri::command]
pub fn delete_organizer_rule(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::delete_rule(&conn, &id)
}

#[tauri::command]
pub fn preview_organization(
    state: State<'_, DbState>,
    folder_id: String,
) -> Result<PreviewResult, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::preview_organization(&conn, &folder_id)
}

#[tauri::command]
pub fn execute_organization(
    state: State<'_, DbState>,
    folder_id: String,
) -> Result<ExecuteResult, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::execute_organization(&conn, &folder_id)
}

#[tauri::command]
pub fn list_organizer_history(state: State<'_, DbState>) -> Result<Vec<OrganizerRun>, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::list_organizer_history(&conn)
}

#[tauri::command]
pub fn undo_organization(
    state: State<'_, DbState>,
    run_id: String,
) -> Result<UndoResult, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    organizer_service::undo_organization(&conn, &run_id)
}
