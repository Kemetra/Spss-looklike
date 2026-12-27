//! Scales of four, six, seven and ten answers: words for a mean, the repeated R script, mistakes in
//! typing, and the order of answers in words. Tests that need R are skipped without it.

use serde_json::json;
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::data_analysis::run_analysis;
use thesis_studio_core::data_check::check;
use thesis_studio_core::dataset::{load_built_in_csv, load_table_file};
use thesis_studio_core::order::LATEST;
use thesis_studio_core::prepare::prepare;
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::table_file::Reading;

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Sixty people and as many items as the scale has answers. Everybody gives item 1 the lowest answer,
/// item 2 the next one, and so on, but for the first person, who gives every item the answer 2.
fn stairs(top: usize) -> String {
    let names: Vec<String> = (1..=top).map(|i| format!("q{i}")).collect();
    let mut text = names.join(",") + "\n";
    for p in 0..60 {
        let row = (1..=top).map(|i| if p == 0 { 2 } else { i }.to_string());
        text += &(row.collect::<Vec<_>>().join(",") + "\n");
    }
    text
}

fn levels(top: usize, details: &serde_json::Value) -> Vec<Option<f64>> {
    let data = Arc::new(load_built_in_csv("data.csv", stairs(top).as_bytes()).unwrap());
    let items: Vec<String> = (1..=top).map(|i| format!("V{i}")).collect();
    let axis = json!({"key": "S1", "name": "axis", "items": items, "reversed": [], "min": 1, "max": top, "minAnswered": 0.8});
    let axes = json!({"excluded": [], "missing": [], "codings": [], "axes": [axis], "words": {"coded": "c", "reversed": "r"}});
    let data = prepare(&data, &serde_json::from_value(axes).unwrap()).unwrap();
    let request = json!({"token": data.summary.token, "analysis": "item_table", "variables": ["S1"], "details": details});
    let request = serde_json::from_value(request).unwrap();
    let result = run_analysis(&data, &request, &rscript().unwrap()).unwrap();
    let table = (result.tables.iter())
        .find(|t| t.id.starts_with("item_scores"))
        .unwrap();
    let at = table.columns.iter().position(|c| c.key == "level").unwrap();
    table.rows.iter().map(|r| r.cells[at]).collect()
}

#[test]
fn a_mean_has_a_level_on_every_usual_scale() {
    if rscript().is_none() {
        return;
    }
    // An item at answer i lies in band i: the bands are as many as the answers.
    for top in 3..=7usize {
        let expected: Vec<_> = (1..=top as u32).map(|i| Some(f64::from(i))).collect();
        assert_eq!(levels(top, &json!({})), expected, "{top} answers");
    }
    // Ten bands have no usual names. The person can still ask for fewer.
    assert_eq!(levels(10, &json!({})), [None; 10]);
    let seven = levels(10, &json!({"levels": 7}));
    assert_eq!(seven.first(), Some(&Some(1.0)));
    assert_eq!(seven.last(), Some(&Some(7.0)));
}

#[test]
fn a_mistake_in_typing_is_found_on_any_scale() {
    for top in [3usize, 4, 5, 6, 7, 10] {
        let mut text = (1..=6)
            .map(|i| format!("a{i}"))
            .collect::<Vec<_>>()
            .join(",")
            + "\n";
        for p in 0..80usize {
            let answer = |i: usize| match (p, i) {
                (30, 2) => 44,
                _ => 1 + (p * 7 + i * (p % 4 + 1)) % top,
            };
            let row: Vec<_> = (0..6).map(|i| answer(i).to_string()).collect();
            text += &(row.join(",") + "\n");
        }
        let odd = |text: &str| {
            let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
            let found = check(&data).odd.into_iter();
            found.map(|o| (o.column, o.value)).collect::<Vec<_>>()
        };
        assert_eq!(odd(&text), [("V3".into(), 44.0)], "{top} answers");
        // One person who chose 5 where all others stop at 4 may have used a scale of five.
        if top == 4 || top == 6 {
            assert!(odd(&text.replace("44", &(top + 1).to_string())).is_empty());
        }
    }
}

#[test]
fn seven_answers_in_words_stand_in_their_order() {
    for scale in [
        [
            "Very dissatisfied",
            "Dissatisfied",
            "Somewhat dissatisfied",
            "Neutral",
            "Somewhat satisfied",
            "Satisfied",
            "Very satisfied",
        ],
        [
            "غير موافق بشدة",
            "غير موافق",
            "غير موافق إلى حد ما",
            "محايد",
            "موافق إلى حد ما",
            "موافق",
            "موافق بشدة",
        ],
    ] {
        let mut text = "answer,amount\n".to_string();
        for p in 0..70usize {
            text += &format!("{},{p}\n", scale[(p * 3) % 7]);
        }
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("data.csv");
        std::fs::write(&path, text).unwrap();
        let reading = Reading {
            answer_order: LATEST,
            ..Reading::default()
        };
        let data = load_table_file(&path, None, None, Some(reading)).unwrap();
        let answers = &data.summary.columns[0].answers;
        let mut answers: Vec<_> = answers.iter().map(|a| (a.value as i64, &a.text)).collect();
        answers.sort_unstable();
        let words: Vec<_> = answers.into_iter().map(|(_, text)| text.as_str()).collect();
        assert_eq!(words, scale);
    }
}
