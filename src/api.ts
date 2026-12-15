// Typed wrappers around the Rust commands. When the UI runs in a plain
// browser (`npm run dev` without Tauri) a mock backend is used instead so
// the screens can still be developed and previewed.
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export type Effect = "off" | "static" | "pulse" | "flash" | "color_cycle";

export interface ZoneSetting {
  zone: number;
  effect: Effect;
  color: string; // #rrggbb
  brightness: number; // 0..100
  speed: number; // 1..10
}

export interface RgbDevice {
  id: string;
  vendor_id: number;
  product_id: number;
  name: string;
  driver: string;
  firmware: string | null;
  zones: { index: number; name: string; hidden: boolean }[];
}

export interface Conflict {
  id: string;
  title: string;
  fix: string;
}

export type SensorKind = "temperature" | "load" | "fan" | "voltage" | "memory";
export interface Sensor {
  id: string;
  label: string;
  kind: SensorKind;
  value: number;
  unit: string;
}

export interface Disk {
  name: string;
  mount: string;
  file_system: string;
  total: number;
  available: number;
  removable: boolean;
}

export interface SystemInfo {
  os: string;
  os_version: string;
  hostname: string;
  board_vendor: string | null;
  board_name: string | null;
  bios_version: string | null;
  cpu: string;
  cpu_cores: number;
  memory_total: number;
  disks: Disk[];
}

export interface CurvePoint {
  temp: number;
  duty: number;
}
export type FanMode =
  | { mode: "auto" }
  | { mode: "fixed"; duty: number }
  | { mode: "curve"; sensor: string; curve: { points: CurvePoint[] } };

export interface FanInfo {
  id: string;
  label: string;
  rpm: number | null;
  duty: number | null;
  controllable: boolean;
}
export interface FanState {
  backend: string;
  limitation: string | null;
  fans: FanInfo[];
  modes: Record<string, FanMode>;
}

export interface AppPrefs {
  autostart: boolean;
  close_to_tray: boolean;
  start_minimized: boolean;
}

export interface SettingsView {
  dry_run: boolean;
  config_path: string;
  app: AppPrefs;
}

export interface ProfileSummary {
  name: string;
  rgb_zones: number;
  fans: number;
}
export interface ProfilesView {
  active: string;
  profiles: ProfileSummary[];
}

export type GpuVendor = "amd" | "nvidia" | "intel" | "other";
/** One reading of one graphics card; fields the card does not report are null. */
export interface GpuStatus {
  id: string;
  name: string;
  vendor: GpuVendor;
  backend: string;
  driver: string | null;
  temp_core: number | null;
  temp_hotspot: number | null;
  temp_mem: number | null;
  load_core: number | null;
  load_mem: number | null;
  clock_core_mhz: number | null;
  clock_mem_mhz: number | null;
  vram_used_mb: number | null;
  vram_total_mb: number | null;
  power_w: number | null;
  power_limit_w: number | null;
  voltage_mv: number | null;
  fan_rpm: number | null;
  fan_pct: number | null;
  pcie_lanes: number | null;
  throttle: string[];
}
export type GpuEventKind = "reset" | "error" | "warning" | "hardware";
export interface GpuEvent {
  time: string;
  kind: GpuEventKind;
  source: string;
  message: string;
}
export interface GpuErrors {
  available: boolean;
  source: string;
  window_days: number;
  resets: number;
  errors: number;
  warnings: number;
  hardware: number;
  hang_dumps: number;
  events: GpuEvent[];
}

const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (inTauri) return invoke<T>(cmd, args);
  return mock(cmd, args) as T;
}

export const api = {
  systemInfo: () => call<SystemInfo>("system_info"),
  sensors: () => call<Sensor[]>("sensors"),
  gpus: () => call<GpuStatus[]>("gpus"),
  /** Reads the system log: a second or so. */
  gpuErrors: () => call<GpuErrors>("gpu_errors"),
  rgbDevices: () => call<RgbDevice[]>("rgb_devices"),
  rgbSaved: (d: RgbDevice) =>
    call<ZoneSetting[]>("rgb_saved", { vendorId: d.vendor_id, productId: d.product_id }),
  rgbApply: (device: RgbDevice, zones: ZoneSetting[]) =>
    call<string[]>("rgb_apply", { device, zones }),
  rgbZoneUpdate: (d: RgbDevice, zone: number, patch: { name?: string; hidden?: boolean }) =>
    call<void>("rgb_zone_update", {
      vendorId: d.vendor_id, productId: d.product_id, zone,
      name: patch.name ?? null, hidden: patch.hidden ?? null,
    }),
  rgbConflicts: () => call<Conflict[]>("rgb_conflicts"),
  fans: () => call<FanState>("fans"),
  fanSetMode: (id: string, mode: FanMode) => call<void>("fan_set_mode", { id, mode }),
  getSettings: () => call<SettingsView>("get_settings"),
  setDryRun: (value: boolean) => call<void>("set_dry_run", { value }),
  setAppPrefs: (prefs: AppPrefs) => call<AppPrefs>("set_app_prefs", { prefs }),
  profiles: () => call<ProfilesView>("profiles_list"),
  profileCreate: (name: string, copyFrom?: string) =>
    call<ProfilesView>("profile_create", { name, copyFrom: copyFrom ?? null }),
  profileRename: (old: string, name: string) => call<ProfilesView>("profile_rename", { old, new: name }),
  profileDelete: (name: string) => call<ProfilesView>("profile_delete", { name }),
  /** Returns the problems found while applying (empty = all applied). */
  profileActivate: (name: string) => call<string[]>("profile_activate", { name }),
};

function onEvent<T>(event: string, cb: (v: T) => void): () => void {
  if (inTauri) {
    let un: UnlistenFn | undefined;
    let cancelled = false;
    listen<T>(event, (e) => cb(e.payload)).then((u) => {
      if (cancelled) u();
      else un = u;
    });
    return () => {
      cancelled = true;
      un?.();
    };
  }
  const t = setInterval(() => cb(mock(event) as T), 1500);
  return () => clearInterval(t);
}

export const onSensors = (cb: (s: Sensor[]) => void) => onEvent("sensors", cb);
export const onGpus = (cb: (g: GpuStatus[]) => void) => onEvent("gpus", cb);

export const isMock = !inTauri;
/**
 * Browser demo used for the README pictures (`?shot&page=gpu`): no demo badge,
 * the package version, a clean system (no RGB conflict, no driver errors).
 */
export const isShot = isMock && typeof location !== "undefined" && new URLSearchParams(location.search).has("shot");

// ------------------------------------------------------------------ mock

let mockDry = false;
let mockPrefs: AppPrefs = { autostart: true, close_to_tray: true, start_minimized: false };
const mockProfiles: ProfilesView = {
  active: "Default",
  profiles: [{ name: "Default", rgb_zones: 1, fans: 0 }],
};
const mockProfileOp = (fn: () => void): ProfilesView => {
  fn();
  return structuredClone(mockProfiles);
};
const mockZones: Record<number, { name?: string; hidden?: boolean }> = {};
const mockModes: Record<string, FanMode> = isShot
  ? {
      "hwmon2/pwm1": { mode: "curve", sensor: "temp/cpu_package", curve: { points: [
        { temp: 30, duty: 30 }, { temp: 50, duty: 45 }, { temp: 65, duty: 65 }, { temp: 75, duty: 85 }, { temp: 85, duty: 100 },
      ] } },
      "hwmon2/pwm2": { mode: "curve", sensor: "gpu/amd0/temp_hotspot", curve: { points: [
        { temp: 40, duty: 30 }, { temp: 60, duty: 40 }, { temp: 75, duty: 60 }, { temp: 90, duty: 100 },
      ] } },
    }
  : {};

const jitter = (v: number, d: number) => Math.round((v + (Math.random() - 0.5) * d) * 10) / 10;

function mockGpu(): GpuStatus[] {
  const load = jitter(38, 25);
  return [{
    id: "amd0", name: "AMD Radeon RX 9060 XT", vendor: "amd", backend: "ADL", driver: "Adrenalin 26.11.2",
    temp_core: jitter(52 + load / 5, 1), temp_hotspot: jitter(58 + load / 4, 1), temp_mem: jitter(50, 1),
    load_core: load, load_mem: jitter(load / 3, 2),
    clock_core_mhz: Math.round(500 + load * 25), clock_mem_mhz: load > 20 ? 2518 : 1536,
    vram_used_mb: 4210, vram_total_mb: 16304,
    power_w: Math.round(21 + load * 1.4), power_limit_w: null, voltage_mv: Math.round(705 + load * 3),
    fan_rpm: load > 30 ? Math.round(900 + load * 12) : 0, fan_pct: load > 30 ? Math.round(load / 2) : 0,
    pcie_lanes: 16, throttle: [],
  }];
}

function mock(cmd: string, args?: Record<string, unknown>): unknown {
  switch (cmd) {
    case "system_info":
      return {
        os: "Windows", os_version: isShot ? "Windows 11 Pro" : "Windows 11 Pro (demo)", hostname: isShot ? "PC" : "demo",
        board_vendor: "Gigabyte Technology Co., Ltd.", board_name: "B760M GAMING WIFI",
        bios_version: "F14", cpu: "Intel(R) Core(TM) i5-14600K", cpu_cores: 20,
        memory_total: 42704281600,
        disks: [
          { name: "Windows", mount: "C:\\", file_system: "NTFS", total: 1e12, available: 4.1e11, removable: false },
          { name: "Dados", mount: "D:\\", file_system: "NTFS", total: 2e12, available: 1.5e12, removable: false },
        ],
      } satisfies SystemInfo;
    case "sensors":
      return [
        { id: "cpu/load", label: "CPU load", kind: "load", value: jitter(18, 10), unit: "%" },
        { id: "mem/used", label: "Memory used", kind: "memory", value: jitter(53, 1), unit: "%" },
        { id: "temp/cpu_package", label: "CPU Package", kind: "temperature", value: jitter(46, 4), unit: "°C" },
        { id: "temp/nvme", label: "NVMe", kind: "temperature", value: jitter(38, 1), unit: "°C" },
        { id: "it8689e/temp1", label: "Placa: sistema (ambiente)", kind: "temperature", value: jitter(29, 1), unit: "°C" },
        { id: "it8689e/temp3", label: "Placa: soquete da CPU", kind: "temperature", value: jitter(55, 2), unit: "°C" },
        { id: "it8689e/temp5", label: "Placa: VRM (MOSFETs)", kind: "temperature", value: jitter(42, 1), unit: "°C" },
        { id: "hwmon2/fan1", label: "CPU_FAN", kind: "fan", value: jitter(1150, 40), unit: "RPM" },
        { id: "hwmon2/fan2", label: "SYS_FAN1", kind: "fan", value: jitter(820, 30), unit: "RPM" },
        ...mockGpu().flatMap((g): Sensor[] => [
          { id: `gpu/${g.id}/temp_core`, label: "GPU RX 9060 XT: núcleo", kind: "temperature", value: g.temp_core!, unit: "°C" },
          { id: `gpu/${g.id}/temp_hotspot`, label: "GPU RX 9060 XT: hotspot", kind: "temperature", value: g.temp_hotspot!, unit: "°C" },
          { id: `gpu/${g.id}/temp_mem`, label: "GPU RX 9060 XT: memória", kind: "temperature", value: g.temp_mem!, unit: "°C" },
          { id: `gpu/${g.id}/load`, label: "GPU RX 9060 XT: uso", kind: "load", value: g.load_core!, unit: "%" },
        ]),
      ] satisfies Sensor[];
    case "gpus":
      return mockGpu();
    case "gpu_errors":
      if (isShot) {
        return {
          available: true, source: "Log de eventos do Windows (Sistema)", window_days: 30,
          resets: 0, errors: 0, warnings: 0, hardware: 0, hang_dumps: 0, events: [],
        } satisfies GpuErrors;
      }
      return {
        available: true, source: "Log de eventos do Windows (demonstração)", window_days: 30,
        resets: 1, errors: 0, warnings: 0, hardware: 0, hang_dumps: 1,
        events: [{
          time: new Date(Date.now() - 3 * 86_400_000).toISOString(), kind: "reset", source: "Display",
          message: "O driver de vídeo amdkmdag parou de responder e foi recuperado com êxito.",
        }],
      } satisfies GpuErrors;
    case "rgb_devices":
      return [{
        id: "mock", vendor_id: 0x048d, product_id: 0x5702, name: "Motherboard RGB (ITE 5702)",
        driver: "fusion2-usb", firmware: null,
        zones: Array.from({ length: 8 }, (_, i) => ({
          index: i,
          name: mockZones[i]?.name ?? (i === 5 ? "LEDs da placa" : `Zona ${i + 1}`),
          hidden: mockZones[i]?.hidden ?? i !== 5,
        })),
      }] satisfies RgbDevice[];
    case "rgb_zone_update": {
      const z = (mockZones[args!.zone as number] ??= {});
      if (args!.name != null) z.name = args!.name as string;
      if (args!.hidden != null) z.hidden = args!.hidden as boolean;
      return undefined;
    }
    case "rgb_conflicts":
      if (isShot) return [];
      return [{
        id: "dynamic_lighting",
        title: "Iluminação Dinâmica do Windows está ligada",
        fix: "Em Configurações > Personalização > Iluminação dinâmica, desligue \"Usar Iluminação Dinâmica nos meus dispositivos\".",
      }] satisfies Conflict[];
    case "rgb_saved":
      return [{ zone: 5, effect: "pulse", color: "#ff7626", brightness: 85, speed: 5 }] satisfies ZoneSetting[];
    case "rgb_apply": {
      const zones = (args?.zones ?? []) as ZoneSetting[];
      return ["-> CC 60", ...zones.map((z) => `-> CC ${(0x20 + z.zone).toString(16).toUpperCase()} …`), "-> CC 28 FF"];
    }
    case "fans":
      return {
        backend: "hwmon", limitation: null, modes: mockModes,
        fans: [
          { id: "hwmon2/pwm1", label: "CPU_FAN", rpm: 1150, duty: 45, controllable: true },
          { id: "hwmon2/pwm2", label: "SYS_FAN1", rpm: 820, duty: 35, controllable: true },
        ],
      } satisfies FanState;
    case "fan_set_mode":
      mockModes[args!.id as string] = args!.mode as FanMode;
      return undefined;
    case "get_settings":
      return { dry_run: mockDry, config_path: "(demo)", app: mockPrefs } satisfies SettingsView;
    case "set_app_prefs":
      mockPrefs = args!.prefs as AppPrefs;
      return mockPrefs;
    case "profiles_list":
      return structuredClone(mockProfiles);
    case "profile_create":
      return mockProfileOp(() => {
        const name = String(args!.name).trim();
        if (!name || mockProfiles.profiles.some((p) => p.name === name)) throw new Error("nome inválido ou repetido");
        const src = mockProfiles.profiles.find((p) => p.name === args!.copyFrom);
        mockProfiles.profiles.push({ name, rgb_zones: src?.rgb_zones ?? 0, fans: src?.fans ?? 0 });
      });
    case "profile_rename":
      return mockProfileOp(() => {
        const p = mockProfiles.profiles.find((x) => x.name === args!.old)!;
        if (mockProfiles.active === p.name) mockProfiles.active = String(args!.new);
        p.name = String(args!.new);
      });
    case "profile_delete":
      return mockProfileOp(() => {
        if (mockProfiles.profiles.length <= 1) throw new Error("é preciso manter pelo menos um perfil");
        mockProfiles.profiles = mockProfiles.profiles.filter((x) => x.name !== args!.name);
        if (mockProfiles.active === args!.name) mockProfiles.active = mockProfiles.profiles[0].name;
      });
    case "profile_activate":
      mockProfiles.active = String(args!.name);
      return [];
    case "set_dry_run":
      mockDry = args!.value as boolean;
      return undefined;
  }
  throw new Error(`mock: unknown command ${cmd}`);
}
