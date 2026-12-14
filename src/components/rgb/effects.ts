import { Power, Rainbow, Sun, Waves, Zap, type LucideIcon } from "lucide-react";
import type { Effect } from "../../api";

export const EFFECTS: { id: Effect; label: string; icon: LucideIcon; hint: string }[] = [
  { id: "static", label: "Estático", icon: Sun, hint: "Cor fixa" },
  { id: "pulse", label: "Respiração", icon: Waves, hint: "Acende e apaga devagar" },
  { id: "flash", label: "Piscar", icon: Zap, hint: "Pisca rápido de tempos em tempos" },
  { id: "color_cycle", label: "Ciclo de cores", icon: Rainbow, hint: "Passa por todas as cores" },
  { id: "off", label: "Desligado", icon: Power, hint: "Apaga os LEDs" },
];

export const EFFECT_LABEL = Object.fromEntries(EFFECTS.map((e) => [e.id, e.label])) as Record<Effect, string>;

export const SWATCHES = ["#ff0000", "#ff7626", "#ffd000", "#39e879", "#00ffd5", "#00b8ff", "#287bff", "#a855f7", "#ff2fd0", "#ffffff"];

/** Animation used by the previews for one effect (period from the 1..10 speed). */
export function effectAnimation(effect: Effect, speed: number): string | undefined {
  const period = (11 - speed) * 0.35;
  switch (effect) {
    case "pulse":
      return `rgb-pulse ${period * 1.6}s ease-in-out infinite`;
    case "flash":
      return `rgb-flash ${period * 1.2}s linear infinite`;
    case "color_cycle":
      return `rgb-cycle ${period * 3}s linear infinite`;
    default:
      return undefined;
  }
}
