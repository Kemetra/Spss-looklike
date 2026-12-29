//! A result says which of the answers that it names only one person gave, so that the optional assistant
//! can read them under another name. Tests that need R are skipped without it. All data are invented.
//!
//! With THESIS_STUDIO_KEEP_ONE_ANSWER=FILE the results are written there, for `src/views/testData/oneAnswer.json`.

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::data_analysis::run_analysis;
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::prepare::prepare;
use thesis_studio_core::runtime::find_rscript_executable;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// One person is an imam, one answered "No" where everybody else said "Yes" or "Perhaps", and one is 91 years
/// old. In the last question "No" is a common answer.
fn people() -> Dataset {
    let mut seed = 5u32;
    let mut next = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 8) / f64::from(1u32 << 24)
    };
    let mut text = "Job,Smokes,Age,Member,First,Second,Result,Visits,Job again\n".to_string();
    for i in 0..121 {
        let job = match i {
            40 => "Imam",
            _ => ["Clerk", "Nurse", "Teacher"][i % 3],
        };
        let smokes = match i {
            70 => "No",
            _ => ["Perhaps", "Yes"][i % 2],
        };
        let age = if i == 90 { 91 } else { 30 + 10 * (i % 4) };
        let again = if i % 10 == 0 { "Clerk" } else { job };
        let member = ["No", "Yes"][(next() * 2.0) as usize];
        let (a, b) = (next() * 10.0, next() * 10.0);
        let y = 0.5 * a + 5.0 * next() + if i % 3 == 0 { 2.0 } else { 0.0 };
        text += &format!(
            "{job},{smokes},{age},{member},{a:.1},{b:.1},{y:.1},{},{again}\n",
            (next() * 5.0) as u32
        );
    }
    load_built_in_csv("people.csv", text.as_bytes()).unwrap()
}

/// The key of the column and the answer.
type Answers = Vec<(&'static str, &'static str)>;

/// What each analysis is asked, and the answers of one person that its result names.
fn asked() -> Vec<(&'static str, Value, Answers)> {
    let (job, smokes) = (("V1", "Imam"), ("V2", "No"));
    vec![
        (
            "descriptives",
            json!({"analysis": "descriptives", "variables": ["V1", "V2", "V4"]}),
            vec![job, smokes],
        ),
        (
            "association",
            json!({"analysis": "association", "outcome": "V1", "group": "V2"}),
            vec![job, smokes],
        ),
        (
            "regression",
            json!({"analysis": "regression", "outcome": "V7", "variables": ["V1", "V2", "V4", "V5"]}),
            vec![job, smokes],
        ),
        (
            "regression_codes",
            json!({"analysis": "regression", "outcome": "V7", "variables": ["V3", "V5"], "categories": ["V3"]}),
            vec![("V3", "91")],
        ),
        (
            "regression_plain",
            json!({"analysis": "regression", "outcome": "V7", "variables": ["V4", "V5"]}),
            vec![],
        ),
        (
            "blocks",
            json!({"analysis": "blocks", "outcome": "V7", "variables": ["V1", "V5"], "more": {"task": "", "steps": [1, 2]}}),
            vec![job],
        ),
        (
            "readers",
            json!({"analysis": "readers", "variables": ["V1"], "further": {"others": ["V9"]}}),
            vec![job],
        ),
        (
            "counts",
            json!({"analysis": "counts", "outcome": "V8", "variables": ["V1", "V5"], "further": {"others": []}}),
            vec![job],
        ),
        (
            "ask",
            json!({"analysis": "ask", "outcome": "V7", "variables": ["V1", "V5"], "question": {"factor": "V1", "from": 1, "to": 2}}),
            vec![job],
        ),
        (
            "shake",
            json!({"analysis": "shake", "outcome": "V7", "variables": ["V1", "V5"], "shake": {"base": "regression", "focal": ["V1=2"], "reason": "Written in the plan"}}),
            vec![job],
        ),
        (
            "factorial",
            json!({"analysis": "factorial", "outcome": "V7", "group": "V1", "variables": ["V5"]}),
            vec![job],
        ),
        (
            "many_answers",
            json!({"analysis": "many_answers", "outcome": "V1", "variables": ["V5"], "more": {"task": "unordered", "order": [1, 2, 3, 4]}}),
            vec![job],
        ),
        (
            "moderation",
            json!({"analysis": "moderation", "outcome": "V7", "variables": ["V1"], "model": {"focal": "V5", "mediators": [], "moderator": "V6"}}),
            vec![job],
        ),
        (
            "raters",
            json!({"analysis": "raters", "variables": ["V1", "V9"], "rating": {"task": "names"}}),
            vec![job],
        ),
    ]
}

#[test]
fn a_result_says_which_of_its_answers_one_person_gave() {
    let Some(rscript) = rscript() else { return };
    let data = people();
    let mut kept = serde_json::Map::new();
    for (name, mut request, expected) in asked() {
        request["token"] = data.summary.token.clone().into();
        let result = run_analysis(&data, &serde_json::from_value(request).unwrap(), &rscript);
        let result = result.unwrap_or_else(|e| panic!("{name}: {e}"));
        let found: Vec<(&str, &str)> = (result.said_by_one.iter())
            .filter(|l| !l.key.contains('|'))
            .map(|l| (l.key.as_str(), l.names[0].as_str()))
            .collect();
        assert_eq!(found, expected, "{name}");
        kept.insert(name.into(), serde_json::to_value(&result).unwrap());
    }
    if let Some(path) = std::env::var_os("THESIS_STUDIO_KEEP_ONE_ANSWER") {
        std::fs::write(path, serde_json::to_string(&kept).unwrap()).unwrap();
    }
}

#[test]
fn an_answer_counts_among_the_people_of_the_run() {
    let Some(rscript) = rscript() else { return };
    let data = people();
    // Without the first forty nurses only one is left.
    let nurses: Vec<usize> = (0..121).filter(|i| i % 3 == 1 && *i != 40).collect();
    let leave: Vec<usize> = nurses[..nurses.len() - 1].iter().map(|i| i + 2).collect();
    let request = json!({"token": data.summary.token, "analysis": "regression", "outcome": "V7", "variables": ["V1", "V5"], "leaveOut": leave});
    let result = run_analysis(&data, &serde_json::from_value(request).unwrap(), &rscript).unwrap();
    let names: Vec<&str> = (result.said_by_one.iter())
        .filter(|l| !l.key.contains('|'))
        .map(|l| l.names[0].as_str())
        .collect();
    assert_eq!(names, ["Imam", "Nurse"]);
}

#[test]
fn an_answer_counts_among_the_people_without_a_gap() {
    let Some(rscript) = rscript() else { return };
    // Two pilots, one of whom left the other questions empty.
    let mut text = "Job,Score,Age,Visits,Job again\n".to_string();
    for i in 0..90 {
        let job = match i {
            30 | 60 => "Pilot",
            _ => ["Clerk", "Nurse", "Teacher"][i % 3],
        };
        let (score, age) = (3 + (i * 7) % 11 + i % 3, 20 + (i * 13) % 37);
        text += &match i {
            60 => format!("{job},,,,\n"),
            _ => format!("{job},{score},{age},{},{job}\n", (i * 5) % 7),
        };
    }
    let data = load_built_in_csv("people.csv", text.as_bytes()).unwrap();
    let found = |mut request: Value| -> Vec<String> {
        request["token"] = data.summary.token.clone().into();
        let result = run_analysis(
            &data,
            &serde_json::from_value(request.clone()).unwrap(),
            &rscript,
        );
        let result = result.unwrap_or_else(|e| panic!("{request}: {e}"));
        let answers = result.said_by_one.iter().filter(|l| !l.key.contains('|'));
        answers
            .map(|l| format!("{} {}", l.key, l.names[0]))
            .collect()
    };
    for request in [
        json!({"analysis": "regression", "outcome": "V2", "variables": ["V1", "V3"]}),
        json!({"analysis": "blocks", "outcome": "V2", "variables": ["V1", "V3"], "more": {"task": "", "steps": [1, 2]}}),
        json!({"analysis": "counts", "outcome": "V4", "variables": ["V1", "V3"], "further": {"others": []}}),
        json!({"analysis": "ask", "outcome": "V2", "variables": ["V1", "V3"], "question": {"factor": "V1", "from": 1, "to": 3}}),
        json!({"analysis": "shake", "outcome": "V2", "variables": ["V1", "V3"], "shake": {"base": "regression", "focal": ["V1=3"], "reason": "Written in the plan"}}),
        json!({"analysis": "factorial", "outcome": "V2", "group": "V1", "variables": ["V3"]}),
        json!({"analysis": "many_answers", "outcome": "V1", "variables": ["V3"], "more": {"task": "unordered", "order": [1, 2, 3, 4]}}),
        json!({"analysis": "moderation", "outcome": "V2", "variables": ["V1"], "model": {"focal": "V3", "mediators": [], "moderator": "V4"}}),
    ] {
        assert_eq!(found(request.clone()), ["V1 Pilot"], "{request}");
    }
    // This one sets people without a gap beside everybody.
    let filled = json!({"analysis": "missing_answers", "outcome": "V2", "variables": ["V1", "V3"]});
    assert_eq!(found(filled), ["V1 Pilot"]);
    // Here each question is counted alone, and both pilots stand in the table.
    let described = json!({"analysis": "descriptives", "variables": ["V1", "V5"]});
    assert_eq!(found(described), ["V5 Pilot"]);
}

#[test]
fn a_person_who_alone_ties_the_groups_of_a_model_together_is_found() {
    let Some(rscript) = rscript() else { return };
    // Each line: the answers to three questions, and how many people gave them.
    let found = |cells: &[(&str, usize)], request: Value| -> Vec<String> {
        // The sign between keys can also stand in the name of a column and in an answer.
        let mut text = "Unit|Shift,B,C,Score,Amount,Third\n".to_string();
        for (answers, people) in cells {
            for i in 0..*people {
                let (score, amount) = (format!("{}.{}", (i * 7) % 11, (i * 3) % 10), i % 6);
                let third = (i * 5) % 7;
                // Somebody without any measurement, and people with a gap.
                text += &match i {
                    _ if answers.ends_with("none") => format!("{answers},,,\n"),
                    _ if answers.ends_with("twice") => format!("{answers},{score},{amount},\n"),
                    3 => format!("{answers},{score},{amount},\n"),
                    _ => format!("{answers},{score},{amount},{third}\n"),
                };
            }
        }
        let data = load_built_in_csv("people.csv", text.as_bytes()).unwrap();
        let mut request = request;
        request["token"] = data.summary.token.clone().into();
        let result = run_analysis(&data, &serde_json::from_value(request).unwrap(), &rscript);
        let result = result.unwrap_or_else(|e| panic!("{e}"));
        let entries = result.said_by_one.iter();
        entries
            .filter(|l| l.names.is_empty())
            .map(|l| l.key.clone())
            .collect()
    };
    let model = |variables: &[&str]| json!({"analysis": "regression", "outcome": "V4", "variables": variables});
    let two = [
        ("Lab|x,Day,p", 20),
        ("Lab|x,Night,p", 1),
        ("Office,Night,q", 20),
    ];
    assert_eq!(found(&two, model(&["V1", "V2"])), ["|", "V1|V2"]);
    assert_eq!(found(&two, model(&["V1", "V5"])), ["|"]);
    // Two people, or somebody on the other way between the groups: then no sum fits the one person.
    let pair = [
        ("Lab,Day,p", 20),
        ("Lab,Night,p", 2),
        ("Office,Night,q", 20),
    ];
    assert_eq!(found(&pair, model(&["V1", "V2"])), ["|"]);
    let round = [
        ("Lab,Day,p", 20),
        ("Lab,Night,p", 1),
        ("Office,Night,q", 20),
        ("Office,Day,q", 9),
    ];
    assert_eq!(found(&round, model(&["V1", "V2"])), ["|"]);
    // With a number for each pair, whoever is alone in one is fitted exactly.
    let each = json!({"analysis": "moderation", "outcome": "V4", "variables": [], "model": {"focal": "V1", "mediators": [], "moderator": "V2"}});
    assert_eq!(found(&round, each), ["|", "V1|V2"]);
    // Three questions together, where no two of them do it.
    let three = [("a,c,e", 1), ("b,d,e", 20), ("b,c,f", 20), ("a,d,f", 20)];
    assert_eq!(found(&three, model(&["V1", "V2", "V3"])), ["|", "V1|V2|V3"]);
    // The only one with an answer is known by that answer.
    let one = [("a,c,e", 20), ("b,d,e", 20), ("a,d,e", 9), ("b,Imam,f", 1)];
    assert_eq!(found(&one, model(&["V1", "V2"])), ["|"]);
    // Whoever has no answer to the third question is not in the model.
    let gap = [
        ("a,c,e", 20),
        ("a,c,f", 9),
        ("a,d,e", 1),
        ("b,d,e", 20),
        ("b,d,f", 9),
        ("b,c,", 5),
    ];
    assert_eq!(found(&gap, model(&["V1", "V2"])), ["|"]);
    assert_eq!(found(&gap, model(&["V1", "V2", "V3"])), ["|", "V1|V2"]);
    // Two amounts say the same as two groups, and three do when they are taken as groups.
    let amounts = [("a,0,e", 20), ("a,1,e", 1), ("b,1,e", 20)];
    assert_eq!(found(&amounts, model(&["V1", "V2"])), ["|", "V1|V2"]);
    let more = [
        ("a,0,5", 20),
        ("a,1,5", 1),
        ("b,1,5", 20),
        ("b,1,6", 9),
        ("a,0,7", 9),
    ];
    let mut as_groups = model(&["V1", "V3"]);
    let held = [("a,0,5", 20), ("a,1,6", 1), ("b,1,6", 20), ("b,1,7", 9)];
    assert_eq!(found(&held, as_groups.clone()), ["|"]);
    as_groups["categories"] = json!(["V3"]);
    assert_eq!(found(&held, as_groups.clone()), ["|", "V1|V3"]);
    assert_eq!(found(&more, as_groups), ["|"]);
    // The only one with a value is said by the column, without the value.
    let zeros = [("a,0,e", 20), ("b,1,e", 1), ("b,0,e", 20)];
    assert_eq!(found(&zeros, model(&["V1", "V2"])), ["|", "V2|"]);
    // The relationships of all columns together say what a model says. Each is about the people who have both numbers.
    let related = |columns: [&str; 2]| json!({"analysis": "correlation", "variables": columns});
    let numbers = [("0,0,4", 20), ("0,1,5", 1), ("1,1,6", 20), ("1,0,", 1)];
    assert_eq!(found(&zeros, related(["V2", "V4"])), ["|", "V2|"]);
    assert_eq!(found(&numbers, related(["V2", "V4"])), ["|"]);
    assert_eq!(
        found(
            &numbers,
            json!({"analysis": "correlation", "variables": ["V1", "V2", "V4"]})
        ),
        ["|"]
    );
    let gaps = [("0,1,4", 20), ("0,0,5", 1), ("1,0,", 9), ("1,1,6", 20)];
    assert_eq!(found(&gaps, related(["V2", "V3"])), ["|", "V2|"]);
    assert_eq!(found(&gaps, related(["V2", "V4"])), ["|"]);
    // What is held constant can also be groups.
    let held = |other: &str| json!({"analysis": "partial", "variables": ["V4", "V5"], "further": {"others": [other]}});
    let groups = [("Clerk,0,e", 20), ("Nurse,1,e", 20), ("Imam,1,e", 1)];
    assert_eq!(found(&groups, held("V1")), ["|", "V1|"]);
    assert_eq!(found(&groups, held("V2")), ["|"]);
    assert_eq!(found(&zeros, held("V2")), ["|", "V2|"]);
    // The two people of a pair: what either of them scored is a result, also one with two values.
    let pairs = |factors: [&str; 2], partner: &str| json!({"analysis": "pair_links", "outcome": "V4", "variables": factors, "further": {"others": [partner]}});
    let both = [("0,0,p", 20), ("0,1,p", 1), ("1,1,q", 20)];
    assert_eq!(found(&both, pairs(["V1", "V2"], "V5")), ["|", "V1|V2"]);
    assert_eq!(found(&both, pairs(["V1", "V6"], "V2")), ["|"]);
    // In a model of change whoever was measured once takes part, and nobody else.
    let growth = json!({"analysis": "growth", "variables": ["V4", "V5", "V6"], "further": {"times": [0, 1, 2], "others": ["V1", "V2"]}});
    assert_eq!(found(&two, growth.clone()), ["|", "V1|V2"]);
    let unmeasured = [
        ("a,c,p", 20),
        ("a,d,p", 1),
        ("b,d,p", 20),
        ("b,c,none", 1),
        ("a,d,some", 0),
    ];
    assert_eq!(found(&unmeasured, growth.clone()), ["|", "V1|V2"]);
    // The one who ties the groups was not measured each time, and another one like this never.
    let twice = [
        ("a,c,p", 20),
        ("a,d,twice", 1),
        ("a,d,none", 1),
        ("b,d,p", 20),
    ];
    assert_eq!(found(&twice, growth), ["|", "V1|V2"]);
    // Where the only pilot is known by the job, the other of the same shift is the only one on it who is left.
    let after = [("a,c,e", 20), ("b,c,e", 20), ("Pilot,d,e", 1), ("a,d,e", 1)];
    assert_eq!(found(&after, model(&["V1", "V2"])), ["|", "V1|V2"]);
}

/// Each relationship of a correlation has its own people where there are gaps.
#[test]
fn a_person_is_looked_for_among_the_people_of_each_relationship() {
    let Some(rscript) = rscript() else { return };
    // Two columns of no and yes, a score and another number. `s` and `n` stand for any score and number.
    let ask = |cells: &[(&str, usize)], mut request: Value| -> Vec<String> {
        let more = cells[0].0.matches(',').count() - 3;
        let mut text = format!("A,B,Score,Other{}\n", ",More".repeat(more));
        for (answers, people) in cells {
            for i in 0..*people {
                let score = format!("{}.{}", 1 + (i * 7) % 11, (i * 3) % 10);
                let row = (answers.replace('s', &score)).replace('n', &((i * 5) % 7).to_string());
                text += &format!("{row}\n");
            }
        }
        let data = load_built_in_csv("people.csv", text.as_bytes()).unwrap();
        request["token"] = data.summary.token.clone().into();
        let result = run_analysis(&data, &serde_json::from_value(request).unwrap(), &rscript);
        let result = result.unwrap_or_else(|e| panic!("{e}"));
        (result.said_by_one.iter())
            .filter(|l| l.key.contains('|'))
            .map(|l| l.key.clone())
            .collect()
    };
    let found = |cells: &[(&str, usize)], variables: &[&str], complete: bool| {
        ask(
            cells,
            json!({"analysis": "correlation", "variables": variables, "completeRows": complete}),
        )
    };
    let all = ["V1", "V2", "V3", "V4"];
    // Two people tie the columns together. One has no score, and the other has no other number.
    let tied = [
        ("0,0,s,n", 20),
        ("0,1,,n", 1),
        ("0,1,s,", 1),
        ("1,1,s,n", 20),
    ];
    assert_eq!(found(&tied, &all, false), ["|", "V1|V2"]);
    assert_eq!(found(&tied, &all, true), ["|"]);
    // The same, but another person like this has a score too.
    let two = [("0,0,s,n", 20), ("0,1,s,n", 2), ("1,1,s,n", 20)];
    assert_eq!(found(&two, &all, false), ["|"]);
    // The columns alone, without a score that goes with both.
    let one = [("0,0,s,n", 20), ("0,1,s,n", 1), ("1,1,s,n", 20)];
    assert_eq!(found(&one, &["V1", "V2"], false), ["|"]);
    assert_eq!(found(&one, &["V1", "V2", "V3"], false), ["|", "V1|V2"]);
    // Only among the few without any gap is somebody alone, and no relationship is about these.
    let few = [
        ("0,0,s,", 20),
        ("0,0,s,n", 9),
        ("1,0,s,n", 1),
        ("1,0,s,", 20),
        ("1,0,,n", 20),
        ("0,1,s,n", 9),
    ];
    assert_eq!(found(&few, &all, false), ["|"]);
    assert_eq!(found(&few, &all, true), ["|", "V1|"]);
    // Whoever is alone in one relationship, with everybody else in the others.
    let pair = [
        ("0,0,s,n", 20),
        ("1,0,,n", 9),
        ("1,1,s,n", 1),
        ("0,1,s,n", 20),
    ];
    assert_eq!(found(&pair, &all, false), ["|", "V1|"]);
    // A column and its copy, where one person has a gap.
    let copy = [("0,0,s,n", 20), ("1,1,s,n", 9), ("1,,s,n", 1)];
    assert_eq!(found(&copy, &all, false), ["|", "V1|V2"]);
    assert_eq!(found(&copy, &all, true), ["|"]);
    // Two amounts that differ for one person only. The ranks of both differ for this person too.
    let amounts = [
        ("1,1,s,n", 20),
        ("2,2,s,n", 20),
        ("3.5,3.5,s,n", 9),
        ("3.5,10,s,n", 1),
        ("12,12,s,n", 9),
    ];
    assert_eq!(found(&amounts, &all, false), ["|", "V1|V2"]);
    for method in ["spearman", "kendall"] {
        let ranks =
            json!({"analysis": "correlation", "variables": ["V1", "V2", "V3"], "method": method});
        assert_eq!(ask(&one, ranks), ["|", "V1|V2"], "{method}");
    }
    // Three or thirteen items and their average, which is there although one person left out an item. Many different rows,
    // so that nobody is found by chance, also among amounts of a million.
    // Large amounts with cents have a sum in place of the average.
    let cents = 12_345_678.91;
    for (items, unit) in [(3, 1.0), (13, 1.0), (3, 700_000.0), (3, cents)] {
        for gap in [true, false] {
            let rows: Vec<String> = (0..60)
                .map(|i| {
                    let mut own: Vec<Option<f64>> = (0..items)
                        .map(|k| {
                            Some(
                                f64::from(1 + (i * i * (k + 3) + i * k * k + k * 5) % 101 % 5)
                                    * unit,
                            )
                        })
                        .collect();
                    if gap && i == 8 {
                        own[1] = None;
                    }
                    let given: Vec<f64> = own.iter().flatten().copied().collect();
                    let of = if unit == cents { 1 } else { given.len() };
                    let average = given.iter().sum::<f64>() / of as f64;
                    let cells = own
                        .iter()
                        .map(|v| v.map_or(String::new(), |v| v.to_string()));
                    format!(
                        "{},{average},{}.5",
                        cells.collect::<Vec<_>>().join(","),
                        i * 37 % 97
                    )
                })
                .collect();
            let cells: Vec<(&str, usize)> = rows.iter().map(|r| (r.as_str(), 1)).collect();
            let keys: Vec<String> = (1..=items + 2).map(|n| format!("V{n}")).collect();
            let found = ask(
                &cells,
                json!({"analysis": "correlation", "variables": keys}),
            );
            let scale = keys[..=items as usize].join("|");
            let expected = if gap {
                vec!["|", scale.as_str()]
            } else {
                vec!["|"]
            };
            assert_eq!(found, expected, "{items} {unit}");
        }
    }
    // An answer that means none is a gap.
    let mut coded = json!({"analysis": "correlation", "variables": ["V1", "V3"]});
    let codes = [("0,0,s,n", 20), ("1,0,s,n", 1), ("9,0,s,n", 20)];
    assert_eq!(ask(&codes, coded.clone()), ["|"]);
    coded["missingCodes"] = json!([{"column": "V1", "value": 9}]);
    assert_eq!(ask(&codes, coded), ["|", "V1|"]);
    // What is held constant, also as groups, and among the people without a gap.
    let held = |categories: &[&str]| json!({"analysis": "partial", "variables": ["V3", "V4"], "further": {"others": ["V1", "V2"]}, "categories": categories});
    let groups = [
        ("1,0,s,n", 20),
        ("1,1,s,n", 9),
        ("2,1,s,n", 20),
        ("3,1,s,n", 1),
        ("3,0,s,", 5),
    ];
    assert_eq!(ask(&groups, held(&["V1"])), ["|", "V1|"]);
    assert_eq!(ask(&one, held(&[])), ["|", "V1|V2"]);
    assert_eq!(ask(&two, held(&[])), ["|"]);
}

/// In each analysis one person stands alone somewhere, with a number that nobody else has: a score of 17.37 in
/// a cell of two factors, 91.93 in a job, 543 days, 88.8 and 77.7 far from everybody, 63.21 as the only
/// answer of a column, 2 as the only answer to an item, and 37 visits. The same
/// person is the first in the alphabet in some columns, the one that a model compares all others with, and the last in one.
const LONE: [&str; 6] = ["17.37", "91.93", "543", "88.8", "77.7", "63.21"];

fn alone() -> Dataset {
    let mut seed = 11u32;
    let mut next = || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 8) / f64::from(1u32 << 24)
    };
    let mut text =
        "Job,Sex,Ward,Score,Again,Days,Happened,Far,Farther,Item one,Item two,Item three,Rare,Post,Only,Visits,Place,Last,With a gap,Unit,Shift,Few,Among zeros,In office,By night,Boy,Steps,Gappy\n"
            .to_string();
    for i in 0..81 {
        let imam = i == 40;
        let job = if imam {
            "Imam"
        } else {
            ["Clerk", "Nurse"][i % 2]
        };
        let ward = ["North", "South", "East"][i % 3];
        // The only man in the ward of the north.
        let man = i == 12 || (i % 3 != 0 && i % 5 < 2);
        let score = match i {
            12 => 17.37,
            _ => 5.0 + (next() * 40.0).round() / 10.0,
        };
        let again = if imam {
            91.93
        } else {
            50.0 + (next() * 90.0).round() / 10.0
        };
        let days = if imam {
            543.0
        } else {
            1.0 + (next() * 30.0).floor()
        };
        let happened = if imam || next() < 0.6 { "yes" } else { "no" };
        let far = if imam {
            88.8
        } else {
            (next() * 40.0).round() / 10.0
        };
        let farther = if imam {
            77.7
        } else {
            (next() * 40.0).round() / 10.0
        };
        let mut item = || 3 + (next() * 3.0) as u32;
        let (one, two) = (item(), item());
        text += &format!(
            "{job},{},{ward},{score},{again},{days},{happened},{far},{farther},{one},{two},{},{},{},{},{},P{},{},{},{},{},{},{},{},{},{},{},{}\n",
            if man { "Man" } else { "Woman" },
            if imam { "2" } else { "" },
            if imam { "63.21" } else { "" },
            // The first in the alphabet is the one that a model compares the others with.
            if imam {
                "Aide"
            } else {
                ["Clerk", "Nurse", "Teacher"][i % 3]
            },
            if imam { "Man" } else { "Woman" },
            if imam { 37 } else { (i * 7) % 5 },
            i % 9,
            if imam { "Zealot" } else { "Other" },
            if i % 13 == 5 {
                String::new()
            } else {
                (i * 3 % 8).to_string()
            },
            // Everybody in the laboratory works by day and everybody else by night, but for this person.
            if i % 2 == 0 { "Lab" } else { "Office" },
            if i % 2 == 0 && !imam { "Day" } else { "Night" },
            // The only boy in the laboratory.
            if imam || i % 4 == 1 { "Boys" } else { "Girls" },
            usize::from(imam),
            i % 2,
            usize::from(i % 2 == 1 || imam),
            usize::from(imam || i % 4 == 1),
            if imam { 4 } else { 3 + i * i % 7 % 3 },
            if i % 13 == 5 {
                String::new()
            } else {
                again.to_string()
            },
        );
    }
    let data = load_built_in_csv("alone.csv", text.as_bytes()).unwrap();
    let axis = json!({"key": "S1", "name": "Items", "items": ["V10", "V11", "V12"], "reversed": [], "min": 1, "max": 5, "minAnswered": 0.5});
    let work = json!({"excluded": [], "missing": [], "codings": [], "axes": [axis], "words": {"coded": "c", "reversed": "r"}});
    prepare(&Arc::new(data), &serde_json::from_value(work).unwrap()).unwrap()
}

/// The numbers of one person that the results print. What the page does with them is in `src/views/loneValues.test.ts`.
/// With THESIS_STUDIO_KEEP_LONE_VALUES=FILE the results are written there, for `src/views/testData/loneValues.json`.
#[test]
fn the_number_of_one_person_stands_in_these_results() {
    let Some(rscript) = rscript() else { return };
    let data = alone();
    let mut kept = serde_json::Map::new();
    for (name, mut request) in [
        (
            "two_factors",
            json!({"analysis": "factorial", "outcome": "V4", "group": "V3", "second": "V2", "variables": []}),
        ),
        (
            "waiting",
            json!({"analysis": "waiting", "outcome": "V6", "group": "V1", "event": 2, "variables": [], "further": {"others": ["V7"]}}),
        ),
        (
            "clusters",
            json!({"analysis": "clusters", "variables": ["V8", "V9"], "further": {"count": 2}}),
        ),
        (
            "item_table",
            json!({"analysis": "item_table", "variables": ["S1"]}),
        ),
        (
            "descriptives",
            json!({"analysis": "descriptives", "variables": ["V10", "V13"]}),
        ),
        (
            "regression",
            json!({"analysis": "regression", "outcome": "V5", "variables": ["V1"]}),
        ),
        (
            "ask",
            json!({"analysis": "ask", "outcome": "V5", "variables": ["V1"], "question": {"factor": "V1", "from": 1, "to": 2}}),
        ),
        (
            "regression_first",
            json!({"analysis": "regression", "outcome": "V5", "variables": ["V14"]}),
        ),
        (
            "regression_more",
            json!({"analysis": "regression", "outcome": "V5", "variables": ["V1", "V3", "V4"]}),
        ),
        (
            "blocks_first",
            json!({"analysis": "blocks", "outcome": "V5", "variables": ["V14", "V4"], "more": {"task": "", "steps": [1, 2]}}),
        ),
        (
            "blocks",
            json!({"analysis": "blocks", "outcome": "V5", "variables": ["V1", "V4"], "more": {"task": "", "steps": [1, 2]}}),
        ),
        (
            "nested_first",
            json!({"analysis": "nested", "outcome": "V5", "group": "V17", "variables": ["V14"]}),
        ),
        (
            "nested",
            json!({"analysis": "nested", "outcome": "V5", "group": "V17", "variables": ["V1"]}),
        ),
        (
            "mediation_first",
            json!({"analysis": "mediation", "outcome": "V5", "variables": [], "model": {"focal": "V15", "mediators": ["V8"], "serial": false}}),
        ),
        (
            "mediation_held",
            json!({"analysis": "mediation", "outcome": "V5", "variables": ["V14"], "model": {"focal": "V4", "mediators": ["V8"], "serial": false}}),
        ),
        (
            "moderation_first",
            json!({"analysis": "moderation", "outcome": "V5", "variables": ["V14"], "model": {"focal": "V4", "mediators": [], "moderator": "V8"}}),
        ),
        (
            "counts_first",
            json!({"analysis": "counts", "outcome": "V16", "variables": ["V14"], "further": {"others": []}}),
        ),
        (
            "counts",
            json!({"analysis": "counts", "outcome": "V16", "variables": ["V1"], "further": {"others": []}}),
        ),
        (
            "growth_first",
            json!({"analysis": "growth", "variables": ["V5", "V8", "V9"], "further": {"times": [0, 1, 3], "others": ["V14"]}}),
        ),
        (
            "growth",
            json!({"analysis": "growth", "variables": ["V5", "V8", "V9"], "further": {"times": [0, 1, 3], "others": ["V1"]}}),
        ),
        (
            "missing_answers_first",
            json!({"analysis": "missing_answers", "outcome": "V5", "variables": ["V14", "V19"]}),
        ),
        (
            "ask_first",
            json!({"analysis": "ask", "outcome": "V5", "variables": ["V14", "V4"], "question": {"factor": "V14", "from": 1, "to": 2}}),
        ),
        (
            "shake_with_last",
            json!({"analysis": "shake", "outcome": "V5", "variables": ["V4", "V18"], "shake": {"base": "regression", "focal": ["V4"], "debated": ["V18"], "reason": "Written in the plan"}}),
        ),
        (
            "shake_groups_with_last",
            json!({"analysis": "shake", "outcome": "V5", "variables": ["V3", "V18"], "shake": {"base": "regression", "focal": ["V3=2"], "debated": ["V18"], "reason": "Written in the plan"}}),
        ),
        (
            "shake_with_zeros",
            json!({"analysis": "shake", "outcome": "V5", "variables": ["V3", "V23"], "shake": {"base": "regression", "focal": ["V3=2"], "debated": ["V23"], "reason": "Written in the plan"}}),
        ),
        (
            "shake_first",
            json!({"analysis": "shake", "outcome": "V5", "variables": ["V14", "V4"], "shake": {"base": "regression", "focal": ["V14=2"], "reason": "Written in the plan"}}),
        ),
        (
            "factorial_first",
            json!({"analysis": "factorial", "outcome": "V5", "group": "V14", "variables": ["V4"]}),
        ),
        (
            "linked",
            json!({"analysis": "regression", "outcome": "V5", "variables": ["V20", "V21"]}),
        ),
        (
            "linked_growth",
            json!({"analysis": "growth", "variables": ["V5", "V8", "V9"], "further": {"times": [0, 1, 3], "others": ["V20", "V21"]}}),
        ),
        (
            "linked_nested",
            json!({"analysis": "nested", "outcome": "V5", "group": "V17", "variables": ["V20", "V21"]}),
        ),
        (
            "linked_missing",
            json!({"analysis": "missing_answers", "outcome": "V5", "variables": ["V20", "V21", "V19"]}),
        ),
        (
            "linked_blocks",
            json!({"analysis": "blocks", "outcome": "V5", "variables": ["V20", "V21"], "more": {"task": "", "steps": [1, 2]}}),
        ),
        (
            "linked_ask",
            json!({"analysis": "ask", "outcome": "V5", "variables": ["V20", "V21"], "question": {"factor": "V20", "from": 1, "to": 2}}),
        ),
        (
            "linked_mediation",
            json!({"analysis": "mediation", "outcome": "V5", "variables": ["V21"], "model": {"focal": "V20", "mediators": ["V8"], "serial": false}}),
        ),
        (
            "linked_moderation",
            json!({"analysis": "moderation", "outcome": "V5", "variables": [], "model": {"focal": "V20", "mediators": [], "moderator": "V22"}}),
        ),
        (
            "one_among_zeros",
            json!({"analysis": "regression", "outcome": "V5", "variables": ["V23", "V4"]}),
        ),
        (
            "unlinked",
            json!({"analysis": "regression", "outcome": "V5", "variables": ["V20", "V22", "V4"]}),
        ),
        (
            "cause_map_first",
            json!({"analysis": "cause_map", "outcome": "V5", "variables": ["V4"], "map": {"nodes": [{"name": "V15"}, {"name": "V5"}, {"name": "V4"}], "arrows": [[0, 1]], "focal": 0, "outcome": 1, "held": [2], "lacking": [], "claims": []}}),
        ),
        (
            "cause_map_last",
            json!({"analysis": "cause_map", "outcome": "V5", "variables": ["V4"], "map": {"nodes": [{"name": "V18"}, {"name": "V5"}, {"name": "V4"}], "arrows": [[0, 1]], "focal": 0, "outcome": 1, "held": [2], "lacking": [], "claims": []}}),
        ),
        (
            "agreement_first",
            json!({"analysis": "agreement", "outcome": "V5", "variables": ["V15"], "model": {"focal": "V4", "mediators": [], "moderator": "V8"}}),
        ),
        (
            "turning_first",
            json!({"analysis": "turning", "outcome": "V5", "variables": ["V15"], "model": {"focal": "V4", "mediators": []}}),
        ),
        (
            "mediation_last",
            json!({"analysis": "mediation", "outcome": "V5", "variables": [], "model": {"focal": "V18", "mediators": ["V8"], "serial": false}}),
        ),
        (
            "ask_among_zeros",
            json!({"analysis": "ask", "outcome": "V5", "variables": ["V23", "V4"], "question": {"factor": "V23", "from": 0, "to": 1}}),
        ),
        // The question is about a column that this person does not hold.
        (
            "linked_ask_other",
            json!({"analysis": "ask", "outcome": "V5", "variables": ["V4", "V20", "V21"], "question": {"factor": "V4", "from": 6, "to": 8}}),
        ),
        (
            "linked_counts",
            json!({"analysis": "counts", "outcome": "V16", "variables": ["V20", "V21"], "further": {"others": []}}),
        ),
        (
            "growth_among_zeros",
            json!({"analysis": "growth", "variables": ["V5", "V8", "V9"], "further": {"times": [0, 1, 3], "others": ["V23"]}}),
        ),
        // Two columns of numbers that say the same as the laboratory and the night.
        (
            "linked_numbers",
            json!({"analysis": "nested", "outcome": "V5", "group": "V17", "variables": ["V24", "V25"]}),
        ),
        (
            "linked_moderation_numbers",
            json!({"analysis": "moderation", "outcome": "V5", "variables": [], "model": {"focal": "V24", "mediators": [], "moderator": "V26"}}),
        ),
        (
            "linked_ask_numbers",
            json!({"analysis": "ask", "outcome": "V5", "variables": ["V24", "V25"], "question": {"factor": "V24", "from": 0, "to": 1}}),
        ),
        (
            "linked_agreement",
            json!({"analysis": "agreement", "outcome": "V5", "variables": ["V24", "V25"], "model": {"focal": "V4", "mediators": [], "moderator": "V6"}}),
        ),
        (
            "linked_pairs",
            json!({"analysis": "pair_links", "outcome": "V5", "variables": ["V24", "V25", "V4", "V19"], "further": {"others": ["V8"]}}),
        ),
        (
            "pairs_among_zeros",
            json!({"analysis": "pair_links", "outcome": "V5", "variables": ["V23", "V4"], "further": {"others": ["V8"]}}),
        ),
        (
            "linked_steps",
            json!({"analysis": "blocks", "outcome": "V5", "variables": ["V24", "V25"], "more": {"task": "", "steps": [1, 2]}}),
        ),
        (
            "linked_split",
            json!({"analysis": "nested", "outcome": "V5", "group": "V17", "variables": ["V24", "V25"], "further": {"split": true}}),
        ),
        (
            "limits_among_zeros",
            json!({"analysis": "many_answers", "outcome": "V27", "variables": ["V23", "V4"], "more": {"task": "ordered", "order": [3, 4, 5]}}),
        ),
        (
            "limits_first",
            json!({"analysis": "many_answers", "outcome": "V27", "variables": ["V14"], "more": {"task": "ordered", "order": [3, 4, 5]}}),
        ),
        (
            "limits",
            json!({"analysis": "many_answers", "outcome": "V27", "variables": ["V22", "V4"], "more": {"task": "ordered", "order": [3, 4, 5]}}),
        ),
        // The result has gaps, so its coefficients stand in a second table: what if those people had scored lower or higher.
        (
            "missing_among_zeros",
            json!({"analysis": "missing_answers", "outcome": "V28", "variables": ["V23", "V4"]}),
        ),
        (
            "linked_gaps",
            json!({"analysis": "missing_answers", "outcome": "V28", "variables": ["V24", "V25", "V4"]}),
        ),
        (
            "cause_map_among_zeros",
            json!({"analysis": "cause_map", "outcome": "V5", "variables": ["V4"], "map": {"nodes": [{"name": "V23"}, {"name": "V5"}, {"name": "V4"}], "arrows": [[0, 1]], "focal": 0, "outcome": 1, "held": [2], "lacking": [], "claims": []}}),
        ),
        (
            "linked_map",
            json!({"analysis": "cause_map", "outcome": "V5", "variables": ["V25"], "map": {"nodes": [{"name": "V24"}, {"name": "V5"}, {"name": "V25"}], "arrows": [[0, 1]], "focal": 0, "outcome": 1, "held": [2], "lacking": [], "claims": []}}),
        ),
        (
            "map_beside_zeros",
            json!({"analysis": "cause_map", "outcome": "V5", "variables": ["V23"], "map": {"nodes": [{"name": "V4"}, {"name": "V5"}, {"name": "V23"}], "arrows": [[0, 1]], "focal": 0, "outcome": 1, "held": [2], "lacking": [], "claims": []}}),
        ),
        // The second column is an amount, so nobody holds a group of it.
        (
            "moderation_amount",
            json!({"analysis": "moderation", "outcome": "V5", "variables": [], "model": {"focal": "V24", "mediators": [], "moderator": "V4"}}),
        ),
        (
            "correlation_among_zeros",
            json!({"analysis": "correlation", "variables": ["V5", "V23"]}),
        ),
        (
            "correlations_among_zeros",
            json!({"analysis": "correlation", "variables": ["V5", "V4", "V23"]}),
        ),
        (
            "ranks_among_zeros",
            json!({"analysis": "correlation", "variables": ["V5", "V23"], "method": "spearman"}),
        ),
        (
            "linked_correlations",
            json!({"analysis": "correlation", "variables": ["V5", "V4", "V24", "V25"]}),
        ),
        (
            "partial_among_zeros",
            json!({"analysis": "partial", "variables": ["V5", "V23"], "further": {"others": ["V4"]}}),
        ),
        (
            "partial_beside_one",
            json!({"analysis": "partial", "variables": ["V5", "V4", "V8"], "further": {"others": ["V1"]}}),
        ),
        (
            "ask_two",
            json!({"analysis": "ask", "outcome": "V5", "variables": ["V4", "V14"], "question": {"factor": "V4", "from": 6, "to": 8}}),
        ),
    ] {
        request["token"] = data.summary.token.clone().into();
        let result = run_analysis(&data, &serde_json::from_value(request).unwrap(), &rscript);
        let result = result.unwrap_or_else(|e| panic!("{name}: {e}"));
        kept.insert(name.into(), serde_json::to_value(&result).unwrap());
    }
    // A shaken result does not name the groups of its factors, but the column in which one is of one person.
    for name in [
        "shake_with_last",
        "shake_groups_with_last",
        "shake_with_zeros",
    ] {
        let keys =
            |key| (kept[name]["saidByOne"].as_array().unwrap().iter()).any(|l| l["key"] == key);
        assert!(keys("V18|") || keys("V23|"), "{name}");
    }
    let all = serde_json::to_string(&kept).unwrap();
    for number in LONE {
        assert!(all.contains(number), "{number}");
    }
    if let Some(path) = std::env::var_os("THESIS_STUDIO_KEEP_LONE_VALUES") {
        std::fs::write(path, all).unwrap();
    }
}
