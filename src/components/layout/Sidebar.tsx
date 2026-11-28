// Barra lateral retrátil de navegação do LakeHub.
// Contém a logo em espiral, troca rápida claro/escuro, busca (Ctrl+K), abas e seletor de partições de disco.
import { useEffect, useRef, useState } from "react";
import {
  CalendarCheck2,
  Check,
  ChevronDown,
  FolderKanban,
  HardDrive,
  LayoutGrid,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";
import { formatBytes, formatRelativeTimestamp } from "../../lib/format";
import { useAppStore } from "../../store/useAppStore";
import type { TabId } from "../../types";

const NAV_ITEMS: { id: TabId; label: string; icon: typeof CalendarCheck2 }[] = [
  { id: "today", label: "Hoje", icon: CalendarCheck2 },
  { id: "shortcuts", label: "Atalhos", icon: LayoutGrid },
  { id: "organizer", label: "Organizador", icon: FolderKanban },
  { id: "cleaner", label: "Limpeza", icon: Sparkles },
  { id: "settings", label: "Configurações", icon: Settings },
];

const NAV_ROW_HEIGHT = 42;

export function Sidebar() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleCollapsed = useAppStore((s) => s.toggleSidebarCollapsed);
  const setQuickSearchOpen = useAppStore((s) => s.setQuickSearchOpen);
  const themeConfig = useAppStore((s) => s.themeConfig);
  const selectThemePreset = useAppStore((s) => s.selectThemePreset);
  const disks = useAppStore((s) => s.disks);
  const selectedDrive = useAppStore((s) => s.selectedDrive);
  const setSelectedDrive = useAppStore((s) => s.setSelectedDrive);
  const refreshDisks = useAppStore((s) => s.refreshDisks);
  const diskStatus = useAppStore((s) => s.diskStatus);
  const lastCleanup = useAppStore((s) => s.lastCleanup);
  const cleanupReminder = useAppStore((s) => s.cleanupReminder);
  const tasks = useAppStore((s) => s.tasks);

  const [diskMenuOpen, setDiskMenuOpen] = useState(false);
  const [refreshingDisks, setRefreshingDisks] = useState(false);
  const diskMenuRef = useRef<HTMLDivElement>(null);

  // Fecha o menu de partições ao clicar fora ou pressionar ESC
  useEffect(() => {
    if (!diskMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (diskMenuRef.current && !diskMenuRef.current.contains(e.target as Node)) {
        setDiskMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDiskMenuOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [diskMenuOpen]);

  const handleRefreshDisks = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setRefreshingDisks(true);
    try {
      await refreshDisks();
    } finally {
      setRefreshingDisks(false);
    }
  };

  const pendingCount = tasks.filter((t) => !t.completed).length;
  const activeIndex = Math.max(
    0,
    NAV_ITEMS.findIndex((i) => i.id === activeTab)
  );

  const toggleLightDarkPreset = () => {
    const nextPreset = themeConfig.tokens.isDark ? "bright-falls-mist" : "dark-place-glass";
    selectThemePreset(nextPreset);
  };

  return (
    <aside
      className={`startup-sidebar glass-panel flex h-full shrink-0 flex-col transition-[width,padding] duration-200 ${
        collapsed ? "w-[74px] items-center px-2 py-3.5" : "w-[264px] p-3.5"
      }`}
      style={{ transitionTimingFunction: "var(--ease-move)" }}
    >
      {/* LakeHub Brand + Larger Frameless Spiral Logo + Collapse Control */}
      {collapsed ? (
        <div className="mb-4 flex flex-col items-center gap-2.5 pt-0.5">
          <button
            onClick={toggleCollapsed}
            title="Expandir menu lateral"
            className="group flex h-10 w-10 items-center justify-center transition-transform active:scale-95"
          >
            <span
              className="lakehub-spiral-mark block h-9 w-9 transition-transform duration-300 group-hover:rotate-45"
              aria-hidden="true"
            />
          </button>
          <button
            onClick={toggleCollapsed}
            title="Expandir menu"
            className="btn-glass flex h-8 w-8 items-center justify-center"
            style={{ color: "var(--text-muted)" }}
          >
            <PanelLeftOpen className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="mb-4 flex items-center justify-between gap-2 px-0.5 pt-0.5">
          <div className="group flex shrink-0 items-center gap-2">
            <span
              className="lakehub-spiral-mark block h-9 w-9 shrink-0 transition-transform duration-300 group-hover:rotate-45"
              aria-hidden="true"
            />
            <div
              className="font-display whitespace-nowrap text-[24px] leading-none tracking-[0.05em]"
              style={{ color: "var(--text-primary)" }}
            >
              LAKEHUB
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={toggleLightDarkPreset}
              title={
                themeConfig.tokens.isDark
                  ? "Alternar para tema claro"
                  : "Alternar para tema escuro"
              }
              className="btn-glass flex h-7 w-7 items-center justify-center"
              style={{ color: "var(--text-muted)" }}
            >
              {themeConfig.tokens.isDark ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              onClick={toggleCollapsed}
              title="Recolher menu lateral"
              className="btn-glass flex h-7 w-7 items-center justify-center"
              style={{ color: "var(--text-muted)" }}
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Search Trigger */}
      <button
        onClick={() => setQuickSearchOpen(true)}
        title="Busca rápida (Ctrl+K)"
        className={`btn-glass mb-4 flex items-center text-xs ${
          collapsed ? "h-9 w-9 justify-center p-0" : "w-full justify-between px-3 py-2"
        }`}
        style={{ color: "var(--text-muted)" }}
      >
        <span className="flex items-center gap-2">
          <Search className="h-3.5 w-3.5 shrink-0" />
          {!collapsed && <span>Busca rápida...</span>}
        </span>
        {!collapsed && (
          <kbd
            className="font-mono-code rounded px-1.5 py-0.5 text-[10px]"
            style={{
              backgroundColor: "var(--item-surface-hover)",
              color: "var(--text-muted)",
            }}
          >
            Ctrl K
          </kbd>
        )}
      </button>

      {/* Primary 5-tab Navigation with GPU Sliding Pill + Soft Hover */}
      <nav className={`relative flex-1 ${collapsed ? "w-full" : ""}`}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 left-0 border transition-transform duration-200"
          style={{
            height: `${NAV_ROW_HEIGHT - 4}px`,
            top: "2px",
            transform: `translateY(${activeIndex * NAV_ROW_HEIGHT}px)`,
            transitionTimingFunction: "var(--ease-move)",
            backgroundColor: "var(--item-surface-hover)",
            borderColor: "var(--glass-border-hover)",
            borderTopColor: "var(--glass-border-top)",
            borderRadius: "var(--radius-control)",
            boxShadow: "inset 0 1px 0 var(--glass-highlight)",
          }}
        >
          <span
            className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full"
            style={{ backgroundColor: "var(--accent)" }}
          />
        </div>

        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          const showCleanupDot = id === "cleaner" && cleanupReminder?.shouldRemind;
          return (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              data-active={active}
              title={collapsed ? label : undefined}
              style={{ height: `${NAV_ROW_HEIGHT}px` }}
              className={`nav-tab group relative z-10 flex w-full items-center ${
                collapsed ? "justify-center px-0" : "justify-between px-3.5 text-left"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className="h-4 w-4 shrink-0 transition-colors duration-150"
                  style={{ color: active ? "var(--accent)" : "var(--text-muted)" }}
                />
                {!collapsed && (
                  <span
                    className="font-display text-[17px] leading-none tracking-[0.06em] transition-colors duration-150 group-hover:text-[var(--text-primary)]"
                    style={{ color: active ? "var(--text-primary)" : "var(--text-muted)" }}
                  >
                    {label}
                  </span>
                )}
              </span>

              {!collapsed && id === "today" && pendingCount > 0 && (
                <span
                  className="tabular-nums rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: active
                      ? "rgba(var(--accent-rgb), 0.18)"
                      : "var(--item-surface)",
                    color: active ? "var(--text-primary)" : "var(--text-muted)",
                  }}
                >
                  {String(pendingCount).padStart(2, "0")}
                </span>
              )}

              {collapsed && id === "today" && pendingCount > 0 && (
                <span
                  className="absolute top-2 right-2.5 h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: "var(--text-muted)" }}
                />
              )}

              {showCleanupDot && (
                <span
                  title={`${formatBytes(cleanupReminder.reclaimableBytes)} podem ser liberados na limpeza`}
                  className={
                    collapsed
                      ? "absolute top-2 right-2.5 h-2 w-2 rounded-full"
                      : "h-2 w-2 rounded-full"
                  }
                  style={{ backgroundColor: "var(--accent)" }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Discreet >= 2 GB Cleanup Reminder */}
      {!collapsed && cleanupReminder?.shouldRemind && (
        <button
          onClick={() => setActiveTab("cleaner")}
          className="animate-item-enter glass-item glass-item-press mb-3 flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px]"
          style={{
            borderColor: "rgba(var(--accent-rgb), 0.35)",
            backgroundColor: "rgba(var(--accent-rgb), 0.08)",
          }}
        >
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: "var(--accent)" }}
            />
            <span className="truncate" style={{ color: "var(--text-primary)" }}>
              <strong className="tabular-nums">
                {formatBytes(cleanupReminder.reclaimableBytes)}
              </strong>{" "}
              para limpar
            </span>
          </span>
          <span style={{ color: "var(--accent)" }}>Ver</span>
        </button>
      )}

      {/* Footer (Seletor de Partições de Disco & Tema) */}
      <div ref={diskMenuRef} className="relative">
        {/* Popover flutuante listando todas as partições detectadas no PC */}
        {diskMenuOpen && (
          <div
            className={`animate-popover-enter glass-panel absolute z-40 w-64 p-2 ${
              collapsed ? "bottom-0 left-full ml-2" : "right-0 bottom-full left-0 mb-2 w-auto"
            }`}
          >
            <div
              className="mb-1.5 flex items-center justify-between border-b px-2 pb-1.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span
                className="text-[10px] font-semibold tracking-wider uppercase"
                style={{ color: "var(--text-muted)" }}
              >
                Partições ({disks.length})
              </span>
              <button
                type="button"
                onClick={handleRefreshDisks}
                title="Detectar novas partições ou HDs externos"
                className="flex h-5 w-5 items-center justify-center rounded transition-colors hover:bg-white/10"
                style={{ color: "var(--text-muted)" }}
              >
                <RefreshCw className={`h-3 w-3 ${refreshingDisks ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="max-h-56 space-y-1 overflow-y-auto">
              {disks.map((d) => {
                const isSelected = d.driveLabel.toUpperCase() === selectedDrive.toUpperCase();
                return (
                  <button
                    key={d.driveLabel}
                    type="button"
                    onClick={() => {
                      setSelectedDrive(d.driveLabel);
                      setDiskMenuOpen(false);
                    }}
                    className="w-full rounded-lg border px-2.5 py-2 text-left transition-colors"
                    style={{
                      borderColor: isSelected
                        ? "rgba(var(--accent-rgb), 0.65)"
                        : "transparent",
                      backgroundColor: isSelected
                        ? "rgba(var(--accent-rgb), 0.1)"
                        : "transparent",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className="flex min-w-0 items-center gap-1.5 font-medium"
                        style={{ color: "var(--text-primary)" }}
                      >
                        <HardDrive
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: isSelected ? "var(--accent)" : "var(--text-muted)" }}
                        />
                        <span className="truncate">
                          Disco {d.driveLabel}
                          {d.name ? ` · ${d.name}` : d.isSystemDrive ? " · Sistema" : ""}
                        </span>
                      </span>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                      )}
                    </div>

                    <div
                      className="tabular-nums mt-1 flex items-center justify-between text-[10px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span>{formatBytes(d.availableBytes)} livres</span>
                      <span>de {formatBytes(d.totalBytes)}</span>
                    </div>

                    <div
                      className="mt-1 h-1 w-full overflow-hidden rounded-full"
                      style={{ backgroundColor: "var(--border-subtle)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.max(3, d.usedPercent))}%`,
                          backgroundColor:
                            d.usedPercent > 88
                              ? "var(--accent)"
                              : isSelected
                                ? "var(--text-primary)"
                                : "var(--text-muted)",
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {collapsed ? (
          <div
            className="mt-2 flex w-full flex-col items-center gap-2.5 border-t pt-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <button
              onClick={toggleLightDarkPreset}
              title={
                themeConfig.tokens.isDark
                  ? "Alternar para tema claro"
                  : "Alternar para tema escuro"
              }
              className="btn-glass flex h-8 w-8 items-center justify-center"
              style={{ color: "var(--text-muted)" }}
            >
              {themeConfig.tokens.isDark ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>

            {diskStatus && (
              <button
                type="button"
                onClick={() => setDiskMenuOpen((v) => !v)}
                className="flex w-full flex-col items-center gap-1 rounded-md px-1 py-1 transition-colors hover:bg-white/5"
                title={`Disco ${diskStatus.driveLabel}: ${formatBytes(diskStatus.availableBytes)} livres (${diskStatus.usedPercent}% usado) — clique para trocar de partição`}
              >
                <span
                  className="font-mono-code text-[10px] font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {diskStatus.driveLabel}
                </span>
                <div
                  className="h-1 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: "var(--border-subtle)" }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(4, diskStatus.usedPercent))}%`,
                      backgroundColor:
                        diskStatus.usedPercent > 88 ? "var(--accent)" : "var(--text-muted)",
                    }}
                  />
                </div>
              </button>
            )}
          </div>
        ) : (
          <div
            className="border-t px-1 pt-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            {diskStatus ? (
              <div>
                <button
                  type="button"
                  onClick={() => setDiskMenuOpen((v) => !v)}
                  title="Clique para trocar a partição de armazenamento"
                  className="group -mx-1.5 mb-1.5 flex w-[calc(100%+12px)] items-center justify-between rounded-lg px-1.5 py-1 text-[11px] transition-colors hover:bg-white/5"
                >
                  <span
                    className="tabular-nums flex items-center gap-1.5 font-medium"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <HardDrive className="h-3.5 w-3.5" style={{ color: "var(--text-muted)" }} />
                    <span>Disco {diskStatus.driveLabel}</span>
                    <ChevronDown
                      className={`h-3 w-3 transition-transform duration-150 ${
                        diskMenuOpen ? "rotate-180" : ""
                      }`}
                      style={{ color: "var(--text-muted)" }}
                    />
                  </span>
                  <span className="tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {formatBytes(diskStatus.availableBytes)} livres
                  </span>
                </button>
                <div
                  className="h-1 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: "var(--border-subtle)" }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(3, diskStatus.usedPercent))}%`,
                      backgroundColor:
                        diskStatus.usedPercent > 88 ? "var(--accent)" : "var(--text-muted)",
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="tabular-nums text-[11px]" style={{ color: "var(--text-muted)" }}>
                Lendo disco...
              </div>
            )}

            <div
              className="tabular-nums mt-2.5 flex items-center justify-between text-[11px]"
              style={{ color: "var(--text-muted)" }}
            >
              <span>Última limpeza</span>
              {lastCleanup ? (
                <span
                  className="truncate text-right"
                  title={`${formatBytes(lastCleanup.bytesFreed)} liberados`}
                >
                  {formatRelativeTimestamp(lastCleanup.executedAt)} ·{" "}
                  {formatBytes(lastCleanup.bytesFreed)}
                </span>
              ) : (
                <span>Pendente</span>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
