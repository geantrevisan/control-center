import { Download, Sparkles } from "lucide-react";
import { Button } from "./components/ui/Controls";
import { Banner } from "./components/ui/Feedback";
import { Modal } from "./components/ui/Modal";
import { Notes } from "./components/ui/Notes";
import { notesFor } from "./lib/changelog";
import { installPending, useUpdates } from "./store/updates";

const mb = (b: number) => (b / 1048576).toFixed(1);

/** "Nova versão disponível": notes, download progress, install / skip / later. */
export function UpdateDialog() {
  const { update, phase, progress, error, dialogOpen, closeDialog, skip } = useUpdates();
  if (!update) return null;
  const installing = phase === "installing";
  const pct = progress?.total ? Math.min(100, (progress.done / progress.total) * 100) : null;

  return (
    <Modal
      open={dialogOpen}
      onClose={installing ? undefined : closeDialog}
      icon={Download}
      title={`Control Center ${update.version} está disponível`}
      subtitle={`Você está usando a versão ${update.currentVersion}.`}
      footer={
        installing ? null : (
          <>
            <Button variant="ghost" onClick={skip}>Pular esta versão</Button>
            <Button variant="ghost" onClick={closeDialog}>Depois</Button>
            <Button variant="primary" icon={Download} onClick={installPending}>Atualizar agora</Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <div>
          <div className="mb-2 text-xs font-medium uppercase tracking-wider text-text-3">Novidades</div>
          <Notes text={update.notes} />
        </div>
        {installing && (
          <div className="space-y-2">
            <div className="h-2 overflow-hidden rounded-full bg-line-soft">
              <div
                className={`h-full rounded-full bg-gradient-to-r from-orange to-orange-2 transition-[width] duration-200 ${pct == null ? "w-1/3 animate-pulse" : ""}`}
                style={pct == null ? undefined : { width: `${pct}%` }}
              />
            </div>
            <p className="text-xs text-text-2 tabular-nums">
              {progress?.total
                ? pct! >= 100
                  ? "Instalando… o Control Center será reaberto em instantes."
                  : `Baixando… ${mb(progress.done)} de ${mb(progress.total)} MB`
                : progress
                  ? `Baixando… ${mb(progress.done)} MB`
                  : "Conectando…"}
            </p>
          </div>
        )}
        {error && <Banner tone="error" title="Não foi possível atualizar">{error}</Banner>}
        {!installing && (
          <p className="text-xs text-text-3">
            O pacote é baixado do GitHub e só é instalado se a assinatura conferir. Durante a troca as ventoinhas voltam por
            alguns segundos ao controle do BIOS.
          </p>
        )}
      </div>
    </Modal>
  );
}

/** Shown once on the first run of a version, and from Configurações › Atualizações. */
export function WhatsNewDialog() {
  const { whatsNew, closeWhatsNew } = useUpdates();
  const notes = whatsNew ? notesFor(whatsNew) : "";
  return (
    <Modal
      open={!!whatsNew && !!notes}
      onClose={closeWhatsNew}
      icon={Sparkles}
      title={`Novidades da versão ${whatsNew ?? ""}`}
      subtitle="O que mudou no Control Center"
      footer={<Button variant="primary" onClick={closeWhatsNew}>Entendi</Button>}
    >
      <Notes text={notes} />
    </Modal>
  );
}
