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
    // One person who is missing is known, and still too few to compare.
    let one = open(&(0..20).fold("before,after\n".to_string(), |text, i| {
        text + &format!("{},{}\n", i % 5, if i == 7 { "" } else { "3" })
    }));
    let alone =
        json!({"variables": ["V1"], "more": {"task": "left"}, "further": {"others": ["V2"]}});
    assert_eq!(code(ask(&one, &alone).unwrap()).0, "too_few_to_compare");
    // Many are missing, and it is the column that has one answer only.
    let same = open(&(0..20).fold("before,after\n".to_string(), |text, i| {
        text + &format!("4,{}\n", if i % 2 == 0 { "" } else { "3" })
    }));
    assert_eq!(
        code(ask(&same, &alone).unwrap()),
        ("constant_column".to_string(), "before".to_string())
    );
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

/// A limit that was typed for another column must not cut the rows.
#[test]
fn a_limit_without_a_column_of_times_does_not_count() {
    let data = course();
    let by_row = json!({"variables": ["V1"], "more": {"task": "late", "number": 15}});
    let Some(result) = ask(&data, &by_row) else {
        return;
    };
    let gone = cell(&result.unwrap(), "gone_people", "gone", "n");
    assert_eq!(gone, Some(100.0));
}

/// One group of the last wave is far less than half, and people of one moment stay together.
#[test]
fn a_few_late_answers_after_one_early_wave_are_the_late_ones() {
    let text = (0..200).fold("wave,trust\n".to_string(), |text, i| {
        text + &format!("{},{}\n", if i < 190 { 1 } else { 2 }, i % 5)
    });
    let asked = json!({"variables": ["V2"], "group": "V1", "more": {"task": "late"}});
    let Some(result) = ask(&open(&text), &asked) else {
        return;
    };
    let gone = cell(&result.unwrap(), "gone_people", "gone", "n");
    assert_eq!(gone, Some(10.0));
}

#[test]
fn a_difference_between_all_of_them_is_the_clearest_one() {
    // Nobody of the second group came back. The group is a number here, and no spread is left in either side.
    let mut text = String::from("group,trust,branch,after\n");
    for i in 0..200 {
        let second = i % 2 == 1;
        let trust = 1 + (i * 7) % 5;
        let branch = ["a", "b", "c"][(i / 2 % 3) as usize];
        text += &format!(
            "{},{trust},{branch},{}\n",
            i % 2,
            if second { "" } else { "4" }
        );
    }
    let data = open(&text);
    let of = |variables: Value| json!({"variables": variables, "more": {"task": "left"}, "further": {"others": ["V4"]}});
    let Some(result) = ask(&data, &of(json!(["V1", "V2"]))) else {
        return;
    };
    let result = result.unwrap();
    assert!(noted(&result, "skipped_outcome").is_none());
    assert!(cell(&result, "gone_tests", "V1", "p_holm").unwrap() < 1e-10);
    assert_eq!(
        cell(&result, "gone_shares", "V1|V1=1", "lost_percent"),
        Some(100.0)
    );
    // Together they say of everybody on which side they are: chi-square is all that there was to explain.
    assert!(noted(&result, "apart_together").is_some());
    let chi2 = cell(&result, "gone_together", "together", "chi2").unwrap();
    assert!((chi2 - 400.0 * 2.0_f64.ln()).abs() < 1e-5, "{chi2}");
    // The slopes run on for ever where the sum of two columns decides. This once left the page without a word.
    let rows: Vec<(i32, i32)> = (0..300).map(|i| (i * 7 % 300, i % 5)).collect();
    let mut sums: Vec<i32> = rows.iter().map(|(x, z)| x + 60 * z).collect();
    sums.sort_unstable();
    let text = (rows.iter()).fold("points,trust,after\n".to_string(), |text, (x, z)| {
        let gone = x + 60 * z > sums[149];
        text + &format!("{x},{z},{}\n", if gone { "" } else { "4" })
    });
    let asked =
        json!({"variables": ["V1", "V2"], "more": {"task": "left"}, "further": {"others": ["V3"]}});
    let result = ask(&open(&text), &asked).unwrap().unwrap();
    assert!(noted(&result, "apart_together").is_some());
    assert_eq!(cell(&result, "gone_together", "together", "n"), Some(300.0));
}

/// The slope of a branch that left as a whole has no end, and the test of all the columns has one all the same.
#[test]
fn a_group_that_left_as_a_whole_does_not_stop_the_joint_test() {
    let mut text = String::from("branch,trust,after\n");
    for i in 0..240 {
        let branch = i % 3;
        let gone = branch == 2 || (i * 11) % 23 < 6;
        let after = if gone { "" } else { "4" };
        text += &format!("{},{},{after}\n", ["a", "b", "c"][branch], 1 + (i * 7) % 5);
    }
    let asked =
        json!({"variables": ["V1", "V2"], "more": {"task": "left"}, "further": {"others": ["V3"]}});
    let Some(result) = ask(&open(&text), &asked) else {
        return;
    };
    let result = result.unwrap();
    assert!(noted(&result, "apart_together").is_none());
    // glm() with anova(test = "LRT") in R 4.3.3 says 151.025900697.
    let chi2 = cell(&result, "gone_together", "together", "chi2").unwrap();
    assert!((chi2 - 151.025_900_697).abs() < 1e-6, "{chi2}");
}

#[test]
fn the_smallest_difference_allows_for_the_correction() {
    let data = course();
    let least = |variables: Value| {
        let result = ask(&data, &left(json!({"variables": variables})))?.unwrap();
        cell(&result, "gone_gaps", "V1", "least_d")
    };
    let Some(alone) = least(json!(["V1"])) else {
        return;
    };
    // More columns make the test of each stricter, so only a larger difference is found as often.
    assert!(least(json!(["V1", "V2", "V3"])).unwrap() > alone + 0.05);
    // Two people on one side can show only what nobody has to look for, and the number is right all the same.
    let few = open(&(0..32).fold("a,b,c,after\n".to_string(), |text, i| {
        let after = if i % 20 == 7 { "" } else { "4" };
        text + &format!("{},{},{},{after}\n", i % 5, i % 7, i % 4)
    }));
    let asked = json!({"variables": ["V1", "V2", "V3"], "more": {"task": "left"}, "further": {"others": ["V4"]}});
    let result = ask(&few, &asked).unwrap().unwrap();
    // The chance worked out by integrate(), from what t is. R's pt() is 4% away here.
    let least = cell(&result, "gone_gaps", "V1", "least_d").unwrap();
    assert!((least - 23.726_06).abs() < 1e-4, "{least}");
}

#[test]
fn dates_are_read_where_the_order_or_a_few_other_words_leave_no_doubt() {
    let sent = |days: &dyn Fn(i32) -> String| {
        let rows = (0..60).fold("sent,trust\n".to_string(), |text, i| {
            text + &format!(
                "{},{}\n",
                days(i),
                if i % 12 < 6 { 1 + i % 3 } else { 3 + i % 3 }
            )
        });
        open(&rows)
    };
    let late = |data: &Dataset, day: Value| {
        ask(
            data,
            &json!({"variables": ["V2"], "group": "V1", "more": {"task": "late", "day": day}}),
        )
    };
    // From the 1st to the 12th of March, or of January to December: the later half is the same one.
    let march = sent(&|i| format!("{:02}/03/2026", 1 + i % 12));
    let Some(result) = late(&march, Value::Null) else {
        return;
    };
    let result = result.unwrap();
    assert_eq!(cell(&result, "gone_people", "gone", "n"), Some(30.0));
    // A day to begin at is another day in the two readings.
    let day = json!("2026-03-07");
    let sent_code = |found: Option<CoreResult<DataAnalysisResult>>| code(found.unwrap());
    let doubt = ("day_or_month".to_string(), "sent".to_string());
    assert_eq!(sent_code(late(&march, day.clone())), doubt);
    // Here the order hangs on the reading.
    let two = sent(&|i| format!("{:02}/{:02}/2026", 1 + i * 5 % 12, 3 + i % 2));
    assert_eq!(sent_code(late(&two, Value::Null)), doubt);
    // The year first leaves no doubt, and the late ones begin at a day.
    let plain = sent(&|i| format!("2026-03-{:02}", 1 + i % 12));
    let result = late(&plain, day).unwrap().unwrap();
    assert_eq!(cell(&result, "gone_people", "gone", "n"), Some(30.0));
    assert_eq!(
        serde_json::to_value(&result).unwrap()["more"]["day"],
        json!("2026-03-07")
    );
    assert_eq!(
        sent_code(late(&plain, json!("2026-02-31"))),
        ("wrong_day".to_string(), "2026-02-31".to_string())
    );
    // A number is no day, and a day is no number of a column of numbers.
    let wrong = |data: &Dataset, group: &str, more: Value| {
        let parts = json!({"variables": ["V2"], "group": group, "more": more});
        sent_code(ask(data, &parts)).0
    };
    let number = json!({"task": "late", "number": 7});
    assert_eq!(wrong(&plain, "V1", number), "wrong_day");
    let on_day = json!({"task": "late", "day": "2026-03-07"});
    assert_eq!(wrong(&course(), "V6", on_day), "wrong_day");
    // Where a few people wrote something else, only they are left out.
    let words = sent(&|i| {
        if i % 20 == 5 {
            "unknown".into()
        } else {
            format!("2026-03-{:02}", 1 + i % 12)
        }
    });
    let result = late(&words, Value::Null).unwrap().unwrap();
    let away = result.notes.iter().find(|n| n.code == "excluded_rows");
    assert_eq!(away.unwrap().detail.key, "3");
    // The rows can stand in the order of the letters, which says nothing about time.
    let sorted = sent(&|i| ["1/3/2026", "5/4/2026", "8/3/2026"][(i / 20) as usize].into());
    assert_eq!(sent_code(late(&sorted, Value::Null)), doubt);
    // Some have the day first and some the month.
    let mixed = sent(&|i| ["13/3/2026", "3/14/2026"][(i % 2) as usize].into());
    assert_eq!(sent_code(late(&mixed, Value::Null)), doubt);
    // A day that never was is no reason to refuse the others.
    let typo = sent(&|i| match i {
        7 => "31/02/2026".into(),
        _ => format!("{}/3/2026", 10 + i % 12),
    });
    let result = late(&typo, Value::Null).unwrap().unwrap();
    let away = result.notes.iter().find(|n| n.code == "excluded_rows");
    assert_eq!(away.unwrap().detail.key, "1");
    let none = sent(&|i| ["soon", "later"][(i % 2) as usize].into());
    assert_eq!(sent_code(late(&none, Value::Null)).0, "no_time");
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
    // The rate goes by the total that was given, and the one that differs from it is named.
    assert_eq!(cell(&other, "asked_people", "asked", "asked"), Some(500.0));
    let differs = other.notes.iter().find(|n| n.code == "totals_differ");
    assert_eq!(differs.unwrap().detail.key, "450");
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
    // Only people of the second group are missing, so they are all that moves, and nobody of the first one does.
    let alone = |r: &DataAnalysisResult, side: &str, column: &str| {
        cell(r, "missing_tips", &format!("{term}|{side}"), column)
    };
    assert_eq!(alone(&result, "own", "turn_low_sd"), Some(turn));
    assert!(alone(&result, "ref", "turn_low_sd").is_none());
    assert!(alone(&result, "ref", "turn_high_sd").is_none());
    assert!(moved("lower_1", "p") > 0.05 || turn < -1.0);

    // With the names of the groups exchanged the missing people are in the group that the other is compared with.
    let exchanged = text.replace("course", "zero").replace("none", "course");
    let result = run(&exchanged, json!(["V1", "V2"]));
    let moved = alone(&result, "ref", "turn_low_sd").unwrap();
    assert!((moved - turn).abs() < 0.3, "{moved} {turn}");
    assert!(alone(&result, "own", "turn_low_sd").is_none());

    let without = run(&whole, json!(["V1", "V2"]));
    assert!(noted(&without, "result_complete").is_some());
    assert!(without.tables.iter().all(|t| t.id != "missing_if"));
}

#[test]
fn people_who_did_not_name_their_group_make_no_difference_between_the_groups() {
    // `answered` of 100 people of each of two groups; of those of the second, `blank` left the group empty.
    let result = |answered: [usize; 2], blank: usize| {
        let mut text = String::from("trust,age,way\n");
        for (g, n) in answered.into_iter().enumerate() {
            for i in 0..n {
                let way = if g == 1 && i < blank {
                    ""
                } else {
                    ["a", "b"][g]
                };
                text += &format!("{},{},{way}\n", 1 + i % 5, 20 + i % 30);
            }
        }
        let data = load_built_in_csv("asked.csv", text.as_bytes()).unwrap();
        let list = json!([share(1, 100.0), share(2, 100.0)]);
        Some(ask(&data, &beside("asked", json!(200), list))?.unwrap())
    };
    let told = |r: &DataAnalysisResult, code: &str| r.notes.iter().any(|n| n.code == code);
    // Everybody answered, so there is no difference at all.
    let Some(all) = result([100, 100], 30) else {
        return;
    };
    assert_eq!(cell(&all, "asked_tests", "V3", "p"), None);
    assert!(told(&all, "group_unknown") && !told(&all, "group_unknown_open"));
    // The same share of both answered. The rates of the table differ only by the blanks.
    let same = result([60, 60], 30).unwrap();
    assert_eq!(cell(&same, "asked_tests", "V3", "p"), None);
    assert!(told(&same, "group_unknown_open"));
    // 90 of 100 against 20 to 30 of 100: true wherever the ten belong. The test is that of 90 against 30.
    let far = result([90, 30], 10).unwrap();
    assert!(told(&far, "group_unknown_even"));
    let known = result([90, 30], 0).unwrap();
    let chi2 = |r| cell(r, "asked_tests", "V3", "chi2").unwrap();
    assert!((chi2(&far) - chi2(&known)).abs() < 1e-9);
    assert!(!told(&known, "group_unknown"));
}

#[test]
fn people_without_a_group_are_divided_so_that_the_difference_is_the_smallest() {
    // Three groups of unlike size; the last number of `seen` are people who answered and named no group.
    let ask_with = |asked: [usize; 3], seen: [usize; 3], blank: usize| {
        let mut text = String::from("trust,age,way\n");
        let mut i = 0;
        for (way, n) in ["a", "b", "c", ""].iter().zip(seen.iter().chain([&blank])) {
            for _ in 0..*n {
                text += &format!("{},{},{way}\n", 1 + i % 5, 20 + i % 30);
                i += 1;
            }
        }
        let data = load_built_in_csv("asked.csv", text.as_bytes()).unwrap();
        let list = json!([
            share(1, asked[0] as f64),
            share(2, asked[1] as f64),
            share(3, asked[2] as f64)
        ]);
        Some(
            ask(
                &data,
                &beside("asked", json!(asked.iter().sum::<usize>()), list),
            )?
            .unwrap(),
        )
    };
    let told = |r: &DataAnalysisResult, code: &str| r.notes.iter().any(|n| n.code == code);
    // Another division has a P-value of .063, so nothing can be said.
    let Some(open) = ask_with([300, 10, 8], [94, 1, 6], 7) else {
        return;
    };
    assert!(told(&open, "group_unknown_open") && !told(&open, "group_unknown_even"));
    let asked = [400usize, 60, 45];
    let (seen, blank) = ([300usize, 20, 14], 6usize);
    let found = ask_with(asked, seen, blank).unwrap();
    assert!(told(&found, "group_unknown_even"));
    let all = (seen.iter().sum::<usize>() + blank) as f64 / asked.iter().sum::<usize>() as f64;
    let mut smallest = f64::INFINITY;
    for i in 0..=blank {
        for j in 0..=blank - i {
            let added = [i, j, blank - i - j];
            let chi2: f64 = (0..3)
                .map(|g| {
                    let n = asked[g] as f64;
                    ((seen[g] + added[g]) as f64 - n * all).powi(2) / (n * all * (1.0 - all))
                })
                .sum();
            smallest = smallest.min(chi2);
        }
    }
    let chi2 = cell(&found, "asked_tests", "V3", "chi2").unwrap();
    assert!((chi2 - smallest).abs() < 1e-9, "{chi2} {smallest}");
}

#[test]
fn a_column_that_stays_silent_still_counts_in_the_correction_of_the_others() {
    // Of 100 people asked in each group 50 and 65 answered in V2; in V3 the groups answered alike.
    let result = |blank: usize| {
        let mut text = String::from("trust,sex,way\n");
        for i in 0..115 {
            let way = if i < blank { "" } else { ["c", "d"][i % 2] };
            text += &format!("{},{},{way}\n", 1 + i % 5, ["a", "b"][usize::from(i >= 50)]);
        }
        let data = load_built_in_csv("asked.csv", text.as_bytes()).unwrap();
        let of =
            |column: &str, value: u32| json!({"column": column, "value": value, "percent": 100});
        let mut parts = beside(
            "asked",
            json!(200),
            json!([of("V2", 1), of("V2", 2), of("V3", 1), of("V3", 2)]),
        );
        parts["further"]["others"] = json!(["V2", "V3"]);
        Some(ask(&data, &parts)?.unwrap())
    };
    let Some(whole) = result(0) else {
        return;
    };
    let blanks = result(3).unwrap();
    assert_eq!(cell(&blanks, "asked_tests", "V3", "p"), None);
    let p = cell(&blanks, "asked_tests", "V2", "p").unwrap();
    assert!((0.03..0.035).contains(&p), "{p}");
    for r in [&whole, &blanks] {
        let holm = cell(r, "asked_tests", "V2", "p_holm").unwrap();
        assert!((holm - 2.0 * p).abs() < 1e-12, "{holm}");
    }
}

#[test]
fn a_column_in_which_everybody_answered_takes_no_part_in_the_correction() {
    // The totals of the two columns differ, and all 115 people that V3 counts have answered.
    for blank in [0, 3] {
        let mut text = String::from("trust,sex,way\n");
        for i in 0..115 {
            let way = if i < blank { "" } else { ["c", "d"][i % 2] };
            text += &format!("{},{},{way}\n", 1 + i % 5, ["a", "b"][usize::from(i >= 50)]);
        }
        let data = load_built_in_csv("asked.csv", text.as_bytes()).unwrap();
        let of = |column: &str, value: u32, asked: u32| json!({"column": column, "value": value, "percent": asked});
        let list = json!([
            of("V2", 1, 100),
            of("V2", 2, 100),
            of("V3", 1, 58),
            of("V3", 2, 57)
        ]);
        let mut parts = beside("asked", json!(200), list);
        parts["further"]["others"] = json!(["V2", "V3"]);
        let Some(result) = ask(&data, &parts) else {
            return;
        };
        let result = result.unwrap();
        assert_eq!(cell(&result, "asked_tests", "V3", "p"), None);
        let of_v2 = |column| cell(&result, "asked_tests", "V2", column).unwrap();
        assert_eq!(of_v2("p"), of_v2("p_holm"));
    }
}
