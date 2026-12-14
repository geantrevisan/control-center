//! Start with the system. Windows needs an elevated logon task (the app
//! requires administrator, and the Run key cannot elevate without a prompt).

use cc_core::{Error, Result};

const NAME: &str = "Control Center";
/// Command-line flag used when the system starts the app.
pub const MINIMIZED_FLAG: &str = "--minimized";

fn exe() -> Result<String> {
    Ok(std::env::current_exe()?.display().to_string())
}

#[cfg(windows)]
pub fn set(enabled: bool) -> Result<()> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut cmd = Command::new("schtasks");
    if enabled {
        let tr = format!("\"{}\" {MINIMIZED_FLAG}", exe()?);
        cmd.args(["/Create", "/F", "/SC", "ONLOGON", "/RL", "HIGHEST", "/TN", NAME, "/TR", &tr]);
    } else {
        cmd.args(["/Delete", "/F", "/TN", NAME]);
    }
    let out = cmd.creation_flags(CREATE_NO_WINDOW).output()?;
    // Deleting a task that does not exist is fine.
    if !out.status.success() && enabled {
        return Err(Error::Unsupported(format!(
            "não foi possível criar a tarefa de inicialização: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        )));
    }
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn set(enabled: bool) -> Result<()> {
    let dir = dirs::config_dir().ok_or_else(|| Error::NotFound("config dir".into()))?.join("autostart");
    let file = dir.join("control-center.desktop");
    if enabled {
        std::fs::create_dir_all(&dir)?;
        std::fs::write(
            &file,
            format!(
                "[Desktop Entry]\nType=Application\nName={NAME}\nExec=\"{}\" {MINIMIZED_FLAG}\nX-GNOME-Autostart-enabled=true\n",
                exe()?
            ),
        )?;
    } else if file.exists() {
        std::fs::remove_file(file)?;
    }
    Ok(())
}

#[cfg(target_os = "macos")]
pub fn set(enabled: bool) -> Result<()> {
    let dir = dirs::home_dir().ok_or_else(|| Error::NotFound("home".into()))?.join("Library/LaunchAgents");
    let file = dir.join("dev.controlcenter.app.plist");
    if enabled {
        std::fs::create_dir_all(&dir)?;
        std::fs::write(
            &file,
            format!(
                r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>dev.controlcenter.app</string>
<key>ProgramArguments</key><array><string>{}</string><string>{MINIMIZED_FLAG}</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
"#,
                exe()?
            ),
        )?;
    } else if file.exists() {
        std::fs::remove_file(file)?;
    }
    Ok(())
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
pub fn set(_: bool) -> Result<()> {
    Err(Error::Unsupported("início automático não suportado neste sistema".into()))
}

pub fn launched_minimized() -> bool {
    std::env::args().any(|a| a == MINIMIZED_FLAG)
}
