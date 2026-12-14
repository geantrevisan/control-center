import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { CircleCheck, CircleX, Info, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { useToasts } from "../../store/toast";
import { Icon } from "./Icon";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-lg ${className}`} />;
}

/** Placeholder card body while data loads. */
export function LoadingState({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={`h-4 ${i % 2 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-white/4 text-text-3 ring-1 ring-white/8">
        <Icon icon={icon} size="lg" />
      </span>
      <p className="text-sm font-medium text-text-2">{title}</p>
      {children && <div className="max-w-sm text-xs leading-relaxed text-text-3">{children}</div>}
    </div>
  );
}

export function Banner({ tone = "info", title, children, action }: { tone?: "info" | "warn" | "error"; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const t = {
    info: { cls: "border-cyan/25 bg-cyan/6 text-cyan", icon: Info },
    warn: { cls: "border-yellow/25 bg-yellow/6 text-yellow", icon: TriangleAlert },
    error: { cls: "border-red/30 bg-red/7 text-red", icon: CircleX },
  }[tone];
  return (
    <div className={`flex items-start gap-3 rounded-[12px] border px-4 py-3 ${t.cls}`}>
      <Icon icon={t.icon} size="card" className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-medium">{title}</div>
        {children && <div className="mt-1 text-[13px] leading-relaxed text-text-2">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex w-[360px] flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => {
          const I = t.tone === "success" ? CircleCheck : t.tone === "error" ? CircleX : Info;
          const c = t.tone === "success" ? "text-green" : t.tone === "error" ? "text-red" : "text-cyan";
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, x: 24, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24 }}
              className="pointer-events-auto flex items-start gap-3 rounded-[12px] border border-line bg-card-2/95 px-4 py-3 shadow-2xl backdrop-blur"
            >
              <Icon icon={I} className={`mt-0.5 shrink-0 ${c}`} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.title}</p>
                {t.detail && <p className="mt-0.5 text-xs break-words text-text-2">{t.detail}</p>}
              </div>
              <button onClick={() => dismiss(t.id)} className="text-text-3 hover:text-text" aria-label="Fechar">
                <Icon icon={X} size="sm" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/** Small hover tooltip (CSS only). */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 -translate-x-1/2 rounded-md border border-line bg-[#0d1522] px-2 py-1 text-[11px] whitespace-nowrap text-text-2 opacity-0 shadow-xl transition-opacity duration-150 group-hover/tt:opacity-100">
        {text}
      </span>
    </span>
  );
}
