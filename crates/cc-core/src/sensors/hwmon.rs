//! Linux hwmon (`/sys/class/hwmon`): fan RPM and voltages from the Super I/O
//! chip (it87 driver on GIGABYTE boards).

use super::{Sensor, SensorKind};
use std::fs;
use std::path::{Path, PathBuf};

pub const HWMON_ROOT: &str = "/sys/class/hwmon";

pub fn chips() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = fs::read_dir(HWMON_ROOT)
        .map(|it| it.flatten().map(|e| e.path()).collect())
        .unwrap_or_default();
    v.sort();
    v
}

pub fn read_trim(p: &Path) -> Option<String> {
    fs::read_to_string(p).ok().map(|s| s.trim().to_string())
}

pub fn chip_name(chip: &Path) -> String {
    read_trim(&chip.join("name")).unwrap_or_else(|| "hwmon".into())
}

pub fn read_all() -> Vec<Sensor> {
    let mut out = Vec::new();
    for chip in chips() {
        let hw = chip.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let name = chip_name(&chip);
        let Ok(entries) = fs::read_dir(&chip) else { continue };
        for e in entries.flatten() {
            let f = e.file_name().to_string_lossy().into_owned();
            let (kind, unit, scale) = if f.starts_with("fan") && f.ends_with("_input") {
                (SensorKind::Fan, "RPM", 1.0)
            } else if f.starts_with("in") && f.ends_with("_input") {
                (SensorKind::Voltage, "V", 1000.0)
            } else {
                continue;
            };
            let Some(raw) = read_trim(&e.path()).and_then(|s| s.parse::<f32>().ok()) else { continue };
            let base = f.trim_end_matches("_input");
            let label = read_trim(&chip.join(format!("{base}_label")))
                .unwrap_or_else(|| format!("{name} {base}"));
            out.push(Sensor {
                id: format!("{hw}/{base}"),
                label,
                kind,
                value: raw / scale,
                unit,
            });
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}
