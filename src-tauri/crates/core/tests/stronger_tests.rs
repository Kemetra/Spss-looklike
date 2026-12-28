//! What a result was never seen without, recipes for a result, how people choose, and a model on the
//! tables of published studies. Tests that need R are skipped without it. More numbers are compared
//! with Python in `checks.json`.

use serde_json::json;
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{
    run_analysis, DataAnalysisRequest, DataAnalysisResult, ResultTable,
};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::published::analyse_published;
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

fn run(
    data: &Dataset,
    mut parts: serde_json::Value,
    r: &std::path::Path,
) -> CoreResult<DataAnalysisResult> {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    run_analysis(data, &request, r)
}

fn code<T>(result: CoreResult<T>) -> (String, String) {
    match result.err().expect("expected an error") {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("not a data error: {other}"),
    }
}

fn table<'a>(result: &'a DataAnalysisResult, id: &str) -> &'a ResultTable {
    let found = result.tables.iter().find(|t| t.id == id);
    found.unwrap_or_else(|| panic!("no table {id}"))
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    let t = table(result, id);
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    let r = t.rows.iter().find(|r| r.label.key == row);
    r.unwrap_or_else(|| panic!("no row {row} in {id}")).cells[c].unwrap()
}

fn keys(result: &DataAnalysisResult, id: &str) -> Vec<String> {
    let rows = &table(result, id).rows;
    rows.iter().map(|r| r.label.key.clone()).collect()
}

fn note(result: &DataAnalysisResult, code: &str) -> Option<String> {
    let found = result.notes.iter().find(|n| n.code == code)?;
    let detail = &found.detail;
    Some(detail.names.first().unwrap_or(&detail.key).clone())
}

fn close(a: f64, b: f64, by: f64) {
    assert!((a - b).abs() <= by, "{a} is not {b}");
}

/// The corner points stand where the published example of 28 countries has them, so the sizes and the
/// levels are the published ones (Dul, 2016, and the demonstration of the NCA package).
#[test]
fn a_must_have_as_published() {
    let Some(r) = rscript() else { return };
    let mut text = String::from("innovation,individualism\n1.2,20\n");
    for (x, y) in [
        (18.0, 52.507),
        (46.0, 145.441),
        (63.0, 187.203),
        (91.0, 214.4),
    ] {
        text += &format!("{y},{x}\n");
        for i in 1..6 {
            text += &format!("{},{}\n", y - 7.0 * f64::from(i), x);
        }
    }
    let data = open(&text);
    let result = run(
        &data,
        json!({"analysis": "must_have", "outcome": "V1", "variables": ["V2"]}),
        &r,
    )
    .unwrap();
    let size = |col| cell(&result, "must_effects", "V2", col);
    close(size("steps_d"), 0.416, 0.0006);
    close(size("line_d"), 0.307, 0.0006);
    assert!(size("p") > 0.0 && size("p") < 0.05);
    let needed = |level: usize| {
        let value = cell(&result, "must_levels", &format!("level{level}"), "V2");
        100.0 * (value - 18.0) / 73.0
    };
    close(needed(50), 38.4, 0.06);
    close(needed(80), 61.6, 0.06);
    close(needed(100), 100.0, 1e-9);
    let levels = table(&result, "must_levels");
    assert_eq!(levels.rows[0].cells[1], None);
    assert_eq!(levels.columns[1].names, ["individualism"]);

    // Turned round: a high result with much of the factor never happens.
    let text: String = (text.lines().enumerate())
        .map(|(i, line)| {
            let (y, x) = line.split_once(',').unwrap();
            match i {
                0 => "y,x\n".to_string(),
                _ => format!("{y},{}\n", 200.0 - x.parse::<f64>().unwrap()),
            }
        })
        .collect();
    let low = run(
        &open(&text),
        json!({"analysis": "must_have", "outcome": "V1", "variables": ["V2"], "more": {"task": "low"}}),
        &r,
    )
    .unwrap();
    close(
        cell(&low, "must_effects", "V2", "steps_d"),
        size("steps_d"),
        1e-12,
    );
    close(
        cell(&low, "must_effects", "V2", "line_d"),
        size("line_d"),
        1e-12,
    );
    close(
        cell(&low, "must_levels", "level80", "V2"),
        200.0 - 63.0,
        1e-9,
    );
}

/// Lipset's 18 countries between the wars, as fuzzy sets (Rihoux and Ragin, 2009): development,
/// cities, literacy, industry, stable governments, and whether democracy survived.
const COUNTRIES: &str = "\
.81,.12,.99,.73,.43,.05
.99,.89,.98,1,.98,.95
.58,.98,.98,.90,.91,.89
.16,.07,.98,.01,.91,.12
.58,.03,.99,.08,.58,.77
.98,.03,.99,.81,.95,.95
.89,.79,.99,.96,.31,.05
.04,.09,.13,.36,.43,.06
.07,.16,.88,.07,.13,.42
.72,.05,.98,.01,.95,.92
.34,.10,.41,.47,.58,.05
.98,1,.99,.94,.99,.95
.02,.17,.59,0,0,.12
.01,.02,.01,.11,.01,.05
.01,.03,.17,0,.84,.21
.03,.30,.09,.21,.20,.06
.95,.13,.99,.67,.91,.95
.98,.99,.99,1,.98,.95";

fn countries() -> Dataset {
    let mut text = String::from("DEV,URB,LIT,IND,STB,SURV\n");
    for line in COUNTRIES.lines() {
        // The marks -1, 0 and 1 turn these numbers back into the published memberships.
        let back = line.split(',').map(|m| {
            let m = m.parse::<f64>().unwrap().clamp(1e-9, 1.0 - 1e-9);
            ((m / (1.0 - m)).ln() / 19f64.ln()).to_string()
        });
        text += &(back.collect::<Vec<_>>().join(",") + "\n");
    }
    open(&text)
}

fn country_request() -> serde_json::Value {
    let factors = ["V1", "V2", "V3", "V4", "V5"];
    let set = |v: &str| json!({"column": v, "marks": [-1, 0, 1]});
    let sets: Vec<_> = factors.iter().chain(&["V6"]).map(|v| set(v)).collect();
    json!({
        "analysis": "recipes", "outcome": "V6", "variables": factors,
        "more": {"task": "high", "sets": sets, "expected": factors, "cut": 0.8, "least": 1},
    })
}

#[test]
fn recipes_as_published() {
    let Some(r) = rscript() else { return };
    let data = countries();
    let result = run(&data, country_request(), &r).unwrap();
    let fits = |id: &str, row: &str, consistency: f64, pri: f64, coverage: f64| {
        close(cell(&result, id, row, "consistency"), consistency, 0.0006);
        close(cell(&result, id, row, "pri"), pri, 0.0006);
        close(cell(&result, id, row, "coverage"), coverage, 0.0006);
    };
    assert_eq!(keys(&result, "recipe_short"), ["V1|~V4", "V2|V5"]);
    fits("recipe_short", "V1|~V4", 0.815, 0.721, 0.284);
    fits("recipe_short", "V2|V5", 0.874, 0.845, 0.520);
    assert_eq!(
        keys(&result, "recipe_long"),
        ["V1|~V2|V3|~V4|V5", "V1|V2|V3|V4|V5"]
    );
    assert_eq!(keys(&result, "recipes"), ["V1|V2|V3|V5", "V1|V3|~V4|V5"]);
    let first = &table(&result, "recipes").rows[1].label.names;
    assert_eq!(first, &["DEV", "LIT", "IND", "STB"]);
    let rows = table(&result, "recipe_rows");
    assert_eq!(rows.rows.len(), 9);
    close(
        cell(&result, "recipe_rows", "V1|~V2|V3|V4|V5", "consistency"),
        0.709,
        0.0006,
    );
    // The core of a recipe is what the shortest answer needs too.
    assert_eq!(cell(&result, "recipe_parts", "recipe1", "V2"), 2.0);
    assert_eq!(cell(&result, "recipe_parts", "recipe1", "V1"), 1.0);
    assert_eq!(cell(&result, "recipe_parts", "recipe2", "V4"), -2.0);
    assert_eq!(result.more.as_ref().unwrap().sets[5].column, "SURV");
    assert_eq!(result.more.as_ref().unwrap().expected[0], "DEV");
}

#[test]
fn recipes_need_clear_sets() {
    let Some(r) = rscript() else { return };
    let data = countries();
    let mut request = country_request();
    request["more"]["sets"][1]["marks"] = json!([0, 0, 1]);
    assert_eq!(
        code(run(&data, request, &r)),
        ("wrong_marks".into(), "URB".into())
    );
    let mut request = country_request();
    request["more"]["sets"][1]["marks"] = json!([50, 60, 70]);
    assert_eq!(
        code(run(&data, request, &r)),
        ("one_sided_set".into(), "URB".into())
    );
    let mut request = country_request();
    request["categories"] = json!(["V1"]);
    assert_eq!(
        code(run(&data, request, &r)),
        ("choose_member".into(), "DEV".into())
    );
    let mut request = country_request();
    request["more"]["least"] = json!(10);
    assert_eq!(code(run(&data, request, &r)).0, "no_full_rows");
}

/// Two parts, three questions and "none of these", answered by 24 people.
fn choosers(answers: [&str; 3]) -> String {
    let titles = [
        "1) أ: السعر = 100؛ التوصيل = يوم | ب: السعر = 50؛ التوصيل = أسبوع | ج: لا شيء منها",
        "2) أ: السعر = 50؛ التوصيل = يوم | ب: السعر = 100؛ التوصيل = أسبوع | ج: لا شيء منها",
        "3) أ: التوصيل = يوم؛ السعر = 200 | ب: السعر = 50؛ التوصيل = أسبوع | ج: لا شيء منها",
    ];
    let mut text = titles.map(|t| format!("\"{t}\"")).join(",") + "\n";
    for i in 0..24 {
        let picks = [
            [0, 0, 1],
            [1, 0, 1],
            [0, 1, 2],
            [2, 0, 0],
            [0, 0, 1],
            [1, 2, 1],
        ][i % 6];
        text += &(picks.map(|p| format!("\"{}\"", answers[p])).join(",") + "\n");
    }
    text
}

#[test]
fn choices_read_from_the_titles() {
    let Some(r) = rscript() else { return };
    let request = json!({"analysis": "choices", "variables": ["V1", "V2", "V3"]});
    let data = open(&choosers(["أ", "ب", "ج"]));
    let result = run(&data, request.clone(), &r).unwrap();
    assert_eq!(result.rows_used, 24);
    let effects = table(&result, "choice_effects");
    let names: Vec<String> = (effects.rows.iter())
        .map(|r| r.label.names.join(": "))
        .collect();
    // Numbers stand in their order, words in the order they appear.
    assert_eq!(
        names,
        [
            "السعر: 50",
            "السعر: 100",
            "السعر: 200",
            "التوصيل: يوم",
            "التوصيل: أسبوع",
            ""
        ]
    );
    assert_eq!(effects.rows[5].label.key, "none");
    assert_eq!(cell(&result, "offer_counts", "A1|A1=3", "chosen"), 4.0);
    // 24 people answered: t has 23 degrees of freedom, and all levels of a part are tested by F with what is left.
    let of = |column| cell(&result, "choice_effects", "A1|A1=2", column);
    let wide = (of("ci_high") / of("ci_low")).ln() / 2.0 / of("se");
    close(wide, 2.0686576, 1e-6);
    let price = |column| cell(&result, "choice_importance", "A1", column);
    assert_eq!((price("df1"), price("df2")), (2.0, 22.0));
    // With 2 degrees of freedom above, the tail of F has a plain formula.
    close(
        price("p"),
        (1.0 + 2.0 * price("f") / 22.0).powf(-11.0),
        1e-9,
    );

    // The same answers, written in full or with a word before the letter.
    let written = open(&choosers(["الاختيار أ", "ب: أي وصف", "لا شيء منها"]));
    let again = run(&written, request.clone(), &r).unwrap();
    for (a, b) in effects
        .rows
        .iter()
        .zip(&table(&again, "choice_effects").rows)
    {
        assert_eq!(a.cells, b.cells);
    }

    // The same question asked twice gets a number behind its title in the file, which is no new level.
    let text = choosers(["أ", "ب", "ج"]);
    let (titles, answers) = text.split_once('\n').unwrap();
    let third = titles.split("\",\"").last().unwrap();
    let twice = (answers.lines())
        .map(|l| format!("{l},{}\n", l.rsplit(',').next().unwrap()))
        .collect::<String>();
    let twice = open(&format!("{titles},\"{third}\n{twice}"));
    assert!(twice.summary.columns[3].name.ends_with(" (2)"));
    let all = json!({"analysis": "choices", "variables": ["V1", "V2", "V3", "V4"]});
    let counts = run(&twice, all, &r).unwrap();
    let levels = |r| {
        table(r, "offer_counts")
            .rows
            .iter()
            .map(|r| r.label.names.clone())
            .collect::<Vec<_>>()
    };
    assert_eq!(levels(&counts), levels(&result));

    let other = open(&choosers(["نعم", "لا", "ربما"]));
    assert_eq!(
        code(run(&other, request.clone(), &r)).0,
        "answers_name_no_choice"
    );
    let plain = open("a,b\n1,2\n2,1\n");
    let request = json!({"analysis": "choices", "variables": ["V1", "V2"]});
    assert_eq!(
        code(run(&plain, request, &r)),
        ("no_design".into(), "a".into())
    );
}

/// The same choices with a row for each option give the same numbers.
#[test]
fn choices_with_a_row_for_each_option() {
    let Some(r) = rscript() else { return };
    let titles = open(&choosers(["أ", "ب", "ج"]));
    let short = run(
        &titles,
        json!({"analysis": "choices", "variables": ["V1", "V2", "V3"]}),
        &r,
    )
    .unwrap();
    let design = [
        [("100", "a"), ("50", "b"), ("", "")],
        [("50", "a"), ("100", "b"), ("", "")],
        [("200", "a"), ("50", "b"), ("", "")],
    ];
    let mut text = String::from("person,question,picked,price,delivery\n");
    for i in 0..24 {
        let picks = [
            [0, 0, 1],
            [1, 0, 1],
            [0, 1, 2],
            [2, 0, 0],
            [0, 0, 1],
            [1, 2, 1],
        ][i % 6];
        for (q, pick) in picks.iter().enumerate() {
            for (o, (price, delivery)) in design[q].iter().enumerate() {
                let yes = if o == *pick { "yes" } else { "no" };
                text += &format!("p{i},{q},{yes},{price},{delivery}\n");
            }
        }
    }
    // A question where nobody picked anything does not count.
    text += "p1,9,no,50,a\np1,9,no,100,b\n";
    let data = open(&text);
    let yes = (data.columns[2].values.iter().flatten())
        .copied()
        .find(|v| data.value_text(2, *v) == "yes");
    let long = run(
        &data,
        json!({
            "analysis": "choices", "outcome": "V3", "event": yes, "group": "V1", "categories": ["V4"],
            "variables": ["V4", "V5"], "further": {"others": ["V2"]}, "more": {"task": "rows"},
        }),
        &r,
    )
    .unwrap();
    assert_eq!(note(&long, "broken_sets").as_deref(), Some("1"));
    for id in ["choice_effects", "choice_fit"] {
        for (a, b) in (table(&short, id).rows.iter()).zip(&table(&long, id).rows) {
            for (a, b) in a.cells.iter().zip(&b.cells) {
                close(a.unwrap_or(-9.0), b.unwrap_or(-9.0), 1e-9);
            }
        }
    }
}

/// Nine made-up studies. The one table was compared with `metafor::rma.mv` (diagonal spread, maximum
/// likelihood), and the arrows with a search by `optim` in R over the covariance form of the model.
fn studies() -> serde_json::Value {
    let rows = include_str!("data/joint_tables.csv");
    let tables: Vec<_> = (rows.lines().skip(1).enumerate())
        .map(|(i, line)| {
            let n: Vec<Option<f64>> = line.split(',').map(|c| c.parse().ok()).collect();
            json!({"name": format!("Study {}", i + 1), "people": n[6], "correlations": [[n[0]], [n[1], n[2]], [n[3], n[4], n[5]]]})
        })
        .collect();
    json!({"numbers": {
        "type": "model", "names": ["Ease", "Support", "Trust", "Use"], "tables": tables,
        "arrows": [[0, 2], [1, 2], [2, 3]],
    }})
}

#[test]
fn a_model_on_published_tables() {
    let Some(r) = rscript() else { return };
    let ask = |v: serde_json::Value| analyse_published(&serde_json::from_value(v).unwrap(), &r);
    let result = ask(studies()).unwrap();
    let pooled = [
        ("V1|V2", 0.2915696, 0.01033),
        ("V1|V3", 0.3193899, 0.11672),
        ("V2|V3", 0.3157762, 0.02443),
        ("V1|V4", 0.2925532, 0.03367),
        ("V2|V4", 0.3723438, 0.0),
        ("V3|V4", 0.4388964, 0.01497),
    ];
    for (pair, mean, spread) in pooled {
        close(cell(&result, "joint_pooled", pair, "r"), mean, 1e-6);
        close(cell(&result, "joint_pooled", pair, "tau"), spread, 1e-5);
    }
    for (path, beta) in [
        ("V1|V3", 0.3500849),
        ("V2|V3", 0.3148612),
        ("V3|V4", 0.5315158),
    ] {
        close(cell(&result, "joint_paths", path, "beta"), beta, 1e-6);
    }
    close(
        cell(&result, "joint_fit", "chi_square", "value"),
        196.4197,
        1e-3,
    );
    close(
        cell(&result, "joint_spread", "between", "q"),
        97.40888,
        1e-4,
    );
    close(
        cell(&result, "joint_through", "V1|V4", "indirect"),
        0.3500849 * 0.5315158,
        1e-6,
    );
    // The studies differ, and nine of them are too few for intervals of the right width.
    assert_eq!(note(&result, "few_studies").as_deref(), Some("9"));
    let first = &table(&result, "joint_paths").rows[0].label.names;
    assert_eq!(first, &["Ease", "Trust"]);
    assert_eq!(
        table(&result, "joint_studies").rows[4].label.names,
        ["Study 5"]
    );

    // As many arrows as correlations leave nothing to test.
    let mut full = studies();
    full["numbers"]["arrows"] = json!([[0, 2], [1, 2], [2, 3], [0, 3], [1, 3]]);
    let full = ask(full).unwrap();
    assert!(note(&full, "model_always_fits").is_some());
    assert!(!full.tables.iter().any(|t| t.id == "joint_fit"));
}

#[test]
fn a_model_that_cannot_be_tested() {
    let Some(r) = rscript() else { return };
    let with = |change: &dyn Fn(&mut serde_json::Value)| {
        let mut request = studies();
        change(&mut request["numbers"]);
        code(analyse_published(
            &serde_json::from_value(request).unwrap(),
            &r,
        ))
    };
    let arrows = |a: serde_json::Value| with(&|n| n["arrows"] = a.clone());
    assert_eq!(arrows(json!([])).0, "arrows_needed");
    assert_eq!(
        arrows(json!([[0, 2], [2, 3], [3, 0], [1, 0]])).0,
        "arrows_in_circle"
    );
    assert_eq!(
        arrows(json!([[0, 2], [2, 3]])),
        ("measure_without_arrow".into(), "Support".into())
    );
    let gap = with(&|n| {
        for t in n["tables"].as_array_mut().unwrap() {
            t["correlations"][2][0] = json!(null);
        }
    });
    assert_eq!(gap, ("pair_in_no_study".into(), "Ease - Use".into()));
    let typed = with(&|n| n["tables"][3]["correlations"][0][0] = json!(1.2));
    assert_eq!(typed, ("published_number".into(), "Study 4".into()));
}

/// A title may hold more semicolons than the file has commas.
#[test]
fn a_title_full_of_other_marks() {
    let shop = include_str!("../../../resources/checks/shop_choices.csv");
    assert_eq!(open(shop).summary.columns.len(), 6);
    assert_eq!(open("a;b, c, d;e\n1;2;3\n4;5;6\n").summary.columns.len(), 3);
    assert_eq!(open("a;b\n1,5;2\n4;5,25\n").summary.columns.len(), 2);
}
