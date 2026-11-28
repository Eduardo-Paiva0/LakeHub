// Componente raiz do LakeHub.
// Junta a barra lateral, a troca de abas, a busca rápida (Ctrl+K), o timer de foco e a abertura em espiral.
import { useEffect } from "react";
import { QuickSearchModal } from "./components/layout/QuickSearchModal";
import { Sidebar } from "./components/layout/Sidebar";
import { SpiralSplash } from "./components/layout/SpiralSplash";
import { ToastStack } from "./components/layout/ToastStack";
import { CleanerPage } from "./pages/CleanerPage";
import { OrganizerPage } from "./pages/OrganizerPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShortcutsPage } from "./pages/ShortcutsPage";
import { TodayPage } from "./pages/TodayPage";
import { useAppStore } from "./store/useAppStore";
import { usePomodoroStore } from "./store/usePomodoroStore";

export default function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const bootstrap = useAppStore((s) => s.bootstrap);
  const setQuickSearchOpen = useAppStore((s) => s.setQuickSearchOpen);
  const quickSearchOpen = useAppStore((s) => s.quickSearchOpen);
  const refreshAllTasks = useAppStore((s) => s.refreshAllTasks);
  const pushToast = useAppStore((s) => s.pushToast);

  const pomodoroRunning = usePomodoroStore((s) => s.running);
  const tickPomodoro = usePomodoroStore((s) => s.tick);

  // Carrega configurações, tarefas, atalhos, logos e status do disco assim que o app abre
  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Atalho global dentro da janela (Ctrl+K) para abrir/fechar a busca rápida
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchOpen(!quickSearchOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [quickSearchOpen, setQuickSearchOpen]);

  // Mantém o cronômetro de foco (Pomodoro) rodando a cada segundo mesmo ao trocar de aba
  useEffect(() => {
    if (!pomodoroRunning) return;
    const id = window.setInterval(() => {
      tickPomodoro((task) => {
        pushToast(`Sessão de foco concluída: ${task.title}`, "success");
        refreshAllTasks();
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomodoroRunning, tickPomodoro, pushToast, refreshAllTasks]);

  return (
    <div className="relative h-screen w-screen overflow-hidden">
      {/* Fundo atmosférico estático em CSS (sem custo de CPU) */}
      <div className="atmosphere-bg" aria-hidden="true" />

      <div className="relative z-10 flex h-full w-full gap-3 p-3">
        <Sidebar />

        <main className="min-w-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4">
          {/* O key={activeTab} desmonta abas inativas para economizar memória */}
          <div key={activeTab}>
            {activeTab === "today" && <TodayPage />}
            {activeTab === "shortcuts" && <ShortcutsPage />}
            {activeTab === "organizer" && <OrganizerPage />}
            {activeTab === "cleaner" && <CleanerPage />}
            {activeTab === "settings" && <SettingsPage />}
          </div>
        </main>
      </div>

      {/* Camadas sobrepostas: tela de abertura, busca rápida, avisos e granulado leve */}
      <SpiralSplash />
      <QuickSearchModal />
      <ToastStack />
      <div className="film-grain-overlay" aria-hidden="true" />
    </div>
  );
}
