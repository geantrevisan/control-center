import { Fan, Gauge, Spline, Thermometer, Wind } from "lucide-react";
import { useEffect, useState } from "react";
import type { CurvePoint, FanInfo, FanMode, Sensor } from "../../api";
import { MODE_LABEL } from "../dashboard/FanSummaryCard";
import { Card } from "../ui/Card";
import { CircularGauge } from "../ui/CircularGauge";
import { Field, Segmented, Slider } from "../ui/Controls";
import { Icon } from "../ui/Icon";
import { StatusBadge } from "../ui/StatusBadge";
import { FanCurveChart } from "./FanCurveChart";

export const DEFAULT_CURVE: CurvePoint[] = [
  { temp: 30, duty: 30 }, { temp: 50, duty: 45 }, { temp: 65, duty: 65 }, { temp: 75, duty: 85 }, { temp: 85, duty: 100 },
];

export function FanCard({ fan, mode, temps, onMode }: { fan: FanInfo; mode: FanMode; temps: Sensor[]; onMode: (m: FanMode) => void }) {
  const spinning = (fan.rpm ?? 0) > 0;
  const curveSensor = mode.mode === "curve" ? temps.find((t) => t.id === mode.sensor) : undefined;

  return (
    <Card
      title={fan.label}
      subtitle={<span className="font-mono">{fan.id}</span>}
      icon={Fan}
      accent="cyan"
      action={
        <StatusBadge tone={!fan.controllable ? "muted" : mode.mode === "auto" ? "info" : "orange"}>
          {fan.controllable ? MODE_LABEL[mode.mode] : "Só leitura"}
        </StatusBadge>
      }
      bodyClassName="gap-5"
    >
      <div className="flex flex-wrap items-center gap-6">
        <CircularGauge
          value={fan.duty} size={112} stroke={9} from="#00b8ff" to="#287bff"
          label={<Fan size={26} strokeWidth={1.9} className={`mx-auto text-cyan ${spinning ? "animate-spin [animation-duration:2s]" : "opacity-40"}`} />}
          sub={fan.duty != null ? `${fan.duty}%` : "automático"}
        />
        <div className="grid flex-1 grid-cols-2 gap-3">
          <Metric icon={Wind} label="Rotação" value={fan.rpm != null ? `${fan.rpm}` : "—"} unit="RPM" />
          <Metric icon={Gauge} label="Velocidade" value={fan.duty != null ? `${fan.duty}` : "BIOS"} unit={fan.duty != null ? "%" : ""} />
          {curveSensor && <Metric icon={Thermometer} label="Sensor da curva" value={`${Math.round(curveSensor.value)}`} unit="°C" />}
        </div>
      </div>

      {!fan.controllable && <p className="text-xs text-text-3">Somente leitura: o backend não permite controlar esta saída.</p>}

      <Segmented
        value={mode.mode}
        disabled={!fan.controllable}
        onChange={(m) =>
          onMode(
            m === "auto"
              ? { mode: "auto" }
              : m === "fixed"
                ? { mode: "fixed", duty: fan.duty ?? 50 }
                : { mode: "curve", sensor: temps[0]?.id ?? "", curve: { points: DEFAULT_CURVE } },
          )
        }
        options={[
          { id: "auto", label: "Automático (BIOS)", icon: Wind },
          { id: "fixed", label: "Fixo", icon: Gauge },
          { id: "curve", label: "Curva", icon: Spline },
        ]}
      />

      {mode.mode === "fixed" && <FixedDuty value={mode.duty} onCommit={(duty) => onMode({ mode: "fixed", duty })} />}

      {mode.mode === "curve" && (
        <div className="space-y-4">
          <Field label="Sensor de temperatura">
            {temps.length === 0 ? (
              <p className="text-xs text-yellow">Nenhum sensor de temperatura disponível; a ventoinha fica em 100% por segurança.</p>
            ) : (
              <select
                value={mode.sensor}
                onChange={(e) => onMode({ ...mode, sensor: e.target.value })}
                className="h-10 w-full rounded-[10px] bg-bg-2 px-3 text-sm ring-1 ring-line-soft outline-none focus:ring-orange/50"
              >
                {temps.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label} ({t.value.toFixed(0)} °C)
                  </option>
                ))}
              </select>
            )}
          </Field>
          <FanCurveChart points={mode.curve.points} current={curveSensor?.value} onCommit={(points) => onMode({ ...mode, curve: { points } })} />
        </div>
      )}
    </Card>
  );
}

function FixedDuty({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => {
    setV(value);
  }, [value]);
  return (
    <Field label="Velocidade fixa" value={`${v}%`}>
      <Slider label="Velocidade fixa" value={v} onChange={setV} onCommit={onCommit} from="#00b8ff" to="#287bff" />
    </Field>
  );
}

function Metric({ icon, label, value, unit }: { icon: typeof Fan; label: string; value: string; unit: string }) {
  return (
    <div className="rounded-[12px] border border-line-soft bg-bg-2/50 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] text-text-3">
        <Icon icon={icon} size="xs" /> {label}
      </div>
      <div className="mt-0.5 text-xl font-semibold tabular-nums">
        {value} <span className="text-xs font-normal text-text-3">{unit}</span>
      </div>
    </div>
  );
}
