// Pilha de notificações rápidas (toasts) no canto inferior direito.
import { X } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";

export function ToastStack() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex flex-col gap-2">
      {toasts.map((t) => {
        const dotColor =
          t.tone === "error"
            ? "var(--accent)"
            : t.tone === "success"
              ? "var(--status-ok)"
              : "var(--text-muted)";
        return (
          <div
            key={t.id}
            className="animate-item-enter glass-panel pointer-events-auto flex max-w-sm items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
            />
            <span className="flex-1 leading-snug" style={{ color: "var(--text-primary)" }}>
              {t.text}
            </span>
            <button
              onClick={() => dismissToast(t.id)}
              className="opacity-60 transition-opacity hover:opacity-100"
              style={{ color: "var(--text-muted)" }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
