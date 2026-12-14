//! Linux fan control through hwmon `pwmN` files.
//!
//! Writing needs root or a udev rule (see `packaging/linux`). On GIGABYTE
//! boards the Super I/O is handled by the `it87` driver.

use super::{FanBackend, FanInfo};
use crate::sensors::hwmon::{chip_name, chips, read_trim};
use crate::{Error, Result};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

pub struct HwmonFans {
    /// Original `pwmN_enable` value, restored on `set_auto`.
    original_enable: HashMap<String, String>,
}

impl Default for HwmonFans {
    fn default() -> Self {
        Self::new()
    }
}

impl HwmonFans {
    pub fn new() -> Self {
        Self { original_enable: HashMap::new() }
    }

    /// `id` is `hwmonX/pwmN`.
    fn path(id: &str) -> Result<PathBuf> {
        let (hw, pwm) = id.split_once('/').ok_or_else(|| Error::Invalid(id.into()))?;
        let ok = hw.starts_with("hwmon")
            && pwm.starts_with("pwm")
            && pwm[3..].chars().all(|c| c.is_ascii_digit());
        if !ok {
            return Err(Error::Invalid(format!("bad fan id {id}")));
        }
        Ok(PathBuf::from(crate::sensors::hwmon::HWMON_ROOT).join(hw).join(pwm))
    }

    fn write(path: PathBuf, value: &str) -> Result<()> {
        fs::write(&path, value).map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                Error::Unsupported(format!(
                    "no permission to write {} - install the udev rule or run as root",
                    path.display()
                ))
            } else {
                e.into()
            }
        })
    }
}

impl FanBackend for HwmonFans {
    fn name(&self) -> &'static str {
        "hwmon"
    }

    fn limitation(&self) -> Option<String> {
        let any = chips().iter().any(|c| {
            fs::read_dir(c)
                .map(|it| it.flatten().any(|e| is_pwm(&e.file_name().to_string_lossy())))
                .unwrap_or(false)
        });
        (!any).then(|| {
            "No PWM outputs found. Load the Super I/O driver (e.g. `modprobe it87 ignore_resource_conflict=1`).".into()
        })
    }

    fn fans(&mut self) -> Vec<FanInfo> {
        let mut out = Vec::new();
        for chip in chips() {
            let hw = chip.file_name().unwrap_or_default().to_string_lossy().into_owned();
            let name = chip_name(&chip);
            let Ok(entries) = fs::read_dir(&chip) else { continue };
            let mut pwms: Vec<String> = entries
                .flatten()
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .filter(|f| is_pwm(f))
                .collect();
            pwms.sort();
            for pwm in pwms {
                let n = &pwm[3..];
                let raw = read_trim(&chip.join(&pwm)).and_then(|s| s.parse::<u16>().ok());
                let rpm = read_trim(&chip.join(format!("fan{n}_input"))).and_then(|s| s.parse().ok());
                let label = read_trim(&chip.join(format!("fan{n}_label")))
                    .unwrap_or_else(|| format!("{name} fan {n}"));
                let writable = fs::metadata(chip.join(&pwm))
                    .map(|m| !m.permissions().readonly())
                    .unwrap_or(false);
                out.push(FanInfo {
                    id: format!("{hw}/{pwm}"),
                    label,
                    rpm,
                    duty: raw.map(|r| (r * 100 / 255) as u8),
                    controllable: writable,
                });
            }
        }
        out
    }

    fn set_duty(&mut self, id: &str, duty: u8) -> Result<()> {
        let p = Self::path(id)?;
        let enable = p.with_file_name(format!("{}_enable", p.file_name().unwrap().to_string_lossy()));
        if !self.original_enable.contains_key(id) {
            if let Some(orig) = read_trim(&enable) {
                self.original_enable.insert(id.to_string(), orig);
            }
        }
        Self::write(enable, "1")?; // manual
        let raw = duty.min(100) as u16 * 255 / 100;
        Self::write(p, &raw.to_string())
    }

    fn set_auto(&mut self, id: &str) -> Result<()> {
        let p = Self::path(id)?;
        let enable = p.with_file_name(format!("{}_enable", p.file_name().unwrap().to_string_lossy()));
        let value = self.original_enable.remove(id).unwrap_or_else(|| "2".into());
        Self::write(enable, &value)
    }
}

fn is_pwm(f: &str) -> bool {
    f.len() > 3 && f.starts_with("pwm") && f[3..].chars().all(|c| c.is_ascii_digit())
}
