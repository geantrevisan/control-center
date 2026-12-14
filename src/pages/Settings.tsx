import { useEffect, useState } from "react";
import { api, type SettingsView } from "../api";

export default function SettingsPage({ dryRun, onDryRun }: { dryRun: boolean; onDryRun: (v: boolean) => void }) {
  const [s, setS] = useState<SettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.getSettings().then(setS);
  }, []);

  const toggle = async () => {
    setError(null);
    try {
      await api.setDryRun(!dryRun);
      onDryRun(!dryRun);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <>
      <header className="page-head"><h1>Configurações</h1></header>
      <section className="card">
        <div className="setting">
          <div>
            <h2>Modo simulação (RGB)</h2>
            <p className="muted small">
              Gera os pacotes e mostra na tela, sem escrever no controlador. Mantenha ligado até
              conferir os pacotes com sua placa. Feche o GIGABYTE Control Center oficial antes de
              desligar, para os dois não disputarem o dispositivo.
            </p>
          </div>
          <button className={`switch ${dryRun ? "on" : ""}`} onClick={toggle} aria-pressed={dryRun}>
            <span />
          </button>
        </div>
        {error && <p className="error small">{error}</p>}
      </section>
      <section className="card">
        <h2>Arquivo de configuração</h2>
        <code className="small">{s?.config_path ?? "…"}</code>
      </section>
    </>
  );
}
