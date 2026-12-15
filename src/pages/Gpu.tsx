import {
  Activity, CircleCheck, Cpu, Fan, Gauge, Gpu as GpuIcon, MemoryStick, Plug, RefreshCw, ShieldAlert,
  Thermometer, Zap, type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { GpuErrors, GpuStatus } from "../api";
import { AppHeader } from "../components/layout/AppHeader";
import { Card } from "../components/ui/Card";
import { CircularGauge } from "../components/ui/CircularGauge";
import { Button } from "../components/ui/Controls";
import { Banner, EmptyState, LoadingState } from "../components/ui/Feedback";
import { Icon } from "../components/ui/Icon";
import { StatusBadge, type BadgeTone } from "../components/ui/StatusBadge";
import { clamp, fmtPct, fmtTemp } from "../lib/format";
import { EVENT_LABEL, fmtMb, fmtMhz, fmtWatts, gpuAlerts, VENDOR_LABEL, vramPct } from "../lib/gpu";
import { gpuTempTone, type Tone } from "../lib/sensors";
import { refreshGpuErrors, useTelemetry, type GpuPoint } from "../store/telemetry";

export default function GpuPage() {
  const gpus = useTelemetry((s) => s.gpus);
  const lastUpdate = useTelemetry((s) => s.lastUpdate);

  return (
    <>
      <AppHeader
        title="Placa de vídeo"
        subtitle={gpus.length ? gpus.map((g) => g.name).join(" · ") : "Temperaturas, uso, energia e erros do driver"}
      />
      {gpus.length === 0 ? (
        <Card>
          {lastUpdate == null ? (
            <LoadingState rows={4} />
          ) : (
            <EmptyState icon={GpuIcon} title="Nenhuma placa de vídeo com telemetria">
              Os dados vêm do driver da placa: AMD Adrenalin (Windows), amdgpu (Linux) ou NVIDIA (Windows e Linux).
              Placas integradas ainda não são monitoradas.
            </EmptyState>
          )}
        </Card>
      ) : (
        <div className="space-y-5">
          {gpus.map((g) => (
            <GpuSection key={g.id} g={g} />
          ))}
        </div>
      )}
      <div className="mt-5">
        <ErrorsCard />
      </div>
    </>
  );
}

function GpuSection({ g }: { g: GpuStatus }) {
  const history = useTelemetry((s) => s.gpuHistory[g.id] ?? []);
  const alerts = gpuAlerts(g);
  const vram = vramPct(g);
  return (
    <section className="space-y-5">
      {alerts.length > 0 && (
        <Banner tone={alerts.some((a) => a.level === "error") ? "error" : "warn"} title="Atenção">
          {alerts.map((a) => a.text).join(" · ")}
        </Banner>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 min-[1780px]:grid-cols-4">
        <Card title="Uso" subtitle={g.name} icon={Activity} accent="green">
          <div className="flex items-center gap-5">
            <CircularGauge value={g.load_core} from="#39e879" to="#00b8ff" sub="núcleo" />
            <div className="min-w-0 flex-1 space-y-3">
              <Bar label="Controlador de memória" value={g.load_mem} text={fmtPct(g.load_mem)} />
              <Stat label="Clock do núcleo" value={fmtMhz(g.clock_core_mhz)} />
              <Stat label="Clock da memória" value={fmtMhz(g.clock_mem_mhz)} />
            </div>
          </div>
        </Card>

        <Card title="Temperaturas" subtitle="Hotspot é o ponto mais quente do chip" icon={Thermometer} accent="red">
          <div className="space-y-3.5">
            <TempRow label="Núcleo (borda)" v={g.temp_core} />
            <TempRow label="Hotspot (junção)" v={g.temp_hotspot} hotspot />
            <TempRow label="Memória de vídeo" v={g.temp_mem} />
          </div>
        </Card>

        <Card title="Memória de vídeo" subtitle={g.vram_total_mb ? `${fmtMb(g.vram_total_mb)} no total` : undefined} icon={MemoryStick} accent="cyan">
          <div className="flex items-center gap-5">
            <CircularGauge value={vram} from="#00b8ff" to="#287bff" sub="em uso" />
            <div className="min-w-0 flex-1 space-y-3">
              <Stat label="Em uso" value={fmtMb(g.vram_used_mb)} />
              <Stat label="Livre" value={g.vram_used_mb != null && g.vram_total_mb != null ? fmtMb(g.vram_total_mb - g.vram_used_mb) : "—"} />
              <Stat label="Total" value={fmtMb(g.vram_total_mb)} />
            </div>
          </div>
        </Card>

        <Card title="Energia e refrigeração" icon={Zap} accent="yellow">
          <div className="space-y-3">
            <Stat icon={Plug} label="Potência da placa" value={g.power_limit_w ? `${fmtWatts(g.power_w)} / ${fmtWatts(g.power_limit_w)}` : fmtWatts(g.power_w)} />
            <Stat icon={Gauge} label="Tensão do núcleo" value={g.voltage_mv != null ? `${Math.round(g.voltage_mv)} mV` : "—"} />
            <Stat icon={Fan} label="Ventoinha" value={fanText(g)} />
            <Stat icon={Cpu} label="Link PCIe" value={g.pcie_lanes ? `x${g.pcie_lanes}` : "—"} />
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {g.throttle.length === 0 ? (
                <StatusBadge tone="ok">Sem limitação</StatusBadge>
              ) : (
                g.throttle.map((t) => (
                  <StatusBadge key={t} tone="warn">{t}</StatusBadge>
                ))
              )}
            </div>
          </div>
        </Card>
      </div>

      <GpuChart history={history} />

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-text-3">
        <span>Fabricante: <span className="text-text-2">{VENDOR_LABEL[g.vendor]}</span></span>
        <span>Driver: <span className="text-text-2">{g.driver ?? "—"}</span></span>
        <span>Fonte dos dados: <span className="text-text-2">{g.backend}</span></span>
      </div>
    </section>
  );
}

function fanText(g: GpuStatus): string {
  if (g.fan_rpm === 0 && (g.fan_pct ?? 0) === 0) return "Parada (modo silencioso)";
  if (g.fan_rpm != null) return `${g.fan_rpm} RPM${g.fan_pct != null ? ` · ${Math.round(g.fan_pct)}%` : ""}`;
  return g.fan_pct != null ? `${Math.round(g.fan_pct)}%` : "—";
}

const TEMP_BAR: Record<Tone, string> = { ok: "from-green to-cyan", warn: "from-yellow to-orange", hot: "from-orange to-red", none: "from-text-3 to-text-3" };

function TempRow({ label, v, hotspot = false }: { label: string; v: number | null; hotspot?: boolean }) {
  const tone = gpuTempTone(v, hotspot);
  const pct = v == null ? 0 : clamp(((v - 20) / 90) * 100, 2, 100);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-text-2">{label}</span>
        <span className={`font-semibold tabular-nums ${tone === "hot" ? "text-red" : tone === "warn" ? "text-yellow" : ""}`}>
          {v == null ? "Não informado" : fmtTemp(v)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
        <motion.div className={`h-full rounded-full bg-gradient-to-r ${TEMP_BAR[tone]}`} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: "easeOut" }} />
      </div>
    </div>
  );
}

function Bar({ label, value, text }: { label: string; value: number | null; text: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-text-3">{label}</span>
        <span className="font-semibold tabular-nums">{text}</span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-line-soft">
        <div className="h-full rounded-full bg-gradient-to-r from-green to-cyan" style={{ width: `${value == null ? 0 : clamp(value, 2, 100)}%` }} />
      </div>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: string; icon?: LucideIcon }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="flex items-center gap-1.5 text-xs text-text-3">
        {icon && <Icon icon={icon} size="xs" />} {label}
      </span>
      <span className="text-right text-[14px] font-semibold tabular-nums">{value}</span>
    </div>
  );
}

// ------------------------------------------------------------- history chart

const SERIES = [
  { key: "load", name: "Uso", color: "#39e879", unit: "%", axis: "pct" },
  { key: "core", name: "Núcleo", color: "#00b8ff", unit: "°C", axis: "deg" },
  { key: "hotspot", name: "Hotspot", color: "#ff7626", unit: "°C", axis: "deg" },
  { key: "power", name: "Potência", color: "#a855f7", unit: " W", axis: "pct" },
] as const;

const time = (t: number) => new Date(t).toLocaleTimeString("pt-BR", { minute: "2-digit", second: "2-digit" });

function ChartTooltip({ active, payload, label }: Partial<TooltipContentProps<number, string>>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[10px] border border-line bg-[#0d1522]/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <div className="mb-1 text-text-3">{time(Number(label))}</div>
      {payload.map((p) => {
        const s = SERIES.find((x) => x.key === p.dataKey);
        return (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-text-2">
              <span className="size-2 rounded-full" style={{ background: p.color }} /> {s?.name}
            </span>
            <span className="font-semibold tabular-nums">{p.value == null ? "—" : `${Number(p.value).toFixed(0)}${s?.unit}`}</span>
          </div>
        );
      })}
    </div>
  );
}

function GpuChart({ history }: { history: GpuPoint[] }) {
  const series = SERIES.filter((s) => history.some((p) => p[s.key] != null));
  return (
    <Card title="Histórico" subtitle="Últimos 3 minutos · uso (%) e potência (W) à esquerda, temperaturas à direita" icon={Activity} accent="blue" bodyClassName="min-h-[260px]">
      {history.length < 2 ? (
        <LoadingState rows={4} />
      ) : (
        <div className="h-[240px]">
          <ResponsiveContainer>
            <LineChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="#1b2638" strokeDasharray="3 6" vertical={false} />
              <XAxis dataKey="t" tickFormatter={time} stroke="#64748b" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={48} />
              <YAxis yAxisId="pct" domain={[0, (max: number) => Math.max(100, Math.ceil(max / 50) * 50)]} stroke="#64748b" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis yAxisId="deg" orientation="right" domain={[20, 110]} stroke="#64748b" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}°`} />
              <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#263449" }} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#9aa9bd" }} />
              {series.map((s) => (
                <Line key={s.key} yAxisId={s.axis} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------- errors

const KIND_TONE: Record<string, BadgeTone> = { reset: "warn", error: "error", warning: "warn", hardware: "error" };

function ErrorsCard() {
  const e = useTelemetry((s) => s.gpuErrors);
  const loading = useTelemetry((s) => s.gpuErrorsLoading);
  const failure = useTelemetry((s) => s.gpuErrorsError);
  const at = useTelemetry((s) => s.gpuErrorsAt);

  return (
    <Card
      title="Erros e estabilidade"
      subtitle={e ? `${e.source} · últimos ${e.window_days} dias` : "Histórico do driver de vídeo"}
      icon={ShieldAlert}
      accent="purple"
      action={
        <Button size="sm" variant="ghost" icon={RefreshCw} loading={loading} onClick={() => refreshGpuErrors()}>
          Verificar agora
        </Button>
      }
    >
      {failure && <Banner tone="error" title="Não foi possível ler o histórico">{failure}</Banner>}
      {!e ? (
        !failure && <LoadingState rows={3} />
      ) : !e.available ? (
        <Banner tone="warn" title="Histórico indisponível">
          O log do sistema não pôde ser lido ({e.source}). No Linux o usuário precisa estar no grupo <code>systemd-journal</code> ou <code>adm</code>.
        </Banner>
      ) : (
        <ErrorsBody e={e} at={at} />
      )}
    </Card>
  );
}

function ErrorsBody({ e, at }: { e: GpuErrors; at: number | null }) {
  const tiles: { label: string; n: number; hint: string; tone: BadgeTone }[] = [
    { label: "Driver reiniciado", n: e.resets, hint: "Tela piscou ou travou e o sistema recuperou o driver (TDR)", tone: "warn" },
    { label: "Erros do driver", n: e.errors, hint: "Erros registrados pelo driver de vídeo", tone: "error" },
    { label: "Avisos do driver", n: e.warnings, hint: "Avisos registrados pelo driver de vídeo", tone: "warn" },
    { label: "Erros de hardware", n: e.hardware, hint: "WHEA (Windows) ou MCE/AER (Linux): CPU, memória ou PCIe", tone: "error" },
    { label: "Dumps de travamento", n: e.hang_dumps, hint: "Arquivos de LiveKernelReports\\WATCHDOG gravados quando a GPU travou", tone: "warn" },
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} title={t.hint} className="rounded-[12px] border border-line-soft bg-bg-2/60 px-3.5 py-3">
            <div className={`text-2xl font-semibold tabular-nums ${t.n ? (t.tone === "error" ? "text-red" : "text-yellow") : "text-text"}`}>{t.n}</div>
            <div className="mt-0.5 text-xs text-text-3">{t.label}</div>
          </div>
        ))}
      </div>
      {e.events.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-green">
          <Icon icon={CircleCheck} size="sm" /> Nenhum erro, reset ou falha de hardware registrado nos últimos {e.window_days} dias.
        </p>
      ) : (
        <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
          {e.events.map((ev, i) => (
            <div key={i} className="rounded-[12px] border border-line-soft bg-bg-2/60 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <StatusBadge tone={KIND_TONE[ev.kind]}>{EVENT_LABEL[ev.kind]}</StatusBadge>
                <span className="tabular-nums text-text-2">{new Date(ev.time).toLocaleString("pt-BR")}</span>
                <span className="text-text-3">{ev.source}</span>
              </div>
              <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-text-2" title={ev.message}>{ev.message}</p>
            </div>
          ))}
        </div>
      )}
      {at && <p className="text-[11px] text-text-3">Verificado às {new Date(at).toLocaleTimeString("pt-BR")} · atualiza sozinho a cada 5 minutos</p>}
    </div>
  );
}
