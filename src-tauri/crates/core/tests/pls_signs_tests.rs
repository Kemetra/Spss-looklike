//! The sign of an axis in PLS-SEM is arbitrary, and each repeated sample settles it again. How it does so decides the
//! errors of weak arrows (docs/plans/2026-12-25-pls-sem.md). Skipped without R.

use serde_json::{json, Value};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

/// Made-up numbers that spread like a bell around zero.
fn bells(mut seed: u32) -> impl FnMut() -> f64 {
    let mut one = move || {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(seed >> 8) / f64::from(1u32 << 24)
    };
    move || (0..12).map(|_| one()).sum::<f64>() - 6.0
}

/// 150 people and three axes with three items each, which go along with their axis by `loads`. The first axis leads to
/// the third one, and the second by `arrow`. `turned`: these items are asked the other way round. The last column splits
/// the people in two groups.
fn people(start: u32, loads: [f64; 3], arrow: f64, turned: &[usize]) -> Dataset {
    let mut bell = bells(start);
    let mut text = String::from("a1,a2,a3,b1,b2,b3,c1,c2,c3,group\n");
    for i in 0..150 {
        let a = bell();
        let b = 0.3 * a + 0.91_f64.sqrt() * bell();
        let c = 0.6 * a + arrow * b + 0.8 * bell();
        let mut place = 0;
        for axis in [a, b, c] {
            for load in loads {
                place += 1;
                let answer = load * axis + (1.0 - load * load).sqrt() * bell();
                text += &format!(
                    "{},",
                    if turned.contains(&place) {
                        -answer
                    } else {
                        answer
                    }
                );
            }
        }
        text += &format!("{}\n", i % 2 + 1);
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn run(data: &Dataset, change: impl Fn(&mut Value)) -> Option<DataAnalysisResult> {
    let Some(r) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return None;
    };
    let axis = |name: &str, first: u8| {
        let items: Vec<String> = (first..first + 3).map(|i| format!("V{i}")).collect();
        json!({"name": name, "items": items})
    };
    let mut request = json!({
        "token": data.summary.token, "analysis": "pls", "variables": [],
        "structure": {"constructs": [axis("A", 1), axis("B", 4), axis("C", 7)], "paths": [[0, 2], [1, 2]]},
    });
    change(&mut request);
    let request: DataAnalysisRequest = serde_json::from_value(request).unwrap();
    Some(run_analysis(data, &request, &r).unwrap())
}

/// Every number of these columns, wherever they stand. Left out: how well the items of an axis hang together, which
/// depends on the way in which they are asked, and the slopes at the two ends of a moderator, which change places when
/// its axis runs the other way.
fn numbers(result: &DataAnalysisResult, columns: &[&str]) -> Vec<(String, f64)> {
    let mut found = Vec::new();
    // What the model says of a hidden person is an average over ten divisions, so each of them has to turn an axis alike.
    let given = (result.printout.iter()).filter(|t| t.id == "pls_predict_axes_given");
    let others =
        (result.tables.iter()).filter(|t| !t.id.starts_with("pls_quality") && t.id != "pls_slopes");
    for t in others.chain(given) {
        for (at, column) in t.columns.iter().enumerate() {
            if t.id != "pls_predict_axes_given" && !columns.contains(&column.key.as_str()) {
                continue;
            }
            let subject = t.subject.as_ref().map_or("", |s| s.key.as_str());
            for row in &t.rows {
                if let Some(x) = row.cells[at] {
                    let name = format!("{} {subject} {} {}", t.id, row.label.key, column.key);
                    found.push((name, x));
                }
            }
        }
    }
    found
}

/// The size of an arrow, its error and its P.
fn of_arrow(result: &DataAnalysisResult, arrow: &str) -> Vec<f64> {
    let t = result.tables.iter().find(|t| t.id == "pls_paths").unwrap();
    let row = t.rows.iter().find(|r| r.label.key == arrow).unwrap();
    ["b", "boot_se", "p"]
        .iter()
        .map(|key| row.cells[t.columns.iter().position(|c| c.key == *key).unwrap()].unwrap())
        .collect()
}

/// In this file the weak arrow from B to C is not there. Samples that were turned to agree with the weights of the whole
/// file gave it an error of .102 and P = .040. plspm 0.5.2 has a rule of its own, the sign of most loadings, and gives
/// the same 5,000 samples an error of .198. Samples that nobody turns give .232.
#[test]
fn a_weak_arrow_is_not_kept_on_one_side_of_zero() {
    let Some(result) = run(&people(28, [0.6, 0.5, 0.4], 0.0, &[]), |_| {}) else {
        return;
    };
    let of = |column: &str| -> Vec<f64> {
        let t = result.tables.iter().find(|t| t.id == "pls_paths").unwrap();
        let at = t.columns.iter().position(|c| c.key == column).unwrap();
        t.rows.iter().map(|r| r.cells[at].unwrap()).collect()
    };
    let (b, error, p) = (of("b"), of("boot_se"), of("p"));
    assert!(
        (b[0] - 0.311_735).abs() < 1e-5 && (b[1] - 0.210_209).abs() < 1e-5,
        "{b:?}"
    );
    assert!((error[0] - 0.0767).abs() < 0.004, "{error:?}");
    assert!((error[1] - 0.232).abs() < 0.01, "{error:?}");
    assert!(p[0] < 0.001 && p[1] > 0.2, "{p:?}");
}

/// The interval of a number holds the number itself. It would lie on the other side of zero if the samples were turned
/// against the whole file.
fn on_the_same_side(result: &DataAnalysisResult) {
    for t in &result.tables {
        let of = |column: &str| t.columns.iter().position(|c| c.key == column);
        let (Some(b), Some(low), Some(high)) = (of("b"), of("boot_low"), of("boot_high")) else {
            continue;
        };
        for row in &t.rows {
            if let (Some(b), Some(low), Some(high)) =
                (row.cells[b], row.cells[low], row.cells[high])
            {
                assert!(
                    low <= b + 1e-9 && b <= high + 1e-9,
                    "{} {}: {low} {b} {high}",
                    t.id,
                    row.label.key
                );
            }
        }
    }
}

/// The items of an axis turn each other until they agree. Where one item carries nearly the whole axis (.93, the others
/// -.03 and -.12), the others can turn that one. The axis still has to run as it does in the whole file.
#[test]
fn an_axis_never_runs_against_the_whole_file() {
    let Some(result) = run(&people(14, [0.4, 0.3, 0.3], 0.0, &[]), |_| {}) else {
        return;
    };
    let t = (result.tables.iter())
        .find(|t| t.id == "pls_loadings" && t.subject.as_ref().unwrap().key == "L2")
        .unwrap();
    let of = |column: &str| -> f64 {
        let at = t.columns.iter().position(|c| c.key == column).unwrap();
        t.rows[2].cells[at].unwrap()
    };
    let (loading, high) = (of("loading"), of("boot_high"));
    assert!((loading - 0.925).abs() < 0.001, "{loading}");
    assert!(high > loading, "{loading}, but its interval ends at {high}");
}

/// Items that make up an axis need not go together, and one can work against the others. What they do in the whole file
/// says which way each of them runs. The first arrow, of .77, is as clear here as with the same items asked in one
/// direction. In the second file two items that work against each other go together a little by chance, and must not be
/// put on one side for that.
#[test]
fn items_that_work_against_each_other_keep_their_axis() {
    for (start, by, rest, at_least, at_most) in [
        (4_u32, [0.5, -0.5], 0.5, 0.7, 0.06),
        (37, [0.3, -0.2], 0.6, 0.4, 0.09),
    ] {
        let mut bell = bells(start);
        let mut text = String::from("a1,a2,a3,b1,b2,b3,c1,c2,c3\n");
        for _ in 0..150 {
            let a = [bell(), bell(), bell()];
            let b = [bell(), bell(), bell()];
            let c = by[0] * a[0] + by[1] * a[1] + rest * bell();
            let c = [c + 0.4 * bell(), c + 0.4 * bell(), c + 0.4 * bell()];
            let cells: Vec<String> = [a, b, c].concat().iter().map(f64::to_string).collect();
            text += &format!("{}\n", cells.join(","));
        }
        let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
        let Some(result) = run(&data, |r| {
            for i in 0..2 {
                r["structure"]["constructs"][i]["formative"] = json!(true);
            }
        }) else {
            return;
        };
        on_the_same_side(&result);
        let arrow = of_arrow(&result, "L1|L3");
        assert!(
            arrow[0].abs() > at_least && arrow[1] < at_most && arrow[2] < 1e-6,
            "{start}: {arrow:?}"
        );
    }
}

/// An axis whose items fall into two parts that have nothing to do with each other, as in many a scale: six questions,
/// three about each part. In this file the two parts go against each other by chance (-.10), so the items cannot say
/// among themselves which way the axis runs. All of them go along with it, and its arrow is as clear as an arrow can be.
/// Sides from the first principal component of the items gave it an error of .4 instead of .05.
#[test]
fn an_axis_of_two_parts_keeps_its_arrow() {
    let mut bell = bells(1);
    let mut text = String::from("a1,a2,a3,a4,a5,a6,b1,b2,b3,c1,c2,c3,group\n");
    for i in 0..150 {
        let (part, other, b) = (bell(), bell(), bell());
        let c = 0.45 * part + 0.45 * other + 0.3 * b + 0.7 * bell();
        for axis in [part, other, b, c] {
            for _ in 0..3 {
                text += &format!("{},", 0.8 * axis + 0.6 * bell());
            }
        }
        text += &format!("{}\n", i % 2 + 1);
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let axis = |name: &str, items: &[usize]| {
        let items: Vec<String> = items.iter().map(|i| format!("V{i}")).collect();
        json!({"name": name, "items": items})
    };
    let (b, c) = (axis("B", &[7, 8, 9]), axis("C", &[10, 11, 12]));
    let models = [
        (
            "six items",
            json!({"constructs": [axis("A", &[1, 2, 3, 4, 5, 6]), b, c], "paths": [[0, 2], [1, 2]]}),
        ),
        (
            "one item of each part",
            json!({"constructs": [axis("A", &[1, 4]), b, c], "paths": [[0, 2], [1, 2]]}),
        ),
        (
            "an axis made of two axes",
            json!({
                "constructs": [
                    axis("A1", &[1, 2, 3]), axis("A2", &[4, 5, 6]), c, b,
                    {"name": "A", "items": [], "parts": [0, 1]},
                ],
                "paths": [[4, 2], [3, 2]],
            }),
        ),
    ];
    for (name, structure) in models {
        let made = structure["constructs"].as_array().unwrap().len() == 5;
        let Some(result) = run(&data, |r| {
            r["structure"] = structure.clone();
            if !made {
                r["group"] = json!("V13");
            }
        }) else {
            return;
        };
        on_the_same_side(&result);
        let arrow = |table: &str, column: &str| -> f64 {
            let t = result.tables.iter().find(|t| t.id == table).unwrap();
            let at = t.columns.iter().position(|c| c.key == column).unwrap();
            let from = if made { "L5|" } else { "L1|" };
            let row = t.rows.iter().find(|r| r.label.key.starts_with(from));
            row.unwrap().cells[at].unwrap()
        };
        assert!(arrow("pls_paths", "b") > 0.45, "{name}");
        let error = arrow("pls_paths", "boot_se");
        assert!(error < 0.08, "{name}: {error}");
        if !made {
            for group in ["V13=1", "V13=2"] {
                let b = arrow("pls_group_paths", group);
                assert!(b > 0.3, "{name}, {group}: {b}");
            }
        }
    }
}

/// Two items that ask about parts of an axis which have nothing to do with each other. In this file they go against each
/// other a little (-.07). Two items cannot say which of them is on the wrong side, so neither changes: the arrow of .46
/// would get an error of .23 instead of .05.
#[test]
fn two_items_that_disagree_keep_their_axis() {
    let mut bell = bells(3);
    let mut text = String::from("a1,a2,b1,b2,b3,c1,c2,c3\n");
    for _ in 0..150 {
        let (part, other, b) = (bell(), bell(), bell());
        let c = 0.6 * part + 0.3 * other + 0.3 * b + 0.7 * bell();
        let cells: Vec<String> = [part, other, b, b, b, c, c, c]
            .iter()
            .map(|axis| (0.8 * axis + 0.6 * bell()).to_string())
            .collect();
        text += &format!("{}\n", cells.join(","));
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let Some(result) = run(&data, |r| {
        r["structure"]["constructs"] = json!([
            {"name": "A", "items": ["V1", "V2"]},
            {"name": "B", "items": ["V3", "V4", "V5"]},
            {"name": "C", "items": ["V6", "V7", "V8"]},
        ]);
    }) else {
        return;
    };
    let arrow = of_arrow(&result, "L1|L3");
    assert!((arrow[0] - 0.463).abs() < 0.001, "{arrow:?}");
    assert!(arrow[1] < 0.07, "{arrow:?}");
}

/// Three items about three things that have nothing to do with each other. All three go along with the axis (.30, .59 and
/// .67), and against each other by chance (-.05 to -.07). If the third item changed sides for that, the loadings would nearly
/// cancel out, and the arrow of .52 would get an error of .34 instead of .04.
#[test]
fn three_items_that_disagree_keep_their_axis() {
    let mut bell = bells(22);
    let mut text = String::from("a1,a2,a3,b1,b2,b3,c1,c2,c3\n");
    for _ in 0..150 {
        let (a, b) = ([bell(), bell(), bell()], bell());
        let c = 0.4 * (a[0] + a[1] + a[2]) + 0.3 * b + 0.6 * bell();
        let cells: Vec<String> = [a[0], a[1], a[2], b, b, b, c, c, c]
            .iter()
            .map(|axis| (0.8 * axis + 0.6 * bell()).to_string())
            .collect();
        text += &format!("{}\n", cells.join(","));
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let Some(result) = run(&data, |_| {}) else {
        return;
    };
    let arrow = of_arrow(&result, "L1|L3");
    assert!((arrow[0] - 0.520).abs() < 0.001, "{arrow:?}");
    assert!(arrow[1] < 0.06, "{arrow:?}");
}

/// Two weak axes make up a third one, whose arrow of .33 is not there. The first step of each sample finds the scores of
/// the two. If only that step still turned them to agree with the whole file, the error would be .07 and P = 3e-6.
#[test]
fn the_parts_of_an_axis_are_not_turned_either() {
    let mut bell = bells(15);
    let mut text = String::from("a1,a2,a3,b1,b2,b3,c1,c2,c3\n");
    for _ in 0..150 {
        let a = bell();
        let b = 0.5 * a + 0.75_f64.sqrt() * bell();
        let c = bell();
        let mut cells = Vec::new();
        for axis in [a, b, c] {
            for load in [0.6_f64, 0.5, 0.4] {
                cells.push((load * axis + (1.0 - load * load).sqrt() * bell()).to_string());
            }
        }
        text += &format!("{}\n", cells.join(","));
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let Some(result) = run(&data, |r| {
        let all = r["structure"]["constructs"].as_array_mut().unwrap();
        all.push(json!({"name": "D", "items": [], "parts": [0, 1]}));
        r["structure"]["paths"] = json!([[3, 2]]);
    }) else {
        return;
    };
    let arrow = of_arrow(&result, "L4|L3");
    assert!((arrow[0] - 0.332).abs() < 0.001, "{arrow:?}");
    assert!((arrow[1] - 0.341).abs() < 0.02, "{arrow:?}");
}

/// An axis whose first item carries the arrow (loading .98), while the other four go together among themselves (.11 to
/// .39). The arrow of .49 is there. A sample must not be turned by what most of the items do: that gave the arrow an error
/// of .32 instead of .11, and P = .12.
#[test]
fn an_axis_led_by_one_item_keeps_its_arrow() {
    let mut bell = bells(35);
    let mut text = String::from("a1,a2,a3,a4,a5,b1,b2,b3,c1,c2,c3\n");
    for _ in 0..150 {
        let lead = bell();
        let others = 0.2 * lead + 0.96_f64.sqrt() * bell();
        let b = bell();
        let c = 0.5 * lead + 0.3 * b + 0.8 * bell();
        let mut cells = vec![0.85 * lead + (1.0 - 0.85_f64 * 0.85).sqrt() * bell()];
        for (axis, load, times) in [(others, 0.7_f64, 4), (b, 0.8, 3), (c, 0.8, 3)] {
            for _ in 0..times {
                cells.push(load * axis + (1.0 - load * load).sqrt() * bell());
            }
        }
        let cells: Vec<String> = cells.iter().map(f64::to_string).collect();
        text += &format!("{}\n", cells.join(","));
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let Some(result) = run(&data, |r| {
        r["structure"]["constructs"] = json!([
            {"name": "A", "items": ["V1", "V2", "V3", "V4", "V5"]},
            {"name": "B", "items": ["V6", "V7", "V8"]},
            {"name": "C", "items": ["V9", "V10", "V11"]},
        ]);
    }) else {
        return;
    };
    let arrow = of_arrow(&result, "L1|L3");
    assert!((arrow[0] - 0.489).abs() < 0.001, "{arrow:?}");
    assert!(arrow[1] < 0.15 && arrow[2] < 0.001, "{arrow:?}");
}

/// With 20 people and weak items PLS can end in more than one solution, and which one depends on where it begins. Samples
/// that begin on the sides that the items settled here find another one than the whole file. The second arrow, of .49, then
/// lies above its whole interval. So such samples begin where the whole file is found again.
#[test]
fn the_samples_can_find_what_the_whole_file_found() {
    let mut bell = bells(2220);
    let mut text = String::from("a1,a2,a3,a4,b1,b2,b3,b4,c1,c2,c3,c4\n");
    for _ in 0..20 {
        let (a, b, c) = (bell(), bell(), bell());
        let b = 0.3 * a + 0.95 * b;
        let c = 0.4 * a + 0.4 * b + 0.8 * c;
        let mut cells = Vec::new();
        for axis in [a, b, c] {
            for load in [0.6_f64, 0.5, 0.4, 0.3] {
                cells.push((load * axis + (1.0 - load * load).sqrt() * bell()).to_string());
            }
        }
        text += &format!("{}\n", cells.join(","));
    }
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let Some(result) = run(&data, |r| {
        r["structure"]["constructs"] = json!([
            {"name": "A", "items": ["V1", "V2", "V3", "V4"]},
            {"name": "B", "items": ["V5", "V6", "V7", "V8"]},
            {"name": "C", "items": ["V9", "V10", "V11", "V12"]},
        ]);
    }) else {
        return;
    };
    let arrow = of_arrow(&result, "L2|L3");
    assert!((arrow[0] - 0.49).abs() < 0.01, "{arrow:?}");
    on_the_same_side(&result);
}

/// In this file even the sides of the loadings lead to another solution than that of the whole file. Samples that begin
/// there put the last arrow, of -.50, below its whole interval. So they begin as the whole file did.
#[test]
fn the_samples_can_begin_as_the_whole_file_did() {
    let people = [
        "4,1,3,4,3,3,2,4,2,2,4",
        "2,3,4,4,4,5,5,3,1,2,3",
        "5,4,4,1,4,5,1,3,4,4,3",
        "3,1,4,3,3,5,3,3,3,2,4",
        "2,3,4,4,3,4,3,3,3,4,2",
        "4,4,3,3,4,4,2,2,3,2,5",
        "4,3,2,4,3,2,3,3,4,5,5",
        "2,5,4,1,4,4,3,3,2,3,5",
        "4,1,3,3,3,4,2,4,3,1,3",
        "3,3,2,5,2,3,3,3,5,3,4",
        "2,1,3,4,3,2,3,2,2,3,3",
        "5,4,3,2,4,3,4,2,3,4,2",
        "2,5,3,2,2,1,3,1,5,4,3",
        "3,1,4,3,1,2,2,4,3,5,1",
        "3,3,4,3,1,1,2,3,4,4,1",
        "2,5,2,3,1,2,2,3,3,3,3",
        "4,3,2,3,4,3,3,4,3,1,3",
        "4,2,4,2,4,3,2,3,4,4,4",
        "5,4,1,5,1,3,2,4,1,4,5",
        "3,2,5,5,4,2,4,1,2,3,4",
    ];
    let text = format!("a,b,c,d,e,f,g,h,i,j,k\n{}\n", people.join("\n"));
    let data = load_built_in_csv("data.csv", text.as_bytes()).unwrap();
    let Some(result) = run(&data, |r| {
        r["structure"] = json!({
            "constructs": [
                {"name": "A", "items": ["V1", "V2", "V3"]},
                {"name": "B", "items": ["V4"], "formative": true},
                {"name": "C", "items": ["V5", "V6", "V7", "V8"], "formative": true},
                {"name": "D", "items": ["V9", "V10", "V11"]},
            ],
            "paths": [[0, 1], [1, 2], [2, 3]],
        });
        r["details"] = json!({"factorScheme": true});
    }) else {
        return;
    };
    let arrow = of_arrow(&result, "L3|L4");
    assert!((arrow[0] + 0.5).abs() < 0.01, "{arrow:?}");
    on_the_same_side(&result);
}

/// Whether a question asks for ease or for trouble is no property of the people. So with some items asked the other way
/// round every error stays the same, in both kinds of axis, in both steps and in each group.
#[test]
fn items_asked_the_other_way_round_change_no_error() {
    let as_asked = people(36, [0.95, 0.35, 0.3], 0.6, &[]);
    // The two weaker items of each axis, so its loadings add up to about zero: now a little above it, now below.
    let turned = people(36, [0.95, 0.35, 0.3], 0.6, &[2, 3, 5, 6, 8, 9]);
    type Change = fn(&mut Value);
    let models: [(&str, Change); 4] = [
        ("groups", |r| r["group"] = json!("V10")),
        ("made up of their items", |r| {
            for i in 0..2 {
                r["structure"]["constructs"][i]["formative"] = json!(true);
            }
        }),
        ("an interaction", |r| {
            r["structure"]["moderations"] = json!([[0, 1, 2]]);
        }),
        ("an axis made of axes", |r| {
            let all = r["structure"]["constructs"].as_array_mut().unwrap();
            all.push(json!({"name": "D", "items": [], "parts": [0, 1]}));
            r["structure"]["paths"] = json!([[3, 2]]);
        }),
    ];
    let columns = [
        "b",
        "boot_se",
        "p",
        "f2",
        "difference",
        "same_weights",
        "limit",
        "same_p",
        "spread_p",
        "rmse",
        "q2_predict",
        "high_95",
    ];
    for (name, change) in models {
        let Some(one) = run(&as_asked, change) else {
            return;
        };
        let other = run(&turned, change).unwrap();
        on_the_same_side(&one);
        on_the_same_side(&other);
        let (one, other) = (numbers(&one, &columns), numbers(&other, &columns));
        assert!(one.len() > 60, "{name}: {}", one.len());
        assert_eq!(one.len(), other.len(), "{name}");
        for ((place, a), (_, b)) in one.iter().zip(&other) {
            assert!(
                (a.abs() - b.abs()).abs() < 1e-6,
                "{name}, {place}: {a} and {b}"
            );
        }
    }
}
