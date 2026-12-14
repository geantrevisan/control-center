// Live telemetry shared by every page: the sensor list pushed by the
// backend every 1.5 s, a short history for the charts, and system info.
import { create } from "zustand";
import { api, onSensors, type Sensor, type SystemInfo } from "../api";
import { cpuLoad, maxTemp, memUsedPct } from "../lib/sensors";

export interface HistoryPoint {
  t: number;
  cpu: number | null;
  mem: number | null;
  temp: number | null;
}

const HISTORY = 120; // 3 minutes at 1.5 s

interface Telemetry {
  sensors: Sensor[];
  history: HistoryPoint[];
  info: SystemInfo | null;
  infoError: string | null;
  lastUpdate: number | null;
  push: (s: Sensor[]) => void;
}

export const useTelemetry = create<Telemetry>((set) => ({
  sensors: [],
  history: [],
  info: null,
  infoError: null,
  lastUpdate: null,
  push: (sensors) =>
    set((st) => {
      const point: HistoryPoint = {
        t: Date.now(),
        cpu: cpuLoad(sensors),
        mem: memUsedPct(sensors),
        temp: maxTemp(sensors),
      };
      return { sensors, lastUpdate: point.t, history: [...st.history, point].slice(-HISTORY) };
    }),
}));

let started = false;
/** Start listening once for the whole app. */
export function startTelemetry() {
  if (started) return;
  started = true;
  const { push } = useTelemetry.getState();
  api.sensors().then(push).catch(() => undefined);
  api
    .systemInfo()
    .then((info) => useTelemetry.setState({ info }))
    .catch((e) => useTelemetry.setState({ infoError: String(e) }));
  onSensors(push);
}
