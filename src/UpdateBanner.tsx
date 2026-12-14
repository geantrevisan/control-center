import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "./components/ui/Controls";
import { Banner } from "./components/ui/Feedback";
import { errorText } from "./lib/format";
import { findUpdate, installUpdate, type Update } from "./updater";

/** Checks once at startup and offers the new version. */
export default function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [progress, setProgress] = useState<number | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    findUpdate().then(setUpdate).catch((e) => console.warn("update check failed", e));
  }, []);

  if (!update) return null;
  const busy = progress !== undefined;
  return (
    <div className="mb-5">
      <Banner
        tone="info"
        title={`Versão ${update.version} disponível`}
        action={
          !busy && (
            <div className="flex gap-2">
              <Button
                size="sm" variant="primary" icon={RefreshCw}
                onClick={() => {
                  setError(null);
                  setProgress(null);
                  installUpdate(update, setProgress).catch((e) => {
                    setError(errorText(e));
                    setProgress(undefined);
                  });
                }}
              >
                Atualizar agora
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setUpdate(null)}>Depois</Button>
            </div>
          )
        }
      >
        {busy ? (progress == null ? "Baixando…" : `Baixando… ${Math.round(progress * 100)}%`) : "O app reinicia depois de instalar."}
        {error && <div className="mt-1 text-red">Falhou: {error}</div>}
      </Banner>
    </div>
  );
}
