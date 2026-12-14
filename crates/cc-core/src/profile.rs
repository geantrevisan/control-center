//! Settings and profiles, stored as JSON in the user's config directory:
//! Windows `%APPDATA%\control-center`, Linux `~/.config/control-center`,
//! macOS `~/Library/Application Support/control-center`.

use crate::fan::FanMode;
use crate::rgb::layouts::ZoneOverride;
use crate::rgb::ZoneSetting;
use crate::Result;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub name: String,
    /// Keyed by RGB device product id (e.g. "048d:5702") so it survives
    /// HID path changes between boots.
    pub rgb: BTreeMap<String, Vec<ZoneSetting>>,
    pub fans: BTreeMap<String, FanMode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Build RGB packets without writing them to the device.
    pub dry_run: bool,
    pub active_profile: String,
    pub profiles: Vec<Profile>,
    /// Zone names / visibility per RGB device (same key as `Profile::rgb`).
    /// Hardware facts, so shared by every profile.
    pub zones: BTreeMap<String, BTreeMap<u8, ZoneOverride>>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            // The ITE 5702 protocol was validated on real hardware (2026-12-14).
            dry_run: false,
            active_profile: "Default".into(),
            profiles: vec![Profile { name: "Default".into(), ..Default::default() }],
            zones: BTreeMap::new(),
        }
    }
}

impl Settings {
    pub fn path() -> PathBuf {
        dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("control-center")
            .join("settings.json")
    }

    pub fn load() -> Self {
        std::fs::read_to_string(Self::path())
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) -> Result<()> {
        let p = Self::path();
        if let Some(dir) = p.parent() {
            std::fs::create_dir_all(dir)?;
        }
        // Write then rename so a crash never leaves a half-written file.
        let tmp = p.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(self)?)?;
        std::fs::rename(tmp, p)?;
        Ok(())
    }

    pub fn active_mut(&mut self) -> &mut Profile {
        if !self.profiles.iter().any(|p| p.name == self.active_profile) {
            self.profiles.push(Profile { name: self.active_profile.clone(), ..Default::default() });
        }
        let name = self.active_profile.clone();
        self.profiles.iter_mut().find(|p| p.name == name).unwrap()
    }

    pub fn active(&self) -> Option<&Profile> {
        self.profiles.iter().find(|p| p.name == self.active_profile)
    }
}

pub fn device_key(vendor_id: u16, product_id: u16) -> String {
    format!("{vendor_id:04x}:{product_id:04x}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zone_overrides_roundtrip_json() {
        let mut s = Settings::default();
        s.zones.entry("048d:5702".into()).or_default().insert(
            5,
            ZoneOverride { name: Some("Fita".into()), hidden: Some(false) },
        );
        let back: Settings = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
        assert_eq!(back.zones["048d:5702"][&5].name.as_deref(), Some("Fita"));
    }

    #[test]
    fn old_settings_files_still_load() {
        let s: Settings = serde_json::from_str(r#"{"dry_run":true,"active_profile":"Default","profiles":[]}"#).unwrap();
        assert!(s.dry_run && s.zones.is_empty());
    }
}
