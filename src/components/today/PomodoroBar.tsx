// Mini barra de foco (Pomodoro) exibida na aba Hoje quando o usuário inicia um timer em algum post-it.
import { Pause, Play, RotateCcw, Timer, X } from "lucide-react";
import { formatTimerSeconds } from "../../lib/format";
import { usePomodoroStore } from "../../store/usePomodoroStore";

export function PomodoroBar() {
  const activeTask = usePomodoroStore((s) => s.activeTask);
  const remainingSeconds = usePomodoroStore((s) => s.remainingSeconds);
  const totalSeconds = usePomodoroStore((s) => s.totalSeconds);
  const running = usePomodoroStore((s) => s.running);
  const toggleRunning = usePomodoroStore((s) => s.toggleRunning);
  const resetTimer = usePomodoroStore((s) => s.resetTimer);
  const closeTimer = usePomodoroStore((s) => s.closeTimer);

  if (!activeTask) return null;

  const progress =
    totalSeconds > 0 ? ((totalSeconds - remainingSeconds) / totalSeconds) * 100 : 0;

  return (
    <div
      className="animate-view-enter glass-panel overflow-hidden"
      style={{ borderColor: "rgba(var(--accent-rgb), 0.45)" }}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
            style={{
              backgroundColor: "rgba(var(--accent-rgb), 0.16)",
              color: "var(--accent)",
            }}
          >
            <Timer className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div
              className="text-[10px] font-semibold tracking-wider uppercase"
              style={{ color: "var(--accent)" }}
            >
              Sessão de Foco
            </div>
            <div
              className="truncate text-sm font-medium"
              style={{ color: "var(--text-primary)" }}
            >
              {activeTask.title}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className="font-display tabular-nums mr-1 text-2xl leading-none tracking-[0.04em]"
            style={{ color: "var(--text-primary)" }}
          >
            {formatTimerSeconds(remainingSeconds)}
          </span>
          <button
            onClick={toggleRunning}
            className="btn-crimson flex h-8 w-8 items-center justify-center"
            title={running ? "Pausar" : "Retomar"}
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={resetTimer}
            className="btn-glass flex h-8 w-8 items-center justify-center"
            title="Reiniciar"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={closeTimer}
            className="btn-glass flex h-8 w-8 items-center justify-center"
            title="Fechar timer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="h-[2px] w-full" style={{ backgroundColor: "var(--border-subtle)" }}>
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${Math.min(100, Math.max(0, progress))}%`,
            backgroundColor: "var(--accent)",
          }}
        />
      </div>
    </div>
  );
}
