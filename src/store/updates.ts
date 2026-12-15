// Update state shared by the update dialog, the settings card and the
// "what's new" dialog. Checks at start-up and every 6 hours while the app
// runs (it usually lives in the tray for days).
import { create } from "zustand";
import { isMock } from "../api";
import { latestVersion } from "../lib/changelog";
import { errorText } from "../lib/format";
import { currentVersion, findUpdate, type PendingUpdate, type Progress } from "../updater";

const SKIP_KEY = "cc.update.skip";
const SEEN_KEY = "cc.whatsnew.seen";
const EVERY_MS = 6 * 60 * 60_000;

type Phase = "idle" | "checking" | "none" | "found" | "installing" | "error";

interface Updates {
  version: string;
  phase: Phase;
  update: PendingUpdate | null;
  progress: Progress | null;
  error: string | null;
  checkedAt: number | null;
  dialogOpen: boolean;
  /** Version whose notes the "what's new" dialog shows, or null when closed. */
  whatsNew: string | null;
  closeDialog: () => void;
  skip: () => void;
  openWhatsNew: () => void;
  closeWhatsNew: () => void;
}

export const useUpdates = create<Updates>((set, get) => ({
  version: "",
  phase: "idle",
  update: null,
  progress: null,
  error: null,
  checkedAt: null,
  dialogOpen: false,
  whatsNew: null,
  closeDialog: () => set({ dialogOpen: false }),
  skip: () => {
    const u = get().update;
    if (u) localStorage.setItem(SKIP_KEY, u.version);
    set({ dialogOpen: false });
  },
  // The browser demo has no real version: show the newest notes.
  openWhatsNew: () => set({ whatsNew: get().version.includes("demo") ? latestVersion() : get().version }),
  closeWhatsNew: () => set({ whatsNew: null }),
}));

/**
 * Looks for a new version. `manual` (the "Procurar" button) always opens the
 * dialog when one exists, even a version the user chose to skip.
 */
export async function checkForUpdates(manual = false) {
  const st = useUpdates.getState();
  if (st.phase === "checking" || st.phase === "installing") return;
  useUpdates.setState({ phase: "checking", error: null });
  try {
    const update = await findUpdate();
    const skipped = update && localStorage.getItem(SKIP_KEY) === update.version;
    useUpdates.setState({
      update,
      phase: update ? "found" : "none",
      checkedAt: Date.now(),
      dialogOpen: !!update && (manual || !skipped),
    });
  } catch (e) {
    console.warn("update check failed", e);
    useUpdates.setState({ phase: "error", error: errorText(e), checkedAt: Date.now() });
  }
}

export async function installPending() {
  const u = useUpdates.getState().update;
  if (!u) return;
  useUpdates.setState({ phase: "installing", progress: null, error: null, dialogOpen: true });
  try {
    await u.install((progress) => useUpdates.setState({ progress }));
  } catch (e) {
    useUpdates.setState({ phase: "found", error: errorText(e), progress: null });
  }
}

let started = false;
export function startUpdates() {
  if (started) return;
  started = true;
  currentVersion()
    .then((version) => {
      useUpdates.setState({ version });
      // First run of a version (usually right after an update): show what changed in it.
      // Versions before 0.2.4 never stored this key, so a missing key also counts.
      if (localStorage.getItem(SEEN_KEY) !== version && !isMock) useUpdates.setState({ whatsNew: version });
      localStorage.setItem(SEEN_KEY, version);
    })
    .catch(() => undefined);
  // Let the window settle before the first network call.
  setTimeout(() => checkForUpdates(), 4000);
  setInterval(() => checkForUpdates(), EVERY_MS);
}
