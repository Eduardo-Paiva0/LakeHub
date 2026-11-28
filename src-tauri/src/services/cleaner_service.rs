// Motor de Limpeza Segura e leitura de espaço em disco.
// Analisa %TEMP%, instaladores antigos, arquivos parados e pastas vazias; remove pela Lixeira por padrão
// e calcula o lembrete discreto quando 2 GB ou mais podem ser liberados.
use crate::error::AppError;
use crate::models::cleaner::{
    CleanupCategory, CleanupExecuteRequest, CleanupExecuteResult, CleanupReminderInfo,
    CleanupSampleItem, CleanupScanOptions, CleanupScanResult, DiskStatus, LastCleanupInfo,
};
use crate::services::{organizer_service, safety};
use chrono::{DateTime, Local, Utc};
use rusqlite::{params, Connection};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use sysinfo::Disks;
use uuid::Uuid;
use walkdir::WalkDir;

const INSTALLER_EXTS: &[&str] = &["exe", "msi", "msix", "cab"];
const TEMP_FILE_EXTS: &[&str] = &["tmp", "bak", "dmp", "old"];

// Pastas críticas ou de aplicativos/jogos que nunca devem ser varridas automaticamente
// ao analisar partições secundárias (ex.: D:, E:), evitando falsos positivos.
const SKIP_PARTITION_DIRS: &[&str] = &[
    "$recycle.bin",
    "system volume information",
    "windows",
    "program files",
    "program files (x86)",
    "programdata",
    "windowsapps",
    "wpsystem",
    "xboxgames",
    "steamlibrary",
    "steam",
    "epic games",
    "riot games",
    "ea games",
    "ubisoft",
    "recovery",
    "boot",
    "efi",
    "perflogs",
    "msocache",
    "config.msi",
    "appdata",
    "node_modules",
    ".git",
];

/// Retorna a letra da partição do sistema operacional no formato "C:".
pub fn system_drive_label() -> String {
    if let Ok(sys_root) = std::env::var("SystemRoot").or_else(|_| std::env::var("WINDIR")) {
        if let Some(label) = extract_drive_label(&sys_root) {
            return label;
        }
    }
    "C:".to_string()
}

/// Normaliza entradas como "d", "d:", "D:\\" ou "d:/pasta" para "D:".
pub fn extract_drive_label(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let bytes = trimmed.as_bytes();
    if bytes.is_empty() || !bytes[0].is_ascii_alphabetic() {
        return None;
    }
    if bytes.len() == 1 || bytes[1] == b':' {
        return Some(format!("{}:", (bytes[0] as char).to_ascii_uppercase()));
    }
    None
}

pub fn path_belongs_to_drive(path: &Path, drive_label: &str) -> bool {
    let norm = safety::normalize_for_comparison(path);
    norm.starts_with(&drive_label.to_ascii_lowercase())
}

fn should_skip_partition_dir_name(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    lower.is_empty()
        || lower.starts_with('$')
        || lower.starts_with('.')
        || SKIP_PARTITION_DIRS.contains(&lower.as_str())
}

pub fn scan_cleanup_targets(
    conn: &Connection,
    options: CleanupScanOptions,
) -> Result<CleanupScanResult, AppError> {
    let old_installers_days = options.old_installers_days.unwrap_or(30);
    let old_files_days = options.old_files_days.unwrap_or(90);

    let sys_drive = system_drive_label();
    let target_drive = options
        .drive
        .as_deref()
        .and_then(extract_drive_label)
        .unwrap_or_else(|| sys_drive.clone());
    let is_sys_drive = target_drive == sys_drive;
    let drive_root = PathBuf::from(format!("{}\\", target_drive));

    let mut categories = Vec::new();

    // 1. Temporários: se %TEMP% estiver na partição escolhida (ex.: C:), varre %TEMP%;
    //    em partições secundárias (D:, E:...), analisa pastas Temp/tmp e .tmp/.bak soltos na partição.
    let temp_dir = std::env::temp_dir();
    if path_belongs_to_drive(&temp_dir, &target_drive) {
        categories.push(scan_temp_directory(&temp_dir));
    } else {
        categories.push(scan_partition_temp(&drive_root, &target_drive));
    }

    // Reúne pastas seguras pertencentes à partição escolhida
    let mut scan_folders: Vec<PathBuf> = Vec::new();
    let mut seen_folders = HashSet::new();

    let mut push_safe_folder = |p: PathBuf, require_drive_match: bool| {
        if require_drive_match && !path_belongs_to_drive(&p, &target_drive) {
            return;
        }
        if safety::validate_user_folder(&p).is_ok() {
            let norm = safety::normalize_for_comparison(&p);
            if seen_folders.insert(norm) {
                scan_folders.push(p);
            }
        }
    };

    // Pastas extras adicionadas manualmente na aba Limpeza sempre entram na varredura
    let has_explicit_extra = options
        .extra_folders
        .as_ref()
        .map(|v| !v.is_empty())
        .unwrap_or(false);
    if let Some(extra) = options.extra_folders {
        for f in extra {
            push_safe_folder(PathBuf::from(f), false);
        }
    }

    // Quando drive é informado (fluxo da interface), combina pastas gerenciadas e pastas padrão da partição.
    // Quando drive é None e extra_folders foi passado (ex.: testes isolados), respeita apenas extra_folders.
    let include_partition_defaults = options.drive.is_some() || !has_explicit_extra;

    if include_partition_defaults {
        if let Ok(managed) = organizer_service::list_managed_folders(conn) {
            for m in managed {
                push_safe_folder(PathBuf::from(m.path), true);
            }
        }

        if let Some(dl) = dirs::download_dir() {
            push_safe_folder(dl, true);
        }

        if !is_sys_drive && drive_root.exists() {
            for common in ["Downloads", "Download", "Instaladores", "Installers", "Setups"] {
                let candidate = drive_root.join(common);
                if candidate.is_dir() {
                    push_safe_folder(candidate, true);
                }
            }
        }
    }

    // Em partições secundárias, também analisa arquivos soltos na raiz da partição (sem entrar em jogos/programas)
    let loose_root = if include_partition_defaults && !is_sys_drive && drive_root.exists() {
        Some(drive_root.as_path())
    } else {
        None
    };

    // 2. Instaladores antigos (.exe, .msi, .msix, .cab)
    let installers_cat = scan_old_installers(&scan_folders, loose_root, old_installers_days);
    categories.push(installers_cat);

    // 3. Arquivos antigos (+N dias) — desmarcado por padrão para revisão manual
    let old_files_cat = scan_old_files(&scan_folders, loose_root, old_files_days);
    categories.push(old_files_cat);

    // 4. Pastas vazias (na partição secundária também checa pastas seguras da partição até profundidade 3)
    let empty_dirs_cat = scan_empty_folders(&scan_folders, loose_root);
    categories.push(empty_dirs_cat);

    let total_bytes = categories.iter().map(|c| c.total_bytes).sum();
    let total_files = categories.iter().map(|c| c.file_count).sum();

    Ok(CleanupScanResult {
        drive_label: target_drive,
        scanned_at: Utc::now().to_rfc3339(),
        total_bytes,
        total_files,
        categories,
    })
}

/// Analisa pastas temporárias comuns (Temp, tmp) e arquivos .tmp/.bak soltos em uma partição secundária.
fn scan_partition_temp(drive_root: &Path, drive_label: &str) -> CleanupCategory {
    let mut items: Vec<CleanupSampleItem> = Vec::new();
    let mut paths: Vec<String> = Vec::new();
    let mut total_bytes = 0u64;
    let mut file_count = 0usize;

    if drive_root.exists() {
        // Pastas dedicadas Temp/tmp na raiz da partição (ex.: D:\Temp)
        for temp_name in ["Temp", "tmp", "TMP"] {
            let candidate = drive_root.join(temp_name);
            if candidate.is_dir() && !safety::is_protected_system_path(&candidate) {
                if let Ok(entries) = std::fs::read_dir(&candidate) {
                    for entry in entries.flatten() {
                        let path = entry.path();
                        let Ok(meta) = entry.metadata() else { continue };
                        let (size, count) = if meta.is_dir() {
                            dir_size_and_count(&path, 4)
                        } else {
                            (meta.len(), 1)
                        };
                        total_bytes = total_bytes.saturating_add(size);
                        file_count += count.max(1);
                        paths.push(path.to_string_lossy().to_string());
                        let modified_at = meta
                            .modified()
                            .ok()
                            .map(|t| DateTime::<Local>::from(t).format("%d/%m/%Y %H:%M").to_string());
                        items.push(CleanupSampleItem {
                            path: path.to_string_lossy().to_string(),
                            name: entry.file_name().to_string_lossy().to_string(),
                            size_bytes: size,
                            modified_at,
                        });
                    }
                }
            }
        }

        // Arquivos temporários soltos (.tmp, .bak, .dmp, .old) diretamente na raiz da partição
        if let Ok(entries) = std::fs::read_dir(drive_root) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_file() {
                    continue;
                }
                let ext = path
                    .extension()
                    .map(|e| e.to_string_lossy().to_ascii_lowercase())
                    .unwrap_or_default();
                if !TEMP_FILE_EXTS.contains(&ext.as_str()) {
                    continue;
                }
                let Ok(meta) = entry.metadata() else { continue };
                total_bytes = total_bytes.saturating_add(meta.len());
                file_count += 1;
                paths.push(path.to_string_lossy().to_string());
                let modified_at = meta
                    .modified()
                    .ok()
                    .map(|t| DateTime::<Local>::from(t).format("%d/%m/%Y %H:%M").to_string());
                items.push(CleanupSampleItem {
                    path: path.to_string_lossy().to_string(),
                    name: entry.file_name().to_string_lossy().to_string(),
                    size_bytes: meta.len(),
                    modified_at,
                });
            }
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    items.truncate(12);

    CleanupCategory {
        id: "user_temp".to_string(),
        name: format!("Temporários no Disco {}", drive_label),
        description: format!(
            "Pastas Temp/tmp e arquivos .tmp/.bak encontrados na partição {}. Pastas de sistema e programas ficam protegidas.",
            drive_label
        ),
        file_count,
        total_bytes,
        selected_by_default: true,
        sample_items: items,
        paths,
    }
}

fn scan_temp_directory(temp_dir: &Path) -> CleanupCategory {
    let mut items: Vec<CleanupSampleItem> = Vec::new();
    let mut paths: Vec<String> = Vec::new();
    let mut total_bytes = 0u64;
    let mut file_count = 0usize;

    if let Ok(entries) = std::fs::read_dir(temp_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let meta = match entry.metadata() {
                Ok(m) => m,
                Err(_) => continue,
            };

            let (size, count) = if meta.is_dir() {
                dir_size_and_count(&path, 4)
            } else {
                (meta.len(), 1)
            };

            total_bytes = total_bytes.saturating_add(size);
            file_count += count.max(1);
            paths.push(path.to_string_lossy().to_string());

            let modified_at = meta
                .modified()
                .ok()
                .map(|t| DateTime::<Local>::from(t).format("%d/%m/%Y %H:%M").to_string());

            items.push(CleanupSampleItem {
                path: path.to_string_lossy().to_string(),
                name: entry.file_name().to_string_lossy().to_string(),
                size_bytes: size,
                modified_at,
            });
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    items.truncate(12);

    CleanupCategory {
        id: "user_temp".to_string(),
        name: "Arquivos temporários (%TEMP%)".to_string(),
        description: format!(
            "Arquivos e pastas temporárias em {}. Itens em uso pelo Windows são pulados com segurança.",
            temp_dir.display()
        ),
        file_count,
        total_bytes,
        selected_by_default: true,
        sample_items: items,
        paths,
    }
}

fn scan_old_installers(
    folders: &[PathBuf],
    loose_root: Option<&Path>,
    min_days: u64,
) -> CleanupCategory {
    let mut items: Vec<CleanupSampleItem> = Vec::new();
    let mut paths: Vec<String> = Vec::new();
    let mut seen = HashSet::new();
    let mut total_bytes = 0u64;

    let mut inspect_file = |path: &Path, meta: &std::fs::Metadata| {
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        if !INSTALLER_EXTS.contains(&ext.as_str()) {
            return;
        }
        let norm = safety::normalize_for_comparison(path);
        if !seen.insert(norm) {
            return;
        }
        let age_days = meta
            .modified()
            .ok()
            .and_then(|m| m.elapsed().ok())
            .map(|d| d.as_secs() / 86_400)
            .unwrap_or(0);

        if age_days >= min_days {
            total_bytes = total_bytes.saturating_add(meta.len());
            paths.push(path.to_string_lossy().to_string());
            let modified_at = meta
                .modified()
                .ok()
                .map(|t| DateTime::<Local>::from(t).format("%d/%m/%Y").to_string());
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            items.push(CleanupSampleItem {
                path: path.to_string_lossy().to_string(),
                name,
                size_bytes: meta.len(),
                modified_at,
            });
        }
    };

    for folder in folders {
        for entry in WalkDir::new(folder).max_depth(3).into_iter().flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                inspect_file(entry.path(), &meta);
            }
        }
    }

    if let Some(root) = loose_root {
        if let Ok(entries) = std::fs::read_dir(root) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Ok(meta) = entry.metadata() {
                        inspect_file(&path, &meta);
                    }
                }
            }
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    let file_count = paths.len();
    items.truncate(12);

    CleanupCategory {
        id: "old_installers".to_string(),
        name: format!("Instaladores antigos (+{} dias)", min_days),
        description:
            "Arquivos .exe, .msi e .msix antigos nas pastas selecionadas da partição (ex.: Downloads)."
                .to_string(),
        file_count,
        total_bytes,
        selected_by_default: true,
        sample_items: items,
        paths,
    }
}

fn scan_old_files(
    folders: &[PathBuf],
    loose_root: Option<&Path>,
    min_days: u64,
) -> CleanupCategory {
    let mut items: Vec<CleanupSampleItem> = Vec::new();
    let mut paths: Vec<String> = Vec::new();
    let mut seen = HashSet::new();
    let mut total_bytes = 0u64;

    let mut inspect_file = |path: &Path, meta: &std::fs::Metadata| {
        let name = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let lower = name.to_ascii_lowercase();
        if lower.starts_with('.') || lower == "desktop.ini" || lower == "thumbs.db" || lower.ends_with(".sys") {
            return;
        }
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        if INSTALLER_EXTS.contains(&ext.as_str()) {
            return;
        }
        let norm = safety::normalize_for_comparison(path);
        if !seen.insert(norm) {
            return;
        }
        let age_days = meta
            .modified()
            .ok()
            .and_then(|m| m.elapsed().ok())
            .map(|d| d.as_secs() / 86_400)
            .unwrap_or(0);

        if age_days >= min_days {
            total_bytes = total_bytes.saturating_add(meta.len());
            paths.push(path.to_string_lossy().to_string());
            let modified_at = meta
                .modified()
                .ok()
                .map(|t| DateTime::<Local>::from(t).format("%d/%m/%Y").to_string());
            items.push(CleanupSampleItem {
                path: path.to_string_lossy().to_string(),
                name,
                size_bytes: meta.len(),
                modified_at,
            });
        }
    };

    for folder in folders {
        for entry in WalkDir::new(folder).max_depth(2).into_iter().flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                inspect_file(entry.path(), &meta);
            }
        }
    }

    if let Some(root) = loose_root {
        if let Ok(entries) = std::fs::read_dir(root) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Ok(meta) = entry.metadata() {
                        inspect_file(&path, &meta);
                    }
                }
            }
        }
    }

    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    let file_count = paths.len();
    items.truncate(12);

    CleanupCategory {
        id: "old_files".to_string(),
        name: format!("Arquivos antigos (+{} dias)", min_days),
        description:
            "Arquivos sem modificação há bastante tempo nas pastas escolhidas. Desmarcado por padrão para revisão manual."
                .to_string(),
        file_count,
        total_bytes,
        selected_by_default: false,
        sample_items: items,
        paths,
    }
}

fn scan_empty_folders(folders: &[PathBuf], loose_root: Option<&Path>) -> CleanupCategory {
    let mut items: Vec<CleanupSampleItem> = Vec::new();
    let mut paths: Vec<String> = Vec::new();
    let mut seen = HashSet::new();

    let mut check_dir = |path: &Path| {
        if safety::is_protected_system_path(path) {
            return;
        }
        let norm = safety::normalize_for_comparison(path);
        if !seen.insert(norm) {
            return;
        }
        let is_empty = std::fs::read_dir(path)
            .map(|mut rd| rd.next().is_none())
            .unwrap_or(false);
        if is_empty {
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            paths.push(path.to_string_lossy().to_string());
            items.push(CleanupSampleItem {
                path: path.to_string_lossy().to_string(),
                name,
                size_bytes: 0,
                modified_at: None,
            });
        }
    };

    for root in folders {
        for entry in WalkDir::new(root)
            .min_depth(1)
            .max_depth(4)
            .into_iter()
            .flatten()
        {
            if entry.file_type().is_dir() {
                check_dir(entry.path());
            }
        }
    }

    // Em partições secundárias, percorre apenas subpastas seguras do usuário (pulando pastas de jogos/sistema)
    if let Some(root) = loose_root {
        if let Ok(entries) = std::fs::read_dir(root) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let dir_name = entry.file_name().to_string_lossy().to_string();
                if should_skip_partition_dir_name(&dir_name) {
                    continue;
                }
                for sub in WalkDir::new(&path)
                    .min_depth(0)
                    .max_depth(3)
                    .into_iter()
                    .filter_entry(|e| {
                        !e.file_type().is_dir()
                            || !should_skip_partition_dir_name(&e.file_name().to_string_lossy())
                    })
                    .flatten()
                {
                    if sub.file_type().is_dir() {
                        check_dir(sub.path());
                    }
                }
            }
        }
    }

    let file_count = paths.len();
    items.truncate(12);

    CleanupCategory {
        id: "empty_folders".to_string(),
        name: "Pastas vazias".to_string(),
        description: "Subpastas completamente vazias dentro da partição ou pastas monitoradas."
            .to_string(),
        file_count,
        total_bytes: 0,
        selected_by_default: false,
        sample_items: items,
        paths,
    }
}

fn dir_size_and_count(dir: &Path, max_depth: usize) -> (u64, usize) {
    let mut size = 0u64;
    let mut count = 0usize;
    for entry in WalkDir::new(dir).max_depth(max_depth).into_iter().flatten() {
        if entry.file_type().is_file() {
            if let Ok(m) = entry.metadata() {
                size = size.saturating_add(m.len());
                count += 1;
            }
        }
    }
    (size, count)
}

pub fn execute_cleanup(
    conn: &Connection,
    req: CleanupExecuteRequest,
) -> Result<CleanupExecuteResult, AppError> {
    let temp_dir = std::env::temp_dir();
    let mut files_removed = 0usize;
    let mut bytes_freed = 0u64;
    let mut skipped_in_use = 0usize;
    let mut warnings = Vec::new();
    let mut seen = HashSet::new();

    for cat_id in &req.category_ids {
        let Some(paths) = req.paths_by_category.get(cat_id) else {
            continue;
        };

        for raw_path in paths {
            let path = PathBuf::from(raw_path);
            let norm = safety::normalize_for_comparison(&path);
            if !seen.insert(norm) || !path.exists() {
                continue;
            }

            if let Err(e) = safety::validate_cleanup_target(&path, Some(&temp_dir)) {
                warnings.push(e.to_string());
                continue;
            }

            let estimated_size = match std::fs::metadata(&path) {
                Ok(m) if m.is_dir() => dir_size_and_count(&path, 4).0,
                Ok(m) => m.len(),
                Err(_) => 0,
            };

            let delete_result = if req.permanent {
                if path.is_dir() {
                    std::fs::remove_dir_all(&path).map_err(|e| e.to_string())
                } else {
                    std::fs::remove_file(&path).map_err(|e| e.to_string())
                }
            } else {
                trash::delete(&path).map_err(|e| e.to_string())
            };

            match delete_result {
                Ok(()) => {
                    files_removed += 1;
                    bytes_freed = bytes_freed.saturating_add(estimated_size);
                }
                Err(_) => {
                    // Files actively locked by Windows or open apps are safely skipped
                    skipped_in_use += 1;
                }
            }
        }
    }

    let run_id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let categories_json =
        serde_json::to_string(&req.category_ids).unwrap_or_else(|_| "[]".to_string());

    conn.execute(
        "INSERT INTO cleaner_runs (id, executed_at, categories_json, files_removed, bytes_freed, used_recycle_bin, errors_count)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            run_id,
            now,
            categories_json,
            files_removed as i64,
            bytes_freed as i64,
            (!req.permanent) as i32,
            skipped_in_use as i64
        ],
    )?;

    Ok(CleanupExecuteResult {
        run_id,
        files_removed,
        bytes_freed,
        skipped_in_use,
        used_recycle_bin: !req.permanent,
        warnings,
    })
}

/// Lista todas as partições montadas no Windows (C:, D:, E:...) ordenadas com o disco do sistema primeiro.
pub fn list_disks() -> Vec<DiskStatus> {
    let sys_drive = system_drive_label();
    let disks = Disks::new_with_refreshed_list();
    let mut seen = HashSet::new();
    let mut out = Vec::new();

    for disk in disks.iter() {
        let total = disk.total_space();
        if total == 0 {
            continue;
        }
        let mp_raw = disk.mount_point().to_string_lossy().to_string();
        let label = extract_drive_label(&mp_raw)
            .unwrap_or_else(|| mp_raw.trim_end_matches('\\').to_string());
        if label.is_empty() || !seen.insert(label.to_ascii_uppercase()) {
            continue;
        }

        let avail = disk.available_space();
        let used = total.saturating_sub(avail);
        let pct = (used as f64 / total as f64) * 100.0;
        let vol_name = disk.name().to_string_lossy().trim().to_string();
        let mount_point = if label.ends_with(':') {
            format!("{}\\", label)
        } else {
            mp_raw
        };

        out.push(DiskStatus {
            is_system_drive: label.eq_ignore_ascii_case(&sys_drive),
            drive_label: label,
            mount_point,
            name: vol_name,
            total_bytes: total,
            available_bytes: avail,
            used_bytes: used,
            used_percent: (pct * 10.0).round() / 10.0,
        });
    }

    out.sort_by(|a, b| {
        b.is_system_drive
            .cmp(&a.is_system_drive)
            .then_with(|| a.drive_label.cmp(&b.drive_label))
    });

    if out.is_empty() {
        out.push(DiskStatus {
            drive_label: sys_drive.clone(),
            mount_point: format!("{}\\", sys_drive),
            name: String::new(),
            is_system_drive: true,
            total_bytes: 0,
            available_bytes: 0,
            used_bytes: 0,
            used_percent: 0.0,
        });
    }

    out
}

pub fn get_disk_status() -> DiskStatus {
    list_disks().into_iter().next().unwrap_or(DiskStatus {
        drive_label: "C:".to_string(),
        mount_point: "C:\\".to_string(),
        name: String::new(),
        is_system_drive: true,
        total_bytes: 0,
        available_bytes: 0,
        used_bytes: 0,
        used_percent: 0.0,
    })
}

pub fn get_last_cleanup(conn: &Connection) -> Result<Option<LastCleanupInfo>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT executed_at, files_removed, bytes_freed, used_recycle_bin
         FROM cleaner_runs
         ORDER BY executed_at DESC
         LIMIT 1",
    )?;

    let mut rows = stmt.query_map([], |row| {
        Ok(LastCleanupInfo {
            executed_at: row.get(0)?,
            files_removed: row.get(1)?,
            bytes_freed: row.get(2)?,
            used_recycle_bin: row.get::<_, i32>(3)? != 0,
        })
    })?;

    if let Some(row) = rows.next() {
        Ok(Some(row?))
    } else {
        Ok(None)
    }
}

/// Estimativa leve de espaço recuperável (%TEMP%/Temp + instaladores antigos) na partição escolhida
/// para exibir o lembrete discreto na barra lateral quando 2 GB ou mais puderem ser liberados.
pub fn get_cleanup_reminder(
    conn: &Connection,
    drive: Option<&str>,
) -> Result<CleanupReminderInfo, AppError> {
    const TWO_GB: u64 = 2 * 1024 * 1024 * 1024;

    let sys_drive = system_drive_label();
    let target_drive = drive
        .and_then(extract_drive_label)
        .unwrap_or_else(|| sys_drive.clone());
    let is_sys_drive = target_drive == sys_drive;
    let drive_root = PathBuf::from(format!("{}\\", target_drive));

    let temp_dir = std::env::temp_dir();
    let temp_cat = if path_belongs_to_drive(&temp_dir, &target_drive) {
        scan_temp_directory(&temp_dir)
    } else {
        scan_partition_temp(&drive_root, &target_drive)
    };

    let mut folders: Vec<PathBuf> = Vec::new();
    let mut seen = HashSet::new();
    if let Ok(managed) = organizer_service::list_managed_folders(conn) {
        for m in managed {
            let p = PathBuf::from(m.path);
            if path_belongs_to_drive(&p, &target_drive)
                && safety::validate_user_folder(&p).is_ok()
                && seen.insert(safety::normalize_for_comparison(&p))
            {
                folders.push(p);
            }
        }
    }
    if folders.is_empty() {
        if let Some(dl) = dirs::download_dir() {
            if path_belongs_to_drive(&dl, &target_drive)
                && safety::validate_user_folder(&dl).is_ok()
            {
                folders.push(dl);
            }
        }
    }

    let installers_days: u64 = conn
        .query_row(
            "SELECT value FROM app_settings WHERE key = 'old_installers_days'",
            [],
            |r| r.get::<_, String>(0),
        )
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(30);

    let loose_root = if !is_sys_drive && drive_root.exists() {
        Some(drive_root.as_path())
    } else {
        None
    };

    let installers_cat = scan_old_installers(&folders, loose_root, installers_days);
    let reclaimable = temp_cat.total_bytes.saturating_add(installers_cat.total_bytes);

    Ok(CleanupReminderInfo {
        reclaimable_bytes: reclaimable,
        threshold_bytes: TWO_GB,
        should_remind: reclaimable >= TWO_GB,
    })
}

