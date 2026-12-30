//! Rows that stand in a file more than once, although no column names the people. The first tests need no R.
//! `counts_how_often` shows how often the rule speaks on the kinds of made-up files in `KINDS`; it takes minutes, so it
//! runs only when asked for: `cargo test --release --test repeated_rows_tests -- --ignored --nocapture`.

use serde_json::json;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::data_check::{check, copied_rows};
use thesis_studio_core::dataset::{load_built_in_csv, Dataset};
use thesis_studio_core::prepare::prepare;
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

fn cents(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

/// NaN is an empty cell.
fn file(rows: &[Row]) -> Dataset {
    let names: Vec<String> = (0..rows[0].len()).map(|i| format!("q{i}")).collect();
    named(&names.join(","), rows)
}

fn named(names: &str, rows: &[Row]) -> Dataset {
    let mut text = format!("{names}\n");
    for row in rows {
        let cells = row.iter().map(|v| match v.is_nan() {
            true => String::new(),
            false if *v >= WORD => format!("w{}", v - WORD),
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

/// Each row with a cell more in front of it.
fn beside(rows: &[Row], cell: impl Fn(usize) -> f64) -> Vec<Row> {
    let more = |(i, row): (usize, &Row)| [vec![cell(i)], row.clone()].concat();
    rows.iter().enumerate().map(more).collect()
}

fn with_words(head: &str, rows: &[Row], word: impl Fn(usize) -> String) -> Dataset {
    let mut text = format!("{head}\n");
    for (i, row) in rows.iter().enumerate() {
        text += &format!("{},{},{}\n", word(i), row[0], row[1]);
    }
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

#[test]
fn what_names_a_person_tells_people_apart_and_what_a_program_noted_does_not() {
    let rows = with_copies(two_amounts(&mut Chance(5), 30), 1.0, 2);
    // Another name, address or word in every row: other people.
    for (head, end) in [
        ("Name,a,b", ""),
        ("Email,a,b", "@example.org"),
        ("Where to write,a,b", "@example.org"),
        ("Remark,a,b", ""),
    ] {
        let other = with_words(head, &rows, |i| format!("w{}x{end}", (i * 7919) % 6007));
        assert_eq!(copied_rows(&other), 0, "{head}");
    }
    let numbers: Vec<Row> = beside(&rows, |i| ((i * 7919) % 6007) as f64);
    assert_eq!(copied_rows(&named("ID,a,b", &numbers)), 0);
    // The same person under the same name.
    let same = with_words("Name,a,b", &rows, |i| format!("w{}x", i % 30));
    assert_eq!(copied_rows(&same), 30);
    // How long a reply took is no person.
    let took = named("Duration (in seconds),a,b", &numbers);
    assert!(took.summary.columns[0].about_reply);
    assert_eq!(copied_rows(&took), 30);
}

#[test]
fn a_running_number_stays_one_after_somebody_was_left_out() {
    let rows = with_copies(two_amounts(&mut Chance(6), 30), 1.0, 2);
    let base = std::sync::Arc::new(named("no,a,b", &beside(&rows, |i| i as f64 + 1.0)));
    let out = json!({ "excluded": [{ "type": "rows", "rows": [5, 17] }] });
    let left = prepare(&base, &serde_json::from_value(out).unwrap()).unwrap();
    assert_eq!(left.summary.rows, 58);
    assert_eq!(copied_rows(&left), 28);
}

#[test]
fn each_part_of_the_rule_holds() {
    let mut c = Chance(7);
    // Twice the whole file: ten different rows are enough.
    let few = two_amounts(&mut c, 10);
    assert_eq!(copied_rows(&file(&with_copies(few.clone(), 1.0, 2))), 10);
    assert_eq!(
        copied_rows(&file(&with_copies(few[..4].to_vec(), 1.0, 2))),
        0
    );
    // Five of 200 are under 5% of the rows, twelve are over it.
    let many = two_amounts(&mut c, 200);
    assert_eq!(copied_rows(&file(&with_copies(many.clone(), 0.025, 2))), 0);
    assert_eq!(copied_rows(&file(&with_copies(many.clone(), 0.06, 2))), 12);

    // Twelve people of 200 who gave one answer to all 12 questions are no copies.
    let mut rows: Vec<Row> = (0..200).map(|_| answers(&mut c, 4, 3, 0.8, 5.0)).collect();
    rows.iter_mut()
        .take(24)
        .enumerate()
        .for_each(|(i, row)| row.fill((i % 5 + 1) as f64));
    let other = |row: &Row| row.iter().any(|v| *v != row[0]);
    assert!(rows.iter().skip(24).all(other));
    assert_eq!(copied_rows(&file(&rows)), 0);

    // Who left half of it empty is not compared.
    let half = |(i, mut row): (usize, Row)| {
        if i < 40 {
            row = vec![(i % 20) as f64, f64::NAN, f64::NAN, f64::NAN];
        }
        row
    };
    let four = two_amounts(&mut c, 200)
        .into_iter()
        .zip(two_amounts(&mut c, 200));
    let four = four.map(|(a, b)| [a, b].concat()).enumerate().map(half);
    assert_eq!(copied_rows(&file(&four.collect::<Vec<_>>())), 0);
}

/// A code from the researcher tells people apart, however much it looks like one from a program.
#[test]
fn a_code_of_a_person_is_no_mark_of_the_program_and_a_list_can_count_down() {
    let rows = with_copies(two_amounts(&mut Chance(10), 30), 1.0, 2);
    let code = |i: usize| format!("{:032x}", (i as u128 + 1) * 0x9e37_79b9_7f4a_7c15_f39c);
    assert_eq!(
        copied_rows(&with_words("Participant code,a,b", &rows, code)),
        0
    );
    assert_eq!(copied_rows(&with_words("uuid,a,b", &rows, code)), 30);
    let down = std::sync::Arc::new(named("no,a,b", &beside(&rows, |i| 60.0 - i as f64)));
    let out = json!({ "excluded": [{ "type": "rows", "rows": [5] }] });
    let left = prepare(&down, &serde_json::from_value(out).unwrap()).unwrap();
    assert_eq!(copied_rows(&left), 29);
}

/// Two people whose amounts are equal but whose ticks are not are two people.
#[test]
fn a_choice_that_was_ticked_tells_people_apart() {
    let rows = with_copies(two_amounts(&mut Chance(8), 30), 1.0, 2);
    assert_eq!(copied_rows(&file(&rows)), 30);
    let ticked = beside(&rows, |i| if i < 30 { 1.0 } else { f64::NAN });
    assert_eq!(copied_rows(&file(&ticked)), 0);
}

/// The result sends the reader to the card, so the card has to show as many rows as the result counts.
#[test]
fn the_card_shows_every_row_that_a_result_counts() {
    let mut c = Chance(9);
    let shown = |data: &Dataset| -> usize {
        let found = check(data);
        let twice = found.twice.iter().map(|t| &t.rows);
        let lists = found.repeated.iter().chain(twice);
        lists.map(|rows| rows.len() - 1).sum()
    };
    let axes: Vec<Row> = (0..60).map(|_| answers(&mut c, 4, 3, 0.8, 5.0)).collect();
    // Nearly everybody has another amount, so the card calls these one person in the file twice.
    let amounts = two_amounts(&mut c, 100);
    for rows in [axes, amounts] {
        for (share, times) in [(1.0, 2), (0.1, 2), (0.3, 3)] {
            let data = file(&with_copies(rows.clone(), share, times));
            let counted = copied_rows(&data);
            assert!(counted > 0, "{share} {times}");
            assert_eq!(shown(&data), counted, "{share} {times}");
        }
    }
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
    // Whoever said that these are the same people again hears of that instead.
    let base = std::sync::Arc::new(file(&with_copies(people.clone(), 1.0, 4)));
    for (rows, says) in [
        ("times", false),
        ("pairs", false),
        ("apart", true),
        ("places", true),
    ] {
        let design = json!({ "design": { "rows": rows, "unit": null } });
        let known = prepare(&base, &serde_json::from_value(design).unwrap()).unwrap();
        assert_eq!(!told(&run(&known, related())).is_empty(), says, "{rows}");
    }
    // It describes the rows, and takes nobody for another person.
    let shares = json!({ "analysis": "descriptives", "variables": ["V1", "V2"] });
    assert!(told(&run(&four, shares)).is_empty());
}

/// An answer in words is written as a number of its own that `file` turns into a word.
const WORD: f64 = 1e6;

fn in_words(row: &[f64]) -> Row {
    row.iter().map(|v| v + WORD).collect()
}

/// The places that somebody gave to `of` things.
fn in_order(c: &mut Chance, of: usize) -> Row {
    let mut left: Row = (1..=of).map(|i| i as f64).collect();
    let pick = |i: usize| left.remove((c.even() * i as f64) as usize);
    (1..=of).rev().map(pick).collect()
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
    // Files that hold what follows from their own columns.
    ("3 items and their mean", |c| { let r = answers(c, 3, 1, 0.8, 5.0); let m = cents(mean(&r)); [r, vec![m]].concat() }),
    ("4 items and their sum", |c| { let r = answers(c, 4, 1, 0.8, 5.0); let m = r.iter().sum(); [r, vec![m]].concat() }),
    ("5 items and their mean", |c| { let r = answers(c, 5, 1, 0.8, 5.0); let m = cents(mean(&r)); [r, vec![m]].concat() }),
    ("the mean of 4 items before them", |c| { let r = answers(c, 4, 1, 0.8, 5.0); [vec![cents(mean(&r))], r].concat() }),
    ("2 axes of 3 items and 2 means", |c| { let r = answers(c, 3, 2, 0.8, 5.0); let m = vec![cents(mean(&r[..3])), cents(mean(&r[3..]))]; [r, m].concat() }),
    ("3 axes of 4 items, 3 means and the total", |c| { let r = answers(c, 4, 3, 0.8, 5.0); let m = vec![mean(&r[..4]), mean(&r[4..8]), mean(&r[8..]), cents(mean(&r))]; [r, m].concat() }),
    ("8 items and their sum", |c| { let r = answers(c, 8, 1, 0.9, 5.0); let m = r.iter().sum(); [r, vec![m]].concat() }),
    ("8 yes or no and their sum", |c| { let m = c.bell(); let r: Row = (0..8).map(|_| f64::from(m + c.bell() > 0.0)).collect(); let s = r.iter().sum(); [r, vec![s]].concat() }),
    ("10 easy questions and the mark", |c| { let m = c.bell(); let r: Row = (0..10).map(|_| f64::from(m + c.bell() < 1.0)).collect(); let s = r.iter().sum(); [r, vec![s]].concat() }),
    ("2 means and their total", |c| { let r = answers(c, 4, 2, 0.8, 5.0); vec![mean(&r[..4]), mean(&r[4..]), mean(&r)] }),
    ("before, after and the change", |c| { let b = (10.0 + 3.0 * c.bell()).round(); let a = (b + 1.0 + 2.0 * c.bell()).round(); vec![b, a, a - b] }),
    ("mark of 40 and percentage", |c| { let m = (28.0 + 5.0 * c.bell()).round().min(40.0); vec![m, (m * 2.5).round()] }),
    ("age and year of birth", |c| { let a = c.whole(18, 64); vec![a, 2026.0 - a] }),
    ("4 items and the same turned round", |c| { let r = answers(c, 4, 1, 0.8, 5.0); let t: Row = r.iter().map(|v| 6.0 - v).collect(); [r, t].concat() }),
    ("one of 30 products, price and weight", |c| { let p = c.whole(1, 30); vec![p, (p * 37.0) % 101.0, (p * p) % 53.0] }),
    ("mark and grade", |c| { let m = (70.0 + 12.0 * c.bell()).round().min(100.0); vec![m, ((m - 45.0) / 10.0).floor().clamp(0.0, 5.0)] }),
    ("weight, height, body mass index", |c| { let h = (170.0 + 8.0 * c.bell()).round(); let w = (24.0 * h * h / 1e4 * (1.0 + 0.15 * c.bell())).round(); vec![w, h, cents(w / h / h * 1e4)] }),
    ("sex, 3 items and their mean", |c| { let r = answers(c, 3, 1, 0.8, 5.0); let m = cents(mean(&r)); [vec![c.whole(1, 2)], r, vec![m]].concat() }),
    ("4 items, their sum, a number 97% empty", |c| { let r = answers(c, 4, 1, 0.8, 5.0); let m = r.iter().sum(); let few = if c.even() < 0.03 { c.whole(1, 4) } else { f64::NAN }; [r, vec![m, few]].concat() }),
    ("4 items in words and their mean", |c| { let r = answers(c, 4, 1, 0.8, 5.0); let m = cents(mean(&r)); [in_words(&r), vec![m]].concat() }),
    ("5 items in words and their sum", |c| { let r = answers(c, 5, 1, 0.8, 5.0); let m = r.iter().sum(); [in_words(&r), vec![m]].concat() }),
    ("8 yes or no in words and how many yes", |c| { let m = c.bell(); let r: Row = (0..8).map(|_| f64::from(m + c.bell() > 0.0)).collect(); let s = r.iter().sum(); [in_words(&r), vec![s]].concat() }),
    ("6 choices to tick and how many", |c| { let r: Row = (0..6).map(|_| if c.even() < 0.3 { 1.0 } else { f64::NAN }).collect(); let s = r.iter().filter(|v| !v.is_nan()).count() as f64; [r, vec![s]].concat() }),
    ("4 things in order", |c| in_order(c, 4)),
    ("4 things in order, in words", |c| in_words(&in_order(c, 4))),
    ("5 things in order, in words", |c| in_words(&in_order(c, 5))),
    ("likelihood, impact and the risk", |c| { let (a, b) = (c.whole(1, 5), c.whole(1, 5)); vec![a, b, a * b] }),
    ("2 choices of 5, each in 5 columns of words", |c| { let (a, b) = (c.whole(0, 4), c.whole(0, 4)); in_words(&(0..10).map(|i| f64::from(if i < 5 { f64::from(i) == a } else { f64::from(i - 5) == b })).collect::<Row>()) }),
    ("sex (9 of 10 women), 4 items in words, mean", |c| { let r = answers(c, 4, 1, 0.8, 5.0); let m = cents(mean(&r)); [vec![f64::from(c.even() < 0.1)], in_words(&r), vec![m]].concat() }),
    ("sex (9 of 10 women), 4 things in order, in words", |c| [vec![f64::from(c.even() < 0.1)], in_words(&in_order(c, 4))].concat()),
    ("2 axes of 3 items in words, 2 means, total", |c| { let r = answers(c, 3, 2, 0.8, 5.0); let m = vec![cents(mean(&r[..3])), cents(mean(&r[3..])), cents(mean(&r))]; [in_words(&r), m].concat() }),
    ("5 choices to tick", |c| (0..5).map(|_| if c.even() < 0.3 { 1.0 } else { f64::NAN }).collect()),
    ("sex, class, a score of 3 digits", |c| vec![c.whole(1, 2), c.whole(1, 4), two_amounts(c, 1)[0][0]]),
    ("sex, age, 3 means of 4 items", |c| { let r = answers(c, 4, 3, 0.8, 5.0); vec![c.whole(1, 2), c.whole(18, 64), mean(&r[..4]), mean(&r[4..8]), mean(&r[8..])] }),
    ("10 items in words and their mean", |c| { let r = answers(c, 10, 1, 0.8, 5.0); let m = cents(mean(&r)); [in_words(&r), vec![m]].concat() }),
    ("age, income with cents, satisfaction", |c| vec![c.whole(18, 64), cents((8.0 + 0.6 * c.bell()).exp()), c.whole(1, 5)]),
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
    (27, 0.2, 2),
    (69, 0.4, 2),
    (72, 0.1, 2),
    (72, 0.8, 2),
    (70, 0.1, 2),
    (71, 0.1, 2),
    (42, 1.0, 2),
    (42, 0.2, 2),
];

/// In how many of `files` files of about `n` rows the rule speaks. Every way and size has its own chance.
fn speaks(at: usize, n: usize, files: u64, (person, share, times): (&Kind, f64, usize)) -> usize {
    let said = (0..files).filter(|seed| {
        let mut c = Chance((at * 10_007 + n) as u64 * 1_000_003 + seed);
        let people = (n as f64 / (1.0 + share * (times as f64 - 1.0))).round();
        let people = (0..people as usize).map(|_| person.1(&mut c)).collect();
        copied_rows(&file(&with_copies(people, share, times))) > 0
    });
    said.count()
}

/// A small part of the count below, so that no change of the rule brings false alarms unseen.
#[test]
fn files_without_copies_stay_quiet() {
    let wrong: Vec<(&str, usize, usize)> = (KINDS.iter().enumerate())
        .flat_map(|(at, kind)| [40, 120].map(|n| (kind.0, n, speaks(at, n, 40, (kind, 0.0, 1)))))
        .filter(|(_, _, said)| *said > 0)
        .collect();
    let in_all: usize = wrong.iter().map(|(_, _, said)| said).sum();
    assert!(in_all <= 4, "{wrong:?}");
}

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
                let Some(way) = ways.get(at) else {
                    return;
                };
                let (kind, share, times) = way;
                let found = sizes.map(|n| {
                    let files = if n < 1000 { 1000 } else { 200 };
                    format!("{:.3}", speaks(at, n, files, *way) as f64 / files as f64)
                });
                let copies = match times {
                    1 => String::new(),
                    _ => format!(" ({:.0}% of the people {times} times)", share * 100.0),
                };
                lines.lock().unwrap()[at] =
                    format!("| {}{copies} | {} |", kind.0, found.join(" / "));
            });
        }
    });
    println!("{}", lines.into_inner().unwrap().join("\n"));
}
