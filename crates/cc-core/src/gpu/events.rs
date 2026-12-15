//! Graphics driver error history: driver resets, driver errors and hardware
//! (WHEA / MCE) errors, read from the system log. Slow-ish (a process spawn),
//! so call it on demand, not every sensor tick.

use serde::{Deserialize, Serialize};

/// Look back this many days.
pub const WINDOW_DAYS: u32 = 30;
const MAX_EVENTS: usize = 50;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum EventKind {
    /// The driver stopped responding and Windows/the kernel restarted it (TDR).
    Reset,
    /// Error logged by the graphics driver.
    Error,
    /// Warning logged by the graphics driver.
    Warning,
    /// Hardware error reported by the platform (WHEA on Windows, MCE on Linux).
    Hardware,
}

#[derive(Debug, Clone, Serialize)]
pub struct GpuEvent {
    /// RFC 3339.
    pub time: String,
    pub kind: EventKind,
    pub source: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GpuErrors {
    /// False when the log could not be read (shown as "indisponível", never as
    /// "no errors").
    pub available: bool,
    /// Where the events came from, for the UI.
    pub source: String,
    pub window_days: u32,
    pub resets: u32,
    pub errors: u32,
    pub warnings: u32,
    pub hardware: u32,
    /// Windows writes a dump to LiveKernelReports when the GPU hangs.
    pub hang_dumps: u32,
    /// Newest first, at most 50.
    pub events: Vec<GpuEvent>,
}

impl GpuErrors {
    fn unavailable(source: &str) -> Self {
        Self::from_events(false, source, Vec::new(), 0)
    }

    fn from_events(available: bool, source: &str, mut events: Vec<GpuEvent>, hang_dumps: u32) -> Self {
        events.sort_by(|a, b| b.time.cmp(&a.time));
        let count = |k: EventKind| events.iter().filter(|e| e.kind == k).count() as u32;
        let (resets, errors, warnings, hardware) =
            (count(EventKind::Reset), count(EventKind::Error), count(EventKind::Warning), count(EventKind::Hardware));
        events.truncate(MAX_EVENTS);
        Self {
            available,
            source: source.into(),
            window_days: WINDOW_DAYS,
            resets,
            errors,
            warnings,
            hardware,
            hang_dumps,
            events,
        }
    }
}

pub fn read() -> GpuErrors {
    #[cfg(windows)]
    return windows::read();
    #[cfg(target_os = "linux")]
    return linux::read();
    #[cfg(not(any(windows, target_os = "linux")))]
    GpuErrors::unavailable("não suportado neste sistema")
}

#[derive(Deserialize)]
#[allow(dead_code)]
struct RawEvent {
    time: String,
    provider: String,
    id: u32,
    level: u8,
    message: Option<String>,
}

#[cfg(windows)]
mod windows {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    /// Display 4101 = "driver stopped responding and has recovered" (TDR).
    /// Driver providers: AMD (amdkmdag/amdwddmg), NVIDIA (nvlddmkm), Intel (igfx*).
    fn script() -> String {
        let ms = u64::from(WINDOW_DAYS) * 86_400_000;
        format!(
            r#"$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$q="*[System[TimeCreated[timediff(@SystemTime) <= {ms}] and ((Provider[@Name='Display'] and EventID=4101) or (Provider[@Name='Microsoft-Windows-WHEA-Logger' or @Name='amdkmdag' or @Name='amdwddmg' or @Name='nvlddmkm' or @Name='igfx' or @Name='igfxn'] and (Level=1 or Level=2 or Level=3)))]]"
$e=@(Get-WinEvent -LogName System -FilterXPath $q -MaxEvents 200 | ForEach-Object {{ [pscustomobject]@{{time=$_.TimeCreated.ToUniversalTime().ToString('o');provider=$_.ProviderName;id=$_.Id;level=$_.Level;message=$_.Message}} }})
ConvertTo-Json -InputObject $e -Compress -Depth 2"#
        )
    }

    pub fn read() -> GpuErrors {
        const SOURCE: &str = "Log de eventos do Windows (Sistema)";
        let out = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script()])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        let Ok(out) = out else { return GpuErrors::unavailable(SOURCE) };
        let text = String::from_utf8_lossy(&out.stdout);
        let text = text.trim().trim_start_matches('\u{feff}');
        let raw: Vec<RawEvent> = if text.is_empty() {
            Vec::new()
        } else {
            match serde_json::from_str(text) {
                Ok(v) => v,
                Err(e) => {
                    log::warn!("gpu events: {e}");
                    return GpuErrors::unavailable(SOURCE);
                }
            }
        };
        let events = raw.into_iter().map(classify).collect();
        GpuErrors::from_events(true, SOURCE, events, hang_dumps())
    }

    pub(super) fn classify(r: RawEvent) -> GpuEvent {
        let kind = match (r.provider.as_str(), r.id, r.level) {
            ("Display", 4101, _) => EventKind::Reset,
            ("Microsoft-Windows-WHEA-Logger", _, _) => EventKind::Hardware,
            (_, _, 3) => EventKind::Warning,
            _ => EventKind::Error,
        };
        let message = r
            .message
            .map(|m| m.split_whitespace().collect::<Vec<_>>().join(" "))
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| format!("Evento {} sem descrição", r.id));
        GpuEvent { time: r.time, kind, source: r.provider, message }
    }

    /// GPU hang dumps (WATCHDOG) from the last window. Needs admin; 0 otherwise.
    fn hang_dumps() -> u32 {
        let since = std::time::SystemTime::now() - std::time::Duration::from_secs(u64::from(WINDOW_DAYS) * 86_400);
        let Ok(dir) = std::fs::read_dir(r"C:\Windows\LiveKernelReports\WATCHDOG") else { return 0 };
        dir.flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x.eq_ignore_ascii_case("dmp")))
            .filter(|e| e.metadata().and_then(|m| m.modified()).is_ok_and(|t| t >= since))
            .count() as u32
    }
}

#[cfg(target_os = "linux")]
mod linux {
    use super::*;
    use std::process::Command;

    pub fn read() -> GpuErrors {
        const SOURCE: &str = "Log do kernel (journalctl -k)";
        let since = format!("-{WINDOW_DAYS}d");
        let Ok(out) = Command::new("journalctl")
            .args(["-k", "--since", &since, "-o", "short-iso", "--no-pager", "-q"])
            .output()
        else {
            return GpuErrors::unavailable(SOURCE);
        };
        if !out.status.success() {
            return GpuErrors::unavailable(SOURCE);
        }
        let text = String::from_utf8_lossy(&out.stdout);
        let events = text.lines().filter_map(classify).collect();
        GpuErrors::from_events(true, SOURCE, events, 0)
    }

    /// `2026-12-14T21:59:12-0300 host kernel: amdgpu 0000:03:00.0: ...`
    pub(super) fn classify(line: &str) -> Option<GpuEvent> {
        let (time, rest) = line.split_once(' ')?;
        let msg = rest.split_once("kernel: ").map(|(_, m)| m).unwrap_or(rest);
        let l = msg.to_ascii_lowercase();
        let (kind, source) = if l.contains("nvrm: xid") {
            (EventKind::Error, "nvidia")
        } else if l.contains("amdgpu") || l.contains("[drm]") || l.contains("i915") || l.contains("xe ") {
            let src = if l.contains("amdgpu") { "amdgpu" } else if l.contains("i915") { "i915" } else { "drm" };
            if l.contains("gpu reset") || l.contains("reset succeeded") || l.contains("gpu hang") {
                (EventKind::Reset, src)
            } else if l.contains("timeout") || l.contains("page fault") || l.contains("error") || l.contains("failed") {
                (EventKind::Error, src)
            } else {
                return None;
            }
        } else if l.contains("mce:") || l.contains("hardware error") || l.contains("aer:") {
            (EventKind::Hardware, "kernel")
        } else {
            return None;
        };
        Some(GpuEvent { time: time.to_string(), kind, source: source.into(), message: msg.trim().to_string() })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ev(time: &str, kind: EventKind) -> GpuEvent {
        GpuEvent { time: time.into(), kind, source: "t".into(), message: "m".into() }
    }

    #[test]
    fn counts_and_orders_newest_first() {
        let e = GpuErrors::from_events(
            true,
            "t",
            vec![ev("2026-12-01T00:00:00Z", EventKind::Reset), ev("2026-12-10T00:00:00Z", EventKind::Error)],
            0,
        );
        assert_eq!((e.resets, e.errors, e.warnings), (1, 1, 0));
        assert_eq!(e.events[0].time, "2026-12-10T00:00:00Z");
    }

    #[cfg(windows)]
    #[test]
    fn windows_json() {
        // Shape produced by the PowerShell script (one element still comes as an array).
        let raw: Vec<RawEvent> = serde_json::from_str(
            r#"[{"time":"2026-12-15T00:59:12.2218986Z","provider":"Display","id":4101,"level":3,"message":"O driver de vídeo amdkmdag parou de responder\r\n e foi recuperado."},
                {"time":"2026-12-14T00:00:00Z","provider":"Microsoft-Windows-WHEA-Logger","id":17,"level":3,"message":null}]"#,
        )
        .unwrap();
        let e: Vec<GpuEvent> = raw.into_iter().map(windows::classify).collect();
        assert_eq!(e[0].kind, EventKind::Reset);
        assert_eq!(e[0].message, "O driver de vídeo amdkmdag parou de responder e foi recuperado.");
        assert_eq!(e[1].kind, EventKind::Hardware);
        assert_eq!(e[1].message, "Evento 17 sem descrição");
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn linux_lines() {
        let r = linux::classify("2026-12-14T21:59:12-0300 pc kernel: amdgpu 0000:03:00.0: amdgpu: GPU reset succeeded").unwrap();
        assert_eq!(r.kind, EventKind::Reset);
        assert!(linux::classify("2026-12-14T21:59:12-0300 pc kernel: usb 1-1: new device").is_none());
    }
}
