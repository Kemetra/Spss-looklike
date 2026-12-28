//! `resources/analyses/needs.json` says how many columns each analysis needs and takes. The page reads it
//! for its forms and for what the assistant may plan. Here the calculation is held to the same list: one
//! column fewer or more than it says, and the request is refused before R is asked.

use serde_json::{json, Map, Value};
use std::path::Path;
use thesis_studio_core::data_analysis::run_analysis;
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::CoreError;

/// Two groups, and more columns of numbers than any analysis takes.
fn wide() -> Dataset {
    let columns = 320;
    let mut text = (1..=columns)
        .map(|c| format!("c{c}"))
        .collect::<Vec<_>>()
        .join(",");
    for row in 0..12 {
        text += if row % 2 == 0 { "\na" } else { "\nb" };
        for c in 2..=columns {
            text += &format!(",{}", (row * c * 7 + c) % 11);
        }
    }
    load_built_in_csv("wide.csv", text.as_bytes()).unwrap()
}

fn keys(from: usize, n: usize) -> Vec<String> {
    (from..from + n).map(|c| format!("V{c}")).collect()
}

/// A request that is right in everything but the number of its columns.
fn asked(data: &Dataset, kind: &str, task: &str, columns: usize, others: usize) -> Value {
    let theory = json!({ "name": "A", "claims": [{ "target": "V10", "place": 1, "sign": null }], "tiedEqual": true });
    let mut request = json!({
        "token": data.summary.token, "analysis": kind, "outcome": "V2", "group": "V1",
        "variables": keys(10, columns), "further": { "others": keys(315 - others, others) },
        "more": { "task": task, "number": 5.0 },
    });
    let model = |mediators: Value, second: Value| json!({ "focal": "V3", "mediators": mediators, "moderator": second });
    match kind {
        "mediation" => request["model"] = model(json!(["V4"]), Value::Null),
        "moderation" | "agreement" => request["model"] = model(json!([]), json!("V4")),
        "turning" => request["model"] = model(json!([]), Value::Null),
        "raters" => {
            request["rating"] = json!({ "task": task, "accepted": ["1"], "order": [] });
            request["more"] = json!({});
        }
        "theories" => {
            request["theories"] = json!([theory, theory]);
            request["group"] = Value::Null;
        }
        "factorial" => request["second"] = json!("V5"),
        // One reader each time, so the second list is as long as the first.
        "readers" => request["further"]["others"] = json!(keys(200, columns)),
        "growth" => request["further"]["times"] = json!((0..columns).collect::<Vec<_>>()),
        _ => {}
    }
    request
}

fn refused(data: &Dataset, request: Value) -> Option<(String, String)> {
    let request = serde_json::from_value(request).unwrap();
    match run_analysis(data, &request, Path::new("no R here")) {
        Err(CoreError::Data { code, detail }) => Some((code, detail)),
        _ => None,
    }
}

/// The limits of one part, in every form of every analysis.
fn limits(part: &str) -> Vec<(String, String, usize, Option<usize>, usize)> {
    let list: Map<String, Value> =
        serde_json::from_str(include_str!("../../../resources/analyses/needs.json")).unwrap();
    let mut found = vec![];
    for (kind, about) in list {
        let alone = json!([{ "task": "" }]);
        let forms = about
            .get("forms")
            .unwrap_or(&alone)
            .as_array()
            .unwrap()
            .clone();
        for form in forms {
            let of = |name: &str| {
                let own = form.get("takes").and_then(|t| t.get(name));
                own.or_else(|| about.get("takes").and_then(|t| t.get(name)))
                    .cloned()
            };
            let number = |v: &Value| v.as_u64().map(|n| n as usize);
            let least = |name: &str| of(name).map_or(0, |v| number(&v[0]).unwrap());
            if let Some(limit) = of(part) {
                let beside = least(if part == "columns" {
                    "others"
                } else {
                    "columns"
                });
                let task = form["task"].as_str().unwrap().to_string();
                found.push((kind.clone(), task, least(part), number(&limit[1]), beside));
            }
        }
    }
    found
}

#[test]
fn the_calculation_takes_as_many_columns_as_the_list_says() {
    let data = wide();
    let few = Some(("choose_columns".to_string(), String::new()));
    let many = |most: usize| Some(("too_many_columns".to_string(), most.to_string()));
    let columns = limits("columns");
    assert!(columns.len() > 40, "{}", columns.len());
    for (kind, task, least, most, others) in columns {
        if least > 0 {
            let request = asked(&data, &kind, &task, least - 1, others);
            assert_eq!(refused(&data, request), few, "{kind} {task}");
        }
        if let Some(most) = most {
            let request = asked(&data, &kind, &task, most + 1, others);
            assert_eq!(refused(&data, request), many(most), "{kind} {task}");
            let request = asked(&data, &kind, &task, most, others);
            assert_ne!(refused(&data, request), many(most), "{kind} {task}");
        }
    }
    let others = limits("others");
    assert!(others.len() > 8, "{}", others.len());
    for (kind, task, least, most, columns) in others {
        if least > 0 {
            let request = asked(&data, &kind, &task, columns, least - 1);
            assert_eq!(refused(&data, request), few, "{kind} {task}");
        }
        let most = most.unwrap();
        let request = asked(&data, &kind, &task, columns, most + 1);
        assert_eq!(refused(&data, request), many(most), "{kind} {task}");
    }
}

#[test]
fn a_form_that_the_list_does_not_name_is_refused() {
    let data = wide();
    let request = serde_json::from_value(asked(&data, "preferences", "guess", 3, 0)).unwrap();
    let error = run_analysis(&data, &request, Path::new("no R here")).unwrap_err();
    assert!(
        error.to_string().contains("Unknown task 'guess'"),
        "{error}"
    );
}
