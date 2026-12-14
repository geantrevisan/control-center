import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Icon } from "./Icon";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary:
    "bg-gradient-to-b from-orange-2 to-orange text-[#160b03] font-semibold shadow-[0_6px_20px_-8px_rgb(255_118_38/0.8)] hover:brightness-110",
  secondary: "bg-card-2 text-text ring-1 ring-line hover:bg-[#1a2536] hover:ring-[#33445e]",
  ghost: "text-text-2 hover:bg-white/5 hover:text-text",
  danger: "bg-red/10 text-red ring-1 ring-red/30 hover:bg-red/20",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: LucideIcon;
  loading?: boolean;
  size?: "sm" | "md";
}

export function Button({ variant = "secondary", icon, loading, size = "md", className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-[var(--radius-ctl)] transition-all duration-150 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100 ${
        size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm"
      } ${VARIANTS[variant]} ${className}`}
    >
      {icon && <Icon icon={icon} size="sm" className={loading ? "animate-spin" : ""} />}
      {children}
    </button>
  );
}

export function IconButton({ icon, label, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={`grid size-8 place-items-center rounded-lg text-text-2 transition-colors hover:bg-white/6 hover:text-text disabled:opacity-40 ${className}`}
    >
      <Icon icon={icon} size="sm" />
    </button>
  );
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40 ${
        checked ? "bg-orange shadow-[0_0_14px_-2px_rgb(255_118_38/0.7)]" : "bg-[#223047]"
      }`}
    >
      <span
        className={`absolute top-1 left-1 size-4 rounded-full bg-white shadow transition-transform duration-200 ${checked ? "translate-x-5" : ""}`}
      />
    </button>
  );
}

export function Segmented<T extends string>({
  value, options, onChange, disabled,
}: {
  value: T;
  options: { id: T; label: ReactNode; icon?: LucideIcon }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 self-start rounded-[12px] bg-bg-2 p-1 ring-1 ring-line-soft">
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            disabled={disabled}
            onClick={() => onChange(o.id)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[9px] px-3 text-xs font-medium transition-all duration-150 disabled:opacity-40 ${
              active ? "bg-card-2 text-orange shadow-[inset_0_0_0_1px_rgb(255_118_38/0.45)]" : "text-text-2 hover:text-text"
            }`}
          >
            {o.icon && <Icon icon={o.icon} size="xs" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({
  value, min = 0, max = 100, onChange, onCommit, disabled, from, to, label,
}: {
  value: number; min?: number; max?: number; onChange: (v: number) => void; onCommit?: (v: number) => void;
  disabled?: boolean; from?: string; to?: string; label: string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range" aria-label={label} className="cc-range" min={min} max={max} value={value} disabled={disabled}
      style={{ ["--fill" as string]: `${fill}%`, ["--range-a" as string]: from, ["--range-b" as string]: to }}
      onChange={(e) => onChange(+e.target.value)}
      onPointerUp={() => onCommit?.(value)}
      onKeyUp={() => onCommit?.(value)}
    />
  );
}

export function Field({ label, value, children }: { label: ReactNode; value?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium tracking-wide text-text-2 uppercase">{label}</span>
        {value != null && <span className="font-semibold text-text tabular-nums">{value}</span>}
      </div>
      {children}
    </div>
  );
}
