// Barra de captura rápida no topo da tela Hoje.
// Permite criar um post-it em segundos (só pressionando Enter) ou expandir para escolher cor, horário e recorrência.
import { useState } from "react";
import { Clock, Flag, Plus, Repeat } from "lucide-react";
import { WEEKDAY_LABELS } from "../../lib/format";
import { api } from "../../lib/tauri";
import { useAppStore } from "../../store/useAppStore";
import type { NoteColor, TaskKind } from "../../types";
import { NOTE_PALETTES } from "./RoutineBoard";

interface QuickCaptureProps {
  playBootIntro?: boolean;
}

export function QuickCapture({ playBootIntro = false }: QuickCaptureProps) {
  const refreshAllTasks = useAppStore((s) => s.refreshAllTasks);
  const pushToast = useAppStore((s) => s.pushToast);
  const defaultPomodoro = useAppStore((s) => s.settings.pomodoroMinutes);

  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [kind, setKind] = useState<TaskKind>("once");
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [scheduledTime, setScheduledTime] = useState("");
  const [priority, setPriority] = useState<number>(1);
  const [noteColor, setNoteColor] = useState<NoteColor>("paper");
  const [submitting, setSubmitting] = useState(false);

  const toggleDay = (day: number) => {
    setRecurrenceDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = title.trim();
    if (!clean || submitting) return;

    if (kind === "weekly" && recurrenceDays.length === 0) {
      pushToast("Selecione ao menos um dia da semana.", "error");
      return;
    }

    setSubmitting(true);
    try {
      await api.createTask({
        title: clean,
        notes: notes.trim() || null,
        kind,
        recurrenceDays: kind === "weekly" ? recurrenceDays : undefined,
        scheduledTime: scheduledTime || null,
        priority,
        pomodoroMinutes: defaultPomodoro,
        noteColor,
      });
      setTitle("");
      setNotes("");
      setScheduledTime("");
      setPriority(1);
      setKind("once");
      setExpanded(false);
      await refreshAllTasks();
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`${playBootIntro ? "startup-capture " : ""}glass-panel px-4 py-3`}
    >
      <div className="flex items-center gap-3">
        <div
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
          style={{
            backgroundColor: "rgba(var(--accent-rgb), 0.16)",
            color: "var(--accent)",
          }}
        >
          <Plus className="h-4 w-4" />
        </div>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => setExpanded(true)}
          placeholder="Adicionar post-it ao quadro de hoje... (Enter para fixar)"
          className="w-full bg-transparent text-sm outline-none"
          style={{ color: "var(--text-primary)" }}
        />
        <button
          type="submit"
          disabled={!title.trim() || submitting}
          className="btn-crimson shrink-0 px-3.5 py-1.5 text-xs font-medium"
        >
          Fixar post-it
        </button>
      </div>

      {expanded && (
        <div
          className="animate-view-enter mt-3 space-y-2.5 border-t pt-3 text-xs"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {/* Optional daily note text in special note font */}
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anotação adicional do dia (opcional)..."
            className="glass-input font-note w-full px-3 py-1.5 text-sm"
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <Repeat className="mr-0.5 h-3.5 w-3.5" style={{ color: "var(--text-muted)" }} />
                {(
                  [
                    { id: "once", label: "Só hoje" },
                    { id: "daily", label: "Todos os dias" },
                    { id: "weekly", label: "Dias específicos" },
                  ] as const
                ).map((opt) => {
                  const active = kind === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setKind(opt.id)}
                      className="border px-2.5 py-1 text-xs font-medium transition-all active:scale-[0.97]"
                      style={{
                        borderRadius: "var(--radius-control)",
                        borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                        backgroundColor: active
                          ? "rgba(var(--accent-rgb), 0.16)"
                          : "var(--item-surface)",
                        color: active ? "var(--text-primary)" : "var(--text-muted)",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {kind === "weekly" && (
                <div className="flex items-center gap-1">
                  {WEEKDAY_LABELS.map((d) => {
                    const active = recurrenceDays.includes(d.value);
                    return (
                      <button
                        key={d.value}
                        type="button"
                        title={d.name}
                        onClick={() => toggleDay(d.value)}
                        className="tabular-nums border px-2 py-1 text-[11px] font-medium transition-all active:scale-95"
                        style={{
                          borderRadius: "var(--radius-control)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          backgroundColor: active ? "var(--accent)" : "var(--item-surface)",
                          color: active ? "#f8faf9" : "var(--text-muted)",
                        }}
                      >
                        {d.code}
                      </button>
                    );
                  })}
                </div>
              )}

              <label
                className="flex items-center gap-1.5 border px-2.5 py-1"
                style={{
                  borderRadius: "var(--radius-control)",
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--item-surface)",
                  color: "var(--text-muted)",
                }}
              >
                <Clock className="h-3.5 w-3.5" />
                <input
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="tabular-nums bg-transparent text-xs outline-none"
                  style={{ color: "var(--text-primary)" }}
                />
              </label>

              <div className="flex items-center gap-1">
                <Flag className="mr-0.5 h-3.5 w-3.5" style={{ color: "var(--text-muted)" }} />
                {[
                  { v: 0, label: "Baixa" },
                  { v: 1, label: "Normal" },
                  { v: 2, label: "Alta" },
                ].map((p) => {
                  const active = priority === p.v;
                  return (
                    <button
                      key={p.v}
                      type="button"
                      onClick={() => setPriority(p.v)}
                      className="border px-2 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        borderRadius: "var(--radius-control)",
                        borderColor: active
                          ? p.v === 2
                            ? "var(--accent)"
                            : "var(--glass-border-hover)"
                          : "var(--border-subtle)",
                        backgroundColor: active
                          ? p.v === 2
                            ? "rgba(var(--accent-rgb), 0.16)"
                            : "var(--item-surface-hover)"
                          : "transparent",
                        color: active ? "var(--text-primary)" : "var(--text-muted)",
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Post-it Color Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Cor:
              </span>
              {(Object.keys(NOTE_PALETTES) as NoteColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  title={NOTE_PALETTES[c].label}
                  onClick={() => setNoteColor(c)}
                  className="h-4 w-4 rounded-full border transition-transform active:scale-90"
                  style={{
                    backgroundColor: NOTE_PALETTES[c].swatch,
                    borderColor: noteColor === c ? "var(--accent)" : "var(--glass-border)",
                    boxShadow: noteColor === c ? "0 0 0 1.5px var(--accent)" : "none",
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
