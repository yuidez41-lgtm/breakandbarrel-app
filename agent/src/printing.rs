//! Raw printing through the Windows spooler (works for USB and Bluetooth thermal printers
//! installed as a normal Windows printer; bytes go straight to the device, no driver rendering).

#[cfg(windows)]
mod imp {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::HANDLE;
    use windows_sys::Win32::Graphics::Printing::*;

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub fn list_printers() -> Vec<String> {
        unsafe {
            let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
            let mut needed = 0u32;
            let mut count = 0u32;
            EnumPrintersW(flags, null(), 4, null_mut(), 0, &mut needed, &mut count);
            if needed == 0 {
                return vec![];
            }
            let mut buf = vec![0u8; needed as usize];
            if EnumPrintersW(flags, null(), 4, buf.as_mut_ptr(), needed, &mut needed, &mut count) == 0 {
                return vec![];
            }
            let infos = buf.as_ptr() as *const PRINTER_INFO_4W;
            let mut out = vec![];
            for i in 0..count as usize {
                let p = (*infos.add(i)).pPrinterName;
                if p.is_null() {
                    continue;
                }
                let mut len = 0;
                while *p.add(len) != 0 {
                    len += 1;
                }
                out.push(String::from_utf16_lossy(std::slice::from_raw_parts(p, len)));
            }
            out
        }
    }

    pub fn print_raw(printer: &str, data: &[u8]) -> Result<(), String> {
        unsafe {
            let name = wide(printer);
            let mut h: HANDLE = null_mut();
            if OpenPrinterW(name.as_ptr() as *mut u16, &mut h, null()) == 0 {
                return Err(format!("cannot open printer \"{printer}\" (is it installed and on?)"));
            }
            let mut doc_name = wide("Break & Barrel");
            let mut datatype = wide("RAW");
            let info = DOC_INFO_1W { pDocName: doc_name.as_mut_ptr(), pOutputFile: null_mut(), pDatatype: datatype.as_mut_ptr() };
            if StartDocPrinterW(h, 1, &info) == 0 {
                ClosePrinter(h);
                return Err("printer refused the job".into());
            }
            StartPagePrinter(h);
            let mut written = 0u32;
            let ok = WritePrinter(h, data.as_ptr() as *const _, data.len() as u32, &mut written);
            EndPagePrinter(h);
            EndDocPrinter(h);
            ClosePrinter(h);
            if ok == 0 || written as usize != data.len() {
                return Err("printer did not accept all data".into());
            }
            Ok(())
        }
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn list_printers() -> Vec<String> { vec!["(printing works on Windows only)".into()] }
    pub fn print_raw(_printer: &str, _data: &[u8]) -> Result<(), String> { Err("printing works on Windows only".into()) }
}

pub use imp::{list_printers, print_raw};
