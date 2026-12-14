import { useEffect, useRef, useState } from "react";
import { api, type CurvePoint, type FanMode, type FanState, type Sensor } from "../api";

const DEFAULT_CURVE: CurvePoint[] = [
  { temp: 30, duty: 30 }, { temp: 50, duty: 45 }, { temp: 65, duty: 65 }, { temp: 75, duty: 85 }, { temp: 85, duty: 100 },
];

export default function Fans({ sensors }: { sensors: Sensor[] }) {
  const [state, setState] = useState<FanState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => api.fans().then(setState).catch((e) => setError(String(e)));

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, []);

  const temps = sensors.filter((s) => s.kind === "temperature");

  const setMode = async (id: string, mode: FanMode) => {
    setError(null);
    try {
      await api.fanSetMode(id, mode);
      refresh();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <>
      <header className="page-head">
        <h1>Ventoinhas</h1>
        <p className="muted">Backend: {state?.backend ?? "…"}</p>
      </header>
      {state?.limitation && <div className="banner">{state.limitation}</div>}
      {error && <div className="banner error">{error}</div>}

      {state?.fans.map((f) => {
        const mode = state.modes[f.id] ?? { mode: "auto" };
        return (
          <section className="card fan" key={f.id}>
            <div className="fan-head">
              <div>
                <h2>{f.label}</h2>
                <span className="muted small">{f.id}</span>
              </div>
              <div className="fan-stats">
                <strong>{f.rpm ?? "—"}</strong> <span className="muted">RPM</span>
                <strong>{f.duty ?? "—"}</strong> <span className="muted">%</span>
              </div>
            </div>

            {!f.controllable && (
              <p className="muted small">Somente leitura — sem permissão de escrita (veja o README).</p>
            )}

            <div className="segmented">
              {(["auto", "fixed", "curve"] as const).map((m) => (
                <button
                  key={m}
                  disabled={!f.controllable}
                  className={mode.mode === m ? "active" : ""}
                  onClick={() =>
                    setMode(
                      f.id,
                      m === "auto"
                        ? { mode: "auto" }
                        : m === "fixed"
                          ? { mode: "fixed", duty: f.duty ?? 50 }
                          : { mode: "curve", sensor: temps[0]?.id ?? "", curve: { points: DEFAULT_CURVE } },
                    )
                  }
                >
                  {m === "auto" ? "Automático (BIOS)" : m === "fixed" ? "Fixo" : "Curva"}
                </button>
              ))}
            </div>

            {mode.mode === "fixed" && (
              <FixedDuty value={mode.duty} onCommit={(duty) => setMode(f.id, { mode: "fixed", duty })} />
            )}

            {mode.mode === "curve" && (
              <>
                <label className="field">Sensor de temperatura</label>
                <select
                  value={mode.sensor}
                  onChange={(e) => setMode(f.id, { ...mode, sensor: e.target.value })}
                >
                  {temps.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} ({t.value.toFixed(0)} °C)
                    </option>
                  ))}
                </select>
                <CurveEditor
                  points={mode.curve.points}
                  current={temps.find((t) => t.id === mode.sensor)?.value}
                  onCommit={(points) => setMode(f.id, { ...mode, curve: { points } })}
                />
              </>
            )}
          </section>
        );
      })}

      {state && state.fans.length === 0 && !state.limitation && (
        <p className="muted">Nenhuma ventoinha controlável encontrada.</p>
      )}
    </>
  );
}

function FixedDuty({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <>
      <label className="field">Velocidade <span className="muted">{v}%</span></label>
      <input
        type="range" min={0} max={100} value={v}
        onChange={(e) => setV(+e.target.value)}
        onPointerUp={() => onCommit(v)}
        onKeyUp={() => onCommit(v)}
      />
    </>
  );
}

// Drag the points to shape the curve. Temperatures stay strictly increasing.
const W = 560, H = 240, PAD = 32;
const T_MIN = 20, T_MAX = 100;
const x = (t: number) => PAD + ((t - T_MIN) / (T_MAX - T_MIN)) * (W - 2 * PAD);
const y = (d: number) => H - PAD - (d / 100) * (H - 2 * PAD);

function CurveEditor({ points, current, onCommit }: {
  points: CurvePoint[]; current?: number; onCommit: (p: CurvePoint[]) => void;
}) {
  const [pts, setPts] = useState(points);
  const drag = useRef<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => setPts(points), [points]);

  const move = (e: React.PointerEvent) => {
    const i = drag.current;
    if (i === null || !svg.current) return;
    const r = svg.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const py = ((e.clientY - r.top) / r.height) * H;
    let t = T_MIN + ((px - PAD) / (W - 2 * PAD)) * (T_MAX - T_MIN);
    let d = ((H - PAD - py) / (H - 2 * PAD)) * 100;
    const lo = i > 0 ? pts[i - 1].temp + 1 : T_MIN;
    const hi = i < pts.length - 1 ? pts[i + 1].temp - 1 : T_MAX;
    t = Math.round(Math.min(hi, Math.max(lo, t)));
    d = Math.round(Math.min(100, Math.max(0, d)));
    setPts((p) => p.map((q, k) => (k === i ? { temp: t, duty: d } : q)));
  };
  const end = () => {
    if (drag.current !== null) onCommit(pts);
    drag.current = null;
  };

  return (
    <svg
      ref={svg} className="curve" viewBox={`0 0 ${W} ${H}`}
      onPointerMove={move} onPointerUp={end} onPointerLeave={end}
    >
      {[0, 25, 50, 75, 100].map((d) => (
        <g key={d}>
          <line x1={PAD} x2={W - PAD} y1={y(d)} y2={y(d)} className="grid" />
          <text x={PAD - 6} y={y(d) + 4} textAnchor="end">{d}%</text>
        </g>
      ))}
      {[20, 40, 60, 80, 100].map((t) => (
        <text key={t} x={x(t)} y={H - PAD + 16} textAnchor="middle">{t}°</text>
      ))}
      {current !== undefined && (
        <line x1={x(current)} x2={x(current)} y1={PAD} y2={H - PAD} className="now" />
      )}
      <polyline
        className="line"
        points={[
          `${x(T_MIN)},${y(pts[0].duty)}`,
          ...pts.map((p) => `${x(p.temp)},${y(p.duty)}`),
          `${x(T_MAX)},${y(pts[pts.length - 1].duty)}`,
        ].join(" ")}
      />
      {pts.map((p, i) => (
        <g key={i}>
          <circle
            cx={x(p.temp)} cy={y(p.duty)} r={7} className="handle"
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture(e.pointerId);
              drag.current = i;
            }}
          />
          {drag.current === i && (
            <text x={x(p.temp)} y={y(p.duty) - 12} textAnchor="middle" className="tip">
              {p.temp}° · {p.duty}%
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
