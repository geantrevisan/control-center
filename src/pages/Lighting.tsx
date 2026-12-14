import { useEffect, useMemo, useState } from "react";
import { api, type Conflict, type Effect, type RgbDevice, type ZoneSetting } from "../api";

const EFFECTS: { id: Effect; label: string }[] = [
  { id: "static", label: "Estático" },
  { id: "pulse", label: "Respiração" },
  { id: "flash", label: "Piscar" },
  { id: "color_cycle", label: "Ciclo de cores" },
  { id: "off", label: "Desligado" },
];
const SWATCHES = ["#ff0000", "#ff5a00", "#ffd000", "#00ff00", "#00d3ff", "#0000ff", "#a000ff", "#ffffff"];

const defaultZone = (zone: number): ZoneSetting => ({
  zone, effect: "static", color: "#ff0000", brightness: 100, speed: 5,
});

export default function Lighting({ dryRun }: { dryRun: boolean }) {
  const [devices, setDevices] = useState<RgbDevice[] | null>(null);
  const [device, setDevice] = useState<RgbDevice | null>(null);
  const [zones, setZones] = useState<ZoneSetting[]>([]);
  const [selected, setSelected] = useState<number[]>([0]);
  const [log, setLog] = useState<string[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const checkConflicts = () => api.rgbConflicts().then(setConflicts).catch(() => setConflicts([]));
  useEffect(() => {
    checkConflicts();
  }, []);

  const load = () => {
    setDevices(null);
    api.rgbDevices()
      .then((d) => {
        setDevices(d);
        setDevice(d[0] ?? null);
      })
      .catch((e) => {
        setDevices([]);
        setStatus({ ok: false, msg: String(e) });
      });
  };
  useEffect(load, []);

  useEffect(() => {
    if (!device) return;
    const firstVisible = device.zones.find((z) => !z.hidden) ?? device.zones[0];
    if (firstVisible) setSelected([firstVisible.index]);
    api.rgbSaved(device).then((saved) => {
      setZones(device.zones.map((z) => saved.find((s) => s.zone === z.index) ?? defaultZone(z.index)));
    });
    // Only when a different device is picked: renaming/hiding a zone replaces
    // the `device` object and must not reset the selection or unsaved edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.id]);

  const current = useMemo(() => zones.find((z) => z.zone === selected[0]), [zones, selected]);
  const currentInfo = device?.zones.find((z) => z.index === selected[0]);
  const hiddenCount = device?.zones.filter((z) => z.hidden).length ?? 0;
  const listed = device?.zones.filter((z) => showHidden || !z.hidden) ?? [];

  // Rename / hide a zone; updates the screen at once and saves in the background.
  const editZone = async (index: number, patch: { name?: string; hidden?: boolean }) => {
    if (!device) return;
    const next = {
      ...device,
      zones: device.zones.map((z) => (z.index === index ? { ...z, ...patch } : z)),
    };
    setDevice(next);
    setDevices((ds) => ds?.map((d) => (d.id === next.id ? next : d)) ?? ds);
    if (patch.hidden) {
      const other = next.zones.find((z) => !z.hidden);
      if (!showHidden && other) setSelected([other.index]);
    }
    try {
      await api.rgbZoneUpdate(device, index, patch);
    } catch (e) {
      setStatus({ ok: false, msg: String(e) });
    }
  };

  const update = (patch: Partial<ZoneSetting>) =>
    setZones((zs) => zs.map((z) => (selected.includes(z.zone) ? { ...z, ...patch } : z)));

  const toggle = (i: number, multi: boolean) =>
    setSelected((s) => (multi ? (s.includes(i) ? (s.length > 1 ? s.filter((x) => x !== i) : s) : [...s, i]) : [i]));

  const apply = async () => {
    if (!device) return;
    setBusy(true);
    setStatus(null);
    checkConflicts();
    try {
      setLog(await api.rgbApply(device, zones));
      setStatus({ ok: true, msg: dryRun ? "Simulado — nada foi enviado ao dispositivo." : "Aplicado." });
    } catch (e) {
      setStatus({ ok: false, msg: String(e) });
    } finally {
      setBusy(false);
    }
  };

  if (devices === null) return <p className="muted">Procurando controladores RGB…</p>;
  if (!device)
    return (
      <>
        <header className="page-head"><h1>Iluminação</h1></header>
        <section className="card">
          <p>Nenhum controlador RGB compatível encontrado.</p>
          <p className="muted small">
            Suportados: ITE 048D:5702 / 8297 / 5711 (RGB Fusion 2 USB). No Linux, instale a regra udev
            de <code>packaging/linux</code>.
          </p>
          {status && <p className="error small">{status.msg}</p>}
          <button onClick={load}>Procurar novamente</button>
        </section>
      </>
    );

  return (
    <>
      <header className="page-head">
        <h1>Iluminação</h1>
        <p className="muted">
          {device.name} · {device.vendor_id.toString(16).padStart(4, "0")}:{device.product_id.toString(16).padStart(4, "0")}
          {device.firmware ? ` · ${device.firmware}` : ""}
        </p>
      </header>

      {conflicts.length > 0 && (
        <div className="banner error conflicts">
          <strong>Outro programa está controlando os LEDs, e suas cores podem ser sobrescritas:</strong>
          <ul>
            {conflicts.map((c) => (
              <li key={c.id}>
                {c.title}. <span className="muted">{c.fix}</span>
              </li>
            ))}
          </ul>
          <button className="link small" onClick={checkConflicts}>Verificar de novo</button>
        </div>
      )}

      {dryRun && (
        <div className="banner warn">
          Modo simulação ativo: os pacotes são gerados e exibidos, mas não enviados. Desative em
          Configurações depois de validar.
        </div>
      )}

      <div className="lighting">
        <section className="card zones">
          <div className="zones-head">
            <h2>Zonas</h2>
            <button className="link" onClick={() => setSelected(listed.map((z) => z.index))}>
              Todas
            </button>
          </div>
          <p className="muted small">Ctrl/⌘ + clique para várias</p>
          {listed.length === 0 && <p className="muted small">Todas as zonas estão ocultas.</p>}
          {listed.map((z) => {
            const s = zones.find((x) => x.zone === z.index);
            return (
              <button
                key={z.index}
                className={`zone ${selected.includes(z.index) ? "active" : ""} ${z.hidden ? "is-hidden" : ""}`}
                onClick={(e) => toggle(z.index, e.ctrlKey || e.metaKey)}
              >
                <span
                  className={`dot fx-${s?.effect}`}
                  style={{ background: s?.effect === "off" ? "transparent" : s?.color }}
                />
                {z.name}
                <span className="muted small">{EFFECTS.find((e) => e.id === s?.effect)?.label}</span>
              </button>
            );
          })}
          {hiddenCount > 0 && (
            <button className="link small zones-toggle" onClick={() => setShowHidden((v) => !v)}>
              {showHidden ? "Esconder zonas ocultas" : `Mostrar zonas ocultas (${hiddenCount})`}
            </button>
          )}
        </section>

        {current && currentInfo && (
          <section className="card editor">
            <div className="zone-title">
              <input
                key={currentInfo.index}
                className="zone-name"
                defaultValue={currentInfo.name}
                aria-label="Nome da zona"
                title="Clique para renomear"
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== currentInfo.name) editZone(currentInfo.index, { name });
                  else e.target.value = currentInfo.name;
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
              {selected.length > 1 && <span className="muted small">+{selected.length - 1} zonas</span>}
              <button className="link small" onClick={() => editZone(currentInfo.index, { hidden: !currentInfo.hidden })}>
                {currentInfo.hidden ? "Mostrar zona" : "Ocultar zona"}
              </button>
            </div>
            <div
              className={`preview fx-${current.effect}`}
              style={{
                background: current.effect === "off" ? "#111" : current.color,
                opacity: current.effect === "off" ? 1 : 0.25 + (current.brightness / 100) * 0.75,
                animationDuration: `${(11 - current.speed) * 0.35}s`,
              }}
            />

            <label className="field">Efeito</label>
            <div className="segmented">
              {EFFECTS.map((e) => (
                <button
                  key={e.id}
                  className={current.effect === e.id ? "active" : ""}
                  onClick={() => update({ effect: e.id })}
                >
                  {e.label}
                </button>
              ))}
            </div>

            <label className="field">Cor</label>
            <div className="colors">
              <input type="color" value={current.color} onChange={(e) => update({ color: e.target.value })} disabled={current.effect === "off" || current.effect === "color_cycle"} />
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  className={`swatch ${current.color === c ? "active" : ""}`}
                  style={{ background: c }}
                  aria-label={c}
                  onClick={() => update({ color: c })}
                  disabled={current.effect === "off" || current.effect === "color_cycle"}
                />
              ))}
              <code>{current.color}</code>
            </div>

            <label className="field">Brilho <span className="muted">{current.brightness}%</span></label>
            <input type="range" min={0} max={100} value={current.brightness} disabled={current.effect === "off"} onChange={(e) => update({ brightness: +e.target.value })} />

            <label className="field">Velocidade <span className="muted">{current.speed}</span></label>
            <input type="range" min={1} max={10} value={current.speed} disabled={current.effect === "off" || current.effect === "static"} onChange={(e) => update({ speed: +e.target.value })} />

            <div className="actions">
              <button className="primary" onClick={apply} disabled={busy}>
                {busy ? "Aplicando…" : dryRun ? "Simular" : "Aplicar"}
              </button>
              {status && <span className={status.ok ? "ok small" : "error small"}>{status.msg}</span>}
            </div>

            {log.length > 0 && (
              <details className="packets">
                <summary>Pacotes enviados ({log.length})</summary>
                <pre>{log.join("\n")}</pre>
              </details>
            )}
          </section>
        )}
      </div>
    </>
  );
}
