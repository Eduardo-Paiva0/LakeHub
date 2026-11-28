// Camada de proteção de disco do LakeHub.
// Impede que o organizador ou a limpeza mexam em pastas críticas do Windows (C:\Windows, Program Files, raiz do disco, etc.)
// e garante que mover arquivos nunca sobrescreva nada existente (renomeia automaticamente como "arquivo (1).ext").
use crate::error::AppError;
use std::collections::HashSet;
use std::path::{Path, PathBuf};

/// Normalizes a path string for case-insensitive Windows prefix comparison,
/// stripping extended-length `\\?\` prefixes returned by `std::fs::canonicalize`.
pub fn normalize_for_comparison(path: &Path) -> String {
    let resolved = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let mut s = resolved.to_string_lossy().to_string();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        s = stripped.to_string();
    }
    s = s.replace('/', "\\");
    while s.len() > 3 && s.ends_with('\\') {
        s.pop();
    }
    s.to_ascii_lowercase()
}

/// Returns true if the path is a critical OS directory or a drive root.
/// Never allows organization or arbitrary cleanup inside these locations.
pub fn is_protected_system_path(path: &Path) -> bool {
    let raw = path.to_string_lossy().trim().to_string();
    if raw.is_empty() {
        return true;
    }

    let norm = normalize_for_comparison(path);

    // Block drive roots like "c:" or "c:\" or "/"
    if norm == "/" || norm.len() <= 3 && norm.ends_with(':') || (norm.len() == 3 && norm.ends_with(":\\")) {
        return true;
    }

    // Standard protected Windows directories (matched on any drive letter)
    let protected_roots = [
        r"\windows",
        r"\program files",
        r"\program files (x86)",
        r"\programdata",
        r"\$recycle.bin",
        r"\system volume information",
        r"\recovery",
        r"\boot",
        r"\efi",
        r"\perflogs",
    ];

    // Check against drive-qualified path like "c:\windows"
    let after_drive = if norm.len() >= 2 && norm.as_bytes()[1] == b':' {
        &norm[2..]
    } else {
        norm.as_str()
    };

    for root in protected_roots {
        if after_drive == root || after_drive.starts_with(&format!(r"{}\", root)) {
            return true;
        }
    }

    // Also block exact %SystemRoot% / %WINDIR% if customized
    for env_var in ["SystemRoot", "WINDIR", "ProgramFiles", "ProgramFiles(x86)", "ProgramData"] {
        if let Ok(val) = std::env::var(env_var) {
            let env_norm = normalize_for_comparison(Path::new(&val));
            if !env_norm.is_empty()
                && (norm == env_norm || norm.starts_with(&format!(r"{}\", env_norm)))
            {
                return true;
            }
        }
    }

    false
}

/// Validates that a user-selected folder is safe to organize or scan for old files.
pub fn validate_user_folder(path: &Path) -> Result<PathBuf, AppError> {
    if !path.exists() {
        return Err(AppError::NotFound(format!(
            "A pasta não existe: {}",
            path.display()
        )));
    }
    if !path.is_dir() {
        return Err(AppError::InvalidInput(format!(
            "O caminho informado não é uma pasta: {}",
            path.display()
        )));
    }

    if is_protected_system_path(path) {
        return Err(AppError::Safety(format!(
            "Pasta protegida do sistema bloqueada por segurança: {}",
            path.display()
        )));
    }

    // Prevent organizing the user's entire profile root directly (e.g., C:\Users\Name)
    if let Some(home) = dirs::home_dir() {
        if normalize_for_comparison(path) == normalize_for_comparison(&home) {
            return Err(AppError::Safety(
                "Por segurança, escolha uma subpasta específica (ex.: Downloads, Desktop, Documentos) em vez da pasta raiz do usuário."
                    .to_string(),
            ));
        }
    }

    Ok(path.to_path_buf())
}

/// Validates a path inside %TEMP% or a safe user folder before cleanup deletion.
pub fn validate_cleanup_target(path: &Path, allowed_temp_root: Option<&Path>) -> Result<(), AppError> {
    if is_protected_system_path(path) {
        return Err(AppError::Safety(format!(
            "Bloqueado: tentativa de remover item em diretório crítico do sistema ({})",
            path.display()
        )));
    }

    if let Some(temp_root) = allowed_temp_root {
        let norm_target = normalize_for_comparison(path);
        let norm_temp = normalize_for_comparison(temp_root);
        if norm_target == norm_temp {
            return Err(AppError::Safety(
                "Não é permitido excluir a própria pasta raiz %TEMP%.".to_string(),
            ));
        }
    }

    Ok(())
}

/// Resolves a destination file path so it NEVER overwrites an existing file
/// or another file scheduled in the same batch (`reserved`).
/// Returns `(resolved_path, was_renamed)`.
pub fn resolve_non_conflicting_path(
    desired: &Path,
    reserved: &mut HashSet<String>,
) -> (PathBuf, bool) {
    let key = desired.to_string_lossy().to_ascii_lowercase();
    if !desired.exists() && !reserved.contains(&key) {
        reserved.insert(key);
        return (desired.to_path_buf(), false);
    }

    let parent = desired.parent().unwrap_or_else(|| Path::new(""));
    let stem = desired
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "arquivo".to_string());
    let ext = desired
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    let mut counter: u32 = 1;
    loop {
        let candidate_name = format!("{} ({}){}", stem, counter, ext);
        let candidate = parent.join(candidate_name);
        let cand_key = candidate.to_string_lossy().to_ascii_lowercase();
        if !candidate.exists() && !reserved.contains(&cand_key) {
            reserved.insert(cand_key);
            return (candidate, true);
        }
        counter += 1;
    }
}

/// Moves a file safely without overwriting. Falls back to copy + size verification + remove
/// when moving across different volumes/drives.
pub fn safe_move_file(src: &Path, dst: &Path) -> Result<(), AppError> {
    if !src.exists() {
        return Err(AppError::NotFound(format!(
            "Arquivo de origem não encontrado: {}",
            src.display()
        )));
    }
    if dst.exists() {
        return Err(AppError::Safety(format!(
            "Operação cancelada para evitar sobrescrita: {}",
            dst.display()
        )));
    }

    if let Some(parent) = dst.parent() {
        std::fs::create_dir_all(parent)?;
    }

    match std::fs::rename(src, dst) {
        Ok(()) => Ok(()),
        Err(_) => {
            let src_len = std::fs::metadata(src)?.len();
            let copied = std::fs::copy(src, dst)?;
            if copied != src_len {
                let _ = std::fs::remove_file(dst);
                return Err(AppError::Io(std::io::Error::new(
                    std::io::ErrorKind::Other,
                    "Falha na verificação de integridade durante movimentação entre volumes",
                )));
            }
            std::fs::remove_file(src)?;
            Ok(())
        }
    }
}
