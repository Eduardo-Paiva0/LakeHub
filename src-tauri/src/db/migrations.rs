// Criação e evolução automática das tabelas do SQLite na abertura do app.
// Também popula as regras padrão do organizador, configurações iniciais e atalhos básicos de pastas na 1ª execução.
use crate::error::AppError;
use chrono::Utc;
use rusqlite::{params, Connection};
use uuid::Uuid;

pub fn run_migrations(conn: &Connection) -> Result<(), AppError> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            notes TEXT,
            kind TEXT NOT NULL CHECK (kind IN ('once', 'daily', 'weekly')),
            recurrence_days TEXT,
            due_date TEXT,
            scheduled_time TEXT,
            priority INTEGER NOT NULL DEFAULT 1 CHECK (priority IN (0, 1, 2)),
            pomodoro_minutes INTEGER NOT NULL DEFAULT 25,
            pomodoro_completed INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS task_completions (
            task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
            completed_date TEXT NOT NULL,
            completed_at TEXT NOT NULL,
            PRIMARY KEY (task_id, completed_date)
        );

        CREATE TABLE IF NOT EXISTS shortcuts (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            target_type TEXT NOT NULL CHECK (target_type IN ('app', 'folder', 'url')),
            target_path TEXT NOT NULL,
            icon TEXT,
            category TEXT NOT NULL DEFAULT 'Geral',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS launch_modes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            icon TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS launch_mode_items (
            mode_id TEXT NOT NULL REFERENCES launch_modes(id) ON DELETE CASCADE,
            shortcut_id TEXT NOT NULL REFERENCES shortcuts(id) ON DELETE CASCADE,
            sort_order INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (mode_id, shortcut_id)
        );

        CREATE TABLE IF NOT EXISTS managed_folders (
            id TEXT PRIMARY KEY,
            path TEXT NOT NULL UNIQUE,
            label TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            auto_watch INTEGER NOT NULL DEFAULT 0,
            auto_watch_mode TEXT NOT NULL DEFAULT 'suggest' CHECK (auto_watch_mode IN ('suggest', 'apply')),
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS organizer_rules (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            priority INTEGER NOT NULL DEFAULT 100,
            match_type TEXT NOT NULL CHECK (match_type IN ('extensions', 'category', 'age_days')),
            match_value TEXT NOT NULL,
            destination_subfolder TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS organizer_runs (
            id TEXT PRIMARY KEY,
            folder_id TEXT REFERENCES managed_folders(id) ON DELETE SET NULL,
            folder_path TEXT NOT NULL,
            executed_at TEXT NOT NULL,
            files_moved INTEGER NOT NULL DEFAULT 0,
            files_skipped INTEGER NOT NULL DEFAULT 0,
            undone_at TEXT
        );

        CREATE TABLE IF NOT EXISTS organizer_moves (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT NOT NULL REFERENCES organizer_runs(id) ON DELETE CASCADE,
            source_path TEXT NOT NULL,
            dest_path TEXT NOT NULL,
            rule_name TEXT NOT NULL,
            renamed_on_conflict INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS cleaner_runs (
            id TEXT PRIMARY KEY,
            executed_at TEXT NOT NULL,
            categories_json TEXT NOT NULL,
            files_removed INTEGER NOT NULL DEFAULT 0,
            bytes_freed INTEGER NOT NULL DEFAULT 0,
            used_recycle_bin INTEGER NOT NULL DEFAULT 1,
            errors_count INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_task_completions_date ON task_completions(completed_date);
        CREATE INDEX IF NOT EXISTS idx_organizer_moves_run ON organizer_moves(run_id);
        CREATE INDEX IF NOT EXISTS idx_cleaner_runs_date ON cleaner_runs(executed_at DESC);
        ",
    )?;

    ensure_task_board_columns(conn)?;
    seed_defaults(conn)?;
    Ok(())
}

fn ensure_task_board_columns(conn: &Connection) -> Result<(), AppError> {
    let mut stmt = conn.prepare("PRAGMA table_info(tasks)")?;
    let existing: std::collections::HashSet<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .collect();

    if !existing.contains("board_x") {
        conn.execute("ALTER TABLE tasks ADD COLUMN board_x REAL", [])?;
    }
    if !existing.contains("board_y") {
        conn.execute("ALTER TABLE tasks ADD COLUMN board_y REAL", [])?;
    }
    if !existing.contains("board_w") {
        conn.execute("ALTER TABLE tasks ADD COLUMN board_w REAL", [])?;
    }
    if !existing.contains("board_h") {
        conn.execute("ALTER TABLE tasks ADD COLUMN board_h REAL", [])?;
    }
    if !existing.contains("note_color") {
        conn.execute(
            "ALTER TABLE tasks ADD COLUMN note_color TEXT NOT NULL DEFAULT 'paper'",
            [],
        )?;
    }
    if !existing.contains("note_rotation") {
        conn.execute(
            "ALTER TABLE tasks ADD COLUMN note_rotation REAL NOT NULL DEFAULT 0",
            [],
        )?;
    }

    Ok(())
}

fn seed_defaults(conn: &Connection) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();

    let rule_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM organizer_rules", [], |r| r.get(0))?;
    if rule_count == 0 {
        let default_rules = [
            ("Imagens", 1, 10, "category", "images", "Imagens"),
            ("Documentos", 1, 20, "category", "documents", "Documentos"),
            ("Vídeos", 1, 30, "category", "videos", "Vídeos"),
            ("Áudio", 1, 40, "category", "audio", "Áudio"),
            ("Instaladores", 1, 50, "category", "installers", "Instaladores"),
            ("Compactados", 1, 60, "category", "archives", "Compactados"),
            ("Código", 1, 70, "category", "code", "Código"),
            ("Arquivos antigos (+90 dias)", 0, 90, "age_days", "90", "Arquivo/{YYYY}-{MM}"),
        ];

        for (name, enabled, priority, match_type, match_value, dest) in default_rules {
            conn.execute(
                "INSERT INTO organizer_rules (id, name, enabled, priority, match_type, match_value, destination_subfolder, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    Uuid::new_v4().to_string(),
                    name,
                    enabled,
                    priority,
                    match_type,
                    match_value,
                    dest,
                    now
                ],
            )?;
        }
    }

    let settings_defaults = [
        ("theme", "dark"),
        ("theme_config", ""),
        ("pomodoro_minutes", "25"),
        ("old_installers_days", "30"),
        ("old_files_days", "90"),
        ("global_shortcut", "Alt+Space"),
        ("minimize_to_tray", "true"),
        ("user_name", ""),
    ];

    for (key, value) in settings_defaults {
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value) VALUES (?1, ?2)",
            params![key, value],
        )?;
    }

    let initialized_flag: i64 = conn.query_row(
        "SELECT COUNT(*) FROM app_settings WHERE key = 'seeded_shortcuts'",
        [],
        |r| r.get(0),
    )?;
    if initialized_flag == 0 {
        let mut order = 0;
        let candidates = [
            ("Downloads", dirs::download_dir(), "download"),
            ("Documentos", dirs::document_dir(), "file-text"),
            ("Área de Trabalho", dirs::desktop_dir(), "monitor"),
        ];

        for (label, maybe_path, icon) in candidates {
            if let Some(path) = maybe_path {
                if path.exists() {
                    conn.execute(
                        "INSERT INTO shortcuts (id, name, target_type, target_path, icon, category, sort_order, created_at)
                         VALUES (?1, ?2, 'folder', ?3, ?4, 'Pastas', ?5, ?6)",
                        params![
                            Uuid::new_v4().to_string(),
                            label,
                            path.to_string_lossy().to_string(),
                            icon,
                            order,
                            now
                        ],
                    )?;
                    order += 1;
                }
            }
        }

        conn.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('seeded_shortcuts', '1')",
            [],
        )?;
    }

    Ok(())
}
