//! RGB lighting: shared types, device discovery, and drivers.

pub mod conflicts;
pub mod fusion2_usb;
pub mod layouts;
pub mod transport;

use crate::{Error, Result};
use serde::{Deserialize, Serialize};
use std::fmt;

/// 24-bit colour. Serialised as `"#rrggbb"` so the UI can use it directly.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Color {
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

impl Color {
    pub const fn new(r: u8, g: u8, b: u8) -> Self {
        Self { r, g, b }
    }

    pub fn parse(s: &str) -> Result<Self> {
        let h = s.trim().trim_start_matches('#');
        if h.len() != 6 {
            return Err(Error::Invalid(format!("colour '{s}' must be #rrggbb")));
        }
        let v = u32::from_str_radix(h, 16).map_err(|_| Error::Invalid(format!("colour '{s}'")))?;
        Ok(Self::new((v >> 16) as u8, (v >> 8) as u8, v as u8))
    }
}

impl fmt::Display for Color {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "#{:02x}{:02x}{:02x}", self.r, self.g, self.b)
    }
}

impl Serialize for Color {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

impl<'de> Deserialize<'de> for Color {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        let s = String::deserialize(d)?;
        Color::parse(&s).map_err(serde::de::Error::custom)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Effect {
    Off,
    Static,
    Pulse,
    Flash,
    ColorCycle,
}

impl Effect {
    pub const ALL: [Effect; 5] = [
        Effect::Off,
        Effect::Static,
        Effect::Pulse,
        Effect::Flash,
        Effect::ColorCycle,
    ];

    pub fn parse(s: &str) -> Result<Self> {
        Ok(match s.to_ascii_lowercase().replace('-', "_").as_str() {
            "off" => Effect::Off,
            "static" => Effect::Static,
            "pulse" | "breathing" => Effect::Pulse,
            "flash" => Effect::Flash,
            "color_cycle" | "colorcycle" | "cycle" => Effect::ColorCycle,
            other => return Err(Error::Invalid(format!("unknown effect '{other}'"))),
        })
    }
}

/// What the user wants one zone to do.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ZoneSetting {
    pub zone: u8,
    pub effect: Effect,
    pub color: Color,
    /// 0..=100 %
    pub brightness: u8,
    /// 1 (slowest) ..= 10 (fastest)
    pub speed: u8,
}

impl ZoneSetting {
    pub fn new(zone: u8) -> Self {
        Self {
            zone,
            effect: Effect::Static,
            color: Color::new(255, 0, 0),
            brightness: 100,
            speed: 5,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ZoneInfo {
    pub index: u8,
    pub name: String,
    /// Zone has no visible LED on this board (or the user hid it).
    #[serde(default)]
    pub hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RgbDeviceInfo {
    /// Stable id for this session (the HID path).
    pub id: String,
    pub vendor_id: u16,
    pub product_id: u16,
    pub name: String,
    pub driver: String,
    pub firmware: Option<String>,
    pub zones: Vec<ZoneInfo>,
}

/// A lighting controller that has been opened.
pub trait RgbController: Send {
    fn info(&self) -> &RgbDeviceInfo;
    /// Queue a zone change (sent to the device immediately, takes effect on `apply`).
    fn set_zone(&mut self, setting: &ZoneSetting) -> Result<()>;
    /// Commit queued changes.
    fn apply(&mut self) -> Result<()>;
    /// Hex dump of the last packets sent (newest last) for diagnostics.
    fn packet_log(&self) -> Vec<String>;
}

/// List every supported RGB controller that is plugged in.
pub fn enumerate(api: &hidapi::HidApi) -> Vec<RgbDeviceInfo> {
    fusion2_usb::enumerate(api)
}

/// Open a controller by the id returned from [`enumerate`].
///
/// With `dry_run` the driver builds every packet but never writes to the
/// device, which is the safe default until a protocol is validated on a board.
pub fn open(api: &hidapi::HidApi, id: &str, dry_run: bool) -> Result<Box<dyn RgbController>> {
    let info = enumerate(api)
        .into_iter()
        .find(|d| d.id == id)
        .ok_or_else(|| Error::NotFound(id.to_string()))?;
    Ok(Box::new(fusion2_usb::Fusion2Usb::open(api, info, dry_run)?))
}
