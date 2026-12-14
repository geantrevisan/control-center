import { useEffect, useState } from "react";
import { api, type Sensor, type SensorKind, type SystemInfo } from "../api";

const GROUPS: { kind: SensorKind[]; title: string }[] = [
  { kind: ["load", "memory"], title: "Uso" },
  { kind: ["temperature"], title: "Temperaturas" },
  { kind: ["fan"], title: "Ventoinhas" },
  { kind: ["voltage"], title: "Tensões" },
];

export const fmtBytes = (n: number) => {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i >= 3 ? 1 : 0)} ${u[i]}`;
};

export default function Dashboard({ sensors }: { sensors: Sensor[] }) {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  useEffect(() => {
    api.systemInfo().then(setInfo);
  }, []);

  return (
    <>
      <header className="page-head">
        <h1>{info?.board_name ?? "Sistema"}</h1>
        <p className="muted">{info?.board_vendor ?? ""}</p>
      </header>

      {info && (
        <section className="tiles">
          <Tile label="BIOS" value={info.bios_version ?? "—"} />
          <Tile label="Processador" value={info.cpu} sub={`${info.cpu_cores} threads`} />
          <Tile label="Memória" value={fmtBytes(info.memory_total)} />
          <Tile label="Sistema" value={info.os_version || info.os} sub={info.hostname} />
        </section>
      )}

      <div className="grid-2">
        {GROUPS.map((g) => {
          const list = sensors.filter((s) => g.kind.includes(s.kind));
          if (!list.length && g.title !== "Temperaturas") return null;
          return (
            <section className="card" key={g.title}>
              <h2>{g.title}</h2>
              {list.length === 0 && (
                <p className="muted small">
                  Nenhum sensor exposto pelo sistema operacional. No Windows as leituras da placa
                  dependem de um driver de baixo nível (em desenvolvimento).
                </p>
              )}
              {list.map((s) => (
                <SensorRow key={s.id} s={s} />
              ))}
            </section>
          );
        })}

        {info && (
          <section className="card">
            <h2>Armazenamento</h2>
            {info.disks.map((d) => {
              const used = d.total - d.available;
              return (
                <div className="row" key={d.mount}>
                  <div className="row-label">
                    <strong>{d.mount}</strong> <span className="muted">{d.name}</span>
                  </div>
                  <div className="bar">
                    <div style={{ width: `${(used / Math.max(d.total, 1)) * 100}%` }} />
                  </div>
                  <span className="row-value">
                    {fmtBytes(used)} / {fmtBytes(d.total)}
                  </span>
                </div>
              );
            })}
          </section>
        )}
      </div>
    </>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="tile">
      <span className="muted small">{label}</span>
      <strong title={value}>{value}</strong>
      {sub && <span className="muted small">{sub}</span>}
    </div>
  );
}

function SensorRow({ s }: { s: Sensor }) {
  const pct =
    s.unit === "%" ? s.value : s.kind === "temperature" ? (s.value / 100) * 100 : s.kind === "fan" ? s.value / 30 : 0;
  const hot = s.kind === "temperature" && s.value >= 80;
  const digits = s.unit === "V" ? 2 : s.unit === "RPM" ? 0 : 1;
  return (
    <div className="row">
      <span className="row-label">{s.label}</span>
      {s.kind !== "voltage" ? (
        <div className={`bar ${hot ? "hot" : ""}`}>
          <div style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
        </div>
      ) : (
        <span />
      )}
      <span className="row-value">
        {s.value.toFixed(digits)} {s.unit}
      </span>
    </div>
  );
}
