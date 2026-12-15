import { Activity } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { useTelemetry } from "../../store/telemetry";
import { Card } from "../ui/Card";
import { LoadingState } from "../ui/Feedback";

const SERIES = [
  { key: "cpu", name: "CPU", color: "#ff7626", unit: "%" },
  { key: "mem", name: "Memória", color: "#00b8ff", unit: "%" },
  { key: "gpu", name: "GPU", color: "#39e879", unit: "%" },
  { key: "temp", name: "Temp. máxima", color: "#a855f7", unit: "°C" },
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
            <span className="font-semibold tabular-nums">
              {p.value == null ? "—" : `${Number(p.value).toFixed(0)}${s?.unit}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function PerformanceChart() {
  const history = useTelemetry((s) => s.history);
  return (
    <Card title="Histórico" subtitle="Últimos 3 minutos" icon={Activity} accent="blue" bodyClassName="min-h-[260px]">
      {history.length < 2 ? (
        <LoadingState rows={5} />
      ) : (
        <div className="h-[260px] w-full">
          <ResponsiveContainer>
            <LineChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="#1b2638" strokeDasharray="3 6" vertical={false} />
              <XAxis dataKey="t" tickFormatter={time} stroke="#64748b" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={48} />
              <YAxis yAxisId="pct" domain={[0, 100]} stroke="#64748b" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
              <YAxis yAxisId="deg" orientation="right" domain={[20, 100]} stroke="#64748b" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}°`} />
              <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#263449" }} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "#9aa9bd" }} />
              {SERIES.filter((s) => s.key !== "gpu" || history.some((p) => p.gpu != null)).map((s) => (
                <Line
                  key={s.key} yAxisId={s.key === "temp" ? "deg" : "pct"} type="monotone" dataKey={s.key} name={s.name}
                  stroke={s.color} strokeWidth={2} dot={false} connectNulls isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
