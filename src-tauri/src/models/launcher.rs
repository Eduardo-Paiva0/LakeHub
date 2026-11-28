use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Shortcut {
    pub id: String,
    pub name: String,
    /// "app" | "folder" | "url"
    pub target_type: String,
    pub target_path: String,
    pub icon: Option<String>,
    pub category: String,
    pub sort_order: i32,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertShortcutInput {
    pub id: Option<String>,
    pub name: String,
    pub target_type: String,
    pub target_path: String,
    pub icon: Option<String>,
    pub category: Option<String>,
    pub sort_order: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomAppLogo {
    pub key: String,
    pub label: String,
    pub file_name: String,
    pub data_url: String,
}
