import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { IconTile, type Accent } from "./Icon";

interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  accent?: Accent;
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children?: ReactNode;
}

/** Base surface for every panel (DashboardCard in the design spec). */
export function Card({ title, subtitle, icon, accent = "orange", action, className = "", bodyClassName = "", children }: CardProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={`group relative flex min-w-0 flex-col rounded-[var(--radius-card)] border border-line/70 bg-gradient-to-b from-card to-[#0e1622] shadow-[var(--shadow-card)] transition-colors duration-200 hover:border-line ${className}`}
    >
      {(title || action) && (
        <header className="flex items-center gap-3 px-5 pt-4">
          {icon && <IconTile icon={icon} tone={accent} />}
          <div className="min-w-0 flex-1">
            {title && <h2 className="truncate text-[15px] font-semibold tracking-tight text-text">{title}</h2>}
            {subtitle && <p className="truncate text-xs text-text-3">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={`flex min-h-0 flex-1 flex-col px-5 pt-3 pb-5 ${bodyClassName}`}>{children}</div>
    </motion.section>
  );
}
