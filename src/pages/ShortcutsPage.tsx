// Aba "Atalhos" — lançador completo de programas, pastas e sites favoritos.
// Inclui busca, filtro por tipo/categoria, atalhos rápidos do Windows e acesso à pasta `app-logos/` para logos próprias.
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  FolderOpen,
  ImagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AppIcon } from "../components/shortcuts/AppIcon";
import { api } from "../lib/tauri";
import { useAppStore } from "../store/useAppStore";
import type { Shortcut, ShortcutType } from "../types";

type TypeFilter = "all" | ShortcutType;

const QUICK_WINDOWS_APPS: {
  name: string;
  targetType: ShortcutType;
  targetPath: string;
  category: string;
}[] = [
  {
    name: "Terminal",
    targetType: "app",
    targetPath: "C:\\Windows\\System32\\cmd.exe",
    category: "Sistema",
  },
  {
    name: "Bloco de Notas",
    targetType: "app",
    targetPath: "C:\\Windows\\System32\\notepad.exe",
    category: "Utilitários",
  },
  {
    name: "Calculadora",
    targetType: "app",
    targetPath: "C:\\Windows\\System32\\calc.exe",
    category: "Utilitários",
  },
  {
    name: "Explorador",
    targetType: "app",
    targetPath: "C:\\Windows\\explorer.exe",
    category: "Sistema",
  },
];

export function ShortcutsPage() {
  const shortcuts = useAppStore((s) => s.shortcuts);
  const customLogos = useAppStore((s) => s.customLogos);
  const refreshShortcuts = useAppStore((s) => s.refreshShortcuts);
  const refreshCustomLogos = useAppStore((s) => s.refreshCustomLogos);
  const pushToast = useAppStore((s) => s.pushToast);

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [reloadingLogos, setReloadingLogos] = useState(false);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [targetType, setTargetType] = useState<ShortcutType>("app");
  const [targetPath, setTargetPath] = useState("");
  const [category, setCategory] = useState("Programas");
  const [iconKey, setIconKey] = useState("auto");

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const s of shortcuts) {
      if (s.category.trim()) set.add(s.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [shortcuts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shortcuts.filter((s) => {
      if (typeFilter !== "all" && s.targetType !== typeFilter) return false;
      if (categoryFilter !== "all" && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.targetPath.toLowerCase().includes(q)
      );
    });
  }, [shortcuts, query, typeFilter, categoryFilter]);

  const openNewModal = () => {
    setEditingId(null);
    setName("");
    setTargetType("app");
    setTargetPath("");
    setCategory("Programas");
    setIconKey("auto");
    setModalOpen(true);
  };

  const openEditModal = (e: React.MouseEvent, s: Shortcut) => {
    e.stopPropagation();
    setEditingId(s.id);
    setName(s.name);
    setTargetType(s.targetType);
    setTargetPath(s.targetPath);
    setCategory(s.category);
    setIconKey(s.icon && customLogos.some((l) => l.key === s.icon) ? s.icon : "auto");
    setModalOpen(true);
  };

  const handleOpen = async (shortcut: Shortcut) => {
    try {
      await api.openShortcut(shortcut.id);
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await api.deleteShortcut(id);
      await refreshShortcuts();
      pushToast("Atalho removido.", "info");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleOpenLogosFolder = async () => {
    try {
      await api.openLogosFolder();
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleReloadLogos = async () => {
    setReloadingLogos(true);
    try {
      await refreshCustomLogos();
      const count = useAppStore.getState().customLogos.length;
      pushToast(
        count === 0
          ? "Nenhuma imagem encontrada em app-logos ainda."
          : `${count} ${count === 1 ? "logo carregada" : "logos carregadas"} da pasta app-logos.`,
        "info"
      );
    } finally {
      setReloadingLogos(false);
    }
  };

  const handleBrowse = async () => {
    try {
      const picked =
        targetType === "folder"
          ? await api.pickFolder("Escolher pasta")
          : await api.pickFile("Escolher programa (.exe, .lnk) ou arquivo");
      if (picked) {
        setTargetPath(picked);
        if (!name.trim()) {
          const base = picked.split(/[\\/]/).pop() ?? picked;
          setName(base.replace(/\.[^.]+$/, ""));
        }
      }
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !targetPath.trim()) return;
    try {
      await api.upsertShortcut({
        id: editingId,
        name: name.trim(),
        targetType,
        targetPath: targetPath.trim(),
        icon: iconKey === "auto" ? null : iconKey,
        category: category.trim() || "Geral",
      });
      await refreshShortcuts();
      setModalOpen(false);
      pushToast(editingId ? "Atalho atualizado." : "Atalho adicionado.", "success");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleQuickAddPreset = async (preset: (typeof QUICK_WINDOWS_APPS)[number]) => {
    try {
      await api.upsertShortcut(preset);
      await refreshShortcuts();
      pushToast(`"${preset.name}" adicionado aos atalhos.`, "success");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const typeTabs: { id: TypeFilter; label: string }[] = [
    { id: "all", label: "Todos" },
    { id: "app", label: "Programas" },
    { id: "folder", label: "Pastas" },
    { id: "url", label: "Sites" },
  ];
  const typeIndex = Math.max(
    0,
    typeTabs.findIndex((t) => t.id === typeFilter)
  );

  const missingQuickPresets = QUICK_WINDOWS_APPS.filter(
    (p) => !shortcuts.some((s) => s.targetPath.toLowerCase() === p.targetPath.toLowerCase())
  );

  return (
    <div className="animate-view-enter mx-auto w-full max-w-[1600px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div>
          <h1 className="font-display text-4xl leading-none tracking-[0.05em]">ATALHOS</h1>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Abra seus programas, pastas e sites favoritos em um clique.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleOpenLogosFolder}
            title="Abrir pasta app-logos para adicionar suas próprias logos (.png, .svg, .webp)"
            className="btn-glass flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
          >
            <ImagePlus className="h-3.5 w-3.5" style={{ color: "var(--text-muted)" }} />
            Pasta de logos
          </button>
          <button
            onClick={handleReloadLogos}
            disabled={reloadingLogos}
            title="Recarregar logos da pasta app-logos"
            className="btn-glass flex h-8 w-8 items-center justify-center"
            style={{ color: "var(--text-muted)" }}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reloadingLogos ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={openNewModal}
            className="btn-crimson flex items-center gap-1.5 px-4 py-2 text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo atalho
          </button>
        </div>
      </header>

      {/* Search & Filter Bar */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="glass-input flex min-w-[220px] flex-1 items-center gap-2 px-3 py-2">
          <Search className="h-3.5 w-3.5" style={{ color: "var(--text-muted)" }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filtrar programas, pastas ou sites..."
            className="w-full bg-transparent text-xs outline-none"
            style={{ color: "var(--text-primary)" }}
          />
        </div>

        <div className="glass-pill relative grid grid-cols-4 p-1" style={{ minWidth: "300px" }}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 transition-transform duration-200"
            style={{
              width: "calc((100% - 8px) / 4)",
              transform: `translateX(${typeIndex * 100}%)`,
              transitionTimingFunction: "var(--ease-move)",
              backgroundColor: "var(--accent)",
              borderRadius: "calc(var(--radius-control) - 2px)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22)",
            }}
          />
          {typeTabs.map((t) => {
            const active = typeFilter === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTypeFilter(t.id)}
                className="relative z-10 px-2.5 py-1 text-xs font-medium transition-colors"
                style={{ color: active ? "#f8faf9" : "var(--text-muted)" }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Chips */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setCategoryFilter("all")}
            className="btn-glass px-2.5 py-1 text-xs font-medium"
            style={{
              borderColor:
                categoryFilter === "all" ? "rgba(var(--accent-rgb), 0.7)" : undefined,
              backgroundColor:
                categoryFilter === "all" ? "rgba(var(--accent-rgb), 0.14)" : undefined,
            }}
          >
            Todas as categorias
          </button>
          {categories.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className="btn-glass px-2.5 py-1 text-xs font-medium"
                style={{
                  borderColor: active ? "rgba(var(--accent-rgb), 0.7)" : undefined,
                  backgroundColor: active ? "rgba(var(--accent-rgb), 0.14)" : undefined,
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {/* Responsive Shortcuts Grid (adapts smoothly to fullscreen & sidebar collapse) */}
      <section className="glass-panel p-4">
        {filtered.length === 0 ? (
          <div
            className="border border-dashed px-6 py-12 text-center"
            style={{
              borderColor: "var(--border-subtle)",
              borderRadius: "var(--radius-control)",
            }}
          >
            <p className="text-sm font-medium">Nenhum atalho encontrado.</p>
            <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
              Clique em <strong>Novo atalho</strong> para adicionar programas, pastas ou sites.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {filtered.map((s, idx) => (
              <div
                key={s.id}
                onClick={() => handleOpen(s)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") handleOpen(s);
                }}
                style={{ ["--row-index" as string]: idx }}
                className="glass-item glass-item-press stagger-row group flex cursor-pointer items-center gap-3 p-3.5"
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                  style={{ backgroundColor: "var(--item-surface-hover)" }}
                >
                  <AppIcon
                    name={s.name}
                    targetPath={s.targetPath}
                    targetType={s.targetType}
                    icon={s.icon}
                    className="h-6 w-6"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{s.name}</div>
                  <div
                    className="mt-0.5 flex items-center gap-1.5 text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <span>{s.category}</span>
                    <span>·</span>
                    <span className="truncate opacity-75">
                      {s.targetType === "app"
                        ? "Programa"
                        : s.targetType === "folder"
                          ? "Pasta"
                          : "Site"}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    onClick={(e) => openEditModal(e, s)}
                    title="Editar atalho"
                    className="hidden h-7 w-7 items-center justify-center rounded-md hover:bg-white/5 group-hover:flex"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={(e) => handleDelete(e, s.id)}
                    title="Remover atalho"
                    className="hidden h-7 w-7 items-center justify-center rounded-md hover:bg-white/5 group-hover:flex"
                    style={{ color: "var(--accent)" }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <ArrowUpRight
                    className="h-4 w-4 opacity-40 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                    style={{ color: "var(--accent)" }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick Suggestions for Guaranteed Windows Apps */}
      {missingQuickPresets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-1">
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            Adicionar rápido:
          </span>
          {missingQuickPresets.map((preset) => (
            <button
              key={preset.name}
              onClick={() => handleQuickAddPreset(preset)}
              className="btn-glass flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium"
            >
              <AppIcon
                name={preset.name}
                targetPath={preset.targetPath}
                targetType={preset.targetType}
                className="h-3.5 w-3.5"
              />
              {preset.name}
            </button>
          ))}
        </div>
      )}

      {/* Add / Edit Shortcut Modal */}
      {modalOpen && (
        <div
          className="modal-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
          onMouseDown={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onMouseDown={(e) => e.stopPropagation()}
            className="animate-modal-enter glass-panel w-full max-w-md p-5"
          >
            <div
              className="mb-4 flex items-center justify-between border-b pb-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-lg"
                  style={{ backgroundColor: "var(--item-surface-hover)" }}
                >
                  <AppIcon
                    name={name}
                    targetPath={targetPath}
                    targetType={targetType}
                    icon={iconKey}
                    className="h-5 w-5"
                  />
                </div>
                <h3 className="font-display text-xl leading-none tracking-[0.06em]">
                  {editingId ? "EDITAR ATALHO" : "NOVO ATALHO"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                style={{ color: "var(--text-muted)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1.5 block font-medium" style={{ color: "var(--text-muted)" }}>
                  Tipo
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "app", label: "Programa" },
                      { id: "folder", label: "Pasta" },
                      { id: "url", label: "Site" },
                    ] as const
                  ).map((t) => {
                    const active = targetType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTargetType(t.id)}
                        className="border px-2.5 py-2 text-xs font-medium transition-colors"
                        style={{
                          borderRadius: "var(--radius-control)",
                          borderColor: active ? "var(--accent)" : "var(--border-subtle)",
                          backgroundColor: active
                            ? "rgba(var(--accent-rgb), 0.16)"
                            : "var(--item-surface)",
                          color: active ? "var(--text-primary)" : "var(--text-muted)",
                        }}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                  Nome
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Steam, Chrome, Discord, VS Code..."
                  className="glass-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                  {targetType === "url" ? "Endereço" : "Caminho no PC"}
                </label>
                <div className="flex gap-2">
                  <input
                    required
                    value={targetPath}
                    onChange={(e) => setTargetPath(e.target.value)}
                    placeholder={
                      targetType === "url"
                        ? "https://github.com"
                        : targetType === "folder"
                          ? "C:\\Projetos"
                          : "C:\\...\\programa.exe"
                    }
                    className="glass-input font-mono-code w-full px-3 py-2 text-xs"
                  />
                  {targetType !== "url" && (
                    <button
                      type="button"
                      onClick={handleBrowse}
                      className="btn-glass flex shrink-0 items-center gap-1.5 px-3 py-2 text-xs font-medium"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Procurar
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                    Categoria
                  </label>
                  <input
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Programas, Jogos..."
                    className="glass-input w-full px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                    Logo (pasta app-logos)
                  </label>
                  <select
                    value={iconKey}
                    onChange={(e) => setIconKey(e.target.value)}
                    className="glass-input w-full px-2.5 py-2 text-xs"
                    style={{ backgroundColor: "var(--bg-surface)" }}
                  >
                    <option value="auto">Automático pelo nome</option>
                    {customLogos.map((logo) => (
                      <option key={logo.key} value={logo.key}>
                        {logo.fileName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn-glass px-3.5 py-1.5 text-xs font-medium"
              >
                Cancelar
              </button>
              <button type="submit" className="btn-crimson px-4 py-1.5 text-xs font-medium">
                {editingId ? "Salvar alterações" : "Salvar atalho"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
