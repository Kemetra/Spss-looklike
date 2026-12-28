//! A table on its side: each question of the file stands in a row, and each person in a column. The app
//! needs a row for each person, so it can turn such a table round. The file itself stays as it is.

use crate::data_check::plain;
use crate::dataset::{Cells, Grid, NoResult};
use crate::table_file::{filled, is_number};
use std::collections::{BTreeMap, BTreeSet};

/// Rows and columns that are looked at.
const LOOKED_AT: usize = 200;
/// With fewer people a few labels can look alike by chance.
const FEWEST: usize = 5;

/// The words that stand before the number of a person: "Respondent 3", "مبحوث 3".
const PEOPLE: &str = "person participant respondent subject student case patient \
    مبحوث المبحوث مشارك المشارك طالب الطالب مستجيب المستجيب شخص الشخص حالة مريض";
/// These stand before the number of a person or of an item: S1 can be the first student or satisfaction.
const EITHER: &str = "p s r id no";
/// What stands over the questions, and says nothing about the people beside it.
const QUESTIONS: &str =
    "q س question questions item items statement statements variable variables \
    سؤال السؤال الاسئلة عبارة العبارة العبارات فقرة الفقرة الفقرات البند البنود المتغير المتغيرات";

fn among(words: &str, said: &str) -> bool {
    words.split_whitespace().any(|w| plain(w) == said)
}

/// The rows of the table. A row with one cell is a title or the heading of a group of questions, and no
/// question. A first column that only counts the questions stays out too, so the number of the first one
/// is given.
fn questions(grid: &Grid) -> (usize, Vec<&[String]>) {
    let rows = grid.iter().map(|(_, r)| r.as_slice());
    let rows: Vec<&[String]> = rows.filter(|r| filled(r) > 1).collect();
    let column = |c: usize| {
        let cells = rows.iter().skip(1).filter_map(move |r| r.get(c));
        cells.filter(|cell| !cell.is_empty())
    };
    let numbers: Vec<Option<u32>> = column(0).map(|c| c.parse().ok()).collect();
    // A question that was left out keeps its number, and each part can begin with 1 again.
    let next = |w: &[Option<u32>]| matches!((w[0], w[1]), (Some(a), Some(b)) if b > a || b == 1);
    let counted = numbers.len() > 2 && numbers[0] == Some(1) && numbers.windows(2).all(next);
    let words = column(1).next().is_some() && !column(1).any(|c| is_number(c));
    (usize::from(counted && words), rows)
}

/// Every column of the file as a row, with the number of the column. `before` empty ones stand before the
/// first column of the grid.
pub(crate) fn turn(grid: &Grid, before: usize) -> Grid {
    let (first, rows) = questions(grid);
    let width = rows.iter().map(|r| r.len()).max().unwrap_or(0);
    let column = |c: usize| (rows.iter()).map(move |r| r.get(c).cloned().unwrap_or_default());
    (first..width)
        .map(|c| (before + c + 1, column(c).collect()))
        .collect()
}

/// The column that each row of the file becomes in `turn`.
pub(crate) fn turned_rows(grid: &Grid) -> BTreeMap<usize, usize> {
    let rows = grid.iter().filter(|(_, r)| filled(r) > 1);
    rows.map(|(n, _)| *n).zip(0..).collect()
}

/// Turns the cells round, and with them what is known of some. `columns`: what `turned_rows` found.
pub(crate) fn turn_cells(cells: &mut Cells, columns: &BTreeMap<usize, usize>) {
    let place = |row: usize, column: usize| {
        let row = columns.get(&row)?;
        Some((cells.first_column + column + 1, *row))
    };
    let no_result = cells.no_result.iter().filter_map(|c| {
        let (row, column) = place(c.row, c.column)?;
        let error = c.error.clone();
        Some(NoResult { row, column, error })
    });
    let no_result = no_result.collect();
    let odd = cells.odd.iter().filter_map(|(row, column, what, number)| {
        let (row, column) = place(*row, *column)?;
        Some((row, column, *what, *number))
    });
    cells.odd = odd.collect();
    cells.no_result = no_result;
    cells.grid = turn(&cells.grid, cells.first_column);
    // The rows of the file are questions now, and an empty question shows by itself.
    cells.hidden.clear();
}

/// The first name of a turned table stood over the questions. What stands under it now are people.
pub(crate) fn name_the_people(names: &mut [String]) {
    let arabic = names
        .iter()
        .any(|n| n.contains(|c| ('\u{600}'..='\u{6ff}').contains(&c)));
    let Some(first) = names.first_mut() else {
        return;
    };
    let said = plain(first);
    if said.is_empty() || among(QUESTIONS, &said) {
        *first = if arabic { "الشخص" } else { "Person" }.to_string();
    }
}

/// The word and the number of "P12" and "مبحوث 3". A number alone has no word.
fn numbered(cell: &str) -> Option<(String, u32)> {
    let cell = plain(cell);
    let word = cell.trim_end_matches(|c: char| c.is_ascii_digit());
    let number = cell[word.len()..].parse().ok()?;
    let word = word.trim_matches(|c: char| !c.is_alphabetic());
    Some((word.to_string(), number))
}

/// Whether the questions seem to stand in the rows, and the people in the columns.
pub(crate) fn on_its_side(grid: &Grid) -> bool {
    let (first, rows) = questions(grid);
    let cells =
        |r: &[String]| -> Vec<String> { r.iter().skip(first).take(LOOKED_AT).cloned().collect() };
    let rows: Vec<Vec<String>> = rows.iter().take(LOOKED_AT).map(|r| cells(r)).collect();
    let width = rows.iter().map(Vec::len).max().unwrap_or(0);
    if rows.len() < 4 || width <= FEWEST {
        return false;
    }
    labels_are_people(&rows) || each_row_is_of_one_kind(&rows[1..], width)
}

fn labels_are_people(rows: &[Vec<String>]) -> bool {
    let labels: Vec<&String> = rows[0].iter().skip(1).filter(|l| !l.is_empty()).collect();
    let asked: Vec<&String> = rows[1..]
        .iter()
        .filter_map(|r| r.first())
        .filter(|q| !q.is_empty())
        .collect();
    let count = |cells: &[&String], fits: &dyn Fn(&str) -> bool| {
        let words = cells.iter().filter_map(|c| numbered(c));
        words.filter(|(word, _)| fits(word)).count()
    };
    let is_person = |w: &str| w.is_empty() || among(PEOPLE, w) || among(EITHER, w);
    // The people stand in the rows as well, each with a number.
    if asked.is_empty() || count(&asked, &is_person) * 2 > asked.len() {
        return false;
    }
    let nearly_all = |n: usize| n >= FEWEST && n * 10 >= labels.len() * 9;
    if nearly_all(count(&labels, &|w| among(PEOPLE, w))) {
        return true;
    }
    // Items have such labels too, and then a name or a gender stands before the answers. So the rows must
    // begin with whole sentences, or with the numbers of questions.
    let words: usize = asked.iter().map(|q| q.split_whitespace().count()).sum();
    let questions = count(&asked, &|w| among(QUESTIONS, w)) * 2 > asked.len();
    let bare: Vec<u32> = (labels.iter().filter_map(|l| numbered(l)))
        .filter_map(|(word, n)| word.is_empty().then_some(n))
        .collect();
    let in_order =
        nearly_all(bare.len()) && bare.windows(2).all(|w| w[1].checked_sub(w[0]) == Some(1));
    (questions || words >= 4 * asked.len())
        && (in_order || nearly_all(count(&labels, &|w| among(EITHER, w))))
}

/// The answers to one question are of one kind, and those of one person are not: an age, a gender, a mark.
fn each_row_is_of_one_kind(rows: &[Vec<String>], width: usize) -> bool {
    let kinds = |cells: &mut dyn Iterator<Item = &String>| {
        let (numbers, words): (Vec<_>, Vec<_>) =
            cells.filter(|c| !c.is_empty()).partition(|c| is_number(c));
        (numbers.len(), words.len())
    };
    let of_rows: Vec<(usize, usize)> = rows.iter().map(|r| kinds(&mut r.iter().skip(1))).collect();
    // Names of columns are words too, but answers in words come again.
    let answers_in_words = rows.iter().zip(&of_rows).any(|(r, (numbers, words))| {
        let distinct: BTreeSet<&String> = r.iter().skip(1).filter(|c| !c.is_empty()).collect();
        *numbers == 0 && *words >= FEWEST && distinct.len() * 10 <= words * 6
    });
    let of_one_kind = of_rows.iter().filter(|(n, w)| *n == 0 || *w == 0).count();
    let mixed = (1..width).filter(|c| {
        let (numbers, words) = kinds(&mut rows.iter().filter_map(|r| r.get(*c)));
        numbers > 0 && words > 0
    });
    answers_in_words && of_one_kind * 10 >= rows.len() * 9 && mixed.count() * 2 > width - 1
}

#[cfg(test)]
mod tests {
    use super::*;

    fn grid(text: &str) -> Grid {
        let row = |r: &str| r.split(',').map(|c| c.trim().to_string()).collect();
        (1..).zip(text.trim().lines().map(row)).collect()
    }
    fn line(first: &str, cells: impl Iterator<Item = String>) -> String {
        std::iter::once(first.to_string())
            .chain(cells)
            .collect::<Vec<_>>()
            .join(",")
            + "\n"
    }
    fn answers(n: usize) -> impl Iterator<Item = String> {
        (0..12).map(move |i| (1 + (i * 3 + n) % 5).to_string())
    }

    #[test]
    fn people_in_columns_are_seen_by_their_labels_or_by_their_answers() {
        let marked = |label: &dyn Fn(usize) -> String, questions: [&str; 3]| {
            let head = line("السؤال", (1..=12).map(label));
            let rows = questions
                .iter()
                .enumerate()
                .map(|(n, q)| line(q, answers(n)));
            on_its_side(&grid(&(head + &rows.collect::<String>())))
        };
        let short = ["Q1", "Q2", "Q3"];
        let long = [
            "أشعر بالرضا عن عملي الحالي",
            "أحصل على راتب مناسب لجهدي",
            "أفكر كثيرا في ترك العمل",
        ];
        assert!(marked(&|i| format!("P{i}"), short));
        assert!(marked(&|i| format!("مبحوث {i}"), long));
        assert!(marked(&|i| i.to_string(), long));
        assert!(!marked(&|i| (u32::MAX - i as u32 % 2).to_string(), long));
        // The numbers of questions over the names or the gender of people.
        let names = ["أحمد علي", "منى حسن", "سارة محمود"];
        assert!(!marked(&|i| i.to_string(), names));
        assert!(!marked(&|i| format!("S{i}"), names));
        assert!(!marked(&|i| format!("P{i}"), ["ذكر", "أنثى", "ذكر"]));
        assert!(!marked(&|i| format!("Q{i}"), ["P1", "P2", "P3"]));
        assert!(!marked(&|i| format!("P{i}"), ["1", "2", "3"]));

        let sex = |i: usize| ["ذكر", "أنثى"][i % 2].to_string();
        let kinds =
            line("النوع", (0..12).map(sex)) + &line("العمر", (0..12).map(|i| (20 + i).to_string()));
        let named = line("", (0..12).map(|i| format!("اسم{i}أ")));
        let asked: String = (0..3).map(|n| line(short[n], answers(n))).collect();
        assert!(on_its_side(&grid(&(named + &kinds + &asked))));
    }

    #[test]
    fn a_usual_table_is_left_alone() {
        // Names, then the questions under them, then answers in numbers and words.
        let mut table =
            "id,sex,age,q1,q2,q3,q4\nNumber,Your gender,Your age,Easy,Fast,Clear,Good\n"
                .to_string();
        for i in 0..20 {
            table += &format!(
                "{i},{},{},1,2,{},4\n",
                ["Male", "Female"][i % 2],
                20 + i,
                1 + i % 5
            );
        }
        assert!(!on_its_side(&grid(&table)));
        assert!(!on_its_side(&grid(
            &table
                .replace("Male", "1")
                .replace("Fe1", "2")
                .replace("Female", "2")
        )));
        assert!(!on_its_side(&grid("a,b\n1,2\n3,4\n5,6")));
    }

    #[test]
    fn a_turned_table_has_a_row_for_each_person() {
        let table = "My study,,\n,,\nالعبارة,P1,P2\nالقسم الأول,,\nالعمر,20,31\nالنوع,ذكر";
        let turned = turn(&grid(table), 0);
        let rows: Vec<(usize, Vec<&str>)> = turned
            .iter()
            .map(|(n, r)| (*n, r.iter().map(String::as_str).collect()))
            .collect();
        assert_eq!(
            rows,
            [
                (1, vec!["العبارة", "العمر", "النوع"]),
                (2, vec!["P1", "20", "ذكر"]),
                (3, vec!["P2", "31", ""])
            ]
        );
        let mut names = turned[0].1.clone();
        name_the_people(&mut names);
        assert_eq!(names, ["الشخص", "العمر", "النوع"]);
        // The numbers of the questions are not their names.
        let counted = turn(
            &grid("م,العبارة,P1\n1,العمر,20\n2,النوع,ذكر\n1,أحب عملي,3"),
            0,
        );
        assert_eq!(
            (counted[0].0, counted[0].1[1].as_str(), counted.len()),
            (2, "العمر", 2)
        );
        // These are the answers of a person, although they count.
        assert_eq!(turn(&grid("P1,P2\n1,4\n2,5\n3,1"), 0).len(), 2);
        let mut own = vec!["Code".to_string(), "Age".to_string()];
        name_the_people(&mut own);
        assert_eq!(own[0], "Code");
    }
}
