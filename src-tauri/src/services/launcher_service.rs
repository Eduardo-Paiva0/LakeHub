// Gerencia os atalhos (programas, pastas e sites), abre destinos nativamente no Windows
// e carrega as imagens de logo colocadas pelo usuário na pasta `app-logos/`.
use crate::error::AppError;
use crate::models::launcher::{CustomAppLogo, Shortcut, UpsertShortcutInput};
use chrono::Utc;
use rusqlite::{params, Connection};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use uuid::Uuid;

pub fn list_shortcuts(conn: &Connection) -> Result<Vec<Shortcut>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, target_type, target_path, icon, category, sort_order, created_at
         FROM shortcuts
         ORDER BY sort_order ASC, name COLLATE NOCASE ASC",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(Shortcut {
            id: row.get(0)?,
            name: row.get(1)?,
            target_type: row.get(2)?,
            target_path: row.get(3)?,
            icon: row.get(4)?,
            category: row.get(5)?,
            sort_order: row.get(6)?,
            created_at: row.get(7)?,
        })
    })?;

    let mut items = Vec::new();
    for r in rows {
        items.push(r?);
    }
    Ok(items)
}

pub fn upsert_shortcut(conn: &Connection, input: UpsertShortcutInput) -> Result<Shortcut, AppError> {
    let name = input.name.trim().to_string();
    let target_path = input.target_path.trim().to_string();
    if name.is_empty() || target_path.is_empty() {
        return Err(AppError::InvalidInput(
            "Nome e destino do atalho são obrigatórios.".to_string(),
        ));
    }

    if !matches!(input.target_type.as_str(), "app" | "folder" | "url") {
        return Err(AppError::InvalidInput(format!(
            "Tipo de atalho inválido: {}",
            input.target_type
        )));
    }

    let normalized_target = if input.target_type == "url"
        && !target_path.starts_with("http://")
        && !target_path.starts_with("https://")
    {
        format!("https://{}", target_path)
    } else {
        target_path
    };

    let category = input
        .category
        .map(|c| c.trim().to_string())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| "Geral".to_string());

    let sort_order = input.sort_order.unwrap_or(0);
    let now = Utc::now().to_rfc3339();

    if let Some(id) = input.id {
        conn.execute(
            "UPDATE shortcuts
             SET name = ?1, target_type = ?2, target_path = ?3, icon = ?4, category = ?5, sort_order = ?6
             WHERE id = ?7",
            params![
                name,
                input.target_type,
                normalized_target,
                input.icon,
                category,
                sort_order,
                id
            ],
        )?;

        Ok(Shortcut {
            id,
            name,
            target_type: input.target_type,
            target_path: normalized_target,
            icon: input.icon,
            category,
            sort_order,
            created_at: now,
        })
    } else {
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO shortcuts (id, name, target_type, target_path, icon, category, sort_order, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                name,
                input.target_type,
                normalized_target,
                input.icon,
                category,
                sort_order,
                now
            ],
        )?;

        Ok(Shortcut {
            id,
            name,
            target_type: input.target_type,
            target_path: normalized_target,
            icon: input.icon,
            category,
            sort_order,
            created_at: now,
        })
    }
}

pub fn delete_shortcut(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM shortcuts WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn open_shortcut(conn: &Connection, id: &str) -> Result<(), AppError> {
    let (target_type, target_path): (String, String) = conn.query_row(
        "SELECT target_type, target_path FROM shortcuts WHERE id = ?1",
        params![id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;

    if target_type != "url" && !Path::new(&target_path).exists() {
        return Err(AppError::NotFound(format!(
            "Destino não encontrado no disco: {}",
            target_path
        )));
    }

    open_target_native(&target_path)
}

#[cfg(target_os = "windows")]
pub fn open_target_native(target: &str) -> Result<(), AppError> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    std::process::Command::new("cmd")
        .args(["/C", "start", "", target])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| AppError::Other(format!("Não foi possível abrir '{}': {}", target, e)))?;

    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn open_target_native(target: &str) -> Result<(), AppError> {
    std::process::Command::new("xdg-open")
        .arg(target)
        .spawn()
        .map_err(|e| AppError::Other(format!("Não foi possível abrir '{}': {}", target, e)))?;
    Ok(())
}

/// Resolves the primary user-editable `app-logos` directory.
/// Prefers a local `app-logos/` folder next to the workspace/exe if present,
/// otherwise ensures `%APPDATA%/com.lakehub.app/app-logos/`.
pub fn resolve_logos_directory(app_data_dir: &Path) -> PathBuf {
    // 1. Check current working directory and parent (dev mode runs inside src-tauri or project root)
    if let Ok(cwd) = std::env::current_dir() {
        for base in [Some(cwd.as_path()), cwd.parent()] {
            if let Some(dir) = base {
                let candidate = dir.join("app-logos");
                if candidate.is_dir() {
                    return candidate;
                }
            }
        }
    }

    // 2. Check next to the executable (portable .exe mode)
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let candidate = exe_dir.join("app-logos");
            if candidate.is_dir() {
                return candidate;
            }
        }
    }

    // 3. Fallback to AppData directory (installed .exe mode)
    let fallback = app_data_dir.join("app-logos");
    let _ = std::fs::create_dir_all(&fallback);
    fallback
}

/// Lists custom logo images dropped by the user into `app-logos/` as base64 data URLs.
pub fn list_custom_app_logos(app_data_dir: &Path) -> Vec<CustomAppLogo> {
    const MAX_LOGO_BYTES: u64 = 2 * 1024 * 1024;
    let mut dirs_to_scan = Vec::new();
    let primary = resolve_logos_directory(app_data_dir);
    dirs_to_scan.push(primary.clone());

    let app_data_logos = app_data_dir.join("app-logos");
    if app_data_logos != primary && app_data_logos.is_dir() {
        dirs_to_scan.push(app_data_logos);
    }

    let mut seen_keys = HashSet::new();
    let mut logos = Vec::new();

    for dir in dirs_to_scan {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            let Some(mime) = (match ext.as_str() {
                "png" => Some("image/png"),
                "svg" => Some("image/svg+xml"),
                "webp" => Some("image/webp"),
                "jpg" | "jpeg" => Some("image/jpeg"),
                "ico" => Some("image/x-icon"),
                _ => None,
            }) else {
                continue;
            };

            let Ok(meta) = entry.metadata() else { continue };
            if meta.len() == 0 || meta.len() > MAX_LOGO_BYTES {
                continue;
            }

            let Some(stem) = path.file_stem().map(|s| s.to_string_lossy().to_string()) else {
                continue;
            };
            let key = stem.trim().to_ascii_lowercase();
            if key.is_empty() || !seen_keys.insert(key.clone()) {
                continue;
            }

            let Ok(bytes) = std::fs::read(&path) else {
                continue;
            };
            let file_name = entry.file_name().to_string_lossy().to_string();
            let b64 = encode_base64(&bytes);
            logos.push(CustomAppLogo {
                key,
                label: stem,
                file_name,
                data_url: format!("data:{};base64,{}", mime, b64),
            });
        }
    }

    logos.sort_by(|a, b| a.key.cmp(&b.key));
    logos
}

pub fn open_logos_folder(app_data_dir: &Path) -> Result<String, AppError> {
    let dir = resolve_logos_directory(app_data_dir);
    std::fs::create_dir_all(&dir)?;
    let path_str = dir.to_string_lossy().to_string();
    open_target_native(&path_str)?;
    Ok(path_str)
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}
