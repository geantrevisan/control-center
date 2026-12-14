import { useCallback, useEffect, useState } from "react";
import { api, type FanState } from "../api";
import { errorText } from "../lib/format";

/** Fan backend state, refreshed every few seconds. */
export function useFans(intervalMs = 3000) {
  const [state, setState] = useState<FanState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(
    () =>
      api
        .fans()
        .then((s) => {
          setState(s);
          setError(null);
        })
        .catch((e) => setError(errorText(e))),
    [],
  );
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, intervalMs);
    return () => clearInterval(t);
  }, [refresh, intervalMs]);
  return { state, error, refresh };
}
