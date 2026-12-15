//! AMD on Windows: ADL (`atiadlxx.dll`, installed by the Adrenalin driver).
//!
//! Only read calls are used: `New_QueryPMLogData_Get` gives the same sensor
//! block the Adrenalin overlay shows (clocks, temperatures, activity, power).
//! Indices below are the `ADL_PMLOG_SENSORS` enum of the ADL SDK; checked on an
//! RX 9060 XT (RDNA4) on 2026-12-14.

use std::ffi::{c_char, c_int, c_void, CStr};

use libloading::{Library, Symbol};

use super::{limit, GpuSource, GpuStatus, GpuVendor};
use crate::{Error, Result};

const ADL_OK: c_int = 0;
const AMD_VENDOR: c_int = 1002;
const PMLOG_MAX: usize = 256;

mod pm {
    pub const CLK_GFX: usize = 1;
    pub const CLK_MEM: usize = 2;
    pub const TEMP_EDGE: usize = 8;
    pub const TEMP_MEM: usize = 9;
    pub const FAN_RPM: usize = 14;
    pub const FAN_PCT: usize = 15;
    pub const ACT_GFX: usize = 19;
    pub const ACT_MEM: usize = 20;
    pub const GFX_VOLTAGE: usize = 21;
    pub const ASIC_POWER: usize = 23;
    pub const TEMP_HOTSPOT: usize = 27;
    pub const BUS_LANES: usize = 41;
    pub const BOARD_POWER: usize = 73;
    /// `THROTTLER_*_PERCENTAGE`: how close the card is to each limit.
    pub const THROTTLE_TEMP: std::ops::RangeInclusive<usize> = 52..=63;
    pub const THROTTLE_TDC: std::ops::RangeInclusive<usize> = 64..=66;
    pub const THROTTLE_PPT: std::ops::RangeInclusive<usize> = 67..=70;
}

#[repr(C)]
struct AdapterInfo {
    size: c_int,
    adapter_index: c_int,
    udid: [c_char; 256],
    bus: c_int,
    device: c_int,
    function: c_int,
    vendor: c_int,
    adapter_name: [c_char; 256],
    display_name: [c_char; 256],
    present: c_int,
    exist: c_int,
    driver_path: [c_char; 256],
    driver_path_ext: [c_char; 256],
    pnp: [c_char; 256],
    os_display_index: c_int,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct SensorData {
    supported: c_int,
    value: c_int,
}

#[repr(C)]
struct PmLogOutput {
    size: c_int,
    sensors: [SensorData; PMLOG_MAX],
}

#[repr(C)]
struct VersionsX2 {
    driver: [c_char; 256],
    catalyst: [c_char; 256],
    crimson: [c_char; 256],
    web_link: [c_char; 256],
}

#[repr(C)]
struct MemoryInfo2 {
    size: i64,
    mem_type: [c_char; 256],
    bandwidth: i64,
    hyper_memory: i64,
    invisible: i64,
    visible: i64,
    vram_vendor: i64,
}

type Ctx = *mut c_void;
type Alloc = extern "system" fn(c_int) -> *mut c_void;

extern "C" {
    fn malloc(size: usize) -> *mut c_void;
}

/// ADL hands buffers it allocates back to the caller; none of the calls used
/// here do, but the callback is mandatory.
extern "system" fn adl_alloc(size: c_int) -> *mut c_void {
    unsafe { malloc(size.max(0) as usize) }
}

struct Card {
    index: c_int,
    name: String,
    vram_total_mb: Option<u64>,
}

pub struct Adl {
    lib: Library,
    ctx: Ctx,
    cards: Vec<Card>,
    driver: Option<String>,
}

fn cstr(b: &[c_char]) -> String {
    // SAFETY: the buffers come zeroed and ADL writes NUL-terminated strings.
    unsafe { CStr::from_ptr(b.as_ptr()) }.to_string_lossy().trim().to_string()
}

impl Adl {
    pub fn open() -> Result<Self> {
        // SAFETY: loading the vendor library; every symbol is checked below.
        let lib = unsafe { Library::new("atiadlxx.dll") }.map_err(|e| Error::NotFound(e.to_string()))?;
        let mut ctx: Ctx = std::ptr::null_mut();
        unsafe {
            let create: Symbol<unsafe extern "C" fn(Alloc, c_int, *mut Ctx) -> c_int> =
                lib.get(b"ADL2_Main_Control_Create\0").map_err(sym)?;
            if create(adl_alloc, 1, &mut ctx) != ADL_OK || ctx.is_null() {
                return Err(Error::NotFound("ADL não iniciou".into()));
            }
        }
        let mut adl = Self { lib, ctx, cards: Vec::new(), driver: None };
        adl.cards = adl.enumerate()?;
        adl.driver = adl.driver_version();
        Ok(adl)
    }

    fn enumerate(&self) -> Result<Vec<Card>> {
        unsafe {
            let count: Symbol<unsafe extern "C" fn(Ctx, *mut c_int) -> c_int> =
                self.lib.get(b"ADL2_Adapter_NumberOfAdapters_Get\0").map_err(sym)?;
            let mut n: c_int = 0;
            if count(self.ctx, &mut n) != ADL_OK || n <= 0 {
                return Ok(Vec::new());
            }
            let info: Symbol<unsafe extern "C" fn(Ctx, *mut AdapterInfo, c_int) -> c_int> =
                self.lib.get(b"ADL2_Adapter_AdapterInfo_Get\0").map_err(sym)?;
            let mut list: Vec<AdapterInfo> = (0..n).map(|_| std::mem::zeroed()).collect();
            let bytes = (std::mem::size_of::<AdapterInfo>() * list.len()) as c_int;
            if info(self.ctx, list.as_mut_ptr(), bytes) != ADL_OK {
                return Ok(Vec::new());
            }
            // One physical card shows up once per display output: keep the
            // first adapter of each PCI bus.
            let mut seen = Vec::new();
            let mut cards = Vec::new();
            for a in &list {
                if a.vendor != AMD_VENDOR || seen.contains(&a.bus) {
                    continue;
                }
                seen.push(a.bus);
                cards.push(Card {
                    index: a.adapter_index,
                    name: cstr(&a.adapter_name),
                    vram_total_mb: self.vram_total(a.adapter_index),
                });
            }
            Ok(cards)
        }
    }

    fn vram_total(&self, index: c_int) -> Option<u64> {
        unsafe {
            let f: Symbol<unsafe extern "C" fn(Ctx, c_int, *mut MemoryInfo2) -> c_int> =
                self.lib.get(b"ADL2_Adapter_MemoryInfo2_Get\0").ok()?;
            let mut m: MemoryInfo2 = std::mem::zeroed();
            (f(self.ctx, index, &mut m) == ADL_OK && m.size > 0).then_some(m.size as u64 / (1024 * 1024))
        }
    }

    fn vram_used(&self, index: c_int) -> Option<u64> {
        unsafe {
            let f: Symbol<unsafe extern "C" fn(Ctx, c_int, *mut c_int) -> c_int> =
                self.lib.get(b"ADL2_Adapter_DedicatedVRAMUsage_Get\0").ok()?;
            let mut mb: c_int = 0;
            (f(self.ctx, index, &mut mb) == ADL_OK && mb >= 0).then_some(mb as u64)
        }
    }

    fn driver_version(&self) -> Option<String> {
        unsafe {
            let f: Symbol<unsafe extern "C" fn(Ctx, *mut VersionsX2) -> c_int> =
                self.lib.get(b"ADL2_Graphics_VersionsX2_Get\0").ok()?;
            let mut v: VersionsX2 = std::mem::zeroed();
            // 1 = ADL_OK_WARNING (no network to check for newer drivers): still valid.
            if f(self.ctx, &mut v) < ADL_OK {
                return None;
            }
            let adrenalin = cstr(&v.crimson);
            if !adrenalin.is_empty() {
                return Some(format!("Adrenalin {adrenalin}"));
            }
            // The long build string ("26.20.29.02-261116a-...") as a fallback.
            Some(cstr(&v.driver)).filter(|d| !d.is_empty())
        }
    }

    fn pmlog(&self, index: c_int) -> Option<Box<PmLogOutput>> {
        unsafe {
            let f: Symbol<unsafe extern "C" fn(Ctx, c_int, *mut PmLogOutput) -> c_int> =
                self.lib.get(b"ADL2_New_QueryPMLogData_Get\0").ok()?;
            let mut out: Box<PmLogOutput> = Box::new(std::mem::zeroed());
            out.size = std::mem::size_of::<PmLogOutput>() as c_int;
            (f(self.ctx, index, &mut *out) == ADL_OK).then_some(out)
        }
    }
}

fn sym(e: libloading::Error) -> Error {
    Error::NotFound(format!("ADL: {e}"))
}

impl GpuSource for Adl {
    fn read(&mut self) -> Vec<GpuStatus> {
        self.cards
            .iter()
            .enumerate()
            .map(|(n, card)| {
                let mut g = GpuStatus::new(format!("amd{n}"), card.name.clone(), GpuVendor::Amd, "ADL");
                g.driver = self.driver.clone();
                g.vram_total_mb = card.vram_total_mb;
                g.vram_used_mb = self.vram_used(card.index);
                if let Some(p) = self.pmlog(card.index) {
                    let get = |i: usize| {
                        let s = p.sensors[i];
                        (s.supported != 0).then_some(s.value as f32)
                    };
                    g.clock_core_mhz = get(pm::CLK_GFX);
                    g.clock_mem_mhz = get(pm::CLK_MEM);
                    g.temp_core = get(pm::TEMP_EDGE);
                    g.temp_mem = get(pm::TEMP_MEM);
                    g.temp_hotspot = get(pm::TEMP_HOTSPOT);
                    g.fan_rpm = get(pm::FAN_RPM).map(|v| v.max(0.0) as u32);
                    g.fan_pct = get(pm::FAN_PCT);
                    g.load_core = get(pm::ACT_GFX);
                    g.load_mem = get(pm::ACT_MEM);
                    g.voltage_mv = get(pm::GFX_VOLTAGE);
                    g.power_w = get(pm::BOARD_POWER).or_else(|| get(pm::ASIC_POWER));
                    g.pcie_lanes = get(pm::BUS_LANES).map(|v| v as u32);
                    let at_limit = |r: std::ops::RangeInclusive<usize>| r.into_iter().any(|i| get(i).is_some_and(|v| v >= 98.0));
                    if at_limit(pm::THROTTLE_TEMP) {
                        g.throttle.push(limit::TEMP.into());
                    }
                    if at_limit(pm::THROTTLE_PPT) {
                        g.throttle.push(limit::POWER.into());
                    }
                    if at_limit(pm::THROTTLE_TDC) {
                        g.throttle.push(limit::CURRENT.into());
                    }
                }
                g
            })
            .collect()
    }
}

impl Drop for Adl {
    fn drop(&mut self) {
        unsafe {
            if let Ok(f) = self.lib.get::<unsafe extern "C" fn(Ctx) -> c_int>(b"ADL2_Main_Control_Destroy\0") {
                f(self.ctx);
            }
        }
    }
}
