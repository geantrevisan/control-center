// Automatic updates: the installed app checks the latest GitHub release
// (latest.json), verifies the signature and installs the new version.
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { isMock } from "./api";

export type { Update };

export async function currentVersion(): Promise<string> {
  return isMock ? "0.0.0-demo" : getVersion();
}

/** Returns the pending update, or null when up to date (or in the browser demo). */
export async function findUpdate(): Promise<Update | null> {
  if (isMock) return null;
  return check();
}

/** Download, install and restart. `onProgress` gets 0..1 when the size is known. */
export async function installUpdate(update: Update, onProgress?: (p: number | null) => void) {
  let total = 0;
  let done = 0;
  await update.downloadAndInstall((ev) => {
    if (ev.event === "Started") total = ev.data.contentLength ?? 0;
    if (ev.event === "Progress") {
      done += ev.data.chunkLength;
      onProgress?.(total ? done / total : null);
    }
  });
  await relaunch();
}
