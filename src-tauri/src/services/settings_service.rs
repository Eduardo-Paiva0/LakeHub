// Leitura e salvamento de preferências e tema personalizado na tabela chave-valor `app_settings`.
use crate::error::AppError;
use crate::models::settings::{AppSettings, UpdateSettingsInput};
use rusqlite::{params, Connection};
use std::collections::HashMap;

pub fn get_settings(conn: &Connection) -> Result<AppSettings, AppError> {
    let mut stmt = conn.prepare("SELECT key, value FROM app_settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;

    let mut map = HashMap::new();
    for r in rows {
        let (k, v) = r?;
        map.insert(k, v);
    }

    let theme_config = map
        .get("theme_config")
        .cloned()
        .filter(|s| !s.trim().is_empty());

    Ok(AppSettings {
        theme: map
            .get("theme")
            .cloned()
            .unwrap_or_else(|| "dark".to_string()),
        theme_config,
        pomodoro_minutes: map
            .get("pomodoro_minutes")
            .and_then(|v| v.parse().ok())
            .unwrap_or(25),
        old_installers_days: map
            .get("old_installers_days")
            .and_then(|v| v.parse().ok())
            .unwrap_or(30),
        old_files_days: map
            .get("old_files_days")
            .and_then(|v| v.parse().ok())
            .unwrap_or(90),
        global_shortcut: map
            .get("global_shortcut")
            .cloned()
            .unwrap_or_else(|| "Alt+Space".to_string()),
        minimize_to_tray: map
            .get("minimize_to_tray")
            .map(|v| v == "true")
            .unwrap_or(true),
        user_name: map.get("user_name").cloned().unwrap_or_default(),
    })
}

pub fn update_settings(
    conn: &Connection,
    input: UpdateSettingsInput,
) -> Result<AppSettings, AppError> {
    if let Some(theme) = input.theme {
        if !matches!(theme.as_str(), "system" | "dark" | "light") {
            return Err(AppError::InvalidInput(format!("Tema inválido: {}", theme)));
        }
        set_kv(conn, "theme", &theme)?;
    }
    if let Some(theme_config) = input.theme_config {
        // Validate JSON when non-empty
        if !theme_config.trim().is_empty() {
            serde_json::from_str::<serde_json::Value>(&theme_config).map_err(|_| {
                AppError::InvalidInput("Configuração de tema JSON inválida.".to_string())
            })?;
        }
        set_kv(conn, "theme_config", theme_config.trim())?;
    }
    if let Some(mins) = input.pomodoro_minutes {
        set_kv(conn, "pomodoro_minutes", &mins.clamp(5, 120).to_string())?;
    }
    if let Some(days) = input.old_installers_days {
        set_kv(conn, "old_installers_days", &days.clamp(1, 3650).to_string())?;
    }
    if let Some(days) = input.old_files_days {
        set_kv(conn, "old_files_days", &days.clamp(1, 3650).to_string())?;
    }
    if let Some(shortcut) = input.global_shortcut {
        set_kv(conn, "global_shortcut", shortcut.trim())?;
    }
    if let Some(tray) = input.minimize_to_tray {
        set_kv(conn, "minimize_to_tray", if tray { "true" } else { "false" })?;
    }
    if let Some(name) = input.user_name {
        set_kv(conn, "user_name", name.trim())?;
    }

    // Flush WAL frames into the main database file so theme & preference saves are immediately durable
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(PASSIVE);");

    get_settings(conn)
}

fn set_kv(conn: &Connection, key: &str, value: &str) -> Result<(), AppError> {
    conn.execute(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?1, ?2)",
        params![key, value],
    )?;
    Ok(())
}
