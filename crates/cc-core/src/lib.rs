//! Hardware layer for Control Center.
//!
//! Everything platform-specific lives behind small traits so the UI (Tauri)
//! and the CLI (`ccctl`) share the same code on Windows, Linux and macOS.

pub mod error;
pub mod fan;
pub mod gpu;
pub mod profile;
pub mod rgb;
pub mod sensors;
pub mod superio;
pub mod system;

pub use error::{Error, Result};
