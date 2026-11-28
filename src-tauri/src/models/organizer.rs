use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedFolder {
    pub id: String,
    pub path: String,
    pub label: String,
    pub enabled: bool,
    pub auto_watch: bool,
    pub auto_watch_mode: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddFolderInput {
    pub path: String,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizerRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub priority: i32,
    /// "category" | "extensions" | "age_days"
    pub match_type: String,
    pub match_value: String,
    pub destination_subfolder: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertRuleInput {
    pub id: Option<String>,
    pub name: String,
    pub enabled: Option<bool>,
    pub priority: Option<i32>,
    pub match_type: String,
    pub match_value: String,
    pub destination_subfolder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewMove {
    pub file_name: String,
    pub source_path: String,
    pub dest_path: String,
    pub relative_dest: String,
    pub rule_name: String,
    pub file_size: u64,
    pub renamed_on_conflict: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewResult {
    pub folder_id: String,
    pub folder_path: String,
    pub total_scanned: usize,
    pub moves: Vec<PreviewMove>,
    pub ignored_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteResult {
    pub run_id: String,
    pub folder_path: String,
    pub files_moved: usize,
    pub files_skipped: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizerRun {
    pub id: String,
    pub folder_id: Option<String>,
    pub folder_path: String,
    pub executed_at: String,
    pub files_moved: i32,
    pub files_skipped: i32,
    pub undone_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UndoResult {
    pub run_id: String,
    pub files_restored: usize,
    pub files_missing: usize,
    pub warnings: Vec<String>,
}
