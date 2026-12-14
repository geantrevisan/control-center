//! Windows fan control: the ITE Super I/O chip through PawnIO.
//!
//! Every output we touch is saved first and handed back to the BIOS
//! exactly as found (`set_auto`, and on drop).

use super::{FanBackend, FanInfo};
use crate::sensors::{Sensor, SensorKind};
use crate::superio::ite::{self, Detected, Ec, PwmState};
use crate::superio::pawnio::PawnIo;
use crate::superio::LpcBus;
use crate::{Error, Result};
use std::collections::HashMap;

struct Inner {
    bus: PawnIo,
    chip: Detected,
    saved: HashMap<usize, PwmState>,
}

impl Inner {
    fn ec(&mut self) -> Ec<'_> {
        Ec::attach(&mut self.bus as &mut dyn LpcBus, self.chip.clone())
    }
}

pub struct SuperIoFans {
    inner: Option<Inner>,
    problem: Option<String>,
}

fn fan_index(id: &str) -> Result<usize> {
    id.rsplit_once("/fan")
        .and_then(|(_, n)| n.parse::<usize>().ok())
        .and_then(|n| n.checked_sub(1))
        .ok_or_else(|| Error::NotFound(id.to_string()))
}

impl SuperIoFans {
    pub fn new() -> Self {
        match Self::open() {
            Ok(inner) => Self { inner: Some(inner), problem: None },
            Err(e) => Self { inner: None, problem: Some(e.to_string()) },
        }
    }

    fn open() -> Result<Inner> {
        let mut bus = PawnIo::open(None)?;
        let chip = ite::detect(&mut bus)?
            .into_iter()
            .next()
            .ok_or_else(|| Error::NotFound("nenhum chip ITE compatível na placa".into()))?;
        // Prepare the bus once; later calls attach without re-entering config mode.
        Ec::bind(&mut bus, chip.clone())?;
        log::info!("fans: {} at {:#x}", chip.model.name, chip.base);
        Ok(Inner { bus, chip, saved: HashMap::new() })
    }

    fn inner(&mut self) -> Result<&mut Inner> {
        let p = self.problem.clone();
        self.inner.as_mut().ok_or_else(|| Error::Unsupported(p.unwrap_or_default()))
    }

    fn prefix(chip: &Detected) -> String {
        chip.model.name.split('/').next().unwrap_or("ite").to_lowercase()
    }
}

impl Default for SuperIoFans {
    fn default() -> Self {
        Self::new()
    }
}

impl FanBackend for SuperIoFans {
    fn name(&self) -> &'static str {
        "superio-pawnio"
    }

    fn limitation(&self) -> Option<String> {
        self.problem.as_ref().map(|p| {
            format!("Controle de ventoinhas indisponível: {p}. Requer o PawnIO (pawnio.eu) e o app aberto como administrador.")
        })
    }

    fn fans(&mut self) -> Vec<FanInfo> {
        let Ok(inner) = self.inner() else { return Vec::new() };
        let prefix = Self::prefix(&inner.chip);
        let Ok(s) = inner.ec().snapshot() else { return Vec::new() };
        s.fans
            .iter()
            // Fans whose tachometer the BIOS disabled are not wired on this board.
            .filter(|f| f.rpm.is_some())
            .map(|f| FanInfo {
                id: format!("{prefix}/fan{}", f.index + 1),
                label: format!("Ventoinha {}", f.index + 1),
                rpm: f.rpm,
                duty: (!f.automatic).then_some(f.duty_pct),
                controllable: f.index < s.chip.model.pwms,
            })
            .collect()
    }

    fn set_duty(&mut self, id: &str, duty: u8) -> Result<()> {
        let i = fan_index(id)?;
        let inner = self.inner()?;
        if !inner.saved.contains_key(&i) {
            let st = inner.ec().save_pwm(i)?;
            inner.saved.insert(i, st);
        }
        let raw = (duty.min(100) as u32 * 255 / 100) as u8;
        inner.ec().set_manual(i, raw)
    }

    fn set_auto(&mut self, id: &str) -> Result<()> {
        let i = fan_index(id)?;
        let inner = self.inner()?;
        if let Some(st) = inner.saved.remove(&i) {
            inner.ec().restore_pwm(&st)?;
        }
        Ok(())
    }

    fn sensors(&mut self) -> Vec<Sensor> {
        let Ok(inner) = self.inner() else { return Vec::new() };
        let prefix = Self::prefix(&inner.chip);
        let Ok(s) = inner.ec().snapshot() else { return Vec::new() };
        let mut out: Vec<Sensor> = s
            .temps
            .iter()
            .enumerate()
            .filter_map(|(i, t)| {
                t.map(|v| Sensor {
                    id: format!("{prefix}/temp{}", i + 1),
                    label: temp_label(&inner.chip, i),
                    kind: SensorKind::Temperature,
                    value: v as f32,
                    unit: "°C",
                })
            })
            .collect();
        out.extend(s.fans.iter().filter_map(|f| {
            f.rpm.map(|r| Sensor {
                id: format!("{prefix}/fan{}", f.index + 1),
                label: format!("Ventoinha {}", f.index + 1),
                kind: SensorKind::Fan,
                value: r as f32,
                unit: "RPM",
            })
        }));
        out
    }
}

impl Drop for SuperIoFans {
    fn drop(&mut self) {
        if let Some(inner) = self.inner.as_mut() {
            let saved: Vec<PwmState> = inner.saved.drain().map(|(_, s)| s).collect();
            for st in saved {
                if let Err(e) = inner.ec().restore_pwm(&st) {
                    log::error!("fan{}: restore failed: {e}", st.index + 1);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn parses_ids() {
        assert_eq!(super::fan_index("it8689e/fan1").unwrap(), 0);
        assert_eq!(super::fan_index("it8689e/fan6").unwrap(), 5);
        assert!(super::fan_index("it8689e/fan0").is_err());
        assert!(super::fan_index("x").is_err());
    }
}

/// What each temperature input measures. GIGABYTE wires the IT8689E the same
/// way on its boards: the official Control Center binds the CPU fan to input 3
/// and the third system fan to input 5, and its sensor list (System 1, PCH,
/// CPU, PCIEX16, VRM MOS, EC_TEMP1) follows the chip order.
fn temp_label(chip: &Detected, i: usize) -> String {
    const IT8689E: [&str; 6] = [
        "Placa: sistema (ambiente)",
        "Placa: chipset (PCH)",
        "Placa: soquete da CPU",
        "Placa: slot PCIe x16",
        "Placa: VRM (MOSFETs)",
        "Placa: EC_TEMP1 (sonda externa)",
    ];
    if chip.model.name.to_ascii_uppercase().contains("IT8689") {
        if let Some(l) = IT8689E.get(i) {
            return (*l).to_string();
        }
    }
    format!("Placa: temperatura {}", i + 1)
}
