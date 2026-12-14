import type { ZoneSetting } from "../../api";
import { effectAnimation } from "./effects";

/**
 * Stylised motherboard whose LED area reflects a zone setting: colour,
 * brightness and the effect's animation. A visual aid, not a photo of the board.
 */
export function RGBPreview({ setting, compact = false }: { setting: Pick<ZoneSetting, "effect" | "color" | "brightness" | "speed">; compact?: boolean }) {
  const off = setting.effect === "off";
  const color = setting.effect === "color_cycle" ? "#ff0000" : setting.color;
  const level = off ? 0 : 0.2 + (setting.brightness / 100) * 0.8;
  const anim = off ? undefined : effectAnimation(setting.effect, setting.speed);

  return (
    <div className={`relative overflow-hidden rounded-[14px] border border-line-soft bg-[radial-gradient(ellipse_at_center,#101a2a,#070b12)] ${compact ? "h-[150px]" : "h-[300px]"}`}>
      {/* ambient glow on the "desk" */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{ opacity: level * 0.55, animation: anim, background: `radial-gradient(ellipse 60% 55% at 62% 55%, ${color}55, transparent 70%)` }}
      />
      <svg viewBox="0 0 400 300" className="relative h-full w-full" preserveAspectRatio="xMidYMid meet">
        <defs>
          <filter id="led-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="pcb" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#141e2d" />
            <stop offset="100%" stopColor="#0c1420" />
          </linearGradient>
        </defs>
        {/* board */}
        <rect x="100" y="20" width="200" height="260" rx="10" fill="url(#pcb)" stroke="#263449" />
        {/* I/O shroud */}
        <rect x="108" y="30" width="44" height="90" rx="5" fill="#0a111b" stroke="#2b3a52" />
        {/* CPU socket */}
        <rect x="170" y="48" width="64" height="64" rx="6" fill="#0a111b" stroke="#33445e" />
        <rect x="182" y="60" width="40" height="40" rx="3" fill="#121c2b" stroke="#263449" />
        {/* VRM heatsink */}
        <rect x="160" y="30" width="84" height="12" rx="3" fill="#1a2536" />
        {/* RAM slots */}
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={252 + i * 10} y="36" width="5" height="96" rx="2" fill="#1a2536" stroke="#263449" strokeWidth="0.5" />
        ))}
        {/* PCIe slots */}
        <rect x="118" y="150" width="150" height="9" rx="2" fill="#1a2536" stroke="#33445e" />
        <rect x="118" y="196" width="150" height="7" rx="2" fill="#151f2e" />
        {/* M.2 */}
        <rect x="140" y="168" width="96" height="14" rx="3" fill="#121c2b" stroke="#263449" strokeWidth="0.6" />
        {/* chipset heatsink */}
        <rect x="228" y="214" width="56" height="44" rx="6" fill="#141e2d" stroke="#33445e" />

        {/* LED area: edge strip + chipset accent */}
        <g filter="url(#led-glow)" style={{ opacity: level, animation: anim, transition: "opacity 300ms" }}>
          <rect x="292" y="150" width="5" height="120" rx="2.5" fill={color} />
          <rect x="232" y="252" width="48" height="3" rx="1.5" fill={color} />
        </g>
        {off && <rect x="292" y="150" width="5" height="120" rx="2.5" fill="#1b2638" />}
      </svg>
    </div>
  );
}
