//! What a person sees when the window itself cannot open, and the two pages that the app may open in
//! the browser. Without this, a missing part of Windows would close the app without a word.

/// Always the newest R for Windows. The address is given by CRAN for exactly this use.
const R_DOWNLOAD: &str = "https://cran.r-project.org/bin/windows/base/release.html";
#[cfg(windows)]
const WEBVIEW2_DOWNLOAD: &str = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

/// Opens the download of R in the person's browser. The page never chooses the address.
#[tauri::command(async)]
pub fn open_r_download() -> Result<(), String> {
    browse(R_DOWNLOAD)
}

#[cfg(windows)]
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

#[cfg(windows)]
fn browse(address: &str) -> Result<(), String> {
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    // SAFETY: the texts live until the call returns, and the other pointers may be null.
    let answer = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            wide("open").as_ptr(),
            wide(address).as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    // Windows answers with a number above 32 when it worked.
    if answer as usize > 32 {
        Ok(())
    } else {
        Err(format!("The browser did not open ({})", answer as usize))
    }
}

#[cfg(not(windows))]
fn browse(address: &str) -> Result<(), String> {
    std::process::Command::new("xdg-open")
        .arg(address)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Says that the app cannot start, in both languages, because no choice of language was read yet.
/// Returns whether the person agreed to the offer; without an offer there is only a way out.
#[cfg(windows)]
fn say(text: &str, offer: bool) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        MessageBoxW, IDYES, MB_ICONERROR, MB_OK, MB_SETFOREGROUND, MB_YESNO,
    };
    let buttons = if offer { MB_YESNO } else { MB_OK };
    // SAFETY: the texts live until the call returns, and no window owns the message.
    let answer = unsafe {
        MessageBoxW(
            std::ptr::null_mut(),
            wide(text).as_ptr(),
            wide("Thesis Studio").as_ptr(),
            buttons | MB_ICONERROR | MB_SETFOREGROUND,
        )
    };
    answer == IDYES
}

#[cfg(not(windows))]
fn say(text: &str, _offer: bool) -> bool {
    eprintln!("{text}");
    false
}

/// The app draws its window with WebView2, a part of Windows. The installer brings it, but another
/// program or a cleaning tool can take it away later.
pub fn window_can_open() -> bool {
    #[cfg(windows)]
    if tauri::webview_version().is_err() {
        let agreed = say(
            "جزء من Windows اسمه WebView2 غير موجود على جهازك، والبرنامج لا يفتح من غيره.\n\
             هل نفتح لك صفحة تنزيله من Microsoft؟ ثبّته، ثم افتح البرنامج مرة أخرى.\n\n\
             A part of Windows called WebView2 is missing, and the app cannot open without it.\n\
             Open its download from Microsoft? Install it, then open the app again.",
            true,
        );
        if agreed {
            let _ = browse(WEBVIEW2_DOWNLOAD);
        }
        return false;
    }
    true
}

pub fn could_not_start(problem: &str) {
    say(
        &format!(
            "لم يتمكن البرنامج من العمل. ملفاتك في مكانها ولم يتغير فيها شيء.\n\
             أعد تشغيل الجهاز ثم حاول مرة أخرى. إن تكرر ذلك، صوّر هذه الرسالة وأرسلها لمن يساعدك.\n\n\
             The app could not start. Your files are where you left them, and nothing was changed.\n\
             Restart the computer and try again. If it happens again, keep a picture of this message.\n\n{problem}"
        ),
        false,
    );
}
