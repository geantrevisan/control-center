import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { api, isMock } from "./api";
import { AppSidebar, PAGES, type PageId } from "./components/layout/AppSidebar";
import { Toaster } from "./components/ui/Feedback";
import Dashboard from "./pages/Dashboard";
import Fans from "./pages/Fans";
import GpuPage from "./pages/Gpu";
import Lighting from "./pages/Lighting";
import Profiles from "./pages/Profiles";
import SettingsPage from "./pages/Settings";
import { startTelemetry } from "./store/telemetry";
import { UpdateDialog, WhatsNewDialog } from "./UpdateDialogs";
import { startUpdates } from "./store/updates";

/** Browser demo only: `?page=gpu` opens that page (used for the README pictures). */
function initialPage(): PageId {
  const p = isMock ? new URLSearchParams(location.search).get("page") : null;
  return PAGES.some((x) => x.id === p) ? (p as PageId) : "dashboard";
}

export default function App() {
  const [page, setPage] = useState<PageId>(initialPage);
  const [dryRun, setDryRun] = useState(false);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    main.current?.scrollTo({ top: 0 });
  }, [page]);

  useEffect(() => {
    startTelemetry();
    startUpdates();
    api.getSettings().then((s) => setDryRun(s.dry_run)).catch(() => undefined);
  }, []);

  return (
    <div className="flex h-full bg-[radial-gradient(1200px_600px_at_85%_-10%,rgb(255_118_38/0.06),transparent),radial-gradient(900px_500px_at_30%_110%,rgb(0_184_255/0.05),transparent)]">
      <AppSidebar page={page} onPage={setPage} dryRun={dryRun} />
      <main ref={main} className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1680px] px-7 py-7 2xl:px-9">
          <AnimatePresence mode="wait">
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              {page === "dashboard" && <Dashboard onOpenLighting={() => setPage("lighting")} onOpenGpu={() => setPage("gpu")} />}
              {page === "gpu" && <GpuPage />}
              {page === "lighting" && <Lighting dryRun={dryRun} />}
              {page === "fans" && <Fans />}
              {page === "profiles" && <Profiles />}
              {page === "settings" && <SettingsPage dryRun={dryRun} onDryRun={setDryRun} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <Toaster />
      <UpdateDialog />
      <WhatsNewDialog />
    </div>
  );
}
