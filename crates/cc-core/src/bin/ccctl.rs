//! `ccctl` - command-line front end, handy for headless Linux and for
//! validating the RGB protocol.
//!
//! ```text
//! ccctl info
//! ccctl sensors
//! ccctl fans
//! ccctl fan <id> auto|<duty%>
//! ccctl superio            (Windows: read the ITE chip through PawnIO, read-only)
//! ccctl superio test <fan 1-6> <duty%> [seconds]   (manual for a few seconds, then restore)
//! ccctl rgb list
//! ccctl rgb set <zone|all> <effect> [#rrggbb] [brightness%] [speed1-10] [--write]
//! ```
//! `rgb set` is a dry run (prints packets) unless `--write` is given.

use cc_core::fan::{self, FanMode};
use cc_core::gpu;
use cc_core::rgb::{self, Color, Effect, ZoneSetting};
use cc_core::sensors::SensorHub;
use cc_core::{system, Error, Result};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Err(e) = run(&args) {
        eprintln!("error: {e}");
        std::process::exit(1);
    }
}

fn run(args: &[String]) -> Result<()> {
    let a: Vec<&str> = args.iter().map(String::as_str).collect();
    match a.as_slice() {
        ["info"] => {
            println!("{}", serde_json::to_string_pretty(&system::system_info())?);
        }
        ["sensors"] => {
            let mut hub = SensorHub::new();
            std::thread::sleep(std::time::Duration::from_millis(300));
            for s in hub.read() {
                println!("{:<28} {:>9.1} {:<4} {}", s.id, s.value, s.unit, s.label);
            }
        }
        ["gpu"] => {
            let mut hub = gpu::GpuHub::new();
            println!("{}", serde_json::to_string_pretty(&hub.read())?);
        }
        ["gpu", "errors"] => {
            println!("{}", serde_json::to_string_pretty(&gpu::events::read())?);
        }
        ["fans"] => {
            let mut b = fan::default_backend();
            if let Some(l) = b.limitation() {
                println!("note: {l}");
            }
            for f in b.fans() {
                println!(
                    "{:<20} rpm={:<6} duty={:<4} {}{}",
                    f.id,
                    f.rpm.map_or("-".into(), |r| r.to_string()),
                    f.duty.map_or("-".into(), |d| format!("{d}%")),
                    f.label,
                    if f.controllable { "" } else { " (read-only)" }
                );
            }
        }
        ["fan", id, mode] => {
            let mut b = fan::default_backend();
            let mut engine = fan::FanEngine::default();
            let m = if *mode == "auto" {
                FanMode::Auto
            } else {
                FanMode::Fixed { duty: mode.trim_end_matches('%').parse().map_err(|_| Error::Invalid(mode.to_string()))? }
            };
            engine.set_mode(b.as_mut(), id, m)?;
            for (id, e) in engine.tick(b.as_mut(), &[]) {
                return Err(Error::Invalid(format!("{id}: {e}")));
            }
        }
        ["rgb", "list"] => {
            let api = hidapi::HidApi::new()?;
            let devs = rgb::enumerate(&api);
            if devs.is_empty() {
                println!("no supported RGB controller found");
            }
            for d in devs {
                println!("{:04x}:{:04x} {} [{}]\n  {}", d.vendor_id, d.product_id, d.name, d.driver, d.id);
            }
        }
        ["rgb", "set", rest @ ..] => rgb_set(rest)?,
        ["superio"] => superio()?,
        ["superio", "test", fan, duty, rest @ ..] => superio_test(fan, duty, rest.first().copied())?,
        _ => {
            eprintln!("usage: ccctl info | sensors | gpu | gpu errors | fans | fan <id> auto|<duty> | rgb list | rgb set <zone|all> <effect> [#rrggbb] [bri%] [speed] [--write]");
            std::process::exit(2);
        }
    }
    Ok(())
}

fn rgb_set(rest: &[&str]) -> Result<()> {
    let write = rest.contains(&"--write");
    let pos: Vec<&str> = rest.iter().copied().filter(|s| *s != "--write").collect();
    let [zone, effect, more @ ..] = pos.as_slice() else {
        return Err(Error::Invalid("rgb set <zone|all> <effect> ...".into()));
    };
    let effect = Effect::parse(effect)?;
    let color = more.first().map(|c| Color::parse(c)).transpose()?.unwrap_or(Color::new(255, 0, 0));
    let num = |i: usize, d: u8| -> Result<u8> {
        more.get(i).map_or(Ok(d), |v| v.trim_end_matches('%').parse().map_err(|_| Error::Invalid(v.to_string())))
    };
    let (brightness, speed) = (num(1, 100)?, num(2, 5)?);

    if write {
        for c in rgb::conflicts::detect() {
            eprintln!("aviso: {}\n  {}", c.title, c.fix);
        }
    }
    let api = hidapi::HidApi::new()?;
    let dev = rgb::enumerate(&api).into_iter().next().ok_or_else(|| Error::NotFound("RGB controller".into()))?;
    let mut ctl = rgb::open(&api, &dev.id, !write)?;
    let zones: Vec<u8> = if *zone == "all" {
        dev.zones.iter().map(|z| z.index).collect()
    } else {
        vec![zone.parse().map_err(|_| Error::Invalid(zone.to_string()))?]
    };
    for z in zones {
        ctl.set_zone(&ZoneSetting { zone: z, effect, color, brightness, speed })?;
    }
    ctl.apply()?;
    println!("{}", if write { "written to device:" } else { "dry run (add --write to send):" });
    for l in ctl.packet_log() {
        println!("  {l}");
    }
    Ok(())
}

#[cfg(windows)]
fn superio() -> Result<()> {
    use cc_core::superio::{ite, pawnio::PawnIo};
    let mut bus = PawnIo::open(None)?;
    let chips = ite::detect(&mut bus)?;
    if chips.is_empty() {
        println!("nenhum chip ITE reconhecido em 0x2E/0x4E");
    }
    for chip in chips {
        let s = ite::Ec::bind(&mut bus, chip)?.snapshot()?;
        println!(
            "{} rev {} porta {:#x} base {:#x} vendor {:#04x} banco {} 0x13={:#04x}",
            s.chip.model.name, s.chip.revision, s.chip.config_port, s.chip.base, s.vendor, s.bank, s.fan_main_ctrl
        );
        for f in &s.fans {
            println!(
                "  fan{} rpm={:<6} {} ctrl={:#04x} duty={:#04x} ({}%)",
                f.index + 1,
                f.rpm.map_or("-".into(), |r| r.to_string()),
                if f.automatic { "auto  " } else { "manual" },
                f.control_raw, f.duty_raw, f.duty_pct
            );
        }
        let t: Vec<String> = s.temps.iter().map(|t| t.map_or("-".into(), |v| format!("{v}°C"))).collect();
        println!("  temps: {}", t.join("  "));
        let v: Vec<String> = s.voltages.iter().map(|v| format!("{v:.3}")).collect();
        println!("  volts: {}", v.join("  "));
    }
    Ok(())
}

#[cfg(windows)]
fn superio_test(fan: &str, duty: &str, secs: Option<&str>) -> Result<()> {
    use cc_core::superio::{ite, pawnio::PawnIo};
    let bad = |s: &str| Error::Invalid(s.to_string());
    let idx: usize = fan.parse::<usize>().map_err(|_| bad(fan))?.checked_sub(1).ok_or_else(|| bad(fan))?;
    let pct: u32 = duty.trim_end_matches('%').parse().map_err(|_| bad(duty))?;
    if !(30..=100).contains(&pct) {
        return Err(Error::Invalid("no teste o duty fica entre 30% e 100% (não paramos ventoinhas)".into()));
    }
    let secs: u64 = secs.map_or(Ok(8), |s| s.parse().map_err(|_| bad(s)))?.clamp(1, 30);

    let mut bus = PawnIo::open(None)?;
    let chip = ite::detect(&mut bus)?.into_iter().next().ok_or_else(|| Error::NotFound("chip ITE".into()))?;
    let mut ec = ite::Ec::bind(&mut bus, chip)?;
    let saved = ec.save_pwm(idx)?;
    println!("fan{}: original ctrl={:#04x} duty={:#04x} 0x13bit={}", idx + 1, saved.ctrl, saved.duty, saved.main_bit);
    println!("antes: {:?} rpm", ec.fan_rpm(idx)?);

    let run = (|| -> Result<()> {
        ec.set_manual(idx, (pct * 255 / 100) as u8)?;
        println!("manual {pct}% por {secs}s");
        for t in 1..=secs {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let ctrl = ec.save_pwm(idx)?.ctrl;
            println!("  {t:>2}s rpm={:?} ctrl={ctrl:#04x}", ec.fan_rpm(idx)?);
        }
        Ok(())
    })();

    let restored = ec.restore_pwm(&saved);
    let now = ec.save_pwm(idx)?;
    println!("restaurado: ctrl={:#04x} duty={:#04x} 0x13bit={} ({})", now.ctrl, now.duty, now.main_bit,
        if now == saved { "igual ao original" } else { "DIFERENTE do original" });
    std::thread::sleep(std::time::Duration::from_secs(3));
    println!("depois: {:?} rpm", ec.fan_rpm(idx)?);
    run.and(restored)
}

#[cfg(not(windows))]
fn superio_test(_: &str, _: &str, _: Option<&str>) -> Result<()> {
    Err(Error::Unsupported("use `ccctl fan` (hwmon) fora do Windows".into()))
}

#[cfg(not(windows))]
fn superio() -> Result<()> {
    Err(Error::Unsupported("use `ccctl sensors` (it87/hwmon) fora do Windows".into()))
}
