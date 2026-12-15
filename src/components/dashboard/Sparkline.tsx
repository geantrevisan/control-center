import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";
import type { HistoryPoint } from "../../store/telemetry";

export function Sparkline({ data, k, color }: { data: HistoryPoint[]; k: "cpu" | "mem" | "temp" | "gpu"; color: string }) {
  const id = `spark-${k}`;
  return (
    <div className="h-14 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={k === "temp" ? ["dataMin - 5", "dataMax + 5"] : [0, 100]} />
          <Area
            type="monotone" dataKey={k} stroke={color} strokeWidth={1.8} fill={`url(#${id})`}
            isAnimationActive={false} connectNulls dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
