//! NVIDIA on Windows and Linux: NVML (`nvml.dll` / `libnvidia-ml.so`, shipped
//! with the driver). Read-only queries.

use nvml_wrapper::bitmasks::device::ThrottleReasons;
use nvml_wrapper::enum_wrappers::device::{Clock, TemperatureSensor};
use nvml_wrapper::Nvml;

use super::{limit, GpuSource, GpuStatus, GpuVendor};
use crate::{Error, Result};

pub struct Nv {
    nvml: Nvml,
    driver: Option<String>,
}

impl Nv {
    pub fn open() -> Result<Self> {
        let nvml = Nvml::init().map_err(|e| Error::NotFound(e.to_string()))?;
        let driver = nvml.sys_driver_version().ok();
        Ok(Self { nvml, driver })
    }
}

impl GpuSource for Nv {
    fn read(&mut self) -> Vec<GpuStatus> {
        let n = self.nvml.device_count().unwrap_or(0);
        (0..n)
            .filter_map(|i| {
                let d = self.nvml.device_by_index(i).ok()?;
                let name = d.name().unwrap_or_else(|_| "NVIDIA GPU".into());
                let mut g = GpuStatus::new(format!("nvidia{i}"), name, GpuVendor::Nvidia, "NVML");
                g.driver = self.driver.clone();
                g.temp_core = d.temperature(TemperatureSensor::Gpu).ok().map(|v| v as f32);
                if let Ok(u) = d.utilization_rates() {
                    g.load_core = Some(u.gpu as f32);
                    g.load_mem = Some(u.memory as f32);
                }
                g.clock_core_mhz = d.clock_info(Clock::Graphics).ok().map(|v| v as f32);
                g.clock_mem_mhz = d.clock_info(Clock::Memory).ok().map(|v| v as f32);
                if let Ok(m) = d.memory_info() {
                    g.vram_used_mb = Some(m.used / (1024 * 1024));
                    g.vram_total_mb = Some(m.total / (1024 * 1024));
                }
                g.power_w = d.power_usage().ok().map(|mw| mw as f32 / 1000.0);
                g.power_limit_w = d.enforced_power_limit().ok().map(|mw| mw as f32 / 1000.0);
                g.fan_pct = d.fan_speed(0).ok().map(|v| v as f32);
                g.pcie_lanes = d.current_pcie_link_width().ok();
                if let Ok(r) = d.current_throttle_reasons() {
                    if r.intersects(ThrottleReasons::SW_THERMAL_SLOWDOWN | ThrottleReasons::HW_THERMAL_SLOWDOWN) {
                        g.throttle.push(limit::TEMP.into());
                    }
                    if r.intersects(ThrottleReasons::SW_POWER_CAP | ThrottleReasons::HW_POWER_BRAKE_SLOWDOWN) {
                        g.throttle.push(limit::POWER.into());
                    }
                    if r.contains(ThrottleReasons::HW_SLOWDOWN) {
                        g.throttle.push(limit::HW_SLOWDOWN.into());
                    }
                }
                Some(g)
            })
            .collect()
    }
}
