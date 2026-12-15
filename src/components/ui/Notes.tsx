import { Fragment, type ReactNode } from "react";

/** `**bold**` inside a line. */
function inline(s: string): ReactNode {
  return s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-text">{part.slice(2, -2)}</strong>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/**
 * Renders the changelog's small Markdown subset: "- " bullets (with indented
 * continuation lines), paragraphs and **bold**. Anything else shows as text.
 */
export function Notes({ text }: { text: string }) {
  const blocks: { bullet: boolean; text: string }[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      blocks.push({ bullet: false, text: "" });
    } else if (/^[-*] /.test(line)) {
      blocks.push({ bullet: true, text: line.slice(2).trim() });
    } else {
      const last = blocks[blocks.length - 1];
      if (last && last.text) last.text += ` ${line.trim()}`;
      else blocks.push({ bullet: false, text: line.trim().replace(/^#+\s*/, "") });
    }
  }
  const items = blocks.filter((b) => b.text);
  if (!items.length) return <p className="text-sm text-text-3">Sem notas para esta versão.</p>;
  return (
    <ul className="space-y-2 text-[13px] leading-relaxed text-text-2">
      {items.map((b, i) =>
        b.bullet ? (
          <li key={i} className="flex gap-2.5">
            <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-orange" />
            <span>{inline(b.text)}</span>
          </li>
        ) : (
          <li key={i}>{inline(b.text)}</li>
        ),
      )}
    </ul>
  );
}
