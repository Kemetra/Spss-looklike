//! What the rows of a file have to do with each other: other people each time, the two people of one
//! branch, one person at several times, or people of the same school. Only the person knows it, so the
//! app asks once and keeps the answer with the data. What the file itself shows is a sign, and is never
//! taken for the answer.

use crate::data_analysis::{AnalysisKind, DataAnalysisRequest};
use crate::dataset::{Column, ColumnKind, Dataset};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::LazyLock;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Rows {
    /// Every row is another person, and no two of them belong together.
    Apart,
    /// Two people or more who answered about one thing, such as a manager and the deputy.
    Pairs,
    /// The same people again at another time.
    Times,
    /// Many people of each school, class or company.
    Places,
}

/// The answer of the person. `None` in the preparation means that nobody said it.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Design {
    pub rows: Rows,
    /// The column of the file that names what rows share. `None` when the file does not say it.
    #[serde(default)]
    pub unit: Option<String>,
}

/// The answer beside what it means for the rows of these data.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct DesignRecord {
    pub rows: Rows,
    /// The name of the column.
    pub unit: Option<String>,
    /// How many different ones it names, and how many rows share theirs with another row.
    pub units: usize,
    pub shared: usize,
    /// The columns that say the same about everybody in a place. Only of the data, so that a result from
    /// before the answer can be read by it; a result says it of its own columns in a note.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub same: Vec<String>,
}

/// A column by which the rows seem to go together. The person has not said so.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct DesignSign {
    pub unit: String,
    /// The column that tells the two rows of a unit from each other, when there is one with two answers.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
}

/// How an analysis takes the rows of a file.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum Takes {
    /// Its tests and intervals need rows that have nothing to do with each other.
    Apart,
    /// It allows for rows that share the column in `group`.
    Shared,
    /// It counts or describes them. With groups it compares them, and then takes them for apart.
    Counted,
    /// Its own form says what a row is, such as a month or a case that was judged.
    Own,
}

/// What an analysis needs. The page reads the same file.
#[derive(Debug, Clone, Deserialize)]
struct Needs {
    rows: Takes,
    /// Its intervals can have another level than 95%.
    level: bool,
}

static NEEDS: LazyLock<HashMap<AnalysisKind, Needs>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../../resources/analyses/needs.json"))
        .expect("the list of what analyses need")
});

/// Whether the intervals of its result can have another level than 95%.
pub(crate) fn has_level(kind: AnalysisKind) -> bool {
    NEEDS[&kind].level
}

fn takes(req: &DataAnalysisRequest, unit: Option<&String>) -> Takes {
    match NEEDS[&req.analysis].rows {
        Takes::Shared if unit.is_none() || req.group.as_ref() != unit => Takes::Apart,
        Takes::Counted if req.group.is_some() => Takes::Apart,
        takes => takes,
    }
}

/// Adding zero turns -0 into 0.
fn id(value: f64) -> u64 {
    (value + 0.0).to_bits()
}

/// How the rows of one unit, such as a branch, are spread over the groups that are compared.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Together {
    /// One row of the unit in each group, such as its manager and its deputy.
    Pairs,
    /// One row of the unit in one group and several in another, such as its manager and its employees.
    OneAndMany,
}

/// So many meetings in one group are expected by chance before their absence says something: for one
/// comparison that the person chose, and for all columns of a file that were tried one after another.
const FOR_ONE: f64 = 7.0;
const FOR_MANY: f64 = 20.0;

fn spread(units: &BTreeMap<u64, Vec<u64>>, grouped: usize, expected: f64) -> Option<Together> {
    let more: Vec<&Vec<u64>> = units.values().filter(|g| g.len() > 1).collect();
    let times = |groups: &[u64], one: u64| groups.iter().filter(|g| **g == one).count();
    let full: Vec<usize> = (more.iter())
        .filter(|g| g.iter().collect::<BTreeSet<_>>().len() == g.len())
        .map(|g| g.len())
        .collect();
    if full.len() >= 5 && full.iter().sum::<usize>() * 10 >= grouped * 9 {
        return Some(Together::Pairs);
    }
    // Some units have no partner or stand twice in a group. By chance alone, rows of one unit would often
    // be in the same group; here that nearly never happens.
    let all: Vec<u64> = more.iter().copied().flatten().copied().collect();
    if all.len() * 2 < grouped {
        return None;
    }
    let twos = |n: usize| (n * n.saturating_sub(1) / 2) as f64;
    let seen: BTreeSet<u64> = all.iter().copied().collect();
    let share = |g: &u64| times(&all, *g) as f64 / all.len() as f64;
    let alike: f64 = seen.iter().map(|g| share(g).powi(2)).sum();
    let by_chance = alike * more.iter().map(|g| twos(g.len())).sum::<f64>();
    let same: f64 = (more.iter())
        .flat_map(|groups| seen.iter().map(|g| twos(times(groups, *g))))
        .sum();
    if by_chance >= expected && same * 10.0 <= by_chance {
        return Some(Together::Pairs);
    }
    let one_in = |g: &u64| more.iter().filter(|u| times(u, *g) == 1).count();
    (more.len() >= 14 && seen.iter().any(|g| one_in(g) * 10 >= more.len() * 9))
        .then_some(Together::OneAndMany)
}

/// The groups in which each unit stands.
fn groups_of_units(unit: &Column, group: &Column) -> BTreeMap<u64, Vec<u64>> {
    let mut units: BTreeMap<u64, Vec<u64>> = BTreeMap::new();
    for (unit, group) in unit.values.iter().zip(&group.values) {
        if let (Some(unit), Some(group)) = (unit, group) {
            units.entry(id(*unit)).or_default().push(id(*group));
        }
    }
    units
}

/// Whether a column could name units: a column with few different values, such as an answer, names none.
fn names_units(data: &Dataset, i: usize, rows: usize) -> bool {
    let about = &data.summary.columns[i];
    about.origin.is_none() && about.distinct >= 5 && about.distinct * 20 >= rows
}

/// A column whose units stand in more than one of the groups that are compared.
fn across_groups(data: &Dataset, req: &DataAnalysisRequest) -> Option<(usize, Together)> {
    let group = data.index_of(req.group.as_ref()?)?;
    if !data.is_categorical(group) {
        return None;
    }
    let asked: Vec<&String> = req.columns().collect();
    let grouped = data.summary.columns[group].valid;
    (0..data.columns.len())
        .filter(|i| names_units(data, *i, grouped))
        .filter(|i| !asked.contains(&&data.summary.columns[*i].key))
        .find_map(|i| {
            let units = groups_of_units(&data.columns[i], &data.columns[group]);
            Some((i, spread(&units, grouped, FOR_ONE)?))
        })
}

/// A column by which the rows seem to go together, whatever is asked about them: nearly every one of its
/// values stands in several rows that differ in another column, such as the manager and the deputy of a
/// branch or the first and the second time of a person. Without such a column, nearly all of its values stand
/// in the same small number of rows, such as a family code with two rows each.
pub(crate) fn sign_of(data: &Dataset) -> Option<DesignSign> {
    let columns = &data.summary.columns;
    // An amount such as an income names nobody.
    let whole = |i: usize| {
        columns[i].kind == ColumnKind::Text
            || (data.columns[i].values.iter().flatten()).all(|v| v.fract() == 0.0)
    };
    let units: Vec<usize> = (0..columns.len())
        .filter(|i| names_units(data, *i, columns[*i].valid) && whole(*i))
        // Half of the rows at least must share their value with another row.
        .filter(|i| shared_by(&data.columns[*i]).1 * 2 >= columns[*i].valid)
        .collect();
    let tells: Vec<usize> = (0..columns.len())
        .filter(|i| {
            let about = &columns[*i];
            about.origin.is_none() && (2..=10).contains(&about.distinct) && data.is_categorical(*i)
        })
        .collect();
    (units.iter().copied())
        .filter_map(|unit| {
            let found = |role: &usize| {
                let units = groups_of_units(&data.columns[unit], &data.columns[*role]);
                spread(&units, columns[unit].valid, FOR_MANY)
            };
            let by: Vec<usize> = (tells.iter().copied())
                .filter(|role| *role != unit && found(role).is_some())
                .collect();
            by.first()?;
            let role = (by.into_iter())
                .find(|role| columns[*role].distinct == 2 && found(role) == Some(Together::Pairs));
            Some(DesignSign {
                unit: columns[unit].key.clone(),
                role: role.map(|i| columns[i].key.clone()),
            })
        })
        .next()
        .or_else(|| {
            let unit = (units.iter()).find(|i| stands_equally_often(&data.columns[**i]))?;
            Some(DesignSign {
                unit: columns[*unit].key.clone(),
                role: None,
            })
        })
}

/// Whether nine rows in ten stand in units of one small size. Chance does not spread people so evenly.
fn stands_equally_often(unit: &Column) -> bool {
    let sizes = sizes_of(unit);
    let rows: usize = sizes.values().sum();
    (2..=10).any(|size| {
        let such = sizes.values().filter(|n| **n == size).count();
        such >= 10 && such * size * 10 >= rows * 9
    })
}

/// In how many rows each unit stands.
fn sizes_of(unit: &Column) -> BTreeMap<u64, usize> {
    let mut rows: BTreeMap<u64, usize> = BTreeMap::new();
    for value in unit.values.iter().flatten() {
        *rows.entry(id(*value)).or_default() += 1;
    }
    rows
}

/// How many different units a column names, and how many rows share theirs with another row.
fn shared_by(unit: &Column) -> (usize, usize) {
    let rows = sizes_of(unit);
    (rows.len(), rows.values().filter(|n| **n > 1).sum())
}

/// The column that names the units, as it stands in these data. Of two people in one row it is still there
/// when both had the same value; the mean of two values names nothing.
fn unit_in(data: &Dataset, design: &Design) -> Option<usize> {
    (design.unit.as_ref())
        .and_then(|key| data.index_of(key))
        .filter(|i| data.summary.columns[*i].origin.is_none())
}

/// Whether the two people of a pair, or the two times of a person, stand in one row already.
fn in_one_row(data: &Dataset, design: &Design) -> bool {
    data.summary.joined.is_some() && matches!(design.rows, Rows::Pairs | Rows::Times)
}

pub(crate) fn record_of_design(data: &Dataset) -> Option<DesignRecord> {
    let design = data.preparation.design.as_ref()?;
    let unit = unit_in(data, design);
    let (units, shared) = unit.map_or((0, 0), |i| shared_by(&data.columns[i]));
    Some(DesignRecord {
        rows: design.rows,
        unit: unit.map(|i| data.result_name(i).to_string()),
        units,
        shared,
        same: vec![],
    })
}

/// The columns of the whole file that say the same about everybody in a place.
pub(crate) fn columns_of_places(data: &Dataset) -> Vec<String> {
    let design = (data.preparation.design.as_ref()).filter(|d| d.rows == Rows::Places);
    let Some(unit) = design.and_then(|d| unit_in(data, d)) else {
        return vec![];
    };
    (0..data.columns.len())
        .filter(|i| is_same_in_places(data, *i, unit))
        .map(|i| data.summary.columns[i].key.clone())
        .collect()
}

/// So many rows must repeat what another row of their place says before a column counts as one of places.
const ENOUGH_REPEATS: usize = 10;

/// How many of these answers are the commonest one.
fn most_alike<'a>(answers: impl Iterator<Item = &'a u64>) -> usize {
    let mut times: BTreeMap<u64, usize> = BTreeMap::new();
    for answer in answers {
        *times.entry(*answer).or_default() += 1;
    }
    times.into_values().max().unwrap_or(0)
}

/// Whether a column says the same about everybody in a place, such as the type of a school. One cell in fifty
/// may be a mistake. An answer that few people gave stands alone in its place too, so it is also compared
/// with how many people gave another answer than most.
fn is_same_in_places(data: &Dataset, i: usize, unit: usize) -> bool {
    if i == unit || data.summary.columns[i].distinct < 2 {
        return false;
    }
    let places = groups_of_units(&data.columns[unit], &data.columns[i]);
    let more: Vec<&Vec<u64>> = places.values().filter(|p| p.len() > 1).collect();
    let rows: usize = more.iter().map(|p| p.len()).sum();
    let differ = rows - more.iter().map(|p| most_alike(p.iter())).sum::<usize>();
    let rare = rows - most_alike(more.iter().copied().flatten());
    rows - more.len() >= ENOUGH_REPEATS && differ * 50 <= rows && differ * 10 <= rare
}

/// The columns of an analysis that say the same about everybody in a place.
fn same_in_places(data: &Dataset, req: &DataAnalysisRequest, unit: usize) -> Vec<String> {
    let mut found: Vec<String> = vec![];
    for key in req.columns() {
        let is_same = |i: usize| is_same_in_places(data, i, unit);
        if !found.contains(key) && data.index_of(key).is_some_and(is_same) {
            found.push(key.clone());
        }
    }
    found
}

/// Whether an analysis compares the units themselves, such as the schools, or holds them constant. The people
/// inside each of them are then compared with one another.
fn compares_units(data: &Dataset, req: &DataAnalysisRequest, unit: usize) -> bool {
    let about = &data.summary.columns[unit];
    let is_unit = |key: &String| *key == about.key;
    [&req.group, &req.second].into_iter().flatten().any(is_unit)
        || (req.columns().any(is_unit)
            && (about.kind == ColumnKind::Text || req.categories.iter().any(is_unit)))
}

/// What a result has to say about its rows: a code, and the columns that it is about.
///
/// - `rows_not_apart`: the person said that rows go together, and the tests take them for apart. Such a
///   result is no evidence for a hypothesis.
/// - `same_for_place`: these columns say the same about everybody in a place, so the number of places
///   counts for them and not the number of people. What the result says of them is no evidence either.
/// - `places_ignored`: people of one place may be alike, and the tests do not allow for it.
/// - `rows_counted`: the result describes rows, and somebody stands in several of them.
/// - `matched_rows`, `one_and_many`, `rows_may_share`: the file looks so, and nobody has said it.
pub fn told_of_rows(data: &Dataset, req: &DataAnalysisRequest) -> Vec<(&'static str, String)> {
    let Some(design) = &data.preparation.design else {
        return guessed(data, req).into_iter().collect();
    };
    if design.rows == Rows::Apart || in_one_row(data, design) {
        return vec![];
    }
    let how = takes(req, design.unit.as_ref());
    let unit = unit_in(data, design);
    if unit.is_some_and(|i| compares_units(data, req, i)) {
        return vec![];
    }
    let key = unit.map_or(String::new(), |i| data.summary.columns[i].key.clone());
    let one = |code: &'static str| vec![(code, key.clone())];
    let shared = unit.map(|i| shared_by(&data.columns[i]).1);
    // Every one of them may stand in one row of this run, as when it looks at the managers alone.
    if shared == Some(0) {
        return vec![];
    }
    // A few rows that go together among many do not turn a result.
    let few = shared.is_some_and(|s| s * 20 < data.summary.rows);
    match (how, design.rows) {
        (Takes::Apart, Rows::Places) => {
            let same = unit.map_or(vec![], |i| same_in_places(data, req, i));
            if same.is_empty() {
                return one("places_ignored");
            }
            let mut told = vec![("same_for_place", same.join("|"))];
            told.extend(one("places_ignored"));
            told
        }
        (Takes::Apart, _) if few => one("rows_may_share"),
        // Without a column that names the pairs, one group alone may hold one row of each.
        (Takes::Apart, _) if unit.is_none() && req.only.is_some() => one("rows_may_share"),
        (Takes::Apart, _) => one("rows_not_apart"),
        (Takes::Counted, Rows::Pairs | Rows::Times) if !few => one("rows_counted"),
        // Its intervals would be too narrow. A description without them stays true.
        (Takes::Counted, Rows::Places) if has_level(req.analysis) => one("places_ignored"),
        _ => vec![],
    }
}

/// What the file shows, as long as nobody has said how its rows go together.
fn guessed(data: &Dataset, req: &DataAnalysisRequest) -> Option<(&'static str, String)> {
    let apart = match NEEDS[&req.analysis].rows {
        // Whoever names a place has said by what the rows go together.
        Takes::Shared => return None,
        _ => takes(req, None) == Takes::Apart,
    };
    if !apart || data.summary.joined.is_some() {
        return None;
    }
    let key = |i: usize| data.summary.columns[i].key.clone();
    match across_groups(data, req) {
        Some((unit, Together::Pairs)) => Some(("matched_rows", key(unit))),
        Some((unit, Together::OneAndMany)) => Some(("one_and_many", key(unit))),
        None => sign_of(data)
            .filter(|s| !req.columns().any(|key| *key == s.unit))
            .map(|s| ("rows_may_share", s.unit)),
    }
}
