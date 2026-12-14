//! `ccctl` - command-line front end, handy for headless Linux and for
//! validating the RGB protocol.
//!
//! ```text
//! ccctl info
//! ccctl sensors
//! ccctl fans
//! ccctl fan <id> auto|<duty%>
//! ccctl rgb list
//! ccctl rgb set <zone|all> <effect> [#rrggbb] [brightness%] [speed1-10] [--write]
//! ```
//! `rgb set` is a dry run (prints packets) unless `--write` is given.

use cc_core::fan::{self, FanMode};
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
        _ => {
            eprintln!("usage: ccctl info | sensors | fans | fan <id> auto|<duty> | rgb list | rgb set <zone|all> <effect> [#rrggbb] [bri%] [speed] [--write]");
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
