import { Eye, EyeOff, Gauge, Layers, Palette, RefreshCw, Search, Sparkles, Sun, Terminal } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { api, type Conflict, type RgbDevice, type ZoneSetting } from "../api";
import { AppHeader } from "../components/layout/AppHeader";
import { EFFECTS, EFFECT_LABEL, effectAnimation } from "../components/rgb/effects";
import { RGBColorPicker } from "../components/rgb/RGBColorPicker";
import { RGBPreview } from "../components/rgb/RGBPreview";
import { Card } from "../components/ui/Card";
import { Button, Field, Slider } from "../components/ui/Controls";
import { Banner, EmptyState, LoadingState } from "../components/ui/Feedback";
import { Icon } from "../components/ui/Icon";
import { StatusBadge } from "../components/ui/StatusBadge";
import { errorText, hex } from "../lib/format";
import { toast } from "../store/toast";

const defaultZone = (zone: number): ZoneSetting => ({ zone, effect: "static", color: "#ff7626", brightness: 100, speed: 5 });

export default function Lighting({ dryRun }: { dryRun: boolean }) {
  const [devices, setDevices] = useState<RgbDevice[] | null>(null);
  const [device, setDevice] = useState<RgbDevice | null>(null);
  const [zones, setZones] = useState<ZoneSetting[]>([]);
  const [selected, setSelected] = useState<number[]>([0]);
  const [log, setLog] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(0);
  const [showHidden, setShowHidden] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const checkConflicts = () => api.rgbConflicts().then(setConflicts).catch(() => setConflicts([]));
  useEffect(() => {
    checkConflicts();
  }, []);

  const load = () => {
    setDevices(null);
    setLoadError(null);
    api
      .rgbDevices()
      .then((d) => {
        setDevices(d);
        setDevice(d[0] ?? null);
      })
      .catch((e) => {
        setDevices([]);
        setLoadError(errorText(e));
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
    const next = { ...device, zones: device.zones.map((z) => (z.index === index ? { ...z, ...patch } : z)) };
    setDevice(next);
    setDevices((ds) => ds?.map((d) => (d.id === next.id ? next : d)) ?? ds);
    if (patch.hidden) {
      const other = next.zones.find((z) => !z.hidden);
      if (!showHidden && other) setSelected([other.index]);
    }
    try {
      await api.rgbZoneUpdate(device, index, patch);
    } catch (e) {
      toast.error("Não foi possível salvar a zona", errorText(e));
    }
  };

  const update = (patch: Partial<ZoneSetting>) =>
    setZones((zs) => zs.map((z) => (selected.includes(z.zone) ? { ...z, ...patch } : z)));

  const toggle = (i: number, multi: boolean) =>
    setSelected((s) => (multi ? (s.includes(i) ? (s.length > 1 ? s.filter((x) => x !== i) : s) : [...s, i]) : [i]));

  const apply = async () => {
    if (!device) return;
    setBusy(true);
    checkConflicts();
    try {
      setLog(await api.rgbApply(device, zones));
      setApplied((n) => n + 1);
      if (dryRun) toast.info("Simulado", "Os pacotes foram gerados, mas nada foi enviado ao controlador.");
      else toast.success("Iluminação aplicada", "Salva no perfil ativo.");
    } catch (e) {
      toast.error("Falha ao aplicar a iluminação", errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const subtitle = device
    ? `${device.name} · ${hex(device.vendor_id)}:${hex(device.product_id)}${device.firmware ? ` · ${device.firmware}` : ""}`
    : "Controle dos LEDs da placa-mãe";

  return (
    <>
      <AppHeader
        title="Iluminação RGB"
        subtitle={subtitle}
        actions={
          device && current && (
            <Button variant="primary" icon={busy ? RefreshCw : Sparkles} loading={busy} onClick={apply}>
              {busy ? "Aplicando…" : dryRun ? "Simular" : "Aplicar"}
            </Button>
          )
        }
      />

      <div className="mb-5 space-y-3 empty:hidden">
        {conflicts.length > 0 && (
          <Banner
            tone="error"
            title="Outro programa está controlando os LEDs, e suas cores podem ser sobrescritas"
            action={<Button size="sm" variant="ghost" icon={RefreshCw} onClick={checkConflicts}>Verificar de novo</Button>}
          >
            <ul className="list-disc space-y-0.5 pl-4">
              {conflicts.map((c) => (
                <li key={c.id}>
                  <span className="text-text">{c.title}.</span> {c.fix}
                </li>
              ))}
            </ul>
          </Banner>
        )}
        {dryRun && (
          <Banner tone="warn" title="Modo simulação ativo">
            Os pacotes são gerados e exibidos, mas não enviados. Desative em Configurações depois de validar.
          </Banner>
        )}
      </div>

      {devices === null ? (
        <Card><LoadingState rows={6} /></Card>
      ) : !device ? (
        <Card>
          <EmptyState icon={Search} title="Nenhum controlador RGB compatível encontrado">
            <p>Suportados: ITE 048D:5702 / 8297 / 5711 (RGB Fusion 2 USB). No Linux, instale a regra udev de <code>packaging/linux</code>.</p>
            {loadError && <p className="mt-2 text-red">{loadError}</p>}
          </EmptyState>
          <div className="flex justify-center pb-2">
            <Button icon={RefreshCw} onClick={load}>Procurar novamente</Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
          {/* zones */}
          <Card
            className="self-start"
            title="Zonas"
            subtitle="Ctrl + clique para várias"
            icon={Layers}
            accent="purple"
            action={<Button size="sm" variant="ghost" onClick={() => setSelected(listed.map((z) => z.index))}>Todas</Button>}
          >
            <div className="flex flex-col gap-1.5">
              {listed.length === 0 && <p className="text-xs text-text-3">Todas as zonas estão ocultas.</p>}
              {listed.map((z) => {
                const s = zones.find((x) => x.zone === z.index);
                const active = selected.includes(z.index);
                const off = !s || s.effect === "off";
                return (
                  <button
                    key={z.index}
                    onClick={(e) => toggle(z.index, e.ctrlKey || e.metaKey)}
                    className={`flex items-center gap-3 rounded-[11px] px-3 py-2.5 text-left transition-all ${
                      active ? "bg-orange/10 ring-1 ring-orange/40" : "hover:bg-white/[0.035]"
                    } ${z.hidden ? "opacity-55" : ""}`}
                  >
                    <span
                      className="size-3.5 shrink-0 rounded-full ring-1 ring-white/20"
                      style={{
                        background: off ? "transparent" : s?.effect === "color_cycle" ? "conic-gradient(red,yellow,lime,cyan,blue,magenta,red)" : s?.color,
                        boxShadow: off ? undefined : `0 0 10px ${s?.color}`,
                        animation: s && !off ? effectAnimation(s.effect, s.speed) : undefined,
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{z.name}</span>
                      <span className="block text-[11px] text-text-3">{s ? EFFECT_LABEL[s.effect] : "—"}</span>
                    </span>
                    {z.hidden && <Icon icon={EyeOff} size="xs" className="text-text-3" />}
                  </button>
                );
              })}
            </div>
            {hiddenCount > 0 && (
              <button className="mt-3 text-left text-xs text-text-3 hover:text-text" onClick={() => setShowHidden((v) => !v)}>
                {showHidden ? "Esconder zonas ocultas" : `Mostrar zonas ocultas (${hiddenCount})`}
              </button>
            )}
          </Card>

          {current && currentInfo && (
            <div className="grid min-w-0 grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              {/* preview */}
              <Card
                title={
                  <input
                    key={currentInfo.index}
                    defaultValue={currentInfo.name}
                    aria-label="Nome da zona"
                    title="Clique para renomear"
                    className="w-full rounded-md bg-transparent outline-none hover:bg-white/[0.03] focus:bg-bg-2 focus:px-1.5"
                    onBlur={(e) => {
                      const name = e.target.value.trim();
                      if (name && name !== currentInfo.name) editZone(currentInfo.index, { name });
                      else e.target.value = currentInfo.name;
                    }}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  />
                }
                subtitle={selected.length > 1 ? `+${selected.length - 1} zonas selecionadas` : `Zona ${currentInfo.index + 1}`}
                icon={Sparkles}
                action={
                  <Button size="sm" variant="ghost" icon={currentInfo.hidden ? Eye : EyeOff} onClick={() => editZone(currentInfo.index, { hidden: !currentInfo.hidden })}>
                    {currentInfo.hidden ? "Mostrar zona" : "Ocultar zona"}
                  </Button>
                }
              >
                <motion.div key={applied} initial={applied ? { scale: 0.985 } : false} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}>
                  <RGBPreview setting={current} />
                </motion.div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <StatusBadge tone={current.effect === "off" ? "muted" : "ok"}>{current.effect === "off" ? "Desligado" : "Ligado"}</StatusBadge>
                  <StatusBadge tone="orange" dot={false}>{EFFECT_LABEL[current.effect]}</StatusBadge>
                  {current.effect !== "off" && <StatusBadge tone="muted" dot={false}>Brilho {current.brightness}%</StatusBadge>}
                  <span className="ml-auto text-[11px] text-text-3">Prévia ilustrativa</span>
                </div>
              </Card>

              {/* controls */}
              <Card title="Efeito e cor" icon={Palette} accent="orange" bodyClassName="gap-6">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {EFFECTS.map((e) => {
                    const active = current.effect === e.id;
                    return (
                      <button
                        key={e.id}
                        onClick={() => update({ effect: e.id })}
                        className={`flex items-center gap-3 rounded-[11px] border px-3 py-2.5 text-left transition-all ${
                          active ? "border-orange/50 bg-orange/10 shadow-[var(--shadow-glow-orange)]" : "border-line-soft bg-bg-2/50 hover:border-line"
                        }`}
                      >
                        <Icon icon={e.icon} size="card" className={active ? "text-orange" : "text-text-2"} />
                        <span className="min-w-0">
                          <span className="block text-[13px] font-medium">{e.label}</span>
                          <span className="block truncate text-[11px] text-text-3">{e.hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <Field label="Cor">
                  <RGBColorPicker
                    value={current.color}
                    onChange={(color) => update({ color })}
                    disabled={current.effect === "off" || current.effect === "color_cycle"}
                  />
                </Field>

                <Field label={<span className="inline-flex items-center gap-1.5"><Icon icon={Sun} size="xs" />Brilho</span>} value={`${current.brightness}%`}>
                  <Slider label="Brilho" value={current.brightness} disabled={current.effect === "off"} onChange={(brightness) => update({ brightness })} />
                </Field>

                <Field label={<span className="inline-flex items-center gap-1.5"><Icon icon={Gauge} size="xs" />Velocidade</span>} value={current.speed}>
                  <Slider
                    label="Velocidade" min={1} max={10} value={current.speed} from="#00b8ff" to="#287bff"
                    disabled={current.effect === "off" || current.effect === "static"}
                    onChange={(speed) => update({ speed })}
                  />
                </Field>

                {log.length > 0 && (
                  <details className="rounded-[10px] border border-line-soft bg-bg-2/60 px-3 py-2 text-xs">
                    <summary className="flex cursor-pointer items-center gap-2 text-text-2">
                      <Icon icon={Terminal} size="xs" /> Pacotes enviados ({log.length})
                    </summary>
                    <pre className="mt-2 max-h-48 overflow-auto font-mono text-[11px] leading-relaxed text-text-3">{log.join("\n")}</pre>
                  </details>
                )}
              </Card>
            </div>
          )}
        </div>
      )}
    </>
  );
}
