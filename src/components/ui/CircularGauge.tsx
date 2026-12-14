import { motion } from "motion/react";
import type { ReactNode } from "react";
import { clamp } from "../../lib/format";

interface Props {
  /** 0..100, or null when unavailable. */
  value: number | null;
  size?: number;
  stroke?: number;
  from?: string;
  to?: string;
  label?: ReactNode;
  sub?: ReactNode;
}

/** Animated ring gauge with a gradient arc (270°). */
export function CircularGauge({ value, size = 128, stroke = 10, from = "#ff7626", to = "#ff9a43", label, sub }: Props) {
  const r = (size - stroke) / 2;
  const arc = 0.75; // 270° of the circle
  const c = 2 * Math.PI * r;
  const pct = value == null ? 0 : clamp(value, 0, 100) / 100;
  const id = `g-${from.slice(1)}-${to.slice(1)}`;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="rotate-[135deg]">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1b2638" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={`${c * arc} ${c}`}
        />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ strokeDasharray: `0 ${c}` }}
          animate={{ strokeDasharray: `${c * arc * pct} ${c}` }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          style={{ filter: value == null ? undefined : `drop-shadow(0 0 6px ${from}66)` }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">
            {label ?? (value == null ? "—" : `${Math.round(value)}%`)}
          </div>
          {sub && <div className="mt-1 text-[11px] text-text-3">{sub}</div>}
        </div>
      </div>
    </div>
  );
}
