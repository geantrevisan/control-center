import { X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, type ReactNode } from "react";
import { IconButton } from "./Controls";
import { IconTile, type Accent } from "./Icon";

interface ModalProps {
  open: boolean;
  onClose?: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  accent?: Accent;
  footer?: ReactNode;
  children: ReactNode;
}

/** Centered dialog over a dimmed backdrop. Esc / backdrop close when `onClose` is given. */
export function Modal({ open, onClose, title, subtitle, icon, accent = "orange", footer, children }: ModalProps) {
  useEffect(() => {
    if (!open || !onClose) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-[#03060b]/70 p-6 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            className="flex max-h-[85vh] w-full max-w-[560px] flex-col rounded-[18px] border border-line bg-gradient-to-b from-card to-[#0e1622] shadow-[0_30px_80px_-20px_rgb(0_0_0/0.8)]"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <div className="flex items-start gap-3 border-b border-line-soft px-6 py-5">
              {icon && <IconTile icon={icon} tone={accent} />}
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-semibold">{title}</h2>
                {subtitle && <p className="mt-0.5 text-[13px] text-text-3">{subtitle}</p>}
              </div>
              {onClose && <IconButton icon={X} label="Fechar" onClick={onClose} />}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-soft px-6 py-4">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
