import { Palette } from "lucide-react";
import { useEffect, useState } from "react";
import { Icon } from "../ui/Icon";
import { SWATCHES } from "./effects";

const HEX = /^#[0-9a-f]{6}$/i;

/** Native colour wheel + quick swatches + hex field, kept in sync. */
export function RGBColorPicker({ value, onChange, disabled }: { value: string; onChange: (c: string) => void; disabled?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    setText(value);
  }, [value]);
  const commit = (t: string) => {
    const v = t.startsWith("#") ? t : `#${t}`;
    if (HEX.test(v)) onChange(v.toLowerCase());
    else setText(value);
  };
  return (
    <div className={`space-y-3 ${disabled ? "pointer-events-none opacity-40" : ""}`}>
      <div className="flex items-center gap-3">
        <label className="relative size-11 shrink-0 cursor-pointer overflow-hidden rounded-[12px] ring-1 ring-white/15" style={{ background: value, boxShadow: `0 0 22px -6px ${value}` }}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Escolher cor" />
          <Icon icon={Palette} size="sm" className="absolute right-1 bottom-1 text-black/60 mix-blend-luminosity" />
        </label>
        <div className="flex h-10 flex-1 items-center rounded-[10px] bg-bg-2 px-3 ring-1 ring-line-soft focus-within:ring-orange/50">
          <span className="text-text-3">#</span>
          <input
            value={text.replace("#", "").toUpperCase()}
            maxLength={6}
            spellCheck={false}
            aria-label="Cor em hexadecimal"
            className="w-full bg-transparent px-1 font-mono text-sm tracking-wider outline-none"
            onChange={(e) => setText(`#${e.target.value}`)}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && commit((e.target as HTMLInputElement).value)}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2.5">
        {SWATCHES.map((c) => (
          <button
            key={c}
            aria-label={c}
            onClick={() => onChange(c)}
            className={`size-7 rounded-full ring-2 ring-offset-2 ring-offset-card transition-transform hover:scale-110 ${value.toLowerCase() === c ? "ring-white" : "ring-transparent"}`}
            style={{ background: c, boxShadow: `0 0 12px -3px ${c}` }}
          />
        ))}
      </div>
    </div>
  );
}
