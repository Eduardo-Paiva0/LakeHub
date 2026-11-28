// Tela de abertura em espiral exibida uma vez ao iniciar o LakeHub.
// Respeita a preferência do Windows de "reduzir animações" e avisa o store quando termina.
import { useEffect, useState } from "react";
import { useAppStore } from "../../store/useAppStore";

export function SpiralSplash() {
  const markIntroCompleted = useAppStore((s) => s.markIntroCompleted);
  const [phase, setPhase] = useState<"visible" | "exiting" | "done">(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return "done";
    }
    return "visible";
  });

  useEffect(() => {
    if (phase === "done") {
      markIntroCompleted();
      return;
    }

    // 0-880ms: spiral spins in & wordmark settles
    // 880-1340ms: gentle hold to appreciate logo + LAKEHUB
    // 1340-1720ms: smooth dissolve into center-emerging UI
    const exitTimer = window.setTimeout(() => {
      setPhase("exiting");
    }, 1340);

    const doneTimer = window.setTimeout(() => {
      setPhase("done");
      markIntroCompleted();
    }, 1740);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase, markIntroCompleted]);

  if (phase === "done") return null;

  const exiting = phase === "exiting";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center transition-all duration-[380ms]"
      style={{
        backgroundColor: "var(--bg-app)",
        opacity: exiting ? 0 : 1,
        transform: exiting ? "scale(1.03)" : "scale(1)",
        transitionTimingFunction: "var(--ease-out)",
      }}
    >
      {/* Ambient radial light behind spiral */}
      <div
        className="absolute h-72 w-72 rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(var(--accent-rgb), 0.18) 0%, rgba(143, 168, 157, 0.09) 46%, transparent 72%)",
        }}
      />

      <div className="relative flex flex-col items-center gap-4">
        <span className="spiral-splash-emblem lakehub-spiral-mark block h-28 w-28" />
        <div
          className="spiral-splash-wordmark font-display text-4xl leading-none"
          style={{ color: "var(--text-primary)" }}
        >
          LAKEHUB
        </div>
      </div>
    </div>
  );
}
