//! Driver for the ITE USB lighting controller used on GIGABYTE motherboards
//! ("RGB Fusion 2 USB": ITE 048D:5702 / 048D:8297 / 048D:5711).
//!
//! The controller takes 64-byte HID feature reports with report id `0xCC`:
//!
//! * `CC 60`            - query; the following GET returns a device-info block
//! * `CC 32 <bits>`     - per-LED "direct control" of the digital strips;
//!                        `CC 32 00` turns it off so zone effects show again
//! * `CC 31 <0|1>`      - audio "beat" mode
//! * `CC 20+z <effect>` - program zone `z` (0..=7)
//! * `CC 28 FF [07]`    - commit all zones (`07` extra byte on the IT5711)
//!
//! Effect report layout (little endian):
//!
//! | off | size | field                         |
//! |-----|------|-------------------------------|
//! | 0   | 1    | report id `0xCC`              |
//! | 1   | 1    | `0x20 + zone`                 |
//! | 2   | 4    | zone bit mask `1 << zone`     |
//! | 11  | 1    | effect type                   |
//! | 12  | 1    | max brightness                |
//! | 13  | 1    | min brightness                |
//! | 14  | 4    | colour 0 as `B G R 00`        |
//! | 18  | 4    | colour 1                      |
//! | 22  | 2x4  | periods (ms): in, out, hold, - |
//! | 30  | 6    | effect parameters             |
//!
//! The layout matches the official `DataFormat_8297` structure and was tested
//! on a B760M GAMING WIFI (IT5701, firmware 3.5.7.0).
//!
//! Important: Windows Dynamic Lighting (through GIGABYTE's `GBT_DL_LIB`)
//! drives the LEDs in direct mode. While that mode is on, zone effects are
//! accepted but not shown, so `open` always sends `CC 32 00` first, as the
//! official software does before every effect.

use super::transport::{DryRunTransport, FeatureTransport, HidTransport, PacketLog, Report, REPORT_LEN};
use super::{Effect, RgbController, RgbDeviceInfo, ZoneInfo, ZoneSetting};
use crate::{Error, Result};

pub const VENDOR_ITE: u16 = 0x048D;
pub const SUPPORTED_PIDS: [u16; 3] = [0x5702, 0x8297, 0x5711];
const VENDOR_USAGE_PAGE: u16 = 0xFF89;
const REPORT_ID: u8 = 0xCC;
pub const ZONE_COUNT: u8 = 8;

const EFFECT_STATIC: u8 = 1;
const EFFECT_PULSE: u8 = 2;
const EFFECT_FLASH: u8 = 3;
const EFFECT_COLOR_CYCLE: u8 = 4;

pub fn enumerate(api: &hidapi::HidApi) -> Vec<RgbDeviceInfo> {
    let mut out: Vec<RgbDeviceInfo> = Vec::new();
    for d in api.device_list() {
        if d.vendor_id() != VENDOR_ITE || !SUPPORTED_PIDS.contains(&d.product_id()) {
            continue;
        }
        // On Windows the chip shows two collections on the vendor page; the
        // lighting one has usage 0xCC (same as the report id). Linux hidraw
        // exposes one node per interface and may report usage page 0.
        let (page, usage) = (d.usage_page(), d.usage());
        let lighting = (page == VENDOR_USAGE_PAGE && usage == REPORT_ID as u16) || page == 0;
        if !lighting {
            continue;
        }
        let id = d.path().to_string_lossy().into_owned();
        if out.iter().any(|o| o.id == id) {
            continue;
        }
        out.push(RgbDeviceInfo {
            id,
            vendor_id: d.vendor_id(),
            product_id: d.product_id(),
            name: format!("Motherboard RGB (ITE {:04X})", d.product_id()),
            driver: "fusion2-usb".into(),
            firmware: None,
            zones: (0..ZONE_COUNT)
                .map(|i| ZoneInfo { index: i, name: format!("Zona {}", i + 1), hidden: false })
                .collect(),
        });
    }
    out
}

pub struct Fusion2Usb {
    info: RgbDeviceInfo,
    io: Box<dyn FeatureTransport>,
    log: PacketLog,
}

impl Fusion2Usb {
    pub fn open(api: &hidapi::HidApi, mut info: RgbDeviceInfo, dry_run: bool) -> Result<Self> {
        let io: Box<dyn FeatureTransport> = if dry_run {
            Box::new(DryRunTransport)
        } else {
            let path = std::ffi::CString::new(info.id.clone())
                .map_err(|_| Error::Invalid("device path".into()))?;
            Box::new(HidTransport::new(api.open_path(&path)?))
        };
        let mut me = Self { info: info.clone(), io, log: PacketLog::new(64) };
        let init = packet_init();
        me.send(&init)?;
        if !dry_run {
            let reply = me.io.get(REPORT_ID)?;
            me.log.push("<-", &reply);
            info.firmware = parse_ident(&reply);
            me.info.firmware = info.firmware;
        }
        // Leave direct (per-LED) mode and beat mode so zone effects are shown.
        me.send(&packet_direct_control(0))?;
        me.send(&packet_beat(false))?;
        Ok(me)
    }

    /// Build a driver on top of any transport (used by tests).
    pub fn with_transport(info: RgbDeviceInfo, io: Box<dyn FeatureTransport>) -> Self {
        Self { info, io, log: PacketLog::new(64) }
    }

    fn send(&mut self, r: &Report) -> Result<()> {
        self.log.push("->", r);
        self.io.send(r)
    }
}

impl RgbController for Fusion2Usb {
    fn info(&self) -> &RgbDeviceInfo {
        &self.info
    }

    fn set_zone(&mut self, s: &ZoneSetting) -> Result<()> {
        let pkt = packet_effect(s)?;
        self.send(&pkt)
    }

    fn apply(&mut self) -> Result<()> {
        let pkt = packet_apply(self.info.product_id);
        self.send(&pkt)
    }

    fn packet_log(&self) -> Vec<String> {
        self.log.lines()
    }
}

fn blank() -> Report {
    let mut r = [0u8; REPORT_LEN];
    r[0] = REPORT_ID;
    r
}

pub fn packet_init() -> Report {
    let mut r = blank();
    r[1] = 0x60;
    r
}

pub fn packet_apply(product_id: u16) -> Report {
    let mut r = blank();
    r[1] = 0x28;
    r[2] = 0xFF;
    if product_id == 0x5711 {
        r[3] = 0x07; // zones 8..10 on the larger chip
    }
    r
}

/// Bit mask of digital strips under direct (per-LED) control; 0 = none.
pub fn packet_direct_control(strip_bits: u8) -> Report {
    let mut r = blank();
    r[1] = 0x32;
    r[2] = strip_bits;
    r
}

pub fn packet_beat(enable: bool) -> Report {
    let mut r = blank();
    r[1] = 0x31;
    r[2] = enable as u8;
    r
}

/// Map speed 1..=10 onto a period in ms between `slow` and `fast`.
fn period(speed: u8, slow: u16, fast: u16) -> u16 {
    let s = speed.clamp(1, 10) as u32 - 1;
    (slow as u32 - (slow as u32 - fast as u32) * s / 9) as u16
}

pub fn packet_effect(s: &ZoneSetting) -> Result<Report> {
    if s.zone >= ZONE_COUNT {
        return Err(Error::Invalid(format!("zone {} out of range 0..{}", s.zone, ZONE_COUNT)));
    }
    let mut r = blank();
    r[1] = 0x20 + s.zone;
    r[2..6].copy_from_slice(&(1u32 << s.zone).to_le_bytes());

    let max_bri = (s.brightness.min(100) as u16 * 255 / 100) as u8;
    r[12] = max_bri;
    r[13] = 0;
    r[14] = s.color.b;
    r[15] = s.color.g;
    r[16] = s.color.r;

    let mut periods = [0u16; 4];
    match s.effect {
        Effect::Off => {
            // Same as the official TurnOffLed(): static, black, full
            // brightness. Effect 0 shows the stored colour instead.
            r[11] = EFFECT_STATIC;
            r[12] = 0xFF;
            r[14..18].fill(0);
        }
        Effect::Static => r[11] = EFFECT_STATIC,
        Effect::Pulse => {
            r[11] = EFFECT_PULSE;
            let fade = period(s.speed, 2400, 400);
            periods = [fade, fade, fade / 2, 0];
        }
        Effect::Flash => {
            r[11] = EFFECT_FLASH;
            periods = [100, 100, period(s.speed, 3000, 600), 0];
            r[32] = 1; // flashes per cycle
        }
        Effect::ColorCycle => {
            r[11] = EFFECT_COLOR_CYCLE;
            let fade = period(s.speed, 2400, 300);
            periods = [fade, fade, 0, 0];
            r[30] = 7; // number of colours in the built-in cycle
        }
    }
    for (i, p) in periods.iter().enumerate() {
        r[22 + i * 2..24 + i * 2].copy_from_slice(&p.to_le_bytes());
    }
    Ok(r)
}

/// Pull a printable identification string out of the info report.
fn parse_ident(r: &Report) -> Option<String> {
    let mut best = String::new();
    let mut cur = String::new();
    for &b in &r[1..] {
        if (0x20..0x7F).contains(&b) {
            cur.push(b as char);
        } else {
            if cur.len() > best.len() {
                best = std::mem::take(&mut cur);
            }
            cur.clear();
        }
    }
    if cur.len() > best.len() {
        best = cur;
    }
    (best.trim().len() >= 4).then(|| best.trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rgb::Color;

    fn setting(effect: Effect) -> ZoneSetting {
        ZoneSetting { zone: 3, effect, color: Color::new(0x11, 0x22, 0x33), brightness: 100, speed: 10 }
    }

    #[test]
    fn static_packet_layout() {
        let p = packet_effect(&setting(Effect::Static)).unwrap();
        assert_eq!(&p[..6], &[0xCC, 0x23, 0x08, 0, 0, 0]);
        assert_eq!(p[11], EFFECT_STATIC);
        assert_eq!(p[12], 255);
        assert_eq!(&p[14..18], &[0x33, 0x22, 0x11, 0]);
        assert!(p[22..30].iter().all(|b| *b == 0));
    }

    #[test]
    fn pulse_uses_speed() {
        let fast = packet_effect(&setting(Effect::Pulse)).unwrap();
        let mut slow_s = setting(Effect::Pulse);
        slow_s.speed = 1;
        let slow = packet_effect(&slow_s).unwrap();
        let p = |r: &Report| u16::from_le_bytes([r[22], r[23]]);
        assert_eq!(p(&fast), 400);
        assert_eq!(p(&slow), 2400);
    }

    #[test]
    fn off_is_static_black() {
        let p = packet_effect(&setting(Effect::Off)).unwrap();
        assert_eq!(p[11], EFFECT_STATIC);
        assert_eq!(p[12], 0xFF);
        assert_eq!(&p[14..18], &[0, 0, 0, 0]);
    }

    #[test]
    fn control_packets() {
        assert_eq!(&packet_direct_control(0)[..3], &[0xCC, 0x32, 0x00]);
        assert_eq!(&packet_beat(false)[..3], &[0xCC, 0x31, 0x00]);
        assert_eq!(&packet_apply(0x5702)[..4], &[0xCC, 0x28, 0xFF, 0x00]);
        assert_eq!(&packet_apply(0x5711)[..4], &[0xCC, 0x28, 0xFF, 0x07]);
    }

    #[test]
    fn brightness_scales() {
        let mut s = setting(Effect::Static);
        s.brightness = 50;
        assert_eq!(packet_effect(&s).unwrap()[12], 127);
    }

    #[test]
    fn rejects_bad_zone() {
        let mut s = setting(Effect::Static);
        s.zone = 8;
        assert!(packet_effect(&s).is_err());
    }

    #[test]
    fn ident_parsing() {
        let mut r = [0u8; REPORT_LEN];
        r[0] = 0xCC;
        r[12..18].copy_from_slice(b"IT5702");
        assert_eq!(parse_ident(&r).as_deref(), Some("IT5702"));
    }

    #[test]
    fn dry_run_logs_packets() {
        let info = RgbDeviceInfo {
            id: "test".into(),
            vendor_id: VENDOR_ITE,
            product_id: 0x5702,
            name: "t".into(),
            driver: "fusion2-usb".into(),
            firmware: None,
            zones: vec![],
        };
        let mut d = Fusion2Usb::with_transport(info, Box::new(DryRunTransport));
        d.set_zone(&setting(Effect::Static)).unwrap();
        d.apply().unwrap();
        let log = d.packet_log();
        assert_eq!(log.len(), 2);
        assert_eq!(log[1], "-> CC 28 FF");
    }
}
