// Painel compacto de "Acesso Rápido" ao lado do quadro na aba Hoje (mostra os 6 primeiros atalhos).
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { api } from "../../lib/tauri";
import { useAppStore } from "../../store/useAppStore";
import type { Shortcut } from "../../types";
import { AppIcon } from "../shortcuts/AppIcon";

export function LauncherGrid() {
  const shortcuts = useAppStore((s) => s.shortcuts);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const pushToast = useAppStore((s) => s.pushToast);

  const visible = shortcuts.slice(0, 6);

  const handleOpen = async (shortcut: Shortcut) => {
    try {
      await api.openShortcut(shortcut.id);
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  return (
    <section className="glass-panel flex flex-col p-4">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <h2 className="font-display whitespace-nowrap text-[18px] leading-none tracking-[0.05em]">
          ACESSO RÁPIDO
        </h2>
        <button
          onClick={() => setActiveTab("shortcuts")}
          className="btn-glass flex shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1 text-[11px] font-medium"
        >
          Ver todos
          <ArrowRight className="h-3 w-3 shrink-0" style={{ color: "var(--accent)" }} />
        </button>
      </div>

      {visible.length === 0 ? (
        <div
          className="border border-dashed p-6 text-center text-xs"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-muted)",
            borderRadius: "var(--radius-control)",
          }}
        >
          Adicione seus programas e pastas favoritas na aba <strong>Atalhos</strong>.
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((s, idx) => (
            <div
              key={s.id}
              onClick={() => handleOpen(s)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") handleOpen(s);
              }}
              style={{ ["--row-index" as string]: idx }}
              className="glass-item glass-item-press stagger-row group flex cursor-pointer items-center gap-3 px-3 py-2.5"
            >
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                style={{ backgroundColor: "var(--item-surface-hover)" }}
              >
                <AppIcon
                  name={s.name}
                  targetPath={s.targetPath}
                  targetType={s.targetType}
                  icon={s.icon}
                  className="h-5 w-5"
                />
              </div>

              <div className="min-w-0 flex-1">
                <div
                  className="truncate text-sm font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  {s.name}
                </div>
                <div className="truncate text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {s.category}
                </div>
              </div>

              <ArrowUpRight
                className="h-3.5 w-3.5 opacity-40 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                style={{ color: "var(--accent)" }}
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
