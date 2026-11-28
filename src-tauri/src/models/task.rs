use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    pub notes: Option<String>,
    /// "once" | "daily" | "weekly"
    pub kind: String,
    /// Days of week 1 (Mon) .. 7 (Sun) when kind == "weekly"
    pub recurrence_days: Vec<u8>,
    /// YYYY-MM-DD when kind == "once"
    pub due_date: Option<String>,
    /// HH:MM optional
    pub scheduled_time: Option<String>,
    /// 0 = Low, 1 = Normal, 2 = High
    pub priority: i32,
    pub pomodoro_minutes: i32,
    pub pomodoro_completed: i32,
    pub completed: bool,
    pub overdue: bool,
    pub board_x: Option<f64>,
    pub board_y: Option<f64>,
    pub board_w: Option<f64>,
    pub board_h: Option<f64>,
    /// "paper" | "sage" | "amber" | "crimson" | "slate"
    pub note_color: String,
    pub note_rotation: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTaskInput {
    pub title: String,
    pub notes: Option<String>,
    pub kind: Option<String>,
    pub recurrence_days: Option<Vec<u8>>,
    pub due_date: Option<String>,
    pub scheduled_time: Option<String>,
    pub priority: Option<i32>,
    pub pomodoro_minutes: Option<i32>,
    pub note_color: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskInput {
    pub title: Option<String>,
    pub notes: Option<String>,
    pub kind: Option<String>,
    pub recurrence_days: Option<Vec<u8>>,
    pub due_date: Option<String>,
    pub scheduled_time: Option<String>,
    pub priority: Option<i32>,
    pub pomodoro_minutes: Option<i32>,
    pub note_color: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardLayoutUpdate {
    pub id: String,
    pub board_x: f64,
    pub board_y: f64,
    pub board_w: Option<f64>,
    pub board_h: Option<f64>,
    pub note_color: Option<String>,
}
