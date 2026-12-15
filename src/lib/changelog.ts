// CHANGELOG.md is bundled into the app, so "what's new" works offline.
import raw from "../../CHANGELOG.md?raw";

const text = raw.replace(/\r/g, "").replace(/<!--[\s\S]*?-->/g, "");

/** The notes of one version ("0.2.4"), without its heading; "" when absent. */
export function notesFor(version: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l === `## ${version}` || l.startsWith(`## ${version} `));
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim();
}

/** Release text from GitHub: drop the download footer the CI appends after "---". */
export function releaseNotes(body: string | undefined | null): string {
  return (body ?? "").replace(/\r/g, "").split(/\n-{3,}\s*\n/)[0].trim();
}

/** Newest version in the changelog ("0.2.4"). */
export function latestVersion(): string | null {
  const m = text.match(/^## (\d+\.\d+\.\d+)/m);
  return m ? m[1] : null;
}
