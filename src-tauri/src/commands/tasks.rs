// Comandos Tauri expostos ao frontend para tarefas, post-its e rotina semanal (delegam para task_service).
use crate::db::DbState;
use crate::error::AppError;
use crate::models::task::{BoardLayoutUpdate, CreateTaskInput, Task, UpdateTaskInput};
use crate::services::task_service;
use tauri::State;

#[tauri::command]
pub fn list_tasks_for_date(state: State<'_, DbState>, date: String) -> Result<Vec<Task>, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::list_tasks_for_date(&conn, &date)
}

#[tauri::command]
pub fn create_task(state: State<'_, DbState>, input: CreateTaskInput) -> Result<Task, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::create_task(&conn, input)
}

#[tauri::command]
pub fn update_task(
    state: State<'_, DbState>,
    id: String,
    input: UpdateTaskInput,
) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::update_task(&conn, &id, input)
}

#[tauri::command]
pub fn toggle_task_completion(
    state: State<'_, DbState>,
    id: String,
    date: String,
) -> Result<bool, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::toggle_task_completion(&conn, &id, &date)
}

#[tauri::command]
pub fn delete_task(state: State<'_, DbState>, id: String) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::delete_task(&conn, &id)
}

#[tauri::command]
pub fn increment_task_pomodoro(state: State<'_, DbState>, id: String) -> Result<i32, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::increment_task_pomodoro(&conn, &id)
}

#[tauri::command]
pub fn list_recurring_tasks(state: State<'_, DbState>) -> Result<Vec<Task>, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::list_recurring_tasks(&conn)
}

#[tauri::command]
pub fn duplicate_weekday_routine(
    state: State<'_, DbState>,
    from_weekday: u8,
    to_weekday: u8,
) -> Result<usize, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::duplicate_weekday_routine(&conn, from_weekday, to_weekday)
}

#[tauri::command]
pub fn update_task_board_layout(
    state: State<'_, DbState>,
    update: BoardLayoutUpdate,
) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::update_task_board_layout(&conn, update)
}

#[tauri::command]
pub fn batch_update_board_positions(
    state: State<'_, DbState>,
    updates: Vec<BoardLayoutUpdate>,
) -> Result<(), AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    task_service::batch_update_board_positions(&conn, updates)
}
