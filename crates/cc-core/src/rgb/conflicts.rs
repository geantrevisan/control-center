//! Other software that also drives the lighting controller and would
//! overwrite our colours.
//!
//! Found on a B760M GAMING WIFI: Windows Dynamic Lighting was on (system
//! accent colour) and GIGABYTE's `GBT_DL_LIB` bridge kept re-applying it,
//! so our packets were accepted but the LEDs went back to blue.

use serde::Serialize;
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System};

#[derive(Debug, Clone, Serialize)]
pub struct Conflict {
    /// Stable id for the UI (e.g. "dynamic_lighting").
    pub id: &'static str,
    pub title: String,
    pub fix: String,
}

/// Process names (lower case, without `.exe`) that write to the controller.
const PROCESSES: &[(&str, &str, &str, &str)] = &[
    (
        "gbt_dl_lib",
        "gbt_dl_lib",
        "Ponte de Iluminação Dinâmica da GIGABYTE (GBT_DL_LIB) em execução",
        "Ela reaplica a cor do Windows por cima das suas. Desligue a Iluminação Dinâmica do Windows ou feche o GIGABYTE Control Center.",
    ),
    (
        "gcc",
        "gigabyte_control_center",
        "GIGABYTE Control Center em execução",
        "O programa oficial pode sobrescrever as cores. Feche-o pela bandeja do sistema.",
    ),
];

pub fn detect() -> Vec<Conflict> {
    let mut out = Vec::new();

    let mut sys = System::new();
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());
    for (proc_name, id, title, fix) in PROCESSES {
        let running = sys.processes().values().any(|p| {
            let n = p.name().to_string_lossy().to_ascii_lowercase();
            n.trim_end_matches(".exe") == *proc_name
        });
        if running {
            out.push(Conflict { id, title: (*title).into(), fix: (*fix).into() });
        }
    }

    if dynamic_lighting_enabled() {
        out.push(Conflict {
            id: "dynamic_lighting",
            title: "Iluminação Dinâmica do Windows está ligada".into(),
            fix: "Em Configurações > Personalização > Iluminação dinâmica, desligue \"Usar Iluminação Dinâmica nos meus dispositivos\" (ou só para a placa-mãe).".into(),
        });
    }
    out
}

#[cfg(windows)]
fn dynamic_lighting_enabled() -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Lighting")
        .and_then(|k| k.get_value::<u32, _>("AmbientLightingEnabled"))
        .map(|v| v != 0)
        .unwrap_or(false)
}

#[cfg(not(windows))]
fn dynamic_lighting_enabled() -> bool {
    false
}
