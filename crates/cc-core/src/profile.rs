//! Settings and profiles, stored as JSON in the user's config directory:
//! Windows `%APPDATA%\control-center`, Linux `~/.config/control-center`,
//! macOS `~/Library/Application Support/control-center`.

use crate::fan::FanMode;
use crate::rgb::layouts::ZoneOverride;
use crate::rgb::ZoneSetting;
use crate::{Error, Result};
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

/// Desktop-app behaviour (tray, start-up).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct AppPrefs {
    /// Start with the system (Windows: elevated logon task).
    pub autostart: bool,
    /// Closing the window keeps the app (and fan curves) running in the tray.
    pub close_to_tray: bool,
    /// When started with the system, stay in the tray instead of opening the window.
    pub start_minimized: bool,
}

/// By default the app behaves like a resident hardware utility: it starts
/// with the system and closing the window keeps it in the tray.
impl Default for AppPrefs {
    fn default() -> Self {
        Self { autostart: true, close_to_tray: true, start_minimized: false }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// Build RGB packets without writing them to the device.
    pub dry_run: bool,
    pub app: AppPrefs,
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
            app: AppPrefs::default(),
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

    pub fn profile(&self, name: &str) -> Option<&Profile> {
        self.profiles.iter().find(|p| p.name == name)
    }

    fn check_new_name(&self, name: &str) -> Result<String> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::Invalid("o nome do perfil não pode ficar vazio".into()));
        }
        if name.chars().count() > 40 {
            return Err(Error::Invalid("o nome do perfil pode ter no máximo 40 caracteres".into()));
        }
        if self.profile(name).is_some() {
            return Err(Error::Invalid(format!("já existe um perfil chamado \"{name}\"")));
        }
        Ok(name.to_string())
    }

    /// New profile, empty or copied from `copy_from`.
    pub fn create_profile(&mut self, name: &str, copy_from: Option<&str>) -> Result<()> {
        let name = self.check_new_name(name)?;
        let mut p = match copy_from {
            Some(src) => self.profile(src).cloned().ok_or_else(|| Error::NotFound(src.to_string()))?,
            None => Profile::default(),
        };
        p.name = name;
        self.profiles.push(p);
        Ok(())
    }

    pub fn rename_profile(&mut self, old: &str, new: &str) -> Result<()> {
        if old.trim() == new.trim() {
            return Ok(());
        }
        let new = self.check_new_name(new)?;
        let p = self.profiles.iter_mut().find(|p| p.name == old).ok_or_else(|| Error::NotFound(old.to_string()))?;
        p.name = new.clone();
        if self.active_profile == old {
            self.active_profile = new;
        }
        Ok(())
    }

    /// Delete a profile; the last one cannot go. Returns the active profile afterwards.
    pub fn delete_profile(&mut self, name: &str) -> Result<String> {
        if self.profile(name).is_none() {
            return Err(Error::NotFound(name.to_string()));
        }
        if self.profiles.len() <= 1 {
            return Err(Error::Invalid("é preciso manter pelo menos um perfil".into()));
        }
        self.profiles.retain(|p| p.name != name);
        if self.active_profile == name {
            self.active_profile = self.profiles[0].name.clone();
        }
        Ok(self.active_profile.clone())
    }

    pub fn set_active(&mut self, name: &str) -> Result<&Profile> {
        if self.profile(name).is_none() {
            return Err(Error::NotFound(name.to_string()));
        }
        self.active_profile = name.to_string();
        Ok(self.active().unwrap())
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

    #[test]
    fn profile_crud() {
        let mut s = Settings::default();
        s.active_mut().fans.insert("it8689e/fan1".into(), FanMode::Fixed { duty: 60 });
        s.create_profile("Silencioso", Some("Default")).unwrap();
        assert_eq!(s.profile("Silencioso").unwrap().fans.len(), 1, "copied");
        assert!(s.create_profile(" silencioso ", None).is_ok(), "names are case-sensitive");
        assert!(s.create_profile("Silencioso", None).is_err(), "duplicate");
        assert!(s.create_profile("   ", None).is_err(), "blank");
        s.set_active("Silencioso").unwrap();
        s.rename_profile("Silencioso", "Noite").unwrap();
        assert_eq!(s.active_profile, "Noite");
        assert_eq!(s.delete_profile("Noite").unwrap(), "Default");
        s.delete_profile("silencioso").unwrap();
        assert!(s.delete_profile("Default").is_err(), "last one stays");
        assert!(s.set_active("nada").is_err());
    }

    #[test]
    fn app_prefs_default_resident() {
        let s: Settings = serde_json::from_str(r#"{"dry_run":false}"#).unwrap();
        assert_eq!(s.app, AppPrefs::default());
        assert!(s.app.autostart && s.app.close_to_tray);
    }
}
