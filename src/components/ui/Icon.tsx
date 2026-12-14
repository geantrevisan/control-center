import type { LucideIcon } from "lucide-react";

/** One place for icon size and stroke so every page matches. */
const SIZES = { xs: 14, sm: 16, nav: 21, card: 20, lg: 24, xl: 28 } as const;
export type IconSize = keyof typeof SIZES;

export function Icon({ icon: I, size = "card", className }: { icon: LucideIcon; size?: IconSize; className?: string }) {
  return <I size={SIZES[size]} strokeWidth={1.9} className={className} aria-hidden="true" />;
}

/** Rounded tinted square holding an icon, as used in card headers. */
export function IconTile({ icon, tone = "orange", size = "card" }: { icon: LucideIcon; tone?: Accent; size?: IconSize }) {
  return (
    <span className={`grid size-9 shrink-0 place-items-center rounded-[10px] ring-1 ${ACCENT_TILE[tone]}`}>
      <Icon icon={icon} size={size} />
    </span>
  );
}

export type Accent = "orange" | "cyan" | "blue" | "purple" | "green" | "red" | "yellow" | "muted";
export const ACCENT_TILE: Record<Accent, string> = {
  orange: "bg-orange/12 text-orange ring-orange/25",
  cyan: "bg-cyan/12 text-cyan ring-cyan/25",
  blue: "bg-blue/12 text-blue ring-blue/25",
  purple: "bg-purple/12 text-purple ring-purple/25",
  green: "bg-green/12 text-green ring-green/25",
  red: "bg-red/12 text-red ring-red/25",
  yellow: "bg-yellow/12 text-yellow ring-yellow/25",
  muted: "bg-white/5 text-text-2 ring-white/10",
};
export const ACCENT_HEX: Record<Accent, string> = {
  orange: "#ff7626", cyan: "#00b8ff", blue: "#287bff", purple: "#a855f7",
  green: "#39e879", red: "#ff4d5e", yellow: "#f5c542", muted: "#64748b",
};
