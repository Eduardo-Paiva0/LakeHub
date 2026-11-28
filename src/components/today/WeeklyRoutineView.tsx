// Editor da Rotina Semanal (SEG a DOM).
// Permite cadastrar blocos fixos (diários ou em dias específicos) e copiar a rotina de um dia inteiro para outro.
import { useMemo, useState } from "react";
import { Clock, Copy, Pencil, Plus, Trash2, X } from "lucide-react";
import { WEEKDAY_LABELS, getTodayWeekday } from "../../lib/format";
import { api } from "../../lib/tauri";
import { useAppStore } from "../../store/useAppStore";
import type { Task } from "../../types";

export function WeeklyRoutineView() {
  const recurringTasks = useAppStore((s) => s.recurringTasks);
  const refreshAllTasks = useAppStore((s) => s.refreshAllTasks);
  const pushToast = useAppStore((s) => s.pushToast);
  const defaultPomodoro = useAppStore((s) => s.settings.pomodoroMinutes);

  const todayWeekday = getTodayWeekday();
  const [selectedDay, setSelectedDay] = useState<number>(todayWeekday);

  const [newTitle, setNewTitle] = useState("");
  const [newTime, setNewTime] = useState("");
  const [newScope, setNewScope] = useState<"day" | "daily" | "custom">("day");
  const [customDays, setCustomDays] = useState<number[]>([selectedDay]);
  const [newPriority, setNewPriority] = useState<number>(1);
  const [submitting, setSubmitting] = useState(false);

  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicating, setDuplicating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editIsDaily, setEditIsDaily] = useState(false);
  const [editDays, setEditDays] = useState<number[]>([]);

  const dayCounts = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };
    for (const task of recurringTasks) {
      if (task.kind === "daily") {
        for (let d = 1; d <= 7; d++) counts[d]++;
      } else if (task.kind === "weekly") {
        for (const d of task.recurrenceDays) {
          if (counts[d] !== undefined) counts[d]++;
        }
      }
    }
    return counts;
  }, [recurringTasks]);

  const tasksForSelectedDay = useMemo(() => {
    return recurringTasks.filter(
      (t) =>
        t.kind === "daily" || (t.kind === "weekly" && t.recurrenceDays.includes(selectedDay))
    );
  }, [recurringTasks, selectedDay]);

  const selectedDayMeta =
    WEEKDAY_LABELS.find((w) => w.value === selectedDay) ?? WEEKDAY_LABELS[0];

  const handleSelectDay = (day: number) => {
    setSelectedDay(day);
    setDuplicateOpen(false);
    if (newScope === "custom" && !customDays.includes(day)) {
      setCustomDays([day]);
    }
  };

  const toggleCustomDay = (day: number) => {
    setCustomDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean || submitting) return;

    const kind = newScope === "daily" ? "daily" : "weekly";
    const days =
      newScope === "day" ? [selectedDay] : newScope === "custom" ? customDays : [];

    if (kind === "weekly" && days.length === 0) {
      pushToast("Escolha ao menos um dia da semana.", "error");
      return;
    }

    setSubmitting(true);
    try {
      await api.createTask({
        title: clean,
        kind,
        recurrenceDays: kind === "weekly" ? days : undefined,
        scheduledTime: newTime || null,
        priority: newPriority,
        pomodoroMinutes: defaultPomodoro,
      });
      setNewTitle("");
      setNewTime("");
      setNewPriority(1);
      await refreshAllTasks();
      pushToast(`Bloco salvo na rotina de ${selectedDayMeta.code}.`, "success");
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDuplicateTo = async (targetWeekday: number) => {
    setDuplicating(true);
    try {
      const count = await api.duplicateWeekdayRoutine(selectedDay, targetWeekday);
      const targetMeta = WEEKDAY_LABELS.find((w) => w.value === targetWeekday);
      await refreshAllTasks();
      setDuplicateOpen(false);
      if (count === 0) {
        pushToast(
          `Nenhum bloco novo copiado (${targetMeta?.code ?? ""} já contém esses itens).`,
          "info"
        );
      } else {
        pushToast(
          `${count} ${count === 1 ? "bloco copiado" : "blocos copiados"} de ${selectedDayMeta.code} para ${targetMeta?.code}.`,
          "success"
        );
      }
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setDuplicating(false);
    }
  };

  const beginEdit = (task: Task) => {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditTime(task.scheduledTime ?? "");
    setEditIsDaily(task.kind === "daily");
    setEditDays(task.kind === "daily" ? [1, 2, 3, 4, 5, 6, 7] : task.recurrenceDays);
  };

  const toggleEditDay = (day: number) => {
    setEditIsDaily(false);
    setEditDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editTitle.trim()) return;
    if (!editIsDaily && editDays.length === 0) {
      pushToast("Selecione ao menos um dia da semana.", "error");
      return;
    }
    try {
      await api.updateTask(editingId, {
        title: editTitle.trim(),
        scheduledTime: editTime,
        kind: editIsDaily ? "daily" : "weekly",
        recurrenceDays: editIsDaily ? [] : editDays,
      });
      setEditingId(null);
      await refreshAllTasks();
      pushToast("Rotina atualizada.", "success");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleDelete = async (task: Task) => {
    try {
      await api.deleteTask(task.id);
      await refreshAllTasks();
      pushToast("Bloco removido da rotina fixa.", "info");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const weeklySpecificCount = tasksForSelectedDay.filter((t) => t.kind === "weekly").length;

  return (
    <div className="animate-view-enter space-y-5">
      {/* Glass Pill Weekday Selector with GPU Sliding Indicator */}
      <div className="glass-pill relative p-1">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1 bottom-1 left-1 transition-transform duration-200"
          style={{
            width: "calc((100% - 8px) / 7)",
            transform: `translateX(${(selectedDay - 1) * 100}%)`,
            transitionTimingFunction: "var(--ease-move)",
            backgroundColor: "var(--item-surface-hover)",
            border: "1px solid var(--glass-border-hover)",
            borderTopColor: "var(--glass-border-top)",
            borderRadius: "calc(var(--radius-control) - 2px)",
            boxShadow: "inset 0 1px 0 var(--glass-highlight)",
          }}
        >
          <span
            className="absolute right-4 bottom-0 left-4 h-[2px] rounded-full"
            style={{ backgroundColor: "var(--accent)" }}
          />
        </div>

        <div className="relative z-10 grid grid-cols-7">
          {WEEKDAY_LABELS.map((day) => {
            const active = selectedDay === day.value;
            const isToday = todayWeekday === day.value;
            const count = dayCounts[day.value] ?? 0;
            return (
              <button
                key={day.value}
                onClick={() => handleSelectDay(day.value)}
                className="flex flex-col items-center justify-center py-2.5 transition-transform active:scale-[0.97]"
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="font-display text-lg leading-none tracking-[0.06em] transition-colors"
                    style={{ color: active ? "var(--text-primary)" : "var(--text-muted)" }}
                  >
                    {day.code}
                  </span>
                  {isToday && (
                    <span
                      title="Hoje"
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                </div>
                <span
                  className="tabular-nums mt-1 text-[11px] font-medium"
                  style={{ color: active ? "var(--accent)" : "var(--text-muted)" }}
                >
                  {String(count).padStart(2, "0")}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Add Fixed Routine Form */}
      <form onSubmit={handleCreate} className="glass-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl leading-none tracking-[0.05em]">
              {selectedDayMeta.name}
            </h2>
            <p className="tabular-nums mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
              {tasksForSelectedDay.length}{" "}
              {tasksForSelectedDay.length === 1 ? "bloco fixo" : "blocos fixos"} carregados
              automaticamente neste dia
            </p>
          </div>

          <div className="relative">
            <button
              type="button"
              disabled={weeklySpecificCount === 0 || duplicating}
              onClick={() => setDuplicateOpen((v) => !v)}
              className="btn-glass flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
              title={
                weeklySpecificCount === 0
                  ? "Adicione blocos específicos deste dia para copiar (blocos diários já aparecem em todos os dias)"
                  : "Copiar rotina deste dia para outro dia da semana"
              }
            >
              <Copy className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              Copiar {selectedDayMeta.code} para...
            </button>

            {duplicateOpen && (
              <div className="animate-popover-enter glass-panel absolute right-0 z-20 mt-2 w-56 p-1.5">
                <div
                  className="px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: "var(--text-muted)" }}
                >
                  Dia de destino
                </div>
                <div className="space-y-0.5">
                  {WEEKDAY_LABELS.filter((w) => w.value !== selectedDay).map((target) => (
                    <button
                      key={target.value}
                      type="button"
                      disabled={duplicating}
                      onClick={() => handleDuplicateTo(target.value)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-white/5"
                    >
                      <span>{target.name}</span>
                      <span
                        className="tabular-nums text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {target.code}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-2.5 border-t pt-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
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
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={`Novo bloco fixo para ${selectedDayMeta.name}...`}
            className="min-w-[200px] flex-1 bg-transparent text-sm outline-none"
            style={{ color: "var(--text-primary)" }}
          />
          <label
            className="flex items-center gap-1.5 border px-2.5 py-1.5"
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
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="tabular-nums bg-transparent text-xs outline-none"
              style={{ color: "var(--text-primary)" }}
            />
          </label>
          <button
            type="submit"
            disabled={!newTitle.trim() || submitting}
            className="btn-crimson px-3.5 py-1.5 text-xs font-medium"
          >
            Salvar bloco
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "day", label: `Apenas ${selectedDayMeta.code}` },
                { id: "daily", label: "Todos os dias" },
                { id: "custom", label: "Múltiplos dias" },
              ] as const
            ).map((opt) => {
              const active = newScope === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setNewScope(opt.id);
                    if (opt.id === "custom" && customDays.length === 0) {
                      setCustomDays([selectedDay]);
                    }
                  }}
                  className="border px-2.5 py-1 text-[11px] font-medium transition-colors"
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

            {newScope === "custom" &&
              WEEKDAY_LABELS.map((d) => {
                const on = customDays.includes(d.value);
                return (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => toggleCustomDay(d.value)}
                    className="tabular-nums border px-2 py-1 text-[11px] font-medium"
                    style={{
                      borderRadius: "var(--radius-control)",
                      borderColor: on ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: on ? "var(--accent)" : "var(--item-surface)",
                      color: on ? "#f8faf9" : "var(--text-muted)",
                    }}
                  >
                    {d.code}
                  </button>
                );
              })}
          </div>

          <div className="flex items-center gap-1">
            {[
              { v: 0, label: "Baixa" },
              { v: 1, label: "Normal" },
              { v: 2, label: "Alta" },
            ].map((p) => (
              <button
                key={p.v}
                type="button"
                onClick={() => setNewPriority(p.v)}
                className="border px-2 py-1 text-[11px] font-medium"
                style={{
                  borderRadius: "var(--radius-control)",
                  borderColor:
                    newPriority === p.v
                      ? p.v === 2
                        ? "var(--accent)"
                        : "var(--glass-border-hover)"
                      : "var(--border-subtle)",
                  color: newPriority === p.v ? "var(--text-primary)" : "var(--text-muted)",
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </form>

      {/* Fixed Routine Items List */}
      <section className="glass-panel p-4">
        {tasksForSelectedDay.length === 0 ? (
          <div
            className="border border-dashed px-6 py-10 text-center"
            style={{
              borderColor: "var(--border-subtle)",
              borderRadius: "var(--radius-control)",
            }}
          >
            <p className="text-sm font-medium">
              Sem blocos fixos em {selectedDayMeta.name}.
            </p>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
              Crie acima ou copie a programação de outro dia da semana.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {tasksForSelectedDay.map((task, idx) => {
              const isEditing = editingId === task.id;
              if (isEditing) {
                return (
                  <form
                    key={task.id}
                    onSubmit={saveEdit}
                    className="animate-view-enter glass-item space-y-2.5 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        autoFocus
                        className="glass-input flex-1 px-2.5 py-1.5 text-sm"
                      />
                      <input
                        type="time"
                        value={editTime}
                        onChange={(e) => setEditTime(e.target.value)}
                        className="glass-input tabular-nums px-2 py-1.5 text-xs"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditIsDaily((v) => !v)}
                          className="border px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            borderRadius: "var(--radius-control)",
                            borderColor: editIsDaily ? "var(--accent)" : "var(--border-subtle)",
                            backgroundColor: editIsDaily
                              ? "rgba(var(--accent-rgb), 0.16)"
                              : "transparent",
                            color: editIsDaily ? "var(--text-primary)" : "var(--text-muted)",
                          }}
                        >
                          Todos os dias
                        </button>
                        {WEEKDAY_LABELS.map((d) => {
                          const on = !editIsDaily && editDays.includes(d.value);
                          return (
                            <button
                              key={d.value}
                              type="button"
                              onClick={() => toggleEditDay(d.value)}
                              className="tabular-nums border px-1.5 py-0.5 text-[10px] font-medium"
                              style={{
                                borderRadius: "6px",
                                borderColor: on ? "var(--accent)" : "var(--border-subtle)",
                                backgroundColor: on ? "var(--accent)" : "transparent",
                                color: on ? "#f8faf9" : "var(--text-muted)",
                              }}
                            >
                              {d.code}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="btn-glass px-2 py-1 text-xs"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button type="submit" className="btn-crimson px-3 py-1 text-xs font-medium">
                          Salvar
                        </button>
                      </div>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={task.id}
                  style={{ ["--row-index" as string]: idx }}
                  className="glass-item stagger-row group flex items-center justify-between gap-4 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <span
                      className="font-mono-code w-12 shrink-0 text-xs"
                      style={{
                        color: task.scheduledTime
                          ? "var(--text-primary)"
                          : "var(--text-muted)",
                      }}
                    >
                      {task.scheduledTime || "--:--"}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{task.title}</div>
                      <div
                        className="tabular-nums mt-0.5 flex items-center gap-2 text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span>
                          {task.kind === "daily"
                            ? "Todos os dias"
                            : task.recurrenceDays
                                .map((d) => WEEKDAY_LABELS.find((w) => w.value === d)?.code ?? "")
                                .join(" · ")}
                        </span>
                        {task.priority === 2 && (
                          <span style={{ color: "var(--accent)" }}>Alta</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      onClick={() => beginEdit(task)}
                      title="Editar bloco"
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(task)}
                      title="Excluir bloco"
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/5"
                      style={{ color: "var(--accent)" }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
