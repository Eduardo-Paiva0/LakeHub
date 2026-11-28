// Sistema de temas e design tokens do LakeHub.
// Define os presets prontos, valida cores hexadecimais e injeta as variáveis CSS no elemento raiz (<html>).
import type {
  BodyFontKey,
  DisplayFontKey,
  NoteFontKey,
  ThemeConfig,
  ThemePreset,
  ThemeTokens,
} from "../types";

export const DISPLAY_FONTS: Record<DisplayFontKey, { label: string; stack: string }> = {
  compacta: {
    label: "Compacta Bold (Alan Wake II)",
    stack: '"Compacta", "Anton", "Barlow Condensed", sans-serif',
  },
  anton: {
    label: "Anton (Fallback Condensada)",
    stack: '"Anton", "Barlow Condensed", sans-serif',
  },
  barlow: {
    label: "Barlow Condensed",
    stack: '"Barlow Condensed", "Segoe UI", sans-serif',
  },
  system: {
    label: "Sistema Windows",
    stack: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif',
  },
};

export const BODY_FONTS: Record<BodyFontKey, { label: string; stack: string }> = {
  aktiv: {
    label: "Aktiv Grotesk (Principal)",
    stack: '"Aktiv Grotesk Condensed", "Barlow Condensed", "IBM Plex Sans", sans-serif',
  },
  barlow: {
    label: "Barlow Condensed",
    stack: '"Barlow Condensed", "IBM Plex Sans", sans-serif',
  },
  plex: {
    label: "IBM Plex Sans",
    stack: '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif',
  },
  system: {
    label: "Segoe UI (Sistema)",
    stack: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
  },
};

export const NOTE_FONTS: Record<NoteFontKey, { label: string; stack: string }> = {
  feltpen: {
    label: "Feltpen (Post-it)",
    stack: '"Feltpen", "Kalam", cursive',
  },
  kalam: {
    label: "Kalam (Manuscrita)",
    stack: '"Kalam", "Feltpen", cursive',
  },
  "special-elite": {
    label: "Special Elite (Máquina de Escrever)",
    stack: '"Special Elite", "IBM Plex Mono", monospace',
  },
  aktiv: {
    label: "Aktiv Grotesk (Limpa)",
    stack: '"Aktiv Grotesk Condensed", "IBM Plex Sans", sans-serif',
  },
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "dark-place-glass",
    name: "Dark Place",
    subtitle: "Escuro florestal com bruma sálvia e destaque carmesim",
    tokens: {
      bgApp: "#080C0B",
      bgSurface: "#111917",
      textPrimary: "#D7E0DA",
      textMuted: "#8FA39A",
      accent: "#D11F2D",
      accentHover: "#E52D3B",
      glassOpacity: 0.58,
      glassBlur: 14,
      radiusPanel: 14,
      radiusControl: 9,
      performanceMode: false,
      grainOpacity: 0.024,
      displayFont: "compacta",
      bodyFont: "aktiv",
      noteFont: "feltpen",
      isDark: true,
    },
  },
  {
    id: "bright-falls-mist",
    name: "Bright Falls",
    subtitle: "Claro fosco em tons de névoa sálvia",
    tokens: {
      bgApp: "#DFE7E2",
      bgSurface: "#F4F7F5",
      textPrimary: "#141D1A",
      textMuted: "#556860",
      accent: "#B81926",
      accentHover: "#D11F2D",
      glassOpacity: 0.72,
      glassBlur: 14,
      radiusPanel: 14,
      radiusControl: 9,
      performanceMode: false,
      grainOpacity: 0.015,
      displayFont: "compacta",
      bodyFont: "aktiv",
      noteFont: "feltpen",
      isDark: false,
    },
  },
  {
    id: "cauldron-amber",
    name: "Cauldron Lake",
    subtitle: "Escuro noturno com destaque âmbar suave",
    tokens: {
      bgApp: "#070B0A",
      bgSurface: "#101817",
      textPrimary: "#D4DFDA",
      textMuted: "#849A91",
      accent: "#C9892B",
      accentHover: "#DE9C39",
      glassOpacity: 0.58,
      glassBlur: 14,
      radiusPanel: 14,
      radiusControl: 9,
      performanceMode: false,
      grainOpacity: 0.024,
      displayFont: "compacta",
      bodyFont: "aktiv",
      noteFont: "feltpen",
      isDark: true,
    },
  },
];

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  presetId: THEME_PRESETS[0].id,
  tokens: { ...THEME_PRESETS[0].tokens },
};

const THEME_STORAGE_KEY = "lakehub_theme_config_v1";

export function normalizeHexColor(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const clean = value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const expanded = clean
      .split("")
      .map((c) => c + c)
      .join("")
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toUpperCase()}`;
  }
  return fallback;
}

export function normalizeThemeConfig(config: ThemeConfig): ThemeConfig {
  const basePreset =
    THEME_PRESETS.find((p) => p.id === config.presetId) ?? THEME_PRESETS[0];
  const bgApp = normalizeHexColor(config.tokens.bgApp, basePreset.tokens.bgApp);
  const bgSurface = normalizeHexColor(config.tokens.bgSurface, basePreset.tokens.bgSurface);
  const textPrimary = normalizeHexColor(config.tokens.textPrimary, basePreset.tokens.textPrimary);
  const textMuted = normalizeHexColor(config.tokens.textMuted, basePreset.tokens.textMuted);
  const accent = normalizeHexColor(config.tokens.accent, basePreset.tokens.accent);
  const accentHover = normalizeHexColor(
    config.tokens.accentHover,
    computeHoverAccent(accent)
  );
  return {
    presetId: config.presetId || DEFAULT_THEME_CONFIG.presetId,
    tokens: {
      ...basePreset.tokens,
      ...config.tokens,
      bgApp,
      bgSurface,
      textPrimary,
      textMuted,
      accent,
      accentHover,
      isDark: deriveLuminanceIsDark(bgApp),
    },
  };
}

export function cacheThemeConfig(config: ThemeConfig): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(normalizeThemeConfig(config)));
  } catch {
    // ignore storage errors
  }
}

export function loadCachedThemeConfig(): ThemeConfig | null {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw || !raw.trim()) return null;
    return parseThemeConfig(raw);
  } catch {
    return null;
  }
}

export function parseThemeConfig(raw: string | null | undefined): ThemeConfig {
  if (!raw || !raw.trim()) {
    return {
      presetId: DEFAULT_THEME_CONFIG.presetId,
      tokens: { ...DEFAULT_THEME_CONFIG.tokens },
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ThemeConfig>;
    // Upgrade legacy non-glass preset cleanly to Dark Place Glass
    if (
      !parsed.presetId ||
      parsed.presetId === "alan-wake-noir" ||
      typeof parsed.tokens?.glassBlur !== "number"
    ) {
      return {
        presetId: DEFAULT_THEME_CONFIG.presetId,
        tokens: { ...DEFAULT_THEME_CONFIG.tokens },
      };
    }

    const basePreset =
      THEME_PRESETS.find((p) => p.id === parsed.presetId) ?? THEME_PRESETS[0];
    const mergedTokens: ThemeTokens = {
      ...basePreset.tokens,
      ...(parsed.tokens ?? {}),
    };
    if (parsed.presetId !== "custom" && !parsed.tokens?.noteFont) {
      mergedTokens.noteFont = "feltpen";
    } else if (parsed.presetId !== "custom" && parsed.tokens?.noteFont === "kalam") {
      mergedTokens.noteFont = "feltpen";
    }
    return normalizeThemeConfig({
      presetId: parsed.presetId,
      tokens: mergedTokens,
    });
  } catch {
    return {
      presetId: DEFAULT_THEME_CONFIG.presetId,
      tokens: { ...DEFAULT_THEME_CONFIG.tokens },
    };
  }
}

export function hexToRgbString(hex: string, fallback = "17, 25, 23"): string {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return fallback;
  }
  const n = parseInt(full, 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export function computeHoverAccent(hex: string): string {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
  const n = parseInt(clean, 16);
  const bump = (v: number) => Math.min(255, Math.round(v + (255 - v) * 0.14));
  const r = bump((n >> 16) & 255);
  const g = bump((n >> 8) & 255);
  const b = bump(n & 255);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

export function deriveLuminanceIsDark(hex: string): boolean {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return true;
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.5;
}

export function applyThemeTokens(tokens: ThemeTokens) {
  const root = document.documentElement;
  const isDark = deriveLuminanceIsDark(tokens.bgApp);
  const perf = Boolean(tokens.performanceMode);

  root.classList.toggle("dark", isDark);
  root.dataset.performance = perf ? "true" : "false";
  root.style.colorScheme = isDark ? "dark" : "light";

  const surfaceRgb = hexToRgbString(tokens.bgSurface, isDark ? "17, 25, 23" : "244, 247, 245");
  const accentRgb = hexToRgbString(tokens.accent, "209, 31, 45");
  const effectiveOpacity = perf ? 0.96 : tokens.glassOpacity;
  const effectiveBlur = perf ? 0 : tokens.glassBlur;

  root.style.setProperty("--bg-app", tokens.bgApp);
  root.style.setProperty("--bg-surface", tokens.bgSurface);
  root.style.setProperty("--glass-rgb", surfaceRgb);
  root.style.setProperty("--glass-opacity", String(effectiveOpacity));
  root.style.setProperty("--glass-blur", `${effectiveBlur}px`);
  root.style.setProperty(
    "--glass-border",
    isDark ? "rgba(210, 224, 217, 0.11)" : "rgba(20, 29, 26, 0.11)"
  );
  root.style.setProperty(
    "--glass-border-top",
    isDark ? "rgba(215, 230, 223, 0.19)" : "rgba(255, 255, 255, 0.85)"
  );
  root.style.setProperty(
    "--glass-border-hover",
    isDark ? "rgba(215, 230, 223, 0.24)" : "rgba(20, 29, 26, 0.22)"
  );
  root.style.setProperty(
    "--glass-highlight",
    isDark ? "rgba(255, 255, 255, 0.09)" : "rgba(255, 255, 255, 0.75)"
  );
  root.style.setProperty(
    "--item-surface",
    isDark ? "rgba(255, 255, 255, 0.025)" : "rgba(20, 29, 26, 0.03)"
  );
  root.style.setProperty(
    "--item-surface-hover",
    isDark ? "rgba(255, 255, 255, 0.055)" : "rgba(20, 29, 26, 0.06)"
  );
  root.style.setProperty(
    "--border-subtle",
    isDark ? "rgba(210, 224, 217, 0.09)" : "rgba(20, 29, 26, 0.10)"
  );
  root.style.setProperty("--text-primary", tokens.textPrimary);
  root.style.setProperty("--text-muted", tokens.textMuted);
  root.style.setProperty("--accent", tokens.accent);
  root.style.setProperty("--accent-hover", tokens.accentHover || computeHoverAccent(tokens.accent));
  root.style.setProperty("--accent-rgb", accentRgb);

  root.style.setProperty("--radius-panel", `${tokens.radiusPanel}px`);
  root.style.setProperty("--radius-control", `${tokens.radiusControl}px`);
  root.style.setProperty("--grain-opacity", perf ? "0" : String(tokens.grainOpacity));

  root.style.setProperty(
    "--font-display",
    DISPLAY_FONTS[tokens.displayFont]?.stack ?? DISPLAY_FONTS.compacta.stack
  );
  root.style.setProperty(
    "--font-body",
    BODY_FONTS[tokens.bodyFont]?.stack ?? BODY_FONTS.aktiv.stack
  );
  root.style.setProperty(
    "--font-note",
    NOTE_FONTS[tokens.noteFont ?? "feltpen"]?.stack ?? NOTE_FONTS.feltpen.stack
  );
  root.style.setProperty(
    "--font-mono",
    '"IBM Plex Mono", "Cascadia Mono", Consolas, monospace'
  );
}
