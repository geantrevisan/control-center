import { Bell, CircleCheck, Fan, HeartPulse, Thermometer, TriangleAlert, type LucideIcon } from "lucide-react";
import type { FanState } from "../../api";
import type { RgbSummary } from "../../hooks/useRgbSummary";
import { fmtTemp } from "../../lib/format";
import { gpuAlerts, gpuErrorAlerts, type Alert } from "../../lib/gpu";
import { maxTemp, systemTemperatures, tempTone } from "../../lib/sensors";
import { useTelemetry } from "../../store/telemetry";
import { Card } from "../ui/Card";
import { CircularGauge } from "../ui/CircularGauge";
import { Icon } from "../ui/Icon";
import { StatusBadge, type BadgeTone } from "../ui/StatusBadge";

/** Health is only "Saudável" when there is data to back it and nothing is wrong. */
export function assessHealth(input: { live: boolean; sensorsKnown: boolean; temps: number; hottest: number | null; fans: FanState | null; rgb: RgbSummary | null; gpu?: Alert[] }) {
  const alerts: Alert[] = [];
  if (!input.live) alerts.push({ level: "warn", text: "Sem leituras recentes dos sensores" });
  const tone = tempTone(input.hottest);
  if (tone === "hot") alerts.push({ level: "error", text: `Temperatura crítica (${fmtTemp(input.hottest)})` });
  else if (tone === "warn") alerts.push({ level: "warn", text: `Temperatura alta (${fmtTemp(input.hottest)})` });
  if (input.fans?.limitation) alerts.push({ level: "warn", text: "Controle de ventoinhas indisponível" });
  for (const f of input.fans?.fans ?? []) {
    const mode = input.fans?.modes[f.id]?.mode ?? "auto";
    if (mode !== "auto" && f.rpm === 0) alerts.push({ level: "error", text: `${f.label} parada em modo ${mode === "fixed" ? "fixo" : "curva"}` });
  }
  alerts.push(...(input.gpu ?? []));
  for (const c of input.rgb?.conflicts ?? []) alerts.push({ level: "info", text: c.title });

  const rank = { error: 0, warn: 1, info: 2 } as const;
  alerts.sort((a, b) => rank[a.level] - rank[b.level]);
  const errors = alerts.filter((a) => a.level === "error").length;
  const warns = alerts.filter((a) => a.level === "warn").length;
  const enoughData = input.live && input.sensorsKnown && input.temps > 0 && input.fans != null;

  let status: { label: string; tone: BadgeTone };
  if (errors) status = { label: "Atenção", tone: "error" };
  else if (warns) status = { label: "Verificar", tone: "warn" };
  else if (!enoughData) status = { label: "Dados insuficientes", tone: "muted" };
  else status = { label: "Saudável", tone: "ok" };

  const score = enoughData || errors || warns ? Math.max(5, 100 - errors * 35 - warns * 15) : null;
  return { alerts, status, score };
}

export function SystemHealthCard({ fans, rgb }: { fans: FanState | null; rgb: RgbSummary | null }) {
  const sensors = useTelemetry((s) => s.sensors);
  const lastUpdate = useTelemetry((s) => s.lastUpdate);
  const gpus = useTelemetry((s) => s.gpus);
  const gpuErrors = useTelemetry((s) => s.gpuErrors);
  const live = lastUpdate != null && Date.now() - lastUpdate < 6000;
  const temps = systemTemperatures(sensors);
  const hottest = maxTemp(sensors);
  const { alerts, status, score } = assessHealth({ live, sensorsKnown: lastUpdate != null, temps: temps.length, hottest, fans, rgb, gpu: [...gpus.flatMap(gpuAlerts), ...gpuErrorAlerts(gpuErrors)] });
  const spinning = fans?.fans.filter((f) => (f.rpm ?? 0) > 0).length ?? 0;
  const color = status.tone === "ok" ? ["#39e879", "#00b8ff"] : status.tone === "error" ? ["#ff4d5e", "#ff7626"] : status.tone === "warn" ? ["#f5c542", "#ff7626"] : ["#64748b", "#64748b"];

  return (
    <Card title="Saúde do sistema" icon={HeartPulse} accent={status.tone === "ok" ? "green" : status.tone === "error" ? "red" : status.tone === "warn" ? "yellow" : "muted"} action={<StatusBadge tone={status.tone}>{status.label}</StatusBadge>}>
      <div className="flex items-center gap-5">
        <CircularGauge value={score} from={color[0]} to={color[1]} label={score == null ? "—" : score} sub="índice" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <Row icon={Thermometer} label="Temperatura máx." value={temps.length ? fmtTemp(hottest) : "Sem sensor"} />
          <Row icon={Fan} label="Ventoinhas girando" value={fans ? `${spinning} de ${fans.fans.length}` : "—"} />
          <Row icon={Bell} label="Alertas" value={String(alerts.filter((a) => a.level !== "info").length)} />
        </div>
      </div>
      <div className="mt-4 space-y-1.5">
        {alerts.length === 0 ? (
          <p className="flex items-center gap-2 text-xs text-green">
            <Icon icon={CircleCheck} size="sm" /> {status.tone === "ok" ? "Nenhum problema encontrado" : "Aguardando dados"}
          </p>
        ) : (
          alerts.slice(0, 3).map((a, i) => (
            <p key={i} className={`flex items-center gap-2 text-xs ${a.level === "error" ? "text-red" : a.level === "warn" ? "text-yellow" : "text-text-2"}`}>
              <Icon icon={TriangleAlert} size="sm" className="shrink-0" />
              <span className="truncate">{a.text}</span>
            </p>
          ))
        )}
      </div>
    </Card>
  );
}

function Row({ icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 text-[13px]">
      <span className="flex items-center gap-2 text-text-3">
        <Icon icon={icon} size="sm" /> {label}
      </span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}
