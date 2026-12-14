import { Check, CircleCheck, Copy, Fan, Layers, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { api, type ProfileSummary, type ProfilesView } from "../api";
import { AppHeader } from "../components/layout/AppHeader";
import { Card } from "../components/ui/Card";
import { Button, IconButton, Switch } from "../components/ui/Controls";
import { LoadingState } from "../components/ui/Feedback";
import { Icon, IconTile } from "../components/ui/Icon";
import { StatusBadge } from "../components/ui/StatusBadge";
import { errorText } from "../lib/format";
import { toast } from "../store/toast";

const SUGGESTIONS = ["Silencioso", "Equilibrado", "Performance", "Gaming"];

export default function Profiles() {
  const [view, setView] = useState<ProfilesView | null>(null);
  const [newName, setNewName] = useState("");
  const [copyActive, setCopyActive] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api.profiles().then(setView).catch((e) => toast.error("Não foi possível ler os perfis", errorText(e)));
  }, []);

  const run = async (key: string, fn: () => Promise<ProfilesView>, ok: string) => {
    setBusy(key);
    try {
      setView(await fn());
      toast.success(ok);
      return true;
    } catch (e) {
      toast.error("Não foi possível concluir", errorText(e));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const create = async (name = newName) => {
    const n = name.trim();
    if (!n || !view) return;
    if (await run("create", () => api.profileCreate(n, copyActive ? view.active : undefined), `Perfil "${n}" criado`)) setNewName("");
  };

  const activate = async (name: string) => {
    setBusy(`act:${name}`);
    try {
      const problems = await api.profileActivate(name);
      setView(await api.profiles());
      if (problems.length) toast.error(`Perfil "${name}" ativado com problemas`, problems.join("; "));
      else toast.success(`Perfil "${name}" ativado`, "Ventoinhas e iluminação aplicadas.");
    } catch (e) {
      toast.error("Não foi possível ativar", errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const unused = SUGGESTIONS.filter((s) => !view?.profiles.some((p) => p.name === s));

  return (
    <>
      <AppHeader
        title="Perfis"
        subtitle="Cada perfil guarda as cores e os modos das ventoinhas. O que você aplica em Iluminação e Ventoinhas é salvo no perfil ativo."
      />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid content-start gap-4 lg:grid-cols-2">
          {!view ? (
            <>
              <Card><LoadingState rows={3} /></Card>
              <Card><LoadingState rows={3} /></Card>
            </>
          ) : (
            <AnimatePresence initial={false}>
              {view.profiles.map((p) => (
                <ProfileCard
                  key={p.name}
                  p={p}
                  active={p.name === view.active}
                  only={view.profiles.length === 1}
                  busy={busy}
                  onActivate={() => activate(p.name)}
                  onRename={(n) => run(`ren:${p.name}`, () => api.profileRename(p.name, n), `Renomeado para "${n.trim()}"`)}
                  onDuplicate={() => {
                    let n = `${p.name} (cópia)`;
                    for (let i = 2; view.profiles.some((x) => x.name === n); i++) n = `${p.name} (cópia ${i})`;
                    return run(`dup:${p.name}`, () => api.profileCreate(n, p.name), `Perfil "${n}" criado`);
                  }}
                  onDelete={() => run(`del:${p.name}`, () => api.profileDelete(p.name), `Perfil "${p.name}" excluído`)}
                />
              ))}
            </AnimatePresence>
          )}
        </div>

        <Card title="Novo perfil" icon={Plus} accent="orange" bodyClassName="gap-4">
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
            maxLength={40}
            placeholder="Nome do perfil"
            className="h-10 rounded-[10px] bg-bg-2 px-3 text-sm ring-1 ring-line-soft outline-none placeholder:text-text-3 focus:ring-orange/50"
          />
          {unused.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {unused.map((s) => (
                <button key={s} onClick={() => setNewName(s)} className="rounded-full bg-white/4 px-3 py-1 text-xs text-text-2 ring-1 ring-white/10 transition-colors hover:text-text hover:ring-orange/40">
                  {s}
                </button>
              ))}
            </div>
          )}
          <label className="flex items-center justify-between gap-3 text-[13px] text-text-2">
            <span>Copiar as configurações do perfil ativo{view ? ` (${view.active})` : ""}</span>
            <Switch checked={copyActive} onChange={setCopyActive} label="Copiar do perfil ativo" />
          </label>
          <Button variant="primary" icon={Plus} loading={busy === "create"} disabled={!newName.trim()} onClick={() => create()}>
            Criar perfil
          </Button>
          <p className="text-xs leading-relaxed text-text-3">
            Um perfil novo sem cópia começa vazio: as ventoinhas ficam no BIOS e os LEDs não são alterados até você aplicar algo.
          </p>
        </Card>
      </div>
    </>
  );
}

function ProfileCard({
  p, active, only, busy, onActivate, onRename, onDuplicate, onDelete,
}: {
  p: ProfileSummary; active: boolean; only: boolean; busy: string | null;
  onActivate: () => void; onRename: (n: string) => Promise<boolean>; onDuplicate: () => void; onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.name);
  const [confirm, setConfirm] = useState(false);
  const save = async () => {
    if (!name.trim() || name.trim() === p.name) return setEditing(false);
    if (await onRename(name)) setEditing(false);
  };
  return (
    <motion.div layout initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}>
      <div className={`relative flex h-full flex-col gap-4 rounded-[var(--radius-card)] border p-5 shadow-[var(--shadow-card)] transition-colors ${
        active ? "border-orange/45 bg-gradient-to-br from-orange/10 via-card to-card" : "border-line/70 bg-card hover:border-line"
      }`}>
        <div className="flex items-center gap-3">
          <IconTile icon={Layers} tone={active ? "orange" : "muted"} />
          <div className="min-w-0 flex-1">
            {editing ? (
              <div className="flex items-center gap-1">
                <input
                  autoFocus value={name} maxLength={40}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => (e.key === "Enter" ? save() : e.key === "Escape" && (setName(p.name), setEditing(false)))}
                  className="h-8 min-w-0 flex-1 rounded-lg bg-bg-2 px-2 text-sm ring-1 ring-orange/50 outline-none"
                />
                <IconButton icon={Check} label="Salvar nome" onClick={save} />
                <IconButton icon={X} label="Cancelar" onClick={() => (setName(p.name), setEditing(false))} />
              </div>
            ) : (
              <h3 className="truncate text-[15px] font-semibold">{p.name}</h3>
            )}
          </div>
          {active && <StatusBadge tone="orange">Ativo</StatusBadge>}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <span className="flex items-center gap-2 rounded-[10px] bg-bg-2/60 px-3 py-2 text-text-2">
            <Icon icon={Sparkles} size="sm" className="text-purple" /> {p.rgb_zones} {p.rgb_zones === 1 ? "zona RGB" : "zonas RGB"}
          </span>
          <span className="flex items-center gap-2 rounded-[10px] bg-bg-2/60 px-3 py-2 text-text-2">
            <Icon icon={Fan} size="sm" className="text-cyan" /> {p.fans} {p.fans === 1 ? "ventoinha" : "ventoinhas"}
          </span>
        </div>

        <div className="mt-auto flex items-center gap-1">
          {active ? (
            <span className="flex items-center gap-1.5 text-xs text-orange"><Icon icon={CircleCheck} size="sm" /> Em uso</span>
          ) : (
            <Button size="sm" variant="primary" loading={busy === `act:${p.name}`} onClick={onActivate}>Ativar</Button>
          )}
          <span className="ml-auto flex items-center">
            {confirm ? (
              <>
                <span className="mr-2 text-xs text-red">Excluir?</span>
                <Button size="sm" variant="danger" onClick={onDelete} loading={busy === `del:${p.name}`}>Sim</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Não</Button>
              </>
            ) : (
              <>
                <IconButton icon={Pencil} label="Renomear" onClick={() => setEditing(true)} />
                <IconButton icon={Copy} label="Duplicar" onClick={onDuplicate} />
                <IconButton icon={Trash2} label={only ? "É preciso manter um perfil" : "Excluir"} disabled={only} onClick={() => setConfirm(true)} className="hover:text-red" />
              </>
            )}
          </span>
        </div>
      </div>
    </motion.div>
  );
}
