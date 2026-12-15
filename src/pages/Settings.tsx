import { Activity, Copy, FileCog, Info, MonitorUp, Power, RefreshCw, Sparkles, Wrench, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { api, isMock, type AppPrefs, type SettingsView } from "../api";
import { AppHeader } from "../components/layout/AppHeader";
import { Card } from "../components/ui/Card";
import { Button, Switch } from "../components/ui/Controls";
import { Banner, LoadingState } from "../components/ui/Feedback";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useFans } from "../hooks/useFans";
import { errorText } from "../lib/format";
import { temperatures } from "../lib/sensors";
import { useTelemetry } from "../store/telemetry";
import { toast } from "../store/toast";
import { currentVersion, findUpdate, installUpdate, type Update } from "../updater";

export default function SettingsPage({ dryRun, onDryRun }: { dryRun: boolean; onDryRun: (v: boolean) => void }) {
  const [s, setS] = useState<SettingsView | null>(null);
  useEffect(() => {
    api.getSettings().then(setS).catch((e) => toast.error("Não foi possível ler as configurações", errorText(e)));
  }, []);

  const setPref = async (patch: Partial<AppPrefs>) => {
    if (!s) return;
    const prev = s.app;
    const next = { ...prev, ...patch };
    setS({ ...s, app: next });
    try {
      const saved = await api.setAppPrefs(next);
      setS((x) => (x ? { ...x, app: saved } : x));
    } catch (e) {
      setS((x) => (x ? { ...x, app: prev } : x));
      toast.error("Não foi possível salvar", errorText(e));
    }
  };

  const toggleDry = async () => {
    try {
      await api.setDryRun(!dryRun);
      onDryRun(!dryRun);
      toast.success(!dryRun ? "Modo simulação ligado" : "Modo simulação desligado");
    } catch (e) {
      toast.error("Não foi possível mudar o modo simulação", errorText(e));
    }
  };

  return (
    <>
      <AppHeader title="Configurações" subtitle="Comportamento do aplicativo, atualizações e diagnóstico" />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title="Inicialização e bandeja" icon={Power} accent="orange" bodyClassName="divide-y divide-line-soft">
          {!s ? (
            <LoadingState rows={4} />
          ) : (
            <>
              <Setting
                title="Iniciar com o sistema"
                desc="No Windows usa uma tarefa agendada com privilégios de administrador, para abrir sem pedir o UAC no login."
                control={<Switch label="Iniciar com o sistema" checked={s.app.autostart} onChange={(v) => setPref({ autostart: v })} />}
              />
              <Setting
                title="Iniciar minimizado na bandeja"
                desc="Quando aberto junto com o sistema, fica só na bandeja, sem abrir a janela."
                control={<Switch label="Iniciar minimizado" checked={s.app.start_minimized} disabled={!s.app.autostart} onChange={(v) => setPref({ start_minimized: v })} />}
              />
              <Setting
                title="Continuar em segundo plano ao fechar"
                desc="Fechar a janela leva o app para a bandeja; o monitoramento e as curvas das ventoinhas continuam. Use Sair na bandeja para encerrar."
                control={<Switch label="Minimizar para a bandeja" checked={s.app.close_to_tray} onChange={(v) => setPref({ close_to_tray: v })} />}
              />
            </>
          )}
        </Card>

        <Card title="Iluminação" icon={Sparkles} accent="purple" bodyClassName="divide-y divide-line-soft">
          <Setting
            title="Modo simulação (RGB)"
            desc="Gera os pacotes e mostra na tela, sem escrever no controlador. Feche o GIGABYTE Control Center oficial antes de desligar, para os dois não disputarem o dispositivo."
            control={<Switch label="Modo simulação" checked={dryRun} onChange={toggleDry} />}
          />
        </Card>

        <UpdatesCard />
        <DiagnosticsCard />

        <Card title="Sobre" icon={Info} accent="muted" bodyClassName="gap-3 text-sm">
          <AboutRows configPath={s?.config_path} />
        </Card>
      </div>
    </>
  );
}

function Setting({ title, desc, control }: { title: string; desc: ReactNode; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-4 first:pt-1 last:pb-0">
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        <div className="mt-0.5 text-xs leading-relaxed text-text-3">{desc}</div>
      </div>
      {control}
    </div>
  );
}

function UpdatesCard() {
  const [version, setVersion] = useState("");
  const [st, setSt] = useState<{ phase: "idle" | "checking" | "none" | "found" | "installing"; update?: Update; error?: string; progress?: number | null }>({ phase: "idle" });
  useEffect(() => {
    currentVersion().then(setVersion).catch(() => undefined);
  }, []);
  const check = async () => {
    setSt({ phase: "checking" });
    try {
      const u = await findUpdate();
      setSt(u ? { phase: "found", update: u } : { phase: "none" });
    } catch (e) {
      setSt({ phase: "idle", error: errorText(e) });
    }
  };
  const install = () => {
    const u = st.update!;
    setSt({ phase: "installing", update: u, progress: null });
    installUpdate(u, (p) => setSt((x) => ({ ...x, progress: p }))).catch((e) => setSt({ phase: "found", update: u, error: errorText(e) }));
  };
  return (
    <Card
      title="Atualizações"
      subtitle={`Versão instalada ${version || "…"}`}
      icon={RefreshCw}
      accent="cyan"
      action={
        st.phase === "found" ? (
          <Button size="sm" variant="primary" onClick={install}>Atualizar agora</Button>
        ) : (
          <Button size="sm" icon={RefreshCw} loading={st.phase === "checking" || st.phase === "installing"} onClick={check}>
            {st.phase === "checking" ? "Procurando…" : "Procurar"}
          </Button>
        )
      }
      bodyClassName="gap-3"
    >
      <p className="text-xs leading-relaxed text-text-3">
        O app procura versões novas ao abrir. Os pacotes são assinados e conferidos antes de instalar; o app reinicia sozinho.
      </p>
      {st.phase === "none" && <StatusBadge tone="ok">Você está na versão mais recente</StatusBadge>}
      {st.phase === "found" && <StatusBadge tone="orange">Versão {st.update?.version} disponível</StatusBadge>}
      {st.phase === "installing" && (
        <StatusBadge tone="info">{st.progress == null ? "Baixando…" : `Baixando… ${Math.round(st.progress * 100)}%`}</StatusBadge>
      )}
      {st.error && <Banner tone="error" title="Falha ao verificar ou instalar">{st.error}</Banner>}
    </Card>
  );
}

function DiagnosticsCard() {
  const sensors = useTelemetry((s) => s.sensors);
  const info = useTelemetry((s) => s.info);
  const gpus = useTelemetry((s) => s.gpus);
  const gpuErrors = useTelemetry((s) => s.gpuErrors);
  const { state: fans } = useFans(5000);
  const [rgb, setRgb] = useState<string>("…");
  const [conflicts, setConflicts] = useState<string[]>([]);
  useEffect(() => {
    api.rgbDevices().then((d) => setRgb(d.length ? d.map((x) => `${x.name}${x.firmware ? ` (${x.firmware})` : ""}`).join(", ") : "nenhum")).catch((e) => setRgb(`erro: ${errorText(e)}`));
    api.rgbConflicts().then((c) => setConflicts(c.map((x) => x.title))).catch(() => undefined);
  }, []);
  const rows: [string, string][] = [
    ["Placa", `${info?.board_vendor ?? "?"} ${info?.board_name ?? ""}`.trim()],
    ["BIOS", info?.bios_version ?? "—"],
    ["Ventoinhas", fans ? `${fans.backend} · ${fans.fans.length} detectadas${fans.limitation ? ` · ${fans.limitation}` : ""}` : "…"],
    ["Sensores", `${sensors.length} leituras · ${temperatures(sensors).length} temperaturas`],
    ["Placa de vídeo", gpus.length ? gpus.map((g) => `${g.name} · ${g.backend}${g.driver ? ` · ${g.driver}` : ""}`).join("; ") : "sem telemetria"],
    ["Erros da GPU", gpuErrors ? (gpuErrors.available ? `${gpuErrors.resets} resets · ${gpuErrors.errors} erros · ${gpuErrors.hardware} hardware (${gpuErrors.window_days} dias)` : "log indisponível") : "…"],
    ["RGB", rgb],
    ["Conflitos RGB", conflicts.length ? conflicts.join("; ") : "nenhum"],
  ];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(rows.map(([k, v]) => `${k}: ${v}`).join("\n"));
      toast.success("Diagnóstico copiado");
    } catch (e) {
      toast.error("Não foi possível copiar", errorText(e));
    }
  };
  return (
    <Card title="Diagnóstico" icon={Wrench} accent="yellow" action={<Button size="sm" variant="ghost" icon={Copy} onClick={copy}>Copiar</Button>}>
      <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-text-3">{k}</dt>
            <dd className="break-words text-text-2">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function AboutRows({ configPath }: { configPath?: string }) {
  const items: [LucideIcon, string, ReactNode][] = [
    [MonitorUp, "Aplicativo", "Control Center — projeto independente, licença MIT. Não é afiliado à GIGABYTE."],
    [Activity, "Modo", isMock ? "Demonstração no navegador (dados simulados)" : "Conectado ao hardware"],
    [FileCog, "Configuração", <code key="p" className="font-mono text-xs break-all text-text-2">{configPath ?? "…"}</code>],
  ];
  return (
    <>
      {items.map(([I, k, v]) => (
        <div key={k} className="flex items-start gap-3">
          <I size={16} strokeWidth={1.9} className="mt-0.5 shrink-0 text-text-3" />
          <div className="min-w-0">
            <div className="text-xs text-text-3">{k}</div>
            <div className="text-[13px] text-text-2">{v}</div>
          </div>
        </div>
      ))}
    </>
  );
}
