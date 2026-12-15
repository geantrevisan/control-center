//! Graphics card telemetry and driver error history.
//!
//! Sources, by platform:
//! - AMD on Windows: ADL (`atiadlxx.dll`, shipped with the Adrenalin driver).
//! - NVIDIA on Windows and Linux: NVML (shipped with the NVIDIA driver).
//! - AMD on Linux: the `amdgpu` driver's sysfs files.
//!
//! Every source is loaded at run time: a machine without that vendor's driver
//! simply reports no card from it.

#[cfg(windows)]
mod adl;
#[cfg(target_os = "linux")]
mod amdgpu;
pub mod events;
#[cfg(any(windows, target_os = "linux"))]
mod nvml;

use serde::Serialize;

use crate::sensors::{Sensor, SensorKind};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum GpuVendor {
    Amd,
    Nvidia,
    Intel,
    Other,
}

/// One reading of one graphics card. Fields the card or driver does not
/// report stay `None`, so the UI can hide them instead of showing zeros.
#[derive(Debug, Clone, Serialize)]
pub struct GpuStatus {
    /// Stable within a run: `amd0`, `nvidia1`...
    pub id: String,
    pub name: String,
    pub vendor: GpuVendor,
    /// Which library the numbers came from (shown in diagnostics).
    pub backend: &'static str,
    pub driver: Option<String>,
    /// Edge / GPU die temperature, °C.
    pub temp_core: Option<f32>,
    /// Hottest point on the die (AMD "junction"), °C.
    pub temp_hotspot: Option<f32>,
    /// Video memory temperature, °C.
    pub temp_mem: Option<f32>,
    /// Graphics engine busy, %.
    pub load_core: Option<f32>,
    /// Memory controller busy, %.
    pub load_mem: Option<f32>,
    pub clock_core_mhz: Option<f32>,
    pub clock_mem_mhz: Option<f32>,
    pub vram_used_mb: Option<u64>,
    pub vram_total_mb: Option<u64>,
    pub power_w: Option<f32>,
    pub power_limit_w: Option<f32>,
    pub voltage_mv: Option<f32>,
    pub fan_rpm: Option<u32>,
    pub fan_pct: Option<f32>,
    pub pcie_lanes: Option<u32>,
    /// Limits currently holding the card back ("Temperatura", "Energia"...).
    pub throttle: Vec<String>,
}

impl GpuStatus {
    #[cfg_attr(not(any(windows, target_os = "linux")), allow(dead_code))]
    fn new(id: String, name: String, vendor: GpuVendor, backend: &'static str) -> Self {
        Self {
            id,
            name,
            vendor,
            backend,
            driver: None,
            temp_core: None,
            temp_hotspot: None,
            temp_mem: None,
            load_core: None,
            load_mem: None,
            clock_core_mhz: None,
            clock_mem_mhz: None,
            vram_used_mb: None,
            vram_total_mb: None,
            power_w: None,
            power_limit_w: None,
            voltage_mv: None,
            fan_rpm: None,
            fan_pct: None,
            pcie_lanes: None,
            throttle: Vec::new(),
        }
    }

    /// The readings that belong in the shared sensor list: temperatures (so a
    /// case fan curve can follow the GPU) and load (for the history chart).
    pub fn sensors(&self) -> Vec<Sensor> {
        let short = short_name(&self.name);
        let mut out = Vec::new();
        let mut temp = |key: &str, what: &str, v: Option<f32>| {
            if let Some(v) = v.filter(|v| v.is_finite() && *v > 0.0) {
                out.push(Sensor {
                    id: format!("gpu/{}/{key}", self.id),
                    label: format!("GPU {short}: {what}"),
                    kind: SensorKind::Temperature,
                    value: v,
                    unit: "°C",
                });
            }
        };
        temp("temp_core", "núcleo", self.temp_core);
        temp("temp_hotspot", "hotspot", self.temp_hotspot);
        temp("temp_mem", "memória", self.temp_mem);
        if let Some(v) = self.load_core {
            out.push(Sensor {
                id: format!("gpu/{}/load", self.id),
                label: format!("GPU {short}: uso"),
                kind: SensorKind::Load,
                value: v,
                unit: "%",
            });
        }
        out
    }
}

/// "AMD Radeon RX 9060 XT" -> "RX 9060 XT", for compact sensor labels.
fn short_name(name: &str) -> String {
    let n = name
        .trim_start_matches("AMD ")
        .trim_start_matches("NVIDIA ")
        .trim_start_matches("Radeon ")
        .trim_start_matches("GeForce ");
    n.trim().to_string()
}

trait GpuSource {
    fn read(&mut self) -> Vec<GpuStatus>;
}

/// Owns the vendor libraries for the life of the app. Create it on the thread
/// that reads it: the driver handles inside are not shared between threads.
pub struct GpuHub {
    sources: Vec<Box<dyn GpuSource>>,
}

impl Default for GpuHub {
    fn default() -> Self {
        Self::new()
    }
}

impl GpuHub {
    pub fn new() -> Self {
        // macOS has no source yet: the list stays empty there.
        #[allow(unused_mut)]
        let mut sources: Vec<Box<dyn GpuSource>> = Vec::new();
        #[cfg(windows)]
        match adl::Adl::open() {
            Ok(a) => sources.push(Box::new(a)),
            Err(e) => log::info!("gpu: ADL indisponível: {e}"),
        }
        #[cfg(target_os = "linux")]
        {
            let a = amdgpu::AmdGpu::scan();
            if !a.is_empty() {
                sources.push(Box::new(a));
            }
        }
        #[cfg(any(windows, target_os = "linux"))]
        match nvml::Nv::open() {
            Ok(n) => sources.push(Box::new(n)),
            Err(e) => log::info!("gpu: NVML indisponível: {e}"),
        }
        Self { sources }
    }

    pub fn read(&mut self) -> Vec<GpuStatus> {
        self.sources.iter_mut().flat_map(|s| s.read()).collect()
    }
}

/// Throttle limit names, shared by the vendors (each uses a subset).
#[allow(dead_code)]
pub(crate) mod limit {
    pub const TEMP: &str = "Temperatura";
    pub const POWER: &str = "Limite de energia";
    pub const CURRENT: &str = "Corrente (TDC)";
    pub const HW_SLOWDOWN: &str = "Proteção de hardware";
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_names() {
        assert_eq!(short_name("AMD Radeon RX 9060 XT"), "RX 9060 XT");
        assert_eq!(short_name("NVIDIA GeForce RTX 4070"), "RTX 4070");
    }

    #[test]
    fn sensors_skip_missing_values() {
        let mut g = GpuStatus::new("amd0".into(), "AMD Radeon RX 9060 XT".into(), GpuVendor::Amd, "test");
        g.temp_core = Some(50.0);
        g.temp_mem = Some(0.0);
        g.load_core = Some(9.0);
        let s = g.sensors();
        assert_eq!(s.len(), 2);
        assert_eq!(s[0].label, "GPU RX 9060 XT: núcleo");
        assert_eq!(s[0].id, "gpu/amd0/temp_core");
    }
}
