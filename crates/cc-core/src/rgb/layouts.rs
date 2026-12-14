//! Which lighting zones are real on each board, plus user overrides.
//!
//! The controller always reports 8 zones, but most boards wire only a few
//! of them to LEDs; the rest are headers that may have nothing plugged in.
//! A known board gets its real zone names and the others start hidden.

use super::RgbDeviceInfo;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Zones confirmed by testing on real hardware: (board name, product id, [(zone, name)]).
const KNOWN: &[(&str, u16, &[(u8, &str)])] = &[
    // Tested 2026-12-14 (bisection, with Dynamic Lighting off): only zone 6
    // (index 5, the first digital strip) is wired to LEDs on the board.
    ("B760M GAMING WIFI", 0x5702, &[(5, "LEDs da placa")]),
];

pub fn known_layout(board: &str, product_id: u16) -> Option<&'static [(u8, &'static str)]> {
    let board = board.trim();
    KNOWN
        .iter()
        .find(|(b, pid, _)| b.eq_ignore_ascii_case(board) && *pid == product_id)
        .map(|(_, _, zones)| *zones)
}

/// A user's change to one zone's name or visibility.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ZoneOverride {
    pub name: Option<String>,
    pub hidden: Option<bool>,
}

/// Apply the board layout (if known) and then the user's overrides.
pub fn apply(
    info: &mut RgbDeviceInfo,
    board: Option<&str>,
    overrides: Option<&BTreeMap<u8, ZoneOverride>>,
) {
    if let Some(layout) = board.and_then(|b| known_layout(b, info.product_id)) {
        for z in &mut info.zones {
            match layout.iter().find(|(i, _)| *i == z.index) {
                Some((_, name)) => z.name = (*name).to_string(),
                None => z.hidden = true,
            }
        }
    }
    if let Some(ov) = overrides {
        for z in &mut info.zones {
            if let Some(o) = ov.get(&z.index) {
                if let Some(n) = o.name.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
                    z.name = n.to_string();
                }
                if let Some(h) = o.hidden {
                    z.hidden = h;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rgb::ZoneInfo;

    fn dev() -> RgbDeviceInfo {
        RgbDeviceInfo {
            id: "x".into(),
            vendor_id: 0x048D,
            product_id: 0x5702,
            name: "t".into(),
            driver: "fusion2-usb".into(),
            firmware: None,
            zones: (0..8).map(|i| ZoneInfo { index: i, name: format!("Zona {}", i + 1), hidden: false }).collect(),
        }
    }

    #[test]
    fn known_board_names_and_hides() {
        let mut d = dev();
        apply(&mut d, Some("b760m gaming wifi"), None);
        assert_eq!(d.zones[5].name, "LEDs da placa");
        assert!(!d.zones[5].hidden);
        assert!(d.zones.iter().filter(|z| z.index != 5).all(|z| z.hidden));
    }

    #[test]
    fn unknown_board_keeps_everything_visible() {
        let mut d = dev();
        apply(&mut d, Some("X870E AORUS MASTER"), None);
        assert!(d.zones.iter().all(|z| !z.hidden));
    }

    #[test]
    fn overrides_win() {
        let mut d = dev();
        let mut ov = BTreeMap::new();
        ov.insert(2, ZoneOverride { name: Some("Fita do gabinete".into()), hidden: Some(false) });
        ov.insert(5, ZoneOverride { name: Some("  ".into()), hidden: None });
        apply(&mut d, Some("B760M GAMING WIFI"), Some(&ov));
        assert_eq!(d.zones[2].name, "Fita do gabinete");
        assert!(!d.zones[2].hidden);
        assert_eq!(d.zones[5].name, "LEDs da placa", "blank name is ignored");
    }
}
