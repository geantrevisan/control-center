//! Feature-report transport, with a dry-run variant for safe testing.

use crate::Result;
use std::collections::VecDeque;

pub const REPORT_LEN: usize = 64;
pub type Report = [u8; REPORT_LEN];

pub trait FeatureTransport: Send {
    fn send(&mut self, report: &Report) -> Result<()>;
    /// Read a feature report; `report[0]` is the report id to request.
    fn get(&mut self, report_id: u8) -> Result<Report>;
}

pub struct HidTransport {
    dev: hidapi::HidDevice,
}

impl HidTransport {
    pub fn new(dev: hidapi::HidDevice) -> Self {
        Self { dev }
    }
}

impl FeatureTransport for HidTransport {
    fn send(&mut self, report: &Report) -> Result<()> {
        self.dev.send_feature_report(report)?;
        Ok(())
    }

    fn get(&mut self, report_id: u8) -> Result<Report> {
        let mut buf = [0u8; REPORT_LEN];
        buf[0] = report_id;
        self.dev.get_feature_report(&mut buf)?;
        Ok(buf)
    }
}

/// Records packets instead of sending them.
#[derive(Default)]
pub struct DryRunTransport;

impl FeatureTransport for DryRunTransport {
    fn send(&mut self, _report: &Report) -> Result<()> {
        Ok(())
    }

    fn get(&mut self, report_id: u8) -> Result<Report> {
        let mut buf = [0u8; REPORT_LEN];
        buf[0] = report_id;
        Ok(buf)
    }
}

/// Small ring buffer of hex-encoded packets for the diagnostics view.
pub struct PacketLog {
    lines: VecDeque<String>,
    cap: usize,
}

impl PacketLog {
    pub fn new(cap: usize) -> Self {
        Self { lines: VecDeque::with_capacity(cap), cap }
    }

    pub fn push(&mut self, prefix: &str, report: &[u8]) {
        // Trailing zero padding adds noise; trim it for readability.
        let end = report.iter().rposition(|b| *b != 0).map_or(1, |i| i + 1);
        let hex: Vec<String> = report[..end].iter().map(|b| format!("{b:02X}")).collect();
        if self.lines.len() == self.cap {
            self.lines.pop_front();
        }
        self.lines.push_back(format!("{prefix} {}", hex.join(" ")));
    }

    pub fn lines(&self) -> Vec<String> {
        self.lines.iter().cloned().collect()
    }
}
