//! Scores that a file already holds are found by their numbers, and never guessed.

use thesis_studio_core::dataset::{load_built_in_csv, DatasetSummary};
use thesis_studio_core::file_scores::FoundScore;

/// Invented answers from 1 to 5 that hang together, the same ones each time.
struct Chance(u64);

impl Chance {
    fn next(&mut self) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as f64 / (1u64 << 53) as f64
    }
    fn person(&mut self, items: usize) -> Vec<Option<f64>> {
        let own = self.next() * 3.0;
        (0..items)
            .map(|_| Some((1.0 + own + self.next() * 2.5).floor().clamp(1.0, 5.0)))
            .collect()
    }
}

fn people(rows: usize, items: usize) -> Vec<Vec<Option<f64>>> {
    let mut chance = Chance(7);
    (0..rows).map(|_| chance.person(items)).collect()
}

fn mean(v: &[Option<f64>]) -> Option<f64> {
    let given: Vec<f64> = v.iter().flatten().copied().collect();
    (!given.is_empty()).then(|| given.iter().sum::<f64>() / given.len() as f64)
}

fn whole_sum(v: &[Option<f64>]) -> Option<f64> {
    v.iter().copied().sum()
}

fn open(names: &[&str], rows: &[Vec<Option<f64>>]) -> DatasetSummary {
    let mut text = names.join(",") + "\n";
    for row in rows {
        let cells = row
            .iter()
            .map(|v| v.map(|v| v.to_string()).unwrap_or_default());
        text += &(cells.collect::<Vec<_>>().join(",") + "\n");
    }
    load_built_in_csv("old.csv", text.as_bytes())
        .unwrap()
        .summary
}

fn names(data: &DatasetSummary, keys: &[String]) -> Vec<String> {
    let name = |k: &String| {
        data.columns
            .iter()
            .find(|c| c.key == *k)
            .unwrap()
            .name
            .clone()
    };
    keys.iter().map(name).collect()
}

fn score<'a>(data: &'a DatasetSummary, name: &str) -> Option<&'a FoundScore> {
    let key = &data.columns.iter().find(|c| c.name == name).unwrap().key;
    data.found.scores.iter().find(|s| s.column == *key)
}

/// Six items, a turned copy of the fourth, and what `make` gives from them.
fn with_scores(
    rows: Vec<Vec<Option<f64>>>,
    names: &[&str],
    make: impl Fn(&[Option<f64>]) -> Vec<Option<f64>>,
) -> DatasetSummary {
    let rows: Vec<_> = rows
        .into_iter()
        .map(|r| [r.clone(), make(&r)].concat())
        .collect();
    let all = [&["a1", "a2", "a3", "a4", "a5", "a6"], names].concat();
    open(&all, &rows)
}

const ALL: [&str; 6] = ["a1", "a2", "a3", "a4", "a5", "a6"];

fn turned(v: Option<f64>) -> Option<f64> {
    v.map(|v| 6.0 - v)
}

#[test]
fn a_mean_of_items_is_found_with_its_turned_item() {
    let mut rows = people(80, 6);
    // Two people left an item empty, and one left five.
    rows[3][1] = None;
    rows[9][3] = None;
    rows[20][1..].fill(None);
    let data = with_scores(rows, &["a4r", "A"], |r| {
        let r4 = turned(r[3]);
        vec![r4, mean(&[r[0], r[1], r[2], r4, r[4], r[5]])]
    });
    let copy = &data.found.copies[0];
    assert_eq!(data.found.copies.len(), 1);
    assert_eq!(
        names(&data, &[copy.column.clone(), copy.of.clone()]),
        ["a4r", "a4"]
    );
    assert!(copy.turned);
    let a = score(&data, "A").unwrap();
    assert_eq!(names(&data, &a.items), ALL);
    assert_eq!(names(&data, &a.reversed), ["a4"]);
    assert!(!a.sum && !a.of_scores && a.unturned.is_empty() && a.differing.is_empty());
    assert_eq!((a.min, a.max), (1, 5));
    // SPSS gave a mean to the person with one answer too, so the same share gives the same scores.
    assert!((a.min_answered * 6.0 - 1.0).abs() < 1e-9);
}

#[test]
fn the_share_of_answers_is_the_usual_one_when_it_gives_the_same_scores() {
    let mut rows = people(60, 6);
    rows[3][1] = None;
    rows[9][1..4].fill(None);
    let enough =
        |r: &[Option<f64>], least: usize| mean(r).filter(|_| r.iter().flatten().count() >= least);
    let data = with_scores(rows, &["five", "all"], |r| vec![enough(r, 5), enough(r, 6)]);
    assert_eq!(score(&data, "five").unwrap().min_answered, 0.8);
    assert_eq!(score(&data, "all").unwrap().min_answered, 1.0);
}

#[test]
fn a_sum_is_told_from_a_mean_and_says_who_got_too_little() {
    let mut rows = people(60, 6);
    rows[5][2] = None;
    rows[8][0] = None;
    let data = with_scores(rows, &["sum", "SUM"], |r| {
        vec![whole_sum(r), Some(r.iter().flatten().sum())]
    });
    let [plus, function] = ["sum", "SUM"].map(|n| score(&data, n).unwrap());
    assert!(plus.sum && function.sum);
    assert_eq!((plus.short, function.short), (0, 2));
    assert_eq!(names(&data, &plus.items), ALL);
    // Somebody who left an item empty has no such sum, and gets no axis either.
    assert_eq!((plus.min_answered, function.min_answered), (1.0, 0.8));
}

#[test]
fn a_rounded_mean_is_found_and_old_scores_are_named() {
    let mut rows = people(90, 6);
    let mut before: Vec<_> = rows
        .iter()
        .map(|r| mean(r).map(|m| (m * 100.0).round() / 100.0))
        .collect();
    before.reverse();
    // Answers that somebody corrected later.
    rows[10][0] = Some(if rows[10][0] == Some(1.0) { 5.0 } else { 1.0 });
    let before = std::cell::RefCell::new(before);
    let data = with_scores(rows, &["A"], |_| vec![before.borrow_mut().pop().unwrap()]);
    let a = score(&data, "A").unwrap();
    assert_eq!(names(&data, &a.items), ALL);
    // The first person stands in row 2 of the file.
    assert_eq!((a.differing.as_slice(), a.differing_total), (&[12][..], 1));
}

#[test]
fn an_item_turned_only_in_the_formula_is_found() {
    let data = with_scores(people(60, 6), &["A", "B"], |r| {
        let mixed = [r[0], turned(r[1]), r[2], turned(r[3])];
        vec![mean(&mixed), whole_sum(&mixed)]
    });
    for name in ["A", "B"] {
        let s = score(&data, name).unwrap();
        assert_eq!(names(&data, &s.items), ["a1", "a2", "a3", "a4"]);
        assert_eq!(names(&data, &s.reversed), ["a2", "a4"]);
        assert_eq!((s.min, s.max), (1, 5));
    }
}

#[test]
fn a_score_that_forgot_the_turned_copy_says_so() {
    let data = with_scores(people(60, 6), &["a4r", "A"], |r| {
        vec![turned(r[3]), mean(r)]
    });
    let a = score(&data, "A").unwrap();
    assert!(a.reversed.is_empty());
    assert_eq!(names(&data, &a.unturned), ["a4"]);
}

#[test]
fn a_code_that_the_score_left_out_is_not_said_to_count() {
    let mut rows = people(6000, 6);
    (0..36).for_each(|i| rows[i * 20 + 1][2] = Some(99.0));
    let without = |r: &[Option<f64>]| r.iter().map(|v| v.filter(|v| *v < 9.0)).collect::<Vec<_>>();
    let data = with_scores(rows, &["A"], |r| vec![mean(&without(r))]);
    let a = score(&data, "A").unwrap();
    assert_eq!(
        (a.differing_total, a.differing.len(), a.codes_counted),
        (36, 30, 0)
    );
}

#[test]
fn a_code_for_no_answer_that_counts_in_the_score_is_noticed() {
    let mut rows = people(60, 6);
    rows[4][2] = Some(99.0);
    rows[30][2] = Some(99.0);
    let data = with_scores(rows, &["A"], |r| vec![mean(r)]);
    let a = score(&data, "A").unwrap();
    assert_eq!((a.codes_counted, a.min, a.max), (2, 1, 5));
}

#[test]
fn the_whole_from_its_parts_is_found() {
    let rows = people(70, 9)
        .into_iter()
        .map(|r| {
            let parts = [mean(&r[..5]), mean(&r[5..])];
            let whole = mean(&parts);
            [r, parts.to_vec(), vec![whole]].concat()
        })
        .collect::<Vec<_>>();
    let heads = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "X", "Y", "T"];
    let data = open(&heads, &rows);
    let t = score(&data, "T").unwrap();
    assert!(t.of_scores && !t.sum);
    assert_eq!(names(&data, &t.items), ["X", "Y"]);
    assert_eq!(names(&data, &score(&data, "X").unwrap().items), heads[..5]);
}

#[test]
fn nothing_is_said_when_no_items_give_the_number() {
    let mut chance = Chance(11);
    let rows: Vec<_> = people(80, 6)
        .into_iter()
        .enumerate()
        .map(|(i, r)| {
            let age = (20.0 + chance.next() * 40.0).floor();
            let near = mean(&r).map(|m| m + chance.next() * 0.3);
            let half = mean(&r[..2]).zip(r[2]).map(|(a, b)| a * 0.7 + b * 0.3);
            [vec![Some(i as f64 + 1.0), Some(age)], r, vec![near, half]].concat()
        })
        .collect();
    let heads = [
        "id", "age", "a1", "a2", "a3", "a4", "a5", "a6", "near", "weighted",
    ];
    let data = open(&heads, &rows);
    assert!(data.found.is_empty(), "{:?}", data.found);
    // A handful of people proves nothing.
    let few = with_scores(people(12, 6), &["A"], |r| vec![mean(r)]);
    assert!(few.found.is_empty());
}

#[test]
fn a_long_questionnaire_with_gaps_is_read_quickly() {
    let mut chance = Chance(5);
    let items = 90;
    let rows: Vec<_> = people(2000, items)
        .into_iter()
        .map(|mut r| {
            for v in &mut r {
                if chance.next() < 0.03 {
                    *v = None;
                }
            }
            let parts: Vec<_> = r.chunks(9).map(mean).collect();
            let total = mean(&r);
            [r, parts, vec![total]].concat()
        })
        .collect();
    let heads: Vec<String> = (0..items + 11).map(|i| format!("c{i}")).collect();
    let heads: Vec<&str> = heads.iter().map(String::as_str).collect();
    let start = std::time::Instant::now();
    let data = open(&heads, &rows);
    assert_eq!(data.found.scores.len(), 11);
    assert_eq!(
        data.found.scores[2].items,
        (19..=27).map(|i| format!("V{i}")).collect::<Vec<_>>()
    );
    assert_eq!(data.found.scores[10].items.len(), items);
    assert!(start.elapsed().as_secs() < 20, "{:?}", start.elapsed());
}
