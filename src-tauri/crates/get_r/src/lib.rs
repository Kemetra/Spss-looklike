//! Gets R when the person asks for it: downloads R's own installer from the official site, compares its SHA-256
//! with the one in `scripts/r_runtime.json`, and starts it for this person alone, without the rights of an
//! administrator. R is then a program of its own on the computer, and stays when Thesis Studio is removed.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io::{Read, Seek, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{sync_channel, RecvTimeoutError};
use std::time::{Duration, Instant};

/// The same R that the full installer brings, so that both give the same numbers.
const LIST: &str = include_str!("../../../../scripts/r_runtime.json");

/// The site of R first, then two others that its makers name. A version moves to "old" when the next one comes.
const SITES: [&str; 3] = [
    "https://cloud.r-project.org",
    "https://cran.rstudio.com",
    "https://cran.r-project.org",
];

/// R is about 90 MB. Something much larger is not R.
const LARGEST: u64 = 400 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Wanted {
    pub version: String,
    pub sha256: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "step", rename_all = "snake_case")]
pub enum Step {
    /// `total` is 0 when the site does not say how large the file is.
    Downloading {
        done: u64,
        total: u64,
    },
    Installing,
}

/// Why there is no R yet. The number is the exit code that the Windows installer reads (`installer/small.nsh`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Problem {
    /// No site could be reached, or the connection broke off.
    Offline = 11,
    /// The sites answered, but did not give the file: too many requests, or closed for a while.
    Refused = 12,
    /// What came is not the file that we know.
    WrongFile = 13,
    /// The file could not be written.
    Disk = 14,
    /// R's own installer did not finish.
    Installer = 15,
    Stopped = 16,
    /// R has an installer of this kind only for Windows.
    NotWindows = 17,
    /// The file was still coming when the time for it was over.
    Slow = 18,
}

/// How long to wait. The tests wait less.
#[derive(Debug, Clone, Copy)]
pub struct Patience {
    pub connect: Duration,
    /// Without a single byte.
    pub silence: Duration,
    /// Before all sites are asked once more.
    pub again: Duration,
    /// For the whole download.
    pub all: Duration,
}

impl Default for Patience {
    fn default() -> Self {
        Self {
            connect: Duration::from_secs(10),
            silence: Duration::from_secs(45),
            again: Duration::from_secs(8),
            all: Duration::from_secs(45 * 60),
        }
    }
}

pub fn wanted() -> Wanted {
    #[derive(Deserialize)]
    struct R {
        version: String,
        sha256: String,
    }
    #[derive(Deserialize)]
    struct List {
        r: R,
    }
    let List { r } = serde_json::from_str(LIST).expect("r_runtime.json names R");
    Wanted {
        version: r.version,
        sha256: r.sha256,
    }
}

impl Wanted {
    pub fn file_name(&self) -> String {
        format!("R-{}-win.exe", self.version)
    }

    fn addresses(&self) -> Vec<String> {
        let name = self.file_name();
        SITES
            .iter()
            .flat_map(|site| {
                [
                    format!("{site}/bin/windows/base/{name}"),
                    format!("{site}/bin/windows/base/old/{}/{name}", self.version),
                ]
            })
            .collect()
    }
}

/// Downloads R and installs it. The installer of R is not downloaded when it already lies in one of the folders
/// `near`, for a person who brought it from another computer.
pub fn get_r(
    near: &[PathBuf],
    patience: Patience,
    stop: &AtomicBool,
    tell: impl Fn(Step),
) -> Result<(), Problem> {
    if !cfg!(windows) {
        return Err(Problem::NotWindows);
    }
    let wanted = wanted();
    let name = wanted.file_name();
    for file in near.iter().map(|folder| folder.join(&name)) {
        if let Ok(_held) = the_same(&file, &wanted.sha256) {
            if stop.load(Ordering::Relaxed) {
                return Err(Problem::Stopped);
            }
            tell(Step::Installing);
            return install(&file);
        }
    }
    let temporary = std::env::temp_dir();
    forget_old(&temporary);
    let folder = temporary.join(format!("{FOLDER}{}", std::process::id()));
    std::fs::create_dir_all(&folder).map_err(|_| Problem::Disk)?;
    let file = folder.join(&name);
    let done = download(
        &wanted.addresses(),
        &wanted.sha256,
        &file,
        patience,
        stop,
        &tell,
    )
    .and_then(|_held| {
        if stop.load(Ordering::Relaxed) {
            return Err(Problem::Stopped);
        }
        tell(Step::Installing);
        install(&file)
    });
    let _ = std::fs::remove_dir_all(&folder);
    done
}

/// The proxy in the settings of Windows, which many universities need. One that only a script (PAC) names is not found.
fn system_proxy() -> Option<String> {
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::Registry::{
            RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RRF_RT_REG_SZ,
        };
        let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let key = wide(r"Software\Microsoft\Windows\CurrentVersion\Internet Settings");
        let mut on = 0u32;
        let mut size = std::mem::size_of_val(&on) as u32;
        // SAFETY: `size` is the size of `on`, and the unused output may be null.
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                wide("ProxyEnable").as_ptr(),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                (&raw mut on).cast(),
                &mut size,
            )
        };
        if status != 0 || on == 0 {
            return None;
        }
        let mut text = [0u16; 2048];
        let mut size = std::mem::size_of_val(&text) as u32;
        // SAFETY: `size` is the size of `text`; the call ends the text with a zero.
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                wide("ProxyServer").as_ptr(),
                RRF_RT_REG_SZ,
                std::ptr::null_mut(),
                text.as_mut_ptr().cast(),
                &mut size,
            )
        };
        let end = text.iter().position(|c| *c == 0)?;
        if status == 0 {
            return proxy_in(&String::from_utf16_lossy(&text[..end]));
        }
    }
    None
}

/// The address out of `host:80`, `http://host:80` or `http=host:80;https=host:80`. Another kind, such as SOCKS, is left out.
#[cfg_attr(not(windows), allow(dead_code))]
fn proxy_in(setting: &str) -> Option<String> {
    let parts: Vec<&str> = setting
        .split([';', ' '])
        .filter(|part| !part.is_empty())
        .collect();
    let of = |kind: &str| parts.iter().find_map(|part| part.strip_prefix(kind));
    let plain = parts.iter().copied().find(|part| !part.contains('='));
    let address = of("https=").or(plain).or(of("http="))?;
    let host = address.strip_prefix("http://").unwrap_or(address);
    let host = host.trim_end_matches('/');
    (!host.is_empty() && !host.contains("//")).then(|| format!("http://{host}"))
}

const FOLDER: &str = "thesis-studio-r-";

/// Removes what a download left behind when the app was closed in the middle of it.
fn forget_old(temporary: &Path) {
    const LONGEST: Duration = Duration::from_secs(2 * 60 * 60);
    for entry in std::fs::read_dir(temporary).into_iter().flatten().flatten() {
        let ours = entry.file_name().to_string_lossy().starts_with(FOLDER);
        let age = entry.metadata().and_then(|m| m.modified()).ok();
        if ours && age.and_then(|at| at.elapsed().ok()) > Some(LONGEST) {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

/// Starts R's own installer for this person alone, without a window and without the question of Windows.
fn install(program: &Path) -> Result<(), Problem> {
    let ended = std::process::Command::new(program)
        .args([
            "/VERYSILENT",
            "/SUPPRESSMSGBOXES",
            "/NORESTART",
            "/CURRENTUSER",
            "/MERGETASKS=!desktopicon",
        ])
        .status();
    match ended {
        Ok(status) if status.success() => Ok(()),
        _ => Err(Problem::Installer),
    }
}

/// The open file when it is the one we know; `Disk` when it cannot be read. While it is held, Windows lets nobody change it before it is started.
fn the_same(file: &Path, sha256: &str) -> Result<File, Problem> {
    let mut options = std::fs::OpenOptions::new();
    options.read(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;
        options.share_mode(FILE_SHARE_READ);
    }
    let unreadable = |_| Problem::Disk;
    // A program against viruses can hold a new file for a moment.
    let mut held = (0..5)
        .find_map(|_| {
            let open = options.open(file);
            match &open {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                    std::thread::sleep(Duration::from_millis(400));
                    None
                }
                _ => Some(open),
            }
        })
        .unwrap_or_else(|| options.open(file))
        .map_err(unreadable)?;
    if held.metadata().map_err(unreadable)?.len() > LARGEST {
        return Err(Problem::WrongFile);
    }
    let mut sum = Sha256::new();
    std::io::copy(&mut held, &mut sum).map_err(unreadable)?;
    held.rewind().map_err(unreadable)?;
    if hex::encode(sum.finalize()) != sha256 {
        return Err(Problem::WrongFile);
    }
    Ok(held)
}

/// Asks one address after the other, and all of them once more after a moment, then without the proxy of Windows. The answer keeps the file from being changed.
fn download(
    addresses: &[String],
    sha256: &str,
    file: &Path,
    patience: Patience,
    stop: &AtomicBool,
    tell: &impl Fn(Step),
) -> Result<File, Problem> {
    let end = Instant::now() + patience.all;
    let mut worst = Problem::Offline;
    let proxy = system_proxy();
    for round in 0..2 {
        if round > 0 {
            let next = Instant::now() + patience.again;
            while Instant::now() < next {
                if stop.load(Ordering::Relaxed) {
                    return Err(Problem::Stopped);
                }
                std::thread::sleep(Duration::from_millis(50).min(patience.again));
            }
        }
        let mut silent = None;
        for address in addresses {
            let site = address.split('/').nth(2);
            // A site that cannot be reached has nothing under its other address either.
            if silent.is_some() && silent == site {
                continue;
            }
            let got = fetch(
                address,
                proxy.as_deref().filter(|_| round == 0),
                file,
                patience,
                end,
                stop,
                tell,
            )
            .and_then(|()| the_same(file, sha256));
            match got {
                Ok(held) => return Ok(held),
                Err(p @ (Problem::Disk | Problem::Stopped | Problem::Slow)) => return Err(p),
                Err(Problem::WrongFile) => worst = Problem::WrongFile,
                Err(Problem::Offline) => silent = site,
                Err(p) if worst == Problem::Offline => worst = p,
                Err(_) => {}
            }
            if Instant::now() >= end {
                return Err(worst);
            }
        }
    }
    Err(worst)
}

#[allow(clippy::too_many_arguments)]
fn fetch(
    address: &str,
    proxy: Option<&str>,
    file: &Path,
    patience: Patience,
    end: Instant,
    stop: &AtomicBool,
    tell: &impl Fn(Step),
) -> Result<(), Problem> {
    let mut settings = ureq::Agent::config_builder();
    if let Some(proxy) = proxy.and_then(|at| ureq::Proxy::new(at).ok()) {
        settings = settings.proxy(Some(proxy));
    }
    let agent: ureq::Agent = settings
        .timeout_connect(Some(patience.connect))
        .timeout_recv_response(Some(patience.silence))
        .http_status_as_error(false)
        .https_only(address.starts_with("https:"))
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .provider(ureq::tls::TlsProvider::NativeTls)
                .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .into();
    tell(Step::Downloading { done: 0, total: 0 });
    let address = address.to_string();
    // The connection is read beside, so that a site that falls silent, or a person who stops, is not waited for.
    let (send, parts) = sync_channel::<Result<Part, Problem>>(16);
    std::thread::spawn(move || {
        let reply = match agent.get(&address).call() {
            Ok(reply) if reply.status().is_success() => reply,
            Ok(_) => return drop(send.send(Err(Problem::Refused))),
            Err(_) => return drop(send.send(Err(Problem::Offline))),
        };
        let total = reply.body().content_length().unwrap_or(0);
        if send.send(Ok(Part::Size(total))).is_err() {
            return;
        }
        let mut body = reply.into_body().into_reader();
        loop {
            let mut bytes = vec![0; 64 * 1024];
            let part = match body.read(&mut bytes) {
                Ok(0) => Ok(Part::End),
                Ok(n) => {
                    bytes.truncate(n);
                    Ok(Part::Bytes(bytes))
                }
                Err(_) => Err(Problem::Offline),
            };
            let last = !matches!(part, Ok(Part::Bytes(_)));
            if send.send(part).is_err() || last {
                return;
            }
        }
    });

    let mut out = File::create(file).map_err(|_| Problem::Disk)?;
    let (mut done, mut total) = (0u64, 0u64);
    // Connecting has its own limit, so the first answer may take both.
    let mut quiet_until = Instant::now() + patience.connect + patience.silence;
    loop {
        if stop.load(Ordering::Relaxed) {
            return Err(Problem::Stopped);
        }
        let now = Instant::now();
        if now >= end && done > 0 {
            return Err(Problem::Slow);
        }
        if now >= quiet_until || now >= end {
            return Err(Problem::Offline);
        }
        let part = match parts.recv_timeout(Duration::from_millis(200)) {
            Ok(part) => part?,
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => return Err(Problem::Offline),
        };
        quiet_until = Instant::now() + patience.silence;
        match part {
            Part::Size(size) => total = size,
            Part::Bytes(bytes) => {
                done += bytes.len() as u64;
                if done > LARGEST {
                    return Err(Problem::WrongFile);
                }
                out.write_all(&bytes).map_err(|_| Problem::Disk)?;
            }
            Part::End => return out.flush().map_err(|_| Problem::Disk),
        }
        tell(Step::Downloading { done, total });
    }
}

enum Part {
    Size(u64),
    Bytes(Vec<u8>),
    End,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    const QUICK: Patience = Patience {
        connect: Duration::from_secs(5),
        silence: Duration::from_millis(700),
        again: Duration::from_millis(1),
        all: Duration::from_secs(30),
    };

    /// A site that gives these answers, one for each connection, and the paths that it was asked for. `None` says nothing at all.
    fn site(answers: Vec<Option<String>>) -> (String, Arc<Mutex<Vec<String>>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let asked = Arc::new(Mutex::new(Vec::new()));
        let seen = asked.clone();
        std::thread::spawn(move || {
            let mut open = Vec::new();
            for answer in answers {
                let (mut stream, _) = listener.accept().unwrap();
                let mut head = Vec::new();
                let mut one = [0];
                while !head.ends_with(b"\r\n\r\n") && stream.read(&mut one).unwrap_or(0) == 1 {
                    head.push(one[0]);
                }
                let head = String::from_utf8_lossy(&head).into_owned();
                let path = head.split(' ').nth(1).unwrap_or("").to_string();
                seen.lock().unwrap().push(path);
                match answer {
                    Some(text) => stream.write_all(text.as_bytes()).unwrap(),
                    None => open.push(stream),
                }
            }
            // Keeps the silent connections open.
            std::thread::sleep(Duration::from_secs(20));
        });
        (address, asked)
    }

    fn gives(status: &str, body: &str) -> Option<String> {
        Some(format!(
            "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        ))
    }

    fn sum(text: &str) -> String {
        hex::encode(Sha256::digest(text))
    }

    fn try_it(addresses: &[String], sha256: &str) -> (Result<String, Problem>, Vec<Step>) {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("R.exe");
        let steps = Mutex::new(Vec::new());
        let got = download(
            addresses,
            sha256,
            &file,
            QUICK,
            &AtomicBool::new(false),
            &|step| steps.lock().unwrap().push(step),
        )
        .map(|_| std::fs::read_to_string(&file).unwrap());
        (got, steps.into_inner().unwrap())
    }

    #[test]
    fn the_list_names_r_and_every_address_is_safe() {
        let r = wanted();
        assert_eq!(r.sha256.len(), 64);
        let addresses = r.addresses();
        assert_eq!(addresses.len(), 6);
        assert!(addresses
            .iter()
            .all(|a| a.starts_with("https://") && a.ends_with(&r.file_name())));
    }

    #[test]
    fn the_proxy_of_windows_is_read_in_each_form() {
        for (setting, address) in [
            ("proxy.uni.edu:8080", Some("http://proxy.uni.edu:8080")),
            (
                "http://proxy.uni.edu:8080/",
                Some("http://proxy.uni.edu:8080"),
            ),
            ("http=a:80;https=b:81", Some("http://b:81")),
            ("http=a:80; socks=b:1;", Some("http://a:80")),
            ("socks=127.0.0.1:1080", None),
            ("socks5://127.0.0.1:1080", None),
            ("", None),
        ] {
            assert_eq!(proxy_in(setting).as_deref(), address, "{setting}");
        }
    }

    #[test]
    fn it_tells_how_far_it_is() {
        let (at, _) = site(vec![gives("200 OK", "the program R")]);
        let (got, steps) = try_it(&[format!("{at}/R")], &sum("the program R"));
        assert_eq!(got.as_deref(), Ok("the program R"));
        assert_eq!(
            steps.last(),
            Some(&Step::Downloading {
                done: 13,
                total: 13
            })
        );
    }

    #[test]
    fn a_site_that_refuses_is_followed_by_the_next_address_and_then_asked_again() {
        let (at, asked) = site(vec![
            gives("429 Too Many Requests", "later"),
            gives("404 Not Found", "moved"),
            gives("200 OK", "R"),
        ]);
        let (got, _) = try_it(&[format!("{at}/new"), format!("{at}/old")], &sum("R"));
        assert_eq!(got.as_deref(), Ok("R"));
        assert_eq!(*asked.lock().unwrap(), ["/new", "/old", "/new"]);
    }

    #[test]
    fn a_site_that_goes_on_refusing_is_named_so() {
        let (at, _) = site(vec![gives("429 Too Many Requests", ""); 2]);
        assert_eq!(try_it(&[at], "").0, Err(Problem::Refused));
    }

    #[test]
    fn another_file_is_never_taken() {
        let (at, _) = site(vec![gives("200 OK", "not R"); 2]);
        assert_eq!(try_it(&[at], &sum("R")).0, Err(Problem::WrongFile));
    }

    #[test]
    fn a_download_that_breaks_off_begins_again() {
        let half = "HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nhalf".to_string();
        let (at, _) = site(vec![Some(half), gives("200 OK", "R")]);
        assert_eq!(try_it(&[at], &sum("R")).0.as_deref(), Ok("R"));
    }

    #[test]
    fn a_silent_site_is_left_and_not_asked_for_its_other_address() {
        let (silent, asked) = site(vec![None]);
        let (at, _) = site(vec![gives("200 OK", "R")]);
        let addresses = [format!("{silent}/new"), format!("{silent}/old"), at];
        assert_eq!(try_it(&addresses, &sum("R")).0.as_deref(), Ok("R"));
        assert_eq!(*asked.lock().unwrap(), ["/new"]);
    }

    #[test]
    fn no_connection_is_told_from_a_refusal() {
        let free = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = format!("http://{}", free.local_addr().unwrap());
        drop(free);
        assert_eq!(try_it(&[at], "").0, Err(Problem::Offline));
    }

    #[test]
    fn a_person_who_stops_does_not_wait_for_the_site() {
        let (at, _) = site(vec![None]);
        let folder = tempfile::tempdir().unwrap();
        let stop = AtomicBool::new(true);
        let file = folder.path().join("R.exe");
        let got = download(&[at], "", &file, Patience::default(), &stop, &|_| {});
        assert_eq!(got.err(), Some(Problem::Stopped));
    }

    #[test]
    fn a_line_that_is_too_slow_is_not_called_no_connection() {
        let half = "HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nhalf".to_string();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            stream.write_all(half.as_bytes()).unwrap();
            std::thread::sleep(Duration::from_secs(10));
        });
        let folder = tempfile::tempdir().unwrap();
        let patience = Patience {
            silence: Duration::from_secs(8),
            all: Duration::from_secs(1),
            ..QUICK
        };
        let file = folder.path().join("R.exe");
        let got = download(&[at], "", &file, patience, &AtomicBool::new(false), &|_| {});
        assert_eq!(got.err(), Some(Problem::Slow));
    }

    #[test]
    fn only_old_folders_of_our_own_are_removed() {
        let temporary = tempfile::tempdir().unwrap();
        let make = |name: &str, hours: u64| {
            let folder = temporary.path().join(name);
            std::fs::create_dir(&folder).unwrap();
            let at = std::time::SystemTime::now() - Duration::from_secs(hours * 60 * 60);
            // Windows opens a folder for this only with a special flag.
            #[cfg(unix)]
            File::open(&folder).unwrap().set_modified(at).unwrap();
            let _ = at;
            folder
        };
        let old = make("thesis-studio-r-1", 5);
        let new = make("thesis-studio-r-2", 0);
        let other = make("something", 5);
        forget_old(temporary.path());
        assert_eq!(old.exists(), cfg!(windows));
        assert!(new.exists() && other.exists());
    }

    #[test]
    fn a_file_that_is_already_here_counts_only_when_it_is_the_same() {
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("R.exe");
        assert_eq!(the_same(&file, &sum("R")).err(), Some(Problem::Disk));
        std::fs::write(&file, "R").unwrap();
        assert!(the_same(&file, &sum("R")).is_ok());
        assert_eq!(
            the_same(&file, &sum("another")).err(),
            Some(Problem::WrongFile)
        );
    }
}
