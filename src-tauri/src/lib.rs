// Ponto central do backend em Rust (Tauri v2).
// Inicializa o banco SQLite local na pasta de dados do app e registra todos os comandos
// que o frontend React pode invocar via `invoke(...)`.
pub mod commands;
pub mod db;
pub mod error;
pub mod models;
pub mod services;

use db::DbState;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Banco salvo em %APPDATA%\com.lakehub.app\hub.db
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            let db_path = app_data_dir.join("hub.db");

            // Se existir banco da versão antiga ("com.organizer.hub"), copia automaticamente para não perder dados
            if !db_path.exists() {
                if let Some(parent) = app_data_dir.parent() {
                    let legacy_db = parent.join("com.organizer.hub").join("hub.db");
                    if legacy_db.exists() {
                        let _ = std::fs::create_dir_all(&app_data_dir);
                        let _ = std::fs::copy(&legacy_db, &db_path);
                    }
                }
            }

            let conn = db::init_db(&db_path).expect("failed to initialize sqlite database");
            app.manage(DbState(Mutex::new(conn)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Tasks & Weekly Routine
            commands::tasks::list_tasks_for_date,
            commands::tasks::create_task,
            commands::tasks::update_task,
            commands::tasks::toggle_task_completion,
            commands::tasks::delete_task,
            commands::tasks::increment_task_pomodoro,
            commands::tasks::list_recurring_tasks,
            commands::tasks::duplicate_weekday_routine,
            commands::tasks::update_task_board_layout,
            commands::tasks::batch_update_board_positions,
            // Launcher
            commands::launcher::list_shortcuts,
            commands::launcher::upsert_shortcut,
            commands::launcher::delete_shortcut,
            commands::launcher::open_shortcut,
            commands::launcher::list_custom_app_logos,
            commands::launcher::open_logos_folder,
            // Organizer
            commands::organizer::list_managed_folders,
            commands::organizer::add_managed_folder,
            commands::organizer::remove_managed_folder,
            commands::organizer::list_organizer_rules,
            commands::organizer::upsert_organizer_rule,
            commands::organizer::delete_organizer_rule,
            commands::organizer::preview_organization,
            commands::organizer::execute_organization,
            commands::organizer::list_organizer_history,
            commands::organizer::undo_organization,
            // Cleaner
            commands::cleaner::scan_cleanup_targets,
            commands::cleaner::execute_cleanup,
            commands::cleaner::list_disks,
            commands::cleaner::get_disk_status,
            commands::cleaner::get_last_cleanup,
            commands::cleaner::get_cleanup_reminder,
            // System & Settings
            commands::system::get_settings,
            commands::system::update_settings,
            commands::system::get_suggested_folders,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LakeHub application");
}
