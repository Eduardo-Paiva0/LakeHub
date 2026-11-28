// Resolve o ícone de cada atalho: procura primeiro na pasta `app-logos/` do usuário
// e só cai para ícones neutros (pasta, site, terminal) se nenhuma imagem combinar.
import { Calculator, FileText, Folder, Globe, Terminal } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import type { CustomAppLogo, ShortcutType } from "../../types";

/**
 * Matches a shortcut against user-provided logo files dropped into `app-logos/`.
 * Never generates hardcoded brand artwork — falls back to neutral Lucide icons
 * until the user adds their own logo file (e.g., steam.png, chrome.png, discord.svg).
 */
export function matchCustomLogo(
  customLogos: CustomAppLogo[],
  name: string,
  targetPath: string,
  explicitIcon?: string | null
): CustomAppLogo | null {
  if (customLogos.length === 0) return null;

  if (explicitIcon && explicitIcon !== "auto") {
    const clean = explicitIcon.trim().toLowerCase();
    const direct = customLogos.find(
      (l) => l.key === clean || l.fileName.toLowerCase() === clean
    );
    if (direct) return direct;
  }

  const hay = `${name} ${targetPath}`.toLowerCase();
  // Prefer longer stems first to avoid short accidental substring collisions
  const sorted = [...customLogos].sort((a, b) => b.key.length - a.key.length);
  for (const logo of sorted) {
    if (logo.key.length >= 2 && hay.includes(logo.key)) {
      return logo;
    }
  }

  return null;
}

interface AppIconProps {
  name: string;
  targetPath: string;
  targetType: ShortcutType;
  icon?: string | null;
  className?: string;
}

export function AppIcon({
  name,
  targetPath,
  targetType,
  icon,
  className = "h-5 w-5",
}: AppIconProps) {
  const customLogos = useAppStore((s) => s.customLogos);
  const matched = matchCustomLogo(customLogos, name, targetPath, icon);

  if (matched) {
    return (
      <img
        src={matched.dataUrl}
        alt={name || matched.label}
        draggable={false}
        className={`${className} rounded-[4px] object-contain`}
      />
    );
  }

  const hay = `${name} ${targetPath}`.toLowerCase();
  if (hay.includes("calc.exe") || hay.includes("calculadora")) {
    return <Calculator className={className} style={{ color: "var(--text-primary)" }} />;
  }
  if (hay.includes("notepad") || hay.includes("bloco de notas")) {
    return <FileText className={className} style={{ color: "var(--text-primary)" }} />;
  }
  if (targetType === "folder") {
    return <Folder className={className} style={{ color: "var(--text-primary)" }} />;
  }
  if (targetType === "url") {
    return <Globe className={className} style={{ color: "var(--text-primary)" }} />;
  }
  return <Terminal className={className} style={{ color: "var(--text-primary)" }} />;
}
