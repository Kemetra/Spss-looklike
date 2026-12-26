//! One look at a column, or at two side by side, before an analysis: how often each answer comes, and a few
//! numbers. It counts the data as they are prepared today. Nothing here is saved, tested or advised.

use crate::dataset::{ColumnKind, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::prepare::index;
use serde::Serialize;
use std::collections::BTreeMap;

/// More answers than this are no picture.
const MOST_ANSWERS: usize = 15;
/// A group of fewer people is counted, and its numbers are not shown.
const FEWEST: usize = 5;
/// More different pairs of numbers than this are gathered on a grid of so many steps each way.
const MOST_POINTS: usize = 400;
const GRID: f64 = 40.0;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnsLook {
    pub token: String,
    /// Everyone in the data today, and how many the person left out.
    pub people: usize,
    pub left_out: usize,
    pub columns: Vec<OneColumn>,
    pub pair: Option<Pair>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OneColumn {
    pub key: String,
    pub answered: usize,
    pub missing: usize,
    /// `None` for words.
    pub numbers: Option<Numbers>,
    /// Every answer in its order. In a column of words only those that several people gave.
    pub answers: Vec<Answer>,
    /// The other answers of a column of words: how many there are, and how many people gave them. Their
    /// words are not told.
    pub others: Option<Others>,
    /// The bars of a column of numbers that are no answers to choose from.
    pub steps: Option<Steps>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Answer {
    pub text: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Others {
    pub answers: usize,
    pub people: usize,
}

/// The same numbers as those of the analysis "descriptives", which R calculates.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Numbers {
    pub min: f64,
    pub q1: f64,
    pub median: f64,
    pub q3: f64,
    pub max: f64,
    pub mean: f64,
    /// `None` for one person.
    pub sd: Option<f64>,
}

/// Bar `i` holds the numbers from `start + i * step` to less than the next one. The last bar holds its end too.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Steps {
    pub start: f64,
    pub step: f64,
    /// Only whole numbers, so that a bar of 5 holds 20 to 24.
    pub whole: bool,
    pub bars: Vec<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Pair {
    /// Two columns of numbers: how many people stand at each place, and the second column along the first.
    Cloud {
        people: usize,
        cells: Vec<Cell>,
        /// The places are middles of small squares, because there are many.
        gathered: bool,
        along: Vec<Group>,
    },
    /// Numbers beside answers. `by`: the place of the column with the answers.
    Boxes {
        people: usize,
        by: usize,
        groups: Vec<Group>,
        small: Small,
    },
    /// Answers beside answers: how many people of each row gave each answer of the second column.
    Answers {
        people: usize,
        keys: Vec<String>,
        /// The last key stands for the other answers in words.
        others: bool,
        rows: Vec<Counts>,
        small: Small,
    },
    /// A column whose answers are too many or all different.
    None { column: String },
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Cell {
    pub x: f64,
    pub y: f64,
    pub n: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct Group {
    /// The answer, or nothing for a step of numbers.
    pub text: Option<String>,
    pub people: usize,
    /// `None` for a small group.
    pub numbers: Option<Numbers>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Counts {
    pub text: String,
    pub people: usize,
    pub counts: Vec<usize>,
}

/// Groups that are too small to be drawn, and the people in them.
#[derive(Debug, Clone, Copy, Default, Serialize, PartialEq)]
pub struct Small {
    pub groups: usize,
    pub people: usize,
}

/// `keys`: one column or two.
pub fn look(data: &Dataset, keys: &[String]) -> CoreResult<ColumnsLook> {
    let places = keys.iter().take(2).map(|key| index(data, key));
    let mut places = places.collect::<CoreResult<Vec<usize>>>()?;
    places.dedup();
    if places.is_empty() {
        return Err(CoreError::data("unknown_column", ""));
    }
    let columns: Vec<OneColumn> = places.iter().map(|i| one(data, *i)).collect();
    let pair = (places.len() == 2).then(|| pair(data, &places, &columns));
    Ok(ColumnsLook {
        token: data.summary.token.clone(),
        people: data.summary.rows,
        left_out: data.summary.excluded.as_ref().map_or(0, |e| e.total),
        columns,
        pair,
    })
}

fn one(data: &Dataset, i: usize) -> OneColumn {
    let about = &data.summary.columns[i];
    let mut values: Vec<f64> = data.columns[i].values.iter().flatten().copied().collect();
    values.sort_by(f64::total_cmp);
    let words = about.kind == ColumnKind::Text;
    let answers = listed(data, i, &values);
    let told: usize = answers.iter().map(|a| a.1.count).sum();
    let steps = (!data.is_categorical(i) && !values.is_empty()).then(|| steps(&values));
    OneColumn {
        key: about.key.clone(),
        answered: values.len(),
        missing: data.summary.rows - values.len(),
        numbers: if words { None } else { numbers(&values) },
        others: (words && told < values.len()).then(|| Others {
            answers: about.distinct - answers.len(),
            people: values.len() - told,
        }),
        answers: answers.into_iter().map(|a| a.1).collect(),
        steps,
    }
}

/// The answers to draw as bars, in their order. An answer in words that one person wrote is not told.
fn listed(data: &Dataset, i: usize, sorted: &[f64]) -> Vec<(f64, Answer)> {
    if !data.is_categorical(i) {
        return vec![];
    }
    let words = data.summary.columns[i].kind == ColumnKind::Text;
    let mut answers: Vec<(f64, Answer)> = Vec::new();
    for same in sorted.chunk_by(|a, b| a == b) {
        if !words || same.len() > 1 {
            let text = data.value_text(i, same[0]);
            let count = same.len();
            answers.push((same[0], Answer { text, count }));
        }
    }
    if answers.len() > MOST_ANSWERS {
        answers.clear();
    }
    answers
}

/// The rules of R's `mean`, `sd` and `quantile(type = 6)`, for numbers in their order.
fn numbers(sorted: &[f64]) -> Option<Numbers> {
    let n = sorted.len();
    let (min, max) = (*sorted.first()?, *sorted.last()?);
    let first = sorted.iter().sum::<f64>() / n as f64;
    // R adds what the first division lost.
    let mean = first + sorted.iter().map(|v| v - first).sum::<f64>() / n as f64;
    let squares: f64 = sorted.iter().map(|v| (v - mean).powi(2)).sum();
    let at = |part: f64| {
        let place = (part * (n + 1) as f64).clamp(1.0, n as f64);
        let below = place.floor() as usize;
        let next = sorted[below.min(n - 1)];
        sorted[below - 1] + (place - below as f64) * (next - sorted[below - 1])
    };
    Some(Numbers {
        min,
        q1: at(0.25),
        median: at(0.5),
        q3: at(0.75),
        max,
        mean,
        sd: (n > 1).then(|| (squares / (n - 1) as f64).sqrt()),
    })
}

/// Bars of one easy width, more of them for more people.
fn steps(sorted: &[f64]) -> Steps {
    let (low, high) = (sorted[0], sorted[sorted.len() - 1]);
    let whole = sorted.iter().all(|v| v.fract() == 0.0);
    let wanted = ((sorted.len() as f64).log2().ceil() + 1.0).clamp(5.0, 20.0);
    let raw = (high - low) / wanted;
    if raw <= 0.0 {
        let bars = vec![sorted.len()];
        return Steps {
            start: low,
            step: 1.0,
            whole,
            bars,
        };
    }
    let ten = 10f64.powf(raw.log10().floor());
    let easy = [1.0, 2.0, 2.5, 5.0, 10.0].map(|s| s * ten);
    let fits = |s: &f64| *s >= raw * (1.0 - 1e-9) && (!whole || (*s >= 1.0 && s.fract() == 0.0));
    let step = easy.into_iter().find(fits).unwrap_or(1.0);
    let first = (low / step + 1e-9).floor();
    let place = |v: f64| ((v / step + 1e-9).floor() - first) as usize;
    let mut bars = vec![0; place(high) + 1];
    for v in sorted {
        bars[place(*v)] += 1;
    }
    // The end of a scale belongs to the bar below it. Whole numbers have a bar of their own.
    if !whole && bars.len() > 1 && (high / step - (high / step).round()).abs() < 1e-9 {
        let end = bars.pop().unwrap_or(0);
        *bars.last_mut().expect("another bar") += end;
    }
    Steps {
        start: first * step,
        step,
        whole,
        bars,
    }
}

impl Steps {
    fn place(&self, v: f64) -> usize {
        let place = ((v - self.start) / self.step + 1e-9).floor().max(0.0) as usize;
        place.min(self.bars.len() - 1)
    }
}

fn pair(data: &Dataset, places: &[usize], columns: &[OneColumn]) -> Pair {
    let values = |c: usize| &data.columns[places[c]].values;
    let both: Vec<(f64, f64)> = (values(0).iter().zip(values(1)))
        .filter_map(|(a, b)| Some(((*a)?, (*b)?)))
        .collect();
    let bare = columns
        .iter()
        .find(|c| c.steps.is_none() && c.answers.is_empty());
    if let Some(column) = bare {
        let column = column.key.clone();
        return Pair::None { column };
    }
    match (&columns[0].steps, &columns[1].steps) {
        (Some(x), Some(_)) => cloud(&both, x),
        (None, None) => answers(data, places, &both),
        (first, _) => {
            let by = usize::from(first.is_some());
            let of = |(a, b): &(f64, f64)| if by == 0 { (*a, *b) } else { (*b, *a) };
            boxes(
                data,
                places[by],
                by,
                both.iter().map(of).collect(),
                both.len(),
            )
        }
    }
}

/// The people of each group, in the order of the groups.
fn grouped(pairs: &[(f64, f64)]) -> BTreeMap<u64, (f64, Vec<f64>)> {
    let mut groups: BTreeMap<u64, (f64, Vec<f64>)> = BTreeMap::new();
    for (group, v) in pairs {
        // Adding zero turns -0 into 0.
        let known = groups.entry((group + 0.0).to_bits());
        known.or_insert((*group, vec![])).1.push(*v);
    }
    groups
}

fn in_order(pairs: &[(f64, f64)]) -> Vec<(f64, Vec<f64>)> {
    let mut groups: Vec<(f64, Vec<f64>)> = grouped(pairs).into_values().collect();
    groups.sort_by(|a, b| a.0.total_cmp(&b.0));
    groups
}

impl Small {
    /// Keeps the groups that are large enough.
    fn without(groups: Vec<(f64, Vec<f64>)>) -> (Vec<(f64, Vec<f64>)>, Self) {
        let (kept, small): (Vec<_>, Vec<_>) =
            groups.into_iter().partition(|(_, v)| v.len() >= FEWEST);
        let people = small.iter().map(|(_, v)| v.len()).sum();
        let groups = small.len();
        (kept, Self { groups, people })
    }
}

fn group(text: Option<String>, mut values: Vec<f64>) -> Group {
    values.sort_by(f64::total_cmp);
    Group {
        text,
        people: values.len(),
        numbers: (values.len() >= FEWEST).then(|| numbers(&values)).flatten(),
    }
}

fn boxes(data: &Dataset, column: usize, by: usize, pairs: Vec<(f64, f64)>, people: usize) -> Pair {
    let (kept, small) = Small::without(in_order(&pairs));
    let groups = kept
        .into_iter()
        .map(|(v, values)| group(Some(data.value_text(column, v)), values))
        .collect();
    Pair::Boxes {
        people,
        by,
        groups,
        small,
    }
}

fn answers(data: &Dataset, places: &[usize], both: &[(f64, f64)]) -> Pair {
    let mut second: Vec<f64> = data.columns[places[1]]
        .values
        .iter()
        .flatten()
        .copied()
        .collect();
    second.sort_by(f64::total_cmp);
    let keys = listed(data, places[1], &second);
    let (kept, small) = Small::without(in_order(both));
    let mut rows: Vec<Counts> = kept
        .into_iter()
        .map(|(v, values)| {
            let mut counts = vec![0; keys.len() + 1];
            for given in &values {
                let place = keys.iter().position(|(key, _)| key == given);
                counts[place.unwrap_or(keys.len())] += 1;
            }
            Counts {
                text: data.value_text(places[0], v),
                people: values.len(),
                counts,
            }
        })
        .collect();
    let others = rows.iter().any(|r| r.counts[keys.len()] > 0);
    if !others {
        rows.iter_mut().for_each(|r| r.counts.truncate(keys.len()));
    }
    Pair::Answers {
        people: both.len(),
        keys: keys.into_iter().map(|(_, a)| a.text).collect(),
        others,
        rows,
        small,
    }
}

fn cloud(both: &[(f64, f64)], along: &Steps) -> Pair {
    let count = |points: &mut dyn Iterator<Item = (f64, f64)>| {
        let mut cells: BTreeMap<(u64, u64), Cell> = BTreeMap::new();
        for (x, y) in points {
            let (x, y) = (x + 0.0, y + 0.0);
            let cell = cells.entry((x.to_bits(), y.to_bits()));
            cell.or_insert(Cell { x, y, n: 0 }).n += 1;
        }
        cells.into_values().collect::<Vec<Cell>>()
    };
    let mut cells = count(&mut both.iter().copied());
    let gathered = cells.len() > MOST_POINTS;
    if gathered {
        let ends = |of: fn(&(f64, f64)) -> f64| {
            let values = both.iter().map(of);
            values.fold((f64::INFINITY, f64::NEG_INFINITY), |(a, b), v| {
                (a.min(v), b.max(v))
            })
        };
        let (xs, ys) = (ends(|p| p.0), ends(|p| p.1));
        let middle = |v: f64, (low, high): (f64, f64)| {
            let size = (high - low) / GRID;
            if size <= 0.0 {
                return v;
            }
            low + (((v - low) / size).floor().min(GRID - 1.0) + 0.5) * size
        };
        cells = count(&mut both.iter().map(|(x, y)| (middle(*x, xs), middle(*y, ys))));
    }
    let mut parts: Vec<Vec<f64>> = vec![vec![]; along.bars.len()];
    for (x, y) in both {
        parts[along.place(*x)].push(*y);
    }
    Pair::Cloud {
        people: both.len(),
        cells,
        gathered,
        along: parts
            .into_iter()
            .map(|values| group(None, values))
            .collect(),
    }
}
