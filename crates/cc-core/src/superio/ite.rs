//! ITE environment controller (fans, temperatures, voltages, PWM).
//!
//! Register map cross-checked between LibreHardwareMonitor (`IT87XX.cs`) and
//! the Linux `it87` driver. Only reading is implemented here; writing waits
//! until the board's own GIGABYTE fan firmware is understood.

use super::LpcBus;
use crate::{Error, Result};
use serde::Serialize;

const CFG_PORTS: [u16; 2] = [0x2E, 0x4E];
const REG_LDN: u8 = 0x07;
const REG_CHIP_ID: u8 = 0x20;
const REG_CHIP_REV: u8 = 0x22;
const REG_BASE: u8 = 0x60;
const LDN_EC: u8 = 0x04;

// Environment controller registers.
const EC_INDEX: u16 = 5;
const EC_DATA: u16 = 6;
const EC_BANK: u8 = 0x06;
const EC_VENDOR: u8 = 0x58;
const EC_FAN16_ENABLE: u8 = 0x0C;
const EC_FAN_MAIN_CTRL: u8 = 0x13;
const ITE_VENDOR_IDS: [u8; 2] = [0x90, 0x7F];

const FAN_TACH_LO: [u8; 6] = [0x0D, 0x0E, 0x0F, 0x80, 0x82, 0x4C];
const FAN_TACH_HI: [u8; 6] = [0x18, 0x19, 0x1A, 0x81, 0x83, 0x4D];
const PWM_CTRL: [u8; 6] = [0x15, 0x16, 0x17, 0x7F, 0xA7, 0xAF];
const PWM_DUTY: [u8; 6] = [0x63, 0x6B, 0x73, 0x7B, 0xA3, 0xAB];
const TEMP_BASE: u8 = 0x29;
const VIN: [u8; 10] = [0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2F];

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct ChipModel {
    pub id: u16,
    pub name: &'static str,
    pub fans: usize,
    pub temps: usize,
    pub voltages: usize,
    pub pwms: usize,
    /// Volts per ADC step.
    pub vin_lsb: f32,
    /// Leaving config mode can hang some chips (Linux `FEAT_NOCONF`).
    pub keep_config_mode: bool,
}

pub const KNOWN: &[ChipModel] = &[
    ChipModel { id: 0x8689, name: "IT8689E", fans: 6, temps: 6, voltages: 10, pwms: 6, vin_lsb: 0.012, keep_config_mode: false },
    ChipModel { id: 0x8688, name: "IT8688E", fans: 5, temps: 6, voltages: 10, pwms: 5, vin_lsb: 0.0109, keep_config_mode: false },
    ChipModel { id: 0x8696, name: "IT8696E", fans: 6, temps: 6, voltages: 10, pwms: 6, vin_lsb: 0.0109, keep_config_mode: false },
    ChipModel { id: 0x8695, name: "IT87952E", fans: 3, temps: 3, voltages: 9, pwms: 3, vin_lsb: 0.0109, keep_config_mode: true },
    ChipModel { id: 0x8733, name: "IT8792E/IT8795E", fans: 3, temps: 3, voltages: 9, pwms: 3, vin_lsb: 0.0109, keep_config_mode: false },
];

#[derive(Debug, Clone, Serialize)]
pub struct Detected {
    pub model: ChipModel,
    pub revision: u8,
    pub config_port: u16,
    /// Environment controller base I/O address.
    pub base: u16,
}

#[derive(Debug, Clone, Serialize)]
pub struct FanReading {
    pub index: usize,
    pub rpm: Option<u32>,
    /// `true` = firmware/BIOS curve (bit 7 of the control register).
    pub automatic: bool,
    pub control_raw: u8,
    /// 0..=255 manual duty register.
    pub duty_raw: u8,
    pub duty_pct: u8,
}

/// Saved PWM registers of one output.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct PwmState {
    pub index: usize,
    pub ctrl: u8,
    pub duty: u8,
    pub main_bit: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Snapshot {
    pub chip: Detected,
    pub vendor: u8,
    pub bank: u8,
    pub fan_main_ctrl: u8,
    pub fans: Vec<FanReading>,
    pub temps: Vec<Option<i8>>,
    pub voltages: Vec<f32>,
}

fn enter(bus: &mut dyn LpcBus, port: u16) -> Result<()> {
    for v in [0x87, 0x01, 0x55, if port == 0x2E { 0x55 } else { 0xAA }] {
        bus.pio_outb(port, v)?;
    }
    Ok(())
}

fn exit(bus: &mut dyn LpcBus, port: u16) -> Result<()> {
    bus.pio_outb(port, 0x02)?;
    bus.pio_outb(port + 1, 0x02)
}

/// Run `f` holding the ISA bus lock.
fn locked<T>(bus: &mut dyn LpcBus, f: impl FnOnce(&mut dyn LpcBus) -> Result<T>) -> Result<T> {
    bus.lock()?;
    let r = f(bus);
    bus.unlock();
    r
}

/// Probe both config ports and return every ITE chip found.
pub fn detect(bus: &mut dyn LpcBus) -> Result<Vec<Detected>> {
    locked(bus, detect_unlocked)
}

fn detect_unlocked(bus: &mut dyn LpcBus) -> Result<Vec<Detected>> {
    let mut found = Vec::new();
    for (slot, &port) in CFG_PORTS.iter().enumerate() {
        bus.select_slot(slot as u8)?;
        enter(bus, port)?;
        let id = bus.superio_inw(REG_CHIP_ID)?;
        let Some(model) = KNOWN.iter().find(|m| m.id == id).copied() else {
            // Not ours (or nothing there): leave config mode politely.
            let _ = exit(bus, port);
            continue;
        };
        let revision = bus.superio_inb(REG_CHIP_REV)? & 0x0F;
        bus.superio_outb(REG_LDN, LDN_EC)?;
        let a = bus.superio_inw(REG_BASE)?;
        std::thread::sleep(std::time::Duration::from_millis(1));
        let b = bus.superio_inw(REG_BASE)?;
        bus.find_bars()?;
        if !model.keep_config_mode {
            exit(bus, port)?;
        }
        if a != b || a < 0x100 || a & 0xF007 != 0 {
            log::warn!("{}: invalid EC base {a:#x}/{b:#x}", model.name);
            continue;
        }
        found.push(Detected { model, revision, config_port: port, base: a });
    }
    Ok(found)
}

pub struct Ec<'a> {
    bus: &'a mut dyn LpcBus,
    chip: Detected,
}

impl<'a> Ec<'a> {
    /// The bus must have the chip's slot selected and bars found (as `detect` leaves it
    /// for the last chip probed); call `bind` to re-select.
    pub fn bind(bus: &'a mut dyn LpcBus, chip: Detected) -> Result<Self> {
        let slot = if chip.config_port == 0x2E { 0 } else { 1 };
        locked(bus, |bus| {
            bus.select_slot(slot)?;
            enter(bus, chip.config_port)?;
            bus.superio_outb(REG_LDN, LDN_EC)?;
            bus.find_bars()?;
            if !chip.model.keep_config_mode {
                exit(bus, chip.config_port)?;
            }
            Ok(())
        })?;
        Ok(Self { bus, chip })
    }

    /// Reuse a bus that `bind` already prepared (slot selected, bars found).
    pub fn attach(bus: &'a mut dyn LpcBus, chip: Detected) -> Self {
        Self { bus, chip }
    }

    pub fn read(&mut self, reg: u8) -> Result<u8> {
        let port = self.chip.base;
        locked(self.bus, |b| {
            b.pio_outb(port + EC_INDEX, reg)?;
            b.pio_inb(port + EC_DATA)
        })
    }

    pub fn write(&mut self, reg: u8, value: u8) -> Result<()> {
        let port = self.chip.base;
        locked(self.bus, |b| {
            b.pio_outb(port + EC_INDEX, reg)?;
            b.pio_outb(port + EC_DATA, value)
        })
    }

    pub fn chip(&self) -> &Detected {
        &self.chip
    }

    fn check_pwm(&self, i: usize) -> Result<()> {
        if i >= self.chip.model.pwms {
            return Err(Error::Invalid(format!("{} tem {} saídas PWM", self.chip.model.name, self.chip.model.pwms)));
        }
        Ok(())
    }

    /// Current state of one PWM output, to hand back to the BIOS later.
    pub fn save_pwm(&mut self, i: usize) -> Result<PwmState> {
        self.check_pwm(i)?;
        let main = self.read(EC_FAN_MAIN_CTRL)?;
        Ok(PwmState {
            index: i,
            ctrl: self.read(PWM_CTRL[i])?,
            duty: self.read(PWM_DUTY[i])?,
            main_bit: i < 3 && main & (1 << i) != 0,
        })
    }

    /// Switch one output to manual and set its duty (0..=255), as LibreHardwareMonitor does.
    pub fn set_manual(&mut self, i: usize, duty: u8) -> Result<()> {
        self.check_pwm(i)?;
        if i < 3 {
            let main = self.read(EC_FAN_MAIN_CTRL)?;
            if main & (1 << i) == 0 {
                self.write(EC_FAN_MAIN_CTRL, main | (1 << i))?;
            }
        }
        let ctrl = if self.chip.model.id == 0x8689 { 0x7F } else { self.read(PWM_CTRL[i])? & 0x7F };
        self.write(PWM_CTRL[i], ctrl)?;
        self.write(PWM_DUTY[i], duty)
    }

    /// Put an output back exactly as `save_pwm` found it.
    pub fn restore_pwm(&mut self, st: &PwmState) -> Result<()> {
        let i = st.index;
        self.check_pwm(i)?;
        self.write(PWM_DUTY[i], st.duty)?;
        self.write(PWM_CTRL[i], st.ctrl)?;
        if i < 3 {
            let main = self.read(EC_FAN_MAIN_CTRL)?;
            let want = if st.main_bit { main | (1 << i) } else { main & !(1 << i) };
            if want != main {
                self.write(EC_FAN_MAIN_CTRL, want)?;
            }
        }
        Ok(())
    }

    pub fn fan_rpm(&mut self, i: usize) -> Result<Option<u32>> {
        let count = self.read(FAN_TACH_LO[i])? as u32 | (self.read(FAN_TACH_HI[i])? as u32) << 8;
        Ok((count > 0x3F).then(|| if count < 0xFFFF { 1_350_000 / (count * 2) } else { 0 }))
    }

    pub fn snapshot(&mut self) -> Result<Snapshot> {
        let m = self.chip.model;
        let vendor = self.read(EC_VENDOR)?;
        if !ITE_VENDOR_IDS.contains(&vendor) {
            return Err(Error::Invalid(format!(
                "{}: vendor register is {vendor:#04x}, expected ITE",
                m.name
            )));
        }
        let bank = (self.read(EC_BANK)? >> 5) & 0x03;
        let fan16 = self.read(EC_FAN16_ENABLE)?;
        let fan_main_ctrl = self.read(EC_FAN_MAIN_CTRL)?;

        let mut fans = Vec::new();
        for i in 0..m.fans {
            // Fans 4..6 have an enable bit (LHM): 4 → bit 4, 5 → bit 5, 6 → bit 2.
            let enabled = match i {
                3 => fan16 & 0x10 != 0,
                4 => fan16 & 0x20 != 0,
                5 => fan16 & 0x04 != 0,
                _ => true,
            };
            let count = if enabled {
                self.read(FAN_TACH_LO[i])? as u32 | (self.read(FAN_TACH_HI[i])? as u32) << 8
            } else {
                0
            };
            let rpm = (enabled && count > 0x3F).then(|| if count < 0xFFFF { 1_350_000 / (count * 2) } else { 0 });
            let (ctrl, duty) = if i < m.pwms {
                (self.read(PWM_CTRL[i])?, self.read(PWM_DUTY[i])?)
            } else {
                (0, 0)
            };
            fans.push(FanReading {
                index: i,
                rpm,
                automatic: ctrl & 0x80 != 0,
                control_raw: ctrl,
                duty_raw: duty,
                duty_pct: (duty as u32 * 100 / 255) as u8,
            });
        }

        let mut temps = Vec::new();
        for i in 0..m.temps {
            let v = self.read(TEMP_BASE + i as u8)? as i8;
            temps.push((v > 0 && v < i8::MAX).then_some(v));
        }
        let mut voltages = Vec::new();
        for &r in VIN.iter().take(m.voltages) {
            voltages.push(self.read(r)? as f32 * m.vin_lsb);
        }

        Ok(Snapshot { chip: self.chip.clone(), vendor, bank, fan_main_ctrl, fans, temps, voltages })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    /// Simulated IT8689E on port 0x2E with EC at 0xA40.
    #[derive(Default)]
    struct FakeBus {
        slot: u8,
        ldn: u8,
        ec_index: u8,
        ec: HashMap<u8, u8>,
        writes: Vec<(u16, u8)>,
    }

    impl LpcBus for FakeBus {
        fn select_slot(&mut self, s: u8) -> Result<()> { self.slot = s; Ok(()) }
        fn find_bars(&mut self) -> Result<()> { Ok(()) }
        fn pio_inb(&mut self, port: u16) -> Result<u8> {
            assert_eq!(port, 0xA46);
            Ok(*self.ec.get(&self.ec_index).unwrap_or(&0))
        }
        fn pio_outb(&mut self, port: u16, v: u8) -> Result<()> {
            self.writes.push((port, v));
            if port == 0xA45 { self.ec_index = v; }
            if port == 0xA46 { self.ec.insert(self.ec_index, v); }
            Ok(())
        }
        fn superio_inb(&mut self, reg: u8) -> Result<u8> {
            if self.slot != 0 { return Ok(0xFF); }
            Ok(match (reg, self.ldn) {
                (0x20, _) => 0x86, (0x21, _) => 0x89, (0x22, _) => 0x01,
                (0x60, 4) => 0x0A, (0x61, 4) => 0x40,
                _ => 0,
            })
        }
        fn superio_outb(&mut self, reg: u8, v: u8) -> Result<()> {
            if reg == 0x07 { self.ldn = v; }
            Ok(())
        }
    }

    #[test]
    fn detects_it8689_and_reads() {
        let mut bus = FakeBus::default();
        let chips = detect(&mut bus).unwrap();
        assert_eq!(chips.len(), 1);
        assert_eq!(chips[0].model.name, "IT8689E");
        assert_eq!(chips[0].base, 0xA40);
        // Never writes to EC ports during detection, only config sequences.
        assert!(bus.writes.iter().all(|(p, _)| *p == 0x2E || *p == 0x2F || *p == 0x4E || *p == 0x4F));

        bus.ec.extend([(0x58, 0x90), (0x0D, 0xE8), (0x18, 0x03), (0x15, 0x80), (0x63, 0x80), (0x29, 45), (0x0C, 0x00)]);
        let chip = chips[0].clone();
        let s = Ec::bind(&mut bus, chip).unwrap().snapshot().unwrap();
        assert_eq!(s.fans[0].rpm, Some(1_350_000 / (0x3E8 * 2)));
        assert!(s.fans[0].automatic);
        assert_eq!(s.fans[0].duty_pct, 50);
        assert_eq!(s.fans[3].rpm, None, "fan 4 disabled by 0x0C");
        assert_eq!(s.temps[0], Some(45));
        assert_eq!(s.temps[1], None);
    }

    #[test]
    fn rejects_non_ite_vendor() {
        let mut bus = FakeBus::default();
        let chip = detect(&mut bus).unwrap().remove(0);
        bus.ec.insert(0x58, 0x12);
        assert!(Ec::bind(&mut bus, chip).unwrap().snapshot().is_err());
    }

    #[test]
    fn manual_then_restore_is_exact() {
        let mut bus = FakeBus::default();
        let chip = detect(&mut bus).unwrap().remove(0);
        bus.ec.extend([(0x13, 0x70), (0x15, 0xD0), (0x63, 0x3F), (0x16, 0xC0), (0x6B, 0x3D)]);
        let before = bus.ec.clone();
        let mut ec = Ec::bind(&mut bus, chip).unwrap();
        let st = ec.save_pwm(0).unwrap();
        ec.set_manual(0, 200).unwrap();
        assert_eq!(ec.read(0x13).unwrap(), 0x71);
        assert_eq!(ec.read(0x15).unwrap(), 0x7F);
        assert_eq!(ec.read(0x63).unwrap(), 200);
        assert_eq!(ec.read(0x16).unwrap(), 0xC0, "other fans untouched");
        ec.restore_pwm(&st).unwrap();
        drop(ec);
        assert_eq!(bus.ec, before);
        let mut ec2 = Ec::bind(&mut bus, detect(&mut FakeBus::default()).unwrap().remove(0)).unwrap();
        assert!(ec2.set_manual(6, 1).is_err());
    }
}
