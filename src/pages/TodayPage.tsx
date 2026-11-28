// Tela inicial ("Hoje") do LakeHub.
// Alterna entre a visão do dia (captura rápida, timer Pomodoro, quadro de post-its e acesso rápido)
// e a visão da Rotina Semanal (blocos fixos de segunda a domingo).
import { useState } from "react";
import { formatLongDatePtBR, getContextualGreeting } from "../lib/format";
import { useAppStore } from "../store/useAppStore";
import { LauncherGrid } from "../components/today/LauncherGrid";
import { PomodoroBar } from "../components/today/PomodoroBar";
import { QuickCapture } from "../components/today/QuickCapture";
import { RoutineBoard } from "../components/today/RoutineBoard";
import { WeeklyRoutineView } from "../components/today/WeeklyRoutineView";

type TodayMode = "today" | "weekly";

export function TodayPage() {
  const settings = useAppStore((s) => s.settings);
  const tasks = useAppStore((s) => s.tasks);
  const [mode, setMode] = useState<TodayMode>("today");
  // Play the delayed splash choreography ONLY on first app launch; subsequent
  // switches back to "Hoje" appear immediately with zero artificial delay.
  const [playBootIntro] = useState(() => !useAppStore.getState().introCompleted);

  const total = tasks.length;
  const done = tasks.filter((t) => t.completed).length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <div
      className={`${playBootIntro ? "" : "animate-view-enter "}mx-auto w-full max-w-[1600px] space-y-5`}
    >
      {/* Header + Floating Glass Segmented Switcher */}
      <header
        className={`${playBootIntro ? "startup-header " : ""}flex flex-wrap items-end justify-between gap-4 pb-1`}
      >
        <div>
          <div
            className="tabular-nums text-[11px] font-medium tracking-[0.14em] uppercase"
            style={{ color: "var(--text-muted)" }}
          >
            {formatLongDatePtBR()}
          </div>
          <h1 className="font-display mt-1 text-4xl leading-none tracking-[0.05em]">
            {getContextualGreeting(settings.userName)}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {mode === "today" && (
            <div className="text-right">
              <div className="flex items-baseline justify-end gap-1.5">
                <span className="font-display tabular-nums text-2xl leading-none">
                  {String(done).padStart(2, "0")}/{String(total).padStart(2, "0")}
                </span>
                <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  concluídas
                </span>
              </div>
              <div
                className="mt-1.5 h-1 w-28 overflow-hidden rounded-full"
                style={{ backgroundColor: "var(--border-subtle)" }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: pct === 100 ? "var(--status-ok)" : "var(--accent)",
                  }}
                />
              </div>
            </div>
          )}

          {/* Sliding Glass Pill Switcher: HOJE | ROTINA SEMANAL */}
          <div className="glass-pill relative grid grid-cols-2 p-1" style={{ minWidth: "240px" }}>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1 left-1 transition-transform duration-200"
              style={{
                width: "calc(50% - 4px)",
                transform: mode === "weekly" ? "translateX(100%)" : "translateX(0%)",
                transitionTimingFunction: "var(--ease-move)",
                backgroundColor: "var(--accent)",
                borderRadius: "calc(var(--radius-control) - 2px)",
                boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22)",
              }}
            />
            {(
              [
                { id: "today", label: "Hoje" },
                { id: "weekly", label: "Rotina Semanal" },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setMode(tab.id)}
                  className="relative z-10 px-3 py-1.5 text-xs font-medium transition-colors"
                  style={{ color: active ? "#f8faf9" : "var(--text-muted)" }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {mode === "today" ? (
        <div className="space-y-5">
          <QuickCapture playBootIntro={playBootIntro} />
          <PomodoroBar />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className={`${playBootIntro ? "startup-board " : ""}lg:col-span-8 xl:col-span-9`}>
              <RoutineBoard />
            </div>
            <div className={`${playBootIntro ? "startup-side " : ""}lg:col-span-4 xl:col-span-3`}>
              <LauncherGrid />
            </div>
          </div>
        </div>
      ) : (
        <WeeklyRoutineView />
      )}
    </div>
  );
}
