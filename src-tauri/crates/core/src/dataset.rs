//! Reads a person's own data file (Excel or CSV) into memory. The file is never modified and its
//! contents are never written to app storage.

use crate::as_written::{self, Change, What};
use crate::design::{DesignRecord, DesignSign};
use crate::error::{CoreError, CoreResult};
use crate::file_scores::Found;
use crate::reply;
use crate::table_heads::in_two_rows;
use crate::table_side;
use calamine::{Data, Range, Reader, SheetType};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::Path;
use std::sync::Arc;

use crate::join::Joined;
use crate::mend::{Mended, Mixed, Stray};
use crate::order::{first_way, numbered};
use crate::prepare::{ExcludedPeople, Origin, Preparation};
use crate::security::Contents;
use crate::spss_file::FromSpss;
use crate::table_file::{
    content, first_rows, names_below, notice, short_names, split, unmarked_utf16, without_result,
    Content, Noticed, Reading, Table,
};
use crate::workbook_limits::{cells, formulas, layout, merged_cells, open, NoCells};
use crate::written_numbers::{with_unit, Commas, DoubtfulNumber, Writing};

pub const MAX_FILE_BYTES: u64 = 100 * 1024 * 1024;
pub const MAX_ROWS: usize = 200_000;
pub const MAX_COLUMNS: usize = 1_000;
pub const MAX_CELLS: usize = 5_000_000;
const PREVIEW_ROWS: usize = 50;
/// Numeric columns with at most this many different values can also be read as categories.
pub const MAX_CATEGORY_CODES: usize = 10;
/// The answers of a column are listed for the screen up to this many different ones.
const MAX_LISTED_ANSWERS: usize = 15;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ColumnKind {
    Numeric,
    Text,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ColumnSummary {
    /// `V1`, `V2`...: the only name R ever sees.
    pub key: String,
    pub name: String,
    /// The question text that SPSS files keep next to the short name.
    pub description: Option<String>,
    /// The question that several columns of a form stand under, once it is no part of their names.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub question: Option<String>,
    /// What the SPSS file calls the column, such as `a1`, when its question stands as the name here.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    /// What its numbers are counted in, such as years, when the person said it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<String>,
    pub kind: ColumnKind,
    pub valid: usize,
    pub missing: usize,
    pub distinct: usize,
    /// Set when most cells are numbers but some are not, so the column had to be read as text: these
    /// words, and how many cells have one. A long list is cut.
    pub stray_text: Vec<Stray>,
    pub stray_cells: usize,
    /// A number such as "1,200" whose mark could stand for thousands or for decimals.
    pub doubtful_number: Option<DoubtfulNumber>,
    /// Counting each value makes sense, so a number here may be a code (1 = Cairo) or a quantity.
    pub categorical: bool,
    /// Whether SPSS gave names to the values.
    pub labelled: bool,
    /// The person gave the numbers their names, and no group was made of them.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub named: bool,
    /// Values such as 99 or 999 that stand far from the rest and may mean "no answer".
    pub suspect_codes: Vec<f64>,
    /// The lowest and the highest number; `None` for text.
    pub low: Option<f64>,
    pub high: Option<f64>,
    /// A low, a middle and a high number for these people: a tenth, a half and nine tenths of them lie
    /// at or below. `None` for text.
    pub usual: Option<[f64; 3]>,
    /// Every different answer with its count; empty when there are many.
    pub answers: Vec<AnswerCount>,
    /// Every name that a number of this column has, also of the ones that nobody chose. For a column of the file and
    /// for an item that was turned round.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub all_names: Vec<NamedValue>,
    /// What its SPSS file declares as no answer. Such cells are empty here.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub no_answer: Vec<NoAnswer>,
    /// How the app made this column; `None` for the columns of the file.
    pub origin: Option<Origin>,
    /// A survey program wrote it about the reply itself, such as its number or its time.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub about_reply: bool,
    /// One of its cells, when they are codes such as 007 that were left as words.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codes: Option<String>,
}

impl ColumnSummary {
    /// The name that the column has in the file. Work on a file finds its columns by it.
    pub fn own_name(&self) -> &str {
        self.code.as_deref().unwrap_or(&self.name)
    }

    /// The same column for one of two people, or for the gap between them.
    pub(crate) fn end_with(&mut self, word: &str) {
        let words = [self.code.as_mut(), self.description.as_mut()];
        for text in std::iter::once(&mut self.name).chain(words.into_iter().flatten()) {
            *text = format!("{text} ({word})");
        }
    }

    /// Goes back to the name of the file, with the question beside it, unless the person said what it means.
    pub(crate) fn go_by_code(&mut self) {
        if let Some(code) = self.code.take() {
            let question = std::mem::replace(&mut self.name, code);
            self.description.get_or_insert(question);
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct NamedValue {
    pub value: i64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(untagged)]
pub enum NoAnswer {
    Number(f64),
    /// All numbers or days from one to another. `None`: there is no end on that side.
    Between {
        from: Option<String>,
        to: Option<String>,
    },
    /// Among words or days, with the name that the file gives to it.
    Text {
        text: String,
        name: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AnswerCount {
    pub value: f64,
    pub text: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatasetSummary {
    /// Identifies this opened file, so that a result can never come from a file opened later.
    pub token: String,
    pub file_name: String,
    pub sheet: Option<String>,
    pub sheets: Vec<String>,
    /// How the letters of a CSV file were read; `None` for other files.
    pub encoding: Option<String>,
    /// The column that SPSS counted people by when it saved the file ("Weight cases"). The app does not
    /// apply it by itself.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weighted_by: Option<String>,
    /// Set when the ordinary way to read the table did not fit.
    pub reading: Option<Reading>,
    /// What is read in another way than it stands in the file.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub changes: Vec<Change>,
    /// Rows under the table that are not people, and that were left out.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub left_below: Vec<usize>,
    pub sha256: String,
    /// The same for two savings of one table: its names, its cells and the places of its rows.
    pub contents: String,
    pub rows: usize,
    pub columns: Vec<ColumnSummary>,
    /// Set when a row stands for a unit with two people instead of one person.
    pub joined: Option<Joined>,
    /// What the person said about how the rows go together, and what the file shows as long as nobody has.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub design: Option<DesignRecord>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub design_sign: Option<DesignSign>,
    /// People whom the person left out of every analysis.
    pub excluded: Option<ExcludedPeople>,
    /// Scores that somebody calculated before, and items that stand in the file twice.
    #[serde(skip_serializing_if = "Found::is_empty")]
    pub found: Found,
    pub preview: Vec<Vec<String>>,
}

#[derive(Debug, Clone)]
pub struct Column {
    pub values: Vec<Option<f64>>,
    /// Display text of a code: every group of a text column, or the labels of an SPSS column.
    pub labels: BTreeMap<i64, String>,
}

#[derive(Debug, Clone)]
pub struct Dataset {
    pub summary: DatasetSummary,
    pub columns: Vec<Column>,
    pub sha256: String,
    /// Where each row stands in the file, counted as the spreadsheet (or SPSS) counts.
    pub row_numbers: Vec<usize>,
    /// Rows at the end that do not look like people but count as such.
    pub below: Vec<usize>,
    /// Rows that the spreadsheet does not show, often because of a filter.
    pub hidden: Vec<usize>,
    /// What the person decided about the answers. `base` is the file without these decisions.
    pub preparation: Preparation,
    pub base: Option<Arc<Dataset>>,
    /// The file with its answers mended, when the person mended some.
    pub mended: Option<Arc<Mended>>,
    /// The numbers in columns of words that are mostly numbers, by the key of the column.
    pub mixed: Arc<BTreeMap<String, Mixed>>,
    /// The rows of `base` behind each row: twice the same, or those of the two people in it.
    /// `None` when every row of `base` is still in its place.
    pub rows_in_base: Option<Vec<[usize; 2]>>,
    /// What an SPSS file says beyond the table. `None` for other files.
    pub spss: Option<Arc<FromSpss>>,
}

impl Dataset {
    /// Recounts everything the summary says about the values.
    pub(crate) fn refresh(&mut self) {
        for i in 0..self.columns.len() {
            let mut counts: BTreeMap<u64, (f64, usize)> = BTreeMap::new();
            for v in self.columns[i].values.iter().flatten() {
                // Adding zero turns -0 into 0.
                counts.entry((v + 0.0).to_bits()).or_insert((*v, 0)).1 += 1;
            }
            let mut counts: Vec<(f64, usize)> = counts.into_values().collect();
            counts.sort_by(|a, b| a.0.total_cmp(&b.0));
            let answers = if counts.len() <= MAX_LISTED_ANSWERS {
                counts
                    .iter()
                    .map(|(value, count)| AnswerCount {
                        value: *value,
                        text: self.value_text(i, *value),
                        count: *count,
                    })
                    .collect()
            } else {
                vec![]
            };
            let valid = counts.iter().map(|c| c.1).sum();
            let suspects = match &self.summary.columns[i] {
                c if c.kind == ColumnKind::Numeric && c.origin.is_none() => {
                    suspect_codes(&self.columns[i])
                }
                _ => vec![],
            };
            let numbers = self.summary.columns[i].kind == ColumnKind::Numeric;
            // An item that was turned round takes its names from the answers in words, also the ones that nobody chose.
            let origin = &self.summary.columns[i].origin;
            let is_answer = matches!(origin, None | Some(Origin::Reversed { .. }));
            let names = self.columns[i]
                .labels
                .iter()
                .filter(|_| numbers && is_answer);
            let names = names.map(|(value, text)| NamedValue {
                value: *value,
                text: text.clone(),
            });
            let names = names.collect();
            let ends = |c: Option<&(f64, usize)>| c.filter(|_| numbers).map(|c| c.0);
            let col = &mut self.summary.columns[i];
            col.low = ends(counts.first());
            col.high = ends(counts.last());
            col.usual = (numbers && !counts.is_empty()).then(|| {
                let people: usize = counts.iter().map(|c| c.1).sum();
                [0.1, 0.5, 0.9].map(|part| {
                    let place = (part * people as f64).ceil() as usize;
                    let mut seen = 0;
                    let found = counts.iter().find(|c| {
                        seen += c.1;
                        seen >= place
                    });
                    found.map_or(f64::NAN, |c| c.0)
                })
            });
            col.valid = valid;
            col.missing = self.summary.rows - valid;
            col.distinct = counts.len();
            col.answers = answers;
            col.all_names = names;
            col.suspect_codes = suspects;
            let categorical = self.is_categorical(i);
            self.summary.columns[i].categorical = categorical;
        }
        self.summary.preview = (0..self.summary.rows.min(PREVIEW_ROWS))
            .map(|r| {
                (0..self.columns.len())
                    .map(|c| match self.columns[c].values[r] {
                        Some(v) => self.value_text(c, v),
                        None => String::new(),
                    })
                    .collect()
            })
            .collect();
    }

    /// The same table with every column called as the file calls it.
    pub(crate) fn by_own_names(mut self) -> Self {
        (self.summary.columns.iter_mut()).for_each(ColumnSummary::go_by_code);
        self
    }

    pub fn index_of(&self, key: &str) -> Option<usize> {
        self.summary.columns.iter().position(|c| c.key == key)
    }

    /// The name to print in results: numbers made from words keep the name of the question.
    pub fn result_name(&self, index: usize) -> &str {
        let col = &self.summary.columns[index];
        match &col.origin {
            Some(Origin::Coded { from, .. }) => self
                .index_of(from)
                .map_or(&col.name, |i| &self.summary.columns[i].name),
            _ => &col.name,
        }
    }

    /// Display text of one value of a column.
    pub fn value_text(&self, index: usize, value: f64) -> String {
        let label = (value.fract() == 0.0)
            .then(|| self.columns[index].labels.get(&(value as i64)))
            .flatten();
        match label {
            Some(text) => text.clone(),
            // The way there and back would change a digit of a long number, such as that of an identity card.
            None if value.fract() == 0.0 => format!("{value}"),
            // 3.3333333333333335 is noise to a reader; typed decimals stay as they are.
            None => format!("{}", (value * 1e10).round() / 1e10),
        }
    }

    /// Whether counting each value makes sense, as for gender codes or a 1 to 5 scale.
    pub fn is_categorical(&self, index: usize) -> bool {
        let col = &self.summary.columns[index];
        if matches!(
            col.origin,
            Some(Origin::Score { .. } | Origin::Pair { .. } | Origin::Difference { .. })
        ) {
            return false;
        }
        col.kind == ColumnKind::Text
            || !self.columns[index].labels.is_empty()
            || (col.distinct <= MAX_CATEGORY_CODES
                && self.columns[index]
                    .values
                    .iter()
                    .flatten()
                    .all(|v| v.fract() == 0.0))
    }
}

/// Labels that come with SPSS files, by column position.
#[derive(Debug, Default)]
pub struct SpssLabels {
    pub descriptions: Vec<Option<String>>,
    pub values: Vec<BTreeMap<i64, String>>,
    /// The numbers of the column are names of other codes, such as 2019 for "a", so they stay words.
    pub named: Vec<bool>,
}

pub fn extension(path: &Path) -> String {
    path.extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default()
}

/// Opens an Excel, OpenDocument or CSV file, also one in a zip. SPSS files go through
/// `spss_file::open_sav`. `encoding` replaces the automatic choice for a CSV file whose letters look wrong.
pub fn load_table_file(
    path: &Path,
    sheet: Option<&str>,
    encoding: Option<&str>,
    reading: Option<Reading>,
) -> CoreResult<Dataset> {
    Ok(read_table_file(path, sheet, encoding, reading, false)?.0)
}

/// Opens a file to be looked at, and says what the app noticed about its table.
pub fn look_at_table_file(
    path: &Path,
    sheet: Option<&str>,
    encoding: Option<&str>,
    reading: Option<Reading>,
) -> CoreResult<(Dataset, Noticed)> {
    read_table_file(path, sheet, encoding, reading, true)
}

/// The way of ordering that is kept with the work: the first one that gives these codes, and 0 when no
/// answers in words have an order by themselves.
pub(crate) fn order_kept(data: &Dataset, order: u8) -> u8 {
    let columns = data.summary.columns.iter().zip(&data.columns);
    (columns.filter(|(about, _)| about.kind == ColumnKind::Text))
        .map(|(_, c)| first_way(&c.labels, order))
        .max()
        .unwrap_or(0)
}

fn read_table_file(
    path: &Path,
    sheet: Option<&str>,
    encoding: Option<&str>,
    reading: Option<Reading>,
    looking: bool,
) -> CoreResult<(Dataset, Noticed)> {
    let bytes = read_limited(path)?;
    let mut reading = reading.unwrap_or_default();
    let propose = std::mem::take(&mut reading.propose);
    // These say something about SPSS files only.
    (reading.arabic_letters, reading.label_names) = (false, false);
    reading.names_apart = false;
    let ending = extension(path);
    let times = match reading.as_written {
        true => Times::AsWritten,
        false => Times::DaysOnly,
    };
    let mut cells = read_cells(&ending, &bytes, sheet, encoding, propose, looking, times)?;
    let on_its_side = looking && !reading.turned && table_side::on_its_side(&cells.grid);
    let turned = reading.turned.then(|| table_side::turned_rows(&cells.grid));
    if let Some(columns) = &turned {
        table_side::turn_cells(&mut cells, columns);
    }
    // The person can have said that there are no names.
    if propose && reading.header != Some(0) {
        let found = in_two_rows(&cells.grid);
        reading.two_rows = found.is_some_and(|(_, both)| both);
        let row = found.map(|(row, _)| row);
        reading.header = row.or_else(|| names_below(&cells.grid));
    }
    let commas = Commas {
        semicolons: cells.semicolons,
        agreed: reading.decimal_comma,
    };
    let (mut table, mut noticed) = if looking {
        let first = first_rows(&cells.grid);
        let table = split(cells.grid, reading.header, reading.two_rows)?;
        let asks = commas == Commas::default();
        let noticed = notice(&first, &table, asks, reading.two_rows);
        (table, noticed)
    } else {
        let table = split(cells.grid, reading.header, reading.two_rows)?;
        (table, Noticed::default())
    };
    noticed.on_its_side = on_its_side;
    if reading.turned {
        table_side::name_the_people(&mut table.names);
    }
    reading.header = table.header;
    let people = table.rows.len() - table.below;
    let below: Vec<usize> = table.rows[people..].iter().map(|(n, _)| *n).collect();
    reading.without_end |= propose && !below.is_empty();
    if reading.without_end {
        table.rows.truncate(people);
    }
    if looking {
        noticed.without_result = without_result(&cells.no_result, &table);
    }
    let first = cells.first_column;
    table.noted = as_written::merged(&cells.merged, first, turned.as_ref(), &table);
    let odd = as_written::odd_cells(&cells.odd, &table);
    table.noted.extend(odd);
    let mut dataset = build_dataset(
        table,
        file_name(path),
        crate::security::sha256_bytes(&bytes),
        commas,
        SpssLabels::default(),
        reading,
    )?;
    reading.answer_order = order_kept(&dataset, reading.answer_order);
    let whole = dataset.summary.columns.iter().map(|c| c.name.as_str());
    let short = short_names(whole, reading.two_rows);
    noticed.under_one_question = short.len();
    reading.short_names &= !short.is_empty();
    for (i, question, name) in short.into_iter().filter(|_| reading.short_names) {
        let about = &mut dataset.summary.columns[i];
        let changes = dataset.summary.changes.iter_mut();
        (changes.filter(|c| c.column == about.name)).for_each(|c| c.column.clone_from(&name));
        (about.name, about.question) = (name, Some(question));
    }
    let shown = |row: &usize| cells.hidden.binary_search(row).is_err();
    dataset.hidden = (dataset.row_numbers.iter().copied())
        .filter(|row| !shown(row))
        .collect();
    dataset.summary.sheet = cells.sheet;
    dataset.summary.sheets = cells.sheets;
    dataset.summary.encoding = cells.encoding;
    dataset.summary.reading = Some(reading).filter(|r| *r != Reading::default());
    match reading.without_end {
        true => dataset.summary.left_below = below,
        false => dataset.below = below,
    }
    Ok((dataset, noticed))
}

/// Opens a CSV file that ships inside the app.
pub fn load_built_in_csv(name: &str, bytes: &[u8]) -> CoreResult<Dataset> {
    load_built_in_as(name, bytes, 0)
}

/// The same, with its answers in words in the order `answer_order` (`order.rs`). Work saved before the
/// sample had an order goes on with 0, the alphabet, and keeps its numbers.
pub fn load_built_in_as(name: &str, bytes: &[u8], answer_order: u8) -> CoreResult<Dataset> {
    let (grid, semicolons, _) = read_delimited(bytes, None)?;
    let mut reading = Reading {
        answer_order,
        ..Reading::default()
    };
    let mut dataset = build_dataset(
        split(grid, None, false)?,
        name.to_string(),
        crate::security::sha256_bytes(bytes),
        Commas {
            semicolons,
            agreed: false,
        },
        SpssLabels::default(),
        reading,
    )?;
    reading.answer_order = order_kept(&dataset, answer_order);
    dataset.summary.reading = Some(reading).filter(|r| *r != Reading::default());
    Ok(dataset)
}

pub fn file_name(path: &Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

pub fn read_limited(path: &Path) -> CoreResult<Vec<u8>> {
    let meta = std::fs::metadata(path)
        .map_err(|_| CoreError::data("file_not_found", path.display().to_string()))?;
    if !meta.is_file() {
        return Err(CoreError::data(
            "file_not_found",
            path.display().to_string(),
        ));
    }
    if meta.len() > MAX_FILE_BYTES {
        return Err(CoreError::data("file_too_large", ""));
    }
    std::fs::read(path).map_err(|e| CoreError::data("file_unreadable", e.to_string()))
}

/// The filled and empty rows of a file, each with its number in the spreadsheet.
pub(crate) type Grid = Vec<(usize, Vec<String>)>;

struct Sheet {
    name: String,
    grid: Grid,
    /// How many empty columns stand before the first one.
    first_column: usize,
    no_result: Vec<NoResult>,
    odd: Vec<Odd>,
    /// Kept by the reader of old Excel files. Those of the others are read with the hidden rows.
    merged: Vec<Region>,
}

/// The first row and column of cells that were merged, and the last ones, as the file counts them from 0.
pub(crate) type Region = [u32; 4];

/// A cell that is read in another way than Excel holds it: its row, its place in the row of the grid, what is
/// another way, and the number.
pub(crate) type Odd = (usize, usize, What, f64);

/// A cell with a formula and no result. It is read as empty.
pub(crate) struct NoResult {
    pub row: usize,
    /// Its place in the row of the grid.
    pub column: usize,
    /// What Excel wrote instead, such as "#DIV/0!". Nothing when the formula was never calculated.
    pub error: String,
}

/// The cells of a sheet for which Excel wrote an error.
fn errors(range: &Range<Data>) -> impl Iterator<Item = NoResult> + '_ {
    let first = range.start().map_or(1, |(row, _)| row as usize + 1);
    range.used_cells().filter_map(move |(row, column, cell)| {
        let Data::Error(error) = cell else {
            return None;
        };
        Some(NoResult {
            row: first + row,
            column,
            error: error.to_string(),
        })
    })
}

fn odd_cells(range: &Range<Data>, whole_times: bool) -> impl Iterator<Item = Odd> + '_ {
    let first = range.start().map_or(1, |(row, _)| row as usize + 1);
    range.used_cells().filter_map(move |(row, column, cell)| {
        let (what, number) = as_written::odd(cell, whole_times)?;
        Some((first + row, column, what, number))
    })
}

/// Formulas that no program calculated yet, as in a file that a script wrote. The whole column looks empty
/// then, so the formulas are only read when there is such a column.
fn never_calculated(
    range: &Range<Data>,
    formulas: impl FnOnce(&HashSet<u32>) -> Option<HashSet<(u32, u32)>>,
) -> Vec<NoResult> {
    let has_values = |c: &usize| {
        range
            .rows()
            .filter(|r| r[*c] != Data::Empty)
            .nth(2)
            .is_some()
    };
    let columns: Vec<usize> = (0..range.width()).filter(|c| !has_values(c)).collect();
    let (Some((top, left)), true) = (range.start(), range.height() > 3 && !columns.is_empty())
    else {
        return vec![];
    };
    let places = columns.iter().map(|c| left + *c as u32).collect();
    let Some(formulas) = formulas(&places) else {
        return vec![];
    };
    let is_open =
        |row: usize, column: usize| formulas.contains(&(top + row as u32, left + column as u32));
    let rows = range.rows().enumerate();
    rows.flat_map(|(row, cells)| {
        let columns = columns.iter().copied();
        columns
            .filter(move |c| cells[*c] == Data::Empty && is_open(row, *c))
            .map(move |column| NoResult {
                row: top as usize + 1 + row,
                column,
                error: String::new(),
            })
    })
    .collect()
}

/// Why a sheet cannot be read whose cells stand further apart than the app has room for. Often one cell far
/// from the table does that, and without the empty rows and columns between them there is room.
pub(crate) fn too_far_apart(filled: impl Iterator<Item = (u32, u32)>, name: &str) -> CoreError {
    let (rows, columns): (HashSet<u32>, HashSet<u32>) = filled.unzip();
    match fits(rows.len(), columns.len()) {
        true => CoreError::data("far_cell", name),
        false => CoreError::data("too_many_cells", ""),
    }
}

pub(crate) fn fits(rows: usize, columns: usize) -> bool {
    rows <= MAX_ROWS + 1 && columns <= MAX_COLUMNS && rows * columns <= MAX_CELLS
}

fn read_workbook(
    bytes: &[u8],
    sheet: Option<&str>,
    skip_covers: bool,
    looking: bool,
    times: Times,
) -> CoreResult<(Sheet, Vec<String>)> {
    let mut book = open(bytes)?;
    let sheets = book.sheet_names().to_vec();
    // Chart sheets are listed too, but have no cells.
    let without_cells: Vec<String> = (book.sheets_metadata().iter())
        .filter(|s| s.typ != SheetType::WorkSheet)
        .map(|s| s.name.clone())
        .collect();
    if let Some(wanted) = sheet {
        if !sheets.iter().any(|s| s == wanted) {
            return Err(CoreError::data("file_unreadable", wanted));
        }
    }
    // Without a choice, take the first sheet that has something in it. In a new file a sheet without a
    // table, such as a cover, gives way to one that has a table.
    let mut cover = None;
    let candidates: Vec<String> = match sheet {
        Some(s) => vec![s.to_string()],
        None => sheets.clone(),
    };
    for name in candidates {
        let range = match cells(&mut book, &name) {
            Ok(range) => range,
            Err(NoCells::Refused(e)) => return Err(e),
            Err(NoCells::Unreadable) if without_cells.contains(&name) => continue,
            // Another sheet in its place would look like the one that the person meant.
            Err(NoCells::Unreadable) => return Err(CoreError::data("sheet_unreadable", name)),
        };
        let (first, column) = range.start().unwrap_or_default();
        let grid: Grid = (first as usize + 1..)
            .zip(range.rows())
            .map(|(number, row)| (number, row.iter().map(|c| times.text(c)).collect()))
            .collect();
        let filled = |least: usize| {
            let wide = |row: &&(usize, Vec<String>)| {
                row.1.iter().filter(|c| !c.is_empty()).count() >= least
            };
            grid.iter().filter(wide).count()
        };
        if filled(1) == 0 {
            continue;
        }
        let is_cover = skip_covers && filled(2) < 3;
        // Only the first look at a file speaks of them, and formulas take as long to read as the values.
        let mut no_result = vec![];
        if looking {
            no_result.extend(errors(&range));
            no_result.extend(never_calculated(&range, |columns| {
                formulas(&mut book, &name, columns)
            }));
        }
        let sheet = Sheet {
            odd: odd_cells(&range, times != Times::DaysOnly).collect(),
            merged: merged_cells(&book, &name),
            no_result,
            first_column: column as usize,
            grid,
            name,
        };
        if !is_cover {
            return Ok((sheet, sheets));
        }
        cover = cover.or(Some(sheet));
    }
    if let Some(sheet) = cover {
        return Ok((sheet, sheets));
    }
    Err(CoreError::data(
        if sheet.is_some() {
            "sheet_empty"
        } else {
            "file_empty"
        },
        "",
    ))
}

/// How cells that hold a day or a time are written.
#[derive(Clone, Copy, PartialEq)]
pub(crate) enum Times {
    /// Without the time that stands beside a day, as earlier versions read them.
    DaysOnly,
    /// With the time, for the list of responses.
    WithTime,
    /// The same, and in an OpenDocument file as in all others.
    AsWritten,
}

impl Times {
    fn text(self, cell: &Data) -> String {
        match self {
            Times::DaysOnly => cell_text(cell),
            Times::WithTime => cell_text_with_time(cell),
            Times::AsWritten => as_written::time_text(cell).unwrap_or_else(|| cell_text(cell)),
        }
    }
}

pub(crate) fn cell_text(cell: &Data) -> String {
    match cell {
        Data::Empty | Data::Error(_) => String::new(),
        Data::Float(f) => format!("{f}"),
        Data::Bool(b) => (if *b { "TRUE" } else { "FALSE" }).into(),
        // A time of the day has no date of its own.
        Data::DateTime(d) if d.is_datetime() && (0.0..1.0).contains(&d.as_f64()) => {
            let (_, _, _, hour, minute, second, _) = d.to_ymd_hms_milli();
            format!("{hour:02}:{minute:02}:{second:02}")
        }
        Data::DateTime(d) if d.is_datetime() => {
            let (year, month, day, ..) = d.to_ymd_hms_milli();
            format!("{year:04}-{month:02}-{day:02}")
        }
        other => other.to_string().trim().to_string(),
    }
}

/// How many cells each row of a CSV file has, without keeping any of them. Empty lines are not rows.
fn widths(text: &str, delimiter: u8) -> impl Iterator<Item = usize> + '_ {
    let mut reader = csv_core::ReaderBuilder::new().delimiter(delimiter).build();
    let mut left = text.as_bytes();
    let mut done = false;
    std::iter::from_fn(move || {
        use csv_core::ReadFieldResult::{End, Field, InputEmpty, OutputFull};
        let (mut cells, mut letters) = (0, [0; 1024]);
        while !done {
            let (read, taken, _) = reader.read_field(left, &mut letters);
            left = &left[taken..];
            match read {
                // An empty input tells the reader that the text ends here.
                InputEmpty | OutputFull => {}
                Field { record_end } => {
                    cells += 1;
                    if record_end {
                        return Some(cells);
                    }
                }
                End => done = true,
            }
        }
        None
    })
}

/// What separates the columns: the mark that cuts the rows into as many cells as the header has. A
/// question may hold the other marks in its title, so counting them there is not enough.
fn delimiter_of(text: &str) -> u8 {
    let cells = |delimiter: u8| -> Vec<usize> { widths(text, delimiter).take(21).collect() };
    let fit = |marks: &[u8]| {
        (marks.iter().copied())
            .filter_map(|d| {
                let cells = cells(d);
                let (header, rows) = cells.split_first()?;
                let even = rows.iter().filter(|n| *n == header).count();
                (*header > 1).then_some(((even, *header, d == b','), d))
            })
            .max_by_key(|(fit, _)| *fit)
            .map(|(_, d)| d)
    };
    fit(b",;\t").or_else(|| fit(b"|")).unwrap_or(b',')
}

/// Like `cell_text`, but keeps the time of the day.
pub(crate) fn cell_text_with_time(cell: &Data) -> String {
    let Data::DateTime(d) = cell else {
        return cell_text(cell);
    };
    let (_, _, _, hour, minute, second, _) = d.to_ymd_hms_milli();
    match (d.is_datetime(), hour, minute, second) {
        (false, ..) | (_, 0, 0, 0) => cell_text(cell),
        _ if d.as_f64() < 1.0 => cell_text(cell),
        _ => format!("{} {hour:02}:{minute:02}:{second:02}", cell_text(cell)),
    }
}

/// The cells of a table file as text.
pub(crate) struct Cells {
    pub grid: Grid,
    /// The sheet that was read, and the names of all sheets.
    pub sheet: Option<String>,
    pub sheets: Vec<String>,
    /// Whether ";" separates the columns.
    pub semicolons: bool,
    pub encoding: Option<String>,
    /// Rows that the spreadsheet does not show.
    pub hidden: Vec<usize>,
    /// How many empty columns stand before the first one.
    pub first_column: usize,
    /// Looked for only when the person looks at the file.
    pub no_result: Vec<NoResult>,
    pub odd: Vec<Odd>,
    pub merged: Vec<Region>,
}

pub(crate) fn read_cells(
    extension: &str,
    bytes: &[u8],
    sheet: Option<&str>,
    encoding: Option<&str>,
    skip_covers: bool,
    looking: bool,
    times: Times,
) -> CoreResult<Cells> {
    Ok(match content(extension, bytes)? {
        Content::Workbook(bytes) => {
            // A damaged file must not close the app, whatever the reader makes of it.
            let read = std::panic::catch_unwind(|| {
                let (read, sheets) = read_workbook(&bytes, sheet, skip_covers, looking, times)?;
                let layout = layout(&bytes, &read.name).unwrap_or_default();
                CoreResult::Ok((read, sheets, layout))
            });
            let (read, sheets, mut layout) =
                read.map_err(|_| CoreError::data("file_damaged", ""))??;
            layout.merged.extend(read.merged);
            Cells {
                hidden: layout.hidden,
                merged: layout.merged,
                odd: read.odd,
                first_column: read.first_column,
                no_result: read.no_result,
                grid: read.grid,
                sheet: Some(read.name),
                sheets,
                semicolons: false,
                encoding: None,
            }
        }
        Content::Text(bytes) => {
            let (grid, semicolons, used) = read_delimited(&bytes, encoding)?;
            Cells {
                hidden: vec![],
                first_column: 0,
                no_result: vec![],
                odd: vec![],
                merged: vec![],
                grid,
                sheet: None,
                sheets: vec![],
                semicolons,
                encoding: Some(used.to_string()),
            }
        }
    })
}

/// The rows, whether ";" separates the columns, and the name of the encoding.
fn read_delimited(bytes: &[u8], encoding: Option<&str>) -> CoreResult<(Grid, bool, &'static str)> {
    use encoding_rs::{Encoding, UTF_8, WINDOWS_1256};
    let encoding = match encoding {
        Some(name) => Encoding::for_label(name.as_bytes())
            .ok_or_else(|| CoreError::InvalidArgument(format!("Unknown encoding '{name}'")))?,
        // Arabic Excel saves plain CSV as Windows-1256; "Unicode text" is UTF-16 with a mark.
        None => match Encoding::for_bom(bytes) {
            Some((marked, _)) => marked,
            None => match unmarked_utf16(bytes) {
                Some(found) => found,
                None if std::str::from_utf8(bytes).is_ok() => UTF_8,
                None => WINDOWS_1256,
            },
        },
    };
    let text = encoding.decode_with_bom_removal(bytes).0;
    // Excel takes a first line such as "sep=;" as a note to itself.
    let (told, text) = match text.split_once('\n') {
        Some((note, rest)) => match note.trim_end().to_lowercase().strip_prefix("sep=") {
            Some(mark) if mark.len() == 1 => (Some(mark.as_bytes()[0]), rest),
            _ => (None, &text[..]),
        },
        None => (None, &text[..]),
    };
    let delimiter = told.unwrap_or_else(|| delimiter_of(text));
    // Counted before a row is read: a comma takes one byte in the file and 24 in memory.
    let (mut rows, mut cells) = (0, 0);
    for width in widths(text, delimiter) {
        (rows, cells) = (rows + 1, cells + width);
        if width > MAX_COLUMNS || rows > MAX_ROWS + 1 || cells > MAX_CELLS {
            return Err(CoreError::data("too_many_cells", ""));
        }
    }
    let mut grid = Vec::new();
    // A cell with several lines takes several lines of the file but one row of a spreadsheet.
    let mut extra_lines = 0;
    for record in csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(true)
        .delimiter(delimiter)
        .from_reader(text.as_bytes())
        .records()
    {
        let record = record?;
        // The reader stops between the two characters that end a line on Windows, and before empty
        // lines, so what is left of them belongs to the lines above this record.
        let line = record.position().map_or(1, |p| {
            let left = text.as_bytes()[p.byte() as usize..].iter();
            let ends = left.take_while(|b| matches!(b, b'\r' | b'\n'));
            p.line() as usize + ends.filter(|b| **b == b'\n').count()
        });
        let number = line.saturating_sub(extra_lines);
        extra_lines += record
            .iter()
            .map(|c| c.matches('\n').count())
            .sum::<usize>();
        let row: Vec<String> = record.iter().map(|c| c.trim().to_string()).collect();
        grid.push((number, row));
    }
    Ok((grid, delimiter == b';', encoding.name()))
}

pub(crate) fn is_missing(cell: &str) -> bool {
    matches!(cell, "" | "." | "NA" | "N/A" | "#N/A" | "#NULL!" | "NaN")
}

/// Words for "no answer" that count as such only among numbers, because elsewhere they may be an
/// answer. A dash is not one of them: Excel also writes it for zero.
pub(crate) fn is_no_number(cell: &str) -> bool {
    let words = ["na", "n/a", "null", "nan"];
    words.iter().any(|word| word.eq_ignore_ascii_case(cell))
}

/// Marks that only tell the direction of the writing. Two answers that look the same would count as two.
pub(crate) fn without_marks(cell: &str) -> String {
    let mark = |c| matches!(c, '\u{200b}' | '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}');
    if cell.contains(mark) {
        cell.replace(mark, "").trim().to_string()
    } else {
        cell.to_string()
    }
}

/// Common "no answer" codes that lie well outside the range of all other values. They are only
/// pointed out; the person decides.
fn suspect_codes(column: &Column) -> Vec<f64> {
    const CODES: [f64; 12] = [
        -1.0, 9.0, 88.0, 98.0, 99.0, 888.0, 998.0, 999.0, 9999.0, -9.0, -99.0, -999.0,
    ];
    let values = &column.values;
    let present = |code: &f64| values.iter().flatten().any(|v| v == code);
    // A file can name such a code without saying that it is no answer.
    let named: Vec<f64> = (column.labels.iter())
        .filter(|(code, text)| {
            // The code can stand beside a name that another one has too.
            let alone = text.strip_suffix(&format!(" ({code})"));
            says_no_answer(alone.unwrap_or(text))
        })
        .map(|(code, _)| *code as f64)
        .filter(present)
        .collect();
    let mut found: Vec<f64> = CODES
        .into_iter()
        .filter(|c| present(c) && !named.contains(c))
        .collect();
    let rest: Vec<f64> = values
        .iter()
        .flatten()
        .copied()
        .filter(|v| !found.contains(v) && !named.contains(v))
        .collect();
    if rest.is_empty() {
        return vec![];
    }
    let low = rest.iter().copied().fold(f64::INFINITY, f64::min);
    let high = rest.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    found.retain(|c| (*c > 0.0 && high * 1.5 < *c) || (*c < 0.0 && low >= 0.0));
    if present(&9.0) && !found.contains(&9.0) && !named.contains(&9.0) {
        let unnamed = |c: &f64| !column.labels.contains_key(&(*c as i64));
        found.extend(nine_after_a_gap(&rest).into_iter().filter(unnamed));
    }
    [named, found].concat()
}

/// 9, or 8 and 9, on a scale that ends shortly before them, such as 1 to 7 and then 9. The numbers of the
/// scale itself follow each other without a gap. `rest`: the answers without 9.
fn nine_after_a_gap(rest: &[f64]) -> Vec<f64> {
    const SHORTEST: f64 = 3.0;
    let mut end = 0.0;
    while rest.contains(&(end + 1.0)) {
        end += 1.0;
    }
    let eight = end < 8.0 && rest.contains(&8.0);
    let on_scale = |v: &f64| v.fract() == 0.0 && (1.0..=end).contains(v);
    let clear = rest.iter().all(|v| on_scale(v) || (eight && *v == 8.0));
    let codes = if eight { vec![8.0, 9.0] } else { vec![9.0] };
    if end >= SHORTEST && clear && codes[0] > end + 1.0 {
        codes
    } else {
        vec![]
    }
}

/// The name of a code that stands for an empty answer.
fn says_no_answer(text: &str) -> bool {
    const WORDS: [&str; 20] = [
        "لم يجب",
        "لم تجب",
        "لم يجيب",
        "لم يجب عليه",
        "لا إجابة",
        "لا توجد إجابة",
        "بدون إجابة",
        "بلا إجابة",
        "رفض الإجابة",
        "لا ينطبق",
        "غير مبين",
        "مفقود",
        "قيمة مفقودة",
        "missing",
        "no answer",
        "not answered",
        "no response",
        "refused",
        "not applicable",
        "not stated",
    ];
    let text = crate::data_check::plain(text);
    WORDS.iter().any(|w| crate::data_check::plain(w) == text)
}

/// Programs write a file anew each time it is saved, so the file alone does not tell whether an answer changed.
fn contents_of(
    names: &[String],
    row_numbers: &[usize],
    grid: &[Vec<String>],
    commas: Commas,
    spss: &SpssLabels,
) -> String {
    let mut all = Contents::default();
    // "60,5" is another number when the file is read in another way.
    all.add(&format!("{} {}", commas.semicolons, commas.agreed));
    let texts = |all: &mut Contents, row: &[String]| {
        // Empty cells at the end of a row are there or not as the program that saved it likes.
        let last = row.iter().rposition(|c| !c.is_empty()).map_or(0, |i| i + 1);
        all.add(&last.to_string());
        row[..last].iter().for_each(|c| all.add(c));
    };
    texts(&mut all, names);
    for (number, row) in row_numbers.iter().zip(grid) {
        all.add(&number.to_string());
        texts(&mut all, row);
    }
    for (values, about) in spss.values.iter().zip(&spss.descriptions) {
        all.add(about.as_deref().unwrap_or_default());
        for (code, text) in values {
            all.add(&code.to_string());
            all.add(text);
        }
    }
    all.done()
}

/// Turns a table into typed columns, and says what is read in another way than it stands there.
pub(crate) fn build_dataset(
    table: Table,
    file_name: String,
    sha256: String,
    commas: Commas,
    spss: SpssLabels,
    reading: Reading,
) -> CoreResult<Dataset> {
    let header = table.names;
    let (row_numbers, grid): (Vec<usize>, Vec<Vec<String>>) = table.rows.into_iter().unzip();
    let width = grid
        .iter()
        .map(|r| r.len())
        .max()
        .unwrap_or(0)
        .max(header.len());
    let grid: Vec<Vec<String>> = (grid.into_iter())
        .map(|row| row.iter().map(|c| without_marks(c)).collect())
        .collect();
    let contents = contents_of(&header, &row_numbers, &grid, commas, &spss);
    let cell = |row: &Vec<String>, i: usize| row.get(i).cloned().unwrap_or_default();
    let writing = Writing::of(
        commas,
        (0..width).map(|i| {
            let cells = grid.iter().filter_map(|r| r.get(i).map(String::as_str));
            cells
                .filter(|c| !is_missing(c) && !is_no_number(c))
                .collect()
        }),
    );

    let mut used_names = BTreeSet::new();
    let mut summaries = Vec::new();
    let mut columns = Vec::new();
    let mut mixed = BTreeMap::new();
    let mut changes = vec![];
    for i in 0..width {
        let heading = header.get(i).map(|h| h.trim()).unwrap_or_default();
        let mut cells: Vec<String> = grid.iter().map(|r| cell(r, i)).collect();
        if heading.is_empty() && cells.iter().all(|c| is_missing(c)) {
            continue;
        }
        let base = if heading.is_empty() {
            format!("({})", i + 1)
        } else {
            heading.to_string()
        };
        let mut name = base.clone();
        let mut copy = 2;
        while !used_names.insert(name.clone()) {
            name = format!("{base} ({copy})");
            copy += 1;
        }

        let (numbers, doubtful) = writing.numbers(&cells);
        let numeric = numbers.iter().flatten().count();
        let empty = |c: &String| is_missing(c) || is_no_number(c);
        let only_numbers = numeric > 0
            && cells
                .iter()
                .zip(&numbers)
                .all(|(c, n)| n.is_some() || empty(c));
        let valid = if only_numbers {
            numeric
        } else {
            cells.iter().filter(|c| !is_missing(c)).count()
        };
        let mut note = |(what, example, cells): (What, String, usize)| {
            let column = name.clone();
            changes.push(Change {
                what,
                column,
                example,
                cells,
            });
        };
        let noted = table.noted.iter().filter(|(column, ..)| *column == i);
        noted.for_each(|(_, what, example, cells)| note((*what, example.clone(), *cells)));
        let mut codes = None;
        let kind = if valid > 0 && numeric == valid {
            if spss.named.get(i) == Some(&true) {
                codes = cells.iter().find(|c| !empty(c)).cloned();
            } else {
                let digits = as_written::digits(&cells, &numbers, reading.as_written);
                codes = (digits.codes).then(|| digits.changes[0].1.clone());
                digits.changes.into_iter().for_each(&mut note);
            }
            match codes {
                Some(_) => ColumnKind::Text,
                None => ColumnKind::Numeric,
            }
        } else {
            ColumnKind::Text
        };
        // Among numbers and codes more words mean that nobody answered.
        let is_empty = |c: &str| is_missing(c) || (only_numbers && is_no_number(c));
        as_written::words_for_empty(&cells, is_empty)
            .into_iter()
            .for_each(&mut note);
        if codes.is_some() {
            for cell in cells.iter_mut().filter(|c| is_no_number(c)) {
                cell.clear();
            }
        }
        let filled = cells.iter().filter(|c| !is_missing(c));
        let filled: Vec<&str> = filled.map(|c| c.trim()).collect();
        // A code of the person is written like a number, whether it stays a word or not.
        let about_reply = reply::is_about(&base, kind, &filled)
            || (codes.is_some() && reply::is_about(&base, ColumnKind::Numeric, &filled));
        let key = format!("V{}", summaries.len() + 1);
        let (values, labels) = if kind == ColumnKind::Numeric {
            (numbers, spss.values.get(i).cloned().unwrap_or_default())
        } else {
            let texts = || cells.iter().filter(|c| !is_missing(c));
            let united = |c: &&String| with_unit(c).is_some();
            let like_numbers = numeric + texts().filter(united).count();
            if like_numbers * 10 >= valid * 8 && like_numbers > 0 {
                let doubtful = doubtful.clone();
                mixed.insert(key.clone(), Mixed { numbers, doubtful });
            }
            let codes = numbered(&texts().map(String::as_str).collect(), reading.answer_order);
            let values = cells
                .iter()
                .map(|c| codes.get(c).map(|code| *code as f64))
                .collect();
            let labels = codes.into_iter().map(|(t, c)| (c, t)).collect();
            (values, labels)
        };
        summaries.push(ColumnSummary {
            key,
            name,
            description: spss.descriptions.get(i).cloned().flatten(),
            question: None,
            code: None,
            kind,
            valid: 0,
            missing: 0,
            distinct: 0,
            stray_text: vec![],
            stray_cells: 0,
            doubtful_number: doubtful.filter(|_| kind == ColumnKind::Numeric),
            categorical: false,
            labelled: kind == ColumnKind::Numeric && !labels.is_empty(),
            named: false,
            suspect_codes: vec![],
            low: None,
            high: None,
            usual: None,
            answers: vec![],
            all_names: vec![],
            no_answer: vec![],
            unit: None,
            origin: None,
            about_reply,
            codes,
        });
        columns.push(Column { values, labels });
    }

    let mut dataset = Dataset {
        summary: DatasetSummary {
            token: uuid::Uuid::new_v4().to_string(),
            file_name,
            sheet: None,
            sheets: vec![],
            encoding: None,
            weighted_by: None,
            reading: None,
            changes,
            left_below: vec![],
            sha256: sha256.clone(),
            contents,
            rows: grid.len(),
            columns: summaries,
            joined: None,
            design: None,
            design_sign: None,
            excluded: None,
            found: Found::default(),
            preview: vec![],
        },
        columns,
        sha256,
        row_numbers,
        below: vec![],
        hidden: vec![],
        preparation: Preparation::default(),
        base: None,
        mended: None,
        mixed: Arc::new(mixed),
        rows_in_base: None,
        spss: None,
    };
    dataset.refresh();
    (0..dataset.columns.len()).for_each(|i| dataset.note_strays(i));
    dataset.summary.found = crate::file_scores::look(&dataset);
    dataset.look_at_design();
    Ok(dataset)
}
