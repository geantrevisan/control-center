import { CircuitBoard, Fan, Gpu, House, Layers, Settings, Sparkles, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { isMock, isShot } from "../../api";
import { useTelemetry } from "../../store/telemetry";
import { currentVersion } from "../../updater";
import { Icon } from "../ui/Icon";

export type PageId = "dashboard" | "gpu" | "lighting" | "fans" | "profiles" | "settings";
export const PAGES: { id: PageId; label: string; icon: LucideIcon }[] = [
  { id: "dashboard", label: "Painel", icon: House },
  { id: "gpu", label: "Placa de vídeo", icon: Gpu },
  { id: "lighting", label: "Iluminação RGB", icon: Sparkles },
  { id: "fans", label: "Ventoinhas", icon: Fan },
  { id: "profiles", label: "Perfis", icon: Layers },
  { id: "settings", label: "Configurações", icon: Settings },
];

/** Own mark (not a vendor logo): a stylised chip outline. */
function BrandMark() {
  return (
    <span className="relative grid size-10 place-items-center rounded-[12px] bg-gradient-to-br from-orange to-[#c2410c] shadow-[0_8px_24px_-8px_rgb(255_118_38/0.8)]">
      <span className="absolute inset-[3px] rounded-[9px] bg-[#1a0d05]/40" />
      <Icon icon={CircuitBoard} size="card" className="relative text-white" />
    </span>
  );
}

export function AppSidebar({ page, onPage, dryRun }: { page: PageId; onPage: (p: PageId) => void; dryRun: boolean }) {
  const info = useTelemetry((s) => s.info);
  const lastUpdate = useTelemetry((s) => s.lastUpdate);
  const [version, setVersion] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    currentVersion().then(setVersion).catch(() => undefined);
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(t);
  }, []);
  const live = lastUpdate != null && now - lastUpdate < 6000;

  return (
    <aside className="relative flex w-[248px] shrink-0 flex-col overflow-hidden border-r border-line-soft bg-sidebar">
      {/* ambient light */}
      <div className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-orange/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-10 size-72 rounded-full bg-blue/8 blur-3xl" />

      <div className="relative flex items-center gap-3 px-5 pt-6 pb-5">
        <BrandMark />
        <div className="min-w-0">
          <div className="text-[15px] leading-tight font-bold tracking-[0.14em]">CONTROL</div>
          <div className="text-[11px] font-semibold tracking-[0.32em] text-orange">CENTER</div>
        </div>
      </div>

      <div className="relative mx-4 mb-5 rounded-[12px] border border-line-soft bg-white/[0.02] px-3 py-2.5">
        <div className="text-[10px] font-medium tracking-wider text-text-3 uppercase">Placa-mãe</div>
        <div className="truncate text-[13px] font-semibold" title={info?.board_name ?? ""}>
          {info?.board_name ?? (info ? "Não identificada" : "…")}
        </div>
        <div className="truncate text-[11px] text-text-3">{info?.board_vendor ?? ""}</div>
      </div>

      <nav className="relative flex flex-1 flex-col gap-1 px-3">
        {PAGES.map((p) => {
          const active = p.id === page;
          return (
            <button
              key={p.id}
              onClick={() => onPage(p.id)}
              className={`relative flex h-11 items-center gap-3 rounded-[11px] px-3 text-sm font-medium transition-colors duration-150 ${
                active ? "text-text" : "text-text-2 hover:bg-white/[0.035] hover:text-text"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="nav-active"
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  className="absolute inset-0 rounded-[11px] bg-gradient-to-r from-orange/16 to-orange/[0.02] ring-1 ring-orange/25"
                >
                  <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-orange shadow-[0_0_12px_rgb(255_118_38)]" />
                </motion.span>
              )}
              <Icon icon={p.icon} size="nav" className={`relative ${active ? "text-orange" : ""}`} />
              <span className="relative">{p.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="relative space-y-2 border-t border-line-soft px-5 py-4 text-[11px]">
        {dryRun && (
          <button onClick={() => onPage("settings")} className="w-full rounded-lg bg-yellow/10 px-2.5 py-1.5 text-left font-medium text-yellow ring-1 ring-yellow/25">
            Modo simulação (RGB) ativo
          </button>
        )}
        {isMock && !isShot && <div className="rounded-lg bg-cyan/8 px-2.5 py-1.5 text-cyan ring-1 ring-cyan/20">Demonstração no navegador</div>}
        <div className="flex items-center justify-between text-text-3">
          <span className="flex items-center gap-2">
            <span className={`size-2 rounded-full ${live ? "animate-pulse-soft bg-green shadow-[0_0_8px_#39e879]" : "bg-text-3"}`} />
            {live ? "Monitorando" : "Sem leituras"}
          </span>
          <span className="tabular-nums">v{version || "…"}</span>
        </div>
      </div>
    </aside>
  );
}
