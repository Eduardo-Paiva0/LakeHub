// Comandos Tauri da Limpeza Segura, status do disco C: e lembrete automático de 2 GB.
use crate::db::DbState;
use crate::error::AppError;
use crate::models::cleaner::{
    CleanupExecuteRequest, CleanupExecuteResult, CleanupReminderInfo, CleanupScanOptions,
    CleanupScanResult, DiskStatus, LastCleanupInfo,
};
use crate::services::cleaner_service;
use tauri::State;

#[tauri::command]
pub fn scan_cleanup_targets(
    state: State<'_, DbState>,
    options: Option<CleanupScanOptions>,
) -> Result<CleanupScanResult, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    let opts = options.unwrap_or(CleanupScanOptions {
        drive: None,
        extra_folders: None,
        old_installers_days: None,
        old_files_days: None,
    });
    cleaner_service::scan_cleanup_targets(&conn, opts)
}

#[tauri::command]
pub fn execute_cleanup(
    state: State<'_, DbState>,
    request: CleanupExecuteRequest,
) -> Result<CleanupExecuteResult, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    cleaner_service::execute_cleanup(&conn, request)
}

#[tauri::command]
pub fn list_disks() -> Vec<DiskStatus> {
    cleaner_service::list_disks()
}

#[tauri::command]
pub fn get_disk_status() -> DiskStatus {
    cleaner_service::get_disk_status()
}

#[tauri::command]
pub fn get_last_cleanup(state: State<'_, DbState>) -> Result<Option<LastCleanupInfo>, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    cleaner_service::get_last_cleanup(&conn)
}

#[tauri::command]
pub fn get_cleanup_reminder(
    state: State<'_, DbState>,
    drive: Option<String>,
) -> Result<CleanupReminderInfo, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    cleaner_service::get_cleanup_reminder(&conn, drive.as_deref())
}
