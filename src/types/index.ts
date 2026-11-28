export type TabId = "today" | "shortcuts" | "organizer" | "cleaner" | "settings";

export type TaskKind = "once" | "daily" | "weekly";

export type NoteColor = "paper" | "sage" | "amber" | "crimson" | "slate";

export interface Task {
  id: string;
  title: string;
  notes: string | null;
  kind: TaskKind;
  recurrenceDays: number[];
  dueDate: string | null;
  scheduledTime: string | null;
  priority: number; // 0 = Low, 1 = Normal, 2 = High
  pomodoroMinutes: number;
  pomodoroCompleted: number;
  completed: boolean;
  overdue: boolean;
  boardX: number | null;
  boardY: number | null;
  boardW: number | null;
  boardH: number | null;
  noteColor: NoteColor;
  noteRotation: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskInput {
  title: string;
  notes?: string | null;
  kind?: TaskKind;
  recurrenceDays?: number[];
  dueDate?: string | null;
  scheduledTime?: string | null;
  priority?: number;
  pomodoroMinutes?: number;
  noteColor?: NoteColor;
}

export interface UpdateTaskInput {
  title?: string;
  notes?: string | null;
  kind?: TaskKind;
  recurrenceDays?: number[];
  dueDate?: string | null;
  scheduledTime?: string | null;
  priority?: number;
  pomodoroMinutes?: number;
  noteColor?: NoteColor;
}

export interface BoardLayoutUpdate {
  id: string;
  boardX: number;
  boardY: number;
  boardW?: number | null;
  boardH?: number | null;
  noteColor?: NoteColor;
}

export interface CustomAppLogo {
  key: string;
  label: string;
  fileName: string;
  dataUrl: string;
}

export type ShortcutType = "app" | "folder" | "url";

export interface Shortcut {
  id: string;
  name: string;
  targetType: ShortcutType;
  targetPath: string;
  icon: string | null;
  category: string;
  sortOrder: number;
  createdAt: string;
}

export interface UpsertShortcutInput {
  id?: string | null;
  name: string;
  targetType: ShortcutType;
  targetPath: string;
  icon?: string | null;
  category?: string | null;
  sortOrder?: number;
}

export interface ManagedFolder {
  id: string;
  path: string;
  label: string;
  enabled: boolean;
  autoWatch: boolean;
  autoWatchMode: string;
  createdAt: string;
}

export interface SuggestedFolder {
  label: string;
  path: string;
}

export type RuleMatchType = "category" | "extensions" | "age_days";

export interface OrganizerRule {
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  matchType: RuleMatchType;
  matchValue: string;
  destinationSubfolder: string;
  createdAt: string;
}

export interface UpsertRuleInput {
  id?: string | null;
  name: string;
  enabled?: boolean;
  priority?: number;
  matchType: RuleMatchType;
  matchValue: string;
  destinationSubfolder: string;
}

export interface PreviewMove {
  fileName: string;
  sourcePath: string;
  destPath: string;
  relativeDest: string;
  ruleName: string;
  fileSize: number;
  renamedOnConflict: boolean;
}

export interface PreviewResult {
  folderId: string;
  folderPath: string;
  totalScanned: number;
  moves: PreviewMove[];
  ignoredCount: number;
}

export interface ExecuteResult {
  runId: string;
  folderPath: string;
  filesMoved: number;
  filesSkipped: number;
  warnings: string[];
}

export interface OrganizerRun {
  id: string;
  folderId: string | null;
  folderPath: string;
  executedAt: string;
  filesMoved: number;
  filesSkipped: number;
  undoneAt: string | null;
}

export interface UndoResult {
  runId: string;
  filesRestored: number;
  filesMissing: number;
  warnings: string[];
}

export interface CleanupSampleItem {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedAt: string | null;
}

export interface CleanupCategory {
  id: string;
  name: string;
  description: string;
  fileCount: number;
  totalBytes: number;
  selectedByDefault: boolean;
  sampleItems: CleanupSampleItem[];
  paths: string[];
}

export interface CleanupScanResult {
  driveLabel: string;
  scannedAt: string;
  totalBytes: number;
  totalFiles: number;
  categories: CleanupCategory[];
}

export interface CleanupExecuteResult {
  runId: string;
  filesRemoved: number;
  bytesFreed: number;
  skippedInUse: number;
  usedRecycleBin: boolean;
  warnings: string[];
}

export interface DiskStatus {
  driveLabel: string;
  mountPoint: string;
  name: string;
  isSystemDrive: boolean;
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  usedPercent: number;
}

export interface LastCleanupInfo {
  executedAt: string;
  filesRemoved: number;
  bytesFreed: number;
  usedRecycleBin: boolean;
}

export interface CleanupReminderInfo {
  reclaimableBytes: number;
  thresholdBytes: number;
  shouldRemind: boolean;
}

export type ThemeMode = "system" | "dark" | "light";

export type DisplayFontKey = "compacta" | "anton" | "barlow" | "system";
export type BodyFontKey = "aktiv" | "barlow" | "plex" | "system";
export type NoteFontKey = "feltpen" | "kalam" | "special-elite" | "aktiv";

export interface ThemeTokens {
  bgApp: string;
  bgSurface: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  glassOpacity: number; // 0.36..0.90
  glassBlur: number; // 0..22 px
  radiusPanel: number; // 12..16 px
  radiusControl: number; // 8..10 px
  performanceMode: boolean;
  grainOpacity: number; // 0..0.05
  displayFont: DisplayFontKey;
  bodyFont: BodyFontKey;
  noteFont: NoteFontKey;
  isDark: boolean;
}

export interface ThemeConfig {
  presetId: string;
  tokens: ThemeTokens;
}

export interface ThemePreset {
  id: string;
  name: string;
  subtitle: string;
  tokens: ThemeTokens;
}

export interface AppSettings {
  theme: ThemeMode;
  themeConfig: string | null;
  pomodoroMinutes: number;
  oldInstallersDays: number;
  oldFilesDays: number;
  globalShortcut: string;
  minimizeToTray: boolean;
  userName: string;
}

export interface UpdateSettingsInput {
  theme?: ThemeMode;
  themeConfig?: string;
  pomodoroMinutes?: number;
  oldInstallersDays?: number;
  oldFilesDays?: number;
  globalShortcut?: string;
  minimizeToTray?: boolean;
  userName?: string;
}
