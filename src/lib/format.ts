// Funções utilitárias de formatação de datas, tamanhos de arquivo, saudações e relógio em pt-BR.
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Returns ISO weekday 1 (Monday) .. 7 (Sunday) for local today. */
export function getTodayWeekday(): number {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

export function getContextualGreeting(userName?: string): string {
  const hour = new Date().getHours();
  const base =
    hour >= 5 && hour < 12
      ? "BOM DIA"
      : hour >= 12 && hour < 18
        ? "BOA TARDE"
        : "BOA NOITE";
  const cleanName = userName?.trim();
  return cleanName ? `${base}, ${cleanName.toUpperCase()}` : base;
}

export function formatLongDatePtBR(date = new Date()): string {
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
  return formatted.toUpperCase();
}

export function formatRelativeTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 60) return "agora";
  if (diffSec < 3600) return `há ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `há ${Math.floor(diffSec / 3600)} h`;
  const days = Math.floor(diffSec / 86400);
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days}d`;
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

export function formatTimerSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const WEEKDAY_LABELS: {
  value: number;
  short: string;
  code: string;
  name: string;
}[] = [
  { value: 1, short: "S", code: "SEG", name: "Segunda-feira" },
  { value: 2, short: "T", code: "TER", name: "Terça-feira" },
  { value: 3, short: "Q", code: "QUA", name: "Quarta-feira" },
  { value: 4, short: "Q", code: "QUI", name: "Quinta-feira" },
  { value: 5, short: "S", code: "SEX", name: "Sexta-feira" },
  { value: 6, short: "S", code: "SÁB", name: "Sábado" },
  { value: 7, short: "D", code: "DOM", name: "Domingo" },
];
