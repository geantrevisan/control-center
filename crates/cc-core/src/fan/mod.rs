//! Fan control: curves, backends and the engine that applies them.

#[cfg(target_os = "linux")]
pub mod hwmon;
#[cfg(windows)]
pub mod superio;

use crate::sensors::Sensor;
use crate::{Error, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Temperature (°C) → duty (%) curve, linearly interpolated.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FanCurve {
    pub points: Vec<CurvePoint>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct CurvePoint {
    pub temp: f32,
    pub duty: u8,
}

impl Default for FanCurve {
    fn default() -> Self {
        let p = |temp, duty| CurvePoint { temp, duty };
        Self { points: vec![p(30.0, 30), p(50.0, 45), p(65.0, 65), p(75.0, 85), p(85.0, 100)] }
    }
}

impl FanCurve {
    pub fn validate(&self) -> Result<()> {
        if self.points.len() < 2 {
            return Err(Error::Invalid("a curve needs at least two points".into()));
        }
        if self.points.windows(2).any(|w| w[1].temp <= w[0].temp) {
            return Err(Error::Invalid("curve temperatures must strictly increase".into()));
        }
        if self.points.iter().any(|p| p.duty > 100) {
            return Err(Error::Invalid("duty must be 0..=100".into()));
        }
        Ok(())
    }

    pub fn duty_at(&self, temp: f32) -> u8 {
        let pts = &self.points;
        let Some(first) = pts.first() else { return 100 };
        if temp <= first.temp {
            return first.duty;
        }
        for w in pts.windows(2) {
            let (a, b) = (w[0], w[1]);
            if temp <= b.temp {
                let t = (temp - a.temp) / (b.temp - a.temp);
                return (a.duty as f32 + t * (b.duty as f32 - a.duty as f32)).round() as u8;
            }
        }
        pts.last().map_or(100, |p| p.duty)
    }

    /// Import a curve from the official software's `Fan/Profile-*.xml`
    /// (points are `<X>` °C and `<Y>` PWM 0..=255).
    pub fn from_gcc_points(points: &[(f32, u8)]) -> Self {
        Self {
            points: points
                .iter()
                .map(|&(t, pwm)| CurvePoint { temp: t, duty: (pwm as u16 * 100 / 255) as u8 })
                .collect(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum FanMode {
    /// Hand control back to the BIOS / firmware.
    Auto,
    Fixed { duty: u8 },
    Curve { sensor: String, curve: FanCurve },
}

#[derive(Debug, Clone, Serialize)]
pub struct FanInfo {
    pub id: String,
    pub label: String,
    pub rpm: Option<u32>,
    pub duty: Option<u8>,
    pub controllable: bool,
}

pub trait FanBackend: Send {
    fn name(&self) -> &'static str;
    /// Why control is unavailable, if it is.
    fn limitation(&self) -> Option<String>;
    fn fans(&mut self) -> Vec<FanInfo>;
    fn set_duty(&mut self, id: &str, duty: u8) -> Result<()>;
    fn set_auto(&mut self, id: &str) -> Result<()>;
    /// Extra readings this backend can see (e.g. Super I/O temperatures on Windows).
    fn sensors(&mut self) -> Vec<Sensor> {
        Vec::new()
    }
}

/// Platforms without a fan-control backend yet.
pub struct NoFanBackend(pub &'static str);

impl FanBackend for NoFanBackend {
    fn name(&self) -> &'static str {
        "none"
    }
    fn limitation(&self) -> Option<String> {
        Some(self.0.to_string())
    }
    fn fans(&mut self) -> Vec<FanInfo> {
        Vec::new()
    }
    fn set_duty(&mut self, _: &str, _: u8) -> Result<()> {
        Err(Error::Unsupported(self.0.into()))
    }
    fn set_auto(&mut self, _: &str) -> Result<()> {
        Err(Error::Unsupported(self.0.into()))
    }
}

pub fn default_backend() -> Box<dyn FanBackend> {
    #[cfg(target_os = "linux")]
    {
        Box::new(hwmon::HwmonFans::new())
    }
    #[cfg(windows)]
    {
        Box::new(superio::SuperIoFans::new())
    }
    #[cfg(target_os = "macos")]
    {
        Box::new(NoFanBackend("Fan control is not available on macOS."))
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
    {
        Box::new(NoFanBackend("Unsupported platform."))
    }
}

/// Applies each fan's mode on every tick.
#[derive(Default)]
pub struct FanEngine {
    pub modes: HashMap<String, FanMode>,
    last: HashMap<String, u8>,
}

impl FanEngine {
    pub fn set_mode(&mut self, backend: &mut dyn FanBackend, id: &str, mode: FanMode) -> Result<()> {
        match &mode {
            FanMode::Auto => {
                backend.set_auto(id)?;
                self.last.remove(id);
            }
            FanMode::Fixed { duty } if *duty > 100 => {
                return Err(Error::Invalid("duty must be 0..=100".into()))
            }
            FanMode::Curve { curve, .. } => curve.validate()?,
            _ => {}
        }
        self.modes.insert(id.to_string(), mode);
        Ok(())
    }

    /// Compute and push duties. Small changes (<2 %) are skipped to avoid
    /// constant writes. Returns errors per fan without stopping the others.
    pub fn tick(&mut self, backend: &mut dyn FanBackend, sensors: &[Sensor]) -> Vec<(String, Error)> {
        let mut errors = Vec::new();
        for (id, mode) in &self.modes {
            let duty = match mode {
                FanMode::Auto => continue,
                FanMode::Fixed { duty } => *duty,
                FanMode::Curve { sensor, curve } => match sensors.iter().find(|s| &s.id == sensor) {
                    Some(s) => curve.duty_at(s.value),
                    // Fail safe: no temperature reading means full speed.
                    None => 100,
                },
            };
            if self.last.get(id).is_some_and(|l| l.abs_diff(duty) < 2) {
                continue;
            }
            match backend.set_duty(id, duty) {
                Ok(()) => {
                    self.last.insert(id.clone(), duty);
                }
                Err(e) => errors.push((id.clone(), e)),
            }
        }
        errors
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interpolates() {
        let c = FanCurve::default();
        assert_eq!(c.duty_at(10.0), 30);
        assert_eq!(c.duty_at(40.0), 38); // halfway 30 → 45, rounded
        assert_eq!(c.duty_at(65.0), 65);
        assert_eq!(c.duty_at(120.0), 100);
    }

    #[test]
    fn validates() {
        let mut c = FanCurve::default();
        assert!(c.validate().is_ok());
        c.points[1].temp = 20.0;
        assert!(c.validate().is_err());
    }

    #[test]
    fn gcc_import_scales_pwm() {
        let c = FanCurve::from_gcc_points(&[(0.0, 255), (50.0, 128)]);
        assert_eq!(c.points[0].duty, 100);
        assert_eq!(c.points[1].duty, 50);
    }

    struct Fake(Vec<(String, u8)>);
    impl FanBackend for Fake {
        fn name(&self) -> &'static str { "fake" }
        fn limitation(&self) -> Option<String> { None }
        fn fans(&mut self) -> Vec<FanInfo> { vec![] }
        fn set_duty(&mut self, id: &str, d: u8) -> Result<()> { self.0.push((id.into(), d)); Ok(()) }
        fn set_auto(&mut self, _: &str) -> Result<()> { Ok(()) }
    }

    #[test]
    fn engine_failsafe_and_hysteresis() {
        let mut b = Fake(vec![]);
        let mut e = FanEngine::default();
        e.set_mode(&mut b, "f1", FanMode::Curve { sensor: "temp/cpu".into(), curve: FanCurve::default() }).unwrap();
        e.tick(&mut b, &[]);
        assert_eq!(b.0.last().unwrap().1, 100, "missing sensor must give full speed");
        let s = |v| vec![Sensor { id: "temp/cpu".into(), label: String::new(), kind: crate::sensors::SensorKind::Temperature, value: v, unit: "°C" }];
        e.tick(&mut b, &s(30.0));
        assert_eq!(b.0.last().unwrap().1, 30);
        let n = b.0.len();
        e.tick(&mut b, &s(30.5));
        assert_eq!(b.0.len(), n, "tiny change should not write");
    }
}
