import { useEffect, useState } from "react";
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
    <div className="banner update">
      <div>
        <strong>Versão {update.version} disponível.</strong>{" "}
        {busy
          ? progress == null
            ? "Baixando…"
            : `Baixando… ${Math.round(progress * 100)}%`
          : "O app reinicia depois de instalar."}
        {error && <div className="banner-error">Falhou: {error}</div>}
      </div>
      {!busy && (
        <div className="banner-actions">
          <button
            className="btn primary"
            onClick={() => {
              setError(null);
              setProgress(null);
              installUpdate(update, setProgress).catch((e) => {
                setError(String(e));
                setProgress(undefined);
              });
            }}
          >
            Atualizar agora
          </button>
          <button className="btn" onClick={() => setUpdate(null)}>
            Depois
          </button>
        </div>
      )}
    </div>
  );
}
