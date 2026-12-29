//! Rows that stand in a file more than once, although no column names the people. The first tests need no R.
//! `counts_how_often` shows how often the rule speaks on 46 kinds of made-up files; it takes minutes, so it
//! runs only when asked for: `cargo test --release --test repeated_rows_tests -- --ignored --nocapture`.

use serde_json::json;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::data_check::{check, copied_rows};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::runtime::find_rscript_executable;

/// Numbers that look like chance and are the same in every run (SplitMix64).
struct Chance(u64);

impl Chance {
    fn even(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64
    }
    fn bell(&mut self) -> f64 {
        let far = (-2.0 * (1.0 - self.even()).ln()).sqrt();
        far * (std::f64::consts::TAU * self.even()).cos()
    }
    fn whole(&mut self, from: i32, to: i32) -> f64 {
        f64::from(from) + (self.even() * f64::from(to - from + 1)).floor()
    }
}

type Row = Vec<f64>;

/// The answers of one person to `of` items on each of `axes`, which are related at .4.
fn answers(c: &mut Chance, of: usize, axes: usize, load: f64, options: f64) -> Row {
    let mood = c.bell();
    let mut row = vec![];
    for _ in 0..axes {
        let axis = 0.4f64.sqrt() * mood + 0.6f64.sqrt() * c.bell();
        for _ in 0..of {
            let answer = load * axis + (1.0 - load * load).sqrt() * c.bell();
            let place = answer * options / 5.0 + (options + 1.0) / 2.0 + 0.4;
            row.push(place.round().clamp(1.0, options));
        }
    }
    row
}

fn mean(cells: &[f64]) -> f64 {
    cells.iter().sum::<f64>() / cells.len() as f64
}

/// NaN is an empty cell.
fn file(rows: &[Row]) -> Dataset {
    let names: Vec<String> = (0..rows[0].len()).map(|i| format!("q{i}")).collect();
    let mut text = format!("{}\n", names.join(","));
    for row in rows {
        let cells = row.iter().map(|v| match v.is_nan() {
            true => String::new(),
            false => v.to_string(),
        });
        text += &format!("{}\n", cells.collect::<Vec<_>>().join(","));
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

/// `n` rows, of which the first people stand there `times` times: `share` of them.
fn with_copies(people: Vec<Row>, share: f64, times: usize) -> Vec<Row> {
    let copied = (people.len() as f64 * share).round() as usize;
    let again: Vec<Row> = (1..times).flat_map(|_| people[..copied].to_vec()).collect();
    [people, again].concat()
}

fn two_amounts(c: &mut Chance, n: usize) -> Vec<Row> {
    let amount = |c: &mut Chance| ((3.5 + 0.7 * c.bell()) * 100.0).round() / 100.0;
    (0..n).map(|_| vec![amount(c), amount(c)]).collect()
}

fn told(result: &DataAnalysisResult) -> Vec<String> {
    let notes = result.notes.iter().filter(|n| n.code == "rows_repeat");
    notes.map(|n| n.detail.key.clone()).collect()
}

#[test]
fn a_file_of_two_columns_that_was_put_into_itself_is_found() {
    let people = two_amounts(&mut Chance(1), 30);
    let clean = check(&file(&people));
    assert_eq!((clean.repeated_total, clean.repeated_in), (0, 0));

    let found = check(&file(&with_copies(people.clone(), 1.0, 4)));
    assert_eq!((found.repeated_total, found.repeated_in), (30, 2));
    // Row 1 holds the names.
    assert_eq!(found.repeated[0], [2, 32, 62, 92]);

    // Six people entered twice.
    let found = check(&file(&with_copies(people.clone(), 0.2, 2)));
    assert_eq!((found.repeated_total, found.repeated_in), (6, 2));
    // Four are too few to say it.
    assert_eq!(check(&file(&with_copies(people, 0.13, 2))).repeated_in, 0);
}

#[test]
fn a_running_number_hides_no_copies_and_another_number_for_everybody_does() {
    let rows = with_copies(two_amounts(&mut Chance(2), 30), 1.0, 2);
    let numbered = |of: fn(usize) -> f64| -> Vec<Row> {
        let number = |(i, row): (usize, &Row)| [vec![of(i)], row.clone()].concat();
        rows.iter().enumerate().map(number).collect()
    };
    assert_eq!(check(&file(&numbered(|i| i as f64 + 1.0))).repeated_in, 2);
    assert_eq!(check(&file(&numbered(|i| (i * i) as f64))).repeated_in, 0);
}

#[test]
fn equal_answers_on_short_scales_are_no_copies() {
    let mut c = Chance(3);
    let three: Vec<Row> = (0..400).map(|_| answers(&mut c, 3, 1, 0.8, 5.0)).collect();
    assert_eq!(check(&file(&three)).repeated_in, 0);
    // Everybody who left after the first question looks the same.
    let gone = |(i, mut row): (usize, Row)| {
        if i % 4 == 0 {
            row[1..].fill(f64::NAN);
        }
        row
    };
    let gaps = two_amounts(&mut c, 200).into_iter().map(|r| {
        let own: Row = answers(&mut Chance(r[0].to_bits()), 4, 1, 0.8, 5.0);
        [vec![(r[1] * 2.0).round()], r, own].concat()
    });
    let gaps: Vec<Row> = gaps.enumerate().map(gone).collect();
    assert_eq!(check(&file(&gaps)).repeated_in, 0);
}

#[test]
fn a_result_tells_of_copies_and_its_numbers_stay() {
    let Some(rscript) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return;
    };
    let run = |data: &Dataset, parts: serde_json::Value| {
        let mut parts = parts;
        parts["token"] = data.summary.token.clone().into();
        let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
        run_analysis(data, &request, &rscript).unwrap()
    };
    let people = two_amounts(&mut Chance(4), 30);
    let related = || json!({ "analysis": "correlation", "variables": ["V1", "V2"] });
    let four = file(&with_copies(people.clone(), 1.0, 4));
    let result = run(&four, related());
    assert_eq!(told(&result), ["90"]);
    // Nobody is left out by the app.
    assert_eq!(result.rows_used, 120);
    assert!(told(&run(&file(&people), related())).is_empty());
    // It describes the rows, and takes nobody for another person.
    let shares = json!({ "analysis": "descriptives", "variables": ["V1", "V2"] });
    assert!(told(&run(&four, shares)).is_empty());
}

type Kind = (&'static str, fn(&mut Chance) -> Row);

fn part_empty(mut row: Row, c: &mut Chance, from: usize, share: f64) -> Row {
    if c.even() < share {
        let keep = from + (c.even() * (row.len() - from) as f64) as usize;
        row[keep..].fill(f64::NAN);
    }
    row
}

#[rustfmt::skip]
const KINDS: &[Kind] = &[
    ("3 items", |c| answers(c, 3, 1, 0.7, 5.0)),
    ("4 items, alike", |c| answers(c, 4, 1, 0.9, 5.0)),
    ("5 items, very alike", |c| answers(c, 5, 1, 0.95, 5.0)),
    ("8 items, alike", |c| answers(c, 8, 1, 0.9, 5.0)),
    ("10 items, very alike", |c| answers(c, 10, 1, 0.95, 5.0)),
    ("2 axes of 3 items", |c| answers(c, 3, 2, 0.9, 5.0)),
    ("3 axes of 4 items", |c| answers(c, 4, 3, 0.8, 5.0)),
    ("5 axes of 5 items", |c| answers(c, 5, 5, 0.8, 5.0)),
    ("4 items of 7 answers", |c| answers(c, 4, 1, 0.8, 7.0)),
    ("6 items of 7 answers", |c| answers(c, 6, 1, 0.95, 7.0)),
    ("3 items of 3 answers", |c| answers(c, 3, 1, 0.8, 3.0)),
    ("2 axes of 10 items, nearly equal", |c| answers(c, 10, 2, 0.97, 5.0)),
    ("3 axes of 4, 15% give one answer", |c| { let r = answers(c, 4, 3, 0.8, 5.0); if c.even() < 0.15 { vec![r[0]; 12] } else { r } }),
    ("3 axes of 4, 30% one answer per axis", |c| { let r = answers(c, 4, 3, 0.8, 5.0); if c.even() < 0.3 { (0..12).map(|i| r[i / 4 * 4]).collect() } else { r } }),
    ("5 axes of 5, 30% one answer per axis", |c| { let r = answers(c, 5, 5, 0.9, 5.0); if c.even() < 0.3 { (0..25).map(|i| r[i / 5 * 5]).collect() } else { r } }),
    ("sex, group, 3 items", |c| [vec![c.whole(1, 2), c.whole(1, 2)], answers(c, 3, 1, 0.8, 5.0)].concat()),
    ("10 rare yes or no", |c| (0..10).map(|_| f64::from(c.even() < 0.1)).collect()),
    ("20 very rare yes or no", |c| (0..20).map(|_| f64::from(c.even() < 0.05)).collect()),
    ("3 yes or no", |c| (0..3).map(|_| f64::from(c.even() < 0.4)).collect()),
    ("8 yes or no, alike", |c| { let m = 2.0 * c.bell(); (0..8).map(|_| f64::from(m + c.bell() > 1.5)).collect() }),
    ("2 means of 4 items", |c| { let r = answers(c, 4, 2, 0.8, 5.0); vec![mean(&r[..4]), mean(&r[4..])] }),
    ("2 means of 8 items", |c| { let r = answers(c, 8, 2, 0.8, 5.0); vec![mean(&r[..8]), mean(&r[8..])] }),
    ("3 means of 4 items", |c| { let r = answers(c, 4, 3, 0.8, 5.0); vec![mean(&r[..4]), mean(&r[4..8]), mean(&r[8..])] }),
    ("group and a mean of 4 items", |c| { let g = c.whole(1, 2); vec![g, mean(&answers(c, 4, 1, 0.8, 5.0))] }),
    ("age and sex", |c| vec![c.whole(18, 64), c.whole(1, 2)]),
    ("age, sex, 3 items", |c| [vec![c.whole(18, 64), c.whole(1, 2)], answers(c, 3, 1, 0.8, 5.0)].concat()),
    ("students of 19 to 22, sex, 5 items", |c| [vec![c.whole(19, 22), c.whole(1, 2)], answers(c, 5, 1, 0.9, 5.0)].concat()),
    ("2 amounts of 3 digits", |c| two_amounts(c, 1).remove(0)),
    ("2 amounts, rounded to a half", |c| vec![(c.bell() * 4.0).round() / 2.0, (c.bell() * 4.0).round() / 2.0]),
    ("2 marks of 0 to 100", |c| vec![(70.0 + 12.0 * c.bell()).round().min(100.0), (70.0 + 12.0 * c.bell()).round().min(100.0)]),
    ("income in thousands, family size", |c| vec![(1.5 + 0.8 * c.bell()).exp().round(), c.whole(1, 7)]),
    ("10 easy questions", |c| { let m = c.bell(); (0..10).map(|_| f64::from(m + c.bell() < 1.8)).collect() }),
    ("2 x 2 groups and a result of 0 to 10", |c| vec![c.whole(1, 2), c.whole(1, 2), (6.0 + 2.0 * c.bell()).round().clamp(0.0, 10.0)]),
    ("town, sex, bought", |c| vec![c.whole(1, 5), c.whole(1, 2), c.whole(0, 1)]),
    ("3 axes of 4, a third leave early", |c| { let r = answers(c, 4, 3, 0.8, 5.0); part_empty(r, c, 1, 0.33) }),
    ("age, sex, 2 axes of 4, half leave early", |c| { let r = [vec![c.whole(18, 64), c.whole(1, 2)], answers(c, 4, 2, 0.8, 5.0)].concat(); part_empty(r, c, 2, 0.5) }),
    ("3 axes of 4, one cell in ten empty", |c| { let r = answers(c, 4, 3, 0.8, 5.0); r.into_iter().map(|v| if c.even() < 0.1 { f64::NAN } else { v }).collect() }),
];

/// People, how many of them are copied, and how many times each then stands there.
const COPIED: &[(usize, f64, usize)] = &[
    (27, 1.0, 4),
    (27, 1.0, 2),
    (0, 0.3, 4),
    (6, 1.0, 2),
    (6, 0.1, 2),
    (7, 0.06, 2),
    (20, 1.0, 4),
    (25, 1.0, 2),
    (0, 1.0, 2),
];

#[test]
#[ignore = "takes minutes"]
fn counts_how_often() {
    let sizes = [40usize, 120, 400, 2000];
    let ways = (KINDS.iter().map(|k| (k, 0.0, 1))).chain(
        COPIED
            .iter()
            .map(|(k, share, times)| (&KINDS[*k], *share, *times)),
    );
    let ways: Vec<(&Kind, f64, usize)> = ways.collect();
    let next = std::sync::atomic::AtomicUsize::new(0);
    let lines = std::sync::Mutex::new(vec![String::new(); ways.len()]);
    std::thread::scope(|s| {
        for _ in 0..std::thread::available_parallelism().map_or(4, |n| n.get()) {
            s.spawn(|| loop {
                let at = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                let Some(((name, person), share, times)) = ways.get(at) else {
                    return;
                };
                let found = sizes.map(|n| {
                    let files = if n < 1000 { 1000 } else { 200 };
                    let said = (0..files).filter(|seed| {
                        let mut c = Chance((at * 10_007 + n) as u64 * 1_000_003 + *seed as u64);
                        let people = (n as f64 / (1.0 + share * (*times as f64 - 1.0))).round();
                        let people = (0..people as usize).map(|_| person(&mut c)).collect();
                        copied_rows(&file(&with_copies(people, *share, *times))) > 0
                    });
                    format!("{:.3}", said.count() as f64 / f64::from(files))
                });
                let copies = match times {
                    1 => String::new(),
                    _ => format!(" ({:.0}% of the people {times} times)", share * 100.0),
                };
                lines.lock().unwrap()[at] = format!("| {name}{copies} | {} |", found.join(" / "));
            });
        }
    });
    println!("{}", lines.into_inner().unwrap().join("\n"));
}
