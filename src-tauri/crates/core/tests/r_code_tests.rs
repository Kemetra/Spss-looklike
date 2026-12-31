//! "R code": every analysis gives a script that repeats all of its numbers without the app.

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Arc;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultRow, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Column, Dataset};
use thesis_studio_core::number_checks::sample_questionnaire;
use thesis_studio_core::r_code::{scripts, RCode, RCodeRequest, DOTS, ROW_TABLES};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::themes::written_answers;
use thesis_studio_core::AppService;

fn rscript() -> Option<PathBuf> {
    find_rscript_executable(None)
}

fn sample() -> Arc<Dataset> {
    let bytes = sample_questionnaire("ar").1;
    Arc::new(load_built_in_csv("استبيان.csv", bytes).unwrap())
}

fn nothing() -> Value {
    json!({"missing": [], "codings": [], "axes": []})
}

fn ask(preparation: Value, request: Value, locale: &str) -> RCodeRequest {
    let mut request = request;
    request["token"] = json!("");
    serde_json::from_value(json!({
        "path": null, "sheet": null, "encoding": null, "sha256": "", "sampleLocale": "ar",
        "preparation": preparation, "request": request, "locale": locale,
    }))
    .unwrap()
}

/// Both kinds of script must repeat every number; analyses without a readable one say so.
fn repeats(data: &Arc<Dataset>, preparation: Value, request: Value, readable: bool) -> RCode {
    let rscript = rscript().unwrap();
    let ask = ask(preparation, request.clone(), "ar");
    let (first, own) =
        scripts(data, &ask, &rscript, false).unwrap_or_else(|e| panic!("{request}: {e}"));
    let own = own.unwrap();
    assert_eq!((own.same, own.readable), (own.numbers, false), "{request}");
    assert_eq!(first.is_some(), readable, "{request}");
    let code = first.unwrap_or(own);
    if code.same < code.numbers {
        println!("{}", code.code);
    }
    assert_eq!(code.same, code.numbers, "{request}");
    assert!(!code.code.contains("\ngroup_dots:"));
    let cells = (code.result.tables.iter().filter(|t| t.id != DOTS))
        .flat_map(|t| t.rows.iter().flat_map(|r| &r.cells))
        .flatten()
        .count();
    assert_eq!(code.numbers, cells);
    // A table with a row for each row of the file is one that a pack without answers does without.
    for table in &code.result.tables {
        let of_one = |key: &str| {
            let place = key.strip_prefix("row").or(key.strip_prefix("period"));
            place.is_some_and(|n| n.parse::<usize>().is_ok())
        };
        if table.rows.iter().any(|r| of_one(&r.label.key))
            || table.rows.len() >= data.row_numbers.len()
        {
            assert!(ROW_TABLES.contains(&table.id.as_str()), "{}", table.id);
        }
    }
    assert!(!code.code.contains("#use") && !code.code.contains("<<ا"));
    code
}

#[test]
fn describing_the_sample() {
    if rscript().is_none() {
        return;
    }
    let missing = json!([{"column": "V2", "value": 99}]);
    let request = json!({"analysis": "descriptives", "variables": ["V1", "V2", "V3", "V4", "V19"], "missingCodes": missing});
    repeats(&sample(), nothing(), request.clone(), true);
    let mut request = request;
    request["details"] = json!({"shape": true});
    let code = repeats(&sample(), nothing(), request, true);
    assert!(code.code.contains("lilliefors_p <- function"));
}

#[test]
fn comparing_groups() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    for group in ["V1", "V3"] {
        for ranks in [false, true] {
            let request = json!({"analysis": "compare_groups", "outcome": "V19", "group": group, "ranks": ranks, "scheffe": true});
            repeats(&data, nothing(), request, true);
        }
    }
}

#[test]
fn relationships() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    for method in ["pearson", "spearman", "kendall"] {
        for variables in [json!(["V17", "V19"]), json!(["V2", "V17", "V18", "V19"])] {
            let request = json!({"analysis": "correlation", "variables": variables, "method": method, "completeRows": method == "spearman"});
            repeats(&data, nothing(), request, true);
        }
    }
    for robust in [false, true] {
        for variables in [json!(["V17"]), json!(["V17", "V18", "V1", "V3"])] {
            let request = json!({"analysis": "regression", "outcome": "V19", "variables": variables, "robust": robust});
            repeats(&data, nothing(), request, true);
        }
    }
    for items in [json!(["V9", "V10"]), json!(["V9", "V10", "V11", "V12"])] {
        repeats(
            &data,
            nothing(),
            json!({"analysis": "reliability", "variables": items}),
            true,
        );
    }
}

#[test]
fn repeated_measures_and_categories() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    for variables in [json!(["V17", "V18"]), json!(["V17", "V18", "V19"])] {
        for ranks in [false, true] {
            repeats(
                &data,
                nothing(),
                json!({"analysis": "repeated", "variables": variables, "ranks": ranks}),
                true,
            );
        }
    }
    for (first, second) in [("V1", "V3"), ("V3", "V4"), ("V4", "V5")] {
        repeats(
            &data,
            nothing(),
            json!({"analysis": "association", "outcome": first, "group": second}),
            true,
        );
    }
    // Few people, two by two, and the same question asked twice with other codes for the words.
    let mut text = String::from("قبل,بعد,النوع\n");
    for i in 0..40 {
        let before = if i % 3 == 0 { "نعم" } else { "لا" };
        let after = if i % 2 == 0 { "نعم" } else { "لا" };
        text += &format!(
            "{before},{after},{}\n",
            if i % 5 == 0 { "ذكر" } else { "أنثى" }
        );
    }
    let data = Arc::new(load_built_in_csv("قبل وبعد.csv", text.as_bytes()).unwrap());
    repeats(
        &data,
        nothing(),
        json!({"analysis": "association", "outcome": "V1", "group": "V3"}),
        true,
    );
    repeats(
        &data,
        nothing(),
        json!({"analysis": "association", "outcome": "V1", "group": "V2", "paired": true}),
        true,
    );
}

#[test]
fn mediation() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    let usual = json!({});
    for (focal, mediators, held, serial, robust, details) in [
        ("V17", json!(["V18"]), json!([]), false, false, &usual),
        (
            "V1",
            json!(["V17", "V18"]),
            json!(["V3"]),
            true,
            true,
            &usual,
        ),
        (
            "V2",
            json!(["V17", "V18"]),
            json!([]),
            false,
            false,
            &json!({"samples": 10_000, "contrasts": true}),
        ),
    ] {
        let model =
            json!({"focal": focal, "mediators": mediators, "moderator": null, "serial": serial});
        let request = json!({"analysis": "mediation", "outcome": "V19", "variables": held, "model": model, "robust": robust, "details": details});
        repeats(&data, nothing(), request, true);
    }
}

#[test]
fn moderation() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    for (focal, moderator, held, robust, around_mean) in [
        ("V17", "V18", json!(["V1"]), false, true),
        ("V17", "V1", json!([]), false, true),
        ("V17", "V1", json!([]), false, false),
        ("V17", "V18", json!(["V2"]), true, false),
        ("V1", "V3", json!(["V18"]), false, false),
        ("V18", "V2", json!([]), false, false),
    ] {
        let model =
            json!({"focal": focal, "mediators": [], "moderator": moderator, "serial": false});
        let request = json!({"analysis": "moderation", "outcome": "V19", "variables": held, "model": model, "robust": robust, "details": {"aroundMean": around_mean}});
        repeats(&data, nothing(), request, true);
    }
}

#[test]
fn larger_models_carry_the_functions_of_the_app() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    let construct = |name: &str, items: &[&str]| json!({"name": name, "items": items});
    let structure = json!({
        "constructs": [construct("السهولة", &["V4", "V5", "V6"]), construct("التفاعل", &["V9", "V10", "V11"])],
        "paths": [[0, 1]],
    });
    let pls = json!({"analysis": "pls", "variables": [], "structure": structure});
    let code = repeats(&data, nothing(), pls, false);
    assert!(code.code.contains("السهولة"));
    let of_axes = json!({
        "constructs": [construct("السهولة", &["V4", "V5", "V6"]), construct("التفاعل", &["V9", "V10", "V11"]), construct("الرضا", &["V12", "V13", "V14"]), json!({"name": "التجربة", "items": [], "parts": [0, 1]})],
        "paths": [[3, 2]],
    });
    let of_axes = json!({"analysis": "pls", "variables": [], "structure": of_axes});
    repeats(&data, nothing(), of_axes, false);
    let moderated = json!({
        "constructs": [construct("السهولة", &["V4", "V5", "V6"]), construct("التفاعل", &["V9", "V10", "V11"]), construct("الرضا", &["V12", "V13", "V14"])],
        "paths": [[0, 2], [1, 2]], "moderations": [[0, 1, 2]],
    });
    let moderated = json!({"analysis": "pls", "variables": [], "structure": moderated});
    repeats(&data, nothing(), moderated, false);
    let routes = json!({"focal": "V17", "mediators": ["V18"], "moderator": "V2", "moderates": ["first", "direct"]});
    let routes =
        json!({"analysis": "mediation", "outcome": "V19", "variables": [], "model": routes});
    repeats(&data, nothing(), routes, false);
    let claim = |target: &str, place: u8| json!({"target": target, "sign": 1, "place": place});
    let theory = |a: u8, b: u8| json!({"name": "", "claims": [claim("V17", a), claim("V18", b)], "tiedEqual": false});
    let theories = json!({"analysis": "theories", "outcome": "V19", "variables": ["V17", "V18"], "theories": [theory(1, 2), theory(2, 1)]});
    repeats(&data, nothing(), theories, false);
    let question = json!({"factor": "V17", "from": 2, "to": 4, "matters": null});
    let regression = json!({"analysis": "ask", "outcome": "V19", "variables": ["V17", "V1"], "question": question});
    repeats(&data, nothing(), regression, false);
    repeats(
        &data,
        nothing(),
        json!({"analysis": "prediction", "outcome": "V19", "variables": ["V17", "V18"]}),
        false,
    );
    let node = |name: &str| json!({"name": name, "hidden": false, "x": 0, "y": 0});
    let map = json!({
        "nodes": [node("V17"), node("V19"), node("V3")], "arrows": [[0, 1], [2, 0], [2, 1]],
        "focal": 0, "outcome": 1, "held": [2], "lacking": [], "claims": [],
    });
    repeats(
        &data,
        nothing(),
        json!({"analysis": "cause_map", "outcome": "V19", "variables": ["V3"], "map": map}),
        false,
    );
}

/// The script draws and cuts as the person asked the app to.
#[test]
fn a_model_with_settings_of_its_own() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    let details =
        json!({"level": 99, "corrected": true, "seed": 7, "oneSided": true, "factorScheme": true});
    let model = |mediators: Value, moderator: Value| json!({"focal": "V17", "mediators": mediators, "moderator": moderator, "serial": false});
    let mediation = json!({"analysis": "mediation", "outcome": "V19", "variables": [], "model": model(json!(["V18"]), Value::Null), "details": details});
    let code = repeats(&data, nothing(), mediation, true);
    assert!(code.code.contains("set.seed(") && code.code.contains("0.995"));
    let moderation = json!({"analysis": "moderation", "outcome": "V19", "variables": [], "model": model(json!([]), json!("V18")), "details": {"level": 90}});
    repeats(&data, nothing(), moderation, true);
    let structure = json!({
        "constructs": [{"name": "A", "items": ["V4", "V5", "V6"]}, {"name": "B", "items": ["V9", "V10", "V11"]}],
        "paths": [[0, 1]],
    });
    let pls =
        json!({"analysis": "pls", "variables": [], "structure": structure, "details": details});
    repeats(&data, nothing(), pls.clone(), false);
    let mut filled = pls;
    filled["details"] = json!({"fillMeans": true});
    let code = repeats(&data, nothing(), filled, false);
    assert!(code.code.contains("MANY_FILLED"));
}

/// The usual analyses with another level, and to one side.
#[test]
fn usual_analyses_with_settings_of_their_own() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    let sure = json!({"level": 99});
    let one = json!({"level": 90, "oneSided": true});
    for (mut request, details) in [
        (
            json!({"analysis": "compare_groups", "outcome": "V19", "group": "V1"}),
            &one,
        ),
        (
            json!({"analysis": "compare_groups", "outcome": "V19", "group": "V1", "ranks": true}),
            &one,
        ),
        (
            json!({"analysis": "compare_groups", "outcome": "V19", "group": "V3", "scheffe": true}),
            &sure,
        ),
        (
            json!({"analysis": "compare_groups", "outcome": "V19", "group": "V3", "ranks": true}),
            &sure,
        ),
        (
            json!({"analysis": "correlation", "variables": ["V17", "V18", "V19"]}),
            &one,
        ),
        (
            json!({"analysis": "correlation", "variables": ["V17", "V18"], "method": "kendall"}),
            &one,
        ),
        (
            json!({"analysis": "regression", "outcome": "V19", "variables": ["V17", "V18"]}),
            &sure,
        ),
        (
            json!({"analysis": "regression", "outcome": "V19", "variables": ["V2", "V9", "V3"]}),
            &json!({"fillMeans": true}),
        ),
        (
            json!({"analysis": "reliability", "variables": ["V4", "V5", "V6"]}),
            &sure,
        ),
        (
            json!({"analysis": "repeated", "variables": ["V17", "V18"]}),
            &one,
        ),
        (
            json!({"analysis": "repeated", "variables": ["V17", "V18"], "ranks": true}),
            &one,
        ),
        (
            json!({"analysis": "repeated", "variables": ["V17", "V18", "V19"]}),
            &sure,
        ),
        (
            json!({"analysis": "repeated", "variables": ["V17", "V18", "V19"], "ranks": true}),
            &sure,
        ),
        (
            json!({"analysis": "association", "outcome": "V3", "group": "V1"}),
            &sure,
        ),
    ] {
        if request.get("variables").is_none() {
            request["variables"] = json!([]);
        }
        request["details"] = details.clone();
        repeats(&data, nothing(), request, true);
    }
}

/// People left out of one run only, and analyses added later.
#[test]
fn newer_questions() {
    if rscript().is_none() {
        return;
    }
    let data = sample();
    let construct = |name: &str, items: &[&str]| json!({"name": name, "items": items});
    let structure = json!({
        "constructs": [construct("السهولة", &["V4", "V5", "V6"]), construct("التفاعل", &["V9", "V10", "V11"])],
        "paths": [[0, 1]],
    });
    let sem = json!({"analysis": "sem", "variables": [], "structure": structure});
    repeats(&data, nothing(), sem.clone(), false);
    let mut everyone = sem.clone();
    everyone["details"] = json!({"everyone": true});
    let code = repeats(&data, nothing(), everyone, false);
    assert!(code.code.contains("(FIML)"));
    // The model of everybody, and after it one test for each arrow.
    let mut groups = sem.clone();
    groups["group"] = json!("V1");
    let code = repeats(&data, nothing(), groups, false);
    assert!(code.code.contains("sem_groups(ready)"));
    let mut ordered = sem;
    ordered["details"] = json!({"ordered": true, "level": 99});
    repeats(&data, nothing(), ordered, false);
    let axes = json!([
        construct("السهولة", &["V4", "V5", "V6"]),
        construct("الرضا", &["V13"])
    ]);
    let bias = json!({"analysis": "method_bias", "variables": [], "structure": {"constructs": axes, "paths": []}});
    repeats(&data, nothing(), bias, false);
    // An axis without items, because it is made of the two before it.
    let mut whole = json!({
        "constructs": [
            construct("السهولة", &["V4", "V5", "V6"]),
            construct("التفاعل", &["V9", "V10", "V11"]),
            json!({"name": "التجربة", "items": [], "parts": [0, 1]}),
            construct("الرضا", &["V13", "V14", "V15"]),
        ],
        "paths": [[2, 3]],
    });
    let sem = json!({"analysis": "sem", "variables": [], "structure": whole});
    let code = repeats(&data, nothing(), sem, false);
    assert!((code.result.tables.iter()).any(|t| t.id == "sem_parts"));
    // In two stages, where these axes are sides of it, and where they make it up.
    for (makes, table) in [(false, "pls_loadings"), (true, "pls_weights")] {
        whole["constructs"][2]["formative"] = json!(makes);
        let pls = json!({"analysis": "pls", "variables": [], "structure": whole});
        let code = repeats(&data, nothing(), pls, false);
        let of_whole = |t: &ResultTable| t.id == table && (t.subject.iter()).any(|s| s.key == "L3");
        assert!(code.result.tables.iter().any(of_whole), "{table}");
    }
    for request in [
        json!({"analysis": "agreement", "outcome": "V19", "variables": [], "model": {"focal": "V17", "moderator": "V18"}}),
        json!({"analysis": "importance", "outcome": "V19", "variables": ["V17", "V18"]}),
        json!({"analysis": "turning", "outcome": "V19", "variables": [], "model": {"focal": "V17"}}),
        json!({"analysis": "answer_signs", "variables": ["V4", "V5", "V6", "V7", "V8", "V9", "V10", "V11"]}),
        json!({"analysis": "shake", "outcome": "V19", "variables": ["V17", "V18"], "shake": {"base": "regression", "focal": ["V17"], "debated": ["V18"], "reason": "سبب"}}),
        json!({"analysis": "shake", "outcome": "V19", "group": "V1", "variables": [], "shake": {"base": "compare_groups", "reason": "سبب"}}),
        json!({"analysis": "shake", "variables": ["V17", "V18"], "shake": {"base": "repeated", "reason": "سبب"}}),
        json!({"analysis": "shake", "outcome": "V19", "variables": ["V3"], "model": {"focal": "V17", "mediators": ["V18", "V12"], "serial": true}, "shake": {"base": "mediation", "focal": [], "debated": ["V3"], "reason": "سبب"}}),
        json!({"analysis": "logistic", "outcome": "V1", "event": 2, "variables": ["V17", "V3"]}),
        json!({"analysis": "factorial", "outcome": "V19", "group": "V3", "second": "V1", "variables": ["V17"], "robust": true}),
        json!({"analysis": "find_factors", "variables": ["V4", "V5", "V6", "V7", "V8", "V9", "V10", "V11"], "factoring": {}}),
        json!({"analysis": "find_factors", "variables": ["V4", "V5", "V6", "V9", "V10", "V11"], "factoring": {"rule": "eigenvalue", "extraction": "components", "rotation": "oblimin"}}),
        json!({"analysis": "shake", "variables": ["V17", "V18"], "method": "kendall", "shake": {"base": "correlation", "focal": ["V17", "V18"], "reason": "سبب"}}),
        json!({"analysis": "checkup", "outcome": "V19", "variables": ["V17", "V18"], "robust": true}),
        json!({"analysis": "raters", "variables": ["V4", "V5", "V6"], "rating": {"task": "names"}}),
        json!({"analysis": "raters", "variables": ["V4", "V5"], "rating": {"task": "amounts"}}),
        json!({"analysis": "raters", "variables": ["V4", "V5"], "rating": {"task": "experts", "accepted": ["4", "5"]}}),
        json!({"analysis": "outcomes", "group": "V1", "variables": ["V17", "V18", "V19"]}),
        json!({"analysis": "outcomes", "group": "V17", "variables": ["V18", "V19"]}),
        json!({"analysis": "steadiness", "variables": ["V9", "V10", "V11", "V12"], "more": {"task": "once"}}),
        json!({"analysis": "steadiness", "variables": ["V17", "V18"], "more": {"task": "twice"}}),
        json!({"analysis": "mixed_design", "group": "V1", "variables": ["V17", "V18", "V19"]}),
        json!({"analysis": "manova", "group": "V3", "variables": ["V17", "V18", "V19"]}),
        json!({"analysis": "manova", "group": "V1", "variables": ["V17", "V18"], "further": {"others": ["V3", "V2"]}, "categories": ["V3"]}),
        json!({"analysis": "pair_links", "outcome": "V19", "further": {"others": ["V18"]}, "variables": ["V17", "V12"]}),
        json!({"analysis": "blocks", "outcome": "V19", "variables": ["V1", "V17"], "more": {"steps": [1, 2]}}),
        json!({"analysis": "partial", "variables": ["V17", "V19"], "further": {"others": ["V18", "V1"]}}),
        json!({"analysis": "known_number", "variables": ["V17", "V18"], "more": {"task": "mean", "number": 3}}),
        json!({"analysis": "known_number", "outcome": "V1", "event": 1, "variables": [], "more": {"task": "share", "number": 50}}),
        json!({"analysis": "many_choices", "group": "V1", "variables": ["V4", "V5", "V6"], "more": {"task": "ticks", "accepted": ["4", "5"]}}),
        json!({"analysis": "many_answers", "outcome": "V3", "variables": ["V17", "V1"], "more": {"task": "ordered", "order": [1, 3, 2]}}),
        json!({"analysis": "many_answers", "outcome": "V3", "variables": ["V17"], "more": {"task": "unordered", "order": [2, 1, 3]}}),
        json!({"analysis": "counts", "outcome": "V4", "variables": ["V17", "V1"], "further": {"others": ["V2"]}}),
        json!({"analysis": "waiting", "outcome": "V2", "group": "V3", "event": 1, "variables": ["V17"], "further": {"others": ["V1"]}}),
        json!({"analysis": "weighted", "group": "V1", "variables": ["V19", "V3"], "more": {"task": "shares", "shares": [{"column": "V1", "value": 1, "percent": 50}, {"column": "V1", "value": 2, "percent": 50}]}, "further": {"others": ["V1"]}}),
        json!({"analysis": "weighted", "variables": ["V19"], "more": {"task": "column"}, "further": {"others": ["V2"]}}),
        json!({"analysis": "who_missing", "variables": ["V17", "V3"], "more": {"task": "late"}, "categories": ["V3"]}),
        json!({"analysis": "who_missing", "variables": ["V17", "V3"], "group": "V2", "more": {"task": "late", "number": 22}}),
        json!({"analysis": "who_missing", "variables": [], "more": {"task": "asked", "number": 900, "shares": [{"column": "V1", "value": 1, "percent": 300}, {"column": "V1", "value": 2, "percent": 400}, {"column": "V1", "nobody": true, "percent": 200}]}, "further": {"others": ["V1"]}}),
        json!({"analysis": "who_missing", "variables": [], "more": {"task": "asked", "number": 900}}),
        json!({"analysis": "who_missing", "variables": [], "more": {"task": "population", "shares": [{"column": "V1", "value": 1, "percent": 45}, {"column": "V1", "value": 2, "percent": 55}]}, "further": {"others": ["V1"]}}),
        json!({"analysis": "test_items", "variables": ["V4", "V5", "V6"], "more": {"task": "wrong", "right": [5, 4, 5]}}),
        json!({"analysis": "answer_map", "outcome": "V3", "group": "V7", "variables": []}),
        json!({"analysis": "trend_change", "outcome": "V19", "variables": [], "more": {"task": "quarters", "number": 61}}),
        json!({"analysis": "clusters", "variables": ["V17", "V18", "V19"], "further": {"count": 2}}),
        json!({"analysis": "must_have", "outcome": "V19", "variables": ["V17", "V18"], "more": {"task": "low"}}),
        json!({"analysis": "recipes", "outcome": "V19", "variables": ["V17", "V1"], "more": {"task": "high", "sets": [{"column": "V19", "marks": [2, 3, 4]}, {"column": "V17", "marks": [2, 3, 4]}, {"column": "V1", "member": 1}], "expected": ["V17"], "cut": 0.6}}),
        json!({"analysis": "nested", "outcome": "V19", "group": "V7", "variables": ["V17"], "further": {"split": true}}),
        json!({"analysis": "nested", "outcome": "V19", "group": "V7", "variables": ["V17"], "robust": true}),
        json!({"analysis": "growth", "variables": ["V17", "V18", "V19"], "further": {"times": [0, 1, 3], "others": ["V1"]}}),
        json!({"analysis": "profiles", "variables": ["V17", "V18"], "further": {"count": 2, "others": ["V1"]}}),
    ] {
        repeats(&data, nothing(), request, false);
    }
    let schools = include_bytes!("../../../resources/checks/two_schools.csv");
    let schools = Arc::new(load_built_in_csv("مدرستان.csv", schools).unwrap());
    let axes = json!({
        "constructs": [construct("الانتماء", &["V2", "V3", "V4", "V5"]), construct("الجهد", &["V6", "V7", "V8", "V9"])],
        "paths": [],
        "released": ["V4"],
    });
    let fair = json!({"analysis": "fairness", "group": "V1", "variables": [], "structure": axes});
    repeats(&schools, nothing(), fair, false);
    let places = include_bytes!("../../../resources/checks/drink_places.csv");
    let places = Arc::new(load_built_in_csv("مشروبات.csv", places).unwrap());
    let ranks = json!({"analysis": "preferences", "variables": ["V1", "V2", "V3", "V4"], "more": {"task": "rank"}});
    repeats(&places, nothing(), ranks, false);
    let pairs = include_bytes!("../../../resources/checks/drink_pairs.csv");
    let pairs = Arc::new(load_built_in_csv("اختيارات.csv", pairs).unwrap());
    let chosen = json!({"analysis": "preferences", "variables": ["V1", "V2", "V3"], "more": {"task": "pairs"}});
    repeats(&pairs, nothing(), chosen, false);
    let offers = include_bytes!("../../../resources/checks/shop_choices.csv");
    let offers = Arc::new(load_built_in_csv("عروض.csv", offers).unwrap());
    let picked = json!({"analysis": "choices", "variables": ["V1", "V2", "V3", "V4", "V5", "V6"], "more": {"task": "titles"}});
    repeats(&offers, nothing(), picked, false);
    let gaps = include_bytes!("../../../resources/checks/gaps.csv");
    let gaps = Arc::new(load_built_in_csv("نقص.csv", gaps).unwrap());
    let filled = json!({"analysis": "missing_answers", "outcome": "V4", "variables": ["V1", "V2"], "further": {"others": ["V3"]}});
    repeats(&gaps, nothing(), filled, false);
    let all = json!({"analysis": "correlation", "variables": ["V17", "V18"]});
    let mut fewer = all.clone();
    fewer["leaveOut"] = json!([2, 5, 9]);
    let all = repeats(&data, nothing(), all, true).result.rows_used;
    let fewer = repeats(&data, nothing(), fewer, true).result.rows_used;
    assert_eq!(fewer, all - 3);
}

/// Ideas that a person gave to written answers, one answer not read yet, and a second reader.
#[test]
fn written_answers_read_by_hand() {
    if rscript().is_none() {
        return;
    }
    let said = [
        "السعر \"غالي\"",
        "الجودة، والسعر",
        "لا شيء",
        "",
        "كلام لم يُقرأ",
    ];
    let mut text = String::from("الدرجة,لماذا؟\n");
    for i in 0..60usize {
        let answer = said[(i * i + i / 7) % 5].replace('"', "\"\"");
        text += &format!("{},\"{answer}\"\n", 3 + i % 5 + i % 3);
    }
    let data = Arc::new(load_built_in_csv("آراء.csv", text.as_bytes()).unwrap());
    let written = written_answers(&data, "V2").unwrap().answers;
    let id = |text: &str| written.iter().find(|a| a.text == text).unwrap().id.clone();
    let preparation = json!({
        "themes": [{
            "column": "V2",
            "codes": [{"id": 1, "name": "السعر"}, {"id": 4, "name": "الجودة"}, {"id": 5, "name": "لم يذكرها أحد"}],
            "answers": {id(said[0]): [1], id(said[1]): [1, 4], id(said[2]): []},
            "second": {id(said[0]): [1], id(said[1]): [4], id(said[2]): []},
        }],
        "words": {"mentioned": "ذُكر", "notMentioned": "لم يُذكر", "secondReader": "الثاني"},
    });
    for request in [
        json!({"analysis": "descriptives", "variables": ["T2x1", "T2x4", "T2x5"]}),
        json!({"analysis": "compare_groups", "outcome": "V1", "group": "T2x1"}),
        json!({"analysis": "readers", "variables": ["T2x1", "T2x4"], "further": {"others": ["U2x1", "U2x4"]}}),
    ] {
        let plain = request["analysis"] == "compare_groups";
        repeats(&data, preparation.clone(), request, plain);
    }
}

/// Words with numbers, reversed items, axes, a total, people left out and codes for no answer.
#[test]
fn a_prepared_questionnaire() {
    if rscript().is_none() {
        return;
    }
    let words = ["غير موافق", "محايد", "موافق"];
    let mut text = String::from("النوع,\"سؤال \"\"1\"\"\nسطر ثان\",س2,س3,س4,العمر,ملاحظة\n");
    for i in 0..60usize {
        let answer = |k: usize| {
            if (i + k).is_multiple_of(17) {
                ""
            } else {
                words[(i * i + k * i + k) % 3]
            }
        };
        text += &format!(
            "{},{},{},{},{},{},\"قال \"\"نعم\"\", {}\"\n",
            if i % 2 == 0 { "ذكر" } else { "أنثى" },
            answer(1),
            answer(2),
            1 + (i * 7 + 1) % 3,
            1 + (i * i + i) % 3,
            if i % 11 == 0 { 99 } else { 20 + i % 9 },
            i % 4,
        );
    }
    let data = Arc::new(load_built_in_csv("استبيان.csv", text.as_bytes()).unwrap());
    let answers = json!([{"text": "غير موافق", "value": 1}, {"text": "محايد", "value": 2}, {"text": "موافق", "value": 3}]);
    let axis = |key: &str, items: Value, reversed: Value| json!({"key": key, "name": format!("محور {key}"), "items": items, "reversed": reversed, "min": 1, "max": 3, "minAnswered": 0.5});
    let preparation = json!({
        "excluded": [{"type": "rows", "rows": [3, 9]}, {"type": "answer", "column": "V7", "text": "قال \"نعم\", 3"}, {"type": "answer", "column": "V6", "text": "25"}, {"type": "range", "column": "V6", "below": 21, "above": 200.5}],
        "missing": [{"column": "V6", "value": 99}],
        "codings": [{"columns": ["V2", "V3"], "answers": answers}],
        "axes": [axis("S1", json!(["C2", "C3"]), json!(["C3"])), axis("S2", json!(["V4", "V5"]), json!(["V4"])), axis("S3", json!(["S1", "S2"]), json!([]))],
    });
    repeats(
        &data,
        preparation.clone(),
        json!({"analysis": "item_table", "variables": ["S1", "S2", "S3"]}),
        true,
    );
    repeats(
        &data,
        preparation.clone(),
        json!({"analysis": "item_table", "variables": ["S1", "S3"], "details": {"levels": 5}}),
        true,
    );
    repeats(
        &data,
        preparation.clone(),
        json!({"analysis": "descriptives", "variables": ["S1", "S3", "C2", "V6"], "missingCodes": [{"column": "V6", "value": 21}]}),
        true,
    );
    let code = repeats(
        &data,
        preparation,
        json!({"analysis": "compare_groups", "outcome": "S3", "group": "V1"}),
        true,
    );
    // Only the columns that this analysis needs go with the script.
    assert!(!code.data.lines().next().unwrap().contains("العمر.."));
}

/// Four and seven answers get a level each, in the app and in the script alike.
#[test]
fn scales_of_four_and_seven_answers() {
    if rscript().is_none() {
        return;
    }
    let mut text = String::from("a,b,c,d\n");
    for i in 0..60usize {
        text += &format!("{},{},", 1 + (i * 3) % 4, 1 + (i * i) % 4);
        text += &format!("{},{}\n", 1 + (i * 5) % 7, 1 + (i * i + i) % 7);
    }
    let data = Arc::new(load_built_in_csv("scales.csv", text.as_bytes()).unwrap());
    let axis = |key: &str, items: Value, max: u8| json!({"key": key, "name": key, "items": items, "reversed": [], "min": 1, "max": max, "minAnswered": 0.5});
    let axes =
        json!({"axes": [axis("S1", json!(["V1", "V2"]), 4), axis("S2", json!(["V3", "V4"]), 7)]});
    let table = json!({"analysis": "item_table", "variables": ["S1", "S2"]});
    repeats(&data, axes, table, true);
}

#[test]
fn two_people_of_a_family_in_one_row() {
    if rscript().is_none() {
        return;
    }
    let mut text = String::from("الأسرة,من,س1,س2,المدينة\n");
    for i in 0..50usize {
        for (who, shift) in [("الأب", 0), ("الأم", 2)] {
            // Some families have one person, and one has three.
            if (i % 12 == 5 && shift == 0) || i == 7 {
                continue;
            }
            text += &format!(
                "أسرة {i},{who},{},{},{}\n",
                1 + (i * 3 + shift * i) % 5,
                1 + (i * i / 3 + shift) % 5,
                ["القاهرة", "الجيزة"][i % 2]
            );
        }
    }
    text += "أسرة 3,الأم,1,1,القاهرة\n,الأم,2,2,القاهرة\n";
    let data = Arc::new(load_built_in_csv("أسر.csv", text.as_bytes()).unwrap());
    let axis = json!({"key": "S1", "name": "القرب", "items": ["V3", "V4"], "reversed": ["V4"], "min": 1, "max": 5, "minAnswered": 1});
    let joined = json!({"unit": "V1", "role": "V2", "first": "الأم", "second": "الأب"});
    let preparation = json!({"missing": [], "codings": [], "axes": [axis], "joined": joined});
    repeats(
        &data,
        preparation.clone(),
        json!({"analysis": "repeated", "variables": ["S1a", "S1b"]}),
        true,
    );
    repeats(
        &data,
        preparation.clone(),
        json!({"analysis": "correlation", "variables": ["S1", "S1d", "S1g"]}),
        true,
    );
    repeats(
        &data,
        preparation.clone(),
        json!({"analysis": "item_table", "variables": ["S1a"]}),
        true,
    );
    let model = json!({"focal": "S1a", "mediators": ["S1b"], "moderator": null, "serial": false});
    repeats(
        &data,
        preparation.clone(),
        json!({"analysis": "mediation", "outcome": "S1g", "variables": [], "model": model}),
        true,
    );
    repeats(
        &data,
        preparation,
        json!({"analysis": "compare_groups", "outcome": "S1", "group": "V5"}),
        true,
    );
}

/// Saving puts the script and its data side by side, and the saved pair runs without the app.
#[test]
fn a_saved_script_runs_on_its_own_and_spares_other_files() {
    let Some(rscript) = rscript() else { return };
    let folder = tempfile::tempdir().unwrap();
    let at = |name: &str| folder.path().join(name);
    let source = at("answers.csv");
    let mut answers = String::from("Group,Score,\"Private \"\"note\"\"\"\n");
    for i in 0..30 {
        answers += &format!("{},{},secret {i}\n", ["a", "b"][i % 2], 10 + (i * 7) % 11);
    }
    std::fs::write(&source, answers).unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let opened = svc
        .open_dataset(source.to_str().unwrap(), None, None, None)
        .unwrap();
    let request = json!({"analysis": "compare_groups", "outcome": "V2", "group": "V1", "variables": [], "categories": []});
    let mut ask = ask(nothing(), request, "en");
    ask.path = Some(source.to_str().unwrap().into());
    ask.sha256 = opened.sha256;

    let code = svc.r_code(&ask).unwrap();
    assert!(code.readable && code.numbers > 0 && code.same == code.numbers);
    let arabic = |c: char| ('\u{600}'..='\u{6ff}').contains(&c);
    assert!(!code.code.contains(arabic), "{}", code.code);

    let dest = at("my code.R");
    std::fs::write(at("my code-data.csv"), "something else").unwrap();
    for _ in 0..2 {
        let data = svc.save_r_code(&ask, dest.to_str().unwrap()).unwrap();
        assert_eq!(data, "my code-data-2.csv");
    }
    let kept = std::fs::read_to_string(at("my code-data.csv")).unwrap();
    assert_eq!(kept, "something else");
    // Only the columns of this analysis leave the person's file.
    let data = std::fs::read_to_string(at("my code-data-2.csv")).unwrap();
    assert!(data.contains("Score") && !data.contains("secret"));
    let run = std::process::Command::new(&rscript)
        .args(["--vanilla", "my code.R"])
        .current_dir(folder.path())
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&run.stdout);
    let last: Vec<&str> = said.trim().lines().rev().take(2).collect();
    let count = code.numbers.to_string();
    assert!(run.status.success(), "{run:?}");
    assert!(last.iter().all(|l| l.ends_with(&count)), "{said}");

    let missed = RCode {
        same: code.numbers - 1,
        ..code
    };
    assert!(missed.save(&at("wrong.R")).is_err() && !at("wrong.R").exists());
    std::fs::write(&source, "Group,Score\na,1\nb,2\n").unwrap();
    let error = svc.r_code(&ask).unwrap_err().to_string();
    assert!(error.contains("source_changed"), "{error}");
}

/// The sample comes with the app, so its results need no path; without a readable script the app's own functions are used.
#[test]
fn a_result_of_the_sample_without_a_readable_script() {
    if rscript().is_none() {
        return;
    }
    let request = json!({"analysis": "prediction", "outcome": "V19", "variables": ["V17", "V18"]});
    let mut ask = ask(nothing(), request, "ar");
    ask.sha256 = sample().summary.sha256.clone();
    let svc = AppService::open_in_memory(None).unwrap();
    let code = svc.r_code(&ask).unwrap();
    assert_eq!((code.same, code.readable), (code.numbers, false));
}

#[test]
fn a_pack_without_answers_tells_nothing_about_single_people() {
    let Some(rscript) = rscript() else {
        return;
    };
    // Names that nearly everybody has alone, a file named after a person, and one row that pulls.
    let people = ["Mariam Test", "Omar Test", "Salma Test", "Tarek Test"];
    let mut csv = String::from("Name,City,Hours,Score\n");
    for i in 0..40 {
        let name = format!("{} {}", people[i % 4], i / 2);
        let score = if i == 7 { 95 } else { 20 + (i * 7) % 13 };
        let city = if i % 2 == 0 { "Cairo" } else { "Luxor" };
        csv += &format!("{name},{city},{},{score}\n", (i * 5) % 11);
    }
    let data = Arc::new(load_built_in_csv("Mariam.csv", csv.as_bytes()).unwrap());
    let pack = |preparation: Value, request: Value, answers: bool| {
        let mut ask = ask(preparation, request, "en");
        ask.answers = Some(answers);
        thesis_studio_core::r_code::r_code(&data, &ask, &rscript).unwrap()
    };
    let compare = json!({"analysis": "compare_groups", "outcome": "V4", "group": "V2"});
    let whole = pack(nothing(), compare.clone(), true);
    let bare = pack(nothing(), compare.clone(), false);
    assert_eq!(
        (bare.same, bare.code.contains("Mariam")),
        (bare.numbers, false)
    );
    let (with, without) = (whole.pack.unwrap(), bare.pack.unwrap());
    assert!(with.data.unwrap().contains("Luxor") && without.data.is_none());
    assert_eq!(with.data_sha256, without.data_sha256);
    assert!(
        without.written.is_empty(),
        "a city is no writing of one person"
    );

    // People left out by their name: the script cannot do without the name, and says so.
    let mut left_out = nothing();
    left_out["excluded"] = json!([{"type": "answer", "column": "V1", "text": "Omar Test 2"}]);
    let named = pack(left_out, compare, false);
    assert!(named.code.contains("Omar Test 2"));
    assert_eq!(named.pack.unwrap().written, ["V1"]);

    // The rows that pull a regression are single people.
    let line = json!({"analysis": "checkup", "outcome": "V4", "variables": ["V3"]});
    let [all, some] = [true, false].map(|answers| pack(nothing(), line.clone(), answers));
    assert!(all.code.contains("\npulling_people,") && !some.code.contains("\npulling_people,"));
    assert_eq!(
        (some.same, some.numbers < all.numbers),
        (some.numbers, true)
    );

    // A list of names is a table of names.
    let both = json!({"analysis": "descriptives", "variables": ["V1", "V2"]});
    assert_eq!(pack(nothing(), both, false).pack.unwrap().written, ["V1"]);
}

/// The smallest and the largest value of each column. They are statistics of it, and the page of a pack says so.
fn ends(data: &Dataset) -> Vec<f64> {
    let of =
        |c: &Column, pick: fn(f64, f64) -> f64| c.values.iter().flatten().copied().reduce(pick);
    (data.columns.iter())
        .flat_map(|c| [of(c, f64::min), of(c, f64::max)])
        .flatten()
        .collect()
}

#[test]
fn a_script_without_answers_holds_none_of_them() {
    let Some(rscript) = rscript() else {
        return;
    };
    // Six items of two axes, a time and a value. No two answers are the same, so each can be looked for.
    let mut csv = String::from("A1,A2,A3,B1,B2,B3,Month,Sales\n");
    let mut own = vec![];
    for i in 0..60_usize {
        let (a, b) = ((i * 7 % 60) as f64 / 6.0, (i * 11 % 60) as f64 / 6.0);
        let mut cells: Vec<String> = (0..6_usize)
            .map(|item| {
                let axis = if item < 3 { a } else { 0.6 * a + 0.4 * b };
                let noise = ((i * (item + 3) * 13) % 29) as f64 / 10.0;
                format!("{:.4}7", axis + noise + (i * 6 + item) as f64 / 10_000.0)
            })
            .collect();
        let sales = 200.0 + 3.0 * i as f64 + ((i * 17) % 23) as f64 + i as f64 / 1_000.0;
        cells.extend([(i + 1).to_string(), format!("{sales:.3}7")]);
        own.extend(cells[..6].iter().chain(&cells[7..]).cloned());
        csv += &format!("{}\n", cells.join(","));
    }
    assert_eq!(
        own.iter().collect::<std::collections::BTreeSet<_>>().len(),
        own.len()
    );
    let data = Arc::new(load_built_in_csv("Answers.csv", csv.as_bytes()).unwrap());
    // What each level of a result needs is a table that a thesis prints, and rests on few people.
    let needed = |result: &DataAnalysisResult| -> Vec<f64> {
        let tables = result.tables.iter().filter(|t| t.id == "must_levels");
        (tables.flat_map(|t| &t.rows).flat_map(|r| &r.cells))
            .flatten()
            .copied()
            .collect()
    };
    let construct = |name: &str, items: [&str; 3]| json!({"name": name, "items": items});
    let structure = json!({"constructs": [construct("A", ["V1", "V2", "V3"]), construct("B", ["V4", "V5", "V6"])], "paths": [[0, 1]]});
    for (request, table) in [
        (
            json!({"analysis": "pls", "variables": [], "structure": structure}),
            "pls_answers",
        ),
        (
            json!({"analysis": "sem", "variables": [], "structure": structure}),
            "sem_answers",
        ),
        (
            json!({"analysis": "trend_change", "outcome": "V8", "group": "V7", "variables": [], "more": {"task": "none", "number": 31}}),
            "trend_points",
        ),
        (
            json!({"analysis": "must_have", "outcome": "V4", "variables": ["V1"], "more": {"task": "low"}}),
            "must_steps",
        ),
    ] {
        let mut ask = ask(nothing(), request.clone(), "en");
        ask.answers = Some(false);
        let bare = thesis_studio_core::r_code::r_code(&data, &ask, &rscript)
            .unwrap_or_else(|e| panic!("{request}: {e}"));
        // The result itself has them: it is the pack that does without.
        let of_people = bare
            .result
            .tables
            .iter()
            .chain(&bare.result.printout)
            .find(|t| t.id == table);
        assert!(of_people.is_some_and(|t| t.rows.len() > 2), "{table}");
        assert_eq!(bare.same, bare.numbers);
        let told = [ends(&data), needed(&bare.result)].concat();
        let numbers: std::collections::BTreeSet<&str> = (bare.code)
            .split(|c: char| !c.is_ascii_digit() && c != '.')
            .collect();
        let found: Vec<_> = (own.iter())
            .filter(|a| numbers.contains(a.as_str()) && !told.contains(&a.parse().unwrap()))
            .collect();
        assert!(found.is_empty(), "{table}: {found:?}");
    }
}

/// In every kind of analysis that takes numbers: a table that lists the answers of single people is one
/// that a pack without answers does without.
#[test]
fn a_table_that_lists_answers_is_known() {
    let Some(rscript) = rscript() else {
        return;
    };
    let mut csv = String::from("A,B,C,D,E,Sex,Class,Place,Month,Event,Time,Count\n");
    for i in 0..90_usize {
        let base = (i * 37 % 90) as f64 / 9.0;
        let mut cells: Vec<String> = (0..5_usize)
            .map(|c| {
                let noise = ((i + 3) * (c + 5) * 17 % 83) as f64 / 14.0;
                format!(
                    "{:.5}",
                    10.0 + base * 0.5 + noise + (i * 5 + c) as f64 / 100_000.0
                )
            })
            .collect();
        cells.extend(
            [
                1 + i % 2,
                1 + i * 7 % 3,
                1 + i % 10,
                i + 1,
                usize::from(i * 11 % 5 > 1),
            ]
            .map(|n| n.to_string()),
        );
        cells.push(format!(
            "{:.5}",
            3.0 + (i * 53 % 90) as f64 / 3.0 + i as f64 / 100_000.0
        ));
        cells.push(((i * 29 % 11) + i % 2).to_string());
        csv += &format!("{}\n", cells.join(","));
    }
    let data = load_built_in_csv("Answers.csv", csv.as_bytes()).unwrap();
    let (ends, mut found) = (ends(&data), vec![]);
    for parts in [
        json!({"analysis": "descriptives", "variables": ["V1", "V2", "V6"], "details": {"shape": true}}),
        json!({"analysis": "compare_groups", "outcome": "V1", "group": "V6"}),
        json!({"analysis": "compare_groups", "outcome": "V1", "group": "V7", "robust": true}),
        json!({"analysis": "correlation", "variables": ["V1", "V2", "V3"]}),
        json!({"analysis": "repeated", "variables": ["V1", "V2", "V3"]}),
        json!({"analysis": "regression", "outcome": "V1", "variables": ["V2", "V3"]}),
        json!({"analysis": "reliability", "variables": ["V1", "V2", "V3"]}),
        json!({"analysis": "mediation", "outcome": "V1", "variables": [], "model": {"focal": "V2", "mediators": ["V3"]}}),
        json!({"analysis": "moderation", "outcome": "V1", "variables": [], "model": {"focal": "V2", "moderator": "V3"}}),
        json!({"analysis": "agreement", "outcome": "V1", "variables": [], "model": {"focal": "V2", "moderator": "V3"}}),
        json!({"analysis": "importance", "outcome": "V1", "variables": ["V2", "V3"]}),
        json!({"analysis": "turning", "outcome": "V1", "variables": [], "model": {"focal": "V2"}}),
        json!({"analysis": "prediction", "outcome": "V1", "variables": ["V2", "V3"]}),
        json!({"analysis": "logistic", "outcome": "V6", "event": 2, "variables": ["V1", "V2"]}),
        json!({"analysis": "factorial", "outcome": "V1", "group": "V7", "second": "V6", "variables": ["V2"]}),
        json!({"analysis": "find_factors", "variables": ["V1", "V2", "V3", "V4", "V5"], "factoring": {}}),
        json!({"analysis": "checkup", "outcome": "V1", "variables": ["V2", "V3"]}),
        json!({"analysis": "outcomes", "group": "V6", "variables": ["V1", "V2", "V3"]}),
        json!({"analysis": "steadiness", "variables": ["V1", "V2"], "more": {"task": "twice"}}),
        json!({"analysis": "mixed_design", "group": "V6", "variables": ["V1", "V2", "V3"]}),
        json!({"analysis": "blocks", "outcome": "V1", "variables": ["V2", "V3"], "more": {"steps": [1, 2]}}),
        json!({"analysis": "partial", "variables": ["V1", "V2"], "further": {"others": ["V3"]}}),
        json!({"analysis": "known_number", "variables": ["V1", "V2"], "more": {"task": "mean", "number": 14}}),
        json!({"analysis": "many_answers", "outcome": "V7", "variables": ["V1"], "more": {"task": "ordered", "order": [1, 3, 2]}}),
        json!({"analysis": "counts", "outcome": "V12", "variables": ["V1", "V2"], "further": {}}),
        json!({"analysis": "waiting", "outcome": "V11", "group": "V6", "event": 1, "variables": ["V1"], "further": {"others": ["V10"]}}),
        json!({"analysis": "weighted", "variables": ["V1"], "more": {"task": "column"}, "further": {"others": ["V2"]}}),
        json!({"analysis": "trend_change", "outcome": "V1", "group": "V9", "variables": [], "more": {"task": "none", "number": 46}}),
        json!({"analysis": "clusters", "variables": ["V1", "V2", "V3"], "further": {"count": 3}}),
        json!({"analysis": "profiles", "variables": ["V1", "V2"], "further": {"count": 2}}),
        json!({"analysis": "must_have", "outcome": "V1", "variables": ["V2", "V3"], "more": {"task": "low"}}),
        json!({"analysis": "recipes", "outcome": "V1", "variables": ["V2", "V3"], "more": {"task": "high", "sets": [{"column": "V1", "marks": [11, 14, 17]}, {"column": "V2", "marks": [11, 14, 17]}, {"column": "V3", "marks": [11, 14, 17]}], "cut": 0.6}}),
        json!({"analysis": "nested", "outcome": "V1", "group": "V8", "variables": ["V2"], "further": {"split": true}}),
        json!({"analysis": "growth", "variables": ["V1", "V2", "V3"], "further": {"times": [0, 1, 3]}}),
    ] {
        let mut parts = parts;
        parts["token"] = json!(data.summary.token);
        let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
        let result = run_analysis(&data, &request, &rscript).unwrap();
        for table in &result.tables {
            let name = format!("{:?} {}", request.analysis, table.id);
            // How many answers of the same person stand in a row. A name can be an answer too.
            let own = |row: &ResultRow| {
                let mut numbers: Vec<f64> = row.cells.iter().flatten().copied().collect();
                numbers.extend(row.label.names.iter().filter_map(|n| n.parse::<f64>().ok()));
                let known = |v: &f64| v.fract() != 0.0 && numbers.contains(v) && !ends.contains(v);
                let of = |i: usize| {
                    (data.columns.iter())
                        .filter(|c| c.values[i].is_some_and(|v| known(&v)))
                        .count()
                };
                (0..data.row_numbers.len()).map(of).max().unwrap_or(0)
            };
            let rows: Vec<usize> = table.rows.iter().map(own).collect();
            let single = rows.iter().filter(|n| **n > 0).count();
            // A median or the ends of a group are statistics; a long list of answers is not.
            let tells = rows.iter().any(|n| *n > 1) || (rows.len() > 5 && 2 * single > rows.len());
            // What each level of a result needs is a table that a thesis prints. Its last level is that of the
            // person with the highest result, and the page says that such values can come from one person.
            if table.id != "must_levels" {
                assert!(
                    !tells || ROW_TABLES.contains(&table.id.as_str()),
                    "{name}: {rows:?}"
                );
            }
            found.extend(tells.then(|| table.id.clone()));
        }
    }
    for id in ["trend_points", "must_steps", "must_cells", "waiting_curve"] {
        assert!(found.iter().any(|f| f == id), "{id}: {found:?}");
    }
}
