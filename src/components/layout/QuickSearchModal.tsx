// Paleta de busca rápida (Ctrl+K) para abrir atalhos, concluir tarefas de hoje ou pular entre abas pelo teclado.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarCheck2,
  Check,
  FolderKanban,
  LayoutGrid,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import { api } from "../../lib/tauri";
import { getTodayIsoDate } from "../../lib/format";
import { useAppStore } from "../../store/useAppStore";
import type { Shortcut, TabId, Task } from "../../types";
import { AppIcon } from "../shortcuts/AppIcon";

type PaletteItem =
  | { kind: "shortcut"; data: Shortcut }
  | { kind: "task"; data: Task }
  | { kind: "nav"; tab: TabId; label: string };

export function QuickSearchModal() {
  const open = useAppStore((s) => s.quickSearchOpen);
  const setOpen = useAppStore((s) => s.setQuickSearchOpen);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const tasks = useAppStore((s) => s.tasks);
  const shortcuts = useAppStore((s) => s.shortcuts);
  const refreshAllTasks = useAppStore((s) => s.refreshAllTasks);
  const pushToast = useAppStore((s) => s.pushToast);

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteItem[] = [];

    for (const s of shortcuts) {
      if (
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.targetPath.toLowerCase().includes(q)
      ) {
        out.push({ kind: "shortcut", data: s });
      }
    }

    for (const t of tasks) {
      if (!q || t.title.toLowerCase().includes(q) || (t.notes ?? "").toLowerCase().includes(q)) {
        out.push({ kind: "task", data: t });
      }
    }

    const navs: { tab: TabId; label: string }[] = [
      { tab: "today", label: "Ir para Hoje" },
      { tab: "shortcuts", label: "Ir para Atalhos" },
      { tab: "organizer", label: "Ir para Organizador de Pastas" },
      { tab: "cleaner", label: "Ir para Limpeza Segura" },
      { tab: "settings", label: "Ir para Configurações" },
    ];
    for (const n of navs) {
      if (!q || n.label.toLowerCase().includes(q)) {
        out.push({ kind: "nav", tab: n.tab, label: n.label });
      }
    }

    return out.slice(0, 14);
  }, [query, shortcuts, tasks]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const activate = async (item: PaletteItem) => {
    if (item.kind === "shortcut") {
      try {
        await api.openShortcut(item.data.id);
        setOpen(false);
      } catch (err) {
        pushToast(String(err), "error");
      }
    } else if (item.kind === "task") {
      try {
        await api.toggleTaskCompletion(item.data.id, getTodayIsoDate());
        await refreshAllTasks();
        setOpen(false);
      } catch (err) {
        pushToast(String(err), "error");
      }
    } else {
      setActiveTab(item.tab);
      setOpen(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && items[selectedIndex]) {
      e.preventDefault();
      activate(items[selectedIndex]);
    }
  };

  return (
    <div
      className="modal-scrim fixed inset-0 z-50 flex items-start justify-center pt-[14vh]"
      onMouseDown={() => setOpen(false)}
    >
      <div
        className="animate-modal-enter glass-panel w-full max-w-lg overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div
          className="flex items-center gap-3 border-b px-4 py-3.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Search className="h-4 w-4" style={{ color: "var(--accent)" }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar atalhos, tarefas ou abas..."
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          <kbd
            className="font-mono-code rounded px-1.5 py-0.5 text-[10px]"
            style={{
              backgroundColor: "var(--item-surface-hover)",
              color: "var(--text-muted)",
            }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-80 space-y-1 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div
              className="px-3 py-8 text-center text-xs"
              style={{ color: "var(--text-muted)" }}
            >
              Nenhum resultado para "{query}".
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={
                    item.kind === "nav"
                      ? `nav-${item.tab}`
                      : `${item.kind}-${item.data.id}`
                  }
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => activate(item)}
                  className="flex w-full items-center justify-between border px-3 py-2 text-left text-sm transition-colors"
                  style={{
                    borderRadius: "var(--radius-control)",
                    backgroundColor: selected
                      ? "var(--item-surface-hover)"
                      : "transparent",
                    borderColor: selected
                      ? "var(--glass-border-hover)"
                      : "transparent",
                    color: "var(--text-primary)",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {item.kind === "shortcut" && (
                      <>
                        <AppIcon
                          name={item.data.name}
                          targetPath={item.data.targetPath}
                          targetType={item.data.targetType}
                          icon={item.data.icon}
                          className="h-4 w-4 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{item.data.name}</div>
                          <div
                            className="font-mono-code truncate text-[10px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {item.data.targetPath}
                          </div>
                        </div>
                      </>
                    )}
                    {item.kind === "task" && (
                      <>
                        <span
                          className="flex h-4 w-4 shrink-0 items-center justify-center rounded border"
                          style={{
                            borderColor: item.data.completed
                              ? "var(--status-ok)"
                              : "var(--glass-border-hover)",
                            backgroundColor: item.data.completed
                              ? "var(--status-ok)"
                              : "transparent",
                          }}
                        >
                          {item.data.completed && <Check className="h-3 w-3 text-white" />}
                        </span>
                        <span
                          className={`truncate ${
                            item.data.completed ? "line-through opacity-50" : ""
                          }`}
                        >
                          {item.data.title}
                        </span>
                      </>
                    )}
                    {item.kind === "nav" && (
                      <>
                        {item.tab === "today" && (
                          <CalendarCheck2
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--text-muted)" }}
                          />
                        )}
                        {item.tab === "shortcuts" && (
                          <LayoutGrid
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--text-muted)" }}
                          />
                        )}
                        {item.tab === "organizer" && (
                          <FolderKanban
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--text-muted)" }}
                          />
                        )}
                        {item.tab === "cleaner" && (
                          <Sparkles
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--text-muted)" }}
                          />
                        )}
                        {item.tab === "settings" && (
                          <Settings
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--text-muted)" }}
                          />
                        )}
                        <span>{item.label}</span>
                      </>
                    )}
                  </div>

                  <span
                    className="ml-2 flex shrink-0 items-center gap-1 text-[11px] font-medium"
                    style={{ color: selected ? "var(--accent)" : "var(--text-muted)" }}
                  >
                    {item.kind === "shortcut"
                      ? "Abrir"
                      : item.kind === "task"
                        ? item.data.completed
                          ? "Reabrir"
                          : "Concluir"
                        : "Ir"}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
