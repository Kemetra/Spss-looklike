//! What changed between two versions of a data file. Nothing here is kept: the screen shows it and it is gone.

use crate::dataset::Dataset;
use crate::error::{CoreError, CoreResult};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

/// Rows and cells that are listed; the totals count all of them.
const MOST_ROWS: usize = 30;
const MOST_EXAMPLES: usize = 5;
/// Two rows with less in common than this are two people, not one whose answers changed.
const ALIKE: f64 = 0.6;
/// Above this many comparisons of cells, a row is looked for only near its old place.
const MOST_WORK: usize = 200_000_000;
const NEAR: usize = 200;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileVersion {
    /// Without a path it is the sample.
    pub path: Option<String>,
    pub sheet: Option<String>,
    pub encoding: Option<String>,
    #[serde(default)]
    pub reading: Option<crate::table_file::Reading>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionFacts {
    pub file_name: String,
    pub sheet: Option<String>,
    /// All sheets of the file, for the person to choose from.
    pub sheets: Vec<String>,
    pub sha256: String,
    pub rows: usize,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChangedCell {
    /// Where the row stands in each file, as the spreadsheet counts.
    pub old_row: usize,
    pub new_row: usize,
    pub before: String,
    pub after: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ChangedColumn {
    pub name: String,
    pub cells: usize,
    /// Of those: empty before, and empty now.
    pub filled: usize,
    pub emptied: usize,
    pub examples: Vec<ChangedCell>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct RenamedColumn {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionChanges {
    pub old: VersionFacts,
    pub new: VersionFacts,
    /// Columns that name each row in both files, for the person to choose from.
    pub keys: Vec<String>,
    /// How the rows were matched: by this column, or by their contents.
    pub key: Option<String>,
    pub matched: usize,
    /// Whether matched rows stand in another order.
    pub reordered: bool,
    pub rows_added: Vec<usize>,
    pub rows_added_total: usize,
    pub rows_removed: Vec<usize>,
    pub rows_removed_total: usize,
    pub columns_added: Vec<String>,
    pub columns_removed: Vec<String>,
    pub columns_renamed: Vec<RenamedColumn>,
    pub changed: Vec<ChangedColumn>,
}

struct Texts<'a> {
    data: &'a Dataset,
    /// `cells[column][row]`, as the person reads them.
    cells: Vec<Vec<String>>,
}

impl<'a> Texts<'a> {
    fn of(data: &'a Dataset) -> Self {
        let cells = (data.columns.iter().enumerate())
            .map(|(c, column)| {
                (column.values.iter())
                    .map(|v| v.map_or(String::new(), |v| data.value_text(c, v)))
                    .collect()
            })
            .collect();
        Texts { data, cells }
    }
    fn rows(&self) -> usize {
        self.data.summary.rows
    }
    fn name(&self, column: usize) -> &str {
        self.data.summary.columns[column].name.trim()
    }
    fn contents(&self, row: usize, columns: impl Iterator<Item = usize>) -> Vec<&str> {
        columns.map(|c| self.cells[c][row].as_str()).collect()
    }
    fn facts(&self) -> VersionFacts {
        VersionFacts {
            file_name: self.data.summary.file_name.clone(),
            sheet: self.data.summary.sheet.clone(),
            sheets: self.data.summary.sheets.clone(),
            sha256: self.data.summary.sha256.clone(),
            rows: self.rows(),
        }
    }
    /// Whether every row has a value of its own here.
    fn names_rows(&self, column: usize) -> bool {
        let mut seen = HashSet::new();
        (self.cells[column].iter()).all(|text| !text.is_empty() && seen.insert(text.as_str()))
    }
}

type Pairs = Vec<(usize, usize)>;

fn match_by_key(old: &Texts, new: &Texts, (a, b): (usize, usize)) -> Pairs {
    let places: HashMap<&str, usize> = (new.cells[b].iter().enumerate())
        .map(|(row, text)| (text.as_str(), row))
        .collect();
    (old.cells[a].iter().enumerate())
        .filter_map(|(row, text)| places.get(text.as_str()).map(|n| (row, *n)))
        .collect()
}

/// The share of cells that both rows have alike, among those where at least one has something.
fn likeness(old: &Texts, new: &Texts, shared: &[(usize, usize)], (r, s): (usize, usize)) -> f64 {
    let (mut same, mut all) = (0usize, 0usize);
    for (a, b) in shared {
        let (x, y) = (&old.cells[*a][r], &new.cells[*b][s]);
        if x.is_empty() && y.is_empty() {
            continue;
        }
        all += 1;
        same += usize::from(x == y);
    }
    if all == 0 {
        0.0
    } else {
        same as f64 / all as f64
    }
}

/// Rows with the same contents belong together; then the most alike of the rest, near before far.
fn match_by_contents(old: &Texts, new: &Texts, shared: &[(usize, usize)]) -> Pairs {
    let mut places: HashMap<Vec<&str>, std::collections::VecDeque<usize>> = HashMap::new();
    for row in 0..new.rows() {
        let contents = new.contents(row, shared.iter().map(|p| p.1));
        places.entry(contents).or_default().push_back(row);
    }
    let mut pairs: Pairs = vec![];
    let mut left: Vec<usize> = vec![];
    for row in 0..old.rows() {
        let contents = old.contents(row, shared.iter().map(|p| p.0));
        match places.get_mut(&contents).and_then(|p| p.pop_front()) {
            Some(n) => pairs.push((row, n)),
            None => left.push(row),
        }
    }
    let taken: HashSet<usize> = pairs.iter().map(|p| p.1).collect();
    let free: Vec<usize> = (0..new.rows()).filter(|r| !taken.contains(r)).collect();
    if left.is_empty() || free.is_empty() {
        return pairs;
    }
    let everywhere = left.len().saturating_mul(free.len()) <= MOST_WORK / shared.len().max(1);
    let mut close: Vec<(f64, usize, usize, usize)> = vec![];
    for row in &left {
        // Where the row would stand if only the rows before it had moved.
        let place = expected_place(&pairs, *row);
        let from = match everywhere {
            true => 0,
            false => free.partition_point(|n| *n + NEAR < place),
        };
        for n in &free[from..] {
            if !everywhere && *n > place + NEAR {
                break;
            }
            let like = likeness(old, new, shared, (*row, *n));
            if like >= ALIKE {
                close.push((like, n.abs_diff(place), *row, *n));
            }
        }
    }
    close.sort_by(|a, b| {
        b.0.total_cmp(&a.0)
            .then((a.1, a.2, a.3).cmp(&(b.1, b.2, b.3)))
    });
    let (mut used_old, mut used_new) = (HashSet::new(), HashSet::new());
    for (_, _, row, n) in close {
        if !used_old.contains(&row) && !used_new.contains(&n) {
            used_old.insert(row);
            used_new.insert(n);
            pairs.push((row, n));
        }
    }
    pairs.sort_unstable();
    pairs
}

/// `pairs` is in the order of the old rows and holds only rows with the same contents.
fn expected_place(pairs: &Pairs, row: usize) -> usize {
    match pairs.partition_point(|(r, _)| *r < row) {
        0 => row,
        at => {
            let (r, n) = pairs[at - 1];
            n + (row - r)
        }
    }
}

/// What a matching has to explain by changes: the smaller, the better it is.
fn cost(old: &Texts, new: &Texts, shared: &[(usize, usize)], pairs: &Pairs) -> usize {
    let alone = old.rows() + new.rows() - 2 * pairs.len();
    let cells: usize = (shared.iter())
        .map(|(a, b)| {
            (pairs.iter())
                .filter(|(r, s)| old.cells[*a][*r] != new.cells[*b][*s])
                .count()
        })
        .sum();
    cells + alone * shared.len()
}

/// `by`: the name of a column that names each row, `Some("")` for the contents, `None` to find the better one.
pub fn compare_versions(
    old: &Dataset,
    new: &Dataset,
    by: Option<&str>,
) -> CoreResult<VersionChanges> {
    let (old, new) = (Texts::of(old), Texts::of(new));
    let place = |t: &Texts, name: &str| (0..t.cells.len()).find(|c| t.name(*c) == name);
    let shared: Vec<(usize, usize)> = (0..old.cells.len())
        .filter_map(|a| place(&new, old.name(a)).map(|b| (a, b)))
        .collect();
    if shared.is_empty() {
        return Err(CoreError::data("nothing_shared", ""));
    }
    let keys: Vec<(usize, usize)> = (shared.iter().copied())
        .filter(|(a, b)| {
            old.names_rows(*a)
                && new.names_rows(*b)
                && 2 * match_by_key(&old, &new, (*a, *b)).len() >= old.rows().min(new.rows())
        })
        .collect();

    let (key, pairs) = match by {
        Some("") => (None, match_by_contents(&old, &new, &shared)),
        Some(name) => {
            let key = (keys.iter().copied())
                .find(|(a, _)| old.name(*a) == name)
                .ok_or_else(|| CoreError::data("not_a_key", name))?;
            (Some(key), match_by_key(&old, &new, key))
        }
        None => {
            // Numbers that were given out again after a row went would match everyone with a stranger.
            let mut best = (None, match_by_contents(&old, &new, &shared));
            let mut least = cost(&old, &new, &shared, &best.1);
            for key in keys.iter().take(5) {
                let pairs = match_by_key(&old, &new, *key);
                let this = cost(&old, &new, &shared, &pairs);
                if this < least || (this == least && best.0.is_none()) {
                    (best, least) = ((Some(*key), pairs), this);
                }
            }
            best
        }
    };

    let number = |t: &Texts, row: usize| t.data.row_numbers.get(row).copied().unwrap_or(row + 1);
    let alone = |t: &Texts, matched: HashSet<usize>| -> Vec<usize> {
        (0..t.rows())
            .filter(|r| !matched.contains(r))
            .map(|r| number(t, r))
            .collect()
    };
    let mut removed = alone(&old, pairs.iter().map(|p| p.0).collect());
    let mut added = alone(&new, pairs.iter().map(|p| p.1).collect());

    let mut changed: Vec<ChangedColumn> = vec![];
    for (a, b) in &shared {
        let mut column = ChangedColumn {
            name: new.name(*b).to_string(),
            cells: 0,
            filled: 0,
            emptied: 0,
            examples: vec![],
        };
        for (r, s) in &pairs {
            let (before, after) = (&old.cells[*a][*r], &new.cells[*b][*s]);
            if before == after {
                continue;
            }
            column.cells += 1;
            column.filled += usize::from(before.is_empty());
            column.emptied += usize::from(after.is_empty());
            if column.examples.len() < MOST_EXAMPLES {
                column.examples.push(ChangedCell {
                    old_row: number(&old, *r),
                    new_row: number(&new, *s),
                    before: before.clone(),
                    after: after.clone(),
                });
            }
        }
        if column.cells > 0 {
            changed.push(column);
        }
    }

    let mut gone: Vec<usize> = (0..old.cells.len())
        .filter(|c| place(&new, old.name(*c)).is_none())
        .collect();
    let mut fresh: Vec<usize> = (0..new.cells.len())
        .filter(|c| place(&old, new.name(*c)).is_none())
        .collect();
    let mut columns_renamed = vec![];
    gone.retain(|a| {
        let varied = pairs
            .iter()
            .map(|p| &old.cells[*a][p.0])
            .collect::<HashSet<_>>()
            .len()
            > 1;
        let same = |b: &usize| (pairs.iter()).all(|(r, s)| old.cells[*a][*r] == new.cells[*b][*s]);
        let twins: Vec<usize> = match varied {
            true => (0..fresh.len()).filter(|i| same(&fresh[*i])).collect(),
            false => vec![],
        };
        if let [only] = twins[..] {
            columns_renamed.push(RenamedColumn {
                from: old.name(*a).to_string(),
                to: new.name(fresh.remove(only)).to_string(),
            });
            return false;
        }
        true
    });

    let (rows_added_total, rows_removed_total) = (added.len(), removed.len());
    added.truncate(MOST_ROWS);
    removed.truncate(MOST_ROWS);
    Ok(VersionChanges {
        old: old.facts(),
        new: new.facts(),
        keys: keys.iter().map(|(a, _)| old.name(*a).to_string()).collect(),
        key: key.map(|(a, _)| old.name(a).to_string()),
        matched: pairs.len(),
        reordered: pairs.windows(2).any(|w| w[0].1 > w[1].1),
        rows_added: added,
        rows_added_total,
        rows_removed: removed,
        rows_removed_total,
        columns_added: fresh.iter().map(|c| new.name(*c).to_string()).collect(),
        columns_removed: gone.iter().map(|c| old.name(*c).to_string()).collect(),
        columns_renamed,
        changed,
    })
}
