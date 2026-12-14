import { Cpu, MemoryStick, Thermometer } from "lucide-react";
import { fmtBytes, fmtTemp } from "../../lib/format";
import { cpuLoad, cpuTemp, memUsedPct, tempTone } from "../../lib/sensors";
import { useTelemetry } from "../../store/telemetry";
import { Card } from "../ui/Card";
import { CircularGauge } from "../ui/CircularGauge";
import { Icon } from "../ui/Icon";
import { StatusBadge } from "../ui/StatusBadge";
import { Sparkline } from "./Sparkline";

const TONE_BADGE = { ok: "ok", warn: "warn", hot: "error", none: "muted" } as const;

export function CpuCard() {
  const sensors = useTelemetry((s) => s.sensors);
  const history = useTelemetry((s) => s.history);
  const info = useTelemetry((s) => s.info);
  const load = cpuLoad(sensors);
  const temp = cpuTemp(sensors);
  const tone = tempTone(temp?.value);
  return (
    <Card title="Processador" subtitle={info?.cpu ?? "CPU"} icon={Cpu} accent="orange">
      <div className="flex items-center gap-5">
        <CircularGauge value={load} sub="uso" />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-text-3">
              <Icon icon={Thermometer} size="xs" /> Temperatura
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="text-2xl font-semibold tabular-nums">{fmtTemp(temp?.value)}</span>
              {temp ? (
                <StatusBadge tone={TONE_BADGE[tone]}>{tone === "ok" ? "Normal" : tone === "warn" ? "Alta" : "Crítica"}</StatusBadge>
              ) : (
                <StatusBadge tone="muted">Sem sensor</StatusBadge>
              )}
            </div>
            {temp && <div className="truncate text-[11px] text-text-3">{temp.label}</div>}
          </div>
          <div className="text-xs text-text-3">{info ? `${info.cpu_cores} threads` : ""}</div>
        </div>
      </div>
      <div className="mt-4">
        <Sparkline data={history} k="cpu" color="#ff7626" />
      </div>
    </Card>
  );
}

export function MemoryCard() {
  const sensors = useTelemetry((s) => s.sensors);
  const history = useTelemetry((s) => s.history);
  const info = useTelemetry((s) => s.info);
  const pct = memUsedPct(sensors);
  const total = info?.memory_total ?? null;
  const used = pct != null && total != null ? (pct / 100) * total : null;
  return (
    <Card title="Memória RAM" subtitle={total ? `${fmtBytes(total)} instalados` : "Memória"} icon={MemoryStick} accent="cyan">
      <div className="flex items-center gap-5">
        <CircularGauge value={pct} from="#00b8ff" to="#287bff" sub="em uso" />
        <div className="min-w-0 flex-1 space-y-3">
          <Stat label="Em uso" value={used != null ? fmtBytes(used) : "—"} />
          <Stat label="Livre" value={used != null && total != null ? fmtBytes(total - used) : "—"} />
          <Stat label="Total" value={total != null ? fmtBytes(total) : "—"} />
        </div>
      </div>
      <div className="mt-4">
        <Sparkline data={history} k="mem" color="#00b8ff" />
      </div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-xs text-text-3">{label}</span>
      <span className="text-[15px] font-semibold tabular-nums">{value}</span>
    </div>
  );
}
