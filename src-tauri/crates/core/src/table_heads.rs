//! Names that stand in two rows: a question over several columns, and under it what each column asks. Some
//! survey programs write their files so, and so does a person who merges the cells over each part of a
//! questionnaire.

use crate::data_check::plain;
use crate::dataset::Grid;
use crate::table_file::{filled, is_number};
use std::collections::BTreeMap;

/// Rows that are looked at.
const LOOKED_AT: usize = 200;
/// Titles and notes can stand above the names.
const TOP_ROWS: usize = 12;
/// With fewer people the second row could be one of them.
const FEWEST: usize = 3;
/// SurveyMonkey writes these under a question with one column.
const NOTHING_SAID: [&str; 2] = ["response", "openendedresponse"];

type Row = (usize, Vec<String>);

fn cell(row: &[String], column: usize) -> &str {
    row.get(column).map_or("", |c| c.trim())
}

/// The column with the question that each column stands under; a column with a name of its own has none.
fn over(heads: &[String], parts: &[String]) -> Vec<Option<usize>> {
    let mut question = None;
    (0..heads.len().max(parts.len()))
        .map(|c| {
            if !cell(heads, c).is_empty() {
                question = (!cell(parts, c).is_empty()).then_some(c);
            }
            question.filter(|_| !cell(parts, c).is_empty())
        })
        .collect()
}

/// One name for each column out of the two rows.
pub(crate) fn joined(heads: &[String], parts: &[String]) -> Vec<String> {
    let over = over(heads, parts);
    let columns = |question: usize| over.iter().filter(|o| **o == Some(question)).count();
    (over.iter().enumerate())
        .map(|(c, question)| {
            let (head, part) = (cell(heads, c), cell(parts, c));
            let Some(question) = *question else {
                return if head.is_empty() { part } else { head }.to_string();
            };
            let head = cell(heads, question);
            let said = plain(part);
            let nothing = NOTHING_SAID.contains(&said.as_str()) || said == plain(head);
            match columns(question) == 1 && nothing {
                true => head.to_string(),
                false => format!("{head} [{part}]"),
            }
        })
        .collect()
}

/// Where the names of a new file stand when there are two rows of them: the row, and whether the one under
/// it belongs to it. A second row that names every column by itself needs no first one.
pub(crate) fn in_two_rows(grid: &Grid) -> Option<(usize, bool)> {
    let rows: Vec<&Row> = (grid.iter())
        .filter(|(_, r)| filled(r) > 0)
        .take(LOOKED_AT)
        .collect();
    let mut widths: Vec<usize> = rows.iter().map(|(_, r)| filled(r)).collect();
    widths.sort_unstable();
    let usual = *widths.get(widths.len() / 2)?;
    // A title has one cell or two.
    let place = (rows.iter().take(TOP_ROWS))
        .position(|(_, r)| filled(r) > 1 && filled(r) * 4 >= usual.min(12))?;
    let (heads, below) = rows[place..].split_first()?;
    let (parts, people) = below.split_first()?;
    if people.len() < FEWEST || !fits(&heads.1, &parts.1, people) {
        return None;
    }
    let width = people.iter().map(|(_, r)| r.len()).max().unwrap_or(0);
    let mut names: Vec<String> = (0..width.max(heads.1.len()))
        .map(|c| plain(cell(&parts.1, c)))
        .collect();
    let clear = !(names.iter()).any(|n| n.is_empty() || NOTHING_SAID.contains(&n.as_str()));
    names.sort_unstable();
    Some(match clear && names.windows(2).all(|w| w[0] != w[1]) {
        true => (parts.0, false),
        false => (heads.0, true),
    })
}

/// Whether the second row says what the columns under a question ask, and is not the first person.
fn fits(heads: &[String], parts: &[String], people: &[&Row]) -> bool {
    let over = over(heads, parts);
    let shared = |(c, question): (usize, &Option<usize>)| question.is_some_and(|q| q != c);
    if !over.iter().enumerate().any(shared) {
        return false;
    }
    let (mut said, mut again, mut apart, mut alone) = (0, 0, 0, 0);
    let mut numbers: BTreeMap<usize, Vec<f64>> = BTreeMap::new();
    for (c, question) in over.iter().enumerate() {
        let part = cell(parts, c);
        let mut answers: BTreeMap<&str, usize> = BTreeMap::new();
        for (_, row) in people {
            *answers.entry(cell(row, c)).or_default() += 1;
        }
        let empty = answers.remove("").unwrap_or(0);
        let there = people.len() - empty;
        if part.is_empty() {
            // Nearly everybody has something here, so a person would have it too.
            let named = !cell(heads, c).is_empty();
            alone += usize::from(named && empty * 10 <= people.len());
            continue;
        }
        let Some(question) = question else {
            // No question stands over it, so the two rows do not belong together.
            return false;
        };
        // A choice that was ticked is written with the words that stand over it.
        if answers.keys().all(|a| *a == part) {
            continue;
        }
        said += 1;
        if is_number(part) {
            let number = part.parse().unwrap_or(f64::NAN);
            numbers.entry(*question).or_default().push(number);
            continue;
        }
        again += usize::from(answers.contains_key(part));
        let few = answers.len() * 3 <= there && !answers.contains_key(part);
        let only_numbers = answers.keys().all(|a| is_number(a));
        let nothing = NOTHING_SAID.contains(&plain(part).as_str());
        apart += usize::from(few || only_numbers || nothing);
    }
    // The items of a part can be called by their numbers: 1, 2, 3.
    let counted = |n: &Vec<f64>| n.windows(2).all(|w| w[1] - w[0] == 1.0);
    let numbered = numbers.values().any(|n| n.len() > 2);
    if !numbers.is_empty() && !(numbered && numbers.values().all(counted)) {
        return false;
    }
    if numbered && alone > 0 {
        apart = said;
    }
    let enough = alone > 1 || (apart + alone > 1 && apart * 2 > said);
    apart > 0 && again * 10 <= said && enough
}

/// A short name such as Q1 or س12, which is clear without the question over it.
pub(crate) fn is_code(name: &str) -> bool {
    name.chars().count() <= 8
        && !name.contains(char::is_whitespace)
        && name.contains(char::is_alphabetic)
        && name.contains(char::is_numeric)
}
