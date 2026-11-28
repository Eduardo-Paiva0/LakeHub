// Regras de negócio das tarefas, post-its do quadro e rotina semanal fixa.
// Tarefas recorrentes (diárias ou semanais) registram conclusão por data na tabela `task_completions`,
// então marcar hoje como feito não afeta o dia de amanhã.
use crate::error::AppError;
use crate::models::task::{BoardLayoutUpdate, CreateTaskInput, Task, UpdateTaskInput};
use chrono::{Datelike, NaiveDate, Utc};
use rusqlite::{params, Connection};
use uuid::Uuid;

const MIN_NOTE_W: f64 = 185.0;
const MAX_NOTE_W: f64 = 420.0;
const MIN_NOTE_H: f64 = 138.0;
const MAX_NOTE_H: f64 = 360.0;

fn sanitize_note_color(color: Option<&str>) -> String {
    match color {
        Some(c @ ("paper" | "sage" | "amber" | "crimson" | "slate")) => c.to_string(),
        _ => "paper".to_string(),
    }
}

fn clamp_opt(v: Option<f64>, min: f64, max: f64) -> Option<f64> {
    v.map(|val| val.clamp(min, max).round())
}

/// Deterministic subtle post-it angle between -1.4 and +1.4 degrees derived from task UUID.
fn subtle_rotation_from_id(id: &str) -> f64 {
    let sum: u32 = id.bytes().fold(0u32, |acc, b| acc.wrapping_add(b as u32));
    let bucket = (sum % 11) as f64 - 5.0;
    (bucket * 0.28 * 10.0).round() / 10.0
}

pub fn list_tasks_for_date(conn: &Connection, date_str: &str) -> Result<Vec<Task>, AppError> {
    let target_date = NaiveDate::parse_from_str(date_str, "%Y-%m-%d").map_err(|_| {
        AppError::InvalidInput(format!("Data inválida (esperado YYYY-MM-DD): {}", date_str))
    })?;
    let weekday = target_date.weekday().number_from_monday() as u8;

    let mut stmt = conn.prepare(
        "SELECT
            t.id, t.title, t.notes, t.kind, t.recurrence_days, t.due_date,
            t.scheduled_time, t.priority, t.pomodoro_minutes, t.pomodoro_completed,
            t.created_at, t.updated_at,
            t.board_x, t.board_y, t.board_w, t.board_h, t.note_color, t.note_rotation,
            EXISTS(
                SELECT 1 FROM task_completions tc
                WHERE tc.task_id = t.id AND tc.completed_date = ?1
            ) AS completed_on_date,
            EXISTS(
                SELECT 1 FROM task_completions tc
                WHERE tc.task_id = t.id
            ) AS completed_ever
         FROM tasks t
         WHERE t.archived = 0
         ORDER BY
            completed_on_date ASC,
            CASE WHEN t.scheduled_time IS NULL OR t.scheduled_time = '' THEN 1 ELSE 0 END ASC,
            t.scheduled_time ASC,
            t.priority DESC,
            t.created_at ASC",
    )?;

    let rows = stmt.query_map(params![date_str], |row| {
        let recurrence_raw: Option<String> = row.get(4)?;
        let recurrence_days: Vec<u8> = recurrence_raw
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .unwrap_or_default();
        let completed_on_date: bool = row.get(18)?;
        let completed_ever: bool = row.get(19)?;

        Ok((
            Task {
                id: row.get(0)?,
                title: row.get(1)?,
                notes: row.get(2)?,
                kind: row.get(3)?,
                recurrence_days,
                due_date: row.get(5)?,
                scheduled_time: row.get(6)?,
                priority: row.get(7)?,
                pomodoro_minutes: row.get(8)?,
                pomodoro_completed: row.get(9)?,
                completed: completed_on_date,
                overdue: false,
                board_x: row.get(12)?,
                board_y: row.get(13)?,
                board_w: row.get(14)?,
                board_h: row.get(15)?,
                note_color: row
                    .get::<_, Option<String>>(16)?
                    .unwrap_or_else(|| "paper".to_string()),
                note_rotation: row.get::<_, Option<f64>>(17)?.unwrap_or(0.0),
                created_at: row.get(10)?,
                updated_at: row.get(11)?,
            },
            completed_ever,
        ))
    })?;

    let mut result = Vec::new();
    for item in rows {
        let (mut task, completed_ever) = item?;
        let include = match task.kind.as_str() {
            "daily" => true,
            "weekly" => task.recurrence_days.contains(&weekday),
            "once" => match task.due_date.as_deref() {
                Some(due) if due == date_str => true,
                Some(due) if due < date_str && !completed_ever => {
                    task.overdue = true;
                    true
                }
                None if !completed_ever || task.completed => true,
                _ => task.completed,
            },
            _ => false,
        };

        if include {
            result.push(task);
        }
    }

    Ok(result)
}

pub fn create_task(conn: &Connection, input: CreateTaskInput) -> Result<Task, AppError> {
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::InvalidInput(
            "O título da tarefa não pode estar vazio.".to_string(),
        ));
    }

    let kind = input.kind.unwrap_or_else(|| "once".to_string());
    if !matches!(kind.as_str(), "once" | "daily" | "weekly") {
        return Err(AppError::InvalidInput(format!("Tipo de tarefa inválido: {}", kind)));
    }

    let recurrence_days = input.recurrence_days.unwrap_or_default();
    let recurrence_json = if kind == "weekly" {
        Some(serde_json::to_string(&recurrence_days).unwrap_or_else(|_| "[]".to_string()))
    } else {
        None
    };

    let today_local = chrono::Local::now().format("%Y-%m-%d").to_string();
    let due_date = if kind == "once" {
        Some(input.due_date.unwrap_or(today_local))
    } else {
        None
    };

    let priority = input.priority.unwrap_or(1).clamp(0, 2);
    let pomodoro_minutes = input.pomodoro_minutes.unwrap_or(25).clamp(5, 120);
    let scheduled_time = input
        .scheduled_time
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    let note_color = sanitize_note_color(input.note_color.as_deref());
    let note_rotation = subtle_rotation_from_id(&id);

    conn.execute(
        "INSERT INTO tasks (
            id, title, notes, kind, recurrence_days, due_date,
            scheduled_time, priority, pomodoro_minutes, pomodoro_completed,
            archived, board_x, board_y, board_w, board_h, note_color, note_rotation, created_at, updated_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, 0, NULL, NULL, NULL, NULL, ?10, ?11, ?12, ?12)",
        params![
            id,
            title,
            input.notes,
            kind,
            recurrence_json,
            due_date,
            scheduled_time,
            priority,
            pomodoro_minutes,
            note_color,
            note_rotation,
            now
        ],
    )?;

    Ok(Task {
        id,
        title,
        notes: input.notes,
        kind,
        recurrence_days,
        due_date,
        scheduled_time,
        priority,
        pomodoro_minutes,
        pomodoro_completed: 0,
        completed: false,
        overdue: false,
        board_x: None,
        board_y: None,
        board_w: None,
        board_h: None,
        note_color,
        note_rotation,
        created_at: now.clone(),
        updated_at: now,
    })
}

pub fn update_task(conn: &Connection, id: &str, input: UpdateTaskInput) -> Result<(), AppError> {
    let exists: i64 = conn.query_row("SELECT COUNT(*) FROM tasks WHERE id = ?1", params![id], |r| {
        r.get(0)
    })?;
    if exists == 0 {
        return Err(AppError::NotFound(format!("Tarefa não encontrada: {}", id)));
    }

    let now = Utc::now().to_rfc3339();

    if let Some(title) = input.title {
        let trimmed = title.trim().to_string();
        if trimmed.is_empty() {
            return Err(AppError::InvalidInput("O título não pode estar vazio.".to_string()));
        }
        conn.execute(
            "UPDATE tasks SET title = ?1, updated_at = ?2 WHERE id = ?3",
            params![trimmed, now, id],
        )?;
    }

    if let Some(notes) = input.notes {
        let clean = if notes.trim().is_empty() {
            None
        } else {
            Some(notes)
        };
        conn.execute(
            "UPDATE tasks SET notes = ?1, updated_at = ?2 WHERE id = ?3",
            params![clean, now, id],
        )?;
    }

    if let Some(kind) = input.kind {
        if !matches!(kind.as_str(), "once" | "daily" | "weekly") {
            return Err(AppError::InvalidInput(format!("Tipo inválido: {}", kind)));
        }
        conn.execute(
            "UPDATE tasks SET kind = ?1, updated_at = ?2 WHERE id = ?3",
            params![kind, now, id],
        )?;
    }

    if let Some(days) = input.recurrence_days {
        let json = serde_json::to_string(&days).unwrap_or_else(|_| "[]".to_string());
        conn.execute(
            "UPDATE tasks SET recurrence_days = ?1, updated_at = ?2 WHERE id = ?3",
            params![json, now, id],
        )?;
    }

    if let Some(due_date) = input.due_date {
        conn.execute(
            "UPDATE tasks SET due_date = ?1, updated_at = ?2 WHERE id = ?3",
            params![due_date, now, id],
        )?;
    }

    if let Some(time) = input.scheduled_time {
        let clean = if time.trim().is_empty() { None } else { Some(time.trim().to_string()) };
        conn.execute(
            "UPDATE tasks SET scheduled_time = ?1, updated_at = ?2 WHERE id = ?3",
            params![clean, now, id],
        )?;
    }

    if let Some(priority) = input.priority {
        conn.execute(
            "UPDATE tasks SET priority = ?1, updated_at = ?2 WHERE id = ?3",
            params![priority.clamp(0, 2), now, id],
        )?;
    }

    if let Some(mins) = input.pomodoro_minutes {
        conn.execute(
            "UPDATE tasks SET pomodoro_minutes = ?1, updated_at = ?2 WHERE id = ?3",
            params![mins.clamp(5, 120), now, id],
        )?;
    }

    if let Some(color) = input.note_color {
        let clean = sanitize_note_color(Some(&color));
        conn.execute(
            "UPDATE tasks SET note_color = ?1, updated_at = ?2 WHERE id = ?3",
            params![clean, now, id],
        )?;
    }

    Ok(())
}

pub fn update_task_board_layout(
    conn: &Connection,
    update: BoardLayoutUpdate,
) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    let w = clamp_opt(update.board_w, MIN_NOTE_W, MAX_NOTE_W);
    let h = clamp_opt(update.board_h, MIN_NOTE_H, MAX_NOTE_H);

    conn.execute(
        "UPDATE tasks
         SET board_x = ?1,
             board_y = ?2,
             board_w = COALESCE(?3, board_w),
             board_h = COALESCE(?4, board_h),
             note_color = COALESCE(?5, note_color),
             updated_at = ?6
         WHERE id = ?7",
        params![
            update.board_x,
            update.board_y,
            w,
            h,
            update
                .note_color
                .as_deref()
                .map(|c| sanitize_note_color(Some(c))),
            now,
            update.id
        ],
    )?;
    Ok(())
}

pub fn batch_update_board_positions(
    conn: &Connection,
    updates: Vec<BoardLayoutUpdate>,
) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    for item in updates {
        let w = clamp_opt(item.board_w, MIN_NOTE_W, MAX_NOTE_W);
        let h = clamp_opt(item.board_h, MIN_NOTE_H, MAX_NOTE_H);
        conn.execute(
            "UPDATE tasks
             SET board_x = ?1,
                 board_y = ?2,
                 board_w = COALESCE(?3, board_w),
                 board_h = COALESCE(?4, board_h),
                 updated_at = ?5
             WHERE id = ?6",
            params![item.board_x, item.board_y, w, h, now, item.id],
        )?;
    }
    Ok(())
}

pub fn toggle_task_completion(
    conn: &Connection,
    task_id: &str,
    date_str: &str,
) -> Result<bool, AppError> {
    let exists: i64 = conn.query_row(
        "SELECT COUNT(*) FROM task_completions WHERE task_id = ?1 AND completed_date = ?2",
        params![task_id, date_str],
        |r| r.get(0),
    )?;

    if exists > 0 {
        conn.execute(
            "DELETE FROM task_completions WHERE task_id = ?1 AND completed_date = ?2",
            params![task_id, date_str],
        )?;
        Ok(false)
    } else {
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO task_completions (task_id, completed_date, completed_at) VALUES (?1, ?2, ?3)",
            params![task_id, date_str, now],
        )?;
        Ok(true)
    }
}

pub fn delete_task(conn: &Connection, id: &str) -> Result<(), AppError> {
    conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn increment_task_pomodoro(conn: &Connection, id: &str) -> Result<i32, AppError> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE tasks SET pomodoro_completed = pomodoro_completed + 1, updated_at = ?1 WHERE id = ?2",
        params![now, id],
    )?;
    let count: i32 = conn.query_row(
        "SELECT pomodoro_completed FROM tasks WHERE id = ?1",
        params![id],
        |r| r.get(0),
    )?;
    Ok(count)
}

pub fn list_recurring_tasks(conn: &Connection) -> Result<Vec<Task>, AppError> {
    let mut stmt = conn.prepare(
        "SELECT
            id, title, notes, kind, recurrence_days, due_date,
            scheduled_time, priority, pomodoro_minutes, pomodoro_completed,
            created_at, updated_at, board_x, board_y, board_w, board_h, note_color, note_rotation
         FROM tasks
         WHERE archived = 0 AND kind IN ('daily', 'weekly')
         ORDER BY
            CASE WHEN scheduled_time IS NULL OR scheduled_time = '' THEN 1 ELSE 0 END ASC,
            scheduled_time ASC,
            priority DESC,
            created_at ASC",
    )?;

    let rows = stmt.query_map([], |row| {
        let recurrence_raw: Option<String> = row.get(4)?;
        let recurrence_days: Vec<u8> = recurrence_raw
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .unwrap_or_default();

        Ok(Task {
            id: row.get(0)?,
            title: row.get(1)?,
            notes: row.get(2)?,
            kind: row.get(3)?,
            recurrence_days,
            due_date: row.get(5)?,
            scheduled_time: row.get(6)?,
            priority: row.get(7)?,
            pomodoro_minutes: row.get(8)?,
            pomodoro_completed: row.get(9)?,
            completed: false,
            overdue: false,
            board_x: row.get(12)?,
            board_y: row.get(13)?,
            board_w: row.get(14)?,
            board_h: row.get(15)?,
            note_color: row
                .get::<_, Option<String>>(16)?
                .unwrap_or_else(|| "paper".to_string()),
            note_rotation: row.get::<_, Option<f64>>(17)?.unwrap_or(0.0),
            created_at: row.get(10)?,
            updated_at: row.get(11)?,
        })
    })?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn duplicate_weekday_routine(
    conn: &Connection,
    from_weekday: u8,
    to_weekday: u8,
) -> Result<usize, AppError> {
    if !(1..=7).contains(&from_weekday) || !(1..=7).contains(&to_weekday) {
        return Err(AppError::InvalidInput(
            "Dia da semana inválido (esperado 1 a 7).".to_string(),
        ));
    }
    if from_weekday == to_weekday {
        return Err(AppError::InvalidInput(
            "Escolha um dia de destino diferente do dia de origem.".to_string(),
        ));
    }

    let recurring = list_recurring_tasks(conn)?;

    let existing_target_keys: std::collections::HashSet<(String, Option<String>)> = recurring
        .iter()
        .filter(|t| t.kind == "daily" || (t.kind == "weekly" && t.recurrence_days.contains(&to_weekday)))
        .map(|t| (t.title.trim().to_ascii_lowercase(), t.scheduled_time.clone()))
        .collect();

    let source_items: Vec<&Task> = recurring
        .iter()
        .filter(|t| t.kind == "weekly" && t.recurrence_days.contains(&from_weekday))
        .collect();

    let mut created = 0usize;
    let now = Utc::now().to_rfc3339();
    let target_days_json = serde_json::to_string(&vec![to_weekday]).unwrap_or_else(|_| "[]".to_string());

    for item in source_items {
        let key = (item.title.trim().to_ascii_lowercase(), item.scheduled_time.clone());
        if existing_target_keys.contains(&key) {
            continue;
        }
        let new_id = Uuid::new_v4().to_string();
        let rot = subtle_rotation_from_id(&new_id);
        conn.execute(
            "INSERT INTO tasks (
                id, title, notes, kind, recurrence_days, due_date,
                scheduled_time, priority, pomodoro_minutes, pomodoro_completed,
                archived, board_x, board_y, board_w, board_h, note_color, note_rotation, created_at, updated_at
            ) VALUES (?1, ?2, ?3, 'weekly', ?4, NULL, ?5, ?6, ?7, 0, 0, NULL, NULL, NULL, NULL, ?8, ?9, ?10, ?10)",
            params![
                new_id,
                item.title,
                item.notes,
                target_days_json,
                item.scheduled_time,
                item.priority,
                item.pomodoro_minutes,
                item.note_color,
                rot,
                now
            ],
        )?;
        created += 1;
    }

    Ok(created)
}
