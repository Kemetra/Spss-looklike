//! The whole path against a local test server that records what it receives.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc::{channel, Receiver};
use thesis_studio_ai::{
    AiError, Assistant, Connection, Provider, Reply, Segment, Step, Task, Topic,
};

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

fn plan(hypotheses: &[&str]) -> Task {
    serde_json::from_value(json!({
        "task": "plan",
        "language": "ar",
        "request": if hypotheses.is_empty() { "هل يوجد فرق بين الذكور والإناث في الدرجات؟" } else { "" },
        "hypotheses": hypotheses,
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

fn step(
    hypothesis: usize,
    analysis: &str,
    outcome: &str,
    group: &str,
    variables: &[&str],
) -> Value {
    json!({"hypothesis": hypothesis, "analysis": analysis, "outcome": outcome, "group": group, "variables": variables, "aim": "سبب"})
}

fn steps(steps: &[Value]) -> String {
    json!({"steps": steps, "note": ""}).to_string()
}

fn task(value: Value) -> Task {
    serde_json::from_value(value).unwrap()
}

/// What the person gets when a model on this computer answers `reply`.
fn told(asked: &Task, reply: Value) -> Reply {
    let (ai, _seen) = serve(200, "", chat(&reply.to_string()));
    ai.ask(&connection_with_model(), asked).unwrap()
}

fn marked(segments: &[Segment]) -> Vec<&str> {
    segments
        .iter()
        .filter(|s| s.unverified)
        .map(|s| s.text.as_str())
        .collect()
}

fn whole(segments: &[Segment]) -> String {
    segments.iter().map(|s| s.text.as_str()).collect()
}

fn result(title: &str, p: &str) -> Value {
    json!({"title": title, "tables": [{"title": "T", "columns": ["p"], "rows": [{"label": "Score", "cells": [p]}]}]})
}

#[test]
fn a_column_said_by_its_name_is_found_when_only_one_has_that_name() {
    let mut asked = plan(&[]);
    let by_name =
        json!({"steps": [step(0, "compare_groups", "الدرجة", " النوع", &[])], "note": ""});
    let steps = |reply: Reply| match reply {
        Reply::Plan { steps, dropped, .. } => (steps, dropped),
        other => panic!("{other:?}"),
    };
    let (found, dropped) = steps(told(&asked, by_name.clone()));
    assert_eq!(
        (
            found[0].outcome.as_deref(),
            found[0].group.as_deref(),
            dropped
        ),
        (Some("V2"), Some("V1"), 0)
    );
    if let Task::Plan { columns, .. } = &mut asked {
        columns[0].name = "الدرجة".into();
    }
    assert_eq!(steps(told(&asked, by_name)), (vec![], 1));
}

#[test]
fn data_rows_cannot_be_sent_and_the_preview_is_what_is_sent() {
    let (ai, seen) = serve(
        200,
        "",
        chat(&steps(&[step(0, "compare_groups", "V2", "V1", &[])])),
    );
    ai.keys.save(Provider::Openai, KEY).unwrap();
    let reply = ai.ask(&to(Provider::Openai), &plan(&[])).unwrap();
    assert_eq!(
        reply,
        Reply::Plan {
            steps: vec![Step {
                hypothesis: 0,
                analysis: "compare_groups".into(),
                outcome: Some("V2".into()),
                group: Some("V1".into()),
                variables: vec![],
                reason: "سبب".into(),
            }],
            dropped: 0,
            note: String::new(),
        }
    );
    let sent = seen.recv().unwrap();
    assert!(sent
        .head
        .contains(&format!("bearer {}", KEY.to_lowercase())));
    assert!(!sent.body.to_string().contains("ROW-MARKER"));
    assert!(!sent.body.to_string().contains(KEY));
    let preview = plan(&[]).preview().unwrap();
    assert_eq!(sent.body["messages"][0]["content"], preview.instructions);
    assert_eq!(sent.body["messages"][1]["content"], preview.content);
    assert_eq!(sent.body["messages"].as_array().unwrap().len(), 2);
}

#[test]
fn steps_that_do_not_fit_the_form_are_dropped_and_counted() {
    let good = step(2, "compare_groups", "V2", "V1", &[]);
    let reply = told(
        &plan(&["H one", "H two"]),
        json!({"steps": [
            step(1, "anova", "V2", "V1", &[]),
            step(1, "compare_groups", "V9", "V1", &[]),
            good,
            step(1, "compare_groups", "V2", "V2", &[]),
            step(1, "compare_groups", "V2", "", &[]),
            step(1, "correlation", "", "", &["V2", "V2"]),
            step(7, "compare_groups", "V2", "V1", &[]),
        ], "note": " لا يوجد عمود للعمر "}),
    );
    let Reply::Plan {
        steps,
        dropped,
        note,
    } = reply
    else {
        panic!("expected a plan");
    };
    assert_eq!(
        steps.iter().map(|s| s.hypothesis).collect::<Vec<_>>(),
        [2, 0]
    );
    assert_eq!(dropped, 5);
    assert_eq!(note, "لا يوجد عمود للعمر");
}

#[test]
fn a_plan_of_hypotheses_sends_them_with_their_numbers() {
    let sent = plan(&["first one", "second one"]).preview().unwrap();
    assert!(sent
        .content
        .contains("\"number\": 2,\n      \"text\": \"second one\""));
    assert!(!sent.content.contains("\"request\""));
    assert!(sent
        .instructions
        .contains("one analysis for each hypothesis"));
}

#[test]
fn numbers_of_an_answer_are_looked_up_in_the_results_it_names() {
    let asked = task(json!({
        "task": "answer", "language": "en", "question": "Which matter?",
        "results": [result("One", ".012"), result("Two", ".340")],
    }));
    let Reply::Answer { sentences } = told(
        &asked,
        json!({"sentences": [
            {"text": "p was .012.", "results": [1, 1, 9]},
            {"text": "p was .340.", "results": [1]},
            {"text": "All is well.", "results": []},
            {"text": " ", "results": [1]},
        ]}),
    ) else {
        panic!("expected an answer");
    };
    assert_eq!(sentences.len(), 3);
    assert_eq!(sentences[0].results, [1]);
    assert!(marked(&sentences[0].segments).is_empty());
    assert_eq!(marked(&sentences[1].segments), [".340"]);
    assert!(sentences[2].results.is_empty());
}

#[test]
fn a_finding_must_quote_the_chapter() {
    let asked = task(json!({
        "task": "review", "language": "en",
        "paragraphs": ["Training causes higher scores.", "The groups are equal. Training causes higher scores."],
        "results": [result("One", ".012")],
    }));
    let finding = |paragraph: usize, quote: &str, kind: &str, better: &str| json!({"at": paragraph, "exact": quote, "kind": kind, "fault": "w", "rewrite": better});
    let Reply::Review { findings, dropped } = told(
        &asked,
        json!({"findings": [
            finding(2, "“Training causes higher scores.”", "cause", "Scores were higher, p = .012, d = 0.9."),
            finding(1, "The groups are equal.", "equal", "b"),
            finding(1, "Training doubles the scores.", "size", "b"),
            finding(1, "Training causes higher scores.", "style", "b"),
        ]}),
    ) else {
        panic!("expected findings");
    };
    assert_eq!(dropped, 2);
    // Both stand in the second paragraph, also the one that was given another place.
    assert_eq!(
        findings.iter().map(|f| f.paragraph).collect::<Vec<_>>(),
        [2, 2]
    );
    assert_eq!(findings[0].quote, "Training causes higher scores.");
    assert_eq!(marked(&findings[0].better), ["0.9"]);
}

#[test]
fn the_examiner_knows_only_the_evidence_and_the_answers() {
    let asked = task(json!({
        "task": "examine", "language": "en", "question": "Why this test?",
        "cover": ["assumptions"], "evidence": ["t = 2.13"],
        "turns": [{"ask": "Why this test?", "answer": "There were 42 people."}],
    }));
    let Reply::Examine {
        comment,
        missing,
        next,
    } = told(
        &asked,
        json!({"comment": "42 people and t = 2.13, but d = 0.5?", "missing": ["a", " ", "b", "c", "d"], "next": ""}),
    )
    else {
        panic!("expected an examiner");
    };
    assert_eq!(marked(&comment), ["0.5"]);
    assert_eq!(
        missing.iter().map(|m| whole(m)).collect::<Vec<_>>(),
        ["a", "b", "c"]
    );
    assert!(next.is_empty());
    let silent = task(
        json!({"task": "examine", "language": "en", "question": "q", "turns": [{"ask": "q", "answer": " "}]}),
    );
    assert_eq!(silent.preview(), Err(AiError::NothingToSend));
}

fn themes() -> Task {
    task(json!({
        "task": "themes", "language": "en", "question": "Why?",
        "topics": ["Time"], "answers": ["no time", "too dear", "no time, no money"],
    }))
}

#[test]
fn topics_hold_only_answers_that_were_sent() {
    let reply = told(
        &themes(),
        json!({"topics": [
            {"name": "Time", "numbers": [1, 3, 3, 8, 0]},
            {"name": " Money ", "numbers": [3, 2]},
            {"name": "Time", "numbers": [2]},
            {"name": "", "numbers": [1]},
            {"name": "Nobody", "numbers": [9]},
        ]}),
    );
    let topic = |name: &str, answers: &[usize]| Topic {
        name: name.into(),
        answers: answers.to_vec(),
    };
    assert_eq!(
        reply,
        Reply::Themes {
            topics: vec![topic("Time", &[1, 2, 3]), topic("Money", &[2, 3])]
        }
    );
}

#[test]
fn what_people_wrote_goes_to_this_computer_only() {
    let (ai, seen) = serve(200, "", chat("{}"));
    for provider in [Provider::Gemini, Provider::Openai, Provider::Claude] {
        ai.keys.save(provider, KEY).unwrap();
        assert_eq!(ai.ask(&to(provider), &themes()), Err(AiError::LocalOnly));
    }
    for model in ["gpt-oss:120b-cloud", "glm:cloud", " GLM:Cloud "] {
        let cloud = Connection {
            model: model.into(),
            ..to(Provider::Local)
        };
        assert_eq!(ai.ask(&cloud, &themes()), Err(AiError::LocalOnly));
    }
    assert!(seen.try_recv().is_err(), "something was sent");

    // A copy of a cloud model under another name: only the question about the model arrives.
    let (ai, seen) = serve(
        200,
        "",
        json!({"remote_host": "https://ollama.com:443", "remote_model": "gpt-oss:120b"}),
    );
    assert_eq!(
        ai.ask(&connection_with_model(), &themes()),
        Err(AiError::LocalOnly)
    );
    let asked = seen.recv().unwrap();
    assert!(asked.head.starts_with("post /api/show "));
    assert!(!asked.body.to_string().contains("no time"));
    assert!(seen.try_recv().is_err(), "the answers were sent");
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
