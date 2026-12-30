//! Looks for problems in the answers before any analysis. It only counts and points; nothing is
//! changed or left out here.

use crate::dataset::{ColumnKind, ColumnSummary, Dataset};
use crate::more::holds_choices;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap};

/// Guidance limits of the app, not published standards.
const MIN_RUN: usize = 5;
const MIN_ITEMS: usize = 8;
const MAX_OPTIONS: usize = 7;
const ROW_MISSING_SHARE: f64 = 0.2;
const SMALL_GROUP: usize = 10;
const RARE_SHARE: f64 = 0.005;
const MAX_LISTED: usize = 30;
/// Whole people can be left out from these lists, so they should be complete.
const MAX_PEOPLE: usize = 2_000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataCheck {
    pub token: String,
    /// People who left many cells empty. Columns that most people left empty are not counted, and neither are
    /// those of one answer or about the reply itself.
    pub incomplete: Vec<IncompleteRow>,
    pub incomplete_total: usize,
    pub counted_columns: usize,
    /// Rows with the same answers in every column that offers a few choices.
    pub repeated: Vec<Vec<usize>>,
    pub repeated_total: usize,
    /// How many columns the rows in `repeated` were compared in, where these are all columns that could tell
    /// people apart, and not only those of a few choices. 0 otherwise.
    pub repeated_in: usize,
    /// Rows that seem to be one person, apart from those in `repeated`.
    pub twice: Vec<Twice>,
    /// Columns of words where some cells hold several choices from one list, each with such a cell.
    pub several: Vec<Several>,
    /// Rows at the end that do not look like people.
    pub below: Vec<usize>,
    /// Rows that the spreadsheet does not show, often because of a filter.
    pub hidden: Vec<usize>,
    /// 0 when there are too few such columns for a fair comparison.
    pub compared_columns: usize,
    /// Rows with one and the same answer to every item.
    pub same_answer: Vec<SameAnswer>,
    pub same_answer_total: usize,
    /// How many columns look like questionnaire items; 0 when none were recognised.
    pub items: usize,
    pub odd: Vec<OddValue>,
    pub spellings: Vec<Spelling>,
    pub small_groups: Vec<SmallGroup>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct IncompleteRow {
    pub row: usize,
    pub missing: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SameAnswer {
    pub row: usize,
    pub answer: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Twice {
    pub rows: Vec<usize>,
    /// The column with the same e-mail address. `None`: all cells are the same.
    pub mail: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Several {
    pub column: String,
    pub example: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct OddValue {
    pub column: String,
    pub value: f64,
    /// `code`: like 99. `scale`: beyond the other answers of the items. `far`: far from the rest.
    pub reason: &'static str,
    pub rows: Vec<usize>,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Spelling {
    pub column: String,
    pub texts: Vec<String>,
    /// The people who wrote each of them.
    pub counts: Vec<usize>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SmallGroup {
    pub column: String,
    pub text: String,
    pub count: usize,
}

/// A text without the differences that a typist does not notice. Signs that make another answer of it
/// stay: A+ is not A, and "< 5" is not 5.
pub(crate) fn plain(text: &str) -> String {
    let text: String = (text.trim().chars())
        .filter(|c| !matches!(c, '\u{64b}'..='\u{652}' | 'ـ' | '\u{200c}'..='\u{200f}'))
        .map(|c| match c {
            'أ' | 'إ' | 'آ' => 'ا',
            'ى' => 'ي',
            'ة' => 'ه',
            '٠'..='٩' => char::from(b'0' + (c as u32 - '٠' as u32) as u8),
            '٫' => '.',
            '−' | '–' | '—' => '-',
            other => other,
        })
        .collect();
    let sign = |c: char| match c {
        '+' | '<' | '>' | '≤' | '≥' | '%' => true,
        '-' => text.ends_with(c) || text.starts_with(c),
        _ => false,
    };
    let (mut out, mut between) = (String::new(), String::new());
    for c in text.chars() {
        if !c.is_alphanumeric() && !sign(c) {
            between.push(c);
            continue;
        }
        // What stands between two digits matters: 1.5 is not 15, and 2-3 is not 23.
        if c.is_numeric() && out.ends_with(char::is_numeric) && !between.is_empty() {
            let marks: String = between.split_whitespace().collect();
            out += if marks.is_empty() { " " } else { &marks };
        }
        between.clear();
        out.extend(c.to_lowercase());
    }
    out
}

/// Runs of neighbouring columns that offer the same few answers: the items of the questionnaire.
fn item_runs(data: &Dataset, columns: usize) -> Vec<Vec<usize>> {
    let answers = |i: usize| -> Option<BTreeSet<String>> {
        let col = &data.summary.columns[i];
        let whole = col.answers.iter().all(|a| a.value.fract() == 0.0);
        ((3..=MAX_OPTIONS + 1).contains(&col.distinct) && whole).then(|| {
            col.answers
                .iter()
                .map(|a| match col.kind {
                    ColumnKind::Numeric => format!("{}", a.value),
                    ColumnKind::Text => plain(&a.text),
                })
                .collect()
        })
    };
    let mut runs: Vec<Vec<usize>> = vec![];
    let mut run: Vec<usize> = vec![];
    let mut offered: BTreeSet<String> = BTreeSet::new();
    for i in 0..columns {
        let Some(mine) = answers(i) else {
            runs.push(std::mem::take(&mut run));
            continue;
        };
        let together: BTreeSet<String> = offered.union(&mine).cloned().collect();
        let fits = offered.intersection(&mine).count() >= 2 && together.len() <= MAX_OPTIONS + 1;
        if !run.is_empty() && fits {
            offered = together;
        } else {
            runs.push(std::mem::take(&mut run));
            offered = mine;
        }
        run.push(i);
    }
    runs.push(run);
    runs.retain(|r| r.len() >= MIN_RUN);
    runs
}

/// Values of item columns that no other item offers, such as 6 among answers from 1 to 5.
fn beyond_scale(data: &Dataset, run: &[usize]) -> Vec<(usize, f64)> {
    let mut counts: BTreeMap<i64, usize> = BTreeMap::new();
    let numeric = |i: &&usize| data.summary.columns[**i].kind == ColumnKind::Numeric;
    // A code such as 99 is said for itself. It is often common, and is never the end of a scale.
    let answers = |i: usize| {
        let col = &data.summary.columns[i];
        (col.answers.iter()).filter(move |a| !col.suspect_codes.contains(&a.value))
    };
    for i in run.iter().filter(numeric) {
        for a in answers(*i) {
            *counts.entry(a.value as i64).or_default() += a.count;
        }
    }
    let all: usize = counts.values().sum();
    let rare = |n: usize| n == 1 || (n as f64) < RARE_SHARE * all as f64;
    // The highest answer that is common; scales usually end at one of these numbers.
    let Some((top, _)) = counts.iter().rev().find(|(_, n)| !rare(**n)) else {
        return vec![];
    };
    // With 4 or 6 on top, one more option may be there that hardly anybody chose.
    let Some(end) = [3, 5, 7, 10].into_iter().find(|end| end >= top) else {
        return vec![];
    };
    if *top < 3 {
        return vec![];
    }
    let mut found = vec![];
    for i in run.iter().filter(numeric) {
        for a in answers(*i) {
            if a.value > end as f64 || a.value < 0.0 {
                found.push((*i, a.value));
            }
        }
    }
    found
}

/// Values more than three interquartile ranges away from the middle half. Where most answers are equal that
/// half has no width; then the one value that is further from the next one than three times the width of all
/// the others, such as 44 for 4.
fn far_values(values: &[Option<f64>]) -> Vec<f64> {
    let mut sorted: Vec<f64> = values.iter().flatten().copied().collect();
    if sorted.len() < 20 {
        return vec![];
    }
    sorted.sort_by(f64::total_cmp);
    let (q1, q3) = (sorted[sorted.len() / 4], sorted[sorted.len() * 3 / 4]);
    let reach = 3.0 * (q3 - q1);
    if reach == 0.0 {
        return alone(&sorted).into_iter().collect();
    }
    sorted.retain(|v| *v < q1 - reach || *v > q3 + reach);
    sorted.dedup();
    sorted
}

/// `alone_of()` in `analyze_data.R` does the same for a result. Many people with one far answer are no mistake.
fn alone(sorted: &[f64]) -> Option<f64> {
    let mut values = sorted.to_vec();
    values.dedup();
    let k = values.len();
    if k < 3 {
        return None;
    }
    let far = if values[k - 1] - values[k - 2] > 3.0 * (values[k - 2] - values[0]) {
        values[k - 1]
    } else if values[1] - values[0] > 3.0 * (values[k - 1] - values[1]) {
        values[0]
    } else {
        return None;
    };
    let people = sorted.iter().filter(|v| **v == far).count();
    (people == 1 || people * 50 <= sorted.len()).then_some(far)
}

/// People in two rows or more: with the same e-mail address, or with the same cells where one column, such
/// as a number or a time, is different for nearly everybody. Without such a column equal rows are usual.
fn twice(data: &Dataset, columns: usize) -> Vec<Twice> {
    let rows = data.summary.rows;
    let about = |i: usize| &data.summary.columns[i];
    let tells_apart =
        |i: usize| about(i).valid * 2 > rows && about(i).distinct * 10 >= about(i).valid * 9;
    let groups = |key: &dyn Fn(usize) -> Option<Vec<String>>| -> Vec<Vec<usize>> {
        let mut same: BTreeMap<Vec<String>, Vec<usize>> = BTreeMap::new();
        for (row, number) in data.row_numbers.iter().enumerate() {
            if let Some(key) = key(row) {
                same.entry(key).or_default().push(*number);
            }
        }
        let mut same: Vec<_> = same.into_values().filter(|r| r.len() > 1).collect();
        same.sort();
        same
    };
    let text = |i: usize, row: usize| data.columns[i].values[row].map(|v| data.value_text(i, v));
    let mut found: Vec<Twice> = vec![];
    if rows >= 10 && (0..columns).any(tells_apart) {
        let whole = |row| {
            let cells = (0..columns).map(|i| text(i, row).unwrap_or_default());
            Some(cells.collect::<Vec<_>>()).filter(|c| c.iter().any(|t| !t.is_empty()))
        };
        found.extend(
            groups(&whole)
                .into_iter()
                .map(|rows| Twice { rows, mail: None }),
        );
    }
    let is_mail = |t: &String| t.split_once('@').is_some_and(|(_, at)| at.contains('.'));
    for i in (0..columns).filter(|i| about(*i).kind == ColumnKind::Text) {
        let labels = data.columns[i].labels.values();
        if labels.clone().filter(|t| is_mail(t)).count() * 10 < labels.len() * 8 {
            continue;
        }
        let mail = |row| Some(vec![text(i, row).filter(is_mail)?.to_lowercase()]);
        let more = groups(&mail).into_iter();
        let more: Vec<Twice> = more
            .filter(|rows| !found.iter().any(|f| f.rows == *rows))
            .map(|rows| Twice {
                rows,
                mail: Some(about(i).key.clone()),
            })
            .collect();
        found.extend(more);
    }
    found
}

/// Rows that stand there more than once: equal in every column that could tell people apart.
struct Copies {
    /// The numbers of the rows that are equal, for each group of them.
    groups: Vec<Vec<usize>>,
    /// How many columns they are equal in.
    columns: usize,
}

/// How many rows repeat an earlier one, where they look like the same people entered again. 0 otherwise.
pub fn copied_rows(data: &Dataset) -> usize {
    copies(data).map_or(0, |c| c.groups.iter().map(|g| g.len() - 1).sum())
}

/// So many different rows have to come back, and so many of all rows have to be copies.
const FEWEST_COPIED: usize = 5;
const COPIED_SHARE: f64 = 0.05;
/// So many different rows make a file that was put into itself once or more.
const FEWEST_IN_WHOLE: usize = 10;
/// So many times more equal rows than chance would bring.
const BEYOND_CHANCE: f64 = 3.0;
/// Two rows have the same in a column as seldom as this where it holds an amount.
const AN_AMOUNT: f64 = 0.015;

/// Whether rows were entered twice, although no column names the people. On short scales equal answers are
/// usual, and then many others gave the same but for one answer. How many equal rows chance would bring is
/// seen from those neighbours. How often this is wrong was counted in `repeated_rows_tests.rs`.
fn copies(data: &Dataset) -> Option<Copies> {
    let all = data.row_numbers.len();
    let value = |i: usize, row: usize| data.columns[i].values[row];
    let columns: Vec<usize> = (0..data.columns.len())
        .filter(|i| {
            let about = &data.summary.columns[*i];
            // An empty cell beside one answer is a choice that was not ticked.
            let says = about.distinct > 1 || (about.distinct == 1 && about.valid < all);
            about.origin.is_none() && says && !says_nothing_of_people(data, *i)
        })
        .collect();
    if columns.len() < 2 {
        return None;
    }
    let ticks = |i: usize| data.summary.columns[i].distinct == 1;
    let asked: Vec<usize> = columns.iter().copied().filter(|i| !ticks(*i)).collect();
    let empty = |row: usize| asked.iter().filter(|i| value(**i, row).is_none()).count();
    // Whoever left half of it empty is often equal to others who did.
    let rows: Vec<usize> = (0..all)
        .filter(|row| asked.is_empty() || empty(*row) * 2 < asked.len())
        .collect();
    let mixed = |i: usize, row: usize| mix(value(i, row).map(bits), i);
    // The sum of the mixed cells, so that a cell can be taken out again.
    let whole = |of: &[usize], row: usize| {
        (of.iter()).fold(0u64, |sum, i| sum.wrapping_add(mixed(*i, row)))
    };
    let mut same: HashMap<u64, Vec<usize>> = HashMap::new();
    for row in &rows {
        same.entry(whole(&columns, *row)).or_default().push(*row);
    }
    if same.len() == rows.len() {
        return None;
    }
    let mut same: Vec<Vec<usize>> = same.into_values().collect();
    same.sort();
    let found = |groups: Vec<&Vec<usize>>| {
        let groups = (groups.into_iter())
            .map(|g| g.iter().map(|row| data.row_numbers[*row]).collect())
            .collect();
        let columns = columns.len();
        Some(Copies { groups, columns })
    };
    let mut times: BTreeMap<usize, usize> = BTreeMap::new();
    for group in &same {
        *times.entry(group.len()).or_default() += 1;
    }
    let equally_often = times
        .iter()
        .any(|(n, groups)| *n > 1 && groups * 10 >= same.len() * 9);
    if same.len() >= FEWEST_IN_WHOLE && equally_often {
        return found(same.iter().filter(|g| g.len() > 1).collect());
    }
    // One answer to everything is a way of answering that several people can have.
    let one_answer = |row: usize| {
        let next = columns.windows(2);
        let equal = |w: &&[usize]| value(w[0], row).map(bits) == value(w[1], row).map(bits);
        columns.len() > 2 && next.filter(equal).count() * 4 >= (columns.len() - 1) * 3
    };
    let copied: Vec<&Vec<usize>> = (same.iter())
        .filter(|g| g.len() > 1 && !one_answer(g[0]))
        .collect();
    let extra: usize = copied.iter().map(|g| g.len() - 1).sum();
    if copied.len() < FEWEST_COPIED || (extra as f64) < COPIED_SHARE * rows.len() as f64 {
        return None;
    }
    // A mean changes with each of its items, so beside it nobody differs in one column alone.
    let people: Vec<usize> = same.iter().map(|g| g[0]).collect();
    let own = without_followers(data, &columns, &rows, &people);
    if own.len() < 2 {
        return None;
    }
    let seen: f64 = copied.iter().map(|g| pairs(g.len())).sum();
    let in_all = equal_pairs(&mut rows.iter().map(|row| whole(&own, *row)));
    let mut by_chance = 0.0;
    let mut beside = vec![false; copied.len()];
    for i in &own {
        let rest = |row: &usize| whole(&own, *row).wrapping_sub(mixed(*i, *row));
        let alike = equal_pairs(&mut people.iter().map(|row| mixed(*i, *row)));
        let alike = alike / pairs(people.len());
        // Who differs in this column alone could have had the same in it too.
        let differ = equal_pairs(&mut rows.iter().map(rest)) - in_all;
        by_chance += differ * alike / (1.0 - alike).max(0.01);
        if seen < BEYOND_CHANCE * by_chance {
            return None;
        }
        if equal_pairs(&mut rows.iter().map(|row| mixed(*i, *row))) < AN_AMOUNT * pairs(rows.len())
        {
            continue;
        }
        let mut near: HashMap<u64, usize> = HashMap::with_capacity(people.len());
        for row in &people {
            *near.entry(rest(row)).or_default() += 1;
        }
        for (beside, group) in beside.iter_mut().zip(&copied) {
            *beside |= near[&rest(&group[0])] > 1;
        }
        if beside.iter().filter(|b| **b).count() * 3 > copied.len() {
            return None;
        }
    }
    // Where columns depend on each other in a way that is not seen above, such as a ranking, or a mean of
    // answers in words, nobody differs in one column alone, but many differ in two.
    if in_twos(data, &columns, &people, &copied) || in_twos(data, &own, &people, &copied) {
        return None;
    }
    found(copied)
}

/// So many of the rows that come back, and so many people beside them, are enough to look at.
const GROUPS_ASKED: usize = 100;
const PEOPLE_ASKED: usize = 20_000;
/// So many times fewer people in one column than expected mean that the columns depend on each other.
const TOO_FEW: f64 = 2.0;

/// Whether many of the rows that come back have people beside them who differ in two columns, and far fewer
/// who differ in one than columns bring that do not depend on each other.
fn in_twos(data: &Dataset, columns: &[usize], people: &[usize], copied: &[&Vec<usize>]) -> bool {
    let value = |i: usize, row: usize| data.columns[i].values[row].map(bits);
    let people = &people[..people.len().min(PEOPLE_ASKED)];
    let alike = |i: &usize| {
        let mut cells = people.iter().map(|row| mix(value(*i, *row), 0));
        equal_pairs(&mut cells) / pairs(people.len())
    };
    let alike: Vec<f64> = columns.iter().map(alike).collect();
    // Two people with other amounts are far from each other.
    let amounts: Vec<bool> = alike.iter().map(|a| *a < AN_AMOUNT).collect();
    // For each pair that is equal by chance, so many differ in one column, and so many in two.
    let (mut one, mut two) = (0.0, 0.0);
    for a in alike.iter().filter(|a| **a >= AN_AMOUNT) {
        two += one * (1.0 - a) / a;
        one += (1.0 - a) / a;
    }
    let step = copied.len().div_ceil(GROUPS_ASKED);
    let (mut asked, mut dense, mut ones, mut twos) = (0, 0, 0, 0);
    for group in copied.iter().step_by(step) {
        let mut here = 0;
        for other in people {
            let mut apart = 0;
            for (i, amount) in columns.iter().zip(&amounts) {
                if value(*i, group[0]) != value(*i, *other) {
                    apart += if *amount { 3 } else { 1 };
                    if apart > 2 {
                        break;
                    }
                }
            }
            ones += usize::from(apart == 1);
            here += usize::from(apart == 2);
        }
        asked += 1;
        dense += usize::from(here > 0);
        twos += here;
    }
    dense * 2 > asked && ones as f64 * TOO_FEW * two < twos as f64 * one
}

fn pairs(n: usize) -> f64 {
    (n * n.saturating_sub(1) / 2) as f64
}

/// How many pairs have the same key.
fn equal_pairs(keys: &mut dyn Iterator<Item = u64>) -> f64 {
    let mut sizes: HashMap<u64, usize> = HashMap::new();
    keys.for_each(|key| *sizes.entry(key).or_default() += 1);
    sizes.into_values().map(pairs).sum()
}

/// Adding zero turns -0 into 0.
fn bits(value: f64) -> u64 {
    (value + 0.0).to_bits()
}

/// A number that only counts the rows, and what a survey program notes of a reply, such as its time. The
/// name, the address or the number of a person does tell people apart.
fn says_nothing_of_people(data: &Dataset, i: usize) -> bool {
    let about = &data.summary.columns[i];
    if about.kind == ColumnKind::Numeric && counts_rows(&data.columns[i].values, &data.row_numbers)
    {
        return true;
    }
    let mail = || {
        let texts = data.columns[i].labels.values();
        about.kind == ColumnKind::Text && texts.clone().any(|t| t.contains('@'))
    };
    about.about_reply && !crate::reply::names_people(&about.name) && !mail()
}

/// Whether these are the numbers 1, 2, 3 of a list, in any order and from any start. Where somebody was left
/// out, the others still keep their distance to the rows of the file.
fn counts_rows(values: &[Option<f64>], rows: &[usize]) -> bool {
    let Some(mut all) = values.iter().copied().collect::<Option<Vec<f64>>>() else {
        return false;
    };
    let keeps = |way: f64| {
        let mut far = all.iter().zip(rows).map(|(v, row)| v - way * *row as f64);
        let first = far.next();
        far.all(|f| Some(f) == first)
    };
    if keeps(1.0) || keeps(-1.0) {
        return true;
    }
    all.sort_by(f64::total_cmp);
    all.windows(2).all(|w| w[1] - w[0] == 1.0)
}

/// So many people are enough to see that a column follows from others.
const LOOKED_AT: usize = 2_000;
/// What a mean of rounded numbers, or a body mass index, leaves unexplained by its parts.
const FOLLOWS: f64 = 0.02;

/// The columns without those that follow from the others: a mean or a sum beside its items, a percentage
/// beside the mark, a word beside its code, the price of a product. `people`: one row of each kind.
fn without_followers(
    data: &Dataset,
    columns: &[usize],
    rows: &[usize],
    people: &[usize],
) -> Vec<usize> {
    let value = |i: usize, row: usize| data.columns[i].values[row];
    let numeric = |i: &usize| {
        let about = &data.summary.columns[*i];
        // A number that hardly anybody has would leave nobody to look at.
        about.kind == ColumnKind::Numeric
            && about.distinct > 1
            && about.valid * 2 > data.row_numbers.len()
    };
    let numbers: Vec<usize> = columns.iter().copied().filter(numeric).collect();
    let complete: Vec<usize> = (people.iter().copied())
        .filter(|row| numbers.iter().all(|i| value(*i, *row).is_some()))
        .take(LOOKED_AT)
        .collect();
    let mut followers: BTreeSet<usize> = BTreeSet::new();
    // What is left of each number after a regression on those before it (Gram and Schmidt).
    let mut before: Vec<Vec<f64>> = vec![];
    for i in &numbers {
        let free = complete.len() as f64 - before.len() as f64 - 1.0;
        if free < 10.0 {
            break;
        }
        let mut left: Vec<f64> = complete.iter().filter_map(|row| value(*i, *row)).collect();
        let mean = left.iter().sum::<f64>() / left.len() as f64;
        left.iter_mut().for_each(|v| *v -= mean);
        let size = |of: &[f64]| of.iter().map(|v| v * v).sum::<f64>();
        let own = size(&left);
        for one in &before {
            let along: f64 = one.iter().zip(&left).map(|(a, b)| a * b).sum();
            left.iter_mut().zip(one).for_each(|(v, a)| *v -= along * a);
        }
        let rest = size(&left);
        if rest * (complete.len() as f64 - 1.0) <= FOLLOWS * own * free {
            followers.insert(*i);
        } else {
            left.iter_mut().for_each(|v| *v /= rest.sqrt());
            before.push(left);
        }
    }
    // One value of the first column always comes with the same value of the second. That says something
    // only where many rows share a value of the first: copies of two amounts look the same in this.
    let some: Vec<usize> = rows.iter().copied().take(LOOKED_AT).collect();
    let brings = |first: usize, second: usize| {
        let mut with: HashMap<Option<u64>, Option<u64>> = HashMap::new();
        let mut one_to_one = (some.iter()).map(|row| {
            let its = value(second, *row).map(bits);
            *(with.entry(value(first, *row).map(bits))).or_insert(its) == its
        });
        if !one_to_one.all(|fits| fits) || with.len() * 4 > some.len() * 3 {
            return false;
        }
        let mut cells = some.iter().map(|row| mix(value(first, *row).map(bits), 0));
        with.len() * 2 <= some.len() || equal_pairs(&mut cells) >= AN_AMOUNT * pairs(some.len())
    };
    for second in columns {
        let others = columns.iter().filter(|i| *i != second);
        if others
            .clone()
            .any(|first| !followers.contains(first) && brings(*first, *second))
        {
            followers.insert(*second);
        }
    }
    let mut own = columns.to_vec();
    own.retain(|i| !followers.contains(i));
    own
}

/// A number that looks like chance, for one cell in its place.
fn mix(cell: Option<u64>, place: usize) -> u64 {
    let place = (place as u64 + 1).wrapping_mul(0x9e37_79b9_7f4a_7c15);
    let mut z = cell.map_or(0x5851_f42d_4c95_7f2d, |bits| bits ^ 0x1405_7b7e_f767_814f);
    for _ in 0..2 {
        z = z.wrapping_add(place);
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^= z >> 31;
    }
    z
}

fn several(data: &Dataset, columns: usize) -> Vec<Several> {
    let texts = (data.summary.columns.iter().enumerate().take(columns))
        .filter(|(_, col)| col.kind == ColumnKind::Text && col.origin.is_none());
    texts
        .filter_map(|(i, col)| {
            let mut counts: BTreeMap<i64, usize> = BTreeMap::new();
            for code in data.columns[i].values.iter().flatten() {
                *counts.entry(*code as i64).or_default() += 1;
            }
            let answers: Vec<(&str, usize)> = (counts.iter())
                .map(|(code, count)| (data.columns[i].labels[code].as_str(), *count))
                .collect();
            holds_choices(&answers).then_some(())?;
            let shown = answers
                .iter()
                .filter(|(t, _)| t.contains([';', '؛', '|', '\n', ',', '،']));
            let (example, _) = shown.min_by_key(|(t, _)| t.chars().count())?;
            Some(Several {
                column: col.key.clone(),
                example: example.to_string(),
            })
        })
        .collect()
}

pub fn check(data: &Dataset) -> DataCheck {
    // Columns the app made repeat what the file says.
    let columns = data
        .summary
        .columns
        .iter()
        .take_while(|c| c.origin.is_none())
        .count();
    let rows = data.summary.rows;
    let value = |i: usize, row: usize| data.columns[i].values[row];

    // Where all have one and the same answer, an empty cell is a choice that was not ticked.
    let asks =
        |about: &ColumnSummary| about.valid * 2 > rows && about.distinct > 1 && !about.about_reply;
    let counted: Vec<usize> = (0..columns)
        .filter(|i| asks(&data.summary.columns[*i]))
        .collect();
    let mut incomplete: Vec<IncompleteRow> = (0..rows)
        .map(|row| IncompleteRow {
            row: data.row_numbers[row],
            missing: counted.iter().filter(|i| value(**i, row).is_none()).count(),
        })
        .filter(|r| r.missing > 0 && r.missing as f64 >= ROW_MISSING_SHARE * counted.len() as f64)
        .collect();
    let incomplete_total = incomplete.len();
    incomplete.sort_by_key(|r| (std::cmp::Reverse(r.missing), r.row));
    incomplete.truncate(MAX_PEOPLE);

    // A time stamp or a number per person would hide every repetition, so only choices count.
    let compared: Vec<usize> = (0..columns)
        .filter(|i| (2..=20).contains(&data.summary.columns[*i].distinct))
        .collect();
    let mut repeated: Vec<Vec<usize>> = vec![];
    if compared.len() >= MIN_ITEMS {
        let mut same: BTreeMap<Vec<Option<u64>>, Vec<usize>> = BTreeMap::new();
        for (row, number) in data.row_numbers.iter().enumerate() {
            let answers: Vec<Option<u64>> = compared
                .iter()
                .map(|i| value(*i, row).map(f64::to_bits))
                .collect();
            if answers.iter().flatten().count() >= MIN_ITEMS {
                same.entry(answers).or_default().push(*number);
            }
        }
        repeated = same.into_values().filter(|r| r.len() > 1).collect();
        repeated.sort();
    }
    let mut twice = twice(data, columns);
    // Whole rows can say it where the columns of choices do not, or not of all of them.
    let mut repeated_in = 0;
    if let Some(mut found) = copies(data) {
        let mut lists: HashMap<usize, Vec<usize>> = HashMap::new();
        let all = repeated.iter().chain(twice.iter().map(|t| &t.rows));
        for (list, row) in all
            .enumerate()
            .flat_map(|(i, l)| l.iter().map(move |r| (i, r)))
        {
            lists.entry(*row).or_default().push(list);
        }
        let listed = |g: &Vec<usize>| {
            let holds = |list: &usize| {
                g.iter()
                    .all(|r| lists.get(r).is_some_and(|l| l.contains(list)))
            };
            lists.get(&g[0]).is_some_and(|l| l.iter().any(holds))
        };
        found.groups.retain(|g| !listed(g));
        if repeated.is_empty() && !found.groups.is_empty() {
            repeated_in = found.columns;
        }
        repeated.extend(found.groups);
        repeated.sort();
    }
    let repeated_total = repeated.len();
    twice.retain(|t| !repeated.contains(&t.rows));
    twice.truncate(MAX_PEOPLE);
    // People who were left out already are not among the rows.
    let still = |rows: &[usize]| -> Vec<usize> {
        let here: BTreeSet<&usize> = data.row_numbers.iter().collect();
        rows.iter().filter(|r| here.contains(r)).copied().collect()
    };
    repeated.truncate(MAX_PEOPLE);

    let runs = item_runs(data, columns);
    let items: Vec<usize> = runs.iter().flatten().copied().collect();
    let mut same_answer = vec![];
    if items.len() >= MIN_ITEMS {
        for (row, number) in data.row_numbers.iter().enumerate() {
            let answers: Vec<String> = items
                .iter()
                .filter_map(|i| value(*i, row).map(|v| data.value_text(*i, v)))
                .collect();
            if answers.len() >= MIN_ITEMS && answers.iter().all(|a| *a == answers[0]) {
                same_answer.push(SameAnswer {
                    row: *number,
                    answer: answers[0].clone(),
                });
            }
        }
    }
    let same_answer_total = same_answer.len();
    same_answer.truncate(MAX_PEOPLE);

    let mut odd: Vec<OddValue> = vec![];
    let mut point_out = |i: usize, v: f64, reason: &'static str| {
        let column = &data.summary.columns[i].key;
        if odd.iter().any(|o| o.column == *column && o.value == v) {
            return;
        }
        let at: Vec<usize> = (0..rows)
            .filter(|row| value(i, *row) == Some(v))
            .map(|row| data.row_numbers[row])
            .collect();
        odd.push(OddValue {
            column: column.clone(),
            value: v,
            reason,
            count: at.len(),
            rows: at.into_iter().take(MAX_LISTED).collect(),
        });
    };
    for (i, col) in data.summary.columns.iter().enumerate().take(columns) {
        for v in &col.suspect_codes {
            point_out(i, *v, "code");
        }
    }
    for run in &runs {
        for (i, v) in beyond_scale(data, run) {
            point_out(i, v, "scale");
        }
    }
    for (i, col) in data.summary.columns.iter().enumerate().take(columns) {
        let measured = col.kind == ColumnKind::Numeric && !col.labelled && !items.contains(&i);
        if measured {
            for v in far_values(&data.columns[i].values).into_iter().take(5) {
                point_out(i, v, "far");
            }
        }
    }

    let several = several(data, columns);
    let mut spellings = vec![];
    let mut small_groups = vec![];
    for (i, col) in data.summary.columns.iter().enumerate().take(columns) {
        if col.kind == ColumnKind::Text && col.distinct <= 200 {
            let mut counts: BTreeMap<i64, usize> = BTreeMap::new();
            for code in data.columns[i].values.iter().flatten() {
                *counts.entry(*code as i64).or_default() += 1;
            }
            let mut alike: BTreeMap<String, Vec<(String, usize)>> = BTreeMap::new();
            // A number beside a word that looks like it, such as 30 and "30?", is not the same answer.
            let numbers = data.file().unwrap_or(data).number_texts(&col.key);
            // A way that only people wrote who were left out is not among the counts.
            for (code, count) in counts {
                let text = &data.columns[i].labels[&code];
                let key = plain(text);
                if !key.is_empty() && !numbers.contains(text) {
                    alike.entry(key).or_default().push((text.clone(), count));
                }
            }
            spellings.extend(alike.into_values().filter(|t| t.len() > 1).map(|ways| {
                let (texts, counts) = ways.into_iter().unzip();
                Spelling {
                    column: col.key.clone(),
                    texts,
                    counts,
                }
            }));
        }
        let groups = (col.kind == ColumnKind::Text || col.labelled)
            && (2..=10).contains(&col.distinct)
            && several.iter().all(|s| s.column != col.key)
            && !items.contains(&i);
        if groups {
            small_groups.extend(
                col.answers
                    .iter()
                    .filter(|a| a.count < SMALL_GROUP)
                    .map(|a| SmallGroup {
                        column: col.key.clone(),
                        text: a.text.clone(),
                        count: a.count,
                    }),
            );
        }
    }
    spellings.truncate(MAX_LISTED);
    small_groups.truncate(MAX_LISTED);

    DataCheck {
        token: data.summary.token.clone(),
        incomplete,
        incomplete_total,
        counted_columns: counted.len(),
        repeated,
        repeated_total,
        repeated_in,
        twice,
        several,
        below: still(&data.below),
        hidden: still(&data.hidden),
        compared_columns: if compared.len() >= MIN_ITEMS {
            compared.len()
        } else {
            0
        },
        same_answer,
        same_answer_total,
        items: if items.len() >= MIN_ITEMS {
            items.len()
        } else {
            0
        },
        odd,
        spellings,
        small_groups,
    }
}
