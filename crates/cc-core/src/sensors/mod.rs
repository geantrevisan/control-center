//! Sensor readings (temperatures, loads, fan speeds, voltages).

#[cfg(target_os = "linux")]
pub mod hwmon;

use serde::Serialize;
use sysinfo::{Components, System};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SensorKind {
    Temperature,
    Load,
    Fan,
    Voltage,
    Memory,
}

#[derive(Debug, Clone, Serialize)]
pub struct Sensor {
    pub id: String,
    pub label: String,
    pub kind: SensorKind,
    pub value: f32,
    pub unit: &'static str,
}

/// Keeps the OS handles alive between refreshes (needed for CPU load deltas).
pub struct SensorHub {
    sys: System,
    components: Components,
}

impl Default for SensorHub {
    fn default() -> Self {
        Self::new()
    }
}

impl SensorHub {
    pub fn new() -> Self {
        let mut sys = System::new();
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        Self { sys, components: Components::new_with_refreshed_list() }
    }

    pub fn read(&mut self) -> Vec<Sensor> {
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        self.components.refresh(true);

        let mut out = vec![Sensor {
            id: "cpu/load".into(),
            label: "CPU load".into(),
            kind: SensorKind::Load,
            value: self.sys.global_cpu_usage(),
            unit: "%",
        }];
        let total = self.sys.total_memory().max(1) as f32;
        out.push(Sensor {
            id: "mem/used".into(),
            label: "Memory used".into(),
            kind: SensorKind::Memory,
            value: self.sys.used_memory() as f32 / total * 100.0,
            unit: "%",
        });

        for c in self.components.iter() {
            let Some(t) = c.temperature() else { continue };
            if !t.is_finite() || t <= 0.0 {
                continue;
            }
            // Graphics cards are reported by `gpu::GpuHub` with better names.
            if cfg!(target_os = "linux") && is_gpu_component(c.label()) {
                continue;
            }
            out.push(Sensor {
                id: format!("temp/{}", slug(c.label())),
                label: c.label().to_string(),
                kind: SensorKind::Temperature,
                value: t,
                unit: "°C",
            });
        }

        #[cfg(target_os = "linux")]
        out.extend(hwmon::read_all());

        out
    }
}

pub(crate) fn slug(s: &str) -> String {
    s.chars()
        .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '_' })
        .collect()
}

fn is_gpu_component(label: &str) -> bool {
    let l = label.to_ascii_lowercase();
    ["amdgpu", "nvidia", "nouveau", "radeon"].iter().any(|g| l.contains(g))
}
