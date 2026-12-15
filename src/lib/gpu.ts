// Graphics card helpers: formatting and the alerts shared by the dashboard,
// the health card and the graphics page.
import type { GpuErrors, GpuEventKind, GpuStatus } from "../api";
import { fmtBytes, fmtTemp } from "./format";
import { gpuTempTone } from "./sensors";

export interface Alert {
  level: "error" | "warn" | "info";
  text: string;
}

export const fmtMhz = (v: number | null | undefined) =>
  v == null ? "—" : v >= 1000 ? `${(v / 1000).toFixed(2)} GHz` : `${Math.round(v)} MHz`;
export const fmtWatts = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v)} W`);
export const fmtMb = (mb: number | null | undefined) => (mb == null ? "—" : fmtBytes(mb * 1024 * 1024));
export const vramPct = (g: GpuStatus) =>
  g.vram_used_mb != null && g.vram_total_mb ? (g.vram_used_mb / g.vram_total_mb) * 100 : null;

/** The temperature that best shows how hard the card is working. */
export function gpuMainTemp(g: GpuStatus): { value: number | null; hotspot: boolean; label: string } {
  if (g.temp_hotspot != null) return { value: g.temp_hotspot, hotspot: true, label: "Hotspot" };
  return { value: g.temp_core, hotspot: false, label: "Núcleo" };
}

export const VENDOR_LABEL: Record<GpuStatus["vendor"], string> = {
  amd: "AMD",
  nvidia: "NVIDIA",
  intel: "Intel",
  other: "GPU",
};

export const EVENT_LABEL: Record<GpuEventKind, string> = {
  reset: "Driver reiniciado",
  error: "Erro do driver",
  warning: "Aviso do driver",
  hardware: "Erro de hardware",
};

/** Live problems of one card: heat, throttling, a stopped fan while hot. */
export function gpuAlerts(g: GpuStatus): Alert[] {
  const out: Alert[] = [];
  const short = g.name.replace(/^(AMD|NVIDIA)\s+(Radeon|GeForce)\s+/, "");
  const check = (v: number | null, hotspot: boolean, what: string) => {
    const tone = gpuTempTone(v, hotspot);
    if (tone === "hot") out.push({ level: "error", text: `${short}: ${what} crítica (${fmtTemp(v)})` });
    else if (tone === "warn") out.push({ level: "warn", text: `${short}: ${what} alta (${fmtTemp(v)})` });
  };
  check(g.temp_core, false, "temperatura do núcleo");
  check(g.temp_hotspot, true, "temperatura do hotspot");
  check(g.temp_mem, false, "temperatura da memória");
  if (g.throttle.length) out.push({ level: "warn", text: `${short}: desempenho limitado (${g.throttle.join(", ")})` });
  // Zero-RPM cards stop the fan when cool; stopped and hot is not normal.
  if (g.fan_rpm === 0 && (g.temp_core ?? 0) >= 75) {
    out.push({ level: "warn", text: `${short}: ventoinha parada com a placa a ${fmtTemp(g.temp_core)}` });
  }
  return out;
}

/** Driver/hardware error history turned into alerts. */
export function gpuErrorAlerts(e: GpuErrors | null): Alert[] {
  if (!e?.available) return [];
  const out: Alert[] = [];
  const d = `${e.window_days} dias`;
  const times = (n: number) => (n === 1 ? "1 vez" : `${n} vezes`);
  if (e.hardware) out.push({ level: "error", text: `${e.hardware} erro(s) de hardware (WHEA) em ${d}` });
  if (e.resets) out.push({ level: "warn", text: `Driver de vídeo reiniciado ${times(e.resets)} em ${d}` });
  if (e.errors) out.push({ level: "warn", text: `${e.errors} erro(s) do driver de vídeo em ${d}` });
  return out;
}
