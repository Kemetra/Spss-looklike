//! One look at a column before an analysis: the counts of the data as they are prepared today, and numbers
//! that are the same as those of R.

use serde_json::json;
use std::fs;
use std::sync::Arc;
use std::time::Instant;
use tempfile::tempdir;
use thesis_studio_core::column_look::{look, Answer, OneColumn, Pair};
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, ResultTable};
use thesis_studio_core::dataset::{load_built_in_csv, load_table_file, Dataset};
use thesis_studio_core::number_checks::sample_questionnaire;
use thesis_studio_core::prepare::prepare;
use thesis_studio_core::runtime::find_rscript_executable;

fn open(text: &str) -> Arc<Dataset> {
    let dir = tempdir().unwrap();
    let path = dir.path().join("data.csv");
    fs::write(&path, text).unwrap();
    Arc::new(load_table_file(&path, None, None, None).unwrap())
}

fn one(data: &Dataset, key: &str) -> OneColumn {
    look(data, &[key.to_string()]).unwrap().columns.remove(0)
}

fn pair(data: &Dataset, first: &str, second: &str) -> Pair {
    let keys = [first.to_string(), second.to_string()];
    look(data, &keys).unwrap().pair.unwrap()
}

fn table(rows: impl Iterator<Item = String>, heads: &str) -> Arc<Dataset> {
    let rows: Vec<String> = rows.collect();
    open(&format!("{heads}\n{}\n", rows.join("\n")))
}

/// Every number of the look is the one that R gives in "descriptives", on data with people left out, a code
/// for "no answer", a turned item inside an axis, and a column of weights in the file.
#[test]
fn its_numbers_are_those_of_r() {
    let Some(r) = find_rscript_executable(None) else {
        return;
    };
    let base = Arc::new(load_built_in_csv("s.csv", sample_questionnaire("ar").1).unwrap());
    let numeric = base.summary.columns.iter().filter(|c| c.low.is_some());
    let items: Vec<String> = (numeric.clone())
        .filter(|c| c.high == Some(5.0))
        .map(|c| c.key.clone())
        .take(4)
        .collect();
    assert_eq!(items.len(), 4);
    let of_five = json!({"missing": [{"column": items[0], "value": 5.0}],
        "excluded": [{"type": "rows", "rows": [3, 4, 9]}], "codings": [],
        "mends": [{"type": "same", "column": "V3", "texts": ["الأول", "الثاني"], "to": "البداية", "grouped": true}],
        "axes": [{"key": "S1", "name": "محور", "items": items, "reversed": [items[1]], "min": 1, "max": 5, "minAnswered": 0.5}]});
    let mut data = prepare(&base, &serde_json::from_value(of_five).unwrap()).unwrap();
    data.summary.weighted_by = Some("وزن".into());

    let keys: Vec<String> = (data.summary.columns.iter())
        .filter(|c| c.low.is_some())
        .map(|c| c.key.clone())
        .collect();
    let mut asked = keys.clone();
    asked.push("V3".into());
    let request =
        json!({"token": data.summary.token, "analysis": "descriptives", "variables": asked});
    let request: DataAnalysisRequest = serde_json::from_value(request).unwrap();
    let result = run_analysis(&data, &request, &r).unwrap();
    let table = result.tables.iter().find(|t| t.id == "descriptives");
    let table = table.unwrap();
    assert_eq!(table.rows.len(), keys.len());
    let mut compared = 0;
    for (row, key) in table.rows.iter().zip(&keys) {
        let seen = one(&data, key);
        let n = seen.numbers.unwrap();
        for (name, value) in [
            ("n", seen.answered as f64),
            ("missing", seen.missing as f64),
            ("mean", n.mean),
            ("sd", n.sd.unwrap()),
            ("min", n.min),
            ("q1", n.q1),
            ("median", n.median),
            ("q3", n.q3),
            ("max", n.max),
        ] {
            let place = table.columns.iter().position(|c| c.key == name).unwrap();
            let of_r = row.cells[place].unwrap();
            let gap = (value - of_r).abs();
            assert!(
                gap <= 1e-13 * of_r.abs().max(1.0),
                "{key} {name}: {value} {of_r}"
            );
            compared += 1;
        }
    }
    assert!(compared >= 9 * 6, "{compared}");
    // The answers that the person joined are one bar, as they are one row of R's table.
    let counted = |t: &&ResultTable| {
        t.id == "frequencies" && t.subject.as_ref().is_some_and(|s| s.key == "V3")
    };
    let of_r = result.tables.iter().find(counted).unwrap();
    let level = one(&data, "V3");
    assert!(level.answers.iter().any(|a| a.text == "البداية"));
    for (answer, row) in level.answers.iter().zip(&of_r.rows) {
        assert_eq!(answer.text, row.label.names[0]);
        assert_eq!(Some(answer.count as f64), row.cells[0]);
    }
    let whole = look(&data, &keys[..1]).unwrap();
    assert_eq!((whole.people, whole.left_out), (base.summary.rows - 3, 3));
}

#[test]
fn the_bars_hold_everyone_once() {
    // Whole numbers have a bar for each step, and the ends of a scale stay inside it.
    let ages = table((0..200).map(|i| format!("{}", 18 + (i * 7) % 43)), "age");
    let steps = one(&ages, "V1").steps.unwrap();
    assert!(steps.whole && steps.step == 5.0, "{steps:?}");
    assert_eq!((steps.start, steps.bars.len()), (15.0, 10));
    let by_hand = |from: usize| {
        (0..200)
            .filter(|i| (18 + (i * 7) % 43) / 5 * 5 == from)
            .count()
    };
    assert_eq!(steps.bars[1], by_hand(20));
    assert_eq!(steps.bars.iter().sum::<usize>(), 200);

    let means = table(
        (0..101).map(|i| format!("{}", 1.0 + 0.04 * i as f64)),
        "mean",
    );
    let steps = one(&means, "V1").steps.unwrap();
    assert_eq!((steps.start, steps.whole), (1.0, false));
    // 5 is the end of the scale, so there is no bar after it.
    assert!((steps.start + steps.step * steps.bars.len() as f64 - 5.0).abs() < 1e-9);
    assert_eq!(steps.bars.iter().sum::<usize>(), 101);

    // Tenths: 3.3 begins its own bar, although 3.3 / 0.1 is a little less than 33.
    let tenths = table(
        (0..40).map(|i| format!("{:.1}", 3.0 + 0.1 * (i % 10) as f64)),
        "t",
    );
    let steps = one(&tenths, "V1").steps.unwrap();
    assert_eq!(steps.bars.iter().sum::<usize>(), 40);
    let same = table((0..9).map(|_| "2.5".into()), "same");
    assert_eq!(one(&same, "V1").steps.unwrap().bars, [9]);
}

#[test]
fn answers_come_in_their_order_with_their_counts() {
    let words = ["أبدًا", "أحيانًا", "دائمًا"];
    let data = table(
        (0..30).map(|i| format!("{},{}", 1 + i % 5, words[i % 3])),
        "item,often",
    );
    let item = one(&data, "V1");
    let counts: Vec<(&str, usize)> = item
        .answers
        .iter()
        .map(|a| (a.text.as_str(), a.count))
        .collect();
    assert_eq!(counts, [("1", 6), ("2", 6), ("3", 6), ("4", 6), ("5", 6)]);
    assert!(item.steps.is_none() && item.numbers.is_some());
    let often = one(&data, "V2");
    assert_eq!(
        often.answers[0],
        Answer {
            text: words[0].into(),
            count: 10
        }
    );
    assert!(often.numbers.is_none() && often.others.is_none());
}

/// What a person wrote in own words is never listed: only answers that repeat are told.
#[test]
fn words_that_one_person_wrote_are_not_told() {
    let own = |i: usize| match i {
        0..=11 => "نعم".to_string(),
        12..=19 => "لا".to_string(),
        _ => format!("سبب خاص رقم {i}"),
    };
    let data = table(
        (0..26).map(|i| format!("{},{},{i}", own(i), i % 2)),
        "why,g,id",
    );
    let why = one(&data, "V1");
    let others = why.others.unwrap();
    assert_eq!((others.answers, others.people), (6, 6));
    assert_eq!(why.answers.len(), 2);
    for keys in [["V1", "V2"], ["V2", "V1"], ["V1", "V3"], ["V3", "V1"]] {
        let keys = keys.map(String::from);
        let told = serde_json::to_string(&look(&data, &keys).unwrap()).unwrap();
        assert!(!told.contains("سبب"), "{told}");
    }
    let Pair::Answers {
        keys, others, rows, ..
    } = pair(&data, "V2", "V1")
    else {
        panic!()
    };
    assert_eq!((keys.len(), others), (2, true));
    assert_eq!(rows[0].counts, [4, 6, 3]);
    let all_own = table((0..9).map(|i| format!("كلام {i},{i}")), "note,n");
    let note = one(&all_own, "V1");
    assert!(note.answers.is_empty());
    assert!(matches!(pair(&all_own, "V1", "V2"), Pair::None { column } if column == "V1"));
}

#[test]
fn two_columns_stand_side_by_side() {
    let rows = (0..100).map(|i| {
        let city = match i {
            0..=2 => "أسوان",
            i if i % 2 == 0 => "القاهرة",
            _ => "طنطا",
        };
        let age = if i == 50 {
            String::new()
        } else {
            format!("{}", 20 + i % 37)
        };
        format!("{city},{age},{}", 1.0 + (i % 23) as f64 / 7.0)
    });
    let data = table(rows, "city,age,score");
    // Three people in one city are too few for a box, whichever column is chosen first.
    for (first, second, place) in [("V1", "V2", 0), ("V2", "V1", 1)] {
        let Pair::Boxes {
            people,
            by,
            groups,
            small,
        } = pair(&data, first, second)
        else {
            panic!()
        };
        assert_eq!((people, by), (99, place));
        assert_eq!((small.groups, small.people, groups.len()), (1, 3, 2));
        assert_eq!(groups.iter().map(|g| g.people).sum::<usize>(), 96);
        assert!(groups.iter().all(|g| g.numbers.is_some()));
    }
    let Pair::Cloud {
        people,
        cells,
        gathered,
        along,
    } = pair(&data, "V2", "V3")
    else {
        panic!()
    };
    assert_eq!((people, gathered), (99, false));
    assert_eq!(cells.iter().map(|c| c.n).sum::<usize>(), 99);
    assert_eq!(along.iter().map(|g| g.people).sum::<usize>(), 99);
    // Numbers of a small part of the people are not told.
    assert!(along.iter().all(|g| g.numbers.is_some() == (g.people >= 5)));
}

#[test]
fn a_large_file_answers_at_once() {
    let rows = (0..33_000_i64).map(|i| {
        format!(
            "{},{}",
            (i * 7919) % 10_007,
            ((i * 104_729) % 9_973) as f64 / 13.0
        )
    });
    let data = table(rows, "a,b");
    let start = Instant::now();
    let Pair::Cloud {
        cells, gathered, ..
    } = pair(&data, "V1", "V2")
    else {
        panic!()
    };
    let took = start.elapsed().as_millis();
    assert!(gathered && cells.len() <= 1600, "{}", cells.len());
    assert_eq!(cells.iter().map(|c| c.n).sum::<usize>(), 33_000);
    assert!(took < 1500, "{took} ms");
}

#[test]
fn an_unknown_column_is_refused() {
    let data = open("a\n1\n2\n");
    assert!(look(&data, &["V9".into()]).is_err());
    assert!(look(&data, &[]).is_err());
}
