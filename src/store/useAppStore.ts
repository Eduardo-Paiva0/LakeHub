// Estado global do LakeHub (Zustand).
// Guarda aba ativa, tema, tarefas, atalhos, logos personalizadas, status do disco e avisos (toasts).
import { create } from "zustand";
import { api } from "../lib/tauri";
import { getTodayIsoDate } from "../lib/format";
import {
  DEFAULT_THEME_CONFIG,
  THEME_PRESETS,
  applyThemeTokens,
  cacheThemeConfig,
  loadCachedThemeConfig,
  normalizeThemeConfig,
  parseThemeConfig,
} from "../lib/theme";
import type {
  AppSettings,
  CleanupReminderInfo,
  CustomAppLogo,
  DiskStatus,
  LastCleanupInfo,
  Shortcut,
  TabId,
  Task,
  ThemeConfig,
  ThemeTokens,
} from "../types";

export interface ToastMessage {
  id: string;
  text: string;
  tone: "info" | "success" | "error";
}

interface AppState {
  activeTab: TabId;
  introCompleted: boolean;
  sidebarCollapsed: boolean;
  quickSearchOpen: boolean;
  settings: AppSettings;
  themeConfig: ThemeConfig;
  disks: DiskStatus[];
  selectedDrive: string;
  diskStatus: DiskStatus | null;
  lastCleanup: LastCleanupInfo | null;
  cleanupReminder: CleanupReminderInfo | null;
  tasks: Task[];
  recurringTasks: Task[];
  shortcuts: Shortcut[];
  customLogos: CustomAppLogo[];
  loadingBootstrap: boolean;
  toasts: ToastMessage[];

  setActiveTab: (tab: TabId) => void;
  markIntroCompleted: () => void;
  toggleSidebarCollapsed: () => void;
  setSelectedDrive: (driveLabel: string) => void;
  refreshDisks: () => Promise<void>;
  setQuickSearchOpen: (open: boolean) => void;
  pushToast: (text: string, tone?: ToastMessage["tone"]) => void;
  dismissToast: (id: string) => void;

  bootstrap: () => Promise<void>;
  refreshTasks: () => Promise<void>;
  refreshRecurringTasks: () => Promise<void>;
  refreshAllTasks: () => Promise<void>;
  refreshShortcuts: () => Promise<void>;
  refreshCustomLogos: () => Promise<void>;
  refreshSystemStatus: () => Promise<void>;
  refreshCleanupReminder: () => Promise<void>;

  previewThemeTokens: (config: ThemeConfig) => void;
  saveThemeConfig: (config: ThemeConfig) => Promise<void>;
  selectThemePreset: (presetId: string) => Promise<void>;
  resetThemeToDefault: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  themeConfig: null,
  pomodoroMinutes: 25,
  oldInstallersDays: 30,
  oldFilesDays: 90,
  globalShortcut: "Alt+Space",
  minimizeToTray: true,
  userName: "",
};

function readInitialSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem("lakehub_sidebar_collapsed") === "1";
  } catch {
    return false;
  }
}

function readInitialSelectedDrive(): string {
  try {
    return window.localStorage.getItem("lakehub_selected_drive") || "C:";
  } catch {
    return "C:";
  }
}

function pickActiveDisk(disks: DiskStatus[], preferred: string): DiskStatus | null {
  if (disks.length === 0) return null;
  const clean = preferred.trim().toUpperCase();
  return (
    disks.find((d) => d.driveLabel.toUpperCase() === clean) ??
    disks.find((d) => d.isSystemDrive) ??
    disks[0]
  );
}

export const useAppStore = create<AppState>((set, get) => ({
  activeTab: "today",
  introCompleted: false,
  sidebarCollapsed: readInitialSidebarCollapsed(),
  quickSearchOpen: false,
  settings: DEFAULT_SETTINGS,
  themeConfig: loadCachedThemeConfig() ?? DEFAULT_THEME_CONFIG,
  disks: [],
  selectedDrive: readInitialSelectedDrive(),
  diskStatus: null,
  lastCleanup: null,
  cleanupReminder: null,
  tasks: [],
  recurringTasks: [],
  shortcuts: [],
  customLogos: [],
  loadingBootstrap: true,
  toasts: [],

  setActiveTab: (tab) =>
    set((s) => ({
      activeTab: tab,
      introCompleted: s.introCompleted || tab !== s.activeTab,
    })),

  markIntroCompleted: () =>
    set((s) => (s.introCompleted ? s : { introCompleted: true })),

  toggleSidebarCollapsed: () =>
    set((s) => {
      const next = !s.sidebarCollapsed;
      try {
        window.localStorage.setItem("lakehub_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return { sidebarCollapsed: next };
    }),

  setSelectedDrive: (driveLabel) => {
    const clean = driveLabel.trim().toUpperCase();
    try {
      window.localStorage.setItem("lakehub_selected_drive", clean);
    } catch {
      // ignore storage errors
    }
    const active = pickActiveDisk(get().disks, clean);
    set({
      selectedDrive: active?.driveLabel ?? clean,
      diskStatus: active,
    });
    void get().refreshCleanupReminder();
  },

  refreshDisks: async () => {
    try {
      const disks = await api.listDisks();
      const active = pickActiveDisk(disks, get().selectedDrive);
      set({
        disks,
        selectedDrive: active?.driveLabel ?? get().selectedDrive,
        diskStatus: active,
      });
    } catch {
      // ignore silent refresh errors
    }
  },

  setQuickSearchOpen: (open) => set({ quickSearchOpen: open }),

  pushToast: (text, tone = "info") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3400);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  // Carregamento inicial em paralelo: busca tudo do backend Rust sem travar a abertura.
  // Cada chamada tem .catch próprio para uma falha isolada não derrubar o resto nem resetar o tema.
  bootstrap: async () => {
    try {
      const today = getTodayIsoDate();
      const cachedTheme = loadCachedThemeConfig();

      const [
        settings,
        tasks,
        recurringTasks,
        shortcuts,
        customLogos,
        disks,
        lastCleanup,
      ] = await Promise.all([
        api.getSettings().catch(() => null),
        api.listTasksForDate(today).catch(() => [] as Task[]),
        api.listRecurringTasks().catch(() => [] as Task[]),
        api.listShortcuts().catch(() => [] as Shortcut[]),
        api.listCustomAppLogos().catch(() => [] as CustomAppLogo[]),
        api.listDisks().catch(() => [] as DiskStatus[]),
        api.getLastCleanup().catch(() => null),
      ]);

      const activeDisk = pickActiveDisk(disks, get().selectedDrive);

      let resolvedTheme: ThemeConfig;
      if (settings?.themeConfig && settings.themeConfig.trim().length > 0) {
        resolvedTheme = parseThemeConfig(settings.themeConfig);
        cacheThemeConfig(resolvedTheme);
      } else if (cachedTheme) {
        resolvedTheme = cachedTheme;
        // Backfill cached theme into SQLite so both stores stay in sync
        void api
          .updateSettings({
            theme: cachedTheme.tokens.isDark ? "dark" : "light",
            themeConfig: JSON.stringify(cachedTheme),
          })
          .catch(() => {});
      } else {
        resolvedTheme = {
          presetId: DEFAULT_THEME_CONFIG.presetId,
          tokens: { ...DEFAULT_THEME_CONFIG.tokens },
        };
      }

      applyThemeTokens(resolvedTheme.tokens);

      set({
        settings: settings ?? DEFAULT_SETTINGS,
        themeConfig: resolvedTheme,
        tasks,
        recurringTasks,
        shortcuts,
        customLogos,
        disks,
        selectedDrive: activeDisk?.driveLabel ?? get().selectedDrive,
        diskStatus: activeDisk,
        lastCleanup,
        loadingBootstrap: false,
      });

      window.setTimeout(() => {
        get().refreshCleanupReminder();
      }, 350);
    } catch (err) {
      const fallback = loadCachedThemeConfig() ?? DEFAULT_THEME_CONFIG;
      applyThemeTokens(fallback.tokens);
      set({ themeConfig: fallback, loadingBootstrap: false });
      get().pushToast(`Falha ao carregar dados: ${String(err)}`, "error");
    }
  },

  refreshTasks: async () => {
    const tasks = await api.listTasksForDate(getTodayIsoDate());
    set({ tasks });
  },

  refreshRecurringTasks: async () => {
    const recurringTasks = await api.listRecurringTasks();
    set({ recurringTasks });
  },

  refreshAllTasks: async () => {
    const [tasks, recurringTasks] = await Promise.all([
      api.listTasksForDate(getTodayIsoDate()),
      api.listRecurringTasks(),
    ]);
    set({ tasks, recurringTasks });
  },

  refreshShortcuts: async () => {
    const shortcuts = await api.listShortcuts();
    set({ shortcuts });
  },

  refreshCustomLogos: async () => {
    try {
      const customLogos = await api.listCustomAppLogos();
      set({ customLogos });
    } catch {
      // ignore silently
    }
  },

  refreshSystemStatus: async () => {
    const [disks, lastCleanup] = await Promise.all([
      api.listDisks().catch(() => [] as DiskStatus[]),
      api.getLastCleanup().catch(() => null),
    ]);
    const activeDisk = pickActiveDisk(disks, get().selectedDrive);
    set({
      disks,
      selectedDrive: activeDisk?.driveLabel ?? get().selectedDrive,
      diskStatus: activeDisk,
      lastCleanup,
    });
    get().refreshCleanupReminder();
  },

  refreshCleanupReminder: async () => {
    try {
      const cleanupReminder = await api.getCleanupReminder(get().selectedDrive);
      set({ cleanupReminder });
    } catch {
      // ignore silent errors
    }
  },

  previewThemeTokens: (config) => {
    const normalized = normalizeThemeConfig(config);
    applyThemeTokens(normalized.tokens);
    cacheThemeConfig(normalized);
    set({ themeConfig: normalized });
  },

  saveThemeConfig: async (config) => {
    const normalized = normalizeThemeConfig(config);
    applyThemeTokens(normalized.tokens);
    cacheThemeConfig(normalized);
    set({ themeConfig: normalized });
    const serialized = JSON.stringify(normalized);
    const updated = await api.updateSettings({
      theme: normalized.tokens.isDark ? "dark" : "light",
      themeConfig: serialized,
    });
    set({ settings: updated });
  },

  selectThemePreset: async (presetId) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId) ?? THEME_PRESETS[0];
    const config: ThemeConfig = {
      presetId: preset.id,
      tokens: { ...preset.tokens } as ThemeTokens,
    };
    await get().saveThemeConfig(config);
  },

  resetThemeToDefault: async () => {
    const def: ThemeConfig = {
      presetId: DEFAULT_THEME_CONFIG.presetId,
      tokens: { ...DEFAULT_THEME_CONFIG.tokens },
    };
    await get().saveThemeConfig(def);
  },

  updateSettings: async (patch) => {
    const updated = await api.updateSettings({
      theme: patch.theme,
      themeConfig: patch.themeConfig ?? undefined,
      pomodoroMinutes: patch.pomodoroMinutes,
      oldInstallersDays: patch.oldInstallersDays,
      oldFilesDays: patch.oldFilesDays,
      globalShortcut: patch.globalShortcut,
      minimizeToTray: patch.minimizeToTray,
      userName: patch.userName,
    });
    set({ settings: updated });
  },
}));
