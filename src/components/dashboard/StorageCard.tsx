import { HardDrive } from "lucide-react";
import { motion } from "motion/react";
import { fmtBytes } from "../../lib/format";
import { useTelemetry } from "../../store/telemetry";
import { Card } from "../ui/Card";
import { EmptyState, LoadingState } from "../ui/Feedback";

export function StorageCard() {
  const info = useTelemetry((s) => s.info);
  const disks = info?.disks ?? [];
  return (
    <Card title="Armazenamento" subtitle={info ? `${disks.length} volumes` : undefined} icon={HardDrive} accent="purple">
      {!info ? (
        <LoadingState rows={4} />
      ) : disks.length === 0 ? (
        <EmptyState icon={HardDrive} title="Nenhum volume encontrado" />
      ) : (
        <div className="grid max-h-[300px] gap-4 overflow-y-auto pr-1">
          {disks.map((d) => {
            const used = d.total - d.available;
            const pct = d.total ? (used / d.total) * 100 : 0;
            const bar = pct > 90 ? "from-orange to-red" : pct > 75 ? "from-yellow to-orange" : "from-purple to-blue";
            return (
              <div key={d.mount} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="min-w-0 truncate">
                    <span className="font-semibold">{d.mount}</span>{" "}
                    <span className="text-text-3">{d.name || d.file_system}</span>
                  </span>
                  <span className="shrink-0 text-xs text-text-2 tabular-nums">
                    {fmtBytes(used)} / {fmtBytes(d.total)}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-line-soft">
                  <motion.div
                    className={`h-full rounded-full bg-gradient-to-r ${bar}`}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                  />
                </div>
                <div className="text-right text-[11px] text-text-3 tabular-nums">{pct.toFixed(0)}% usado</div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
