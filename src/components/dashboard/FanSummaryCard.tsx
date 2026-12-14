import { Fan, Wind } from "lucide-react";
import type { FanMode, FanState } from "../../api";
import { Card } from "../ui/Card";
import { CircularGauge } from "../ui/CircularGauge";
import { EmptyState, LoadingState } from "../ui/Feedback";
import { StatusBadge } from "../ui/StatusBadge";

export const MODE_LABEL: Record<FanMode["mode"], string> = { auto: "Automático", fixed: "Fixo", curve: "Curva" };
/** Reference used to draw an RPM ring when the duty is unknown. */
const RPM_SCALE = 3000;

export function FanSummaryCard({ state, error }: { state: FanState | null; error: string | null }) {
  return (
    <Card
      title="Ventoinhas"
      subtitle={state ? `${state.fans.length} detectadas` : undefined}
      icon={Fan}
      accent="cyan"
    >
      {error ? (
        <p className="text-sm text-red">{error}</p>
      ) : !state ? (
        <LoadingState rows={4} />
      ) : state.fans.length === 0 ? (
        <EmptyState icon={Wind} title="Nenhuma ventoinha disponível">{state.limitation}</EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {state.fans.map((f) => {
            const mode = state.modes[f.id]?.mode ?? "auto";
            const spinning = (f.rpm ?? 0) > 0;
            const ring = f.duty ?? (f.rpm != null ? Math.min(100, (f.rpm / RPM_SCALE) * 100) : null);
            return (
              <div key={f.id} className="flex items-center gap-3 rounded-[12px] border border-line-soft bg-bg-2/50 p-2.5">
                <CircularGauge
                  value={ring} size={58} stroke={6} from="#00b8ff" to="#287bff"
                  label={<Fan size={18} strokeWidth={1.9} className={`mx-auto text-cyan ${spinning ? "animate-spin [animation-duration:2.4s]" : "opacity-40"}`} />}
                />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">{f.label}</div>
                  <div className="text-lg leading-tight font-semibold tabular-nums">
                    {f.rpm ?? "—"} <span className="text-[11px] font-normal text-text-3">RPM</span>
                  </div>
                  <div className="mt-0.5">
                    <StatusBadge tone={!f.controllable ? "muted" : mode === "auto" ? "info" : "orange"}>
                      {f.controllable ? MODE_LABEL[mode] : "Só leitura"}
                    </StatusBadge>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
