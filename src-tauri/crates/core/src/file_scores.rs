//! What a file already holds of earlier work: the scores that somebody calculated in SPSS or Excel, and the
//! items behind each of them. It only reads the numbers. A score counts as found when its items give it again
//! for nearly every person, so a name or a place in the file is never enough.

use crate::dataset::{ColumnKind, Dataset};
use serde::Serialize;

/// Below this many people a few columns can fit by chance.
const MIN_ROWS: usize = 20;
/// Items offer a few answers in whole numbers.
const MAX_ANSWERS: usize = 11;
const MAX_POOL: usize = 400;
const MAX_SCORES: usize = 60;
const MAX_FIT_ROWS: usize = 600;
const MAX_STEPS: usize = 120;
/// Somebody may have corrected an answer after the score was calculated.
const AGREEING_SHARE: f64 = 0.95;
const MAX_LISTED: usize = 30;
const USUAL_SHARE: f64 = 0.8;

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub copies: Vec<ItemCopy>,
    pub scores: Vec<FoundScore>,
}

impl Found {
    pub fn is_empty(&self) -> bool {
        self.copies.is_empty() && self.scores.is_empty()
    }
}

/// A column with the answers of another one, turned round (5 for 1, 4 for 2) or as they are.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ItemCopy {
    pub column: String,
    pub of: String,
    pub turned: bool,
}

/// A column of the file that is the mean or the sum of others.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FoundScore {
    pub column: String,
    /// The items, or the scores when `of_scores`. An item with a turned copy stands as people answered it.
    pub items: Vec<String>,
    pub reversed: Vec<String>,
    pub of_scores: bool,
    /// The sum of the answers and not their mean.
    pub sum: bool,
    /// The lowest and the highest answer that the items offer.
    pub min: i64,
    pub max: i64,
    /// The share of items that a person must have answered, as the file has it.
    pub min_answered: f64,
    /// People with empty answers whose sum was made without them, so it is too low.
    pub short: usize,
    /// People in whose score a number such as 99 counts as an answer.
    pub codes_counted: usize,
    /// Items that count as they are, although the file has a turned copy of them.
    pub unturned: Vec<String>,
    /// Rows where the items give another number than the file.
    pub differing: Vec<usize>,
    pub differing_total: usize,
}

struct Item {
    column: usize,
    /// The sum of the two ends when a turned copy is in the file.
    ends: Option<f64>,
}

/// A fit of one score: the places of its items in the pool, which are turned round, and how it was made.
struct Fit {
    items: Vec<(usize, bool)>,
    /// Lowest and highest answer together, as the turned items need it.
    ends: f64,
    sum: bool,
}

type Values = [Option<f64>];

fn whole(values: &Values) -> bool {
    values.iter().flatten().all(|v| v.fract() == 0.0)
}

/// How far a number of the file can be from the exact one: half of its last digit when it was rounded.
fn rounding(values: &Values) -> f64 {
    let digits = |v: &f64| {
        (0..=9).find(|d| {
            let scaled = v * 10f64.powi(*d);
            (scaled - scaled.round()).abs() < 1e-6
        })
    };
    let most = values
        .iter()
        .flatten()
        .map(digits)
        .max_by_key(|d| d.unwrap_or(10));
    match most.flatten() {
        // Whole numbers and halves are exact; so is a number with all its digits.
        Some(d @ 1..=6) => 0.5 * 10f64.powi(-d) + 1e-6,
        _ => 1e-6,
    }
}

/// The columns that go into the score, by taking the one that explains most of what is left each time.
/// Columns that were taken by mistake end with a weight of nothing. `rows` have all the values.
fn weights(pool: &[&Values], score: &Values, rows: &[usize], close: f64) -> Vec<(usize, f64)> {
    let centred = |values: &Values| -> Vec<f64> {
        let v: Vec<f64> = rows.iter().map(|r| values[*r].unwrap_or(0.0)).collect();
        let mean = v.iter().sum::<f64>() / v.len() as f64;
        v.into_iter().map(|x| x - mean).collect()
    };
    let dot = |a: &[f64], b: &[f64]| a.iter().zip(b).map(|(a, b)| a * b).sum::<f64>();
    let columns: Vec<Vec<f64>> = pool.iter().map(|c| centred(c)).collect();
    let lengths: Vec<f64> = columns.iter().map(|c| dot(c, c).sqrt()).collect();
    let mut left = centred(score);
    // The columns taken, each as its own direction, with how it came from the ones before it.
    let mut taken: Vec<(usize, Vec<f64>, Vec<f64>, f64)> = vec![];
    let most = MAX_STEPS.min(rows.len().saturating_sub(8)).min(pool.len());
    let mut used = vec![false; pool.len()];
    while taken.len() < most && left.iter().any(|v| v.abs() > close) {
        let best = (0..pool.len())
            .filter(|j| !used[*j] && lengths[*j] > 1e-9)
            .map(|j| (j, dot(&columns[j], &left).abs() / lengths[j]))
            .max_by(|a, b| a.1.total_cmp(&b.1));
        let Some((j, _)) = best.filter(|b| b.1 > 1e-9) else {
            break;
        };
        used[j] = true;
        let mut own = columns[j].clone();
        let mut shares = vec![];
        for (_, direction, _, _) in &taken {
            let share = dot(direction, &own);
            own.iter_mut()
                .zip(direction)
                .for_each(|(o, d)| *o -= share * d);
            shares.push(share);
        }
        let length = dot(&own, &own).sqrt();
        if length < 1e-7 * lengths[j] {
            continue;
        }
        own.iter_mut().for_each(|v| *v /= length);
        let along = dot(&own, &left);
        left.iter_mut().zip(&own).for_each(|(l, d)| *l -= along * d);
        shares.extend([length, along]);
        taken.push((j, own, shares, 0.0));
    }
    for i in (0..taken.len()).rev() {
        let along = taken[i].2[i + 1];
        let later: f64 = (i + 1..taken.len())
            .map(|k| taken[k].2[i] * taken[k].3)
            .sum();
        taken[i].3 = (along - later) / taken[i].2[i];
    }
    taken.into_iter().map(|(j, _, _, w)| (j, w)).collect()
}

/// What the items give for one person, and how many of them were answered.
fn made(fit: &Fit, pool: &[&Values], row: usize) -> (Option<f64>, usize) {
    let answers = fit.items.iter().filter_map(|(j, turned)| {
        let v = pool[*j][row]?;
        Some(if *turned { fit.ends - v } else { v })
    });
    let answers: Vec<f64> = answers.collect();
    let sum: f64 = answers.iter().sum();
    let value = match fit.sum {
        true => sum,
        false => sum / answers.len() as f64,
    };
    ((!answers.is_empty()).then_some(value), answers.len())
}

/// The items whose mean or sum the score is; `None` when no set of them gives it.
fn fit(pool: &[&Values], score: &Values) -> Option<Fit> {
    let n = score.len();
    let close = rounding(score);
    let filled = |c: &Values| c.iter().flatten().count() as f64 / n as f64;
    let mut before = usize::MAX;
    // An item that many left empty would leave no person with all answers.
    for least in [0.5, 0.8, 0.9, 0.95, 0.98, 1.0] {
        let places: Vec<usize> = (0..pool.len())
            .filter(|j| filled(pool[*j]) >= least)
            .collect();
        if places.len() < 2 || places.len() == before {
            continue;
        }
        let some: Vec<&Values> = places.iter().map(|j| pool[*j]).collect();
        let rows: Vec<usize> = (0..n)
            .filter(|r| score[*r].is_some() && some.iter().all(|c| c[*r].is_some()))
            .collect();
        if rows.len() < MIN_ROWS {
            continue;
        }
        before = places.len();
        let step = rows.len().div_ceil(MAX_FIT_ROWS);
        let rows: Vec<usize> = rows.into_iter().step_by(step).collect();
        let found = weights(&some, score, &rows, close);
        let top = found.iter().map(|w| w.1.abs()).fold(0.0, f64::max);
        let mut chosen: Vec<(usize, f64)> = found
            .into_iter()
            .filter(|w| w.1.abs() > 0.5 * top)
            .map(|(j, w)| (places[j], w))
            .collect();
        chosen.sort_by_key(|c| c.0);
        let count = chosen.len() as f64;
        let near = |size: f64| chosen.iter().all(|c| (c.1.abs() / size - 1.0).abs() < 0.2);
        let sum = near(1.0);
        if chosen.len() < 2 || !(sum || near(1.0 / count)) {
            continue;
        }
        let items: Vec<(usize, bool)> = chosen.iter().map(|c| (c.0, c.1 < 0.0)).collect();
        let turned = items.iter().filter(|i| i.1).count() as f64;
        let mut fit = Fit {
            items,
            ends: 0.0,
            sum,
        };
        if turned > 0.0 {
            // What is missing from every score is the same number for each turned item. Half of the people
            // agree on it, also when a few scores are out of date.
            let mut missing: Vec<f64> = rows
                .iter()
                .filter_map(|r| Some(score[*r]? - made(&fit, pool, *r).0?))
                .map(|gap| gap * if sum { 1.0 } else { count } / turned)
                .collect();
            missing.sort_by(f64::total_cmp);
            fit.ends = missing[missing.len() / 2].round();
        }
        return Some(fit);
    }
    None
}

/// Checks a fit with every person of the file.
fn checked(
    data: &Dataset,
    fit: &Fit,
    pool: &[&Values],
    column: usize,
    keys: &[usize],
) -> Option<FoundScore> {
    let score = &data.columns[column].values;
    let close = rounding(score);
    let all = fit.items.len();
    let agrees = |a: f64, b: f64| (a - b).abs() <= close + 1e-9 * b.abs();
    let (mut with, mut compared, mut short) = (0, 0, 0);
    let mut differing = vec![];
    // The fewest answers with a score, and the most without one.
    let (mut fewest, mut most) = (all, 0);
    for (row, value) in score.iter().enumerate() {
        let (made, answered) = made(fit, pool, row);
        let Some(value) = value else {
            if answered < all {
                most = most.max(answered);
            }
            continue;
        };
        compared += 1;
        if made.is_some_and(|m| agrees(m, *value)) {
            with += 1;
            fewest = fewest.min(answered);
            short += usize::from(fit.sum && answered < all);
        } else {
            differing.push(data.row_numbers[row]);
        }
    }
    if compared < MIN_ROWS || (with as f64) < AGREEING_SHARE * compared as f64 {
        return None;
    }
    let usual = ((USUAL_SHARE * all as f64 - 1e-9).ceil() as usize).max(1);
    let fits = |needed: usize| most < needed && needed <= fewest;
    let min_answered = match () {
        // A sum of fewer answers is too low, so its rule is none to follow. Or nobody left an item empty, or
        // the usual rule gives a score to the same people.
        _ if short > 0 || fits(usual) => USUAL_SHARE,
        _ if most < fewest => fewest as f64 / all as f64,
        _ => USUAL_SHARE,
    };
    let key = |j: usize| data.summary.columns[keys[j]].key.clone();
    Some(FoundScore {
        column: data.summary.columns[column].key.clone(),
        items: fit.items.iter().map(|i| key(i.0)).collect(),
        reversed: (fit.items.iter().filter(|i| i.1))
            .map(|i| key(i.0))
            .collect(),
        of_scores: false,
        sum: fit.sum,
        min: 0,
        max: 0,
        min_answered,
        short,
        codes_counted: 0,
        unturned: vec![],
        differing_total: differing.len(),
        differing,
    })
}

/// The ends of the scale. The answers seen need not reach both; the two together are known when an item is turned.
fn ends_of(low: f64, high: f64, together: Option<f64>) -> (i64, i64) {
    let top = [3.0, 5.0, 7.0, 10.0].into_iter().find(|t| high <= *t);
    let usual = (low.min(1.0), top.unwrap_or(high));
    let (min, max) = match together {
        Some(t) if usual.0 + usual.1 != t => {
            let min = low.min(t - high);
            (min, t - min)
        }
        _ => usual,
    };
    (min as i64, max as i64)
}

/// The items of the file, each once, and the copies of them.
fn items(data: &Dataset, columns: usize) -> (Vec<Item>, Vec<ItemCopy>) {
    let about = &data.summary.columns;
    let few = |i: &usize| {
        let c = &about[*i];
        let values = &data.columns[*i].values;
        c.kind == ColumnKind::Numeric
            && (2..=MAX_ANSWERS + c.suspect_codes.len()).contains(&c.distinct)
            && c.valid >= MIN_ROWS
            && whole(values)
    };
    let (mut items, mut copies): (Vec<Item>, Vec<ItemCopy>) = (vec![], vec![]);
    for i in (0..columns).filter(few).take(MAX_POOL) {
        let mine = &data.columns[i].values;
        let same = items.iter_mut().find_map(|item| {
            let first = &data.columns[item.column].values;
            let pairs = || first.iter().zip(mine).filter_map(|(a, b)| a.zip(*b));
            let (a, b) = pairs().next()?;
            let ends = a + b;
            let turned = pairs().all(|(a, b)| a + b == ends);
            let alike = pairs().all(|(a, b)| a == b);
            ((turned || alike) && pairs().count() >= MIN_ROWS).then(|| {
                if turned {
                    item.ends = Some(ends);
                }
                (item.column, turned)
            })
        });
        match same {
            Some((of, turned)) => {
                // Two answers, such as yes and no, are often each other's opposite by nature.
                if about[i].distinct > 2 {
                    copies.push(ItemCopy {
                        column: about[i].key.clone(),
                        of: about[of].key.clone(),
                        turned,
                    });
                }
            }
            None => items.push(Item {
                column: i,
                ends: None,
            }),
        }
    }
    (items, copies)
}

/// Looks through the columns of the file. The answers of the person are read as the file has them.
pub fn look(data: &Dataset) -> Found {
    let about = &data.summary.columns;
    let columns = about.iter().take_while(|c| c.origin.is_none()).count();
    if data.summary.rows < MIN_ROWS {
        return Found::default();
    }
    let (mut items, copies) = items(data, columns);
    let high = |i: usize| about[i].high.unwrap_or(0.0);
    // Most items end at the same number. A column that goes further can be a sum of them.
    let mut tops: Vec<f64> = items.iter().map(|i| high(i.column)).collect();
    tops.sort_by(f64::total_cmp);
    let top = tops.get(tops.len() / 2).copied().unwrap_or(0.0);
    let (own, further): (Vec<usize>, Vec<usize>) = (0..columns)
        .filter(|i| {
            let c = &about[*i];
            c.kind == ColumnKind::Numeric && !c.labelled && c.distinct > 3 && c.valid >= MIN_ROWS
        })
        .filter(|i| high(*i) > top || !whole(&data.columns[*i].values))
        .partition(|i| items.iter().all(|item| item.column != *i));
    let mut scores: Vec<FoundScore> = vec![];
    let mut rest = vec![];
    for column in further.into_iter().chain(own).take(MAX_SCORES) {
        let pool: Vec<&Item> = (items.iter())
            .filter(|i| {
                i.column != column
                    && (high(i.column) <= top || !whole(&data.columns[column].values))
            })
            .collect();
        let values: Vec<&Values> = (pool.iter())
            .map(|i| data.columns[i.column].values.as_slice())
            .collect();
        let keys: Vec<usize> = pool.iter().map(|i| i.column).collect();
        let found = fit(&values, &data.columns[column].values)
            .and_then(|f| Some((checked(data, &f, &values, column, &keys)?, f)));
        let Some((mut score, fit)) = found else {
            rest.push(column);
            continue;
        };
        let counted = |v: f64, i: usize| !about[i].suspect_codes.contains(&v);
        let answers: Vec<f64> = (fit.items.iter())
            .flat_map(|(j, _)| {
                let given = data.columns[keys[*j]].values.iter().flatten();
                given.copied().filter(|v| counted(*v, keys[*j]))
            })
            .collect();
        let low = answers.iter().copied().fold(f64::MAX, f64::min);
        let far = answers.iter().copied().fold(f64::MIN, f64::max);
        let turned = !score.reversed.is_empty();
        let together = (fit.items.iter())
            .find_map(|(j, _)| pool[*j].ends)
            .or(turned.then_some(fit.ends));
        (score.min, score.max) = ends_of(low, far, together);
        score.codes_counted = (0..data.summary.rows)
            .filter(|row| {
                !score.differing.contains(&data.row_numbers[*row])
                    && data.columns[column].values[*row].is_some()
                    && (fit.items.iter()).any(|(j, _)| {
                        let given = data.columns[keys[*j]].values[*row];
                        given.is_some_and(|v| !counted(v, keys[*j]))
                    })
            })
            .count();
        score.unturned = (fit.items.iter())
            .filter(|(j, turned)| !turned && turned_copy(&copies, &about[keys[*j]].key))
            .map(|(j, _)| about[keys[*j]].key.clone())
            .collect();
        items.retain(|i| i.column != column);
        scores.push(score);
    }
    let of_scores = totals(data, &scores, rest);
    scores.extend(of_scores);
    let place = |s: &FoundScore| data.index_of(&s.column);
    scores.sort_by_key(place);
    // All of them were needed until here, to know in whose score a code counts.
    scores
        .iter_mut()
        .for_each(|s| s.differing.truncate(MAX_LISTED));
    Found { copies, scores }
}

fn turned_copy(copies: &[ItemCopy], key: &str) -> bool {
    copies.iter().any(|c| c.turned && c.of == key)
}

/// Means of the scores that were found, such as the whole questionnaire from its axes.
fn totals(data: &Dataset, scores: &[FoundScore], rest: Vec<usize>) -> Vec<FoundScore> {
    let parts: Vec<&FoundScore> = scores.iter().filter(|s| !s.sum).collect();
    let keys: Vec<usize> = (parts.iter())
        .filter_map(|s| data.index_of(&s.column))
        .collect();
    let values: Vec<&Values> = (keys.iter())
        .map(|i| data.columns[*i].values.as_slice())
        .collect();
    let mut found = vec![];
    for column in rest.into_iter().filter(|_| parts.len() > 1) {
        let Some(fit) = fit(&values, &data.columns[column].values) else {
            continue;
        };
        if fit.sum || fit.items.iter().any(|i| i.1) {
            continue;
        }
        let Some(mut score) = checked(data, &fit, &values, column, &keys) else {
            continue;
        };
        let ends: Vec<(i64, i64)> = (fit.items.iter())
            .map(|(j, _)| (parts[*j].min, parts[*j].max))
            .collect();
        if ends.iter().any(|e| *e != ends[0]) {
            continue;
        }
        (score.min, score.max) = ends[0];
        score.of_scores = true;
        found.push(score);
    }
    found
}
