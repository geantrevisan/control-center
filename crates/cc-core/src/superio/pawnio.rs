//! PawnIO bridge (Windows): loads `PawnIOLib.dll` from the PawnIO install
//! and runs the `LpcIO` module, which exposes Super I/O and port access.
//!
//! PawnIOLib is LGPL and loaded dynamically; the module blob (LGPL) is read
//! from a file, never linked.

use super::LpcBus;
use crate::{Error, Result};
use std::ffi::{c_void, CString};
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};

type Handle = *mut c_void;
type HResult = i32;
type OpenFn = unsafe extern "system" fn(*mut Handle) -> HResult;
type LoadFn = unsafe extern "system" fn(Handle, *const u8, usize) -> HResult;
type ExecFn = unsafe extern "system" fn(Handle, *const i8, *const u64, usize, *mut u64, usize, *mut usize) -> HResult;
type CloseFn = unsafe extern "system" fn(Handle) -> HResult;

#[link(name = "kernel32")]
extern "system" {
    fn LoadLibraryW(name: *const u16) -> Handle;
    fn GetProcAddress(module: Handle, name: *const i8) -> *mut c_void;
    fn CreateMutexW(attr: *mut c_void, initial: i32, name: *const u16) -> Handle;
    fn WaitForSingleObject(h: Handle, ms: u32) -> u32;
    fn ReleaseMutex(h: Handle) -> i32;
    fn CloseHandle(h: Handle) -> i32;
}

const WAIT_OBJECT_0: u32 = 0;
const WAIT_ABANDONED: u32 = 0x80;

fn wide(s: &std::ffi::OsStr) -> Vec<u16> {
    s.encode_wide().chain(Some(0)).collect()
}

/// Where PawnIO is installed, from its uninstall key (fallback: Program Files).
pub fn install_dir() -> Option<PathBuf> {
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};
    let key = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO")
        .ok();
    let dir = key
        .and_then(|k| k.get_value::<String, _>("InstallLocation").ok())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(std::env::var("ProgramFiles").unwrap_or_default()).join("PawnIO"));
    dir.join("PawnIOLib.dll").exists().then_some(dir)
}

/// Candidate locations for the `LpcIO.bin` module.
pub fn module_candidates() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(p) = std::env::var("CC_LPCIO_MODULE") {
        v.push(PathBuf::from(p));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(d) = exe.parent() {
            v.push(d.join("LpcIO.bin"));
            v.push(d.join("resources").join("LpcIO.bin"));
        }
    }
    if let Some(d) = dirs::config_dir() {
        v.push(d.join("control-center").join("LpcIO.bin"));
    }
    v
}

/// System-wide lock other tools (LHM, HWiNFO, vendor software) take before
/// touching the ISA bus, so two programs never interleave index/data writes.
/// Held only around each register sequence, never for the app's lifetime.
struct IsaLock(Handle);

impl IsaLock {
    fn open() -> Result<Self> {
        let name = wide(std::ffi::OsStr::new(r"Global\Access_ISABUS.HTP.Method"));
        let h = unsafe { CreateMutexW(std::ptr::null_mut(), 0, name.as_ptr()) };
        if h.is_null() {
            return Err(Error::Unsupported("não foi possível criar o mutex do barramento ISA".into()));
        }
        Ok(Self(h))
    }

    fn wait(&self) -> Result<()> {
        match unsafe { WaitForSingleObject(self.0, 500) } {
            WAIT_OBJECT_0 | WAIT_ABANDONED => Ok(()),
            _ => Err(Error::Unsupported("barramento ISA ocupado por outro programa".into())),
        }
    }

    fn release(&self) {
        unsafe { ReleaseMutex(self.0) };
    }
}

impl Drop for IsaLock {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}

pub struct PawnIo {
    handle: Handle,
    exec: ExecFn,
    close: CloseFn,
    lock: IsaLock,
    depth: u32,
}

// The handle is only used from one thread at a time (callers hold &mut).
unsafe impl Send for PawnIo {}

fn check(hr: HResult, what: &str) -> Result<()> {
    if hr < 0 {
        Err(Error::Unsupported(format!("PawnIO {what} falhou (HRESULT {:#010x})", hr as u32)))
    } else {
        Ok(())
    }
}

impl PawnIo {
    /// Open PawnIO and load the LpcIO module from `module` (or the default candidates).
    pub fn open(module: Option<&Path>) -> Result<Self> {
        let dir = install_dir().ok_or_else(|| {
            Error::NotFound("PawnIO não está instalado (https://pawnio.eu)".into())
        })?;
        let blob_path = match module {
            Some(p) => p.to_path_buf(),
            None => module_candidates().into_iter().find(|p| p.exists()).ok_or_else(|| {
                Error::NotFound("módulo LpcIO.bin não encontrado (defina CC_LPCIO_MODULE)".into())
            })?,
        };
        let blob = std::fs::read(&blob_path)?;

        let dll = wide(dir.join("PawnIOLib.dll").as_os_str());
        let lib = unsafe { LoadLibraryW(dll.as_ptr()) };
        if lib.is_null() {
            return Err(Error::Unsupported("não foi possível carregar PawnIOLib.dll".into()));
        }
        let sym = |n: &str| -> Result<*mut c_void> {
            let c = CString::new(n).unwrap();
            let p = unsafe { GetProcAddress(lib, c.as_ptr()) };
            if p.is_null() {
                Err(Error::Unsupported(format!("PawnIOLib.dll sem {n}")))
            } else {
                Ok(p)
            }
        };
        let (open, load, exec, close): (OpenFn, LoadFn, ExecFn, CloseFn) = unsafe {
            (
                std::mem::transmute(sym("pawnio_open")?),
                std::mem::transmute(sym("pawnio_load")?),
                std::mem::transmute(sym("pawnio_execute")?),
                std::mem::transmute(sym("pawnio_close")?),
            )
        };

        let lock = IsaLock::open()?;
        let mut handle: Handle = std::ptr::null_mut();
        check(unsafe { open(&mut handle) }, "open (precisa rodar como administrador)")?;
        if let Err(e) = check(unsafe { load(handle, blob.as_ptr(), blob.len()) }, "load do módulo") {
            unsafe { close(handle) };
            return Err(e);
        }
        Ok(Self { handle, exec, close, lock, depth: 0 })
    }

    fn call(&mut self, name: &str, input: &[u64], out_len: usize) -> Result<Vec<u64>> {
        let c = CString::new(name).unwrap();
        let mut out = vec![0u64; out_len];
        let mut ret = 0usize;
        let hr = unsafe {
            (self.exec)(self.handle, c.as_ptr(), input.as_ptr(), input.len(), out.as_mut_ptr(), out.len(), &mut ret)
        };
        check(hr, name)?;
        Ok(out)
    }
}

impl Drop for PawnIo {
    fn drop(&mut self) {
        unsafe { (self.close)(self.handle) };
    }
}

impl LpcBus for PawnIo {
    fn lock(&mut self) -> Result<()> {
        // Re-entrant: nested sequences (detect → read) take it once.
        if self.depth == 0 {
            self.lock.wait()?;
        }
        self.depth += 1;
        Ok(())
    }
    fn unlock(&mut self) {
        if self.depth > 0 {
            self.depth -= 1;
            if self.depth == 0 {
                self.lock.release();
            }
        }
    }
    fn select_slot(&mut self, slot: u8) -> Result<()> {
        self.call("ioctl_select_slot", &[slot as u64], 0).map(drop)
    }
    fn find_bars(&mut self) -> Result<()> {
        self.call("ioctl_find_bars", &[], 0).map(drop)
    }
    fn pio_inb(&mut self, port: u16) -> Result<u8> {
        Ok(self.call("ioctl_pio_inb", &[port as u64], 1)?[0] as u8)
    }
    fn pio_outb(&mut self, port: u16, value: u8) -> Result<()> {
        self.call("ioctl_pio_outb", &[port as u64, value as u64], 0).map(drop)
    }
    fn superio_inb(&mut self, reg: u8) -> Result<u8> {
        Ok(self.call("ioctl_superio_inb", &[reg as u64], 1)?[0] as u8)
    }
    fn superio_outb(&mut self, reg: u8, value: u8) -> Result<()> {
        self.call("ioctl_superio_outb", &[reg as u64, value as u64], 0).map(drop)
    }
}
