// Quadro interativo de post-its da rotina de hoje.
// Suporta arrastar, redimensionar (com limites min/max), editar inline, alternar para lista e auto-organizar.
// Para ficar bem leve, o arraste/redimensionamento move o DOM direto via requestAnimationFrame e só salva no banco ao soltar.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  GripHorizontal,
  LayoutGrid,
  List,
  Pencil,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { WEEKDAY_LABELS, getTodayIsoDate } from "../../lib/format";
import { api } from "../../lib/tauri";
import { useAppStore } from "../../store/useAppStore";
import { usePomodoroStore } from "../../store/usePomodoroStore";
import type { NoteColor, Task, TaskKind } from "../../types";

type FilterMode = "all" | "pending" | "recurring";
type ViewStyle = "board" | "list";

const DEFAULT_NOTE_W = 216;
const DEFAULT_NOTE_H = 158;
const MIN_NOTE_W = 185;
const MAX_NOTE_W = 420;
const MIN_NOTE_H = 138;
const MAX_NOTE_H = 360;
const BOARD_PADDING = 14;
const GRID_GAP = 14;

export const NOTE_PALETTES: Record<
  NoteColor,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    muted: string;
    swatch: string;
  }
> = {
  paper: {
    label: "Papel",
    bg: "#ECE4CE",
    border: "rgba(38, 34, 24, 0.18)",
    text: "#1D201D",
    muted: "#5A584E",
    swatch: "#ECE4CE",
  },
  sage: {
    label: "Sálvia",
    bg: "#CFE0D5",
    border: "rgba(24, 42, 33, 0.2)",
    text: "#16211B",
    muted: "#4A5E53",
    swatch: "#CFE0D5",
  },
  amber: {
    label: "Âmbar",
    bg: "#F0D796",
    border: "rgba(66, 48, 14, 0.2)",
    text: "#271E0E",
    muted: "#67532D",
    swatch: "#F0D796",
  },
  crimson: {
    label: "Carmesim",
    bg: "#ECC0C5",
    border: "rgba(92, 22, 30, 0.24)",
    text: "#2C1216",
    muted: "#6B383E",
    swatch: "#ECC0C5",
  },
  slate: {
    label: "Noir",
    bg: "#1A2320",
    border: "rgba(215, 230, 223, 0.16)",
    text: "#E0E8E3",
    muted: "#95A9A0",
    swatch: "#1A2320",
  },
};

interface NoteRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clampSize(w?: number | null, h?: number | null): { w: number; h: number } {
  return {
    w: Math.round(Math.max(MIN_NOTE_W, Math.min(MAX_NOTE_W, w ?? DEFAULT_NOTE_W))),
    h: Math.round(Math.max(MIN_NOTE_H, Math.min(MAX_NOTE_H, h ?? DEFAULT_NOTE_H))),
  };
}

function rectsOverlap(a: NoteRect, b: NoteRect, margin = 8): boolean {
  return (
    a.x < b.x + b.w + margin &&
    a.x + a.w + margin > b.x &&
    a.y < b.y + b.h + margin &&
    a.y + a.h + margin > b.y
  );
}

function computeGridSlot(index: number, boardWidth: number): { x: number; y: number } {
  const usableW = Math.max(DEFAULT_NOTE_W + BOARD_PADDING * 2, boardWidth);
  const cols = Math.max(
    1,
    Math.floor((usableW - BOARD_PADDING * 2 + GRID_GAP) / (DEFAULT_NOTE_W + GRID_GAP))
  );
  const col = index % cols;
  const row = Math.floor(index / cols);
  return {
    x: BOARD_PADDING + col * (DEFAULT_NOTE_W + GRID_GAP),
    y: BOARD_PADDING + row * (DEFAULT_NOTE_H + GRID_GAP),
  };
}

export function RoutineBoard() {
  const tasks = useAppStore((s) => s.tasks);
  const refreshAllTasks = useAppStore((s) => s.refreshAllTasks);
  const pushToast = useAppStore((s) => s.pushToast);
  const defaultPomodoro = useAppStore((s) => s.settings.pomodoroMinutes);

  const activePomodoroTask = usePomodoroStore((s) => s.activeTask);
  const startTaskFocus = usePomodoroStore((s) => s.startTaskFocus);

  const [filter, setFilter] = useState<FilterMode>("all");
  const [viewStyle, setViewStyle] = useState<ViewStyle>("board");

  const boardRef = useRef<HTMLDivElement>(null);
  const noteElRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const sizeLabelRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const [boardWidth, setBoardWidth] = useState(0);
  const [rects, setRects] = useState<Record<string, NoteRect>>({});
  const rectsRef = useRef<Record<string, NoteRect>>({});
  rectsRef.current = rects;

  const [zOrder, setZOrder] = useState<Record<string, number>>({});
  const topZRef = useRef(10);

  // Dragging state (updates DOM transform directly via rAF for 0 React rerenders during drag)
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    currentX: number;
    currentY: number;
    w: number;
    h: number;
    moved: boolean;
    rafId: number | null;
  } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Resizing state (updates DOM width/height directly via rAF for 0 React rerenders during resize)
  const resizeRef = useRef<{
    id: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originW: number;
    originH: number;
    currentW: number;
    currentH: number;
    x: number;
    y: number;
    resized: boolean;
    rafId: number | null;
  } | null>(null);
  const [resizingId, setResizingId] = useState<string | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editTime, setEditTime] = useState("");
  const [editKind, setEditKind] = useState<TaskKind>("once");
  const [editDays, setEditDays] = useState<number[]>([]);
  const [editPriority, setEditPriority] = useState(1);
  const [editColor, setEditColor] = useState<NoteColor>("paper");

  // Synchronous initial measurement + ResizeObserver (window resize, fullscreen, sidebar toggle)
  useLayoutEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    if (el.clientWidth > 120) {
      setBoardWidth(el.clientWidth);
    }
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 120) {
          setBoardWidth(Math.round(entry.contentRect.width));
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewStyle]);

  useEffect(() => {
    return () => {
      if (dragRef.current?.rafId) cancelAnimationFrame(dragRef.current.rafId);
      if (resizeRef.current?.rafId) cancelAnimationFrame(resizeRef.current.rafId);
    };
  }, []);

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (filter === "pending") return !t.completed;
      if (filter === "recurring") return t.kind !== "once";
      return true;
    });
  }, [tasks, filter]);

  // Sync persisted positions + sizes & auto-slot newly added post-its cleanly without overlap
  useEffect(() => {
    if (boardWidth <= 0) return;

    setRects((prev) => {
      const next: Record<string, NoteRect> = {};
      const occupied: NoteRect[] = [];

      const clampXForWidth = (x: number, w: number) =>
        Math.max(BOARD_PADDING, Math.min(Math.max(BOARD_PADDING, boardWidth - w - BOARD_PADDING), x));

      for (const task of tasks) {
        const size = clampSize(task.boardW, task.boardH);
        if (task.boardX !== null && task.boardY !== null) {
          const rect = { x: task.boardX, y: task.boardY, w: size.w, h: size.h };
          next[task.id] = rect;
          occupied.push({ ...rect, x: clampXForWidth(rect.x, rect.w) });
        } else if (prev[task.id]) {
          const existing = prev[task.id];
          const clampedX = clampXForWidth(existing.x, size.w);
          const candidate: NoteRect = { x: clampedX, y: existing.y, w: size.w, h: size.h };
          if (!occupied.some((o) => rectsOverlap(o, candidate))) {
            next[task.id] = candidate;
            occupied.push(candidate);
          }
        }
      }

      let slotIndex = 0;
      for (const task of tasks) {
        if (!next[task.id]) {
          const size = clampSize(task.boardW, task.boardH);
          let slot = computeGridSlot(slotIndex, boardWidth);
          let candidate: NoteRect = {
            x: clampXForWidth(slot.x, size.w),
            y: slot.y,
            w: size.w,
            h: size.h,
          };
          while (occupied.some((o) => rectsOverlap(o, candidate)) && slotIndex < 96) {
            slotIndex++;
            slot = computeGridSlot(slotIndex, boardWidth);
            candidate = {
              x: clampXForWidth(slot.x, size.w),
              y: slot.y,
              w: size.w,
              h: size.h,
            };
          }
          next[task.id] = candidate;
          occupied.push(candidate);
          slotIndex++;
        }
      }
      return next;
    });
  }, [tasks, boardWidth]);

  const effectiveBoardWidth = boardWidth > 0 ? boardWidth : 520;

  const boardMinHeight = useMemo(() => {
    let maxY = 410;
    for (const t of filtered) {
      const rect = rects[t.id];
      if (rect) {
        maxY = Math.max(maxY, rect.y + rect.h + 56);
      }
    }
    return Math.ceil(maxY);
  }, [filtered, rects]);

  const bringToFront = (id: string) => {
    topZRef.current += 1;
    const z = topZRef.current;
    setZOrder((prev) => ({ ...prev, [id]: z }));
  };

  // Drag handlers (zero React rerenders during movement)
  const handleDragStart = (e: React.PointerEvent, task: Task) => {
    if (editingId === task.id) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, textarea, select, [data-resize-handle='true']")) return;

    const current = rectsRef.current[task.id] ?? {
      ...computeGridSlot(0, effectiveBoardWidth),
      w: DEFAULT_NOTE_W,
      h: DEFAULT_NOTE_H,
    };
    const clampedX = Math.max(
      BOARD_PADDING,
      Math.min(Math.max(BOARD_PADDING, effectiveBoardWidth - current.w - BOARD_PADDING), current.x)
    );
    bringToFront(task.id);
    dragRef.current = {
      id: task.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: clampedX,
      originY: current.y,
      currentX: clampedX,
      currentY: current.y,
      w: current.w,
      h: current.h,
      moved: false,
      rafId: null,
    };
    setDraggingId(task.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      drag.moved = true;
    }

    const maxX = Math.max(BOARD_PADDING, effectiveBoardWidth - drag.w - BOARD_PADDING);
    drag.currentX = Math.max(BOARD_PADDING, Math.min(maxX, Math.round(drag.originX + dx)));
    drag.currentY = Math.max(BOARD_PADDING, Math.round(drag.originY + dy));

    if (drag.rafId === null) {
      drag.rafId = requestAnimationFrame(() => {
        const active = dragRef.current;
        if (!active) return;
        active.rafId = null;
        const el = noteElRefs.current[active.id];
        if (el) {
          el.style.transform = `translate3d(${active.currentX}px, ${active.currentY}px, 0) rotate(0deg) scale(1.025)`;
        }
        const boardEl = boardRef.current;
        if (boardEl) {
          const neededH = active.currentY + active.h + 56;
          if (neededH > boardEl.clientHeight) {
            boardEl.style.minHeight = `${Math.ceil(neededH)}px`;
          }
        }
      });
    }
  };

  const handleDragEnd = async (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.rafId !== null) {
      cancelAnimationFrame(drag.rafId);
    }
    dragRef.current = null;
    setDraggingId(null);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(drag.pointerId);
    } catch {
      // ignore
    }

    if (drag.moved) {
      const nextRect: NoteRect = {
        x: drag.currentX,
        y: drag.currentY,
        w: drag.w,
        h: drag.h,
      };
      setRects((prev) => ({ ...prev, [drag.id]: nextRect }));
      try {
        await api.updateTaskBoardLayout({
          id: drag.id,
          boardX: nextRect.x,
          boardY: nextRect.y,
          boardW: nextRect.w,
          boardH: nextRect.h,
        });
      } catch (err) {
        pushToast(String(err), "error");
      }
    }
  };

  // Resize handlers (bottom-right diagonal grip with strict min/max limits, zero rerenders during move)
  const handleResizeStart = (e: React.PointerEvent, task: Task) => {
    e.stopPropagation();
    const current = rectsRef.current[task.id] ?? {
      ...computeGridSlot(0, effectiveBoardWidth),
      w: DEFAULT_NOTE_W,
      h: DEFAULT_NOTE_H,
    };
    const clampedX = Math.max(
      BOARD_PADDING,
      Math.min(Math.max(BOARD_PADDING, effectiveBoardWidth - current.w - BOARD_PADDING), current.x)
    );
    bringToFront(task.id);
    resizeRef.current = {
      id: task.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originW: current.w,
      originH: current.h,
      currentW: current.w,
      currentH: current.h,
      x: clampedX,
      y: current.y,
      resized: false,
      rafId: null,
    };
    setResizingId(task.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleResizeMove = (e: React.PointerEvent) => {
    const rz = resizeRef.current;
    if (!rz) return;
    e.stopPropagation();

    const dx = e.clientX - rz.startClientX;
    const dy = e.clientY - rz.startClientY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      rz.resized = true;
    }

    const maxAllowedW = Math.max(
      MIN_NOTE_W,
      Math.min(MAX_NOTE_W, effectiveBoardWidth - rz.x - BOARD_PADDING)
    );
    rz.currentW = Math.round(Math.max(MIN_NOTE_W, Math.min(maxAllowedW, rz.originW + dx)));
    rz.currentH = Math.round(Math.max(MIN_NOTE_H, Math.min(MAX_NOTE_H, rz.originH + dy)));

    if (rz.rafId === null) {
      rz.rafId = requestAnimationFrame(() => {
        const active = resizeRef.current;
        if (!active) return;
        active.rafId = null;
        const el = noteElRefs.current[active.id];
        if (el) {
          el.style.width = `${active.currentW}px`;
          el.style.height = `${active.currentH}px`;
        }
        const label = sizeLabelRefs.current[active.id];
        if (label) {
          label.textContent = `${active.currentW} × ${active.currentH}`;
        }
      });
    }
  };

  const handleResizeEnd = async (e: React.PointerEvent) => {
    const rz = resizeRef.current;
    if (!rz) return;
    e.stopPropagation();

    if (rz.rafId !== null) {
      cancelAnimationFrame(rz.rafId);
    }
    resizeRef.current = null;
    setResizingId(null);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(rz.pointerId);
    } catch {
      // ignore
    }

    if (rz.resized) {
      const nextRect: NoteRect = {
        x: rz.x,
        y: rz.y,
        w: rz.currentW,
        h: rz.currentH,
      };
      setRects((prev) => ({ ...prev, [rz.id]: nextRect }));
      try {
        await api.updateTaskBoardLayout({
          id: rz.id,
          boardX: nextRect.x,
          boardY: nextRect.y,
          boardW: nextRect.w,
          boardH: nextRect.h,
        });
      } catch (err) {
        pushToast(String(err), "error");
      }
    }
  };

  // Flow-pack auto-arrange respecting each post-it's custom size!
  const handleAutoArrange = async () => {
    let cursorX = BOARD_PADDING;
    let cursorY = BOARD_PADDING;
    let rowHeight = 0;

    const updates = filtered.map((task) => {
      const existing = rectsRef.current[task.id];
      const w = Math.min(
        existing?.w ?? DEFAULT_NOTE_W,
        Math.max(MIN_NOTE_W, effectiveBoardWidth - BOARD_PADDING * 2)
      );
      const h = existing?.h ?? DEFAULT_NOTE_H;

      if (cursorX > BOARD_PADDING && cursorX + w + BOARD_PADDING > effectiveBoardWidth) {
        cursorX = BOARD_PADDING;
        cursorY += rowHeight + GRID_GAP;
        rowHeight = 0;
      }

      const x = Math.round(cursorX);
      const y = Math.round(cursorY);
      cursorX += w + GRID_GAP;
      rowHeight = Math.max(rowHeight, h);

      return { id: task.id, boardX: x, boardY: y, boardW: w, boardH: h };
    });

    setRects((prev) => {
      const next = { ...prev };
      for (const u of updates) {
        next[u.id] = { x: u.boardX, y: u.boardY, w: u.boardW, h: u.boardH };
      }
      return next;
    });

    try {
      await api.batchUpdateBoardPositions(updates);
      await refreshAllTasks();
      pushToast("Quadro organizado.", "info");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleToggle = async (task: Task) => {
    try {
      await api.toggleTaskCompletion(task.id, getTodayIsoDate());
      await refreshAllTasks();
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleDelete = async (task: Task) => {
    try {
      await api.deleteTask(task.id);
      if (editingId === task.id) setEditingId(null);
      await refreshAllTasks();
      pushToast("Post-it removido.", "info");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const beginEdit = (task: Task) => {
    bringToFront(task.id);
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditNotes(task.notes ?? "");
    setEditTime(task.scheduledTime ?? "");
    setEditKind(task.kind);
    setEditDays(task.recurrenceDays.length > 0 ? task.recurrenceDays : [1, 2, 3, 4, 5]);
    setEditPriority(task.priority);
    setEditColor(task.noteColor ?? "paper");
  };

  const toggleEditDay = (day: number) => {
    setEditDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editTitle.trim()) return;
    if (editKind === "weekly" && editDays.length === 0) {
      pushToast("Selecione ao menos um dia da semana.", "error");
      return;
    }
    try {
      await api.updateTask(editingId, {
        title: editTitle.trim(),
        notes: editNotes,
        scheduledTime: editTime,
        kind: editKind,
        recurrenceDays: editKind === "weekly" ? editDays : [],
        priority: editPriority,
        noteColor: editColor,
      });
      setEditingId(null);
      await refreshAllTasks();
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const formatRecurrenceCode = (task: Task) => {
    if (task.kind === "daily") return "Diária";
    if (task.kind === "weekly") {
      return task.recurrenceDays
        .map((d) => WEEKDAY_LABELS.find((w) => w.value === d)?.code ?? "")
        .filter(Boolean)
        .join(" · ");
    }
    return "Hoje";
  };

  return (
    <section className="glass-panel flex flex-col p-4">
      {/* Board Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xl leading-none tracking-[0.06em]">
            QUADRO DE HOJE
          </h2>
          <div className="flex items-center gap-0.5">
            {(
              [
                { id: "all", label: "Todas" },
                { id: "pending", label: "Pendentes" },
                { id: "recurring", label: "Fixas" },
              ] as const
            ).map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className="px-2 py-1 text-xs font-medium transition-colors"
                  style={{
                    borderRadius: "var(--radius-control)",
                    backgroundColor: active ? "var(--item-surface-hover)" : "transparent",
                    color: active ? "var(--text-primary)" : "var(--text-muted)",
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {viewStyle === "board" && filtered.length > 1 && (
            <button
              onClick={handleAutoArrange}
              title="Organizar todos os post-its no quadro"
              className="btn-glass flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
            >
              <LayoutGrid className="h-3.5 w-3.5" style={{ color: "var(--text-muted)" }} />
              Organizar
            </button>
          )}
          <button
            onClick={() => setViewStyle((v) => (v === "board" ? "list" : "board"))}
            title={viewStyle === "board" ? "Ver como lista" : "Ver como quadro de post-its"}
            className="btn-glass flex h-7 w-7 items-center justify-center"
            style={{ color: "var(--text-muted)" }}
          >
            {viewStyle === "board" ? (
              <List className="h-3.5 w-3.5" />
            ) : (
              <LayoutGrid className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div
          className="routine-board-canvas flex min-h-[280px] flex-col items-center justify-center border border-dashed px-6 py-10 text-center"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <p className="font-note text-xl" style={{ color: "var(--text-primary)" }}>
            {tasks.length === 0
              ? "Seu quadro de hoje está limpo."
              : "Nenhum post-it neste filtro."}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Adicione uma tarefa acima para fixar um novo post-it no quadro.
          </p>
        </div>
      ) : viewStyle === "board" ? (
        /* Draggable & Resizable Post-it Board */
        <div
          ref={boardRef}
          className="routine-board-canvas relative w-full overflow-x-hidden border"
          style={{
            minHeight: `${boardMinHeight}px`,
            borderColor: "var(--border-subtle)",
            touchAction: "none",
          }}
        >
          {filtered.map((task, idx) => {
            const palette = NOTE_PALETTES[task.noteColor] ?? NOTE_PALETTES.paper;
            const rect = rects[task.id] ?? {
              ...computeGridSlot(idx, effectiveBoardWidth),
              ...clampSize(task.boardW, task.boardH),
            };
            const isDragging = draggingId === task.id;
            const isResizing = resizingId === task.id;
            const isEditing = editingId === task.id;
            const isFocused = activePomodoroTask?.id === task.id;

            const displayW = isEditing ? Math.max(rect.w, 256) : rect.w;
            const maxVisibleX = Math.max(
              BOARD_PADDING,
              effectiveBoardWidth - displayW - BOARD_PADDING
            );
            const displayX = Math.max(BOARD_PADDING, Math.min(maxVisibleX, rect.x));
            const rotation =
              isDragging || isResizing || isEditing ? 0 : task.noteRotation ?? 0;
            const zIndex = isDragging || isResizing
              ? 45
              : isEditing
                ? 40
                : zOrder[task.id] ?? idx + 1;

            const pinColor = task.completed
              ? "#4F9B6F"
              : task.priority === 2
                ? "#D11F2D"
                : "#475550";

            return (
              <div
                key={task.id}
                ref={(el) => {
                  noteElRefs.current[task.id] = el;
                }}
                data-dragging={isDragging || isResizing}
                onPointerDown={(e) => handleDragStart(e, task)}
                onPointerMove={handleDragMove}
                onPointerUp={handleDragEnd}
                onPointerCancel={handleDragEnd}
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: `${displayW}px`,
                  height: isEditing ? "auto" : `${rect.h}px`,
                  minHeight: `${MIN_NOTE_H}px`,
                  zIndex,
                  backgroundColor: palette.bg,
                  border: isFocused
                    ? "1.5px solid var(--accent)"
                    : `1px solid ${palette.border}`,
                  color: palette.text,
                  opacity: task.completed && !isEditing ? 0.68 : 1,
                  transform: `translate3d(${displayX}px, ${rect.y}px, 0) rotate(${rotation}deg) scale(${isDragging ? 1.025 : 1})`,
                  cursor: isEditing ? "default" : isDragging ? "grabbing" : "grab",
                  userSelect: isEditing ? "auto" : "none",
                }}
                className="postit-card group flex flex-col justify-between p-3"
              >
                {/* Top Pin + Drag Handle + Quick Actions */}
                <div className="mb-1.5 flex shrink-0 items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: pinColor,
                        boxShadow:
                          "inset 0 1px 1px rgba(255,255,255,0.45), 0 1px 2px rgba(0,0,0,0.35)",
                      }}
                    />
                    <GripHorizontal
                      className="h-3.5 w-3.5 opacity-35 transition-opacity group-hover:opacity-75"
                      style={{ color: palette.muted }}
                    />
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      {!task.completed && (
                        <button
                          onClick={() => startTaskFocus(task, defaultPomodoro)}
                          title="Iniciar foco"
                          className="flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-black/10"
                          style={{ color: palette.muted }}
                        >
                          <Timer className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => beginEdit(task)}
                        title="Editar post-it"
                        className="flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-black/10"
                        style={{ color: palette.muted }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(task)}
                        title="Excluir post-it"
                        className="flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-black/10"
                        style={{ color: "#C41E28" }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <form onSubmit={saveEdit} className="space-y-2 text-xs">
                    <input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      autoFocus
                      placeholder="Título..."
                      className="font-note w-full rounded border px-2 py-1 text-base outline-none"
                      style={{
                        backgroundColor: "rgba(0,0,0,0.06)",
                        borderColor: palette.border,
                        color: palette.text,
                      }}
                    />
                    <textarea
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      rows={3}
                      placeholder="Anotação do dia..."
                      className="font-note w-full resize-none rounded border px-2 py-1 text-sm outline-none"
                      style={{
                        backgroundColor: "rgba(0,0,0,0.05)",
                        borderColor: palette.border,
                        color: palette.text,
                      }}
                    />

                    <div className="flex items-center gap-1.5">
                      <input
                        type="time"
                        value={editTime}
                        onChange={(e) => setEditTime(e.target.value)}
                        className="tabular-nums rounded border px-1.5 py-0.5 text-[11px] outline-none"
                        style={{
                          backgroundColor: "rgba(0,0,0,0.06)",
                          borderColor: palette.border,
                          color: palette.text,
                        }}
                      />
                      <select
                        value={editKind}
                        onChange={(e) => setEditKind(e.target.value as TaskKind)}
                        className="flex-1 rounded border px-1.5 py-0.5 text-[11px] outline-none"
                        style={{
                          backgroundColor: palette.bg,
                          borderColor: palette.border,
                          color: palette.text,
                        }}
                      >
                        <option value="once">Só hoje</option>
                        <option value="daily">Diária</option>
                        <option value="weekly">Dias fixos</option>
                      </select>
                    </div>

                    {editKind === "weekly" && (
                      <div className="flex flex-wrap gap-1">
                        {WEEKDAY_LABELS.map((d) => {
                          const on = editDays.includes(d.value);
                          return (
                            <button
                              key={d.value}
                              type="button"
                              onClick={() => toggleEditDay(d.value)}
                              className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: on ? "#D11F2D" : "rgba(0,0,0,0.08)",
                                color: on ? "#FFFFFF" : palette.text,
                              }}
                            >
                              {d.code}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1.5">
                        {(Object.keys(NOTE_PALETTES) as NoteColor[]).map((colorKey) => (
                          <button
                            key={colorKey}
                            type="button"
                            title={NOTE_PALETTES[colorKey].label}
                            onClick={() => setEditColor(colorKey)}
                            className="h-4 w-4 rounded-full border transition-transform active:scale-90"
                            style={{
                              backgroundColor: NOTE_PALETTES[colorKey].swatch,
                              borderColor:
                                editColor === colorKey ? "#D11F2D" : "rgba(0,0,0,0.28)",
                              boxShadow:
                                editColor === colorKey ? "0 0 0 1.5px #D11F2D" : "none",
                            }}
                          />
                        ))}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="flex h-6 w-6 items-center justify-center rounded hover:bg-black/10"
                          style={{ color: palette.muted }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="submit"
                          className="rounded px-2.5 py-1 text-[11px] font-semibold text-white"
                          style={{ backgroundColor: "#D11F2D" }}
                        >
                          Salvar
                        </button>
                      </div>
                    </div>
                  </form>
                ) : (
                  <>
                    <div
                      className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5"
                      onDoubleClick={() => beginEdit(task)}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          onClick={() => handleToggle(task)}
                          aria-label="Marcar como concluído"
                          className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-transform active:scale-90 ${
                            task.completed ? "animate-confirm-pulse" : ""
                          }`}
                          style={{
                            borderColor: task.completed ? "#4F9B6F" : palette.muted,
                            backgroundColor: task.completed ? "#4F9B6F" : "transparent",
                          }}
                        >
                          {task.completed && (
                            <Check className="h-3 w-3 stroke-[2.8] text-white" />
                          )}
                        </button>
                        <p
                          className={`font-note text-[18px] leading-snug break-words ${
                            task.completed ? "line-through opacity-60" : ""
                          }`}
                        >
                          {task.title}
                        </p>
                      </div>

                      {task.notes && (
                        <p
                          className="font-note pl-6 text-[14px] leading-snug whitespace-pre-wrap break-words opacity-90"
                          style={{ color: palette.muted }}
                        >
                          {task.notes}
                        </p>
                      )}
                    </div>

                    {/* Footer + Bottom-right Resize Handle */}
                    <div
                      className="tabular-nums relative mt-2 flex shrink-0 items-center justify-between gap-2 border-t pt-1.5 pr-4 text-[10px] font-medium"
                      style={{
                        borderColor: palette.border,
                        color: palette.muted,
                      }}
                    >
                      <span
                        ref={(el) => {
                          sizeLabelRefs.current[task.id] = el;
                        }}
                        className="truncate"
                      >
                        {isResizing
                          ? `${rect.w} × ${rect.h}`
                          : `${task.scheduledTime ? `${task.scheduledTime} · ` : ""}${formatRecurrenceCode(task)}`}
                      </span>
                      {!isResizing &&
                        (task.overdue && !task.completed ? (
                          <span className="font-semibold" style={{ color: "#B45309" }}>
                            Atrasada
                          </span>
                        ) : task.priority === 2 && !task.completed ? (
                          <span className="font-semibold" style={{ color: "#C41E28" }}>
                            Alta
                          </span>
                        ) : task.pomodoroCompleted > 0 ? (
                          <span>{task.pomodoroCompleted}x foco</span>
                        ) : null)}

                      {/* Diagonal Resize Grip */}
                      <div
                        data-resize-handle="true"
                        title="Arraste para redimensionar"
                        onPointerDown={(e) => handleResizeStart(e, task)}
                        onPointerMove={handleResizeMove}
                        onPointerUp={handleResizeEnd}
                        onPointerCancel={handleResizeEnd}
                        className="absolute -right-1.5 -bottom-1.5 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 opacity-30 transition-opacity hover:opacity-90 group-hover:opacity-70"
                      >
                        <svg
                          viewBox="0 0 10 10"
                          className="h-2.5 w-2.5"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M9 3.5L3.5 9M9 6.8L6.8 9"
                            stroke="currentColor"
                            strokeWidth="1.3"
                            strokeLinecap="round"
                          />
                        </svg>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Optional Compact List View */
        <div className="space-y-1.5">
          {filtered.map((task, idx) => (
            <div
              key={task.id}
              style={{ ["--row-index" as string]: idx }}
              className="glass-item stagger-row group flex items-center justify-between gap-3 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <button
                  onClick={() => handleToggle(task)}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-transform active:scale-90 ${
                    task.completed ? "animate-confirm-pulse" : ""
                  }`}
                  style={{
                    borderColor: task.completed
                      ? "var(--status-ok)"
                      : "var(--glass-border-hover)",
                    backgroundColor: task.completed ? "var(--status-ok)" : "transparent",
                  }}
                >
                  {task.completed && <Check className="h-3.5 w-3.5 stroke-[2.6] text-white" />}
                </button>
                <div className="min-w-0">
                  <div
                    className={`font-note truncate text-lg ${
                      task.completed ? "line-through opacity-50" : ""
                    }`}
                  >
                    {task.title}
                  </div>
                  <div
                    className="tabular-nums text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {task.scheduledTime ? `${task.scheduledTime} · ` : ""}
                    {formatRecurrenceCode(task)}
                    {task.notes ? ` — ${task.notes}` : ""}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 opacity-0 group-hover:opacity-100">
                <button
                  onClick={() => {
                    setViewStyle("board");
                    beginEdit(task);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/5"
                  style={{ color: "var(--text-muted)" }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(task)}
                  className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/5"
                  style={{ color: "var(--accent)" }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
