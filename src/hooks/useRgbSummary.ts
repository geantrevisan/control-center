import { useEffect, useState } from "react";
import { api, type Conflict, type RgbDevice, type ZoneSetting } from "../api";
import { errorText } from "../lib/format";

export interface RgbSummary {
  device: RgbDevice | null;
  zones: (ZoneSetting & { name: string })[];
  conflicts: Conflict[];
}

/** First RGB controller, the saved settings of its visible zones, and conflicts. */
export function useRgbSummary() {
  const [data, setData] = useState<RgbSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [devices, conflicts] = await Promise.all([api.rgbDevices(), api.rgbConflicts().catch(() => [])]);
        const device = devices[0] ?? null;
        let zones: RgbSummary["zones"] = [];
        if (device) {
          const saved = await api.rgbSaved(device);
          zones = device.zones
            .filter((z) => !z.hidden)
            .flatMap((z) => {
              const s = saved.find((x) => x.zone === z.index);
              return s ? [{ ...s, name: z.name }] : [];
            });
        }
        if (alive) setData({ device, zones, conflicts });
      } catch (e) {
        if (alive) setError(errorText(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return { data, error };
}
