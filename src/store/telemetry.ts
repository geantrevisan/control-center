// Live telemetry shared by every page: the sensor list and graphics cards
// pushed by the backend every 1.5 s, a short history for the charts, system
// info, and the graphics driver error history (refreshed every few minutes).
import { create } from "zustand";
import { api, onGpus, onSensors, type GpuErrors, type GpuStatus, type Sensor, type SystemInfo } from "../api";
import { errorText } from "../lib/format";
import { cpuLoad, maxTemp, memUsedPct } from "../lib/sensors";

export interface HistoryPoint {
  t: number;
  cpu: number | null;
  mem: number | null;
  temp: number | null;
  /** First graphics card. */
  gpu: number | null;
  gpuTemp: number | null;
  gpuPower: number | null;
}

/** Per-card history for the graphics page. */
export interface GpuPoint {
  t: number;
  load: number | null;
  core: number | null;
  hotspot: number | null;
  mem: number | null;
  power: number | null;
  clock: number | null;
}

const HISTORY = 120; // 3 minutes at 1.5 s
const ERRORS_EVERY_MS = 5 * 60_000;

interface Telemetry {
  sensors: Sensor[];
  history: HistoryPoint[];
  gpus: GpuStatus[];
  gpuHistory: Record<string, GpuPoint[]>;
  gpuErrors: GpuErrors | null;
  gpuErrorsLoading: boolean;
  gpuErrorsError: string | null;
  gpuErrorsAt: number | null;
  info: SystemInfo | null;
  infoError: string | null;
  lastUpdate: number | null;
  push: (s: Sensor[]) => void;
  pushGpus: (g: GpuStatus[]) => void;
}

export const useTelemetry = create<Telemetry>((set) => ({
  sensors: [],
  history: [],
  gpus: [],
  gpuHistory: {},
  gpuErrors: null,
  gpuErrorsLoading: false,
  gpuErrorsError: null,
  gpuErrorsAt: null,
  info: null,
  infoError: null,
  lastUpdate: null,
  push: (sensors) =>
    set((st) => {
      const g = st.gpus[0];
      const point: HistoryPoint = {
        t: Date.now(),
        cpu: cpuLoad(sensors),
        mem: memUsedPct(sensors),
        temp: maxTemp(sensors),
        gpu: g?.load_core ?? null,
        gpuTemp: g?.temp_hotspot ?? g?.temp_core ?? null,
        gpuPower: g?.power_w ?? null,
      };
      return { sensors, lastUpdate: point.t, history: [...st.history, point].slice(-HISTORY) };
    }),
  pushGpus: (gpus) =>
    set((st) => {
      const t = Date.now();
      const gpuHistory: Record<string, GpuPoint[]> = {};
      for (const g of gpus) {
        const p: GpuPoint = {
          t,
          load: g.load_core,
          core: g.temp_core,
          hotspot: g.temp_hotspot,
          mem: g.temp_mem,
          power: g.power_w,
          clock: g.clock_core_mhz,
        };
        gpuHistory[g.id] = [...(st.gpuHistory[g.id] ?? []), p].slice(-HISTORY);
      }
      return { gpus, gpuHistory };
    }),
}));

/** Re-read the driver error history now (also runs every 5 minutes). */
export async function refreshGpuErrors() {
  const st = useTelemetry.getState();
  if (st.gpuErrorsLoading) return;
  useTelemetry.setState({ gpuErrorsLoading: true });
  try {
    const gpuErrors = await api.gpuErrors();
    useTelemetry.setState({ gpuErrors, gpuErrorsError: null, gpuErrorsAt: Date.now() });
  } catch (e) {
    useTelemetry.setState({ gpuErrorsError: errorText(e) });
  } finally {
    useTelemetry.setState({ gpuErrorsLoading: false });
  }
}

let started = false;
/** Start listening once for the whole app. */
export function startTelemetry() {
  if (started) return;
  started = true;
  const { push, pushGpus } = useTelemetry.getState();
  api.gpus().then(pushGpus).catch(() => undefined);
  api.sensors().then(push).catch(() => undefined);
  api
    .systemInfo()
    .then((info) => useTelemetry.setState({ info }))
    .catch((e) => useTelemetry.setState({ infoError: String(e) }));
  onGpus(pushGpus);
  onSensors(push);
  refreshGpuErrors();
  setInterval(refreshGpuErrors, ERRORS_EVERY_MS);
}
