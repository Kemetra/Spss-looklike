use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use thesis_studio_link::{Answer, Link};

struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let path = std::env::temp_dir().join(format!("ts-link-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&path).unwrap();
        Self(path)
    }
    fn link_file(&self) -> PathBuf {
        self.0.join("claude-link.json")
    }
    fn way(&self) -> Value {
        serde_json::from_str(&std::fs::read_to_string(self.link_file()).unwrap()).unwrap()
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn say(port: &Value, line: &str) -> String {
    let mut stream = TcpStream::connect(("127.0.0.1", port.as_u64().unwrap() as u16)).unwrap();
    // The way stops reading a message that is too long, and closes while the rest is still being sent.
    let _ = stream
        .write_all(line.as_bytes())
        .and_then(|()| stream.write_all(b"\n"));
    let mut reply = String::new();
    let _ = stream.read_to_string(&mut reply);
    reply
}

/// The page: answers each question with its own name and arguments.
fn page(link: &Arc<Link>, looks: usize) -> std::thread::JoinHandle<()> {
    let link = link.clone();
    std::thread::spawn(move || {
        for _ in 0..looks {
            for call in link.take() {
                let text = format!("{} {}", call.tool, call.arguments);
                link.answer(call.id, Answer { ok: true, text });
            }
        }
    })
}

#[test]
fn only_a_caller_with_the_token_gets_an_answer_and_only_while_it_is_open() {
    let folder = Folder::new("token");
    let link = Arc::new(Link::new(&folder.0));
    assert!(link.take().is_empty(), "closed at first, and no waiting");
    link.start().unwrap();
    let way = folder.way();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(folder.link_file())
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600);
    }
    for bad in [
        json!({"token": "0".repeat(64), "tool": "list_columns"}).to_string(),
        json!({"token": "", "tool": "list_columns"}).to_string(),
        "GET / HTTP/1.1\r\nHost: x\r\n\r".to_string(),
    ] {
        assert_eq!(say(&way["port"], &bad), "");
    }
    let page = page(&link, 1);
    let good =
        json!({"token": way["token"], "tool": "read_result", "arguments": {"result": "سؤال"}});
    let reply: Value = serde_json::from_str(&say(&way["port"], &good.to_string())).unwrap();
    assert_eq!(
        reply,
        json!({"ok": true, "text": "read_result {\"result\":\"سؤال\"}"})
    );
    page.join().unwrap();

    link.stop();
    assert!(!folder.link_file().exists());
    link.start().unwrap();
    assert_ne!(folder.way()["token"], way["token"], "a new token each time");
}

#[test]
fn stopping_ends_a_look_and_a_question_that_wait() {
    let folder = Folder::new("stop");
    let link = Arc::new(Link::new(&folder.0));
    link.start().unwrap();
    let began = std::time::Instant::now();
    let looking = page(&link, 1);
    std::thread::sleep(std::time::Duration::from_millis(200));
    link.stop();
    looking.join().unwrap();

    link.start().unwrap();
    let way = folder.way();
    let asking = std::thread::spawn(move || {
        say(
            &way["port"],
            &json!({"token": way["token"], "tool": "list_results"}).to_string(),
        )
    });
    std::thread::sleep(std::time::Duration::from_millis(200));
    link.stop();
    assert!(asking.join().unwrap().contains("\"ok\":false"));
    assert!(began.elapsed().as_secs() < 5);
}

fn unpack(file: &Path, into: &Path) {
    let mut zip = zip::ZipArchive::new(std::fs::File::open(file).unwrap()).unwrap();
    zip.extract(into).unwrap();
}

/// Runs the extension as Claude does, with the command of its own manifest.
fn talk(folder: &Path, lines: &[Value]) -> Vec<Value> {
    let manifest: Value =
        serde_json::from_str(&std::fs::read_to_string(folder.join("manifest.json")).unwrap())
            .unwrap();
    let start = &manifest["server"]["mcp_config"];
    let mut child = Command::new(start["command"].as_str().unwrap())
        .args(start["args"].as_array().unwrap().iter().map(|a| {
            a.as_str()
                .unwrap()
                .replace("${__dirname}", folder.to_str().unwrap())
        }))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("node is needed for this test");
    let mut stdin = child.stdin.take().unwrap();
    for line in lines {
        writeln!(stdin, "{line}").unwrap();
    }
    let asked = lines.iter().filter(|l| l.get("id").is_some()).count();
    let mut replies: Vec<Value> = BufReader::new(child.stdout.take().unwrap())
        .lines()
        .take(asked)
        .map(|l| serde_json::from_str(&l.unwrap()).unwrap())
        .collect();
    drop(stdin);
    child.wait().unwrap();
    replies.sort_by_key(|r| r["id"].as_i64());
    replies
}

#[test]
fn the_extension_speaks_both_versions_and_brings_the_answer_of_the_page() {
    let folder = Folder::new("extension");
    let link = Arc::new(Link::new(&folder.0));
    link.start().unwrap();
    let file = folder.0.join("x.mcpb");
    link.save_extension(&file).unwrap();
    let unpacked = folder.0.join("unpacked with a space");
    unpack(&file, &unpacked);

    let looking = page(&link, 1);
    let replies = talk(
        &unpacked,
        &[
            json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}}),
            json!({"jsonrpc": "2.0", "method": "notifications/initialized"}),
            json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
            json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "list_columns", "arguments": {}}}),
            json!({"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "delete_everything"}}),
            json!({"jsonrpc": "2.0", "id": 5, "method": "resources/list"}),
        ],
    );
    looking.join().unwrap();
    assert_eq!(replies[0]["result"]["protocolVersion"], "2025-11-25");
    assert_eq!(replies[1]["result"]["tools"].as_array().unwrap().len(), 6);
    assert_eq!(
        replies[2]["result"],
        json!({"content": [{"type": "text", "text": "list_columns {}"}], "isError": false})
    );
    assert_eq!(replies[3]["error"]["code"], -32602);
    assert_eq!(replies[4]["error"]["code"], -32601);

    let meta = |v: &str| json!({"io.modelcontextprotocol/protocolVersion": v, "io.modelcontextprotocol/clientCapabilities": {}});
    link.stop();
    let replies = talk(
        &unpacked,
        &[
            json!({"jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": {"_meta": meta("2026-07-28")}}),
            json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {"_meta": meta("2026-07-28")}}),
            json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"_meta": meta("2026-07-28"), "name": "list_columns", "arguments": {}}}),
            json!({"jsonrpc": "2.0", "id": 4, "method": "tools/list", "params": {"_meta": meta("2031-01-01")}}),
        ],
    );
    assert_eq!(replies[0]["result"]["supportedVersions"][0], "2026-07-28");
    assert_eq!(replies[1]["result"]["resultType"], "complete");
    assert!(replies[1]["result"]["ttlMs"].is_number());
    // Closed: the tool says so, and nothing breaks.
    assert_eq!(replies[2]["result"]["isError"], true);
    assert_eq!(replies[3]["error"]["code"], -32022);
}

#[test]
fn a_question_that_was_heard_before_is_worth_nothing_after_the_way_was_closed() {
    let folder = Folder::new("replay");
    let link = Arc::new(Link::new(&folder.0));
    link.start().unwrap();
    let heard = json!({"token": folder.way()["token"], "tool": "list_results"}).to_string();
    link.stop();
    link.start().unwrap();
    // The same words at the new port: no answer, and the page does not hear of them.
    assert_eq!(say(&folder.way()["port"], &heard), "");
    let looking = page(&link, 1);
    let good = json!({"token": folder.way()["token"], "tool": "list_columns"}).to_string();
    assert!(say(&folder.way()["port"], &good).contains("list_columns null"));
    looking.join().unwrap();
}

#[test]
fn broken_messages_neither_stop_the_way_nor_reach_the_page() {
    let folder = Folder::new("broken");
    let link = Arc::new(Link::new(&folder.0));
    link.start().unwrap();
    let way = folder.way();
    let token = way["token"].as_str().unwrap();
    for bad in [
        String::new(),
        "\u{0}".into(),
        "[]".into(),
        format!("[{{\"token\": \"{token}\", \"tool\": \"list_columns\"}}]"),
        json!({"token": token}).to_string(),
        json!({"token": token, "tool": 7}).to_string(),
        json!({"token": [token], "tool": "list_columns"}).to_string(),
        // Cut off at the limit, so it is no whole question.
        json!({"token": token, "tool": "x", "arguments": "a".repeat(300 * 1024)}).to_string(),
    ] {
        assert_eq!(say(&way["port"], &bad), "", "{}", &bad[..bad.len().min(80)]);
    }

    let file = folder.0.join("x.mcpb");
    link.save_extension(&file).unwrap();
    let unpacked = folder.0.join("unpacked");
    unpack(&file, &unpacked);
    let looking = page(&link, 1);
    // Whatever stands before it, the last question is answered.
    let replies = talk(
        &unpacked,
        &[
            json!([]),
            json!(7),
            json!({"jsonrpc": "2.0", "method": "tools/call", "params": {"name": "propose_analyses"}}),
            json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call"}),
            json!({"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": ["list_columns"]}}),
            json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "list_columns"}}),
        ],
    );
    looking.join().unwrap();
    assert_eq!(replies[0]["error"]["code"], -32602);
    assert_eq!(replies[1]["error"]["code"], -32602);
    assert_eq!(
        replies[2]["result"]["content"][0]["text"],
        "list_columns {}"
    );
}
