//! AMD on Linux: the `amdgpu` kernel driver's sysfs files. No extra
//! permissions are needed to read them.

use std::fs;
use std::path::{Path, PathBuf};

use super::{GpuSource, GpuStatus, GpuVendor};

struct Card {
    /// `/sys/class/drm/cardN/device`
    dev: PathBuf,
    hwmon: Option<PathBuf>,
    name: String,
}

pub struct AmdGpu {
    cards: Vec<Card>,
}

fn read(p: &Path) -> Option<String> {
    fs::read_to_string(p).ok().map(|s| s.trim().to_string())
}

fn num(p: &Path) -> Option<f64> {
    read(p)?.parse().ok()
}

impl AmdGpu {
    pub fn scan() -> Self {
        let mut cards = Vec::new();
        let Ok(entries) = fs::read_dir("/sys/class/drm") else { return Self { cards } };
        let mut seen = Vec::new();
        for e in entries.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            // cardN only, not the connectors (card0-DP-1).
            if !n.starts_with("card") || n.contains('-') {
                continue;
            }
            let dev = e.path().join("device");
            if read(&dev.join("vendor")).as_deref() != Some("0x1002") {
                continue;
            }
            let Ok(real) = fs::canonicalize(&dev) else { continue };
            if seen.contains(&real) {
                continue;
            }
            seen.push(real);
            let hwmon = fs::read_dir(dev.join("hwmon"))
                .ok()
                .and_then(|mut d| d.next())
                .and_then(|h| h.ok())
                .map(|h| h.path());
            let name = read(&dev.join("product_name"))
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| format!("AMD Radeon ({})", read(&dev.join("device")).unwrap_or_default()));
            cards.push(Card { dev, hwmon, name });
        }
        Self { cards }
    }

    pub fn is_empty(&self) -> bool {
        self.cards.is_empty()
    }
}

/// hwmon temperature inputs carry a label: edge, junction, mem.
fn temp_by_label(hwmon: &Path, label: &str) -> Option<f32> {
    for i in 1..=4 {
        if read(&hwmon.join(format!("temp{i}_label"))).as_deref() == Some(label) {
            return num(&hwmon.join(format!("temp{i}_input"))).map(|m| (m / 1000.0) as f32);
        }
    }
    None
}

impl GpuSource for AmdGpu {
    fn read(&mut self) -> Vec<GpuStatus> {
        let driver = read(Path::new("/sys/module/amdgpu/version")).or_else(|| {
            read(Path::new("/proc/sys/kernel/osrelease")).map(|k| format!("amdgpu (kernel {k})"))
        });
        self.cards
            .iter()
            .enumerate()
            .map(|(i, c)| {
                let mut g = GpuStatus::new(format!("amd{i}"), c.name.clone(), GpuVendor::Amd, "amdgpu");
                g.driver = driver.clone();
                g.load_core = num(&c.dev.join("gpu_busy_percent")).map(|v| v as f32);
                g.load_mem = num(&c.dev.join("mem_busy_percent")).map(|v| v as f32);
                g.vram_used_mb = num(&c.dev.join("mem_info_vram_used")).map(|b| (b / 1048576.0) as u64);
                g.vram_total_mb = num(&c.dev.join("mem_info_vram_total")).map(|b| (b / 1048576.0) as u64);
                g.pcie_lanes = num(&c.dev.join("current_link_width")).map(|v| v as u32);
                if let Some(h) = &c.hwmon {
                    g.temp_core = temp_by_label(h, "edge");
                    g.temp_hotspot = temp_by_label(h, "junction");
                    g.temp_mem = temp_by_label(h, "mem");
                    let uw = num(&h.join("power1_average")).or_else(|| num(&h.join("power1_input")));
                    g.power_w = uw.map(|v| (v / 1e6) as f32);
                    g.power_limit_w = num(&h.join("power1_cap")).map(|v| (v / 1e6) as f32);
                    g.fan_rpm = num(&h.join("fan1_input")).map(|v| v as u32);
                    g.voltage_mv = num(&h.join("in0_input")).map(|v| v as f32);
                    g.clock_core_mhz = num(&h.join("freq1_input")).map(|hz| (hz / 1e6) as f32);
                    g.clock_mem_mhz = num(&h.join("freq2_input")).map(|hz| (hz / 1e6) as f32);
                }
                g
            })
            .collect()
    }
}
