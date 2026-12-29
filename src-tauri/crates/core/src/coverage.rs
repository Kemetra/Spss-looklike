//! Who has answered so far: whole pairs, single halves and places, counted from the file of all responses.
//! Only counts and the names of roles and places leave this file, never a code, an address or a row.
//! The numbers of people who were asked are the person's own and are compared in `coverage.ts`.
//! The rules are in `docs/plans/2026-12-28-who-has-answered.md`.

use crate::answer_sheet::loosely;
use crate::dataset::{is_missing, without_marks};
use crate::error::CoreResult;
use crate::responses::{person_text, read_base, tidy, Table};
use serde::{Deserialize, Serialize};
use std::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::Path;

const MOST_ROLES: usize = 12;
const MOST_GROUPS: usize = 60;

/// How the file says who belongs together, by the names of its columns.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    pub pair: Option<String>,
    pub role: Option<String>,
    /// The two people of a pair, as the person names them. Empty: not said yet.
    pub roles: [String; 2],
    pub group: Option<String>,
    /// The column that tells whether somebody answered twice. It can name people.
    pub person: Option<String>,
    /// The two people whom the sheet for the answers names. Empty: it names none.
    #[serde(default)]
    pub expected: Vec<String>,
}

/// What a role column has of the two people of the sheet. Any other answer is only said to be there: it can be a name.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleFit {
    /// Those of the two that are there, in the order of the sheet and as the file writes them.
    pub found: Vec<Option<String>>,
    pub others: bool,
}

/// Every code is in exactly one of `whole`, `halves`, `same_role`, `too_many` and `unclear_role`.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pairs {
    pub codes: usize,
    pub whole: usize,
    /// Only the first role answered, only the second, or one person whose role is not known.
    pub halves: [usize; 3],
    pub same_role: usize,
    pub too_many: usize,
    pub unclear_role: usize,
    /// Pairs in which this role answered.
    pub by_role: [usize; 2],
    /// Answers without the code of a pair.
    pub unnamed: usize,
    /// Codes that somebody would take for another one of the file, such as V3 and v-03.
    pub alike: usize,
    /// Pairs whose people stand in different places. They are in no group.
    pub two_places: usize,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupCount {
    /// Empty: no answer.
    pub text: String,
    pub people: usize,
    pub pairs: usize,
    pub whole: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    /// Rows with an answer to at least one question.
    pub rows: usize,
    pub only_codes: usize,
    /// The names of all columns, which tell whether this is the file of a given questionnaire.
    pub columns: Vec<String>,
    pub pair_columns: Vec<String>,
    pub role_columns: Vec<String>,
    /// For each of the role columns, in their order.
    pub role_fits: Vec<RoleFit>,
    pub group_columns: Vec<String>,
    /// Choices that cannot be followed: the column is gone, or what stands in it could name people.
    pub refused: Vec<String>,
    /// What stands in the column of the roles.
    pub role_answers: Vec<String>,
    pub pairs: Option<Pairs>,
    pub groups: Vec<GroupCount>,
}

impl Table {
    fn column(&self, name: &Option<String>) -> Option<usize> {
        let name = name.as_ref()?;
        self.names.iter().position(|n| n == name)
    }
    /// Whether the answers can be shown: each stands three times on average, and none is like an address. The codes of
    /// pairs stand twice, and names once.
    fn can_show(&self, column: usize, most: usize) -> bool {
        let (distinct, filled) = (self.distinct(column), self.filled(column));
        (1..=most).contains(&distinct)
            && distinct * 3 <= filled
            && !self.rows.iter().any(|r| r[column].contains('@'))
    }
}

fn texts_of(table: &Table, column: usize) -> Vec<String> {
    let all: BTreeSet<&String> = table.rows.iter().map(|r| &r[column]).collect();
    all.into_iter().filter(|t| !t.is_empty()).cloned().collect()
}

fn fit_of(texts: &[String], expected: &[String]) -> RoleFit {
    let expected: Vec<String> = expected.iter().map(|e| person_text(e)).collect();
    let is = |text: &String, e: &String| person_text(text) == *e;
    RoleFit {
        found: (expected.iter())
            .map(|e| texts.iter().find(|t| is(t, e)).cloned())
            .collect(),
        others: texts.iter().any(|t| !expected.iter().any(|e| is(t, e))),
    }
}

/// The answers of one pair: their role (0 or 1, when it is known) and their place.
type Member = (Option<usize>, String);

fn count_pair(members: &[Member], roles_known: bool, pairs: &mut Pairs) -> bool {
    let of = |role: usize| members.iter().filter(|m| m.0 == Some(role)).count();
    let (first, second) = (of(0), of(1));
    pairs.by_role[0] += usize::from(first > 0);
    pairs.by_role[1] += usize::from(second > 0);
    let whole = members.len() == 2 && (!roles_known || (first == 1 && second == 1));
    if whole {
        pairs.whole += 1;
    } else if members.len() > 2 {
        pairs.too_many += 1;
    } else if members.len() == 1 {
        pairs.halves[members[0].0.unwrap_or(2)] += 1;
    } else if first + second < 2 {
        pairs.unclear_role += 1;
    } else {
        pairs.same_role += 1;
    }
    whole
}

pub fn coverage(path: &Path, frame: &Frame) -> CoreResult<Coverage> {
    let mut table = read_base(path)?;
    for cell in table.rows.iter_mut().flatten() {
        *cell = tidy(&without_marks(cell));
        if is_missing(cell) {
            cell.clear();
        }
    }
    let form = table.of_the_form();
    let pair = table.column(&frame.pair).filter(|c| !form.contains(c));
    let person = table.column(&frame.person);
    let shown = |column: usize, most: usize| {
        !form.contains(&column)
            && Some(column) != person
            && Some(column) != pair
            && table.can_show(column, most)
    };
    // Its answers are only compared with the two names that the person wrote, unless they can be shown.
    let role = table.column(&frame.role).filter(|c| Some(*c) != pair);
    let showing = role.filter(|c| shown(*c, MOST_ROLES));
    let group = table
        .column(&frame.group)
        .filter(|c| shown(*c, MOST_GROUPS));
    let names = |fits: &dyn Fn(usize) -> bool| -> Vec<String> {
        let all = (0..table.names.len()).filter(|c| fits(*c));
        all.map(|c| table.names[c].clone()).collect()
    };
    // In whole pairs every code stands twice, and mistakes make a few more.
    let pair_columns = names(&|c| {
        !form.contains(&c) && table.filled(c) > 0 && table.distinct(c) * 3 >= table.filled(c)
    });
    let role_columns = names(&|c| shown(c, MOST_ROLES));
    let role_fits = (0..table.names.len())
        .filter(|c| shown(*c, MOST_ROLES))
        .map(|c| fit_of(&texts_of(&table, c), &frame.expected))
        .collect();
    let group_columns = names(&|c| shown(c, MOST_GROUPS));
    let refused = [
        ("pair", &frame.pair, pair),
        ("role", &frame.role, role),
        ("group", &frame.group, group),
    ];
    let refused = (refused.iter())
        .filter(|(_, asked, found)| asked.is_some() && found.is_none())
        .map(|(what, ..)| what.to_string())
        .collect();

    // Somebody who only has a code or an address has not answered.
    let codes: HashSet<usize> = [pair, role, group, person, table.email_column()]
        .into_iter()
        .flatten()
        .collect();
    let questions: Vec<usize> = (0..table.names.len())
        .filter(|c| !form.contains(c) && !codes.contains(c))
        .collect();
    let before = table.rows.len();
    if !questions.is_empty() {
        (table.rows).retain(|r| questions.iter().any(|c| !r[*c].is_empty()));
    }

    let role_answers = showing.map(|c| texts_of(&table, c)).unwrap_or_default();
    let roles = frame.roles.each_ref().map(|r| person_text(r));
    let role = role.filter(|_| roles.iter().all(|r| !r.is_empty()) && roles[0] != roles[1]);

    let mut groups: BTreeMap<String, GroupCount> = BTreeMap::new();
    let mut members: BTreeMap<String, Vec<Member>> = BTreeMap::new();
    let mut pairs = Pairs::default();
    for row in &table.rows {
        let place = group.map(|c| row[c].clone()).unwrap_or_default();
        groups.entry(place.clone()).or_default().people += 1;
        let Some(pair) = pair else { continue };
        let code = row[pair].clone();
        if code.is_empty() {
            pairs.unnamed += 1;
            continue;
        }
        let role = role.and_then(|c| roles.iter().position(|r| *r == person_text(&row[c])));
        members.entry(code).or_default().push((role, place));
    }
    let mut written: BTreeMap<String, usize> = BTreeMap::new();
    for (code, all) in &members {
        *written.entry(loosely(code)).or_default() += 1;
        let whole = count_pair(all, role.is_some(), &mut pairs);
        let places: BTreeSet<&String> =
            all.iter().map(|m| &m.1).filter(|p| !p.is_empty()).collect();
        if places.len() > 1 {
            pairs.two_places += 1;
            continue;
        }
        let place = places.first().map(|p| p.to_string()).unwrap_or_default();
        let count = groups.entry(place).or_default();
        count.pairs += 1;
        count.whole += usize::from(whole);
    }
    pairs.codes = members.len();
    pairs.alike = written.values().filter(|n| **n > 1).map(|n| n - 1).sum();

    let mut groups: Vec<GroupCount> = (groups.into_iter())
        .filter(|_| group.is_some())
        .map(|(text, count)| GroupCount { text, ..count })
        .collect();
    groups.sort_by_key(|g| (g.text.is_empty(), Reverse(g.people)));
    Ok(Coverage {
        rows: table.rows.len(),
        only_codes: before - table.rows.len(),
        columns: table.names,
        pair_columns,
        role_columns,
        role_fits,
        group_columns,
        refused,
        role_answers,
        pairs: pair.map(|_| pairs),
        groups,
    })
}
