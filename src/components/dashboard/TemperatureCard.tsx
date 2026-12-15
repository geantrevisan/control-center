import { Thermometer } from "lucide-react";
import { motion } from "motion/react";
import type { Sensor } from "../../api";
import { clamp, fmtTemp } from "../../lib/format";
import { systemTemperatures, tempTone } from "../../lib/sensors";
import { useTelemetry } from "../../store/telemetry";
import { Card } from "../ui/Card";
import { EmptyState, LoadingState } from "../ui/Feedback";

const BAR = { ok: "from-green to-cyan", warn: "from-yellow to-orange", hot: "from-orange to-red", none: "from-text-3 to-text-3" };

/** One sensor row: real backend label, value and a bar from 20 to 100 °C. */
export function TemperatureSensor({ s }: { s: Sensor }) {
  const tone = tempTone(s.value);
  const pct = clamp(((s.value - 20) / 80) * 100, 2, 100);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="truncate text-text-2" title={s.id}>{s.label}</span>
        <span className={`font-semibold tabular-nums ${tone === "hot" ? "text-red" : tone === "warn" ? "text-yellow" : ""}`}>
          {fmtTemp(s.value)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
        <motion.div
          className={`h-full rounded-full bg-gradient-to-r ${BAR[tone]}`}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        />
      </div>
    </div>
  );
}

export function TemperatureCard() {
  const sensors = useTelemetry((s) => s.sensors);
  const lastUpdate = useTelemetry((s) => s.lastUpdate);
  const temps = systemTemperatures(sensors);
  return (
    <Card title="Temperaturas" subtitle={temps.length ? `${temps.length} sensores` : undefined} icon={Thermometer} accent="red">
      {lastUpdate == null ? (
        <LoadingState rows={5} />
      ) : temps.length === 0 ? (
        <EmptyState icon={Thermometer} title="Nenhum sensor de temperatura">
          No Windows as temperaturas da placa vêm do chip ITE pelo PawnIO, com o app aberto como administrador.
        </EmptyState>
      ) : (
        <div className="grid max-h-[300px] gap-3.5 overflow-y-auto pr-1">
          {temps.map((s) => (
            <TemperatureSensor key={s.id} s={s} />
          ))}
        </div>
      )}
    </Card>
  );
}
