//! Two people who answered about the same unit, such as the mother and the father of one family, in
//! one row. It is the last step of the preparation: scores are made for each person first.

use crate::dataset::{Column, ColumnKind, ColumnSummary, Dataset};
use crate::error::{CoreError, CoreResult};
use crate::prepare::{Origin, Words};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

const MAX_LISTED: usize = 30;
/// Added to the key of a column for the first and the second person: `S1` gives `S1a` and `S1b`.
const SIDES: [&str; 2] = ["a", "b"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Join {
    /// The file's column that names the unit, and the one that says who the person is.
    pub unit: String,
    pub role: String,
    /// The two answers in the role column, as text.
    pub first: String,
    pub second: String,
}

/// What joining did. Nothing is left out silently.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Joined {
    pub unit: String,
    pub role: String,
    pub roles: [String; 2],
    pub units: usize,
    /// Units without exactly one person in each role.
    pub left_out: Vec<LeftOut>,
    pub left_out_total: usize,
    /// Rows without a unit, or with neither of the two roles.
    pub other_rows: usize,
    /// The names of the columns of the file itself, which the joined data no longer shows as they were.
    pub file_columns: Vec<String>,
    /// All columns as they were with one person in each row, so that what they mean is not lost.
    pub before: Vec<ColumnSummary>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct LeftOut {
    pub unit: String,
    pub rows: Vec<usize>,
}

fn on_side(key: &str, side: usize) -> String {
    format!("{key}{}", SIDES[side])
}

/// The same origin for one person's column. Its sources have the same ending.
fn origin_on_side(origin: &Origin, side: usize) -> Origin {
    let mut origin = origin.clone();
    match &mut origin {
        Origin::Coded { from, .. } | Origin::Reversed { from, .. } | Origin::Theme { from, .. } => {
            *from = on_side(from, side)
        }
        Origin::Score { items, .. } | Origin::Pair { items, .. } => {
            items.iter_mut().for_each(|k| *k = on_side(k, side));
        }
        Origin::Difference { .. } => {}
    }
    origin
}

fn unique(taken: &mut BTreeSet<String>, name: String) -> String {
    let mut candidate = name.clone();
    let mut copy = 2;
    while !taken.insert(candidate.clone()) {
        candidate = format!("{name} ({copy})");
        copy += 1;
    }
    candidate
}

pub fn join(people: &Dataset, wanted: &Join, words: &Words) -> CoreResult<Dataset> {
    let find = |key: &str| {
        people
            .index_of(key)
            .filter(|i| people.summary.columns[*i].origin.is_none())
            .ok_or_else(|| CoreError::data("unknown_column", ""))
    };
    let (unit, role) = (find(&wanted.unit)?, find(&wanted.role)?);
    if unit == role || wanted.first == wanted.second {
        return Err(CoreError::data("join_choices", ""));
    }

    let side_of = |row: usize| {
        let text = people.value_text(role, people.columns[role].values[row]?);
        [&wanted.first, &wanted.second]
            .iter()
            .position(|r| **r == text)
    };
    // Units in the order of the file.
    let mut order: Vec<u64> = vec![];
    let mut rows_of: BTreeMap<u64, [Vec<usize>; 2]> = BTreeMap::new();
    let mut other_rows = 0;
    for (row, name) in people.columns[unit].values.iter().enumerate() {
        let (Some(name), Some(side)) = (*name, side_of(row)) else {
            other_rows += 1;
            continue;
        };
        let id = (name + 0.0).to_bits();
        rows_of.entry(id).or_insert_with(|| {
            order.push(id);
            Default::default()
        })[side]
            .push(row);
    }
    let mut pairs: Vec<[usize; 2]> = vec![];
    let mut left_out = vec![];
    for id in order {
        let sides = &rows_of[&id];
        if let ([a], [b]) = (&sides[0][..], &sides[1][..]) {
            pairs.push([*a, *b]);
            continue;
        }
        let mut rows: Vec<usize> = sides
            .iter()
            .flatten()
            .map(|r| people.row_numbers[*r])
            .collect();
        rows.sort_unstable();
        left_out.push(LeftOut {
            unit: people.value_text(unit, f64::from_bits(id)),
            rows,
        });
    }
    if pairs.is_empty() {
        return Err(CoreError::data("join_none", ""));
    }

    // Columns that others were made from must stay apart for the two people.
    let mut sources: BTreeSet<&String> = BTreeSet::new();
    for column in &people.summary.columns {
        match &column.origin {
            Some(
                Origin::Coded { from, .. }
                | Origin::Reversed { from, .. }
                | Origin::Theme { from, .. },
            ) => {
                sources.insert(from);
            }
            Some(Origin::Score { items, .. } | Origin::Pair { items, .. }) => sources.extend(items),
            Some(Origin::Difference { .. }) | None => {}
        }
    }

    let mut shared: Vec<(ColumnSummary, Column)> = vec![];
    let mut gaps: Vec<(ColumnSummary, Column)> = vec![];
    let mut apart: [Vec<(ColumnSummary, Column)>; 2] = Default::default();
    for (i, about) in people.summary.columns.iter().enumerate() {
        if i == role {
            continue;
        }
        let column = &people.columns[i];
        let value = |pair: &[usize; 2], side: usize| column.values[pair[side]];
        let source = sources.contains(&about.key);
        let agree = pairs.iter().all(|p| value(p, 0) == value(p, 1));
        if i == unit || (about.origin.is_none() && !source && agree) {
            let values = pairs.iter().map(|p| value(p, 0)).collect();
            shared.push((
                about.clone(),
                Column {
                    values,
                    labels: column.labels.clone(),
                },
            ));
            continue;
        }
        // An average of two codes, such as 1 = Cairo and 2 = Giza, would mean nothing.
        let codes = about.labelled && about.origin.is_none() && !source;
        if about.kind == ColumnKind::Numeric && !codes {
            let both = |p: &[usize; 2]| Some((value(p, 0)? + value(p, 1)?) / 2.0);
            let items = match &about.origin {
                Some(Origin::Score { items, .. }) => items.clone(),
                _ => vec![],
            };
            let mut mean = about.clone();
            mean.name = people.result_name(i).to_string();
            mean.labelled = false;
            mean.named = false;
            mean.origin = Some(Origin::Pair {
                from: [on_side(&about.key, 0), on_side(&about.key, 1)],
                items,
            });
            shared.push((
                mean,
                Column {
                    values: pairs.iter().map(both).collect(),
                    labels: BTreeMap::new(),
                },
            ));
        }
        // How far apart the two people are. The items of an axis would only make the list longer.
        let score = matches!(about.origin, Some(Origin::Score { .. }));
        if about.kind == ColumnKind::Numeric && !codes && (score || !source) {
            for (ending, word, absolute) in [
                ("d", &words.difference, false),
                ("g", &words.distance, true),
            ] {
                let gap = |p: &[usize; 2]| {
                    let d = value(p, 0)? - value(p, 1)?;
                    Some(if absolute { d.abs() } else { d })
                };
                let mut own = about.clone();
                own.key = format!("{}{ending}", about.key);
                own.name = people.result_name(i).to_string();
                own.end_with(word);
                own.labelled = false;
                own.named = false;
                own.origin = Some(Origin::Difference {
                    from: [on_side(&about.key, 0), on_side(&about.key, 1)],
                    absolute,
                });
                gaps.push((
                    own,
                    Column {
                        values: pairs.iter().map(gap).collect(),
                        labels: BTreeMap::new(),
                    },
                ));
            }
        }
        for (side, columns) in apart.iter_mut().enumerate() {
            let mut own = about.clone();
            own.key = on_side(&about.key, side);
            own.end_with([&wanted.first, &wanted.second][side]);
            own.origin = about.origin.as_ref().map(|o| origin_on_side(o, side));
            let values: Vec<Option<f64>> = pairs.iter().map(|p| value(p, side)).collect();
            if let Some(Origin::Score {
                items,
                partial,
                unscored,
                ..
            }) = &mut own.origin
            {
                // Counted again, because some people may have been left out.
                let parts: Vec<usize> = match &about.origin {
                    Some(Origin::Score { items, .. }) => {
                        items.iter().filter_map(|k| people.index_of(k)).collect()
                    }
                    _ => vec![],
                };
                debug_assert_eq!(parts.len(), items.len());
                *unscored = values.iter().filter(|v| v.is_none()).count();
                *partial = pairs
                    .iter()
                    .zip(&values)
                    .filter(|(p, v)| {
                        v.is_some()
                            && parts
                                .iter()
                                .any(|i| people.columns[*i].values[p[side]].is_none())
                    })
                    .count();
            }
            columns.push((
                own,
                Column {
                    values,
                    labels: column.labels.clone(),
                },
            ));
        }
    }

    let [first, second] = apart;
    let mut taken = BTreeSet::new();
    let (mut summaries, mut columns) = (vec![], vec![]);
    for (mut about, column) in shared.into_iter().chain(first).chain(second).chain(gaps) {
        about.name = unique(&mut taken, about.name);
        summaries.push(about);
        columns.push(column);
    }
    let left_out_total = left_out.len();
    left_out.truncate(MAX_LISTED);
    let mut data = people.clone();
    data.summary.joined = Some(Joined {
        unit: people.summary.columns[unit].name.clone(),
        role: people.summary.columns[role].name.clone(),
        roles: [wanted.first.clone(), wanted.second.clone()],
        units: pairs.len(),
        left_out,
        left_out_total,
        other_rows,
        file_columns: people
            .summary
            .columns
            .iter()
            .filter(|c| c.origin.is_none())
            .map(|c| c.own_name().to_string())
            .collect(),
        before: people.summary.columns.clone(),
    });
    data.summary.rows = pairs.len();
    // Its columns are other ones now.
    data.summary.found = Default::default();
    data.summary.columns = summaries;
    data.columns = columns;
    data.row_numbers = pairs.iter().map(|p| people.row_numbers[p[0]]).collect();
    let in_base = |row: usize| {
        let known = people.rows_in_base.as_ref();
        known.map_or(row, |rows| rows[row][0])
    };
    data.rows_in_base = Some(pairs.iter().map(|p| p.map(in_base)).collect());
    data.refresh();
    Ok(data)
}
