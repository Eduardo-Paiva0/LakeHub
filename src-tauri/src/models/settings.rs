use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// Legacy/base mode: "system" | "dark" | "light"
    pub theme: String,
    /// Serialized JSON of custom ThemeConfig (preset + CSS token overrides)
    pub theme_config: Option<String>,
    pub pomodoro_minutes: i32,
    pub old_installers_days: u64,
    pub old_files_days: u64,
    pub global_shortcut: String,
    pub minimize_to_tray: bool,
    pub user_name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSettingsInput {
    pub theme: Option<String>,
    pub theme_config: Option<String>,
    pub pomodoro_minutes: Option<i32>,
    pub old_installers_days: Option<u64>,
    pub old_files_days: Option<u64>,
    pub global_shortcut: Option<String>,
    pub minimize_to_tray: Option<bool>,
    pub user_name: Option<String>,
}
