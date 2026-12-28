//! What a person sees when the window itself cannot open, and the two pages that the app may open in
//! the browser. Without this, a missing part of Windows would close the app without a word.

/// Always the newest R for Windows. The address is given by CRAN for exactly this use.
const R_DOWNLOAD: &str = "https://cloud.r-project.org/bin/windows/base/release.html";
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

/// Hands an address or a file to the program of the person. The answer of Windows when it did not work.
#[cfg(windows)]
pub fn execute(what: &str) -> Result<(), usize> {
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    // SAFETY: the texts live until the call returns, and the other pointers may be null.
    let answer = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            wide("open").as_ptr(),
            wide(what).as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    // Windows answers with a number above 32 when it worked.
    if answer as usize > 32 {
        Ok(())
    } else {
        Err(answer as usize)
    }
}

#[cfg(not(windows))]
pub fn execute(what: &str) -> Result<(), String> {
    std::process::Command::new("xdg-open")
        .arg(what)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn browse(address: &str) -> Result<(), String> {
    execute(address).map_err(|e| format!("The browser did not open ({e})"))
}

/// A message box of Windows reads every line from the left and breaks long lines itself, which puts
/// the words of an Arabic sentence in the wrong order. Short lines that say they are Arabic keep it.
#[cfg_attr(not(windows), allow(dead_code))]
fn arabic_in_order(text: &str) -> String {
    let mut lines = Vec::new();
    for line in text.split('\n') {
        if !line.contains(|c| ('\u{0600}'..='\u{06FF}').contains(&c)) {
            lines.push(line.to_string());
            continue;
        }
        let mut short = String::new();
        for word in line.split(' ') {
            if !short.is_empty() && short.chars().count() + word.chars().count() >= 44 {
                lines.push(format!("\u{202B}{short}\u{202C}"));
                short.clear();
            }
            if !short.is_empty() {
                short.push(' ');
            }
            short.push_str(word);
        }
        lines.push(format!("\u{202B}{short}\u{202C}"));
    }
    lines.join("\n")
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
            wide(&arabic_in_order(text)).as_ptr(),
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
    if problem.starts_with("data_error|disk_full|") {
        say(
            "قرص الجهاز ممتلئ، فلم يتمكن البرنامج من العمل. ملفاتك في مكانها ولم يتغير فيها شيء.\n\
             أفرغ بعض المساحة ثم افتح البرنامج مرة أخرى.\n\n\
             The disk of this computer is full, so the app could not start. Your files are where you left them, and nothing was changed.\n\
             Free some space, then open the app again.",
            false,
        );
        return;
    }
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

pub fn already_open() {
    say(
        "البرنامج مفتوح بالفعل في نافذة أخرى. أكمل شغلك فيها.\n\
         نافذتان معًا تمسح إحداهما شغل الأخرى. إن كنت أغلقته الآن، فانتظر لحظة ثم افتحه مرة أخرى.\n\n\
         The app is already open in another window. Go on with your work there.\n\
         Two windows would wipe out each other's work. If you closed it just now, wait a moment and open it again.",
        false,
    );
}

/// `partly`: some of the work could be read and is there.
pub fn started_without(damaged: &std::path::Path, partly: bool) {
    let (ar, en) = match partly {
        false => (
            "الشغل الذي يحتفظ به البرنامج على هذا الجهاز تلف ولم نتمكن من قراءته، غالبًا بسبب انقطاع الكهرباء، فبدأ البرنامج من غيره.",
            "The work that the app keeps on this computer was damaged and could not be read, most likely by a power cut, so the app started without it.",
        ),
        true => (
            "جزء من الشغل الذي يحتفظ به البرنامج على هذا الجهاز تلف ولم نتمكن من قراءته، غالبًا بسبب انقطاع الكهرباء. ما أمكنت قراءته موجود، وقد تنقص قائمة النتائج أو البيانات المفتوحة أو خطواتك السابقة.",
            "Part of the work that the app keeps on this computer was damaged and could not be read, most likely by a power cut. What could be read is there. Your list of results, the open data or your earlier steps may be missing.",
        ),
    };
    say(
        &format!(
            "{ar}\n\
             ملفات رسائلك المحفوظة (tsout) وملفات بياناتك في مكانها ولم يتغير فيها شيء. افتح آخر ملف حفظته. ولم يُحذف شيء: الملف التالف محفوظ في المكان المكتوب في آخر هذه الرسالة.\n\n\
             {en}\n\
             Your saved theses (.tsout) and your data files are where you left them. Open the last one that you saved. Nothing was deleted: the damaged file is kept in this place:\n\n{}",
            damaged.display()
        ),
        false,
    );
}

#[cfg(test)]
mod tests {
    use super::arabic_in_order;

    #[test]
    fn arabic_lines_are_short_and_marked_and_english_is_left_alone() {
        let long = "جزء من Windows اسمه WebView2 غير موجود على جهازك، والبرنامج لا يفتح من غيره.";
        let shown = arabic_in_order(&format!("{long}\n\nThe app cannot open."));
        let lines: Vec<&str> = shown.split('\n').collect();
        assert_eq!(lines[2..], ["", "The app cannot open."]);
        let arabic: Vec<&str> = lines[..2]
            .iter()
            .map(|l| {
                l.strip_prefix('\u{202B}')
                    .unwrap()
                    .strip_suffix('\u{202C}')
                    .unwrap()
            })
            .collect();
        assert!(arabic.iter().all(|l| l.chars().count() <= 44));
        assert_eq!(arabic.join(" "), long);
    }
}
