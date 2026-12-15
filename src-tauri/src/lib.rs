//! Tauri shell: exposes `cc-core` to the web UI as commands and runs the
//! background loop that reads sensors and drives fan curves.

use cc_core::fan::{self, FanBackend, FanEngine, FanInfo, FanMode};
use cc_core::gpu::{self, events::GpuErrors, GpuHub, GpuStatus};
use cc_core::profile::{device_key, AppPrefs, Profile, Settings};
use cc_core::rgb::layouts::{self, ZoneOverride};
use cc_core::rgb::{self, RgbController, RgbDeviceInfo, ZoneSetting};
use cc_core::sensors::{Sensor, SensorHub};
use cc_core::system::{self, SystemInfo};
use cc_core::Result;
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, RunEvent, State, WindowEvent};

mod autostart;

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
    gpus: Mutex<Vec<GpuStatus>>,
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
fn gpus(state: State<'_, AppState>) -> Vec<GpuStatus> {
    state.gpus.lock().unwrap().clone()
}

/// Reads the system log (spawns a process): kept off the UI thread.
#[tauri::command]
async fn gpu_errors() -> GpuErrors {
    tauri::async_runtime::spawn_blocking(gpu::events::read)
        .await
        .unwrap_or_else(|e| {
            log::warn!("gpu errors: {e}");
            gpu::events::read()
        })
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
    app: AppPrefs,
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> SettingsView {
    let s = state.settings.lock().unwrap();
    SettingsView { dry_run: s.dry_run, config_path: Settings::path().display().to_string(), app: s.app.clone() }
}

/// Tray / start-up behaviour. Registers or removes the start-up entry when it changes.
#[tauri::command]
fn set_app_prefs(state: State<'_, AppState>, prefs: AppPrefs) -> Result<AppPrefs> {
    let mut s = state.settings.lock().unwrap();
    if prefs.autostart != s.app.autostart {
        autostart::set(prefs.autostart)?;
    }
    s.app = prefs;
    s.save()?;
    Ok(s.app.clone())
}

// ---------------------------------------------------------------- profiles

#[derive(Serialize)]
struct ProfileSummary {
    name: String,
    /// RGB zones saved, across devices.
    rgb_zones: usize,
    /// Fans with a saved mode.
    fans: usize,
}

#[derive(Serialize)]
struct ProfilesView {
    active: String,
    profiles: Vec<ProfileSummary>,
}

fn profiles_view(s: &Settings) -> ProfilesView {
    ProfilesView {
        active: s.active_profile.clone(),
        profiles: s
            .profiles
            .iter()
            .map(|p| ProfileSummary {
                name: p.name.clone(),
                rgb_zones: p.rgb.values().map(Vec::len).sum(),
                fans: p.fans.len(),
            })
            .collect(),
    }
}

#[tauri::command]
fn profiles_list(state: State<'_, AppState>) -> ProfilesView {
    profiles_view(&state.settings.lock().unwrap())
}

/// New profile; with `copy_from` it duplicates that one.
#[tauri::command]
fn profile_create(state: State<'_, AppState>, name: String, copy_from: Option<String>) -> Result<ProfilesView> {
    let mut s = state.settings.lock().unwrap();
    s.create_profile(&name, copy_from.as_deref())?;
    s.save()?;
    Ok(profiles_view(&s))
}

#[tauri::command]
fn profile_rename(state: State<'_, AppState>, old: String, new: String) -> Result<ProfilesView> {
    let mut s = state.settings.lock().unwrap();
    s.rename_profile(&old, &new)?;
    s.save()?;
    Ok(profiles_view(&s))
}

#[tauri::command]
fn profile_delete(state: State<'_, AppState>, name: String) -> Result<ProfilesView> {
    let (was_active, profile) = {
        let mut s = state.settings.lock().unwrap();
        let was_active = s.active_profile == name;
        s.delete_profile(&name)?;
        s.save()?;
        (was_active, s.active().cloned())
    };
    if let (true, Some(p)) = (was_active, profile) {
        apply_profile(&state, &p);
    }
    Ok(profiles_view(&state.settings.lock().unwrap()))
}

/// Make a profile active and apply its fans and lighting now.
#[tauri::command]
fn profile_activate(state: State<'_, AppState>, name: String) -> Result<Vec<String>> {
    let profile = {
        let mut s = state.settings.lock().unwrap();
        let p = s.set_active(&name)?.clone();
        s.save()?;
        p
    };
    Ok(apply_profile(&state, &profile))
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

/// Apply a profile: its fan modes (other fans go back to the BIOS) and its
/// lighting. Returns the problems found, if any, without stopping.
fn apply_profile(state: &AppState, profile: &Profile) -> Vec<String> {
    let mut problems = Vec::new();
    {
        let mut f = state.fans.lock().unwrap();
        let Fans { backend, engine } = &mut *f;
        let current: Vec<String> = engine.modes.keys().cloned().collect();
        for id in current.iter().filter(|id| !profile.fans.contains_key(*id)) {
            if let Err(e) = engine.set_mode(backend.as_mut(), id, FanMode::Auto) {
                problems.push(format!("ventoinha {id}: {e}"));
            }
        }
        for (id, mode) in &profile.fans {
            if let Err(e) = engine.set_mode(backend.as_mut(), id, mode.clone()) {
                problems.push(format!("ventoinha {id}: {e}"));
            }
        }
    }

    if state.settings.lock().unwrap().dry_run {
        return problems;
    }
    let devices = state.with_hid(|api| Ok(rgb::enumerate(api))).unwrap_or_default();
    for d in devices {
        if let Some(zones) = profile.rgb.get(&device_key(d.vendor_id, d.product_id)) {
            if let Err(e) = state.rgb_apply(&d.id, zones) {
                problems.push(format!("RGB {}: {e}", d.name));
            }
        }
    }
    for p in &problems {
        log::warn!("apply profile {}: {p}", profile.name);
    }
    problems
}

/// Re-apply the saved profile at start-up.
fn restore(state: &AppState) {
    let profile = state.settings.lock().unwrap().active().cloned();
    if let Some(p) = profile {
        apply_profile(state, &p);
    }
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Abrir Control Center", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Sair (ventoinhas voltam ao BIOS)", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Control Center")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| match ev.id().as_ref() {
            "open" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn spawn_monitor(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let mut hub = SensorHub::new();
        // The vendor GPU libraries stay on this thread.
        let mut gpu_hub = GpuHub::new();
        loop {
            std::thread::sleep(TICK);
            let mut readings = hub.read();
            let gpus = gpu_hub.read();
            // GPU temperatures join the shared list, so a case fan curve can follow them.
            readings.extend(gpus.iter().flat_map(GpuStatus::sensors));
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
            *state.gpus.lock().unwrap() = gpus.clone();
            let _ = app.emit("gpus", &gpus);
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
        gpus: Mutex::new(Vec::new()),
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
            if let Err(e) = setup_tray(app) {
                log::warn!("tray: {e}");
            }
            // The window starts hidden (no flash); stay in the tray only when the
            // system launched us and the user asked for that.
            let prefs = app.state::<AppState>().settings.lock().unwrap().app.clone();
            // Keep the start-up entry in step with the setting: it also points the
            // entry at this exe after an update or a move.
            if prefs.autostart {
                if let Err(e) = autostart::set(true) {
                    log::warn!("autostart: {e}");
                }
            }
            if !(autostart::launched_minimized() && prefs.start_minimized) {
                show_main(app.handle());
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let to_tray = window.state::<AppState>().settings.lock().unwrap().app.close_to_tray;
                if to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            system_info,
            sensors,
            gpus,
            gpu_errors,
            rgb_devices,
            rgb_saved,
            rgb_apply,
            rgb_zone_update,
            rgb_conflicts,
            fans,
            fan_set_mode,
            get_settings,
            set_dry_run,
            set_app_prefs,
            profiles_list,
            profile_create,
            profile_rename,
            profile_delete,
            profile_activate,
        ])
        .build(tauri::generate_context!())
        .expect("failed to build app");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            release_fans(&handle.state::<AppState>());
        }
    });
}
