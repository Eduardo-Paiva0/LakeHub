use organizer_lib::db::{init_db, init_in_memory_db};
use organizer_lib::models::cleaner::{CleanupExecuteRequest, CleanupScanOptions};
use organizer_lib::models::organizer::AddFolderInput;
use organizer_lib::models::settings::UpdateSettingsInput;
use organizer_lib::models::task::{BoardLayoutUpdate, CreateTaskInput};
use organizer_lib::services::{
    cleaner_service, organizer_service, safety, settings_service, task_service,
};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use tempfile::tempdir;

#[test]
fn blocks_critical_windows_paths() {
    assert!(safety::is_protected_system_path(Path::new(r"C:\")));
    assert!(safety::is_protected_system_path(Path::new(r"C:\Windows")));
    assert!(safety::is_protected_system_path(Path::new(
        r"C:\Windows\System32"
    )));
    assert!(safety::is_protected_system_path(Path::new(
        r"C:\Program Files"
    )));
    assert!(safety::is_protected_system_path(Path::new(
        r"C:\Program Files (x86)\App"
    )));
    assert!(safety::is_protected_system_path(Path::new(
        r"C:\ProgramData"
    )));
    assert!(safety::is_protected_system_path(Path::new(
        r"D:\$Recycle.Bin"
    )));
}

#[test]
fn resolves_conflicts_without_overwriting() {
    let dir = tempdir().unwrap();
    let existing = dir.path().join("relatorio.pdf");
    std::fs::write(&existing, b"original").unwrap();

    let mut reserved = HashSet::new();
    let (p1, renamed1) = safety::resolve_non_conflicting_path(&existing, &mut reserved);
    assert!(renamed1);
    assert_eq!(p1.file_name().unwrap(), "relatorio (1).pdf");

    let (p2, renamed2) = safety::resolve_non_conflicting_path(&existing, &mut reserved);
    assert!(renamed2);
    assert_eq!(p2.file_name().unwrap(), "relatorio (2).pdf");
}

#[test]
fn safe_move_never_overwrites() {
    let dir = tempdir().unwrap();
    let src = dir.path().join("a.txt");
    let dst = dir.path().join("b.txt");
    std::fs::write(&src, b"source").unwrap();
    std::fs::write(&dst, b"dest").unwrap();

    let err = safety::safe_move_file(&src, &dst).unwrap_err();
    assert!(err.to_string().contains("sobrescrita"));
    assert_eq!(std::fs::read(&dst).unwrap(), b"dest");
}

#[test]
fn recurring_tasks_complete_per_date() {
    let conn = init_in_memory_db().unwrap();
    let task = task_service::create_task(
        &conn,
        CreateTaskInput {
            title: "Revisar e-mails".to_string(),
            notes: None,
            kind: Some("daily".to_string()),
            recurrence_days: None,
            due_date: None,
            scheduled_time: Some("09:00".to_string()),
            priority: Some(2),
            pomodoro_minutes: Some(25),
            note_color: None,
        },
    )
    .unwrap();

    assert!(task_service::toggle_task_completion(&conn, &task.id, "2026-11-25").unwrap());
    let day1 = task_service::list_tasks_for_date(&conn, "2026-11-25").unwrap();
    let day2 = task_service::list_tasks_for_date(&conn, "2026-11-26").unwrap();

    assert!(day1.iter().find(|t| t.id == task.id).unwrap().completed);
    assert!(!day2.iter().find(|t| t.id == task.id).unwrap().completed);
}

#[test]
fn preview_execute_conflict_and_undo_roundtrip() {
    let conn = init_in_memory_db().unwrap();
    let dir = tempdir().unwrap();

    std::fs::write(dir.path().join("foto.png"), b"img1").unwrap();
    std::fs::write(dir.path().join("contrato.pdf"), b"doc1").unwrap();
    std::fs::write(dir.path().join("baixando.crdownload"), b"partial").unwrap();
    std::fs::create_dir_all(dir.path().join("Imagens")).unwrap();
    std::fs::write(dir.path().join("Imagens").join("foto.png"), b"existing").unwrap();

    let folder = organizer_service::add_managed_folder(
        &conn,
        AddFolderInput {
            path: dir.path().to_string_lossy().to_string(),
            label: Some("Teste".to_string()),
        },
    )
    .unwrap();

    let preview = organizer_service::preview_organization(&conn, &folder.id).unwrap();
    assert_eq!(preview.moves.len(), 2);
    assert_eq!(preview.ignored_count, 1);
    let photo_move = preview
        .moves
        .iter()
        .find(|m| m.file_name == "foto.png")
        .unwrap();
    assert!(photo_move.renamed_on_conflict);
    assert!(photo_move.relative_dest.ends_with("foto (1).png"));

    let exec = organizer_service::execute_organization(&conn, &folder.id).unwrap();
    assert_eq!(exec.files_moved, 2);
    assert!(dir.path().join("Imagens").join("foto (1).png").exists());
    assert_eq!(
        std::fs::read(dir.path().join("Imagens").join("foto.png")).unwrap(),
        b"existing"
    );
    assert!(dir.path().join("Documentos").join("contrato.pdf").exists());
    assert!(dir.path().join("baixando.crdownload").exists());

    let undo = organizer_service::undo_organization(&conn, &exec.run_id).unwrap();
    assert_eq!(undo.files_restored, 2);
    assert!(dir.path().join("foto.png").exists());
    assert!(dir.path().join("contrato.pdf").exists());
    assert!(!dir.path().join("Documentos").exists());
    assert!(dir.path().join("Imagens").join("foto.png").exists());
}

#[test]
fn scans_empty_folders_and_old_files_safely() {
    let conn = init_in_memory_db().unwrap();
    let dir = tempdir().unwrap();
    let empty_sub = dir.path().join("pasta_vazia");
    std::fs::create_dir_all(&empty_sub).unwrap();
    std::fs::write(dir.path().join("setup.msi"), b"installer-bytes").unwrap();

    let scan = cleaner_service::scan_cleanup_targets(
        &conn,
        CleanupScanOptions {
            drive: None,
            extra_folders: Some(vec![dir.path().to_string_lossy().to_string()]),
            old_installers_days: Some(0),
            old_files_days: Some(90),
        },
    )
    .unwrap();

    let installers = scan
        .categories
        .iter()
        .find(|c| c.id == "old_installers")
        .unwrap();
    assert_eq!(installers.file_count, 1);

    let empties = scan
        .categories
        .iter()
        .find(|c| c.id == "empty_folders")
        .unwrap();
    assert_eq!(empties.file_count, 1);

    let mut map = HashMap::new();
    map.insert("old_installers".to_string(), installers.paths.clone());
    map.insert("empty_folders".to_string(), empties.paths.clone());

    let result = cleaner_service::execute_cleanup(
        &conn,
        CleanupExecuteRequest {
            category_ids: vec!["old_installers".to_string(), "empty_folders".to_string()],
            paths_by_category: map,
            permanent: true,
        },
    )
    .unwrap();

    assert_eq!(result.files_removed, 2);
    assert!(!dir.path().join("setup.msi").exists());
    assert!(!empty_sub.exists());

    let last = cleaner_service::get_last_cleanup(&conn).unwrap().unwrap();
    assert_eq!(last.files_removed, 2);
}

#[test]
fn cleanup_blocks_windows_system_paths() {
    let conn = init_in_memory_db().unwrap();
    let mut map = HashMap::new();
    map.insert(
        "custom".to_string(),
        vec![r"C:\Windows\System32\notepad.exe".to_string()],
    );

    let result = cleaner_service::execute_cleanup(
        &conn,
        CleanupExecuteRequest {
            category_ids: vec!["custom".to_string()],
            paths_by_category: map,
            permanent: false,
        },
    )
    .unwrap();

    assert_eq!(result.files_removed, 0);
    assert!(!result.warnings.is_empty());
}

#[test]
fn weekly_routine_listing_and_duplication_works() {
    let conn = init_in_memory_db().unwrap();

    // Monday-only weekly routine
    task_service::create_task(
        &conn,
        CreateTaskInput {
            title: "Planejamento semanal".to_string(),
            notes: None,
            kind: Some("weekly".to_string()),
            recurrence_days: Some(vec![1]),
            due_date: None,
            scheduled_time: Some("08:30".to_string()),
            priority: Some(2),
            pomodoro_minutes: Some(25),
            note_color: None,
        },
    )
    .unwrap();

    // Daily routine (should not be duplicated)
    task_service::create_task(
        &conn,
        CreateTaskInput {
            title: "Leitura técnica".to_string(),
            notes: None,
            kind: Some("daily".to_string()),
            recurrence_days: None,
            due_date: None,
            scheduled_time: Some("20:00".to_string()),
            priority: Some(1),
            pomodoro_minutes: Some(25),
            note_color: None,
        },
    )
    .unwrap();

    // Duplicate Monday (1) -> Wednesday (3)
    let copied = task_service::duplicate_weekday_routine(&conn, 1, 3).unwrap();
    assert_eq!(copied, 1);

    // Repeating same duplication should skip already-existing title+time
    let copied_again = task_service::duplicate_weekday_routine(&conn, 1, 3).unwrap();
    assert_eq!(copied_again, 0);

    let recurring = task_service::list_recurring_tasks(&conn).unwrap();
    assert_eq!(recurring.len(), 3);
    assert!(recurring
        .iter()
        .any(|t| t.title == "Planejamento semanal" && t.recurrence_days == vec![3]));
}

#[test]
fn cleanup_reminder_uses_2gb_threshold() {
    let conn = init_in_memory_db().unwrap();
    let info = cleaner_service::get_cleanup_reminder(&conn, None).unwrap();
    assert_eq!(info.threshold_bytes, 2 * 1024 * 1024 * 1024);
    assert_eq!(info.should_remind, info.reclaimable_bytes >= info.threshold_bytes);
}

#[test]
fn lists_available_storage_partitions() {
    let disks = cleaner_service::list_disks();
    assert!(!disks.is_empty());
    assert!(!disks[0].drive_label.is_empty());
    assert!(!disks[0].mount_point.is_empty());
}

#[test]
fn post_it_board_positions_and_colors_persist() {
    let conn = init_in_memory_db().unwrap();
    let task = task_service::create_task(
        &conn,
        CreateTaskInput {
            title: "Revisar quadro".to_string(),
            notes: Some("Organizar post-its do dia".to_string()),
            kind: Some("daily".to_string()),
            recurrence_days: None,
            due_date: None,
            scheduled_time: Some("10:00".to_string()),
            priority: Some(2),
            pomodoro_minutes: Some(25),
            note_color: Some("amber".to_string()),
        },
    )
    .unwrap();

    assert_eq!(task.note_color, "amber");

    task_service::update_task_board_layout(
        &conn,
        BoardLayoutUpdate {
            id: task.id.clone(),
            board_x: 144.0,
            board_y: 88.5,
            board_w: Some(280.0),
            board_h: Some(210.0),
            note_color: Some("sage".to_string()),
        },
    )
    .unwrap();

    let fetched = task_service::list_tasks_for_date(&conn, "2026-11-27").unwrap();
    let item = fetched.iter().find(|t| t.id == task.id).unwrap();
    assert_eq!(item.board_x, Some(144.0));
    assert_eq!(item.board_y, Some(88.5));
    assert_eq!(item.board_w, Some(280.0));
    assert_eq!(item.board_h, Some(210.0));
    assert_eq!(item.note_color, "sage");
}

#[test]
fn custom_theme_config_persists_across_reopen() {
    let dir = tempdir().unwrap();
    let db_path = dir.path().join("hub.db");
    let custom_json = r##"{"presetId":"custom","tokens":{"bgApp":"#12101A","bgSurface":"#1C1929","textPrimary":"#ECE8F5","textMuted":"#9D96B2","accent":"#3B82F6","accentHover":"#5B98F8","glassOpacity":0.64,"glassBlur":14,"radiusPanel":14,"radiusControl":9,"performanceMode":false,"grainOpacity":0.024,"displayFont":"compacta","bodyFont":"aktiv","noteFont":"feltpen","isDark":true}}"##;

    {
        let conn = init_db(&db_path).unwrap();
        let updated = settings_service::update_settings(
            &conn,
            UpdateSettingsInput {
                theme: Some("dark".to_string()),
                theme_config: Some(custom_json.to_string()),
                pomodoro_minutes: None,
                old_installers_days: None,
                old_files_days: None,
                global_shortcut: None,
                minimize_to_tray: None,
                user_name: None,
            },
        )
        .unwrap();
        assert_eq!(updated.theme_config.as_deref(), Some(custom_json));
    }

    // Reopen the database file cleanly to verify full persistence across app restarts
    let reopened = init_db(&db_path).unwrap();
    let loaded = settings_service::get_settings(&reopened).unwrap();
    assert_eq!(loaded.theme_config.as_deref(), Some(custom_json));
}
