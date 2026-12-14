import type { ReactNode } from "react";

export type BadgeTone = "ok" | "warn" | "error" | "info" | "muted" | "orange";
const TONES: Record<BadgeTone, string> = {
  ok: "bg-green/10 text-green ring-green/25",
  warn: "bg-yellow/10 text-yellow ring-yellow/25",
  error: "bg-red/10 text-red ring-red/25",
  info: "bg-cyan/10 text-cyan ring-cyan/25",
  muted: "bg-white/5 text-text-2 ring-white/10",
  orange: "bg-orange/10 text-orange ring-orange/25",
};

export function StatusBadge({ tone = "muted", dot = true, children }: { tone?: BadgeTone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ${TONES[tone]}`}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
