// Estado isolado do cronômetro Pomodoro (separado do store principal para não re-renderizar o app todo a cada segundo).
import { create } from "zustand";
import { api } from "../lib/tauri";
import type { Task } from "../types";

interface PomodoroState {
  activeTask: Task | null;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  startTaskFocus: (task: Task, fallbackMinutes?: number) => void;
  toggleRunning: () => void;
  resetTimer: () => void;
  closeTimer: () => void;
  tick: (onComplete: (task: Task) => void) => void;
}

export const usePomodoroStore = create<PomodoroState>((set, get) => ({
  activeTask: null,
  totalSeconds: 25 * 60,
  remainingSeconds: 25 * 60,
  running: false,

  startTaskFocus: (task, fallbackMinutes = 25) => {
    const mins = task.pomodoroMinutes || fallbackMinutes;
    const secs = mins * 60;
    set({
      activeTask: task,
      totalSeconds: secs,
      remainingSeconds: secs,
      running: true,
    });
  },

  toggleRunning: () => set((s) => ({ running: !s.running })),

  resetTimer: () =>
    set((s) => ({
      remainingSeconds: s.totalSeconds,
      running: false,
    })),

  closeTimer: () =>
    set({
      activeTask: null,
      running: false,
    }),

  tick: (onComplete) => {
    const { running, remainingSeconds, activeTask } = get();
    if (!running || !activeTask) return;

    if (remainingSeconds <= 1) {
      set({ running: false, remainingSeconds: 0 });
      api
        .incrementTaskPomodoro(activeTask.id)
        .catch(() => {})
        .finally(() => onComplete(activeTask));
    } else {
      set({ remainingSeconds: remainingSeconds - 1 });
    }
  },
}));
