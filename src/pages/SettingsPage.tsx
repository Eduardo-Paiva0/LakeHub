// Aba "Configurações" — personalização do tema (presets, cores, transparência, fontes e Modo Performance)
// e preferências gerais de rotina e limpeza. Mudanças de tema salvam automaticamente com pequeno debounce + flush ao sair.
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Gauge, Palette, RotateCcw, Save } from "lucide-react";
import {
  BODY_FONTS,
  DISPLAY_FONTS,
  NOTE_FONTS,
  THEME_PRESETS,
  computeHoverAccent,
  deriveLuminanceIsDark,
  normalizeHexColor,
} from "../lib/theme";
import { useAppStore } from "../store/useAppStore";
import type {
  BodyFontKey,
  DisplayFontKey,
  NoteFontKey,
  ThemeConfig,
  ThemeTokens,
} from "../types";

type ColorTokenKey = "bgApp" | "bgSurface" | "textPrimary" | "accent";

export function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const themeConfig = useAppStore((s) => s.themeConfig);
  const previewThemeTokens = useAppStore((s) => s.previewThemeTokens);
  const saveThemeConfig = useAppStore((s) => s.saveThemeConfig);
  const selectThemePreset = useAppStore((s) => s.selectThemePreset);
  const resetThemeToDefault = useAppStore((s) => s.resetThemeToDefault);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const pushToast = useAppStore((s) => s.pushToast);

  const [draftTheme, setDraftTheme] = useState<ThemeConfig>(themeConfig);
  const [hexInputs, setHexInputs] = useState<Record<ColorTokenKey, string>>({
    bgApp: themeConfig.tokens.bgApp,
    bgSurface: themeConfig.tokens.bgSurface,
    textPrimary: themeConfig.tokens.textPrimary,
    accent: themeConfig.tokens.accent,
  });
  const [themeSaveState, setThemeSaveState] = useState<"idle" | "saving" | "saved">("idle");

  const saveTimerRef = useRef<number | null>(null);
  const pendingThemeRef = useRef<ThemeConfig | null>(null);

  const [userName, setUserName] = useState(settings.userName);
  const [pomodoroMinutes, setPomodoroMinutes] = useState(settings.pomodoroMinutes);
  const [oldInstallersDays, setOldInstallersDays] = useState(settings.oldInstallersDays);
  const [oldFilesDays, setOldFilesDays] = useState(settings.oldFilesDays);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraftTheme(themeConfig);
    setHexInputs({
      bgApp: themeConfig.tokens.bgApp,
      bgSurface: themeConfig.tokens.bgSurface,
      textPrimary: themeConfig.tokens.textPrimary,
      accent: themeConfig.tokens.accent,
    });
  }, [themeConfig]);

  useEffect(() => {
    setUserName(settings.userName);
    setPomodoroMinutes(settings.pomodoroMinutes);
    setOldInstallersDays(settings.oldInstallersDays);
    setOldFilesDays(settings.oldFilesDays);
  }, [
    settings.userName,
    settings.pomodoroMinutes,
    settings.oldInstallersDays,
    settings.oldFilesDays,
  ]);

  const flushPendingTheme = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingThemeRef.current;
    if (!pending) return;
    pendingThemeRef.current = null;
    try {
      await saveThemeConfig(pending);
      setThemeSaveState("saved");
    } catch (err) {
      setThemeSaveState("idle");
      pushToast(`Não foi possível salvar o tema: ${String(err)}`, "error");
    }
  }, [saveThemeConfig, pushToast]);

  // Flush any debounced theme edit on tab switch / unmount / app close so colors are never lost
  useEffect(() => {
    const onBeforeUnload = () => {
      if (pendingThemeRef.current) {
        void saveThemeConfig(pendingThemeRef.current);
        pendingThemeRef.current = null;
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (pendingThemeRef.current) {
        void saveThemeConfig(pendingThemeRef.current);
        pendingThemeRef.current = null;
      }
    };
  }, [saveThemeConfig]);

  const scheduleAutoSaveTheme = useCallback(
    (nextConfig: ThemeConfig) => {
      pendingThemeRef.current = nextConfig;
      setThemeSaveState("saving");
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void flushPendingTheme();
      }, 240);
    },
    [flushPendingTheme]
  );

  const patchToken = <K extends keyof ThemeTokens>(key: K, value: ThemeTokens[K]) => {
    const nextTokens: ThemeTokens = {
      ...draftTheme.tokens,
      [key]: value,
    };
    if (key === "accent" && typeof value === "string") {
      nextTokens.accentHover = computeHoverAccent(value);
    }
    if (key === "bgApp" && typeof value === "string") {
      nextTokens.isDark = deriveLuminanceIsDark(value);
    }
    const nextConfig: ThemeConfig = {
      presetId: "custom",
      tokens: nextTokens,
    };
    setDraftTheme(nextConfig);
    previewThemeTokens(nextConfig);
    scheduleAutoSaveTheme(nextConfig);
  };

  const handleTogglePerformanceMode = async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingThemeRef.current = null;
    const nextConfig: ThemeConfig = {
      ...draftTheme,
      tokens: {
        ...draftTheme.tokens,
        performanceMode: !draftTheme.tokens.performanceMode,
      },
    };
    setDraftTheme(nextConfig);
    await saveThemeConfig(nextConfig);
    setThemeSaveState("saved");
    pushToast(
      nextConfig.tokens.performanceMode
        ? "Modo Performance ativado."
        : "Efeitos de transparência reativados.",
      "info"
    );
  };

  const handleSelectPreset = async (presetId: string) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingThemeRef.current = null;
    await selectThemePreset(presetId);
    setThemeSaveState("saved");
    pushToast("Tema aplicado e salvo.", "success");
  };

  const handleSaveThemeNow = async () => {
    pendingThemeRef.current = draftTheme;
    await flushPendingTheme();
    pushToast("Tema salvo.", "success");
  };

  const handleResetTheme = async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    pendingThemeRef.current = null;
    await resetThemeToDefault();
    setThemeSaveState("saved");
    pushToast("Tema restaurado para o padrão.", "info");
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await flushPendingTheme();
      await updateSettings({
        userName,
        pomodoroMinutes,
        oldInstallersDays,
        oldFilesDays,
      });
      pushToast("Preferências salvas.", "success");
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const perfActive = draftTheme.tokens.performanceMode;

  return (
    <div className="animate-view-enter mx-auto w-full max-w-[1280px] space-y-5">
      <header className="pb-1">
        <h1 className="font-display text-4xl leading-none tracking-[0.05em]">
          CONFIGURAÇÕES
        </h1>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          Personalize a aparência, a rotina e os critérios de limpeza do LakeHub.
        </p>
      </header>

      {/* Appearance & Themes */}
      <section className="glass-panel space-y-5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Palette className="h-4 w-4" style={{ color: "var(--accent)" }} />
            <h2 className="font-display text-xl leading-none tracking-[0.06em]">
              APARÊNCIA
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {themeSaveState === "saving" && (
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Salvando...
              </span>
            )}
            {themeSaveState === "saved" && (
              <span
                className="flex items-center gap-1 text-[11px] font-medium"
                style={{ color: "var(--status-ok)" }}
              >
                <Check className="h-3.5 w-3.5" />
                Salvo
              </span>
            )}
            <button
              type="button"
              onClick={handleResetTheme}
              className="btn-glass flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restaurar padrão
            </button>
            <button
              type="button"
              onClick={handleSaveThemeNow}
              className="btn-crimson flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium"
            >
              <Save className="h-3.5 w-3.5" />
              Salvar tema
            </button>
          </div>
        </div>

        {/* Presets */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {THEME_PRESETS.map((preset) => {
            const active = draftTheme.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className="glass-item glass-item-press flex flex-col items-start gap-2 p-3.5 text-left"
                style={{
                  borderColor: active ? "rgba(var(--accent-rgb), 0.75)" : undefined,
                  backgroundColor: active ? "rgba(var(--accent-rgb), 0.09)" : undefined,
                }}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-display text-lg leading-none tracking-[0.05em]">
                    {preset.name}
                  </span>
                  <div className="flex items-center gap-1">
                    {[
                      preset.tokens.bgApp,
                      preset.tokens.bgSurface,
                      preset.tokens.textPrimary,
                      preset.tokens.accent,
                    ].map((c, idx) => (
                      <span
                        key={idx}
                        className="h-3 w-3 rounded-sm border"
                        style={{
                          backgroundColor: c,
                          borderColor: "var(--glass-border)",
                        }}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-[11px] leading-snug" style={{ color: "var(--text-muted)" }}>
                  {preset.subtitle}
                </p>
              </button>
            );
          })}
        </div>

        {/* Performance Mode Toggle with #5 12% knob stretch */}
        <div className="glass-item flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Gauge
              className="h-4 w-4 shrink-0"
              style={{ color: perfActive ? "var(--status-ok)" : "var(--text-muted)" }}
            />
            <div>
              <div className="text-sm font-medium">Modo Performance</div>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                Desativa transparências e efeitos visuais para deixar o app ainda mais leve.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTogglePerformanceMode}
            aria-label="Alternar Modo Performance"
            className="toggle-switch relative h-6 w-11 shrink-0 rounded-full border transition-colors"
            style={{
              borderColor: perfActive ? "var(--accent)" : "var(--glass-border-hover)",
              backgroundColor: perfActive
                ? "rgba(var(--accent-rgb), 0.28)"
                : "var(--item-surface)",
            }}
          >
            <span
              className="toggle-knob absolute top-0.5 h-4 w-4 rounded-full"
              style={{
                left: "3px",
                ["--knob-translate" as string]: perfActive
                  ? "translateX(20px)"
                  : "translateX(0px)",
                transform: perfActive ? "translateX(20px)" : "translateX(0px)",
                backgroundColor: perfActive ? "var(--accent)" : "var(--text-muted)",
              }}
            />
          </button>
        </div>

        {/* Colors */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              { key: "bgApp", label: "Fundo" },
              { key: "bgSurface", label: "Painéis" },
              { key: "textPrimary", label: "Texto" },
              { key: "accent", label: "Destaque" },
            ] as const
          ).map(({ key, label }) => {
            const safeColor = normalizeHexColor(draftTheme.tokens[key], "#080C0B");
            return (
              <label key={key} className="space-y-1.5">
                <span
                  className="block text-[11px] font-medium"
                  style={{ color: "var(--text-muted)" }}
                >
                  {label}
                </span>
                <div className="glass-input flex items-center gap-2 px-2.5 py-1.5">
                  <input
                    type="color"
                    value={safeColor}
                    onChange={(e) => {
                      const nextHex = normalizeHexColor(e.target.value, safeColor);
                      setHexInputs((prev) => ({ ...prev, [key]: nextHex }));
                      patchToken(key, nextHex);
                    }}
                    className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <input
                    type="text"
                    value={hexInputs[key]}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const formatted = raw.startsWith("#") ? raw : `#${raw}`;
                      if (/^#[0-9a-fA-F]{0,6}$/.test(formatted)) {
                        setHexInputs((prev) => ({ ...prev, [key]: formatted.toUpperCase() }));
                        if (/^#[0-9a-fA-F]{6}$/.test(formatted)) {
                          patchToken(key, formatted.toUpperCase());
                        }
                      }
                    }}
                    onBlur={() => {
                      const committed = normalizeHexColor(hexInputs[key], safeColor);
                      setHexInputs((prev) => ({ ...prev, [key]: committed }));
                      if (committed !== safeColor) {
                        patchToken(key, committed);
                      }
                    }}
                    className="font-mono-code w-full bg-transparent text-xs uppercase outline-none"
                    style={{ color: "var(--text-primary)" }}
                  />
                </div>
              </label>
            );
          })}
        </div>

        {/* Glass Sliders & Fonts */}
        <div
          className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: "var(--text-muted)" }}>Desfoque dos painéis</span>
              <span className="tabular-nums">
                {perfActive ? "Desativado" : `${draftTheme.tokens.glassBlur}px`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={22}
              step={1}
              disabled={perfActive}
              value={draftTheme.tokens.glassBlur}
              onChange={(e) => patchToken("glassBlur", Number(e.target.value))}
              className="w-full accent-[var(--accent)] disabled:opacity-35"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: "var(--text-muted)" }}>Opacidade dos painéis</span>
              <span className="tabular-nums">
                {Math.round(draftTheme.tokens.glassOpacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.38}
              max={0.9}
              step={0.02}
              disabled={perfActive}
              value={draftTheme.tokens.glassOpacity}
              onChange={(e) => patchToken("glassOpacity", Number(e.target.value))}
              className="w-full accent-[var(--accent)] disabled:opacity-35"
            />
          </div>

          <div>
            <label
              className="mb-1.5 block text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Fonte da interface
            </label>
            <select
              value={draftTheme.tokens.bodyFont}
              onChange={(e) => patchToken("bodyFont", e.target.value as BodyFontKey)}
              className="glass-input w-full px-3 py-2 text-xs"
              style={{ backgroundColor: "var(--bg-surface)" }}
            >
              {Object.entries(BODY_FONTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              className="mb-1.5 block text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Fonte dos títulos
            </label>
            <select
              value={draftTheme.tokens.displayFont}
              onChange={(e) => patchToken("displayFont", e.target.value as DisplayFontKey)}
              className="glass-input w-full px-3 py-2 text-xs"
              style={{ backgroundColor: "var(--bg-surface)" }}
            >
              {Object.entries(DISPLAY_FONTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              className="mb-1.5 block text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Fonte das anotações (Post-its)
            </label>
            <select
              value={draftTheme.tokens.noteFont ?? "feltpen"}
              onChange={(e) => patchToken("noteFont", e.target.value as NoteFontKey)}
              className="glass-input w-full px-3 py-2 text-xs"
              style={{ backgroundColor: "var(--bg-surface)" }}
            >
              {Object.entries(NOTE_FONTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Routine & Cleanup Preferences */}
      <form onSubmit={handleSavePreferences} className="glass-panel space-y-4 p-5">
        <h2 className="font-display text-xl leading-none tracking-[0.06em]">
          ROTINA E LIMPEZA
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              className="mb-1 block text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Seu nome (para a saudação inicial)
            </label>
            <input
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="Eduardo"
              className="glass-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label
              className="mb-1 block text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Tempo padrão de foco (minutos)
            </label>
            <input
              type="number"
              min={5}
              max={120}
              value={pomodoroMinutes}
              onChange={(e) => setPomodoroMinutes(Number(e.target.value))}
              className="glass-input tabular-nums w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label
              className="mb-1 block text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Instaladores antigos após (dias)
            </label>
            <input
              type="number"
              min={1}
              max={3650}
              value={oldInstallersDays}
              onChange={(e) => setOldInstallersDays(Number(e.target.value))}
              className="glass-input tabular-nums w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label
              className="mb-1 block text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Arquivos antigos após (dias)
            </label>
            <input
              type="number"
              min={1}
              max={3650}
              value={oldFilesDays}
              onChange={(e) => setOldFilesDays(Number(e.target.value))}
              className="glass-input tabular-nums w-full px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="btn-crimson flex items-center gap-1.5 px-4 py-2 text-xs font-medium"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Salvando..." : "Salvar preferências"}
          </button>
        </div>
      </form>
    </div>
  );
}
