//! Several measurements of the same people, each in a file or a sheet of its own, become one new file
//! with a row for each person. The files themselves are only read. People are matched by a column that
//! the person confirms, never by the order of the rows, and nobody is left out without being named.
//! The rules are in `docs/plans/2026-12-26-several-measurements.md`.

use crate::as_written::Change;
use crate::data_check::plain;
use crate::dataset::{
    build_dataset, extension, file_name, ColumnKind, Dataset, SpssLabels, MAX_CELLS, MAX_COLUMNS,
};
use crate::error::{CoreError, CoreResult};
use crate::responses::latin_digits;
use crate::security::sha256_bytes;
use crate::table_file::{Reading, Table};
use crate::versions::FileVersion;
use crate::written_numbers::Commas;
use rust_xlsxwriter::{Format, Workbook, XlsxError};
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;

const MOST_LISTED: usize = 50;
const MOST_EXAMPLES: usize = 5;
const MOST_KEYS: usize = 8;
/// Fewer people than this who answered alike say nothing about whether a column can change.
const ENOUGH: usize = 5;
/// Above this many people without a partner, only the spelling is compared, not the letters.
const MOST_NEAR: usize = 400;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Measurement {
    #[serde(flatten)]
    pub file: FileVersion,
    /// What the person calls it, such as "before". It stands after the name of each of its columns.
    pub name: String,
    /// The column that says who the person is. Without one in any measurement, the app proposes.
    pub by: Option<String>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Repeated {
    /// Whose answers they are is not known, so none of them is taken.
    #[default]
    Out,
    First,
    Last,
}

/// Two spellings that the person said are one person.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SamePerson {
    pub time: usize,
    pub text: String,
    pub known_as: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Combining {
    pub times: Vec<Measurement>,
    /// Whether people who are not in every measurement stay, with empty cells.
    #[serde(default)]
    pub keep_apart: bool,
    #[serde(default)]
    pub repeated: Repeated,
    /// What the person decided about columns that all measurements share: once, or for each of them.
    #[serde(default)]
    pub once: BTreeMap<String, bool>,
    #[serde(default)]
    pub same: Vec<SamePerson>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TimeFacts {
    pub file_name: String,
    pub sheet: Option<String>,
    pub sheets: Vec<String>,
    pub sha256: String,
    pub contents: String,
    pub rows: usize,
    pub columns: Vec<String>,
    pub by: Option<String>,
    /// The column only counts the rows, so the same number can be another person elsewhere.
    pub counts_rows: bool,
    /// Rows that say nothing about who it is.
    pub nameless: Vec<usize>,
    pub nameless_total: usize,
    /// People of the other measurements who are not in this one.
    pub missing: usize,
    /// What is read in another way than it stands in the file.
    pub changes: Vec<Change>,
}

/// `rows`: where the person stands in each file, as the spreadsheet counts.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Apart {
    pub text: String,
    pub rows: Vec<Option<usize>>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct RepeatedPerson {
    pub time: usize,
    pub text: String,
    pub rows: Vec<usize>,
}

/// Two people without a partner who could be one, written in two ways.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Near {
    pub first: Apart,
    pub second: Apart,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Differing {
    pub person: String,
    pub values: Vec<String>,
}

/// A column that several measurements have.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SharedColumn {
    pub name: String,
    /// The question behind a short name of SPSS.
    pub asked: Option<String>,
    /// It becomes one column, because it is the same person's fact each time.
    pub once: bool,
    /// People with an answer in more than one measurement, and those of them whose answers differ.
    pub compared: usize,
    pub differing: usize,
    pub examples: Vec<Differing>,
    /// Something that does not change in a person, such as the gender.
    pub fact: bool,
}

/// One column of the new file. `time`: `None` for a column that all measurements share.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Place {
    pub name: String,
    /// What the column is called in each file that has it, also in those that this one does not come from.
    pub from: Vec<Option<String>>,
    pub time: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Combined {
    pub times: Vec<TimeFacts>,
    /// Columns that could say who each person is, one for each measurement; the likeliest first.
    pub keys: Vec<Vec<String>>,
    /// People who are in every measurement.
    pub matched: usize,
    pub apart: Vec<Apart>,
    pub apart_total: usize,
    pub repeated: Vec<RepeatedPerson>,
    pub repeated_total: usize,
    pub near: Vec<Near>,
    pub shared: Vec<SharedColumn>,
    /// The new file: its people and its columns.
    pub people: usize,
    pub columns: Vec<Place>,
    /// An SPSS file keeps the names of its answers only in another SPSS file.
    pub extension: &'static str,
}

#[derive(Debug, Clone, Serialize)]
pub struct Written {
    pub sha256: String,
    pub combined: Combined,
}

/// How a person is written, without what differs between two people who type the same.
fn who(text: &str) -> String {
    let text: String = (latin_digits(text).chars())
        .filter(|c| !matches!(c, '\u{64b}'..='\u{652}' | 'ـ'))
        .collect();
    let text = (text.split_whitespace().collect::<Vec<_>>().join(" ")).to_lowercase();
    // One file can hold a code as a number, and the other as a text with zeros or a plus before it.
    let digits = text.strip_prefix('+').unwrap_or(&text);
    match digits.trim_start_matches('0') {
        "" => text,
        short if digits.bytes().all(|b| b.is_ascii_digit()) => short.to_string(),
        _ => text,
    }
}

/// The same question in two files.
fn heading(name: &str) -> String {
    let letters = name.chars().filter(|c| !matches!(c, '[' | ']' | 'ـ'));
    let text: String = letters.filter(|c| !c.is_whitespace()).collect();
    text.to_lowercase()
}

/// Whether a column says something about a person that stays as it is.
fn is_fact(name: &str) -> bool {
    let name = plain(name);
    ["النوع", "الجنس", "gender", "sex"].contains(&name.as_str())
        || ["ميلاد", "birth"].iter().any(|w| name.contains(w))
}

fn says_who(name: &str) -> bool {
    const WORDS: [&str; 17] = [
        "كود",
        "الكود",
        "رقم",
        "الرقم",
        "اسم",
        "الاسم",
        "بريد",
        "البريد",
        "هاتف",
        "الهاتف",
        "موبايل",
        "تليفون",
        "code",
        "id",
        "name",
        "email",
        "phone",
    ];
    let name = name.to_lowercase().replace(['أ', 'إ'], "ا");
    name.split(|c: char| !c.is_alphanumeric())
        .any(|w| WORDS.contains(&w))
}

struct Side<'a> {
    data: &'a Dataset,
    key: Option<usize>,
    /// Who each row is; empty where the file does not say.
    people: Vec<String>,
}

fn text(data: &Dataset, column: usize, row: usize) -> String {
    (data.columns[column].values[row]).map_or(String::new(), |v| data.value_text(column, v))
}
fn number(data: &Dataset, row: usize) -> usize {
    data.row_numbers.get(row).copied().unwrap_or(row + 1)
}
fn people_of(data: &Dataset, column: usize) -> Vec<String> {
    (0..data.summary.rows)
        .map(|row| who(&text(data, column, row)))
        .collect()
}
fn name(data: &Dataset, column: usize) -> &str {
    &data.summary.columns[column].name
}
fn asked(data: &Dataset, column: usize) -> Option<&String> {
    data.summary.columns[column].description.as_ref()
}
/// 1, 2, 3 and so on down the rows.
fn counts_rows(data: &Dataset, column: usize) -> bool {
    let about = &data.summary.columns[column];
    let values = match (about.kind, data.mixed.get(&about.key)) {
        (ColumnKind::Numeric, _) => &data.columns[column].values,
        // 001, 002, 003
        (ColumnKind::Text, Some(codes)) if about.codes.is_some() => &codes.numbers,
        _ => return false,
    };
    let next = |w: &[Option<f64>]| matches!(w, [Some(a), Some(b)] if *b == a + 1.0);
    values.len() > 2 && values.windows(2).all(next)
}

/// Columns in which nearly every row has a value of its own, and those values.
fn naming(data: &Dataset) -> Vec<(usize, HashSet<String>)> {
    (0..data.columns.len())
        .filter(|c| {
            let about = &data.summary.columns[*c];
            about.distinct > 1
                && about.valid * 2 >= data.summary.rows
                && about.distinct * 10 >= about.valid * 8
        })
        .map(|c| {
            let mut all: HashSet<String> = people_of(data, c).into_iter().collect();
            all.remove("");
            (c, all)
        })
        .collect()
}

/// More than a number of the row, called like a code or a name, called the same everywhere, and how many people it finds.
type Likely = (bool, bool, bool, usize);

/// For each column that could say who is who in the first file, its best partner in the others.
fn keys(sides: &[&Dataset]) -> Vec<Vec<usize>> {
    let all: Vec<_> = sides.iter().map(|d| naming(d)).collect();
    let mut found: Vec<(Likely, Vec<usize>)> = vec![];
    for (first, people) in &all[0] {
        let mut key = vec![*first];
        let (mut everywhere, mut alike) = (people.clone(), true);
        for (t, columns) in all.iter().enumerate().skip(1) {
            let called = heading(name(sides[0], *first));
            let best = (columns.iter())
                .map(|(c, others)| {
                    let same = heading(name(sides[t], *c)) == called;
                    ((same, everywhere.intersection(others).count()), c, others)
                })
                .filter(|((_, shared), ..)| *shared > 1)
                .max_by_key(|(rank, c, _)| (*rank, std::cmp::Reverse(**c)));
            let Some(((same, _), c, others)) = best else {
                break;
            };
            key.push(*c);
            alike &= same;
            everywhere.retain(|p| others.contains(p));
        }
        let least = sides.iter().map(|d| d.summary.rows).min().unwrap_or(0);
        if key.len() < sides.len() || everywhere.len() * 10 < least * 3 {
            continue;
        }
        let counting = (key.iter().zip(sides)).filter(|(c, d)| counts_rows(d, **c));
        let sure = counting.count() < 2;
        let rank = (
            sure,
            says_who(name(sides[0], *first))
                || asked(sides[0], *first).is_some_and(|q| says_who(q)),
            alike,
            everywhere.len(),
        );
        found.push((rank, key));
    }
    found.sort_by_key(|(rank, key)| (std::cmp::Reverse(*rank), key[0]));
    found.into_iter().map(|(_, key)| key).collect()
}

/// How many letters have to change to come from one to the other; `None` above `most`.
fn letters_apart(a: &[char], b: &[char], most: usize) -> Option<usize> {
    if a.len().abs_diff(b.len()) > most {
        return None;
    }
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, x) in a.iter().enumerate() {
        let mut before = std::mem::replace(&mut row[0], i + 1);
        for (j, y) in b.iter().enumerate() {
            let change = before + usize::from(x != y);
            before = row[j + 1];
            row[j + 1] = change.min(before + 1).min(row[j] + 1);
        }
        if row.iter().all(|n| *n > most) {
            return None;
        }
    }
    Some(row[b.len()]).filter(|n| *n <= most)
}

/// One person, with the row in each file.
struct Person {
    text: String,
    rows: Vec<Option<usize>>,
}
impl Person {
    fn is_everywhere(&self) -> bool {
        self.rows.iter().all(Option::is_some)
    }
}

struct Matching {
    people: Vec<Person>,
    nameless: Vec<Vec<usize>>,
    /// The time, how it is written, and the rows.
    repeated: Vec<(usize, String, Vec<usize>)>,
}

fn matching(sides: &[Side], how: &Combining) -> Matching {
    let mut found = Matching {
        people: vec![],
        nameless: vec![vec![]; sides.len()],
        repeated: vec![],
    };
    let Some(keys) = sides.iter().map(|s| s.key).collect::<Option<Vec<_>>>() else {
        return found;
    };
    let same: HashMap<(usize, String), String> = (how.same.iter())
        .map(|s| ((s.time, who(&s.text)), who(&s.known_as)))
        .collect();
    let (mut places, mut out) = (HashMap::<String, usize>::new(), HashSet::<String>::new());
    for (t, side) in sides.iter().enumerate() {
        let mut order: Vec<&String> = vec![];
        let mut rows: HashMap<&String, Vec<usize>> = HashMap::new();
        let ids: Vec<Cow<String>> = (side.people.iter())
            .map(|id| match same.get(&(t, id.clone())) {
                Some(known) => Cow::Owned(known.clone()),
                None => Cow::Borrowed(id),
            })
            .collect();
        for (row, id) in ids.iter().enumerate() {
            if id.is_empty() {
                found.nameless[t].push(row);
                continue;
            }
            let here = rows.entry(id).or_default();
            if here.is_empty() {
                order.push(id);
            }
            here.push(row);
        }
        for id in order {
            let here = &rows[id];
            let written = text(side.data, keys[t], here[0]);
            let row = match (here.len(), how.repeated) {
                (1, _) | (_, Repeated::First) => here[0],
                (_, Repeated::Last) => here[here.len() - 1],
                (_, Repeated::Out) => {
                    out.insert(id.to_string());
                    here[0]
                }
            };
            if here.len() > 1 {
                (found.repeated).push((t, written.clone(), here.clone()));
            }
            let place = *places.entry(id.to_string()).or_insert_with(|| {
                found.people.push(Person {
                    text: written,
                    rows: vec![None; sides.len()],
                });
                found.people.len() - 1
            });
            found.people[place].rows[t] = Some(row);
        }
    }
    let gone: HashSet<usize> = out.iter().map(|id| places[id]).collect();
    let mut place = 0;
    found.people.retain(|_| {
        place += 1;
        !gone.contains(&(place - 1))
    });
    found
}

/// People without a partner whose names differ only as a typist differs from another.
fn near(apart: &[&Person], shown: impl Fn(&Person) -> Apart) -> Vec<Near> {
    struct Name {
        plain: String,
        letters: Vec<char>,
        in_words: bool,
    }
    let names: Vec<Name> = (apart.iter())
        .map(|p| {
            let plain = plain(&who(&p.text));
            Name {
                letters: plain.chars().collect(),
                // The next code belongs to the next person, but a name with one other letter is a slip.
                in_words: !plain.contains(|c: char| c.is_ascii_digit()),
                plain,
            }
        })
        .collect();
    let mut close = vec![];
    for i in 0..apart.len() {
        for j in i + 1..apart.len() {
            let (a, b) = (&names[i], &names[j]);
            let disjoint =
                (apart[i].rows.iter().zip(&apart[j].rows)).all(|(a, b)| a.is_none() || b.is_none());
            if !disjoint {
                continue;
            }
            let letters = a.letters.len().min(b.letters.len());
            let most = if letters >= 12 { 2 } else { 1 };
            let distance = if a.plain == b.plain {
                Some(0)
            } else if apart.len() <= MOST_NEAR && a.in_words && b.in_words && letters >= 6 {
                letters_apart(&a.letters, &b.letters, most)
            } else {
                None
            };
            close.extend(distance.map(|d| (d, i, j)));
        }
    }
    close.sort_unstable();
    let mut used = HashSet::new();
    (close.into_iter())
        .filter(|(_, i, j)| {
            let free = !used.contains(i) && !used.contains(j);
            if free {
                used.extend([*i, *j]);
            }
            free
        })
        .map(|(_, i, j)| Near {
            first: shown(apart[i]),
            second: shown(apart[j]),
        })
        .take(MOST_LISTED)
        .collect()
}

/// A column of the new file, and where its cells come from.
struct Source {
    /// The column in each file.
    columns: Vec<Option<usize>>,
    /// The names of the answers differ between the files, so their numbers mean different things.
    in_words: bool,
}

struct Computed {
    combined: Combined,
    sources: Vec<Source>,
    /// The people of the new file, by their rows.
    rows: Vec<Vec<Option<usize>>>,
}

fn compute(how: &Combining, files: &[Dataset]) -> CoreResult<Computed> {
    let times = how.times.len();
    let mut called = HashSet::new();
    if times < 2 || files.len() != times {
        return Err(CoreError::data("measure_one_file", ""));
    }
    if !(how.times.iter()).all(|t| !t.name.trim().is_empty() && called.insert(heading(&t.name))) {
        return Err(CoreError::data("measure_names", ""));
    }
    let refs: Vec<&Dataset> = files.iter().collect();
    let proposed = keys(&refs);
    let position = |d: &Dataset, name: &str| d.summary.columns.iter().position(|c| c.name == name);
    let said: Vec<Option<usize>> = (how.times.iter().zip(files))
        .map(|(t, d)| t.by.as_deref().and_then(|name| position(d, name)))
        .collect();
    let nothing_said = how.times.iter().all(|t| t.by.is_none());
    let fits = |key: &&Vec<usize>| match nothing_said {
        // A number of the row is no proof of who it is, so the app does not propose it by itself.
        true => {
            (key.iter().zip(&refs))
                .filter(|(c, d)| counts_rows(d, **c))
                .count()
                < 2
        }
        false => (key.iter().zip(&said)).all(|(c, s)| s.is_none_or(|s| s == *c)),
    };
    let partners = proposed.iter().find(fits);
    let sides: Vec<Side> = (files.iter().enumerate())
        .map(|(t, data)| {
            // A measurement that came later gets the partner of the column that the person chose.
            let key = match how.times[t].by {
                Some(_) => said[t],
                None => partners.map(|key| key[t]),
            };
            let people = key.map_or(vec![], |c| people_of(data, c));
            Side { data, key, people }
        })
        .collect();
    let found = matching(&sides, how);
    let shown = |p: &Person| Apart {
        text: p.text.clone(),
        rows: (p.rows.iter().zip(files))
            .map(|(row, d)| row.map(|r| number(d, r)))
            .collect(),
    };
    let apart: Vec<&Person> = (found.people.iter())
        .filter(|p| !p.is_everywhere())
        .collect();
    let matched = found.people.len() - apart.len();

    // The same question in several files stands in one group.
    let mut groups: Vec<Vec<Option<usize>>> = vec![];
    let mut by_name: HashMap<String, usize> = HashMap::new();
    for (t, side) in sides.iter().enumerate() {
        for c in (0..side.data.columns.len()).filter(|c| side.key != Some(*c)) {
            let place = *by_name
                .entry(heading(name(side.data, c)))
                .or_insert_with(|| {
                    groups.push(vec![None; times]);
                    groups.len() - 1
                });
            // Two columns of one file can differ only in their spaces.
            match groups[place][t] {
                None => groups[place][t] = Some(c),
                Some(_) => {
                    let mut own = vec![None; times];
                    own[t] = Some(c);
                    groups.push(own);
                }
            }
        }
    }
    let first_name = |group: &[Option<usize>]| {
        let named = |(t, c): (usize, &Option<usize>)| c.map(|c| name(&files[t], c).to_string());
        group.iter().enumerate().find_map(named).unwrap_or_default()
    };

    let (mut shared, mut kept_once) = (vec![], vec![]);
    for group in &groups {
        if group.iter().flatten().count() < 2 {
            kept_once.push(false);
            continue;
        }
        let (mut compared, mut differing, mut examples) = (0, 0, vec![]);
        for person in &found.people {
            let cell = |t: usize| match (group[t], person.rows[t]) {
                (Some(c), Some(row)) => text(&files[t], c, row),
                _ => String::new(),
            };
            let values: Vec<String> = (0..times).map(cell).collect();
            let mut said = values.iter().filter(|v| !v.is_empty()).map(|v| who(v));
            let (Some(first), Some(second)) = (said.next(), said.next()) else {
                continue;
            };
            compared += 1;
            if first != second || said.any(|v| v != first) {
                differing += 1;
                if examples.len() < MOST_EXAMPLES {
                    let person = person.text.clone();
                    examples.push(Differing { person, values });
                }
            }
        }
        let name = first_name(group);
        let mut questions = (group.iter().zip(files)).filter_map(|(c, d)| asked(d, (*c)?));
        let asked = questions.next().cloned();
        let fact = is_fact(&name) || asked.as_deref().is_some_and(is_fact);
        let once = (how.once.get(&name).copied()).unwrap_or(differing == 0 && compared >= ENOUGH);
        // Where most answers changed it is a measurement, and its changes are what the study is about.
        if !fact && !once && differing * 5 > compared {
            examples.clear();
        }
        kept_once.push(once);
        shared.push(SharedColumn {
            name,
            asked,
            once,
            compared,
            differing,
            examples,
            fact,
        });
    }

    let mut used = HashSet::new();
    let (mut columns, mut sources) = (vec![], vec![]);
    let mut add = |name: String, group: &[Option<usize>], time: Option<usize>| {
        let (mut own, mut copy) = (name.clone(), 2);
        while !used.insert(own.clone()) {
            own = format!("{name} ({copy})");
            copy += 1;
        }
        let from = (group.iter().zip(files))
            .map(|(c, d)| c.map(|c| self::name(d, c).to_string()))
            .collect();
        let at: Vec<Option<usize>> = (group.iter().enumerate())
            .map(|(t, c)| c.filter(|_| time.is_none_or(|time| time == t)))
            .collect();
        columns.push(Place {
            name: own,
            from,
            time,
        });
        let mut labels = (at.iter().zip(files)).filter_map(|(c, d)| {
            c.map(|c| (d.summary.columns[c].kind, &d.columns[c].labels))
                .filter(|(kind, _)| *kind == ColumnKind::Numeric)
        });
        let first = labels.next();
        let in_words = labels.any(|l| Some(l) != first);
        sources.push(Source {
            columns: at,
            in_words,
        });
    };
    let key: Option<Vec<Option<usize>>> = sides.iter().map(|s| s.key.map(Some)).collect();
    if let Some(key) = &key {
        add(first_name(key), key, None);
        for (group, _) in groups.iter().zip(&kept_once).filter(|(_, once)| **once) {
            add(first_name(group), group, None);
        }
        for (t, time) in how.times.iter().enumerate() {
            for (group, _) in groups.iter().zip(&kept_once).filter(|(_, once)| !**once) {
                let Some(c) = group[t] else { continue };
                let (own, several) = (name(&files[t], c), group.iter().flatten().count() > 1);
                let name = match several {
                    true => format!("{own} ({})", time.name.trim()),
                    false => own.to_string(),
                };
                add(name, group, Some(t));
            }
        }
    }

    let rows: Vec<Vec<Option<usize>>> = (found.people.iter())
        .filter(|p| how.keep_apart || p.is_everywhere())
        .map(|p| p.rows.clone())
        .collect();
    let facts = (sides.iter().enumerate())
        .map(|(t, side)| {
            let summary = &side.data.summary;
            let nameless = &found.nameless[t];
            TimeFacts {
                file_name: summary.file_name.clone(),
                sheet: summary.sheet.clone(),
                sheets: summary.sheets.clone(),
                sha256: summary.sha256.clone(),
                contents: summary.contents.clone(),
                rows: summary.rows,
                columns: summary.columns.iter().map(|c| c.name.clone()).collect(),
                by: side.key.map(|c| name(side.data, c).to_string()),
                counts_rows: side.key.is_some_and(|c| counts_rows(side.data, c)),
                nameless: (nameless.iter().take(MOST_LISTED))
                    .map(|r| number(side.data, *r))
                    .collect(),
                nameless_total: nameless.len(),
                missing: apart.iter().filter(|p| p.rows[t].is_none()).count(),
                changes: summary.changes.clone(),
            }
        })
        .collect();
    let of_spss = (files.iter()).any(|d| {
        let ending = extension(Path::new(&d.summary.file_name));
        ending == "sav" || ending == "zsav"
    });
    let combined = Combined {
        times: facts,
        keys: (proposed.iter().take(MOST_KEYS))
            .map(|key| {
                (key.iter().zip(files))
                    .map(|(c, d)| name(d, *c).to_string())
                    .collect()
            })
            .collect(),
        matched,
        apart_total: apart.len(),
        near: near(&apart, shown),
        apart: (apart.iter().take(MOST_LISTED)).map(|p| shown(p)).collect(),
        repeated_total: found.repeated.len(),
        repeated: (found.repeated.into_iter().take(MOST_LISTED))
            .map(|(time, text, rows)| RepeatedPerson {
                time,
                text,
                rows: rows.iter().map(|r| number(&files[time], *r)).collect(),
            })
            .collect(),
        shared,
        people: rows.len(),
        columns,
        extension: if of_spss { "sav" } else { "xlsx" },
    };
    Ok(Computed {
        combined,
        sources,
        rows,
    })
}

enum Cell {
    Empty,
    Number(f64),
    Words(String),
}

/// The first answer that the person gave, in the order of the measurements.
fn cell(files: &[Dataset], source: &Source, rows: &[Option<usize>]) -> Cell {
    for (t, (column, row)) in source.columns.iter().zip(rows).enumerate() {
        let (Some(c), Some(row)) = (column, row) else {
            continue;
        };
        let data = &files[t];
        let Some(value) = data.columns[*c].values[*row] else {
            continue;
        };
        let is_number = data.summary.columns[*c].kind == ColumnKind::Numeric;
        return match is_number && !source.in_words {
            true => Cell::Number(value),
            false => Cell::Words(data.value_text(*c, value)),
        };
    }
    Cell::Empty
}

fn workbook(made: &Computed, files: &[Dataset]) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    sheet.set_name("Data")?;
    let arabic = |c: char| ('\u{0600}'..='\u{06ff}').contains(&c);
    let columns = &made.combined.columns;
    sheet.set_right_to_left(columns.iter().any(|c| c.name.contains(arabic)));
    sheet.set_freeze_panes(1, 1)?;
    let bold = Format::new().set_bold();
    for (c, (place, source)) in (0u16..).zip(columns.iter().zip(&made.sources)) {
        let name = crate::export_xlsx::cell_text(&place.name);
        sheet.write_string_with_format(0, c, name, &bold)?;
        for (r, rows) in (1u32..).zip(&made.rows) {
            match cell(files, source, rows) {
                Cell::Empty => continue,
                Cell::Number(value) => sheet.write_number(r, c, value)?,
                Cell::Words(text) => {
                    sheet.write_string(r, c, crate::export_xlsx::cell_text(&text))?
                }
            };
        }
    }
    book.save_to_buffer()
}

/// The new file with the questions and the names of the answers of the SPSS files.
fn spss(made: &Computed, files: &[Dataset], how: &Combining, dest: &Path) -> CoreResult<Vec<u8>> {
    let mut labels = SpssLabels::default();
    for (place, source) in made.combined.columns.iter().zip(&made.sources) {
        let first = (source.columns.iter().enumerate()).find_map(|(t, c)| c.map(|c| (t, c)));
        let Some((t, c)) = first else { continue };
        let about = &files[t].summary.columns[c];
        // SPSS has little room for a name, so the question says which measurement it is too.
        let asked = about.description.clone().unwrap_or(about.name.clone());
        labels.descriptions.push(Some(match place.time {
            Some(time) => format!("{asked} ({})", how.times[time].name.trim()),
            None => asked,
        }));
        let numbers = about.kind == ColumnKind::Numeric && !source.in_words;
        labels.values.push(match numbers {
            true => files[t].columns[c].labels.clone(),
            false => BTreeMap::new(),
        });
    }
    let row = |rows: &Vec<Option<usize>>| {
        (made.sources.iter())
            .map(|source| match cell(files, source, rows) {
                Cell::Empty => String::new(),
                Cell::Number(value) => value.to_string(),
                Cell::Words(text) => text,
            })
            .collect()
    };
    let table = Table {
        names: (made.combined.columns.iter())
            .map(|c| c.name.clone())
            .collect(),
        rows: (made.rows.iter().enumerate())
            .map(|(i, rows)| (i + 1, row(rows)))
            .collect(),
        header: None,
        below: 0,
        noted: vec![],
    };
    // A code that is a word in the files stays one.
    let reading = Reading {
        as_written: true,
        ..Reading::default()
    };
    let data = build_dataset(
        table,
        file_name(dest),
        String::new(),
        Commas::default(),
        labels,
        reading,
    )?;
    let (bytes, _) =
        (crate::spss_file::sav(&data)).map_err(|e| CoreError::data("measure_save_failed", e))?;
    Ok(bytes)
}

/// What the new file would hold. Writes nothing.
pub fn preview(how: &Combining, files: &[Dataset]) -> CoreResult<Combined> {
    Ok(compute(how, files)?.combined)
}

/// Writes the new file. `seen`: the contents of the files that the person decided about.
pub fn combine(
    how: &Combining,
    files: &[Dataset],
    dest: &Path,
    seen: &[String],
) -> CoreResult<Written> {
    let made = compute(how, files)?;
    let combined = &made.combined;
    if extension(dest) != combined.extension {
        let ending = combined.extension;
        return Err(CoreError::InvalidArgument(format!(
            "The file name must end in .{ending}"
        )));
    }
    let real = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    let sources = || how.times.iter().filter_map(|t| t.file.path.as_deref());
    if sources().any(|p| real(Path::new(p)) == real(dest)) {
        return Err(CoreError::data("measure_over_source", ""));
    }
    if !(combined.times.iter().map(|t| &t.sha256)).eq(seen) {
        return Err(CoreError::data("measure_changed", ""));
    }
    if combined.times.iter().any(|t| t.by.is_none()) {
        return Err(CoreError::data("measure_no_key", ""));
    }
    if combined.people == 0 {
        return Err(CoreError::data("measure_nobody", ""));
    }
    let width = combined.columns.len();
    if width > MAX_COLUMNS || width * combined.people > MAX_CELLS {
        return Err(CoreError::data("too_many_cells", ""));
    }
    let bytes = match combined.extension {
        "sav" => spss(&made, files, how, dest)?,
        _ => workbook(&made, files)
            .map_err(|e| CoreError::data("measure_save_failed", e.to_string()))?,
    };
    crate::output_file::replace(dest, &bytes)
        .map_err(|e| CoreError::not_saved("measure_save_failed", e))?;
    Ok(Written {
        sha256: sha256_bytes(&bytes),
        combined: made.combined,
    })
}
