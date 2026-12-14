import { Palette, Power, Sparkles } from "lucide-react";
import type { RgbSummary } from "../../hooks/useRgbSummary";
import { EFFECT_LABEL } from "../rgb/effects";
import { RGBPreview } from "../rgb/RGBPreview";
import { Button } from "../ui/Controls";
import { Card } from "../ui/Card";
import { EmptyState, LoadingState } from "../ui/Feedback";
import { Icon } from "../ui/Icon";
import { StatusBadge } from "../ui/StatusBadge";

export function RgbCard({ data, error, onOpen }: { data: RgbSummary | null; error: string | null; onOpen: () => void }) {
  const zone = data?.zones[0];
  const on = zone != null && zone.effect !== "off";
  return (
    <Card
      title="Iluminação RGB"
      subtitle={data?.device?.name}
      icon={Sparkles}
      accent="purple"
      action={<Button size="sm" variant="ghost" onClick={onOpen}>Ajustar</Button>}
    >
      {error ? (
        <p className="text-sm text-red">{error}</p>
      ) : !data ? (
        <LoadingState rows={4} />
      ) : !data.device ? (
        <EmptyState icon={Sparkles} title="Nenhum controlador RGB encontrado" />
      ) : !zone ? (
        <EmptyState icon={Palette} title="Nenhuma cor aplicada ainda">Escolha um efeito na página de Iluminação.</EmptyState>
      ) : (
        <div className="flex flex-1 flex-col gap-4">
          <RGBPreview setting={zone} compact />
          <div className="grid grid-cols-3 gap-2 text-[12px]">
            <Info label="Estado">
              <StatusBadge tone={on ? "ok" : "muted"}>{on ? "Ligado" : "Desligado"}</StatusBadge>
            </Info>
            <Info label="Efeito">
              <span className="font-semibold">{EFFECT_LABEL[zone.effect]}</span>
            </Info>
            <Info label="Cor">
              <span className="flex items-center gap-1.5 font-mono font-semibold">
                <span className="size-3 rounded-full ring-1 ring-white/20" style={{ background: zone.effect === "color_cycle" ? "conic-gradient(red,yellow,lime,cyan,blue,magenta,red)" : zone.color }} />
                {zone.effect === "color_cycle" ? "Ciclo" : zone.color.toUpperCase()}
              </span>
            </Info>
          </div>
          {data.conflicts.length > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-yellow">
              <Icon icon={Power} size="xs" /> {data.conflicts[0].title}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[10px] border border-line-soft bg-bg-2/50 px-2.5 py-2">
      <div className="mb-1 text-[10px] tracking-wider text-text-3 uppercase">{label}</div>
      {children}
    </div>
  );
}
