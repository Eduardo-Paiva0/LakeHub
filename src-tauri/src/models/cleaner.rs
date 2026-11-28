use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupSampleItem {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupCategory {
    pub id: String,
    pub name: String,
    pub description: String,
    pub file_count: usize,
    pub total_bytes: u64,
    pub selected_by_default: bool,
    pub sample_items: Vec<CleanupSampleItem>,
    pub paths: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupScanOptions {
    /// Partição alvo da análise (ex.: "C:", "D:"). Quando omitida, usa a partição do sistema.
    pub drive: Option<String>,
    pub extra_folders: Option<Vec<String>>,
    pub old_installers_days: Option<u64>,
    pub old_files_days: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupScanResult {
    pub drive_label: String,
    pub scanned_at: String,
    pub total_bytes: u64,
    pub total_files: usize,
    pub categories: Vec<CleanupCategory>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupExecuteRequest {
    pub category_ids: Vec<String>,
    pub paths_by_category: std::collections::HashMap<String, Vec<String>>,
    /// false (default) => Recycle Bin; true => Permanent deletion
    pub permanent: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupExecuteResult {
    pub run_id: String,
    pub files_removed: usize,
    pub bytes_freed: u64,
    pub skipped_in_use: usize,
    pub used_recycle_bin: bool,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskStatus {
    pub drive_label: String,
    pub mount_point: String,
    pub name: String,
    pub is_system_drive: bool,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub used_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LastCleanupInfo {
    pub executed_at: String,
    pub files_removed: i64,
    pub bytes_freed: i64,
    pub used_recycle_bin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupReminderInfo {
    pub reclaimable_bytes: u64,
    pub threshold_bytes: u64,
    pub should_remind: bool,
}
