// Helpers that pick readings out of the backend's sensor list. Labels are
// always the backend's own; nothing here invents sensor names.
import type { Sensor } from "../api";

export const byId = (s: Sensor[], id: string) => s.find((x) => x.id === id);
export const cpuLoad = (s: Sensor[]) => byId(s, "cpu/load")?.value ?? null;
export const memUsedPct = (s: Sensor[]) => byId(s, "mem/used")?.value ?? null;
export const temperatures = (s: Sensor[]) => s.filter((x) => x.kind === "temperature");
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
  const t = temperatures(s);
  return t.length ? Math.max(...t.map((x) => x.value)) : null;
}

/** Temperature tone used across the UI. */
export type Tone = "ok" | "warn" | "hot" | "none";
export const tempTone = (v: number | null | undefined): Tone =>
  v == null ? "none" : v >= 85 ? "hot" : v >= 70 ? "warn" : "ok";
