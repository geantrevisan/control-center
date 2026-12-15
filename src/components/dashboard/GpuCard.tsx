import { CircleCheck, Gpu, ShieldAlert, Thermometer, TriangleAlert } from "lucide-react";
import { fmtTemp } from "../../lib/format";
import { fmtMb, fmtWatts, gpuMainTemp, vramPct } from "../../lib/gpu";
import { gpuTempTone } from "../../lib/sensors";
import { useTelemetry } from "../../store/telemetry";
import { Card } from "../ui/Card";
import { CircularGauge } from "../ui/CircularGauge";
import { Button } from "../ui/Controls";
import { EmptyState, LoadingState } from "../ui/Feedback";
import { Icon } from "../ui/Icon";
import { StatusBadge } from "../ui/StatusBadge";
import { Sparkline } from "./Sparkline";

const TONE_BADGE = { ok: "ok", warn: "warn", hot: "error", none: "muted" } as const;

export function GpuCard({ onOpen }: { onOpen: () => void }) {
  const gpus = useTelemetry((s) => s.gpus);
  const history = useTelemetry((s) => s.history);
  const lastUpdate = useTelemetry((s) => s.lastUpdate);
  const errors = useTelemetry((s) => s.gpuErrors);
  const g = gpus[0];

  if (!g) {
    return (
      <Card title="Placa de vídeo" icon={Gpu} accent="green">
        {lastUpdate == null ? (
          <LoadingState rows={4} />
        ) : (
          <EmptyState icon={Gpu} title="Sem telemetria da placa de vídeo">
            Os dados vêm do driver: Adrenalin (AMD) ou NVIDIA. Placas integradas ainda não são monitoradas.
          </EmptyState>
        )}
      </Card>
    );
  }

  const main = gpuMainTemp(g);
  const tone = gpuTempTone(main.value, main.hotspot);
  const vram = vramPct(g);
  const problems = errors?.available ? errors.resets + errors.errors + errors.hardware : null;

  return (
    <Card
      title="Placa de vídeo"
      subtitle={g.name + (gpus.length > 1 ? ` · +${gpus.length - 1}` : "")}
      icon={Gpu}
      accent="green"
      action={
        <Button size="sm" variant="ghost" onClick={onOpen}>
          Detalhes
        </Button>
      }
    >
      <div className="flex items-center gap-5">
        <CircularGauge value={g.load_core} from="#39e879" to="#00b8ff" sub="uso" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-text-3">
              <Icon icon={Thermometer} size="xs" /> {main.label}
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="text-2xl font-semibold tabular-nums">{fmtTemp(main.value)}</span>
              <StatusBadge tone={TONE_BADGE[tone]}>
                {tone === "ok" ? "Normal" : tone === "warn" ? "Alta" : tone === "hot" ? "Crítica" : "Sem sensor"}
              </StatusBadge>
            </div>
          </div>
          <Row label="VRAM" value={g.vram_used_mb != null ? `${fmtMb(g.vram_used_mb)} / ${fmtMb(g.vram_total_mb)}` : "—"} />
          {vram != null && (
            <div className="h-1 overflow-hidden rounded-full bg-line-soft">
              <div className="h-full rounded-full bg-gradient-to-r from-green to-cyan" style={{ width: `${Math.max(2, vram)}%` }} />
            </div>
          )}
          <Row label="Potência" value={fmtWatts(g.power_w)} />
        </div>
      </div>
      <div className="mt-3">
        <Sparkline data={history} k="gpu" color="#39e879" />
      </div>
      <div className="mt-2 text-xs">
        {g.throttle.length > 0 ? (
          <p className="flex items-center gap-2 text-yellow">
            <Icon icon={TriangleAlert} size="sm" /> Limitada por: {g.throttle.join(", ")}
          </p>
        ) : problems == null ? (
          <p className="text-text-3">Verificando o histórico de erros…</p>
        ) : problems === 0 ? (
          <p className="flex items-center gap-2 text-green">
            <Icon icon={CircleCheck} size="sm" /> Nenhum erro do driver em {errors!.window_days} dias
          </p>
        ) : (
          <p className="flex items-center gap-2 text-yellow">
            <Icon icon={ShieldAlert} size="sm" /> {problems} ocorrência(s) do driver em {errors!.window_days} dias
          </p>
        )}
      </div>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-xs text-text-3">{label}</span>
      <span className="text-[14px] font-semibold tabular-nums">{value}</span>
    </div>
  );
}
