// Automatic updates: the installed app checks the latest GitHub release
// (latest.json), verifies the package signature and installs the new version.
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";
import { isMock, isShot } from "./api";
import { releaseNotes } from "./lib/changelog";

export interface Progress {
  done: number;
  /** Bytes, when the server says. */
  total: number | null;
}

export interface PendingUpdate {
  version: string;
  currentVersion: string;
  /** Release notes (the CHANGELOG section of that version). */
  notes: string;
  date: string | null;
  /** Download, verify, install and restart. */
  install: (onProgress: (p: Progress) => void) => Promise<void>;
}

/** Browser demo: `?demo-update` pretends a new version exists, to preview the dialog. */
const demoUpdate = isMock && typeof location !== "undefined" && new URLSearchParams(location.search).has("demo-update");

export async function currentVersion(): Promise<string> {
  if (isShot) return __APP_VERSION__;
  return isMock ? "0.0.0-demo" : getVersion();
}

/** The pending update, or null when up to date (or in the browser demo). */
export async function findUpdate(): Promise<PendingUpdate | null> {
  if (demoUpdate) {
    return {
      version: "9.9.9",
      currentVersion: "0.0.0-demo",
      notes: "- **Exemplo:** novidade da versão.\n- Outra mudança com uma linha mais longa para ver a quebra de texto no diálogo.",
      date: new Date().toISOString(),
      install: async (on) => {
        const total = 8 * 1024 * 1024;
        for (let done = 0; done <= total; done += total / 20) {
          on({ done, total });
          await new Promise((r) => setTimeout(r, 120));
        }
        throw new Error("demonstração: nada foi instalado");
      },
    };
  }
  if (isMock) return null;
  const u = await check();
  if (!u) return null;
  return {
    version: u.version,
    currentVersion: u.currentVersion,
    notes: releaseNotes(u.body),
    date: u.date ?? null,
    install: async (onProgress) => {
      let total: number | null = null;
      let done = 0;
      await u.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? null;
        if (ev.event === "Progress") {
          done += ev.data.chunkLength;
          onProgress({ done, total });
        }
      });
      await relaunch();
    },
  };
}
