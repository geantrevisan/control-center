// Helpers that pick readings out of the backend's sensor list. Labels are
// always the backend's own; nothing here invents sensor names.
import type { Sensor } from "../api";

export const byId = (s: Sensor[], id: string) => s.find((x) => x.id === id);
export const cpuLoad = (s: Sensor[]) => byId(s, "cpu/load")?.value ?? null;
export const memUsedPct = (s: Sensor[]) => byId(s, "mem/used")?.value ?? null;
/** Every temperature, graphics card included (fan curve sources). */
export const temperatures = (s: Sensor[]) => s.filter((x) => x.kind === "temperature");
/** Readings that come from a graphics card (they have their own card and limits). */
export const isGpuSensor = (x: Sensor) => x.id.startsWith("gpu/");
/** CPU, board and drive temperatures: the graphics card is judged on its own scale. */
export const systemTemperatures = (s: Sensor[]) => temperatures(s).filter((x) => !isGpuSensor(x));
export const fanReadings = (s: Sensor[]) => s.filter((x) => x.kind === "fan");
export const voltages = (s: Sensor[]) => s.filter((x) => x.kind === "voltage");

/** A CPU temperature, if the backend exposes one whose own label says so. */
export function cpuTemp(s: Sensor[]): Sensor | undefined {
  const t = temperatures(s);
  return (
    t.find((x) => /package|tctl|tdie/i.test(x.label)) ??
    t.find((x) => /\bcpu\b|coretemp|k10temp/i.test(`${x.label} ${x.id}`))
  );
}

export function maxTemp(s: Sensor[]): number | null {
  const t = systemTemperatures(s);
  return t.length ? Math.max(...t.map((x) => x.value)) : null;
}

/** Temperature tone used across the UI. */
export type Tone = "ok" | "warn" | "hot" | "none";
export const tempTone = (v: number | null | undefined): Tone =>
  v == null ? "none" : v >= 85 ? "hot" : v >= 70 ? "warn" : "ok";

/**
 * Graphics cards run hotter than CPUs by design: AMD rates the hotspot up to
 * 110 °C, the edge and NVIDIA's core sensor sit lower.
 */
export const gpuTempTone = (v: number | null | undefined, hotspot = false): Tone =>
  v == null ? "none" : v >= (hotspot ? 105 : 90) ? "hot" : v >= (hotspot ? 95 : 80) ? "warn" : "ok";
