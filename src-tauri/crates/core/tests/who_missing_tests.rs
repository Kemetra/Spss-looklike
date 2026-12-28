//! Who is missing from the data: people who left between two times, late answers, and the groups of those who answered
//! beside those who were asked. Also what a result with filled in answers would be if the missing people differed.
//! Skipped without R. The numbers are compared with a second calculation in `scripts/compare_with_r`.

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::r_code::{scripts, RCodeRequest};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::{CoreError, CoreResult};

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

fn open(text: &str) -> Dataset {
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

/// 200 people asked before a course; 60 of them, mostly with little trust, did not come back. V1 to V8: trust, age, way,
/// the two answers after the course, the day, the written day, and the wave of the reminder.
fn course() -> Dataset {
    let mut text = String::from("trust,age,way,after1,after2,day,sent,wave\n");
    for i in 0..200_u32 {
        let trust = 1 + (i * 7) % 5;
        let left = (trust <= 2 && i % 3 != 0) || i % 25 == 3;
        let after = |shift: u32| match left {
            true => String::new(),
            false => (1 + (i * 3 + shift) % 5).to_string(),
        };
        let second = if i % 40 == 0 { String::new() } else { after(2) };
        let day = 1 + i / 8;
        text += &format!(
            "{trust},{},{},{},{second},{day},{day:02}/03/2026 10:{:02},{}\n",
            20 + (i * 11) % 23,
            ["home", "campus", "both"][(i % 7 % 3) as usize],
            after(0),
            i % 8,
            if i < 60 { 1 } else { 2 },
        );
    }
    open(&text)
}

fn ask(data: &Dataset, parts: &Value) -> Option<CoreResult<DataAnalysisResult>> {
    let mut request =
        json!({"token": data.summary.token, "analysis": "who_missing", "variables": []});
    for (key, value) in parts.as_object().unwrap() {
        request[key] = value.clone();
    }
    let request = serde_json::from_value(request).unwrap();
    Some(run_analysis(data, &request, &rscript()?))
}

fn cell(result: &DataAnalysisResult, table: &str, row: &str, column: &str) -> Option<f64> {
    let table = result.tables.iter().find(|t| t.id == table)?;
    let at = table.columns.iter().position(|c| c.key == column)?;
    table.rows.iter().find(|r| r.label.key == row)?.cells[at]
}

fn noted(result: &DataAnalysisResult, code: &str) -> Option<Vec<String>> {
    let note = result.notes.iter().find(|n| n.code == code)?;
    Some(note.detail.names.clone())
}

fn code(outcome: CoreResult<DataAnalysisResult>) -> (String, String) {
    match outcome.unwrap_err() {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("{other:?}"),
    }
}

fn left(more: Value) -> Value {
    let mut parts = json!({"variables": ["V1", "V2", "V3"], "more": {"task": "left"}, "further": {"others": ["V4", "V5"]}});
    for (key, value) in more.as_object().unwrap() {
        parts[key] = value.clone();
    }
    parts
}

#[test]
fn those_who_left_are_compared_with_those_who_stayed() {
    let data = course();
    let Some(result) = ask(&data, &left(json!({}))) else {
        return;
    };
    let result = result.unwrap();
    let gone = data.columns[3]
        .values
        .iter()
        .filter(|v| v.is_none())
        .count() as f64;
    assert_eq!(cell(&result, "gone_people", "gone", "n"), Some(gone));
    assert_eq!(
        cell(&result, "gone_people", "here", "n"),
        Some(200.0 - gone)
    );
    // Those who answered only one of the two questions were there.
    let part = result.notes.iter().find(|n| n.code == "partly_answered");
    assert_eq!(part.unwrap().detail.key, "2");
    let diff = cell(&result, "gone_gaps", "V1", "diff").unwrap();
    let means = |side: &str| cell(&result, "gone_means", "V1", side).unwrap();
    assert!((diff - (means("mean_gone") - means("mean_here"))).abs() < 1e-12);
    assert!(diff < -1.0 && cell(&result, "gone_gaps", "V1", "p_holm").unwrap() < 0.001);
    // Age has nothing to do with it. How small a difference would have been seen stands beside it.
    assert!(cell(&result, "gone_gaps", "V2", "p").unwrap() > 0.05);
    let least = cell(&result, "gone_gaps", "V2", "least_d").unwrap();
    assert!(least > 0.4 && least < 0.55, "{least}");
    // A column of words is compared by its shares, and corrected together with the others.
    assert!(cell(&result, "gone_tests", "V3", "p_holm") >= cell(&result, "gone_tests", "V3", "p"));
    let lost: f64 = (1..=3)
        .map(|l| cell(&result, "gone_shares", &format!("V3|V3={l}"), "n_gone").unwrap())
        .sum();
    assert_eq!(lost, gone);
    assert!(cell(&result, "gone_together", "together", "p").unwrap() < 0.001);
}

#[test]
fn somebody_who_joined_later_is_counted_and_not_compared() {
    let mut text = String::from("before,after\n");
    for i in 0..60 {
        let before = if i % 10 == 9 {
            String::new()
        } else {
            (i % 5).to_string()
        };
        let after = if i % 4 == 0 {
            String::new()
        } else {
            (i % 3).to_string()
        };
        text += &format!("{before},{after}\n");
    }
    let asked =
        json!({"variables": ["V1"], "more": {"task": "left"}, "further": {"others": ["V2"]}});
    let Some(result) = ask(&open(&text), &asked) else {
        return;
    };
    let result = result.unwrap();
    let joined = result.notes.iter().find(|n| n.code == "nothing_known");
    assert_eq!(joined.unwrap().detail.key, "6");
    assert_eq!(cell(&result, "gone_people", "here", "n"), Some(45.0));
    assert_eq!(cell(&result, "gone_means", "V1", "n_here"), Some(39.0));
}

#[test]
fn what_nobody_measured_in_them_is_said_and_not_guessed() {
    let mut text = String::from("before,extra,after\n");
    for i in 0..40 {
        let gone = i % 4 == 0;
        // The second column was asked at the second time too.
        let later = |n: i32| if gone { String::new() } else { n.to_string() };
        text += &format!("{},{},{}\n", i % 5, later(i % 3), later(i % 4));
    }
    let data = open(&text);
    let of = |variables: Value| json!({"variables": variables, "more": {"task": "left"}, "further": {"others": ["V3"]}});
    let Some(result) = ask(&data, &of(json!(["V1", "V2"]))) else {
        return;
    };
    let result = result.unwrap();
    assert_eq!(noted(&result, "unknown_of_gone").unwrap(), ["extra"]);
    assert!(cell(&result, "gone_gaps", "V1", "p").is_some());
    assert!(cell(&result, "gone_gaps", "V2", "p").is_none());
    assert!(noted(&result, "nothing_known").is_none());
    let only = ask(&data, &of(json!(["V2"]))).unwrap();
    assert_eq!(code(only).0, "nothing_known_of_gone");
    // Nobody left the first column empty.
    let nobody =
        json!({"variables": ["V3"], "more": {"task": "left"}, "further": {"others": ["V1"]}});
    assert_eq!(code(ask(&data, &nobody).unwrap()).0, "nobody_missing");
}

#[test]
fn late_answers_can_be_told_by_a_number_a_written_day_a_reminder_or_the_rows() {
    let data = course();
    let late = |more: Value| {
        let mut parts = json!({"variables": ["V1", "V2"], "more": {"task": "late"}});
        for (key, value) in more.as_object().unwrap() {
            parts[key] = value.clone();
        }
        ask(&data, &parts)
    };
    let Some(by_day) = late(json!({"group": "V6"})) else {
        return;
    };
    let by_day = by_day.unwrap();
    let gone = |r: &DataAnalysisResult| cell(r, "gone_people", "gone", "n");
    let p = |r: &DataAnalysisResult| cell(r, "gone_gaps", "V1", "p").unwrap();
    // 25 days of 8 people: the later half begins after the 13th.
    assert_eq!(gone(&by_day), Some(96.0));
    // The written day has a clock too, and halves the people by it.
    let by_text = late(json!({"group": "V7"})).unwrap().unwrap();
    assert_eq!(gone(&by_text), Some(100.0));
    let by_row = late(json!({})).unwrap().unwrap();
    assert_eq!((gone(&by_row), p(&by_row)), (gone(&by_text), p(&by_text)));
    // One reminder, and most answers after it.
    let by_wave = late(json!({"group": "V8"})).unwrap().unwrap();
    assert_eq!(gone(&by_wave), Some(140.0));
    let from = json!({"group": "V6", "more": {"task": "late", "number": 21}});
    assert_eq!(gone(&late(from).unwrap().unwrap()), Some(40.0));
    let never = json!({"group": "V6", "more": {"task": "late", "number": 26}});
    assert_eq!(code(late(never).unwrap()).0, "no_late_ones");
    let words = json!({"group": "V3"});
    assert_eq!(
        code(late(words).unwrap()),
        ("no_time".to_string(), "way".to_string())
    );
}

/// The codes of texts follow the letters, so 2 October would come before 3 March.
#[test]
fn written_days_are_read_as_time_in_the_analysis_and_in_the_r_code() {
    let Some(rscript) = rscript() else { return };
    let mut text = String::from("sent,trust\n");
    for i in 0..60 {
        let (day, month) = if i < 30 { (3 + i % 20, 3) } else { (2, 10) };
        text += &format!(
            "{day}/{month}/2026,{}\n",
            if i < 30 { 1 + i % 3 } else { 3 + i % 3 }
        );
    }
    let data = open(&text);
    let mut request = json!({"analysis": "who_missing", "variables": ["V2"], "group": "V1", "more": {"task": "late"}});
    let result = ask(&data, &request).unwrap().unwrap();
    assert_eq!(cell(&result, "gone_people", "gone", "n"), Some(30.0));
    assert_eq!(cell(&result, "gone_gaps", "V2", "diff"), Some(2.0));
    request["token"] = json!("");
    let ask: RCodeRequest = serde_json::from_value(json!({
        "path": null, "sheet": null, "encoding": null, "sha256": "", "sampleLocale": "ar",
        "preparation": {"missing": [], "codings": [], "axes": []}, "request": request, "locale": "en",
    }))
    .unwrap();
    let code = scripts(&Arc::new(data), &ask, &rscript, false)
        .unwrap()
        .1
        .unwrap();
    assert!(code.numbers > 20);
    assert_eq!(code.same, code.numbers, "{}", code.code);
}

fn share(value: u32, percent: f64) -> Value {
    json!({"column": "V3", "value": value, "percent": percent})
}

fn beside(task: &str, number: Value, shares: Value) -> Value {
    json!({"more": {"task": task, "number": number, "shares": shares}, "further": {"others": ["V3"]}})
}

#[test]
fn groups_that_were_asked_are_set_beside_those_who_answered() {
    let data = course();
    let nobody = json!({"column": "V3", "nobody": true, "percent": 50});
    // The sample holds 86, 57 and 57 people of the three groups.
    let list = json!([share(1, 100.0), share(2, 200.0), share(3, 100.0), nobody]);
    let Some(result) = ask(&data, &beside("asked", json!(450), list.clone())) else {
        return;
    };
    let result = result.unwrap();
    assert_eq!(cell(&result, "asked_people", "asked", "asked"), Some(450.0));
    let rate = cell(&result, "asked_people", "asked", "rate_percent").unwrap();
    assert!((rate - 100.0 * 200.0 / 450.0).abs() < 1e-9);
    assert_eq!(
        cell(&result, "asked_groups", "V3|nobody", "rate_percent"),
        Some(0.0)
    );
    let n: f64 = (1..=3)
        .map(|l| cell(&result, "asked_groups", &format!("V3|V3={l}"), "n").unwrap())
        .sum();
    assert_eq!(n, 200.0);
    assert!(cell(&result, "asked_tests", "V3", "p").unwrap() < 0.001);
    let row = |r: &DataAnalysisResult| {
        let table = r.tables.iter().find(|t| t.id == "asked_groups").unwrap();
        table.rows.last().unwrap().label.names.clone()
    };
    assert_eq!(row(&result)[0], "way");

    // The total alone gives the share that answered, and a list that adds up to another total is told.
    let total = json!({"more": {"task": "asked", "number": 450}});
    let alone = ask(&data, &total).unwrap().unwrap();
    assert_eq!(
        cell(&alone, "asked_people", "asked", "rate_percent"),
        Some(rate)
    );
    assert!(noted(&alone, "totals_differ").is_none());
    let other = ask(&data, &beside("asked", json!(500), list))
        .unwrap()
        .unwrap();
    assert!(noted(&other, "totals_differ").is_some());
    let few = ask(&data, &json!({"more": {"task": "asked", "number": 100}})).unwrap();
    assert_eq!(code(few).0, "fewer_asked");
    let few = json!([share(1, 100.0), share(2, 20.0), share(3, 100.0)]);
    let (code_of, about) = code(ask(&data, &beside("asked", Value::Null, few)).unwrap());
    assert_eq!(code_of, "fewer_asked");
    assert_eq!(about, "campus");
}

#[test]
fn impossible_numbers_of_people_are_refused() {
    let data = course();
    if rscript().is_none() {
        return;
    }
    let way = |code: &str| (code.to_string(), "way".to_string());
    let whole = |a: f64| json!([share(1, a), share(2, 200.0), share(3, 100.0)]);
    let nobody = json!({"column": "V3", "nobody": true, "percent": 20});
    for (task, shares, expected) in [
        // Half a person, nobody, and a group that is not in the list.
        ("asked", whole(99.5), "wrong_asked"),
        ("asked", whole(0.0), "wrong_asked"),
        (
            "asked",
            json!([share(1, 100.0), share(2, 200.0)]),
            "wrong_asked",
        ),
        (
            "population",
            json!([share(1, 40.0), share(2, 30.0), share(3, 20.0)]),
            "wrong_shares",
        ),
        (
            "population",
            json!([
                share(1, 40.0),
                share(2, 30.0),
                nobody,
                nobody,
                share(3, -10.0)
            ]),
            "wrong_shares",
        ),
    ] {
        let found = code(ask(&data, &beside(task, Value::Null, shares)).unwrap());
        assert_eq!(found, way(expected), "{task}");
    }
    for number in [json!(0), json!(12.5), json!(-3), Value::Null] {
        let total = json!({"more": {"task": "asked", "number": number}});
        assert_eq!(code(ask(&data, &total).unwrap()).0, "wrong_asked");
    }
    // Groups without anybody have no weight to give.
    let weights = json!({"analysis": "weighted", "variables": ["V1"], "more": {"task": "shares", "shares": [share(1, 40.0), share(2, 30.0), share(3, 10.0), nobody]}, "further": {"others": ["V3"]}});
    assert_eq!(code(ask(&data, &weights).unwrap()), way("wrong_shares"));
    let none = json!({"variables": ["V1"], "more": {"task": "left"}});
    assert_eq!(code(ask(&data, &none).unwrap()).0, "choose_columns");
}

#[test]
fn a_sample_can_be_set_beside_the_population() {
    let data = course();
    let n = |l: f64| {
        data.columns[2]
            .values
            .iter()
            .filter(|v| **v == Some(l))
            .count() as f64
    };
    let own = json!([
        share(1, n(1.0) / 2.0),
        share(2, n(2.0) / 2.0),
        share(3, n(3.0) / 2.0)
    ]);
    let Some(same) = ask(&data, &beside("population", Value::Null, own)) else {
        return;
    };
    let same = same.unwrap();
    assert!(cell(&same, "asked_tests", "V3", "chi2").unwrap() < 1e-9);
    assert!(cell(&same, "asked_people", "asked", "n").is_none());
    let far = json!([share(1, 10.0), share(2, 10.0), share(3, 60.0), {"column": "V3", "nobody": true, "percent": 20}]);
    let far = ask(&data, &beside("population", Value::Null, far))
        .unwrap()
        .unwrap();
    assert!(cell(&far, "asked_tests", "V3", "p").unwrap() < 0.001);
    let gap = cell(&far, "asked_groups", "V3|nobody", "gap_points").unwrap();
    assert!((gap + 20.0).abs() < 1e-9);
}

/// The result with filled in answers, with the missing people moved lower and higher than those who answered alike.
#[test]
fn a_result_with_missing_people_says_how_different_they_would_have_to_be() {
    let Some(rscript) = rscript() else { return };
    let run = |text: &str, variables: Value| {
        let data = open(text);
        let request = json!({"token": data.summary.token, "analysis": "missing_answers", "outcome": "V3", "variables": variables});
        run_analysis(&data, &serde_json::from_value(request).unwrap(), &rscript).unwrap()
    };
    // Two groups that differ a little; a quarter of the second one has no result.
    let mut text = String::from("group,x,y\n");
    let mut whole = text.clone();
    for i in 0..160 {
        let second = i % 2;
        let wave = f64::from((i * 37) % 23) / 6.0;
        let y = 10.0 + wave + 0.8 * f64::from(second);
        let x = f64::from((i * 29) % 17);
        let group = ["course", "none"][second as usize];
        let result = if second == 1 && i % 8 == 1 {
            String::new()
        } else {
            format!("{y:.2}")
        };
        // A gap elsewhere is no gap in the result.
        let other = if i % 40 == 0 {
            String::new()
        } else {
            format!("{x}")
        };
        text += &format!("{group},{x},{result}\n");
        whole += &format!("{group},{other},{y:.2}\n");
    }
    let result = run(&text, json!(["V1", "V2"]));
    assert_eq!(
        cell(&result, "missing_shift", "shift", "people"),
        Some(20.0)
    );
    let term = "V1=2";
    let filled = |column: &str| cell(&result, "missing_coefficients", term, column).unwrap();
    let moved = |by: &str, column: &str| {
        cell(&result, "missing_if", &format!("{term}|{by}"), column).unwrap()
    };
    assert_eq!(moved("as_filled", "b"), filled("b"));
    assert!((moved("as_filled", "p") - filled("p")).abs() < 1e-12);
    assert!(
        moved("lower_1", "b") < moved("lower_half", "b") && moved("lower_half", "b") < filled("b")
    );
    assert!(
        moved("higher_1", "b") > moved("higher_half", "b")
            && moved("higher_half", "b") > filled("b")
    );
    // Its p is below .05, and the nearest place where it is not lies among lower answers.
    assert!(filled("p") < 0.05);
    let turn = cell(&result, "missing_tips", term, "turn_low_sd").unwrap();
    assert!(turn < 0.0 && turn > -2.0, "{turn}");
    assert!(moved("lower_1", "p") > 0.05 || turn < -1.0);

    let without = run(&whole, json!(["V1", "V2"]));
    assert!(noted(&without, "result_complete").is_some());
    assert!(without.tables.iter().all(|t| t.id != "missing_if"));
}
