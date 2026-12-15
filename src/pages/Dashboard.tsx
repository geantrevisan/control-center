import { CpuCard, MemoryCard } from "../components/dashboard/MetricCards";
import { FanSummaryCard } from "../components/dashboard/FanSummaryCard";
import { GpuCard } from "../components/dashboard/GpuCard";
import { PerformanceChart } from "../components/dashboard/PerformanceChart";
import { RgbCard } from "../components/dashboard/RgbCard";
import { StorageCard } from "../components/dashboard/StorageCard";
import { SystemHealthCard } from "../components/dashboard/SystemHealthCard";
import { SystemHero } from "../components/dashboard/SystemHero";
import { TemperatureCard } from "../components/dashboard/TemperatureCard";
import { useFans } from "../hooks/useFans";
import { useRgbSummary } from "../hooks/useRgbSummary";

export default function Dashboard({ onOpenLighting, onOpenGpu }: { onOpenLighting: () => void; onOpenGpu: () => void }) {
  const fans = useFans();
  const rgb = useRgbSummary();
  return (
    <div className="space-y-5">
      <SystemHero />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 2xl:grid-cols-3">
        <CpuCard />
        <MemoryCard />
        <GpuCard onOpen={onOpenGpu} />
        <SystemHealthCard fans={fans.state} rgb={rgb.data} />
        <TemperatureCard />
        <FanSummaryCard state={fans.state} error={fans.error} />
        <div className="lg:col-span-2 [&>section]:h-full">
          <PerformanceChart />
        </div>
        <RgbCard data={rgb.data} error={rgb.error} onOpen={onOpenLighting} />
        <div className="[&>section]:h-full 2xl:col-span-3">
          <StorageCard />
        </div>
      </div>
    </div>
  );
}
