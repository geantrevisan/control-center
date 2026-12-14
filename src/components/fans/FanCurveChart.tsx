import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CurvePoint } from "../../api";
import { clamp } from "../../lib/format";
import { IconButton } from "../ui/Controls";

// Same rules as the backend: temperatures strictly increase, duty 0..100,
// straight segments between points (the engine interpolates linearly).
const W = 640, H = 280, L = 44, R = 16, T = 16, B = 34;
const T_MIN = 20, T_MAX = 100;
const x = (t: number) => L + ((t - T_MIN) / (T_MAX - T_MIN)) * (W - L - R);
const y = (d: number) => H - B - (d / 100) * (H - T - B);

export function FanCurveChart({ points, current, onCommit }: { points: CurvePoint[]; current?: number; onCommit: (p: CurvePoint[]) => void }) {
  const [pts, setPts] = useState(points);
  const [sel, setSel] = useState<number | null>(null);
  const drag = useRef<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    setPts(points);
  }, [points]);

  const bounds = (i: number, p = pts) => ({
    lo: i > 0 ? p[i - 1].temp + 1 : T_MIN,
    hi: i < p.length - 1 ? p[i + 1].temp - 1 : T_MAX,
  });

  const move = (e: React.PointerEvent) => {
    const i = drag.current;
    if (i === null || !svg.current) return;
    const r = svg.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    const { lo, hi } = bounds(i);
    const t = Math.round(clamp(T_MIN + ((px - L) / (W - L - R)) * (T_MAX - T_MIN), lo, hi));
    const d = Math.round(clamp(((H - B - py) / (H - T - B)) * 100, 0, 100));
    setPts((p) => p.map((q, k) => (k === i ? { temp: t, duty: d } : q)));
  };
  const end = () => {
    if (drag.current !== null) onCommit(pts);
    drag.current = null;
  };

  const edit = (i: number, patch: Partial<CurvePoint>) => {
    const { lo, hi } = bounds(i);
    const next = pts.map((q, k) =>
      k === i ? { temp: clamp(Math.round(patch.temp ?? q.temp), lo, hi), duty: clamp(Math.round(patch.duty ?? q.duty), 0, 100) } : q,
    );
    setPts(next);
    onCommit(next);
  };
  const addPoint = () => {
    // Split the widest gap.
    let gi = 0;
    for (let i = 1; i < pts.length - 1; i++) if (pts[i + 1].temp - pts[i].temp > pts[gi + 1].temp - pts[gi].temp) gi = i;
    const a = pts[gi], b = pts[gi + 1];
    if (b.temp - a.temp < 2) return;
    const next = [...pts.slice(0, gi + 1), { temp: Math.round((a.temp + b.temp) / 2), duty: Math.round((a.duty + b.duty) / 2) }, ...pts.slice(gi + 1)];
    setPts(next);
    setSel(gi + 1);
    onCommit(next);
  };
  const removePoint = () => {
    if (sel == null || pts.length <= 2) return;
    const next = pts.filter((_, k) => k !== sel);
    setPts(next);
    setSel(null);
    onCommit(next);
  };

  const line = [`${x(T_MIN)},${y(pts[0].duty)}`, ...pts.map((p) => `${x(p.temp)},${y(p.duty)}`), `${x(T_MAX)},${y(pts[pts.length - 1].duty)}`];
  const area = `M${x(T_MIN)},${y(0)} L${line.join(" L")} L${x(T_MAX)},${y(0)} Z`;
  const cur = current != null ? clamp(current, T_MIN, T_MAX) : null;
  const sp = sel != null ? pts[sel] : null;

  return (
    <div className="space-y-3">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="max-h-[320px] w-full touch-none select-none" onPointerMove={move} onPointerUp={end} onPointerLeave={end}>
        <defs>
          <linearGradient id="curve-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00b8ff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#00b8ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="curve-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#00b8ff" />
            <stop offset="100%" stopColor="#ff7626" />
          </linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((d) => (
          <g key={d}>
            <line x1={L} x2={W - R} y1={y(d)} y2={y(d)} stroke="#1b2638" strokeDasharray="3 6" />
            <text x={L - 8} y={y(d) + 4} textAnchor="end" className="fill-text-3 text-[11px]">{d}%</text>
          </g>
        ))}
        {[20, 30, 40, 50, 60, 70, 80, 90, 100].map((t) => (
          <text key={t} x={x(t)} y={H - 12} textAnchor="middle" className="fill-text-3 text-[11px]">{t}°</text>
        ))}
        <path d={area} fill="url(#curve-area)" />
        <polyline points={line.join(" ")} fill="none" stroke="url(#curve-line)" strokeWidth={2.5} strokeLinejoin="round" />
        {cur != null && (
          <g>
            <line x1={x(cur)} x2={x(cur)} y1={T} y2={H - B} stroke="#ff7626" strokeDasharray="4 4" opacity={0.7} />
            <rect x={x(cur) - 22} y={T - 2} width={44} height={18} rx={9} fill="#ff7626" />
            <text x={x(cur)} y={T + 11} textAnchor="middle" className="fill-[#160b03] text-[11px] font-semibold">{Math.round(current!)}°C</text>
          </g>
        )}
        {pts.map((p, i) => (
          <g key={i}>
            <circle cx={x(p.temp)} cy={y(p.duty)} r={14} fill="transparent" className="cursor-grab"
              onPointerDown={(e) => {
                (e.target as Element).setPointerCapture(e.pointerId);
                drag.current = i;
                setSel(i);
              }}
            />
            <circle cx={x(p.temp)} cy={y(p.duty)} r={sel === i ? 7 : 5.5} fill="#0b111c" stroke={sel === i ? "#ff7626" : "#00b8ff"} strokeWidth={2.5} pointerEvents="none" />
            {(sel === i || drag.current === i) && (
              <text x={x(p.temp)} y={y(p.duty) - 13} textAnchor="middle" className="fill-text text-[11px] font-semibold" pointerEvents="none">
                {p.temp}° · {p.duty}%
              </text>
            )}
          </g>
        ))}
      </svg>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        {sp && sel != null ? (
          <>
            <span className="text-text-3">Ponto {sel + 1}:</span>
            <NumberBox label="°C" value={sp.temp} onCommit={(v) => edit(sel, { temp: v })} />
            <NumberBox label="%" value={sp.duty} onCommit={(v) => edit(sel, { duty: v })} />
          </>
        ) : (
          <span className="text-text-3">Arraste os pontos ou clique em um para editar o valor.</span>
        )}
        <span className="ml-auto flex items-center gap-1">
          <IconButton icon={Minus} label="Remover ponto selecionado" onClick={removePoint} disabled={sel == null || pts.length <= 2} />
          <IconButton icon={Plus} label="Adicionar ponto" onClick={addPoint} disabled={pts.length >= 10} />
        </span>
      </div>
    </div>
  );
}

function NumberBox({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(String(value));
  useEffect(() => {
    setV(String(value));
  }, [value]);
  return (
    <label className="flex h-8 items-center gap-1 rounded-lg bg-bg-2 px-2 ring-1 ring-line-soft focus-within:ring-orange/50">
      <input
        value={v} inputMode="numeric" className="w-10 bg-transparent text-right tabular-nums outline-none"
        onChange={(e) => setV(e.target.value.replace(/[^0-9]/g, ""))}
        onBlur={() => (v === "" ? setV(String(value)) : onCommit(+v))}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <span className="text-text-3">{label}</span>
    </label>
  );
}
