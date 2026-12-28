//! Questionnaire preparation and the data check. Expected numbers were worked out by hand or with
//! scripts/reference_values.py, never copied from the app.

use std::sync::Arc;
use thesis_studio_core::data_analysis::{
    run_analysis, AnalysisKind, CorrelationMethod, DataAnalysisRequest, DataAnalysisResult,
    MissingCode,
};
use thesis_studio_core::data_check::{check, DataCheck};
use thesis_studio_core::dataset::{load_table_file, Dataset};
use thesis_studio_core::join::Join;
use thesis_studio_core::prepare::{
    prepare, Axis, CodedAnswer, Coding, Exclusion, Preparation, Side,
};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::{CoreError, CoreResult};

fn open(text: &str) -> Arc<Dataset> {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("data.csv");
    std::fs::write(&path, text).unwrap();
    Arc::new(load_table_file(&path, None, None, None).unwrap())
}

fn error<T>(result: CoreResult<T>) -> (String, String) {
    match result.err().expect("expected an error") {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("not a data error: {other}"),
    }
}

fn strings(keys: &[&str]) -> Vec<String> {
    keys.iter().map(|k| k.to_string()).collect()
}

fn coding(columns: &[&str], answers: &[(&str, Option<i64>)]) -> Coding {
    Coding {
        columns: strings(columns),
        answers: answers
            .iter()
            .map(|(text, value)| CodedAnswer {
                text: text.to_string(),
                value: *value,
            })
            .collect(),
    }
}

fn axis(key: &str, name: &str, items: &[&str], reversed: &[&str], max: i64) -> Axis {
    Axis {
        key: key.into(),
        name: name.into(),
        items: strings(items),
        reversed: strings(reversed),
        min: 1,
        max,
        min_answered: 0.8,
    }
}

fn values(data: &Dataset, key: &str) -> Vec<Option<f64>> {
    data.columns[data.index_of(key).unwrap()].values.clone()
}

const WORDS: &str = "س1,س2,العمر
موافق,غير موافق,20
محايد,لا أعرف,21
غير موافق,موافق,99
,موافق,23
";
const AGREE: [(&str, Option<i64>); 4] = [
    ("موافق", Some(3)),
    ("محايد", Some(2)),
    ("غير موافق", Some(1)),
    ("لا أعرف", None),
];

#[test]
fn words_become_numbers_only_as_the_person_decided() {
    let file = open(WORDS);
    let decisions = Preparation {
        codings: vec![coding(&["V1", "V2"], &AGREE)],
        ..Default::default()
    };
    let data = prepare(&file, &decisions).unwrap();
    assert_eq!(values(&data, "C1"), [Some(3.0), Some(2.0), Some(1.0), None]);
    // "I don't know" is a gap, not the midpoint.
    assert_eq!(values(&data, "C2"), [Some(1.0), None, Some(3.0), Some(3.0)]);
    assert_eq!(data.value_text(data.index_of("C1").unwrap(), 3.0), "موافق");
    // The columns of the file stay in place, before the new ones.
    assert_eq!(values(&data, "V1"), file.columns[0].values);
    let keys: Vec<_> = data
        .summary
        .columns
        .iter()
        .map(|c| c.key.as_str())
        .collect();
    assert_eq!(keys, ["V1", "V2", "V3", "C1", "C2"]);
    assert_ne!(data.summary.token, file.summary.token);

    let forgotten = Preparation {
        codings: vec![coding(&["V1", "V2"], &AGREE[..3])],
        ..Default::default()
    };
    let expected = ("answer_without_number".into(), "لا أعرف".into());
    assert_eq!(error(prepare(&file, &forgotten)), expected);
    let twice = Preparation {
        codings: vec![coding(&["V1"], &AGREE), coding(&["V1"], &AGREE)],
        ..Default::default()
    };
    assert_eq!(error(prepare(&file, &twice)).0, "coded_twice");
}

/// Five people; the last item is worded in reverse.
const ITEMS: &str = "a,b,c,d,e
5,4,4,5,1
4,4,,5,2
3,3,,,3
1,2,1,2,5
,,,,
2,2,3,1,4
";

#[test]
fn an_axis_score_is_the_mean_of_enough_answers() {
    let file = open(ITEMS);
    let decide = |share: f64| Preparation {
        axes: vec![Axis {
            min_answered: share,
            ..axis("S1", "المحور", &["V1", "V2", "V3", "V4", "V5"], &["V5"], 5)
        }],
        ..Default::default()
    };
    let data = prepare(&file, &decide(0.8)).unwrap();
    let r = [5.0, 4.0, 3.0, 1.0, 2.0].map(Some);
    assert_eq!(values(&data, "R5"), r);
    // Person 2 answered 4 of 5 (80%), person 3 only 3 of 5.
    let scores = [Some(4.6), Some(17.0 / 4.0), None, Some(1.4), Some(2.0)];
    assert_eq!(values(&data, "S1"), scores);
    assert_eq!(data.summary.columns.last().unwrap().name, "المحور");

    let complete = prepare(&file, &decide(1.0)).unwrap();
    assert_eq!(
        values(&complete, "S1"),
        [Some(4.6), None, None, Some(1.4), Some(2.0)]
    );
}

#[test]
fn an_answer_the_questionnaire_does_not_offer_stops_the_axis() {
    let file = open("a,b\n5,4\n55,3\n1,2\n");
    let mut decisions = Preparation {
        axes: vec![axis("S1", "x", &["V1", "V2"], &[], 5)],
        ..Default::default()
    };
    // Row 3 of the spreadsheet: the heading is row 1.
    let expected = ("outside_scale".to_string(), "a = 55 (3)".to_string());
    assert_eq!(error(prepare(&file, &decisions)), expected);
    decisions.missing = vec![MissingCode {
        column: "V1".into(),
        value: 55.0,
    }];
    let data = prepare(&file, &decisions).unwrap();
    assert_eq!(values(&data, "V1"), [Some(5.0), None, Some(1.0)]);
    assert_eq!(values(&data, "S1"), [Some(4.5), None, Some(1.5)]);
    assert_eq!(file.columns[0].values[1], Some(55.0));
}

#[test]
fn unclear_axes_are_refused() {
    let file = open(ITEMS);
    let refused = |axes: Vec<Axis>| {
        let decisions = Preparation {
            axes,
            ..Default::default()
        };
        error(prepare(&file, &decisions)).0
    };
    assert_eq!(
        refused(vec![axis("S1", " ", &["V1", "V2"], &[], 5)]),
        "axis_name"
    );
    assert_eq!(
        refused(vec![axis("S1", "a", &["V1", "V2"], &[], 5)]),
        "axis_name"
    );
    assert_eq!(
        refused(vec![axis("S1", "x", &["V1"], &[], 5)]),
        "axis_items"
    );
    assert_eq!(
        refused(vec![axis("S1", "x", &["V1", "V1"], &[], 5)]),
        "axis_items"
    );
    assert_eq!(
        refused(vec![axis("S1", "x", &["V1", "V2"], &[], 1)]),
        "axis_range"
    );
    let two_ways = vec![
        axis("S1", "x", &["V1", "V5"], &["V5"], 5),
        axis("S2", "y", &["V2", "V5"], &["V5"], 7),
    ];
    assert_eq!(refused(two_ways), "reversed_differently");
}

const TWO_AXES: &str = "a1,a2,b1,b2,b3
1,3,5,5,5
2,2,4,,4
,5,3,3,3
";

fn two_axes_and_total(share: f64) -> Vec<Axis> {
    let mut total = axis("S3", "all", &["S1", "S2"], &[], 5);
    total.min_answered = share;
    // The total comes first here, as after deleting and adding axes.
    vec![
        total,
        axis("S1", "A", &["V1", "V2"], &[], 5),
        axis("S2", "B", &["V3", "V4", "V5"], &[], 5),
    ]
}

#[test]
fn a_total_averages_the_axes_and_not_all_the_items() {
    let file = open(TWO_AXES);
    let scored = |share: f64| {
        let decisions = Preparation {
            axes: two_axes_and_total(share),
            ..Default::default()
        };
        prepare(&file, &decisions).unwrap()
    };
    let data = scored(1.0);
    // A: 2, 2, none. B: 5, none (two of three is under 80%), 3. All items of row one would give 3.8.
    assert_eq!(values(&data, "S1"), [Some(2.0), Some(2.0), None]);
    assert_eq!(values(&data, "S2"), [Some(5.0), None, Some(3.0)]);
    assert_eq!(values(&data, "S3"), [Some(3.5), None, None]);
    assert_eq!(
        values(&scored(0.5), "S3"),
        [Some(3.5), Some(2.0), Some(3.0)]
    );
    let Some(result) = analyse(&data, AnalysisKind::ItemTable, &["S1", "S2", "S3"]) else {
        return;
    };
    assert_eq!(
        result
            .tables
            .iter()
            .filter(|t| t.id == "item_scores")
            .count(),
        2
    );
    let axes = rows(&result, "axis_scores");
    assert!(axes[2].starts_with("all: 1 3.5 "), "{axes:?}");
}

#[test]
fn a_total_needs_axes_with_the_same_range() {
    let file = open(TWO_AXES);
    let refused = |axes: Vec<Axis>| {
        let decisions = Preparation {
            axes,
            ..Default::default()
        };
        error(prepare(&file, &decisions)).0
    };
    let mut axes = two_axes_and_total(1.0);
    axes[2].max = 7;
    assert_eq!(refused(axes), "total_ranges");
    let mut axes = two_axes_and_total(1.0);
    axes[0].items = strings(&["S1", "V3"]);
    assert_eq!(refused(axes), "axis_items");
    let mut axes = two_axes_and_total(1.0);
    axes.push(axis("S4", "again", &["S3", "S1"], &[], 5));
    assert_eq!(refused(axes), "axis_items");
}

/// Family 3 has one person, family 4 two mothers, and the last two rows fit nowhere.
const FAMILIES: &str = "family,who,city,q1,q2,note
Nile,Father,Cairo,2,4,x
Nile,Mother,Cairo,4,5,y
Delta,Mother,Giza,1,2,z
Delta,Father,Giza,3,,z
Oasis,Mother,Giza,5,5,z
Coast,Mother,Cairo,1,1,z
Coast,Mother,Cairo,1,1,z
Coast,Father,Cairo,1,1,z
,Mother,Cairo,1,1,z
Nile,Aunt,Cairo,1,1,z
";

fn families(first: &str) -> CoreResult<Dataset> {
    let decisions = Preparation {
        axes: vec![axis("S1", "Care", &["V4", "V5"], &["V5"], 5)],
        joined: Some(Join {
            unit: "V1".into(),
            role: "V2".into(),
            first: first.into(),
            second: "Father".into(),
        }),
        ..Default::default()
    };
    prepare(&open(FAMILIES), &decisions)
}

#[test]
fn two_people_of_a_unit_become_one_row() {
    let data = families("Mother").unwrap();
    let joined = data.summary.joined.as_ref().unwrap();
    assert_eq!((data.summary.rows, joined.units), (2, 2));
    let left: Vec<_> = joined
        .left_out
        .iter()
        .map(|u| (u.unit.as_str(), u.rows.clone()))
        .collect();
    assert_eq!(left, [("Oasis", vec![6]), ("Coast", vec![7, 8, 9])]);
    assert_eq!((joined.left_out_total, joined.other_rows), (2, 2));
    assert_eq!(joined.file_columns[..2], ["family", "who"]);

    // Items: the mean of both, and each person's own answer.
    assert_eq!(values(&data, "V4"), [Some(3.0), Some(2.0)]);
    assert_eq!(values(&data, "V4a"), [Some(4.0), Some(1.0)]);
    assert_eq!(values(&data, "V4b"), [Some(2.0), Some(3.0)]);
    // One answer is missing, so there is no mean of both.
    assert_eq!(values(&data, "V5"), [Some(4.5), None]);
    // Scores with q2 reversed: Nile 2.5 and 2, Delta 2.5 and none.
    assert_eq!(values(&data, "S1a"), [Some(2.5), Some(2.5)]);
    assert_eq!(values(&data, "S1b"), [Some(2.0), None]);
    assert_eq!(values(&data, "S1"), [Some(2.25), None]);

    let names: Vec<_> = data
        .summary
        .columns
        .iter()
        .map(|c| (c.key.as_str(), c.name.as_str()))
        .collect();
    // The city is the same for both, so it stays one column; the notes differ and have no mean.
    assert!(names.contains(&("V3", "city")) && names.contains(&("V6a", "note (Mother)")));
    assert!(!names.iter().any(|n| ["V2", "V3a", "V6"].contains(&n.0)));
    assert!(names.contains(&("S1", "Care")) && names.contains(&("S1b", "Care (Father)")));
    let unique: std::collections::BTreeSet<_> = names.iter().map(|n| n.1).collect();
    assert_eq!(unique.len(), names.len());
}

#[test]
fn the_difference_is_the_first_person_minus_the_second() {
    let data = families("Mother").unwrap();
    // Care: 2.5 and 2 in Nile; in Delta the father has no score.
    assert_eq!(values(&data, "S1d"), [Some(0.5), None]);
    let turned = {
        let decisions = Preparation {
            axes: vec![axis("S1", "Care", &["V4", "V5"], &["V5"], 5)],
            joined: Some(Join {
                unit: "V1".into(),
                role: "V2".into(),
                first: "Father".into(),
                second: "Mother".into(),
            }),
            ..Default::default()
        };
        prepare(&open(FAMILIES), &decisions).unwrap()
    };
    assert_eq!(values(&turned, "S1d"), [Some(-0.5), None]);
    assert_eq!(values(&turned, "S1g"), [Some(0.5), None]);
    // Not for the items of an axis.
    assert!(data.index_of("V4d").is_none());
    let Some(result) = analyse(&turned, AnalysisKind::Descriptives, &["S1d"]) else {
        return;
    };
    assert_eq!(result.preparation.differences.len(), 1);
    assert_eq!(result.preparation.scores.len(), 2);
}

fn leaving_out(rules: Vec<Exclusion>) -> CoreResult<Dataset> {
    let decisions = Preparation {
        excluded: rules,
        axes: vec![axis("S1", "Care", &["V4", "V5"], &[], 5)],
        ..Default::default()
    };
    prepare(&open(FAMILIES), &decisions)
}

fn who(answer: &str) -> Exclusion {
    Exclusion::Answer {
        column: "V2".into(),
        text: answer.into(),
    }
}

#[test]
fn people_left_out_are_in_no_calculation() {
    let rows = |rows: &[usize]| Exclusion::Rows {
        rows: rows.to_vec(),
    };
    // Row 2 is the first row of answers in the spreadsheet; row 5 is also a father.
    let data = leaving_out(vec![who("Father"), rows(&[5, 6])]).unwrap();
    let out = data.summary.excluded.as_ref().unwrap();
    assert_eq!((data.summary.rows, out.total), (6, 4));
    assert_eq!((out.rows.clone(), out.answers[0].count), (vec![5, 6], 3));
    assert_eq!(data.row_numbers, [3, 4, 7, 8, 10, 11]);
    assert_eq!(values(&data, "V4")[..2], [Some(4.0), Some(1.0)]);
    assert_eq!(values(&data, "S1")[..2], [Some(4.5), Some(1.5)]);

    assert_eq!(error(leaving_out(vec![rows(&[1])])).0, "row_unknown");
    assert_eq!(error(leaving_out(vec![rows(&[])])).0, "row_unknown");
    assert_eq!(error(leaving_out(vec![who("Uncle")])).0, "answer_unknown");
    let all = vec![rows(&(2..=11).collect::<Vec<_>>())];
    assert_eq!(error(leaving_out(all)).0, "nobody_left");

    let Some(result) = analyse(&data, AnalysisKind::Descriptives, &["V4"]) else {
        return;
    };
    assert_eq!(result.preparation.excluded.unwrap().total, 4);
}

#[test]
fn people_past_a_limit_are_left_out() {
    let range = |column: &str, below, above| Exclusion::Range {
        column: column.into(),
        below,
        above,
    };
    let all = values(&open(FAMILIES), "V4");
    let past = |v: &Option<f64>| v.is_some_and(|v| !(2.0..=4.0).contains(&v));
    let data = leaving_out(vec![range("V4", Some(2.0), Some(4.0))]).unwrap();
    let out = data.summary.excluded.as_ref().unwrap();
    assert_eq!(out.total, all.iter().filter(|v| past(v)).count());
    // Somebody without a number is not past the limit.
    assert!(!values(&data, "V4").iter().any(past));
    let said: Vec<_> = (out.answers.iter().map(|a| (a.text.as_str(), a.side))).collect();
    assert_eq!(said, [("2", Some(Side::Below)), ("4", Some(Side::Above))]);

    // A rule that nobody meets yet stays a rule.
    let data = leaving_out(vec![range("V4", Some(-3.0), None)]).unwrap();
    assert_eq!(data.summary.excluded.unwrap().answers[0].count, 0);
    let words = leaving_out(vec![range("V2", Some(2.0), None)]);
    assert_eq!(error(words).0, "not_numeric");
}

#[test]
fn a_number_that_means_no_answer_is_past_no_limit() {
    let file = open("age,y\n30,1\n60,2\n99,3\n-9,4\n70,5\n25,6\n");
    let decided = |missing: &[f64], below, above| Preparation {
        excluded: vec![Exclusion::Range {
            column: "V1".into(),
            below,
            above,
        }],
        missing: (missing.iter())
            .map(|value| MissingCode {
                column: "V1".into(),
                value: *value,
            })
            .collect(),
        ..Default::default()
    };
    let left = |p: &Preparation| {
        let data = prepare(&file, p).unwrap();
        let counted = data.summary.excluded.as_ref().unwrap().answers[0].count;
        (
            counted,
            values(&data, "V2")
                .into_iter()
                .flatten()
                .collect::<Vec<_>>(),
        )
    };
    let none = [99.0, -9.0];
    assert_eq!(
        left(&decided(&none, None, Some(55.0))),
        (2, vec![1.0, 3.0, 4.0, 6.0])
    );
    assert_eq!(
        left(&decided(&none, Some(27.0), None)),
        (1, vec![1.0, 2.0, 3.0, 4.0, 5.0])
    );
    // As long as nobody says what 99 means, it is an age.
    assert_eq!(left(&decided(&[], None, Some(55.0))).0, 3);
    // The same number in another column says nothing here.
    let mut other = decided(&[99.0], None, Some(55.0));
    other.missing[0].column = "V2".into();
    assert_eq!(left(&other).0, 3);
}

#[test]
fn an_answer_of_people_left_out_needs_no_number() {
    let file = open(WORDS);
    let mut decisions = Preparation {
        excluded: vec![Exclusion::Rows { rows: vec![3] }],
        codings: vec![coding(
            &["V1"],
            &[("موافق", Some(2)), ("غير موافق", Some(1))],
        )],
        ..Default::default()
    };
    let data = prepare(&file, &decisions).unwrap();
    assert_eq!(values(&data, "C1"), [Some(2.0), Some(1.0), None]);
    // Once they are back, their answer needs one again.
    decisions.excluded.clear();
    let refused = error(prepare(&file, &decisions));
    assert_eq!(refused, ("answer_without_number".into(), "محايد".into()));
}

#[test]
fn joining_needs_units_with_both_people() {
    assert_eq!(error(families("Father")).0, "join_choices");
    assert_eq!(error(families("Nobody")).0, "join_none");
}

#[test]
fn a_result_of_joined_rows_says_so() {
    let data = families("Mother").unwrap();
    let Some(result) = analyse(&data, AnalysisKind::ItemTable, &["S1a"]) else {
        return;
    };
    let joined = result.preparation.joined.unwrap();
    assert_eq!(joined.unit, "family");
    assert_eq!(
        (joined.units, joined.left_out, joined.other_rows),
        (2, 2, 2)
    );
    assert_eq!(result.preparation.scores[0].name, "Care (Mother)");
    assert_eq!(result.preparation.reversed.len(), 1);
}

fn analyse(
    data: &Dataset,
    analysis: AnalysisKind,
    variables: &[&str],
) -> Option<DataAnalysisResult> {
    let Some(rscript) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        return None;
    };
    let request = DataAnalysisRequest {
        token: data.summary.token.clone(),
        analysis,
        outcome: None,
        group: None,
        variables: strings(variables),
        method: CorrelationMethod::Pearson,
        complete_rows: false,
        robust: false,
        ranks: false,
        scheffe: false,
        paired: false,
        categories: vec![],
        missing_codes: vec![],
        model: None,
        structure: None,
        theories: vec![],
        map: None,
        question: None,
        shake: None,
        further: Default::default(),
        matters: None,
        event: None,
        second: None,
        factoring: None,
        rating: None,
        more: Default::default(),
        leave_out: vec![],
        only: None,
        details: Default::default(),
    };
    Some(run_analysis(data, &request, &rscript).unwrap())
}

/// The rows of a table as "label: cells", rounded, without the headings.
fn rows(result: &DataAnalysisResult, table: &str) -> Vec<String> {
    let t = result.tables.iter().find(|t| t.id == table).unwrap();
    t.rows
        .iter()
        .map(|r| {
            let cells: Vec<String> = r
                .cells
                .iter()
                .map(|c| c.map_or("-".into(), |v| format!("{}", (v * 1e4).round() / 1e4)))
                .collect();
            format!("{}: {}", r.label.names.join("|"), cells.join(" "))
        })
        .collect()
}

#[test]
fn the_axis_table_counts_what_people_said_and_averages_what_it_means() {
    let file = open("q1,q2,q3\nنعم,لا,نعم\nنعم,لا,أحيانا\nأحيانا,نعم,\nلا,نعم,لا\n");
    let yes = [("نعم", Some(3)), ("أحيانا", Some(2)), ("لا", Some(1))];
    let decisions = Preparation {
        codings: vec![coding(&["V1", "V2", "V3"], &yes)],
        axes: vec![
            axis("S1", "الأول", &["C2", "C1"], &["C2"], 3),
            Axis {
                min_answered: 0.5,
                ..axis("S2", "الثاني", &["C1", "C3"], &[], 3)
            },
        ],
        ..Default::default()
    };
    let data = prepare(&file, &decisions).unwrap();
    let Some(result) = analyse(&data, AnalysisKind::ItemTable, &["S1", "S2"]) else {
        return;
    };
    let counts = &result.tables[0];
    let headings: Vec<String> = counts
        .columns
        .iter()
        .map(|c| format!("{} {}", c.key.split('|').next().unwrap(), c.names.join("|")))
        .collect();
    assert_eq!(
        headings,
        [
            "count نعم",
            "percent نعم",
            "count أحيانا",
            "percent أحيانا",
            "count لا",
            "percent لا"
        ]
    );
    // Two people said yes and two said no to q2, which is worded in reverse: 1, 1, 3, 3 turned
    // round is 3, 3, 1, 1.
    assert_eq!(
        rows(&result, "item_counts"),
        ["q2 (reversed): 2 50 0 0 2 50", "q1: 2 50 1 25 1 25"]
    );
    // n, mean, SD, relative weight, rank, level. Bands of three options: 1.67 and 2.33.
    assert_eq!(
        rows(&result, "item_scores"),
        [
            "q2 (reversed): 4 2 1.1547 66.6667 2 2",
            "q1: 4 2.25 0.9574 75 1 2"
        ]
    );
    // Scores: 3, 3, 1.5, 1 and 3, 2.5, 2, 1.
    assert_eq!(
        rows(&result, "axis_scores"),
        [
            "الأول: 4 2.125 1.0308 70.8333 1 2",
            "الثاني: 4 2.125 0.8539 70.8333 1 2"
        ]
    );
    let made = &result.preparation;
    assert_eq!((made.codings.len(), made.reversed.len()), (1, 1));
    assert_eq!((made.scores[1].partial, made.scores[1].unscored), (1, 0));
    assert_eq!(result.rows_used, 4);
}

#[test]
fn a_mean_on_the_edge_of_a_band_belongs_to_the_lower_level() {
    // Means of 1.8 and 1.9 on a scale of five: "very low" ends at 1.80.
    let mut text = "a,b\n".to_string();
    for i in 0..10 {
        text += &format!(
            "{},{}\n",
            if i < 8 { 2 } else { 1 },
            if i < 9 { 2 } else { 1 }
        );
    }
    let decisions = Preparation {
        axes: vec![axis("S1", "x", &["V1", "V2"], &[], 5)],
        ..Default::default()
    };
    let data = prepare(&open(&text), &decisions).unwrap();
    let Some(result) = analyse(&data, AnalysisKind::ItemTable, &["S1"]) else {
        return;
    };
    let levels: Vec<String> = rows(&result, "item_scores")
        .iter()
        .map(|r| r.split(' ').next_back().unwrap().to_string())
        .collect();
    assert_eq!(levels, ["1", "2"]);
}

#[test]
fn a_result_says_what_was_left_out_for_every_analysis() {
    let file = open("a,b\n5,4\n99,3\n1,2\n2,2\n3,5\n");
    let decisions = Preparation {
        missing: vec![
            MissingCode {
                column: "V1".into(),
                value: 99.0,
            },
            MissingCode {
                column: "V2".into(),
                value: 5.0,
            },
        ],
        ..Default::default()
    };
    let data = prepare(&file, &decisions).unwrap();
    let Some(result) = analyse(&data, AnalysisKind::Descriptives, &["V1"]) else {
        return;
    };
    let codes: Vec<_> = result
        .missing_codes
        .iter()
        .map(|m| (m.column.as_str(), m.value))
        .collect();
    assert_eq!(codes, [("a", 99.0)]);
}

/// Twenty-four people, ten items from 1 to 5, a name and a gender.
fn messy() -> DataCheck {
    let mut text = "الاسم,النوع,العمر".to_string();
    for i in 1..=10 {
        text += &format!(",س{i}");
    }
    text += "\n";
    for p in 0..24usize {
        let gender = ["أنثى", "ذكر"][p % 2];
        let gender = if p == 7 { "ذكــر " } else { gender };
        let gender = if p == 9 { "ذكر." } else { gender };
        let age = if p == 5 { 230 } else { 20 + p % 5 };
        text += &format!("شخص {p},{gender},{age}");
        for i in 0..10usize {
            let q = if p == 20 { 3 } else { p };
            let answer = match (p, i) {
                (11, _) => "4".to_string(),
                (13, 0..=3) => String::new(),
                (15, 2) => "55".into(),
                _ => (1 + (q * 7 + i * (q % 4 + 1)) % 5).to_string(),
            };
            text += &format!(",{answer}");
        }
        text += "\n";
        if p == 2 {
            text += ",,,,,,,,,,,,\n";
        }
    }
    check(&open(&text))
}

#[test]
fn the_check_names_the_rows_as_the_spreadsheet_does() {
    let found = messy();
    // One empty row stands after person 2, so person 11 is on row 11 + 2 + 1.
    let same: Vec<_> = (found.same_answer.iter())
        .map(|s| (s.row, s.answer.as_str()))
        .collect();
    assert_eq!(same, [(14, "4")]);
    let incomplete: Vec<_> = (found.incomplete.iter())
        .map(|r| (r.row, r.missing))
        .collect();
    assert_eq!(incomplete, [(16, 4)]);
    let odd: Vec<_> = (found.odd.iter())
        .map(|o| (o.column.as_str(), o.value, o.reason, o.rows.clone()))
        .collect();
    assert_eq!(
        odd,
        [
            ("V6", 55.0, "scale", vec![18]),
            ("V3", 230.0, "far", vec![8])
        ]
    );
    assert_eq!(found.items, 10);
    assert_eq!(found.spellings.len(), 1);
    assert_eq!(found.spellings[0].texts.len(), 3);
}

#[test]
fn a_common_code_does_not_hide_a_mistake_in_typing() {
    let mut text = "a1,a2,a3,a4,a5,a6\n".to_string();
    for p in 0..60usize {
        let answer = |i: usize| match (p, i) {
            (0..=11, 1 | 4) => 99,
            (30, 2) => 44,
            _ => 1 + (p * 7 + i * (p % 4 + 1)) % 5,
        };
        let row: Vec<_> = (0..6).map(|i| answer(i).to_string()).collect();
        text += &(row.join(",") + "\n");
    }
    let odd = |text: &str| -> Vec<(String, f64, &'static str)> {
        let found = check(&open(text)).odd.into_iter();
        found.map(|o| (o.column, o.value, o.reason)).collect()
    };
    let codes = [("V2".into(), 99.0, "code"), ("V5".into(), 99.0, "code")];
    assert_eq!(odd(&text)[..2], codes);
    assert_eq!(odd(&text)[2..], [("V3".into(), 44.0, "scale")]);
    assert_eq!(odd(&text.replace("44", "4")), codes);
}

#[test]
fn repeated_answers_are_found_in_spite_of_a_time_stamp() {
    let mut text = "time".to_string();
    for i in 1..=9 {
        text += &format!(",q{i}");
    }
    text += "\n";
    for p in 0..30usize {
        let q = if p == 21 { 4 } else { p };
        text += &format!("2026-01-01 10:{p}");
        for i in 0..9usize {
            text += &format!(",{}", 1 + (q / 5_usize.pow(i as u32 % 3) + i) % 5);
        }
        text += "\n";
    }
    let found = check(&open(&text));
    assert_eq!(found.repeated, [vec![6, 23]]);
    assert_eq!(found.compared_columns, 9);
}

/// Twelve people with a time, an address and three answers. Some more lines can follow.
fn sent(more: &str) -> Arc<Dataset> {
    let mut text = "الوقت,البريد,النوع,العمر,الرضا\n".to_string();
    for p in 0..12 {
        let gender = ["ذكر", "أنثى"][p % 2];
        let (age, answer) = (20 + p % 6, 1 + p % 5);
        text += &format!("2026-01-01 10:{p},p{p}@mail.com,{gender},{age},{answer}\n");
    }
    open(&(text + more))
}

#[test]
fn a_person_who_stands_twice_is_found() {
    let twice = |data: &Dataset| -> Vec<_> {
        let found = check(data).twice.into_iter();
        found.map(|t| (t.rows, t.mail)).collect()
    };
    assert_eq!(twice(&sent("")), []);
    // Copied as it is, and sent again with other answers.
    let copy = "2026-01-01 10:3,p3@mail.com,أنثى,23,4\n";
    let again = "2026-01-02 09:15,P5@Mail.com ,أنثى,25,2\n";
    let data = sent(&format!("{copy}{again}"));
    let mail = Some("V2".to_string());
    assert_eq!(
        twice(&data),
        [(vec![5, 14], None), (vec![7, 15], mail.clone())]
    );
    // Who was left out already is not named again.
    let out = Preparation {
        excluded: vec![Exclusion::Rows { rows: vec![14] }],
        ..Default::default()
    };
    assert_eq!(twice(&prepare(&data, &out).unwrap()), [(vec![7, 15], mail)]);
    // Equal answers of people whom nothing tells apart are usual.
    let short = "النوع,العمر\nذكر,25\n".to_string() + &"أنثى,25\n".repeat(12);
    assert_eq!(twice(&open(&short)), []);
}

#[test]
fn several_choices_in_one_cell_are_pointed_out() {
    let cells = [
        "فيديو, كتاب",
        "كتاب",
        "فيديو",
        "فيديو, كتاب, تطبيق",
        "تطبيق, كتاب",
    ];
    let mut text = "النوع,الوسائل,الرأي\n".to_string();
    for p in 0..15 {
        let gender = ["ذكر", "أنثى"][p % 2];
        text += &format!(
            "{gender},\"{}\",\"جيد، لكن رقم {p} أفضل، شكرًا {p}\"\n",
            cells[p % 5]
        );
    }
    let found = check(&open(&text));
    // A set of choices is no group.
    assert!(found.small_groups.iter().all(|g| g.column == "V1"));
    let found = found.several;
    let found: Vec<_> = (found.iter())
        .map(|s| (s.column.as_str(), s.example.as_str()))
        .collect();
    assert_eq!(found, [("V2", "تطبيق, كتاب")]);
}

#[test]
fn rows_under_the_table_are_named_until_they_are_left_out() {
    let data = sent("المجموع,,,300,40\n");
    assert_eq!(check(&data).below, [14]);
    let out = Preparation {
        excluded: vec![Exclusion::Rows { rows: vec![14] }],
        ..Default::default()
    };
    assert!(check(&prepare(&data, &out).unwrap()).below.is_empty());
}

#[test]
fn a_clean_file_raises_no_alarm() {
    let sample = include_bytes!("../../../resources/sample/questionnaire_ar.csv");
    let data = thesis_studio_core::dataset::load_built_in_csv("sample", sample).unwrap();
    let found = check(&data);
    let codes: Vec<_> = found.odd.iter().map(|o| (&*o.column, o.value)).collect();
    assert_eq!(codes, [("V2", 99.0)]);
    assert_eq!(found.items, 13);
    assert!(found.spellings.is_empty() && found.small_groups.is_empty());
    assert!(found.incomplete.is_empty() && found.repeated.is_empty());
    assert!(found.several.is_empty() && found.twice.is_empty());
    assert!(found.below.is_empty() && found.hidden.is_empty());
}

#[test]
fn trying_a_preparation_leaves_the_open_data_as_they_are() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("data.csv");
    std::fs::write(&path, "a,b\n1,5\n2,4\n3,3\n").unwrap();
    let svc = thesis_studio_core::AppService::open_in_memory(None).unwrap();
    let open = svc
        .open_dataset(path.to_str().unwrap(), None, None, None)
        .unwrap();
    let wanted = Preparation {
        axes: vec![axis("S1", "المجموع", &["V1", "V2"], &["V2"], 5)],
        ..Default::default()
    };
    let tried = svc.try_preparation(&open.token, &wanted).unwrap();
    assert!(tried.columns.iter().any(|c| c.key == "S1"));
    // The token still names the open data, and preparing them works as before.
    let prepared = svc.prepare_dataset(&open.token, &wanted).unwrap();
    assert_eq!(prepared.columns.len(), tried.columns.len());
    assert_eq!(
        error(svc.try_preparation(&open.token, &wanted)).0,
        "file_changed"
    );
}

#[test]
fn the_item_that_runs_against_its_axis_is_pointed_out_before_anything_changes() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("data.csv");
    let row = |p: i32| {
        let level = p % 5 + 1;
        format!("{level},{},{},{}\n", (level + p % 2).min(5), 6 - level, 9)
    };
    let text: String = (0..30).map(row).collect();
    std::fs::write(&path, format!("a,b,c,d\n{text}")).unwrap();
    let svc = thesis_studio_core::AppService::open_in_memory(None).unwrap();
    let open = svc
        .open_dataset(path.to_str().unwrap(), None, None, None)
        .unwrap();
    let wanted = Preparation {
        axes: vec![
            axis("S1", "الأول", &["V1", "V2", "V3"], &[], 5),
            axis("S2", "الثاني", &["V1", "V2"], &[], 5),
        ],
        ..Default::default()
    };
    let found = svc.item_directions(&open.token, &wanted).unwrap();
    // Two items say nothing about which of them is the one that was turned round.
    assert_eq!(
        found.into_iter().collect::<Vec<_>>(),
        [("S1".to_string(), strings(&["V3"]))]
    );
    // The data that are open have no axis from that.
    assert!(svc.prepare_dataset(&open.token, &wanted).is_ok());
}
