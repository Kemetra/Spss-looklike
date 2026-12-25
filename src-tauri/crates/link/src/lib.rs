//! The way between the Claude desktop app and Thesis Studio.
//!
//! Claude starts `extension/index.js`, which passes each question on to a port of this computer that
//! is open only while the person allows it. This crate does not know what the questions mean: the page
//! takes them with [`Link::take`] and answers with [`Link::answer`], because it holds the data and the
//! results, and because the person approves there.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

const MAX_QUESTION: u64 = 256 * 1024;
const MAX_WAITING: usize = 16;
const ANSWER_TIME: Duration = Duration::from_secs(25);
/// How long the page waits in one look. A timer in the page would be slowed down while the window is minimised.
const LOOK_TIME: Duration = Duration::from_secs(20);
const READ_TIME: Duration = Duration::from_secs(5);
const LINK_FILE: &str = "claude-link.json";

#[derive(Debug, thiserror::Error)]
pub enum LinkError {
    #[error("link_error|open|{0}")]
    Open(std::io::Error),
    #[error("link_error|save|{0}")]
    Save(std::io::Error),
}

impl From<LinkError> for String {
    fn from(e: LinkError) -> Self {
        e.to_string()
    }
}

/// One question that waits for the page.
#[derive(Debug, Clone, Serialize)]
pub struct Call {
    pub id: u64,
    pub tool: String,
    pub arguments: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Answer {
    pub ok: bool,
    pub text: String,
}

#[derive(Default)]
struct Waiting {
    /// Changes with each start and stop. A look that began before the change ends without questions.
    turn: u64,
    next: u64,
    /// Questions that the page has not taken yet.
    new: Vec<Call>,
    asked: HashMap<u64, Sender<Answer>>,
}

struct Open {
    port: u16,
    closed: Arc<AtomicBool>,
}

pub struct Link {
    /// The app's own folder, which the extension reads the port and the token from.
    folder: PathBuf,
    open: Mutex<Option<Open>>,
    waiting: Arc<Shared>,
}

#[derive(Default)]
struct Shared {
    waiting: Mutex<Waiting>,
    changed: Condvar,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Link {
    pub fn new(folder: &Path) -> Self {
        let link = Self {
            folder: folder.to_path_buf(),
            open: Mutex::default(),
            waiting: Arc::default(),
        };
        // Left behind when the app was stopped from outside.
        let _ = std::fs::remove_file(link.file());
        link
    }

    fn file(&self) -> PathBuf {
        self.folder.join(LINK_FILE)
    }

    /// Opens the way. Each time has a port and a token of its own.
    pub fn start(&self) -> Result<(), LinkError> {
        let mut open = lock(&self.open);
        lock(&self.waiting.waiting).turn += 1;
        self.waiting.changed.notify_all();
        if open.is_some() {
            return Ok(());
        }
        let token = new_token().map_err(LinkError::Open)?;
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(LinkError::Open)?;
        let port = listener.local_addr().map_err(LinkError::Open)?.port();
        write_private(
            &self.file(),
            &json!({"port": port, "token": token}).to_string(),
        )
        .map_err(LinkError::Open)?;
        let closed = Arc::new(AtomicBool::new(false));
        let (stop, waiting) = (closed.clone(), self.waiting.clone());
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                if stop.load(Ordering::SeqCst) {
                    break;
                }
                let (token, waiting) = (token.clone(), waiting.clone());
                std::thread::spawn(move || serve(stream, &token, &waiting));
            }
        });
        *open = Some(Open { port, closed });
        Ok(())
    }

    pub fn stop(&self) {
        let Some(open) = lock(&self.open).take() else {
            return;
        };
        let _ = std::fs::remove_file(self.file());
        open.closed.store(true, Ordering::SeqCst);
        // The listener waits for a caller, so it gets one.
        let _ = TcpStream::connect((Ipv4Addr::LOCALHOST, open.port));
        let mut waiting = lock(&self.waiting.waiting);
        waiting.turn += 1;
        waiting.new.clear();
        waiting.asked.clear();
        self.waiting.changed.notify_all();
    }

    /// The questions since the last look. Waits a while for the first one.
    pub fn take(&self) -> Vec<Call> {
        if lock(&self.open).is_none() {
            return vec![];
        }
        let waiting = lock(&self.waiting.waiting);
        let turn = waiting.turn;
        let (mut waiting, _) = self
            .waiting
            .changed
            .wait_timeout_while(waiting, LOOK_TIME, |w| w.turn == turn && w.new.is_empty())
            .unwrap_or_else(PoisonError::into_inner);
        if waiting.turn != turn {
            return vec![];
        }
        std::mem::take(&mut waiting.new)
    }

    pub fn answer(&self, id: u64, answer: Answer) {
        if let Some(asked) = lock(&self.waiting.waiting).asked.remove(&id) {
            let _ = asked.send(answer);
        }
    }

    /// Writes the file that installs the extension in Claude.
    pub fn save_extension(&self, dest: &Path) -> Result<(), LinkError> {
        write_extension(dest, &self.file()).map_err(LinkError::Save)
    }
}

impl Drop for Link {
    fn drop(&mut self) {
        self.stop();
    }
}

fn new_token() -> std::io::Result<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(std::io::Error::other)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Only this user may read it. On Windows the app's own folder is private already.
fn write_private(path: &Path, text: &str) -> std::io::Result<()> {
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder)?;
    }
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path)?.write_all(text.as_bytes())
}

#[derive(Deserialize)]
struct Question {
    token: String,
    tool: String,
    #[serde(default)]
    arguments: Value,
}

fn serve(stream: TcpStream, token: &str, shared: &Shared) {
    let _ = stream.set_read_timeout(Some(READ_TIME));
    let mut line = String::new();
    if BufReader::new(&stream)
        .take(MAX_QUESTION)
        .read_line(&mut line)
        .is_err()
    {
        return;
    }
    // A web page can reach this port too, but it cannot know the token, and it gets no answer.
    let Ok(question) = serde_json::from_str::<Question>(&line) else {
        return;
    };
    if !same(question.token.as_bytes(), token.as_bytes()) {
        return;
    }
    let answer = ask(question, shared);
    if let Ok(mut text) = serde_json::to_string(&answer) {
        text.push('\n');
        let _ = (&stream).write_all(text.as_bytes());
    }
}

/// Takes the same time wherever the first difference is.
fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

fn ask(question: Question, shared: &Shared) -> Answer {
    let refused = |text: &str| Answer {
        ok: false,
        text: text.into(),
    };
    let (sender, receiver) = channel();
    let id = {
        let mut waiting = lock(&shared.waiting);
        if waiting.asked.len() >= MAX_WAITING {
            return refused("Thesis Studio is still busy with earlier questions. Try again later.");
        }
        waiting.next += 1;
        let id = waiting.next;
        waiting.new.push(Call {
            id,
            tool: question.tool,
            arguments: question.arguments,
        });
        waiting.asked.insert(id, sender);
        shared.changed.notify_all();
        id
    };
    let answer = receiver.recv_timeout(ANSWER_TIME);
    if answer.is_err() {
        let mut waiting = lock(&shared.waiting);
        waiting.asked.remove(&id);
        waiting.new.retain(|c| c.id != id);
    }
    answer.unwrap_or_else(|_| {
        refused(
            "Thesis Studio did not answer. Ask the person to look at its window, then try again.",
        )
    })
}

fn write_extension(dest: &Path, link_file: &Path) -> std::io::Result<()> {
    let manifest = json!({
        "manifest_version": "0.3",
        "name": "thesis-studio",
        "display_name": "Thesis Studio",
        "version": env!("CARGO_PKG_VERSION"),
        "description": "See the columns and saved results of the open Thesis Studio, and propose analyses that the person approves there.",
        "author": {"name": "Thesis Studio"},
        "license": "Apache-2.0",
        "server": {
            "type": "node",
            "entry_point": "server/index.js",
            "mcp_config": {
                "command": "node",
                "args": ["${__dirname}/server/index.js", link_file.to_string_lossy()],
            },
        },

        "compatibility": {"runtimes": {"node": ">=18"}},
    });
    let files = [
        ("manifest.json", serde_json::to_string_pretty(&manifest)?),
        (
            "server/index.js",
            include_str!("../extension/index.js").to_string(),
        ),
        // The server is a CommonJS file, whatever folder it is unpacked into.
        (
            "server/package.json",
            json!({"type": "commonjs"}).to_string(),
        ),
    ];
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for (name, text) in files {
        zip.start_file(name, zip::write::SimpleFileOptions::default())
            .map_err(std::io::Error::other)?;
        zip.write_all(text.as_bytes())?;
    }
    let bytes = zip.finish().map_err(std::io::Error::other)?.into_inner();
    std::fs::write(dest, bytes)
}
