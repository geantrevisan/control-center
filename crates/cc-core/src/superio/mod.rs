//! Direct access to the motherboard's Super I/O chip (ITE IT86xx/IT87xx).
//!
//! On Linux the kernel `it87` driver does this and we use hwmon instead.
//! On Windows user code cannot touch I/O ports, so we go through PawnIO,
//! a signed open-source driver that runs small verified modules (`LpcIO`).

pub mod ite;

#[cfg(windows)]
pub mod pawnio;

use crate::Result;

/// Port access as exposed by PawnIO's `LpcIO` module.
///
/// `superio_*` talk to the chip's configuration space through the selected
/// slot (index/data ports 0x2E/0x2F or 0x4E/0x4F); `pio_*` touch raw ports,
/// which the module only allows inside base addresses found by `find_bars`.
pub trait LpcBus {
    /// 0 → ports 0x2E/0x2F, 1 → 0x4E/0x4F.
    fn select_slot(&mut self, slot: u8) -> Result<()>;
    fn find_bars(&mut self) -> Result<()>;
    fn pio_inb(&mut self, port: u16) -> Result<u8>;
    fn pio_outb(&mut self, port: u16, value: u8) -> Result<()>;
    fn superio_inb(&mut self, reg: u8) -> Result<u8>;
    fn superio_outb(&mut self, reg: u8, value: u8) -> Result<()>;

    /// Take the system-wide ISA bus lock for one register sequence.
    fn lock(&mut self) -> Result<()> {
        Ok(())
    }
    fn unlock(&mut self) {}

    fn superio_inw(&mut self, reg: u8) -> Result<u16> {
        Ok(((self.superio_inb(reg)? as u16) << 8) | self.superio_inb(reg + 1)? as u16)
    }
}
