import { Fan, RefreshCw } from "lucide-react";
import { FanCard } from "../components/fans/FanCard";
import { AppHeader } from "../components/layout/AppHeader";
import { Card } from "../components/ui/Card";
import { Button } from "../components/ui/Controls";
import { Banner, EmptyState, LoadingState } from "../components/ui/Feedback";
import { useFans } from "../hooks/useFans";
import { errorText } from "../lib/format";
import { temperatures } from "../lib/sensors";
import { api, type FanMode } from "../api";
import { useTelemetry } from "../store/telemetry";
import { toast } from "../store/toast";


export default function Fans() {
  const { state, error, refresh } = useFans();
  const sensors = useTelemetry((s) => s.sensors);
  const temps = temperatures(sensors);

  const setMode = async (id: string, label: string, mode: FanMode) => {
    try {
      await api.fanSetMode(id, mode);
      await refresh();
      if (mode.mode === "auto") toast.success(`${label}: controle devolvido ao BIOS`);
      else if (mode.mode === "fixed") toast.success(`${label}: ${mode.duty}% fixo`);
      else toast.success(`${label}: curva aplicada`);
    } catch (e) {
      toast.error(`Não foi possível mudar ${label}`, errorText(e));
    }
  };

  return (
    <>
      <AppHeader
        title="Ventoinhas"
        subtitle={state ? `Backend: ${state.backend}` : "Controle de refrigeração"}
        actions={<Button icon={RefreshCw} variant="ghost" onClick={refresh}>Atualizar</Button>}
      />
      <div className="mb-5 space-y-3 empty:hidden">
        {state?.limitation && <Banner tone="warn" title="Controle limitado">{state.limitation}</Banner>}
        {error && <Banner tone="error" title="Erro ao ler as ventoinhas">{error}</Banner>}
      </div>

      {!state && !error ? (
        <div className="grid grid-cols-1 gap-5 2xl:grid-cols-2">
          <Card><LoadingState rows={6} /></Card>
          <Card><LoadingState rows={6} /></Card>
        </div>
      ) : state && state.fans.length === 0 ? (
        <Card>
          <EmptyState icon={Fan} title="Nenhuma ventoinha encontrada">
            {state.limitation ?? "O backend não informou nenhuma ventoinha nesta placa."}
          </EmptyState>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 2xl:grid-cols-2">
          {state?.fans.map((f) => (
            <FanCard
              key={f.id}
              fan={f}
              mode={state.modes[f.id] ?? { mode: "auto" }}
              temps={temps}
              onMode={(m) => setMode(f.id, f.label, m)}
            />
          ))}
        </div>
      )}
      <p className="mt-5 text-xs text-text-3">
        Ao fechar o app (ou sair pela bandeja), toda ventoinha em modo Fixo ou Curva volta ao controle do BIOS.
      </p>
    </>
  );
}
