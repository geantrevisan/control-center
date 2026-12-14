import { useEffect, useState } from "react";
import { api, type SettingsView } from "../api";
import { currentVersion, findUpdate, installUpdate, type Update } from "../updater";

export default function SettingsPage({ dryRun, onDryRun }: { dryRun: boolean; onDryRun: (v: boolean) => void }) {
  const [s, setS] = useState<SettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState("");
  const [upd, setUpd] = useState<{ state: "idle" | "checking" | "none" | "found" | "installing"; update?: Update; msg?: string }>({ state: "idle" });
  useEffect(() => {
    api.getSettings().then(setS);
    currentVersion().then(setVersion);
  }, []);

  const checkNow = async () => {
    setUpd({ state: "checking" });
    try {
      const u = await findUpdate();
      setUpd(u ? { state: "found", update: u } : { state: "none" });
    } catch (e) {
      setUpd({ state: "idle", msg: String(e) });
    }
  };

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
        <div className="setting">
          <div>
            <h2>Atualizações</h2>
            <p className="muted small">
              Versão {version || "…"}. O app procura versões novas ao abrir; as atualizações são
              assinadas e conferidas antes de instalar.
              {upd.state === "none" && " Você já está na versão mais recente."}
              {upd.state === "found" && ` Versão ${upd.update?.version} disponível.`}
              {upd.state === "installing" && " Instalando…"}
            </p>
            {upd.msg && <p className="error small">{upd.msg}</p>}
          </div>
          {upd.state === "found" && upd.update ? (
            <button
              className="btn primary"
              onClick={() => {
                const u = upd.update!;
                setUpd({ state: "installing", update: u });
                installUpdate(u).catch((e) => setUpd({ state: "found", update: u, msg: String(e) }));
              }}
            >
              Atualizar agora
            </button>
          ) : (
            <button className="btn" disabled={upd.state === "checking" || upd.state === "installing"} onClick={checkNow}>
              {upd.state === "checking" ? "Procurando…" : "Procurar atualizações"}
            </button>
          )}
        </div>
      </section>
      <section className="card">
        <h2>Arquivo de configuração</h2>
        <code className="small">{s?.config_path ?? "…"}</code>
      </section>
    </>
  );
}
