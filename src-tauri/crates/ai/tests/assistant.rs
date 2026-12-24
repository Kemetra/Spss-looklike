//! The whole path against a local test server that records what it receives.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc::{channel, Receiver};
use thesis_studio_ai::{AiError, Assistant, Connection, Provider, Reply, Task};

const KEY: &str = "sk-test-SECRET-KEY";

struct Seen {
    head: String,
    body: Value,
}

fn serve(status: u16, extra_header: &str, reply: Value) -> (Assistant, Receiver<Seen>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let address = format!("http://{}", listener.local_addr().unwrap());
    let (tell, seen) = channel();
    let extra_header = extra_header.to_string();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut head = String::new();
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                if line.trim().is_empty() {
                    break;
                }
                head += &line.to_lowercase();
            }
            let length = head
                .lines()
                .find_map(|l| l.strip_prefix("content-length:"))
                .map_or(0, |n| n.trim().parse().unwrap());
            let mut body = vec![0; length];
            reader.read_exact(&mut body).unwrap();
            let body = serde_json::from_slice(&body).unwrap_or(Value::Null);
            let _ = tell.send(Seen { head, body });
            let reply = reply.to_string();
            write!(
                stream,
                "HTTP/1.1 {status} X\r\n{extra_header}Content-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                reply.len()
            )
            .unwrap();
        }
    });
    let assistant = Assistant::for_tests(address);
    (assistant, seen)
}

fn to(provider: Provider) -> Connection {
    Connection {
        provider,
        model: String::new(),
        local_port: None,
    }
}

fn chat(content: &str) -> Value {
    json!({"choices": [{"finish_reason": "stop", "message": {"content": content}}]})
}

fn suggest() -> Task {
    serde_json::from_value(json!({
        "task": "suggest",
        "language": "ar",
        "question": "هل يوجد فرق بين الذكور والإناث في الدرجات؟",
        "columns": [
            {"key": "V1", "name": "النوع", "kind": "text", "distinct": 2, "values": ["ROW-MARKER"]},
            {"key": "V2", "name": "الدرجة", "kind": "numeric", "distinct": 40, "preview": "ROW-MARKER"},
        ],
        "preview": [["ROW-MARKER"]],
        "analyses": [
            {"id": "compare_groups", "purpose": "Compare groups", "needsOutcome": true, "needsGroup": true, "minVariables": 0},
            {"id": "correlation", "purpose": "Relationship", "needsOutcome": false, "needsGroup": false, "minVariables": 2},
        ],
    }))
    .unwrap()
}

fn explain() -> Task {
    serde_json::from_value(json!({
        "task": "explain",
        "language": "en",
        "result": {
            "title": "Compare groups",
            "tables": [{"title": "Welch", "columns": ["t", "p"], "rows": [{"label": "Score", "cells": ["2.13", ".036"]}]}],
        },
    }))
    .unwrap()
}

fn suggestion(analysis: &str, outcome: &str, group: &str, variables: &[&str]) -> String {
    json!({"analysis": analysis, "outcome": outcome, "group": group, "variables": variables, "reason": "سبب"})
        .to_string()
}

#[test]
fn data_rows_cannot_be_sent_and_the_preview_is_what_is_sent() {
    let (ai, seen) = serve(
        200,
        "",
        chat(&suggestion("compare_groups", "V2", "V1", &[])),
    );
    ai.keys.save(Provider::Openai, KEY).unwrap();
    let reply = ai.ask(&to(Provider::Openai), &suggest()).unwrap();
    assert_eq!(
        reply,
        Reply::Suggestion {
            analysis: "compare_groups".into(),
            outcome: Some("V2".into()),
            group: Some("V1".into()),
            variables: vec![],
            reason: "سبب".into(),
        }
    );
    let sent = seen.recv().unwrap();
    assert!(sent
        .head
        .contains(&format!("bearer {}", KEY.to_lowercase())));
    assert!(!sent.body.to_string().contains("ROW-MARKER"));
    assert!(!sent.body.to_string().contains(KEY));
    let preview = suggest().preview().unwrap();
    assert_eq!(sent.body["messages"][0]["content"], preview.instructions);
    assert_eq!(sent.body["messages"][1]["content"], preview.content);
    assert_eq!(sent.body["messages"].as_array().unwrap().len(), 2);
}

#[test]
fn suggestions_that_do_not_fit_the_form_are_dropped() {
    for bad in [
        suggestion("anova", "V2", "V1", &[]),
        suggestion("compare_groups", "V9", "V1", &[]),
        suggestion("compare_groups", "V2", "V2", &[]),
        suggestion("compare_groups", "V2", "", &[]),
        suggestion("correlation", "", "", &["V2", "V2"]),
    ] {
        let (ai, _seen) = serve(200, "", chat(&bad));
        let reply = ai.ask(&connection_with_model(), &suggest()).unwrap();
        assert_eq!(
            reply,
            Reply::NoSuggestion {
                reason: String::new()
            },
            "{bad}"
        );
    }
}

fn connection_with_model() -> Connection {
    Connection {
        model: "small".into(),
        ..to(Provider::Local)
    }
}

#[test]
fn claude_uses_its_own_format_and_marks_an_invented_number() {
    let (ai, seen) = serve(
        200,
        "",
        json!({"stop_reason": "end_turn", "content": [
            {"type": "thinking", "thinking": ""},
            {"type": "text", "text": "t was 2.13 and d was 0.77."},
        ]}),
    );
    ai.keys.save(Provider::Claude, KEY).unwrap();
    let Reply::Text { segments } = ai.ask(&to(Provider::Claude), &explain()).unwrap() else {
        panic!("expected text");
    };
    let marked: Vec<_> = segments.iter().filter(|s| s.unverified).collect();
    assert_eq!(marked.len(), 1);
    assert_eq!(marked[0].text, "0.77");
    let sent = seen.recv().unwrap();
    assert!(sent.head.starts_with("post /messages "));
    assert!(sent
        .head
        .contains(&format!("x-api-key: {}", KEY.to_lowercase())));
    assert_eq!(sent.body["messages"][0]["role"], "user");
}

#[test]
fn failures_have_plain_codes_that_never_repeat_the_key() {
    let echo = json!({"error": {"message": format!("Incorrect API key provided: {KEY}")}});
    for (status, expected) in [
        (400, AiError::BadKey),
        (401, AiError::BadKey),
        (404, AiError::ModelMissing),
        (418, AiError::Service(418)),
        (429, AiError::Quota),
        (529, AiError::Busy),
    ] {
        let (ai, _seen) = serve(status, "", echo.clone());
        ai.keys.save(Provider::Gemini, KEY).unwrap();
        let err = ai.ask(&to(Provider::Gemini), &explain()).unwrap_err();
        assert_eq!(err, expected);
        assert!(!err.to_string().contains("SECRET"));
    }
}

#[test]
fn a_redirect_is_not_followed() {
    let elsewhere = TcpListener::bind("127.0.0.1:0").unwrap();
    elsewhere.set_nonblocking(true).unwrap();
    let location = format!("Location: http://{}/\r\n", elsewhere.local_addr().unwrap());
    let (ai, _seen) = serve(307, &location, json!({}));
    ai.keys.save(Provider::Openai, KEY).unwrap();
    assert!(ai.ask(&to(Provider::Openai), &explain()).is_err());
    assert!(elsewhere.accept().is_err(), "the redirect was followed");
}

#[test]
fn without_a_key_nothing_is_sent() {
    let (ai, seen) = serve(200, "", chat("x"));
    for provider in [Provider::Gemini, Provider::Openai, Provider::Claude] {
        assert_eq!(ai.ask(&to(provider), &explain()), Err(AiError::NoKey));
        assert_eq!(ai.models(&to(provider)), Err(AiError::NoKey));
    }
    assert!(seen.try_recv().is_err());
}

#[test]
fn no_connection_is_reported_as_offline() {
    let ai = Assistant::for_tests("http://127.0.0.1:9".into());
    assert_eq!(
        ai.ask(&connection_with_model(), &explain()),
        Err(AiError::Offline)
    );
}

#[test]
fn models_are_listed_for_choosing() {
    let (ai, _seen) = serve(
        200,
        "",
        json!({"data": [{"id": "models/gemini-3.8-flash"}]}),
    );
    assert_eq!(
        ai.models(&connection_with_model()).unwrap(),
        ["gemini-3.8-flash"]
    );
}

/// On Windows this uses the real Credential Manager.
#[test]
fn a_key_can_be_saved_replaced_and_deleted() {
    let ai = Assistant::for_tests("key-round-trip".into());
    let has = |p| ai.keys.exists(p).unwrap();
    assert!(!has(Provider::Gemini));
    ai.keys.save(Provider::Gemini, "  first \n").unwrap();
    ai.keys.save(Provider::Gemini, "second").unwrap();
    assert!(has(Provider::Gemini) && !has(Provider::Claude));
    ai.keys.delete(Provider::Gemini).unwrap();
    ai.keys.delete(Provider::Gemini).unwrap();
    assert!(!has(Provider::Gemini));
    assert_eq!(
        ai.keys.save(Provider::Gemini, "two words"),
        Err(AiError::BadKey)
    );
}
