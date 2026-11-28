// Comandos Tauri de configurações gerais, tema salvo e sugestão de pastas comuns do Windows.
use crate::db::DbState;
use crate::error::AppError;
use crate::models::settings::{AppSettings, UpdateSettingsInput};
use crate::services::{cleaner_service, safety, settings_service};
use serde::Serialize;
use std::collections::HashSet;
use std::path::PathBuf;
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestedFolder {
    pub label: String,
    pub path: String,
}

#[tauri::command]
pub fn get_settings(state: State<'_, DbState>) -> Result<AppSettings, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    settings_service::get_settings(&conn)
}

#[tauri::command]
pub fn update_settings(
    state: State<'_, DbState>,
    input: UpdateSettingsInput,
) -> Result<AppSettings, AppError> {
    let conn = state.0.lock().map_err(|_| AppError::Other("DB lock error".into()))?;
    settings_service::update_settings(&conn, input)
}

#[tauri::command]
pub fn get_suggested_folders(drive: Option<String>) -> Vec<SuggestedFolder> {
    let target_drive = drive.as_deref().and_then(cleaner_service::extract_drive_label);
    let mut seen = HashSet::new();
    let mut out = Vec::new();

    // 1. Pastas padrão do usuário (Downloads, Desktop, Documentos, Imagens) filtradas pela partição escolhida
    let candidates = [
        ("Downloads", dirs::download_dir()),
        ("Área de Trabalho", dirs::desktop_dir()),
        ("Documentos", dirs::document_dir()),
        ("Imagens", dirs::picture_dir()),
    ];

    for (label, opt) in candidates {
        let Some(p) = opt else { continue };
        if !p.exists() {
            continue;
        }
        if let Some(ref drv) = target_drive {
            if !cleaner_service::path_belongs_to_drive(&p, drv) {
                continue;
            }
        }
        let norm = safety::normalize_for_comparison(&p);
        if seen.insert(norm) {
            out.push(SuggestedFolder {
                label: label.to_string(),
                path: p.to_string_lossy().to_string(),
            });
        }
    }

    // 2. Em partições secundárias (ex.: D:, E:), sugere também pastas seguras existentes na raiz da partição
    if let Some(ref drv) = target_drive {
        if !drv.eq_ignore_ascii_case(&cleaner_service::system_drive_label()) {
            let root = PathBuf::from(format!("{}\\", drv));
            if let Ok(entries) = std::fs::read_dir(&root) {
                let mut extra: Vec<(String, PathBuf)> = entries
                    .flatten()
                    .filter_map(|e| {
                        let p = e.path();
                        if !p.is_dir() {
                            return None;
                        }
                        let name = e.file_name().to_string_lossy().to_string();
                        let lower = name.to_ascii_lowercase();
                        if lower.starts_with('$')
                            || lower.starts_with('.')
                            || matches!(
                                lower.as_str(),
                                "windows"
                                    | "program files"
                                    | "program files (x86)"
                                    | "programdata"
                                    | "system volume information"
                                    | "windowsapps"
                                    | "wpsystem"
                                    | "xboxgames"
                                    | "recovery"
                                    | "boot"
                                    | "efi"
                                    | "perflogs"
                                    | "msocache"
                                    | "config.msi"
                            )
                        {
                            return None;
                        }
                        if safety::validate_user_folder(&p).is_err() {
                            return None;
                        }
                        Some((name, p))
                    })
                    .collect();

                extra.sort_by(|a, b| a.0.to_ascii_lowercase().cmp(&b.0.to_ascii_lowercase()));

                for (name, p) in extra.into_iter().take(6) {
                    let norm = safety::normalize_for_comparison(&p);
                    if seen.insert(norm) {
                        out.push(SuggestedFolder {
                            label: name,
                            path: p.to_string_lossy().to_string(),
                        });
                    }
                }
            }
        }
    }

    out
}
