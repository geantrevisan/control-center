import { CircuitBoard, Cpu, Info, MemoryStick, Monitor, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { fmtBytes } from "../../lib/format";
import { useTelemetry } from "../../store/telemetry";
import { Skeleton } from "../ui/Feedback";
import { Icon } from "../ui/Icon";

function Spec({ icon, label, value, sub }: { icon: LucideIcon; label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-[12px] border border-line-soft bg-bg-2/60 px-3.5 py-2.5 backdrop-blur">
      <Icon icon={icon} size="card" className="shrink-0 text-orange" />
      <div className="min-w-0">
        <div className="text-[10px] font-medium tracking-wider text-text-3 uppercase">{label}</div>
        <div className="truncate text-[13px] font-semibold" title={value}>{value}</div>
        {sub && <div className="truncate text-[11px] text-text-3">{sub}</div>}
      </div>
    </div>
  );
}

/** Board identity strip at the top of the dashboard. */
export function SystemHero() {
  const info = useTelemetry((s) => s.info);
  const err = useTelemetry((s) => s.infoError);
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-gradient-to-br from-[#141f30] via-card to-[#0c131f] p-5 shadow-[var(--shadow-card)]"
    >
      <div className="pointer-events-none absolute -top-20 right-10 h-56 w-96 rounded-full bg-orange/12 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-64 h-48 w-72 rounded-full bg-cyan/8 blur-3xl" />
      <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="flex min-w-[260px] items-center gap-4">
          <span className="grid size-14 place-items-center rounded-[14px] bg-orange/12 text-orange ring-1 ring-orange/30 shadow-[var(--shadow-glow-orange)]">
            <Icon icon={CircuitBoard} size="xl" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-medium tracking-[0.2em] text-text-3 uppercase">{info?.board_vendor ?? "Placa-mãe"}</div>
            {info ? (
              <h1 className="truncate text-[24px] leading-tight font-bold tracking-tight">{info.board_name ?? "Modelo não identificado"}</h1>
            ) : err ? (
              <p className="text-sm text-red">Não foi possível ler o sistema: {err}</p>
            ) : (
              <Skeleton className="mt-1 h-7 w-56" />
            )}
          </div>
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2.5 xl:grid-cols-4">
          {info ? (
            <>
              <Spec icon={Info} label="BIOS" value={info.bios_version ?? "Indisponível"} />
              <Spec icon={Cpu} label="Processador" value={info.cpu || "Indisponível"} sub={`${info.cpu_cores} threads`} />
              <Spec icon={MemoryStick} label="Memória" value={fmtBytes(info.memory_total)} />
              <Spec icon={Monitor} label="Sistema" value={info.os_version || info.os} sub={info.hostname} />
            </>
          ) : (
            Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[58px]" />)
          )}
        </div>
      </div>
    </motion.section>
  );
}
