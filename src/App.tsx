import { useEffect, useState } from "react";
import { api, isMock, onSensors, type Sensor } from "./api";
import Dashboard from "./pages/Dashboard";
import Lighting from "./pages/Lighting";
import Fans from "./pages/Fans";
import SettingsPage from "./pages/Settings";
import UpdateBanner from "./UpdateBanner";

const PAGES = [
  { id: "dashboard", label: "Painel" },
  { id: "lighting", label: "Iluminação" },
  { id: "fans", label: "Ventoinhas" },
  { id: "settings", label: "Configurações" },
] as const;
type PageId = (typeof PAGES)[number]["id"];

export default function App() {
  const [page, setPage] = useState<PageId>("dashboard");
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const [dryRun, setDryRun] = useState(true);

  useEffect(() => {
    api.sensors().then(setSensors);
    api.getSettings().then((s) => setDryRun(s.dry_run));
    return onSensors(setSensors);
  }, []);

  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand">
          <span className="brand-mark" />
          Control Center
        </div>
        {PAGES.map((p) => (
          <button
            key={p.id}
            className={`nav-item ${page === p.id ? "active" : ""}`}
            onClick={() => setPage(p.id)}
          >
            {p.label}
          </button>
        ))}
        <div className="sidebar-foot">
          {dryRun && (
            <button className="pill warn" onClick={() => setPage("settings")}>
              Modo simulação
            </button>
          )}
          {isMock && <span className="pill">Demo (navegador)</span>}
        </div>
      </nav>
      <main className="content">
        <UpdateBanner />
        {page === "dashboard" && <Dashboard sensors={sensors} />}
        {page === "lighting" && <Lighting dryRun={dryRun} />}
        {page === "fans" && <Fans sensors={sensors} />}
        {page === "settings" && <SettingsPage dryRun={dryRun} onDryRun={setDryRun} />}
      </main>
    </div>
  );
}
