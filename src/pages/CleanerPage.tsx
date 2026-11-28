// Aba "Limpeza" — analisa arquivos temporários, instaladores antigos, arquivos parados e pastas vazias.
// Por padrão envia tudo para a Lixeira do Windows (exclusão permanente exige confirmação explícita).
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatBytes } from "../lib/format";
import { api } from "../lib/tauri";
import { useAppStore } from "../store/useAppStore";
import type { CleanupExecuteResult, CleanupScanResult } from "../types";

export function CleanerPage() {
  const settings = useAppStore((s) => s.settings);
  const disks = useAppStore((s) => s.disks);
  const selectedDrive = useAppStore((s) => s.selectedDrive);
  const setSelectedDrive = useAppStore((s) => s.setSelectedDrive);
  const refreshSystemStatus = useAppStore((s) => s.refreshSystemStatus);
  const pushToast = useAppStore((s) => s.pushToast);

  const [scan, setScan] = useState<CleanupScanResult | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  const [permanent, setPermanent] = useState(false);
  const [confirmPermanent, setConfirmPermanent] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [lastResult, setLastResult] = useState<CleanupExecuteResult | null>(null);

  const runScan = async (foldersOverride?: string[], driveOverride?: string) => {
    setScanning(true);
    setLastResult(null);
    try {
      const folders = foldersOverride ?? extraFolders;
      const drive = driveOverride ?? selectedDrive;
      const result = await api.scanCleanupTargets({
        drive,
        extraFolders: folders.length > 0 ? folders : undefined,
        oldInstallersDays: settings.oldInstallersDays,
        oldFilesDays: settings.oldFilesDays,
      });
      setScan(result);
      setSelectedIds(
        result.categories
          .filter((c) => c.selectedByDefault && c.fileCount > 0)
          .map((c) => c.id)
      );
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setScanning(false);
    }
  };

  // Reanalisa automaticamente quando o usuário troca a partição ativa (no menu lateral ou nesta tela)
  useEffect(() => {
    runScan(undefined, selectedDrive);
  }, [selectedDrive]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAddScanFolder = async () => {
    const picked = await api.pickFolder(
      `Adicionar pasta no Disco ${selectedDrive} para análise`,
      `${selectedDrive}\\`
    );
    if (picked && !extraFolders.includes(picked)) {
      const next = [...extraFolders, picked];
      setExtraFolders(next);
      await runScan(next);
    }
  };

  const handleRemoveScanFolder = async (path: string) => {
    const next = extraFolders.filter((p) => p !== path);
    setExtraFolders(next);
    await runScan(next);
  };

  const selectedCategories = (scan?.categories ?? []).filter((c) =>
    selectedIds.includes(c.id)
  );
  const selectedBytes = selectedCategories.reduce((sum, c) => sum + c.totalBytes, 0);
  const selectedCount = selectedCategories.reduce((sum, c) => sum + c.fileCount, 0);

  const performCleanup = async () => {
    if (!scan || selectedCategories.length === 0) return;
    setCleaning(true);
    setConfirmPermanent(false);
    try {
      const pathsByCategory: Record<string, string[]> = {};
      for (const cat of selectedCategories) {
        pathsByCategory[cat.id] = cat.paths;
      }

      const res = await api.executeCleanup({
        categoryIds: selectedCategories.map((c) => c.id),
        pathsByCategory,
        permanent,
      });
      setLastResult(res);
      pushToast(
        `${formatBytes(res.bytesFreed)} liberados (${res.filesRemoved} itens).`,
        "success"
      );
      await Promise.all([refreshSystemStatus(), runScan()]);
    } catch (err) {
      pushToast(String(err), "error");
    } finally {
      setCleaning(false);
    }
  };

  const handleCleanClick = () => {
    if (permanent) {
      setConfirmPermanent(true);
    } else {
      performCleanup();
    }
  };

  return (
    <div className="animate-view-enter mx-auto w-full max-w-[1600px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div>
          <h1 className="font-display text-4xl leading-none tracking-[0.05em]">
            LIMPEZA
          </h1>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Libere espaço no disco com segurança enviando arquivos para a Lixeira.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor rápido de partição sincronizado com o rodapé do menu */}
          {disks.length > 0 && (
            <label className="glass-input flex items-center gap-2 px-2.5 py-1.5 text-xs">
              <HardDrive className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent)" }} />
              <select
                value={selectedDrive}
                onChange={(e) => setSelectedDrive(e.target.value)}
                disabled={scanning || cleaning}
                className="cursor-pointer bg-transparent font-medium outline-none"
                style={{ color: "var(--text-primary)", backgroundColor: "var(--bg-surface)" }}
              >
                {disks.map((d) => (
                  <option
                    key={d.driveLabel}
                    value={d.driveLabel}
                    style={{ backgroundColor: "var(--bg-surface)", color: "var(--text-primary)" }}
                  >
                    Disco {d.driveLabel}
                    {d.name ? ` (${d.name})` : ""} · {formatBytes(d.availableBytes)} livres
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            onClick={handleAddScanFolder}
            className="btn-glass flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Pasta extra
          </button>
          <button
            onClick={() => runScan()}
            disabled={scanning || cleaning}
            className="btn-glass flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`} />
            {scanning ? "Analisando..." : "Reanalisar"}
          </button>
        </div>
      </header>

      {extraFolders.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span style={{ color: "var(--text-muted)" }}>Pastas extras:</span>
          {extraFolders.map((p) => (
            <span
              key={p}
              className="glass-item font-mono-code flex items-center gap-1.5 px-2.5 py-1 text-[11px]"
            >
              {p}
              <button
                onClick={() => handleRemoveScanFolder(p)}
                style={{ color: "var(--accent)" }}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Action Hero Glass Panel */}
      <section className="glass-panel flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div>
          <div
            className="text-[11px] font-medium tracking-wider uppercase"
            style={{ color: "var(--text-muted)" }}
          >
            Espaço selecionado no Disco {scan?.driveLabel ?? selectedDrive}
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="font-display tabular-nums text-4xl leading-none tracking-[0.04em]">
              {formatBytes(selectedBytes)}
            </span>
            <span className="tabular-nums text-xs" style={{ color: "var(--text-muted)" }}>
              {selectedCount} {selectedCount === 1 ? "item" : "itens"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setPermanent((v) => !v)}
            className="btn-glass flex items-center gap-2 px-3.5 py-2 text-xs font-medium"
            style={{
              borderColor: permanent ? "rgba(var(--accent-rgb), 0.7)" : undefined,
              backgroundColor: permanent ? "rgba(var(--accent-rgb), 0.14)" : undefined,
            }}
          >
            {permanent ? (
              <>
                <AlertTriangle className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
                Exclusão permanente
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5" style={{ color: "var(--status-ok)" }} />
                Lixeira do Windows
              </>
            )}
          </button>

          <button
            onClick={handleCleanClick}
            disabled={cleaning || scanning || selectedCategories.length === 0}
            className="btn-crimson flex items-center gap-2 px-4 py-2 text-xs font-medium"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {cleaning ? "Limpando..." : "Limpar selecionados"}
          </button>
        </div>
      </section>

      {lastResult && (
        <div
          className="animate-view-enter glass-panel px-4 py-3 text-xs"
          style={{ borderColor: "rgba(104, 176, 135, 0.4)" }}
        >
          <strong>Limpeza concluída:</strong>{" "}
          <span className="tabular-nums font-semibold">
            {formatBytes(lastResult.bytesFreed)}
          </span>{" "}
          liberados (<span className="tabular-nums">{lastResult.filesRemoved}</span> itens{" "}
          {lastResult.usedRecycleBin
            ? "enviados para a Lixeira"
            : "excluídos permanentemente"}
          ).
          {lastResult.skippedInUse > 0 &&
            ` ${lastResult.skippedInUse} arquivo(s) em uso foram pulados com segurança.`}
        </div>
      )}

      {/* Categories Structural Glass Panel (no nested blur on items) */}
      <section className="glass-panel space-y-2 p-4">
        {(scan?.categories ?? []).map((cat, idx) => {
          const checked = selectedIds.includes(cat.id);
          const expanded = expandedIds.includes(cat.id);
          return (
            <div
              key={cat.id}
              style={{ ["--row-index" as string]: idx }}
              className="glass-item stagger-row overflow-hidden"
            >
              <div className="flex items-center justify-between gap-4 px-3.5 py-3">
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    onClick={() => toggleSelect(cat.id)}
                    disabled={cat.fileCount === 0}
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-transform active:scale-90 disabled:opacity-30"
                    style={{
                      borderColor: checked ? "var(--accent)" : "var(--glass-border-hover)",
                      backgroundColor: checked ? "var(--accent)" : "transparent",
                    }}
                  >
                    {checked && <Check className="h-3.5 w-3.5 stroke-[2.6] text-white" />}
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{cat.name}</span>
                      <span
                        className="tabular-nums rounded-md px-2 py-0.5 text-[11px]"
                        style={{
                          backgroundColor: "var(--item-surface-hover)",
                          color: "var(--text-muted)",
                        }}
                      >
                        {cat.fileCount} {cat.fileCount === 1 ? "item" : "itens"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>
                      {cat.description}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono-code text-sm font-medium">
                    {formatBytes(cat.totalBytes)}
                  </span>
                  {cat.sampleItems.length > 0 && (
                    <button
                      onClick={() => toggleExpand(cat.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/5"
                      style={{ color: "var(--text-muted)" }}
                      title="Inspecionar maiores itens"
                    >
                      {expanded ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {expanded && cat.sampleItems.length > 0 && (
                <div
                  className="animate-view-enter border-t px-11 py-3"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div
                    className="mb-1.5 text-[11px] font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Maiores itens detectados (amostra):
                  </div>
                  <div className="space-y-1">
                    {cat.sampleItems.map((item) => (
                      <div
                        key={item.path}
                        className="font-mono-code flex items-center justify-between gap-4 text-[11px]"
                      >
                        <span className="truncate" title={item.path}>
                          {item.name}
                        </span>
                        <span className="shrink-0" style={{ color: "var(--text-muted)" }}>
                          {formatBytes(item.sizeBytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Permanent Deletion Confirmation Modal */}
      {confirmPermanent && (
        <div
          className="modal-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
          onMouseDown={() => setConfirmPermanent(false)}
        >
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="animate-modal-enter glass-panel w-full max-w-md p-5"
            style={{ borderColor: "rgba(var(--accent-rgb), 0.55)" }}
          >
            <div className="flex items-center gap-2.5">
              <Trash2 className="h-4 w-4" style={{ color: "var(--accent)" }} />
              <h3 className="font-display text-xl leading-none tracking-[0.06em]">
                CONFIRMAR EXCLUSÃO PERMANENTE
              </h3>
            </div>
            <p
              className="mt-3 text-xs leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              Você ativou a exclusão permanente para{" "}
              <strong style={{ color: "var(--text-primary)" }}>
                {selectedCount} itens ({formatBytes(selectedBytes)})
              </strong>
              . Esses arquivos não poderão ser recuperados pela Lixeira do Windows.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmPermanent(false)}
                className="btn-glass px-3.5 py-1.5 text-xs font-medium"
              >
                Cancelar
              </button>
              <button
                onClick={performCleanup}
                className="btn-crimson px-4 py-1.5 text-xs font-medium"
              >
                Excluir permanentemente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
