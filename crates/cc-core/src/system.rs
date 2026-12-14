//! Basic system / motherboard identification.

use serde::Serialize;
use sysinfo::{Disks, System};

#[derive(Debug, Clone, Serialize)]
pub struct SystemInfo {
    pub os: String,
    pub os_version: String,
    pub hostname: String,
    pub board_vendor: Option<String>,
    pub board_name: Option<String>,
    pub bios_version: Option<String>,
    pub cpu: String,
    pub cpu_cores: usize,
    pub memory_total: u64,
    pub disks: Vec<DiskInfo>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DiskInfo {
    pub name: String,
    pub mount: String,
    pub file_system: String,
    pub total: u64,
    pub available: u64,
    pub removable: bool,
}

pub fn system_info() -> SystemInfo {
    let mut sys = System::new();
    sys.refresh_cpu_all();
    sys.refresh_memory();
    let cpu = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .unwrap_or_default();
    let board = board_info();
    let disks = Disks::new_with_refreshed_list()
        .iter()
        .map(|d| DiskInfo {
            name: d.name().to_string_lossy().into_owned(),
            mount: d.mount_point().to_string_lossy().into_owned(),
            file_system: d.file_system().to_string_lossy().into_owned(),
            total: d.total_space(),
            available: d.available_space(),
            removable: d.is_removable(),
        })
        .collect();

    SystemInfo {
        os: System::name().unwrap_or_else(|| std::env::consts::OS.into()),
        os_version: System::long_os_version().unwrap_or_default(),
        hostname: System::host_name().unwrap_or_default(),
        board_vendor: board.0,
        board_name: board.1,
        bios_version: board.2,
        cpu,
        cpu_cores: sys.cpus().len(),
        memory_total: sys.total_memory(),
        disks,
    }
}

/// (vendor, board name, BIOS version)
pub type Board = (Option<String>, Option<String>, Option<String>);

#[cfg(target_os = "linux")]
pub fn board_info() -> Board {
    let read = |f: &str| {
        std::fs::read_to_string(format!("/sys/class/dmi/id/{f}"))
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };
    (read("board_vendor"), read("board_name"), read("bios_version"))
}

#[cfg(windows)]
pub fn board_info() -> Board {
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};
    let Ok(key) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(r"HARDWARE\DESCRIPTION\System\BIOS")
    else {
        return (None, None, None);
    };
    let get = |n: &str| key.get_value::<String, _>(n).ok().map(|s| s.trim().to_string());
    (get("BaseBoardManufacturer"), get("BaseBoardProduct"), get("BIOSVersion"))
}

#[cfg(target_os = "macos")]
pub fn board_info() -> Board {
    let model = std::process::Command::new("sysctl")
        .args(["-n", "hw.model"])
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string());
    (Some("Apple".into()), model, None)
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn board_info() -> Board {
    (None, None, None)
}

/// True when the board looks like a GIGABYTE/AORUS motherboard.
pub fn is_gigabyte_board(info: &SystemInfo) -> bool {
    info.board_vendor
        .as_deref()
        .map(|v| v.to_ascii_lowercase().contains("gigabyte"))
        .unwrap_or(false)
}
