// Ponte tipada entre o frontend (React) e o backend nativo em Rust via IPC do Tauri.
// Cada função aqui chama um #[tauri::command] registrado em src-tauri/src/lib.rs.
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  BoardLayoutUpdate,
  CleanupExecuteResult,
  CleanupReminderInfo,
  CleanupScanResult,
  CreateTaskInput,
  CustomAppLogo,
  DiskStatus,
  ExecuteResult,
  LastCleanupInfo,
  ManagedFolder,
  OrganizerRule,
  OrganizerRun,
  PreviewResult,
  Shortcut,
  SuggestedFolder,
  Task,
  UndoResult,
  UpdateSettingsInput,
  UpdateTaskInput,
  UpsertRuleInput,
  UpsertShortcutInput,
} from "../types";

export const api = {
  // Tasks & Weekly Routine
  listTasksForDate: (date: string) => invoke<Task[]>("list_tasks_for_date", { date }),
  listRecurringTasks: () => invoke<Task[]>("list_recurring_tasks"),
  createTask: (input: CreateTaskInput) => invoke<Task>("create_task", { input }),
  updateTask: (id: string, input: UpdateTaskInput) => invoke<void>("update_task", { id, input }),
  toggleTaskCompletion: (id: string, date: string) =>
    invoke<boolean>("toggle_task_completion", { id, date }),
  deleteTask: (id: string) => invoke<void>("delete_task", { id }),
  incrementTaskPomodoro: (id: string) => invoke<number>("increment_task_pomodoro", { id }),
  duplicateWeekdayRoutine: (fromWeekday: number, toWeekday: number) =>
    invoke<number>("duplicate_weekday_routine", { fromWeekday, toWeekday }),
  updateTaskBoardLayout: (update: BoardLayoutUpdate) =>
    invoke<void>("update_task_board_layout", { update }),
  batchUpdateBoardPositions: (updates: BoardLayoutUpdate[]) =>
    invoke<void>("batch_update_board_positions", { updates }),

  // Launcher
  listShortcuts: () => invoke<Shortcut[]>("list_shortcuts"),
  upsertShortcut: (input: UpsertShortcutInput) => invoke<Shortcut>("upsert_shortcut", { input }),
  deleteShortcut: (id: string) => invoke<void>("delete_shortcut", { id }),
  openShortcut: (id: string) => invoke<void>("open_shortcut", { id }),
  listCustomAppLogos: () => invoke<CustomAppLogo[]>("list_custom_app_logos"),
  openLogosFolder: () => invoke<string>("open_logos_folder"),

  // Organizer
  listManagedFolders: () => invoke<ManagedFolder[]>("list_managed_folders"),
  addManagedFolder: (path: string, label?: string) =>
    invoke<ManagedFolder>("add_managed_folder", { input: { path, label } }),
  removeManagedFolder: (id: string) => invoke<void>("remove_managed_folder", { id }),
  listOrganizerRules: () => invoke<OrganizerRule[]>("list_organizer_rules"),
  upsertOrganizerRule: (input: UpsertRuleInput) =>
    invoke<OrganizerRule>("upsert_organizer_rule", { input }),
  deleteOrganizerRule: (id: string) => invoke<void>("delete_organizer_rule", { id }),
  previewOrganization: (folderId: string) =>
    invoke<PreviewResult>("preview_organization", { folderId }),
  executeOrganization: (folderId: string) =>
    invoke<ExecuteResult>("execute_organization", { folderId }),
  listOrganizerHistory: () => invoke<OrganizerRun[]>("list_organizer_history"),
  undoOrganization: (runId: string) => invoke<UndoResult>("undo_organization", { runId }),

  // Cleaner
  scanCleanupTargets: (options?: {
    drive?: string;
    extraFolders?: string[];
    oldInstallersDays?: number;
    oldFilesDays?: number;
  }) => invoke<CleanupScanResult>("scan_cleanup_targets", { options: options ?? null }),
  executeCleanup: (request: {
    categoryIds: string[];
    pathsByCategory: Record<string, string[]>;
    permanent: boolean;
  }) => invoke<CleanupExecuteResult>("execute_cleanup", { request }),
  listDisks: () => invoke<DiskStatus[]>("list_disks"),
  getDiskStatus: () => invoke<DiskStatus>("get_disk_status"),
  getLastCleanup: () => invoke<LastCleanupInfo | null>("get_last_cleanup"),
  getCleanupReminder: (drive?: string) =>
    invoke<CleanupReminderInfo>("get_cleanup_reminder", { drive: drive ?? null }),

  // System & Settings
  getSettings: () => invoke<AppSettings>("get_settings"),
  updateSettings: (input: UpdateSettingsInput) =>
    invoke<AppSettings>("update_settings", { input }),
  getSuggestedFolders: (drive?: string) =>
    invoke<SuggestedFolder[]>("get_suggested_folders", { drive: drive ?? null }),

  // Native Dialogs
  pickFolder: async (title = "Escolher pasta", defaultPath?: string): Promise<string | null> => {
    const res = await open({ directory: true, multiple: false, title, defaultPath });
    return typeof res === "string" ? res : null;
  },
  pickFile: async (title = "Escolher aplicativo ou arquivo"): Promise<string | null> => {
    const res = await open({ directory: false, multiple: false, title });
    return typeof res === "string" ? res : null;
  },
};
