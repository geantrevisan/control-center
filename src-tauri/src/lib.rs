//! Tauri shell: exposes `cc-core` to the web UI as commands and runs the
//! background loop that reads sensors and drives fan curves.

use cc_core::fan::{self, FanBackend, FanEngine, FanInfo, FanMode};
use cc_core::profile::{device_key, Settings};
use cc_core::rgb::layouts::{self, ZoneOverride};
use cc_core::rgb::{self, RgbController, RgbDeviceInfo, ZoneSetting};
use cc_core::sensors::{Sensor, SensorHub};
use cc_core::system::{self, SystemInfo};
use cc_core::Result;
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager, RunEvent, State};

const TICK: Duration = Duration::from_millis(1500);

struct OpenRgb {
    id: String,
    dry_run: bool,
    ctl: Box<dyn RgbController>,
}

struct Fans {
    backend: Box<dyn FanBackend>,
    engine: FanEngine,
}

struct AppState {
    hid: Mutex<Option<hidapi::HidApi>>,
    rgb: Mutex<Option<OpenRgb>>,
    sensors: Mutex<Vec<Sensor>>,
    fans: Mutex<Fans>,
    settings: Mutex<Settings>,
    /// Motherboard model, used to pick the known zone layout.
    board: Option<String>,
}

impl AppState {
    fn with_hid<T>(&self, f: impl FnOnce(&mut hidapi::HidApi) -> Result<T>) -> Result<T> {
        let mut guard = self.hid.lock().unwrap();
        if guard.is_none() {
            *guard = Some(hidapi::HidApi::new()?);
        }
        f(guard.as_mut().unwrap())
    }

    fn rgb_apply(&self, device_id: &str, zones: &[ZoneSetting]) -> Result<Vec<String>> {
        let dry_run = self.settings.lock().unwrap().dry_run;
        let mut rgb = self.rgb.lock().unwrap();
        let stale = rgb.as_ref().is_none_or(|o| o.id != device_id || o.dry_run != dry_run);
        if stale {
            *rgb = None;
            let ctl = self.with_hid(|api| {
                api.refresh_devices()?;
                rgb::open(api, device_id, dry_run)
            })?;
            *rgb = Some(OpenRgb { id: device_id.into(), dry_run, ctl });
        }
        let open = rgb.as_mut().unwrap();
        let result = zones
            .iter()
            .try_for_each(|z| open.ctl.set_zone(z))
            .and_then(|_| open.ctl.apply());
        if let Err(e) = result {
            // Device may have been unplugged; reopen next time.
            *rgb = None;
            return Err(e);
        }
        Ok(open.ctl.packet_log())
    }
}

// ---------------------------------------------------------------- commands

#[tauri::command]
fn system_info() -> SystemInfo {
    system::system_info()
}

#[tauri::command]
fn sensors(state: State<'_, AppState>) -> Vec<Sensor> {
    state.sensors.lock().unwrap().clone()
}

#[tauri::command]
fn rgb_devices(state: State<'_, AppState>) -> Result<Vec<RgbDeviceInfo>> {
    let mut devices = state.with_hid(|api| {
        api.refresh_devices()?;
        Ok(rgb::enumerate(api))
    })?;
    let s = state.settings.lock().unwrap();
    for d in &mut devices {
        let ov = s.zones.get(&device_key(d.vendor_id, d.product_id));
        layouts::apply(d, state.board.as_deref(), ov);
    }
    Ok(devices)
}

/// Programs that would overwrite our colours (Windows Dynamic Lighting, GCC).
#[tauri::command]
fn rgb_conflicts() -> Vec<rgb::conflicts::Conflict> {
    rgb::conflicts::detect()
}

/// Rename a zone and/or show/hide it. `None` leaves that field unchanged.
#[tauri::command]
fn rgb_zone_update(
    state: State<'_, AppState>,
    vendor_id: u16,
    product_id: u16,
    zone: u8,
    name: Option<String>,
    hidden: Option<bool>,
) -> Result<()> {
    let mut s = state.settings.lock().unwrap();
    let entry = s
        .zones
        .entry(device_key(vendor_id, product_id))
        .or_default()
        .entry(zone)
        .or_insert_with(ZoneOverride::default);
    if name.is_some() {
        entry.name = name;
    }
    if hidden.is_some() {
        entry.hidden = hidden;
    }
    s.save()
}

#[tauri::command]
fn rgb_saved(state: State<'_, AppState>, vendor_id: u16, product_id: u16) -> Vec<ZoneSetting> {
    let s = state.settings.lock().unwrap();
    s.active()
        .and_then(|p| p.rgb.get(&device_key(vendor_id, product_id)).cloned())
        .unwrap_or_default()
}

#[tauri::command]
fn rgb_apply(
    state: State<'_, AppState>,
    device: RgbDeviceInfo,
    zones: Vec<ZoneSetting>,
) -> Result<Vec<String>> {
    let log = state.rgb_apply(&device.id, &zones)?;
    let mut s = state.settings.lock().unwrap();
    s.active_mut().rgb.insert(device_key(device.vendor_id, device.product_id), zones);
    s.save()?;
    Ok(log)
}

#[derive(Serialize)]
struct FanState {
    backend: &'static str,
    limitation: Option<String>,
    fans: Vec<FanInfo>,
    modes: std::collections::HashMap<String, FanMode>,
}

#[tauri::command]
fn fans(state: State<'_, AppState>) -> FanState {
    let mut f = state.fans.lock().unwrap();
    FanState {
        backend: f.backend.name(),
        limitation: f.backend.limitation(),
        fans: f.backend.fans(),
        modes: f.engine.modes.clone(),
    }
}

#[tauri::command]
fn fan_set_mode(state: State<'_, AppState>, id: String, mode: FanMode) -> Result<()> {
    {
        let mut f = state.fans.lock().unwrap();
        let Fans { backend, engine } = &mut *f;
        engine.set_mode(backend.as_mut(), &id, mode.clone())?;
    }
    let mut s = state.settings.lock().unwrap();
    s.active_mut().fans.insert(id, mode);
    s.save()
}

#[derive(Serialize)]
struct SettingsView {
    dry_run: bool,
    config_path: String,
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> SettingsView {
    SettingsView {
        dry_run: state.settings.lock().unwrap().dry_run,
        config_path: Settings::path().display().to_string(),
    }
}

#[tauri::command]
fn set_dry_run(state: State<'_, AppState>, value: bool) -> Result<()> {
    let mut s = state.settings.lock().unwrap();
    s.dry_run = value;
    s.save()?;
    drop(s);
    *state.rgb.lock().unwrap() = None; // reopen with the new mode
    Ok(())
}

// ------------------------------------------------------------------ setup

/// Re-apply the saved profile at start-up.
fn restore(state: &AppState) {
    let settings = state.settings.lock().unwrap().clone();
    let Some(profile) = settings.active().cloned() else { return };

    {
        let mut f = state.fans.lock().unwrap();
        let Fans { backend, engine } = &mut *f;
        for (id, mode) in &profile.fans {
            if let Err(e) = engine.set_mode(backend.as_mut(), id, mode.clone()) {
                log::warn!("restore fan {id}: {e}");
            }
        }
    }

    if settings.dry_run {
        return;
    }
    let devices = state.with_hid(|api| Ok(rgb::enumerate(api))).unwrap_or_default();
    for d in devices {
        if let Some(zones) = profile.rgb.get(&device_key(d.vendor_id, d.product_id)) {
            if let Err(e) = state.rgb_apply(&d.id, zones) {
                log::warn!("restore rgb {}: {e}", d.id);
            }
        }
    }
}

fn spawn_monitor(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let mut hub = SensorHub::new();
        loop {
            std::thread::sleep(TICK);
            let mut readings = hub.read();
            let state = app.state::<AppState>();
            {
                let mut f = state.fans.lock().unwrap();
                let Fans { backend, engine } = &mut *f;
                readings.extend(backend.sensors());
                for (id, e) in engine.tick(backend.as_mut(), &readings) {
                    log::warn!("fan {id}: {e}");
                }
            }
            *state.sensors.lock().unwrap() = readings.clone();
            let _ = app.emit("sensors", &readings);
        }
    });
}

/// Give fans back to the firmware when the app exits.
fn release_fans(state: &AppState) {
    let mut f = state.fans.lock().unwrap();
    let ids: Vec<String> = f.engine.modes.keys().cloned().collect();
    for id in ids {
        let _ = f.backend.set_auto(&id);
    }
}

pub fn run() {
    let state = AppState {
        hid: Mutex::new(None),
        rgb: Mutex::new(None),
        sensors: Mutex::new(Vec::new()),
        fans: Mutex::new(Fans { backend: fan::default_backend(), engine: FanEngine::default() }),
        settings: Mutex::new(Settings::load()),
        board: system::board_info().1,
    };

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(state)
        .setup(|app| {
            restore(&app.state::<AppState>());
            spawn_monitor(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            system_info,
            sensors,
            rgb_devices,
            rgb_saved,
            rgb_apply,
            rgb_zone_update,
            rgb_conflicts,
            fans,
            fan_set_mode,
            get_settings,
            set_dry_run,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build app");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            release_fans(&handle.state::<AppState>());
        }
    });
}
