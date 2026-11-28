// Aba "Organizador" — organiza pastas escolhidas manualmente pelo usuário com base em regras.
// Sempre exige simulação prévia (preview) antes de mover qualquer arquivo e mantém histórico com opção de desfazer (Undo).
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  FolderPlus,
  HardDrive,
  History,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { formatBytes, formatRelativeTimestamp } from "../lib/format";
import { api } from "../lib/tauri";
import { useAppStore } from "../store/useAppStore";
import type {
  ManagedFolder,
  OrganizerRule,
  OrganizerRun,
  PreviewResult,
  RuleMatchType,
  SuggestedFolder,
} from "../types";

type SubView = "organize" | "rules" | "history";

const CATEGORY_OPTIONS = [
  { value: "images", label: "Imagens (jpg, png, webp, svg...)" },
  { value: "documents", label: "Documentos (pdf, docx, xlsx, md...)" },
  { value: "videos", label: "Vídeos (mp4, mkv, mov...)" },
  { value: "audio", label: "Áudio (mp3, wav, flac...)" },
  { value: "installers", label: "Instaladores (exe, msi, msix...)" },
  { value: "archives", label: "Compactados (zip, rar, 7z...)" },
  { value: "code", label: "Código (ts, rs, py, json...)" },
];

export function OrganizerPage() {
  const pushToast = useAppStore((s) => s.pushToast);
  const disks = useAppStore((s) => s.disks);
  const selectedDrive = useAppStore((s) => s.selectedDrive);
  const setSelectedDrive = useAppStore((s) => s.setSelectedDrive);

  const [subView, setSubView] = useState<SubView>("organize");
  const [folders, setFolders] = useState<ManagedFolder[]>([]);
  const [suggested, setSuggested] = useState<SuggestedFolder[]>([]);
  const [rules, setRules] = useState<OrganizerRule[]>([]);
  const [history, setHistory] = useState<OrganizerRun[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);

  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleName, setRuleName] = useState("");
  const [ruleMatchType, setRuleMatchType] = useState<RuleMatchType>("extensions");
  const [ruleMatchValue, setRuleMatchValue] = useState("");
  const [ruleDest, setRuleDest] = useState("");

  const loadAll = async (driveOverride?: string) => {
    try {
      const activeDrive = driveOverride ?? selectedDrive;
      const [f, s, r, h] = await Promise.all([
        api.listManagedFolders(),
        api.getSuggestedFolders(activeDrive),
        api.listOrganizerRules(),
        api.listOrganizerHistory(),
      ]);
      setFolders(f);
      setSuggested(s);
      setRules(r);
      setHistory(h);
      if (f.length > 0 && !selectedFolderId) {
        setSelectedFolderId(f[0].id);
      }
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  useEffect(() => {
    loadAll(selectedDrive);
  }, [selectedDrive]);

  const handleAddFolderPath = async (path: string, label?: string) => {
    try {
      const added = await api.addManagedFolder(path, label);
      await loadAll();
      setSelectedFolderId(added.id);
      setPreview(null);
      pushToast(`Pasta "${added.label}" adicionada.`, "success");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handlePickFolder = async () => {
    const picked = await api.pickFolder(
      `Escolher pasta no Disco ${selectedDrive} para organizar`,
      `${selectedDrive}\\`
    );
    if (picked) {
      await handleAddFolderPath(picked);
    }
  };

  const handleRemoveFolder = async (id: string) => {
    try {
      await api.removeManagedFolder(id);
      if (selectedFolderId === id) {
        setSelectedFolderId(null);
        setPreview(null);
      }
      await loadAll();
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handlePreview = async (folderId: string) => {
    setBusy(true);
    setSelectedFolderId(folderId);
    try {
      const result = await api.previewOrganization(folderId);
      setPreview(result);
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExecute = async () => {
    if (!preview || preview.moves.length === 0) return;
    setBusy(true);
    try {
      const result = await api.executeOrganization(preview.folderId);
      pushToast(
        `${result.filesMoved} ${result.filesMoved === 1 ? "arquivo movido" : "arquivos movidos"} com segurança.`,
        "success"
      );
      if (result.warnings.length > 0) {
        pushToast(`${result.filesSkipped} arquivo(s) em uso ignorado(s).`, "info");
      }
      setPreview(null);
      await loadAll();
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async (runId: string) => {
    setBusy(true);
    try {
      const res = await api.undoOrganization(runId);
      pushToast(
        `Desfeito: ${res.filesRestored} ${res.filesRestored === 1 ? "arquivo restaurado" : "arquivos restaurados"}.`,
        "success"
      );
      await loadAll();
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRule = async (rule: OrganizerRule) => {
    try {
      await api.upsertOrganizerRule({
        id: rule.id,
        name: rule.name,
        enabled: !rule.enabled,
        priority: rule.priority,
        matchType: rule.matchType,
        matchValue: rule.matchValue,
        destinationSubfolder: rule.destinationSubfolder,
      });
      setPreview(null);
      await loadAll();
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await api.deleteOrganizerRule(id);
      setPreview(null);
      await loadAll();
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.upsertOrganizerRule({
        name: ruleName,
        enabled: true,
        priority: 45,
        matchType: ruleMatchType,
        matchValue: ruleMatchValue,
        destinationSubfolder: ruleDest,
      });
      setRuleModalOpen(false);
      setRuleName("");
      setRuleMatchValue("");
      setRuleDest("");
      setPreview(null);
      await loadAll();
      pushToast("Regra criada.", "success");
    } catch (err) {
      pushToast(String(err), "error");
    }
  };

  const unaddedSuggested = suggested.filter(
    (s) => !folders.some((f) => f.path.toLowerCase() === s.path.toLowerCase())
  );
  const latestActiveRun = history.find((r) => !r.undoneAt && r.filesMoved > 0);
  const subTabs: { id: SubView; label: string; icon: typeof Eye }[] = [
    { id: "organize", label: "Pastas", icon: Eye },
    {
      id: "rules",
      label: `Regras (${rules.filter((r) => r.enabled).length})`,
      icon: SlidersHorizontal,
    },
    { id: "history", label: `Histórico (${history.length})`, icon: History },
  ];
  const subTabIndex = Math.max(
    0,
    subTabs.findIndex((t) => t.id === subView)
  );

  return (
    <div className="animate-view-enter mx-auto w-full max-w-[1600px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div>
          <h1 className="font-display text-4xl leading-none tracking-[0.05em]">
            ORGANIZADOR
          </h1>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Organize suas pastas com simulação prévia e opção de desfazer.
          </p>
        </div>

        {/* Sliding Glass Pill Sub-nav */}
        <div className="glass-pill relative grid grid-cols-3 p-1" style={{ minWidth: "330px" }}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 bottom-1 left-1 transition-transform duration-200"
            style={{
              width: "calc((100% - 8px) / 3)",
              transform: `translateX(${subTabIndex * 100}%)`,
              transitionTimingFunction: "var(--ease-move)",
              backgroundColor: "var(--accent)",
              borderRadius: "calc(var(--radius-control) - 2px)",
              boxShadow: "inset 0 1px 0 rgba(255,255,255,0.22)",
            }}
          />
          {subTabs.map(({ id, label, icon: Icon }) => {
            const active = subView === id;
            return (
              <button
                key={id}
                onClick={() => setSubView(id)}
                className="relative z-10 flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium transition-colors"
                style={{ color: active ? "#f8faf9" : "var(--text-muted)" }}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
      </header>

      {latestActiveRun && subView === "organize" && (
        <div
          className="glass-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
          style={{ borderColor: "rgba(104, 176, 135, 0.35)" }}
        >
          <span>
            Última organização ({formatRelativeTimestamp(latestActiveRun.executedAt)}):{" "}
            <strong className="tabular-nums">{latestActiveRun.filesMoved}</strong> arquivos em{" "}
            <span className="font-mono-code text-[11px]" style={{ color: "var(--text-muted)" }}>
              {latestActiveRun.folderPath}
            </span>
          </span>
          <button
            onClick={() => handleUndo(latestActiveRun.id)}
            disabled={busy}
            className="btn-glass flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
          >
            <RotateCcw className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
            Desfazer última
          </button>
        </div>
      )}

      {subView === "organize" && (
        <div className="space-y-5">
          {/* Managed Folders Glass Panel */}
          <section className="glass-panel space-y-4 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl leading-none tracking-[0.06em]">
                  PASTAS ESCOLHIDAS
                </h2>
                <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                  Pastas do sistema ficam protegidas automaticamente.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {disks.length > 0 && (
                  <label className="glass-input flex items-center gap-2 px-2.5 py-1.5 text-xs">
                    <HardDrive className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                    <select
                      value={selectedDrive}
                      onChange={(e) => setSelectedDrive(e.target.value)}
                      className="cursor-pointer bg-transparent font-medium outline-none"
                      style={{ color: "var(--text-primary)", backgroundColor: "var(--bg-surface)" }}
                    >
                      {disks.map((d) => (
                        <option
                          key={d.driveLabel}
                          value={d.driveLabel}
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            color: "var(--text-primary)",
                          }}
                        >
                          Disco {d.driveLabel}
                          {d.name ? ` (${d.name})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  onClick={handlePickFolder}
                  className="btn-crimson flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Escolher pasta
                </button>
              </div>
            </div>

            {unaddedSuggested.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Sugestões no Disco {selectedDrive}:
                </span>
                {unaddedSuggested.map((s) => (
                  <button
                    key={s.path}
                    onClick={() => handleAddFolderPath(s.path, s.label)}
                    className="btn-glass flex items-center gap-1 px-2.5 py-1 text-xs font-medium"
                  >
                    <Plus className="h-3 w-3" style={{ color: "var(--accent)" }} />
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            {folders.length === 0 ? (
              <div
                className="border border-dashed px-6 py-8 text-center text-xs"
                style={{
                  borderColor: "var(--border-subtle)",
                  color: "var(--text-muted)",
                  borderRadius: "var(--radius-control)",
                }}
              >
                Nenhuma pasta adicionada. Use uma sugestão acima ou clique em{" "}
                <strong>Escolher pasta</strong>.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {folders.map((folder) => {
                  const active = selectedFolderId === folder.id;
                  return (
                    <div
                      key={folder.id}
                      className="glass-item flex items-center justify-between gap-3 px-3.5 py-3"
                      style={{
                        borderColor: active ? "rgba(var(--accent-rgb), 0.55)" : undefined,
                      }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{folder.label}</div>
                        <div
                          className="font-mono-code truncate text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {folder.path}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          onClick={() => handlePreview(folder.id)}
                          disabled={busy}
                          className="btn-glass flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                        >
                          <Eye className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                          Simular
                        </button>
                        <button
                          onClick={() => handleRemoveFolder(folder.id)}
                          title="Remover da lista"
                          className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/5"
                          style={{ color: "var(--text-muted)" }}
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

          {/* Preview Results Glass Panel */}
          {preview && (
            <section className="animate-view-enter glass-panel overflow-hidden">
              <div
                className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-display text-xl leading-none tracking-[0.06em]">
                      SIMULAÇÃO (PREVIEW)
                    </h3>
                    <span
                      className="tabular-nums rounded-md px-2 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor: "rgba(var(--accent-rgb), 0.16)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {preview.moves.length} a mover
                    </span>
                  </div>
                  <p
                    className="font-mono-code mt-1 text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {preview.totalScanned} analisados em {preview.folderPath}
                    {preview.ignoredCount > 0 && ` · ${preview.ignoredCount} ignorados`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPreview(null)}
                    className="btn-glass px-3 py-1.5 text-xs font-medium"
                  >
                    Fechar
                  </button>
                  <button
                    onClick={handleExecute}
                    disabled={busy || preview.moves.length === 0}
                    className="btn-crimson flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Aplicar ({preview.moves.length})
                  </button>
                </div>
              </div>

              {preview.moves.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-10 text-center">
                  <ShieldCheck className="h-6 w-6" style={{ color: "var(--status-ok)" }} />
                  <p className="text-sm font-medium">Tudo organizado nesta pasta.</p>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Nenhum arquivo solto corresponde às regras ativas no momento.
                  </p>
                </div>
              ) : (
                <div className="max-h-96 space-y-1 overflow-y-auto p-3">
                  {preview.moves.map((mv) => (
                    <div
                      key={mv.sourcePath}
                      className="glass-item flex items-center justify-between gap-4 px-3.5 py-2 text-xs"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="truncate font-medium">{mv.fileName}</span>
                        <ArrowRight
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: "var(--text-muted)" }}
                        />
                        <span
                          className="font-mono-code truncate text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {mv.relativeDest}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        {mv.renamedOnConflict && (
                          <span
                            title="Conflito de nome resolvido automaticamente sem sobrescrever."
                            className="flex items-center gap-1 text-[11px] font-medium"
                            style={{ color: "var(--status-warn)" }}
                          >
                            <AlertTriangle className="h-3 w-3" />
                            Renomeado
                          </span>
                        )}
                        <span
                          className="rounded-md px-2 py-0.5 text-[11px]"
                          style={{
                            backgroundColor: "var(--item-surface-hover)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {mv.ruleName}
                        </span>
                        <span
                          className="font-mono-code w-16 text-right text-[11px]"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {formatBytes(mv.fileSize)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {subView === "rules" && (
        <section className="animate-view-enter glass-panel space-y-4 p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl leading-none tracking-[0.06em]">
                REGRAS DE CLASSIFICAÇÃO
              </h2>
              <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
                Suporta placeholders <span className="font-mono-code">{"{YYYY}"}</span> e{" "}
                <span className="font-mono-code">{"{MM}"}</span> no destino.
              </p>
            </div>
            <button
              onClick={() => setRuleModalOpen(true)}
              className="btn-crimson flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova regra
            </button>
          </div>

          <div className="space-y-1.5">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="glass-item flex items-center justify-between gap-4 px-3.5 py-3 text-xs"
              >
                <div className="flex items-center gap-3.5">
                  <button
                    onClick={() => handleToggleRule(rule)}
                    aria-label="Alternar regra"
                    className="toggle-switch relative h-5 w-9 rounded-full border transition-colors"
                    style={{
                      borderColor: rule.enabled ? "var(--accent)" : "var(--border-subtle)",
                      backgroundColor: rule.enabled
                        ? "rgba(var(--accent-rgb), 0.25)"
                        : "var(--item-surface)",
                    }}
                  >
                    <span
                      className="toggle-knob absolute top-0.5 h-3.5 w-3.5 rounded-full"
                      style={{
                        left: "2px",
                        ["--knob-translate" as string]: rule.enabled
                          ? "translateX(16px)"
                          : "translateX(0px)",
                        transform: rule.enabled ? "translateX(16px)" : "translateX(0px)",
                        backgroundColor: rule.enabled
                          ? "var(--accent)"
                          : "var(--text-muted)",
                      }}
                    />
                  </button>
                  <div>
                    <div className="text-sm font-medium">{rule.name}</div>
                    <div
                      className="font-mono-code mt-0.5 text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {rule.matchType === "category"
                        ? `categoria: ${rule.matchValue}`
                        : rule.matchType === "extensions"
                          ? `ext: ${rule.matchValue}`
                          : `idade >= ${rule.matchValue}d`}{" "}
                      → {rule.destinationSubfolder}/
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handleDeleteRule(rule.id)}
                  className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/5"
                  style={{ color: "var(--text-muted)" }}
                  title="Excluir regra"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {subView === "history" && (
        <section className="animate-view-enter glass-panel space-y-3 p-4">
          <h2 className="font-display text-xl leading-none tracking-[0.06em]">
            HISTÓRICO & DESFAZER (UNDO)
          </h2>

          {history.length === 0 ? (
            <div
              className="border border-dashed py-10 text-center text-xs"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--text-muted)",
                borderRadius: "var(--radius-control)",
              }}
            >
              Nenhuma organização executada ainda.
            </div>
          ) : (
            <div className="space-y-1.5">
              {history.map((run) => (
                <div
                  key={run.id}
                  className="glass-item flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 text-xs"
                >
                  <div>
                    <div className="text-sm font-medium">
                      <span className="tabular-nums">{run.filesMoved}</span>{" "}
                      {run.filesMoved === 1 ? "arquivo movido" : "arquivos movidos"}{" "}
                      <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>
                        · {formatRelativeTimestamp(run.executedAt)}
                      </span>
                    </div>
                    <div
                      className="font-mono-code mt-0.5 text-[11px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {run.folderPath}
                    </div>
                  </div>

                  {run.undoneAt ? (
                    <span
                      className="rounded-md px-2.5 py-1 text-[11px]"
                      style={{
                        backgroundColor: "var(--item-surface-hover)",
                        color: "var(--text-muted)",
                      }}
                    >
                      Desfeita {formatRelativeTimestamp(run.undoneAt)}
                    </span>
                  ) : (
                    <button
                      onClick={() => handleUndo(run.id)}
                      disabled={busy || run.filesMoved === 0}
                      className="btn-glass flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                    >
                      <RotateCcw className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                      Desfazer
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* New Rule Modal */}
      {ruleModalOpen && (
        <div
          className="modal-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
          onMouseDown={() => setRuleModalOpen(false)}
        >
          <form
            onSubmit={handleCreateRule}
            onMouseDown={(e) => e.stopPropagation()}
            className="animate-modal-enter glass-panel w-full max-w-md p-5"
          >
            <div
              className="mb-4 flex items-center justify-between border-b pb-3"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <h3 className="font-display text-xl leading-none tracking-[0.06em]">
                NOVA REGRA
              </h3>
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                style={{ color: "var(--text-muted)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                  Nome
                </label>
                <input
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Planilhas Financeiras"
                  className="glass-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                  Critério
                </label>
                <select
                  value={ruleMatchType}
                  onChange={(e) => {
                    const next = e.target.value as RuleMatchType;
                    setRuleMatchType(next);
                    setRuleMatchValue(
                      next === "category" ? "images" : next === "age_days" ? "60" : ""
                    );
                  }}
                  className="glass-input w-full px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--bg-surface)" }}
                >
                  <option value="extensions">Extensões (separadas por vírgula)</option>
                  <option value="category">Categoria de arquivo</option>
                  <option value="age_days">Idade mínima em dias</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                  {ruleMatchType === "category"
                    ? "Categoria"
                    : ruleMatchType === "age_days"
                      ? "Dias"
                      : "Extensões (ex.: pdf, csv, xlsx)"}
                </label>
                {ruleMatchType === "category" ? (
                  <select
                    value={ruleMatchValue || "images"}
                    onChange={(e) => setRuleMatchValue(e.target.value)}
                    className="glass-input w-full px-3 py-2 text-sm"
                    style={{ backgroundColor: "var(--bg-surface)" }}
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    value={ruleMatchValue}
                    onChange={(e) => setRuleMatchValue(e.target.value)}
                    placeholder={ruleMatchType === "age_days" ? "60" : "xlsx, csv, ods"}
                    className="glass-input font-mono-code w-full px-3 py-2 text-xs"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block font-medium" style={{ color: "var(--text-muted)" }}>
                  Subpasta destino
                </label>
                <input
                  required
                  value={ruleDest}
                  onChange={(e) => setRuleDest(e.target.value)}
                  placeholder="Planilhas/{YYYY}"
                  className="glass-input font-mono-code w-full px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="btn-glass px-3.5 py-1.5 text-xs font-medium"
              >
                Cancelar
              </button>
              <button type="submit" className="btn-crimson px-4 py-1.5 text-xs font-medium">
                Salvar regra
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
