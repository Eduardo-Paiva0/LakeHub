// Motor do Organizador Inteligente de Pastas.
// Fluxo seguro: 1) Simulação somente-leitura (preview) -> 2) Movimentação sem sobrescrita gravando histórico -> 3) Desfazer (Undo).
use crate::error::AppError;
use crate::models::organizer::{
    AddFolderInput, ExecuteResult, ManagedFolder, OrganizerRule, OrganizerRun, PreviewMove,
    PreviewResult, UndoResult, UpsertRuleInput,
};
use crate::services::safety;
use chrono::{DateTime, Local, Utc};
use rusqlite::{params, Connection};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use uuid::Uuid;

fn category_extensions(category: &str) -> &'static [&'static str] {
    match category {
        "images" => &[
            "jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "ico", "heic", "tiff", "raw",
            "avif",
        ],
        "documents" => &[
            "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "rtf", "odt", "ods",
            "csv", "epub",
        ],
        "videos" => &["mp4", "mkv", "avi", "mov", "wmv", "webm", "flv", "m4v"],
        "audio" => &["mp3", "wav", "flac", "aac", "ogg", "m4a", "wma", "opus"],
        "installers" => &["exe", "msi", "msix", "appx", "dmg", "pkg", "deb", "cab"],
        "archives" => &["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso"],
        "code" => &[
            "rs", "ts", "tsx", "js", "jsx", "py", "java", "c", "cpp", "h", "hpp", "cs", "go",
            "html", "css", "scss", "json", "yaml", "yml", "toml", "xml", "sql", "sh", "ps1",
        ],
        _ => &[],
    }
}

/// Files that should NEVER be touched by automatic organization (active downloads, OS metadata).
fn is_ignored_filename(name_lower: &str) -> bool {
    name_lower.starts_with('.')
        || name_lower == "desktop.ini"
        || name_lower == "thumbs.db"
        || name_lower.ends_with(".tmp")
        || name_lower.ends_with(".crdownload")
        || name_lower.ends_with(".part")
        || name_lower.ends_with(".download")
        || name_lower.ends_with(".opdownload")
        || name_lower.ends_with(".lnk")
}

pub fn list_managed_folders(conn: &Connection) -> Result<Vec<ManagedFolder>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, path, label, enabled, auto_watch, auto_watch_mode, created_at
         FROM managed_folders
         ORDER BY created_at ASC",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(ManagedFolder {
            id: row.get(0)?,
            path: row.get(1)?,
            label: row.get(2)?,
            enabled: row.get::<_, i32>(3)? != 0,
            auto_watch: row.get::<_, i32>(4)? != 0,
            auto_watch_mode: row.get(5)?,
            created_at: row.get(6)?,
        })
    })?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn add_managed_folder(
    conn: &Connection,
    input: AddFolderInput,
) -> Result<ManagedFolder, AppError> {
    let raw_path = PathBuf::from(input.path.trim());
    let validated = safety::validate_user_folder(&raw_path)?;
    let path_str = validated.to_string_lossy().to_string();

    let label = input
        .label
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            validated
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| path_str.clone())
        });

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO managed_folders (id, path, label, enabled, auto_watch, auto_watch_mode, created_at)
         VALUES (?1, ?2, ?3, 1, 0, 'suggest', ?4)",
        params![id, path_str, label, now],
    )
    .map_err(|e| match e {
        rusqlite::Error::SqliteFailure(err, _)
            if err.code == rusqlite::ErrorCode::ConstraintViolation =>
        {
            AppError::InvalidInput("Esta pasta já está cadastrada no organizador.".to_string())
        }
        other => AppError::Db(other),
    })?;

    Ok(ManagedFolder {
        id,
        path: path_str,
        label,
        enabled: true,
        auto_watch: false,
        auto_watch_mode: "suggest".to_string(),
        created_at: now,
    })
}

pub fn remove_managed_folder(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM managed_folders WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn list_rules(conn: &Connection) -> Result<Vec<OrganizerRule>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, name, enabled, priority, match_type, match_value, destination_subfolder, created_at
         FROM organizer_rules
         ORDER BY priority ASC, name COLLATE NOCASE ASC",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(OrganizerRule {
            id: row.get(0)?,
            name: row.get(1)?,
            enabled: row.get::<_, i32>(2)? != 0,
            priority: row.get(3)?,
            match_type: row.get(4)?,
            match_value: row.get(5)?,
            destination_subfolder: row.get(6)?,
            created_at: row.get(7)?,
        })
    })?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn upsert_rule(conn: &Connection, input: UpsertRuleInput) -> Result<OrganizerRule, AppError> {
    let name = input.name.trim().to_string();
    let match_value = input.match_value.trim().to_string();
    let dest = sanitize_relative_subfolder(&input.destination_subfolder)?;

    if name.is_empty() || match_value.is_empty() {
        return Err(AppError::InvalidInput(
            "Nome, critério e subpasta de destino são obrigatórios.".to_string(),
        ));
    }

    if !matches!(input.match_type.as_str(), "category" | "extensions" | "age_days") {
        return Err(AppError::InvalidInput(format!(
            "Tipo de regra inválido: {}",
            input.match_type
        )));
    }

    let enabled = input.enabled.unwrap_or(true);
    let priority = input.priority.unwrap_or(50);
    let now = Utc::now().to_rfc3339();

    if let Some(id) = input.id {
        conn.execute(
            "UPDATE organizer_rules
             SET name = ?1, enabled = ?2, priority = ?3, match_type = ?4, match_value = ?5, destination_subfolder = ?6
             WHERE id = ?7",
            params![name, enabled as i32, priority, input.match_type, match_value, dest, id],
        )?;
        Ok(OrganizerRule {
            id,
            name,
            enabled,
            priority,
            match_type: input.match_type,
            match_value,
            destination_subfolder: dest,
            created_at: now,
        })
    } else {
        let id = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO organizer_rules (id, name, enabled, priority, match_type, match_value, destination_subfolder, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, name, enabled as i32, priority, input.match_type, match_value, dest, now],
        )?;
        Ok(OrganizerRule {
            id,
            name,
            enabled,
            priority,
            match_type: input.match_type,
            match_value,
            destination_subfolder: dest,
            created_at: now,
        })
    }
}

pub fn delete_rule(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM organizer_rules WHERE id = ?1", params![id])?;
    Ok(())
}

fn sanitize_relative_subfolder(raw: &str) -> Result<String, AppError> {
    let cleaned = raw.trim().replace('\\', "/");
    if cleaned.is_empty() {
        return Err(AppError::InvalidInput(
            "A subpasta de destino não pode estar vazia.".to_string(),
        ));
    }
    if cleaned.starts_with('/') || cleaned.contains("..") || cleaned.contains(':') {
        return Err(AppError::Safety(
            "A subpasta de destino deve ser um caminho relativo dentro da pasta gerenciada."
                .to_string(),
        ));
    }
    Ok(cleaned)
}

fn match_rule<'a>(
    file_path: &Path,
    metadata: &std::fs::Metadata,
    rules: &'a [OrganizerRule],
) -> Option<&'a OrganizerRule> {
    let ext_lower = file_path
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();

    let age_days: u64 = metadata
        .modified()
        .ok()
        .and_then(|m| m.elapsed().ok())
        .map(|d| d.as_secs() / 86_400)
        .unwrap_or(0);

    for rule in rules.iter().filter(|r| r.enabled) {
        match rule.match_type.as_str() {
            "category" => {
                if !ext_lower.is_empty()
                    && category_extensions(&rule.match_value).contains(&ext_lower.as_str())
                {
                    return Some(rule);
                }
            }
            "extensions" => {
                if !ext_lower.is_empty() {
                    let matched = rule
                        .match_value
                        .split(',')
                        .map(|s| s.trim().trim_start_matches('.').to_ascii_lowercase())
                        .any(|e| !e.is_empty() && e == ext_lower);
                    if matched {
                        return Some(rule);
                    }
                }
            }
            "age_days" => {
                if let Ok(min_days) = rule.match_value.trim().parse::<u64>() {
                    if age_days >= min_days {
                        return Some(rule);
                    }
                }
            }
            _ => {}
        }
    }
    None
}

fn render_destination_subfolder(template: &str, metadata: &std::fs::Metadata) -> PathBuf {
    let dt: DateTime<Local> = metadata
        .modified()
        .map(DateTime::<Local>::from)
        .unwrap_or_else(|_| Local::now());

    let expanded = template
        .replace("{YYYY}", &dt.format("%Y").to_string())
        .replace("{MM}", &dt.format("%m").to_string())
        .replace("{DD}", &dt.format("%d").to_string());

    let mut path = PathBuf::new();
    for segment in expanded.split(['/', '\\']) {
        let trimmed = segment.trim();
        if !trimmed.is_empty() && trimmed != "." && trimmed != ".." {
            path.push(trimmed);
        }
    }
    path
}

fn get_managed_folder_by_id(conn: &Connection, folder_id: &str) -> Result<ManagedFolder, AppError> {
    conn.query_row(
        "SELECT id, path, label, enabled, auto_watch, auto_watch_mode, created_at
         FROM managed_folders WHERE id = ?1",
        params![folder_id],
        |row| {
            Ok(ManagedFolder {
                id: row.get(0)?,
                path: row.get(1)?,
                label: row.get(2)?,
                enabled: row.get::<_, i32>(3)? != 0,
                auto_watch: row.get::<_, i32>(4)? != 0,
                auto_watch_mode: row.get(5)?,
                created_at: row.get(6)?,
            })
        },
    )
    .map_err(|_| AppError::NotFound(format!("Pasta gerenciada não encontrada: {}", folder_id)))
}

/// Pure read-only simulation of organizing a managed folder.
pub fn preview_organization(conn: &Connection, folder_id: &str) -> Result<PreviewResult, AppError> {
    let folder = get_managed_folder_by_id(conn, folder_id)?;
    let root = safety::validate_user_folder(Path::new(&folder.path))?;
    let rules = list_rules(conn)?;

    let mut moves = Vec::new();
    let mut reserved = HashSet::new();
    let mut total_scanned = 0usize;
    let mut ignored_count = 0usize;

    let entries = std::fs::read_dir(&root)?;
    let mut file_entries: Vec<PathBuf> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.is_file())
        .collect();
    file_entries.sort();

    for path in file_entries {
        total_scanned += 1;
        let file_name = match path.file_name().map(|n| n.to_string_lossy().to_string()) {
            Some(n) => n,
            None => continue,
        };

        if is_ignored_filename(&file_name.to_ascii_lowercase()) {
            ignored_count += 1;
            continue;
        }

        let metadata = match std::fs::metadata(&path) {
            Ok(m) => m,
            Err(_) => {
                ignored_count += 1;
                continue;
            }
        };

        if let Some(rule) = match_rule(&path, &metadata, &rules) {
            let sub = render_destination_subfolder(&rule.destination_subfolder, &metadata);
            let desired_dest = root.join(&sub).join(&file_name);
            let (resolved_dest, renamed) =
                safety::resolve_non_conflicting_path(&desired_dest, &mut reserved);

            let relative_dest = resolved_dest
                .strip_prefix(&root)
                .unwrap_or(&resolved_dest)
                .to_string_lossy()
                .to_string();

            moves.push(PreviewMove {
                file_name,
                source_path: path.to_string_lossy().to_string(),
                dest_path: resolved_dest.to_string_lossy().to_string(),
                relative_dest,
                rule_name: rule.name.clone(),
                file_size: metadata.len(),
                renamed_on_conflict: renamed,
            });
        }
    }

    Ok(PreviewResult {
        folder_id: folder.id,
        folder_path: folder.path,
        total_scanned,
        moves,
        ignored_count,
    })
}

/// Executes organization safely (never overwrites) and records every move for Undo.
pub fn execute_organization(conn: &Connection, folder_id: &str) -> Result<ExecuteResult, AppError> {
    let preview = preview_organization(conn, folder_id)?;
    if preview.moves.is_empty() {
        return Ok(ExecuteResult {
            run_id: String::new(),
            folder_path: preview.folder_path,
            files_moved: 0,
            files_skipped: 0,
            warnings: vec!["Nenhum arquivo corresponde às regras ativas nesta pasta.".to_string()],
        });
    }

    let run_id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();

    conn.execute(
        "INSERT INTO organizer_runs (id, folder_id, folder_path, executed_at, files_moved, files_skipped)
         VALUES (?1, ?2, ?3, ?4, 0, 0)",
        params![run_id, folder_id, preview.folder_path, now],
    )?;

    let mut files_moved = 0usize;
    let mut files_skipped = 0usize;
    let mut warnings = Vec::new();
    let mut live_reserved = HashSet::new();

    for mv in preview.moves {
        let src = PathBuf::from(&mv.source_path);
        let desired_dst = PathBuf::from(&mv.dest_path);
        // Re-check conflict live right before moving to guarantee zero overwrite
        let (final_dst, renamed_live) =
            safety::resolve_non_conflicting_path(&desired_dst, &mut live_reserved);
        let renamed_flag = mv.renamed_on_conflict || renamed_live;

        match safety::safe_move_file(&src, &final_dst) {
            Ok(()) => {
                conn.execute(
                    "INSERT INTO organizer_moves (run_id, source_path, dest_path, rule_name, renamed_on_conflict)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![
                        run_id,
                        mv.source_path,
                        final_dst.to_string_lossy().to_string(),
                        mv.rule_name,
                        renamed_flag as i32
                    ],
                )?;
                files_moved += 1;
            }
            Err(e) => {
                files_skipped += 1;
                warnings.push(format!("Ignorado '{}': {}", mv.file_name, e));
            }
        }
    }

    conn.execute(
        "UPDATE organizer_runs SET files_moved = ?1, files_skipped = ?2 WHERE id = ?3",
        params![files_moved as i32, files_skipped as i32, run_id],
    )?;

    Ok(ExecuteResult {
        run_id,
        folder_path: preview.folder_path,
        files_moved,
        files_skipped,
        warnings,
    })
}

pub fn list_organizer_history(conn: &Connection) -> Result<Vec<OrganizerRun>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT id, folder_id, folder_path, executed_at, files_moved, files_skipped, undone_at
         FROM organizer_runs
         ORDER BY executed_at DESC
         LIMIT 25",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(OrganizerRun {
            id: row.get(0)?,
            folder_id: row.get(1)?,
            folder_path: row.get(2)?,
            executed_at: row.get(3)?,
            files_moved: row.get(4)?,
            files_skipped: row.get(5)?,
            undone_at: row.get(6)?,
        })
    })?;

    let mut runs = Vec::new();
    for r in rows {
        runs.push(r?);
    }
    Ok(runs)
}

/// Reverts a previous organization run safely without overwriting anything.
pub fn undo_organization(conn: &Connection, run_id: &str) -> Result<UndoResult, AppError> {
    let (folder_path, undone_at): (String, Option<String>) = conn
        .query_row(
            "SELECT folder_path, undone_at FROM organizer_runs WHERE id = ?1",
            params![run_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| AppError::NotFound(format!("Execução não encontrada: {}", run_id)))?;

    if undone_at.is_some() {
        return Err(AppError::InvalidInput(
            "Esta organização já foi desfeita anteriormente.".to_string(),
        ));
    }

    let mut stmt = conn.prepare(
        "SELECT source_path, dest_path FROM organizer_moves WHERE run_id = ?1 ORDER BY id DESC",
    )?;
    let moves: Vec<(String, String)> = stmt
        .query_map(params![run_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;

    let root = PathBuf::from(&folder_path);
    let mut files_restored = 0usize;
    let mut files_missing = 0usize;
    let mut warnings = Vec::new();
    let mut reserved = HashSet::new();
    let mut touched_dirs = HashSet::new();

    for (orig_src_str, moved_dst_str) in moves {
        let current_location = PathBuf::from(&moved_dst_str);
        let original_location = PathBuf::from(&orig_src_str);

        if !current_location.exists() {
            files_missing += 1;
            warnings.push(format!(
                "Arquivo não encontrado no destino atual: {}",
                current_location.display()
            ));
            continue;
        }

        if let Some(parent) = current_location.parent() {
            touched_dirs.insert(parent.to_path_buf());
        }

        let (restore_target, renamed) =
            safety::resolve_non_conflicting_path(&original_location, &mut reserved);

        match safety::safe_move_file(&current_location, &restore_target) {
            Ok(()) => {
                files_restored += 1;
                if renamed {
                    warnings.push(format!(
                        "Restaurado com novo nome para evitar sobrescrita: {}",
                        restore_target.display()
                    ));
                }
            }
            Err(e) => {
                warnings.push(format!(
                    "Falha ao restaurar '{}': {}",
                    current_location.display(),
                    e
                ));
            }
        }
    }

    // Remove empty subfolders created inside the managed folder (deepest first)
    let mut dirs_to_prune: Vec<PathBuf> = touched_dirs.into_iter().collect();
    dirs_to_prune.sort_by_key(|d| std::cmp::Reverse(d.components().count()));
    let root_norm = safety::normalize_for_comparison(&root);

    for mut dir in dirs_to_prune {
        while safety::normalize_for_comparison(&dir) != root_norm && dir.starts_with(&root) {
            let is_empty = std::fs::read_dir(&dir)
                .map(|mut rd| rd.next().is_none())
                .unwrap_or(false);
            if is_empty {
                let _ = std::fs::remove_dir(&dir);
                if let Some(parent) = dir.parent() {
                    dir = parent.to_path_buf();
                } else {
                    break;
                }
            } else {
                break;
            }
        }
    }

    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE organizer_runs SET undone_at = ?1 WHERE id = ?2",
        params![now, run_id],
    )?;

    Ok(UndoResult {
        run_id: run_id.to_string(),
        files_restored,
        files_missing,
        warnings,
    })
}
