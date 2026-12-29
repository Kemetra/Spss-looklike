//! A model on this computer is asked without the proxy of the network. One test in a program of its own,
//! because the settings of a proxy hold for a whole program.

use serde_json::json;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc::{channel, Receiver};
use thesis_studio_ai::{Assistant, Connection, Provider, Task};

/// Answers every call with `reply`, and tells the first line of each.
fn serve(reply: &'static str) -> (u16, Receiver<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let (tell, seen) = channel();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let (mut first, mut length) = (String::new(), 0);
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 || line.trim().is_empty() {
                    break;
                }
                if let Some(n) = line.to_lowercase().strip_prefix("content-length:") {
                    length = n.trim().parse().unwrap();
                }
                if first.is_empty() {
                    first = line;
                }
            }
            let _ = tell.send(first);
            let _ = reader.read_exact(&mut vec![0; length]);
            let _ = write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                reply.len()
            );
        }
    });
    (port, seen)
}

#[test]
fn a_model_on_this_computer_is_never_asked_through_the_proxy_of_the_network() {
    let (proxy, passed) = serve("{}");
    for name in ["ALL_PROXY", "HTTPS_PROXY", "HTTP_PROXY", "http_proxy"] {
        std::env::set_var(name, format!("http://127.0.0.1:{proxy}"));
    }
    for name in ["NO_PROXY", "no_proxy"] {
        std::env::remove_var(name);
    }
    let (model, asked) = serve(
        r#"{"data": [{"id": "small"}], "choices": [{"finish_reason": "stop", "message": {"content": "{\"text\": \"Fine.\"}"}}]}"#,
    );
    let to = Connection {
        provider: Provider::Local,
        model: "small".into(),
        local_port: Some(model),
    };
    let assistant = Assistant::default();
    let task: Task = serde_json::from_value(json!({
        "task": "explain", "language": "en",
        "result": {"title": "T", "tables": [{"title": "t", "columns": ["Mean"], "rows": [{"label": "Score", "cells": ["3.25"]}]}]},
    }))
    .unwrap();
    assert_eq!(assistant.models(&to).unwrap(), ["small"]);
    assistant.ask(&to, &task).unwrap();
    assert!(asked.recv().unwrap().starts_with("GET /v1/models"));
    assert!(asked.recv().unwrap().starts_with("POST /v1/chat"));
    assert!(passed.try_recv().is_err(), "the proxy was asked");
}
