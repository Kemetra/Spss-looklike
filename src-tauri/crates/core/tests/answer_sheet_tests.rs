//! The empty sheet of a study, and what is said about a filled one. All names and answers are made up.

use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use thesis_studio_core::answer_sheet::{
    check, open_dictionary, save, PairProblem, Sheet, SheetCheck,
};
use thesis_studio_core::dataset::load_table_file;

fn study(arabic: bool) -> Value {
    let w = |ar: &str, en: &str| {
        if arabic {
            ar.to_string()
        } else {
            en.to_string()
        }
    };
    let agree: Vec<Value> = (1..=5)
        .map(|v| json!({ "value": v, "text": format!("{} {v}", w("رأي", "opinion")) }))
        .collect();
    json!({
        "format": "thesis-studio-dictionary", "v": 1, "noAnswer": 99,
        "columns": [
            { "name": w("رقم الفرع", "branch"), "holds": "pair" },
            { "name": w("الدور", "role"), "holds": "role", "answers": [{ "text": w("مدير", "manager") }, { "text": w("نائب", "deputy") }] },
            { "name": w("النوع", "sex"), "holds": "group", "answers": [{ "text": w("ذكر", "male") }, { "text": w("أنثى", "female") }] },
            { "name": w("أ1: أثق في زميلي", "A1: I trust my colleague"), "holds": "item", "answers": agree, "reversed": false },
            { "name": w("أ2: أشك فيه", "A2: I doubt them"), "holds": "item", "answers": agree, "reversed": true }
        ]
    })
}

fn folder() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

fn sheet_of(dictionary: Value) -> Sheet {
    let rows: Vec<Value> = (1..=3)
        .flat_map(|p| {
            [0, 1].map(|r| {
                json!([
                    format!("P{p:03}"),
                    dictionary["columns"][1]["answers"][r]["text"]
                ])
            })
        })
        .collect();
    serde_json::from_value(json!({
        "dictionary": dictionary, "titles": ["Answers", "Meanings"], "rtl": true, "rows": rows,
        "meanings": [["Column", "Answers"], ["branch", ""]],
    }))
    .unwrap()
}

fn filled(name: &str, text: &str, dictionary: &Value) -> SheetCheck {
    let dir = folder();
    let path = dir.path().join(name);
    fs::write(&path, text).unwrap();
    check(&path, None, dictionary).unwrap()
}

/// The rows of three whole pairs, in the words of a study.
fn whole(study: &Value) -> String {
    let c = |i: usize| study["columns"][i]["name"].as_str().unwrap().to_string();
    let a = |i: usize, j: usize| {
        study["columns"][i]["answers"][j]["text"]
            .as_str()
            .unwrap()
            .to_string()
    };
    let mut text = (0..5).map(c).collect::<Vec<_>>().join(",") + "\n";
    for pair in 1..=3 {
        for r in 0..2 {
            text += &format!(
                "{pair:03},{},{},{},{}\n",
                a(1, r),
                a(2, (pair + r) % 2),
                1 + pair,
                5 - r
            );
        }
    }
    text
}

fn says_nothing(found: &SheetCheck) {
    assert_eq!(
        (found.missing.len(), found.extra.len(), found.columns.len()),
        (0, 0, 0),
        "{found:?}"
    );
    assert_eq!(
        (
            found.pair_problems.len(),
            found.alike.len(),
            found.pairs_unnamed.len()
        ),
        (0, 0, 0),
        "{found:?}"
    );
    assert_eq!((found.rows, found.pairs), (6, Some(3)));
}

#[test]
fn two_whole_sheets_come_back_without_a_word() {
    for arabic in [true, false] {
        let study = study(arabic);
        let text = whole(&study);
        says_nothing(&filled("answers.csv", &text, &study));
        // Columns that changed places are found by their names.
        let turned = text
            .lines()
            .map(|l| l.split(',').rev().collect::<Vec<_>>().join(",") + "\n");
        says_nothing(&filled("turned.csv", &turned.collect::<String>(), &study));
    }
}

#[test]
fn the_empty_sheet_opens_again_with_its_columns_and_names() {
    let dir = folder();
    for arabic in [true, false] {
        let study = study(arabic);
        let names: Vec<&str> = study["columns"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["name"].as_str().unwrap())
            .collect();
        for ending in ["xlsx", "csv"] {
            let path: PathBuf = dir.path().join(format!("sheet {arabic}.{ending}"));
            save(&path, &sheet_of(study.clone())).unwrap();
            let read = load_table_file(&path, None, None, None).unwrap();
            let found: Vec<&str> = read.summary.columns.iter().map(|c| c.own_name()).collect();
            // Columns without any answer yet are read as well.
            assert_eq!(found, names, "{ending}");
            assert_eq!(read.summary.rows, 6);
            // A name stays as it is, zeros included.
            assert_eq!(read.summary.preview[0][0], "P001", "{ending}");
            let seen = check(&path, None, &study).unwrap();
            // Codes alone are no answers, so nothing is said about them.
            assert_eq!((seen.rows, seen.waiting, seen.pairs), (0, 6, Some(0)));
            assert!(
                seen.columns.is_empty() && seen.pair_problems.is_empty(),
                "{seen:?}"
            );
        }
    }
}

#[test]
fn what_does_not_fit_is_named_and_nothing_is_taken_for_something_else() {
    let study = study(false);
    let text = "branch,role,sex,A1: I trust my colleague,A2: I doubted them\n\
        001,manager,male,4,2\n001,deputy,female,opinion 4,2\n\
        002,manager,man,7,2\n\
        003,manager,male,99,2\n003,manager,,3,2\n\
        P-04,manager,male,3,2\np4,deputy,female,3,2\n\
        005,manager,male,3,2\n005,boss,male,3,2\n\
        ,deputy,female,3,2\n";
    let found = filled("answers.csv", text, &study);
    // A column under another name is missing. It is not used in silence, however alike it looks.
    assert_eq!(found.missing, ["A2: I doubt them"]);
    assert_eq!(found.extra, ["A2: I doubted them"]);
    let of = |name: &str| found.columns.iter().find(|c| c.name == name).unwrap();
    assert_eq!(of("sex").unknown[0].text, "man");
    assert_eq!(
        (of("sex").unknown[0].rows.clone(), of("sex").empty),
        (vec![4], 1)
    );
    let item = of("A1: I trust my colleague");
    assert_eq!(
        (item.unknown[0].text.as_str(), item.no_answer, item.mixed),
        ("7", 1, true)
    );
    assert_eq!(of("role").unknown[0].text, "boss");
    let pairs = |problem: PairProblem| {
        let of = found
            .pair_problems
            .iter()
            .find(|p| p.problem == problem)
            .unwrap();
        assert_eq!(of.total, of.pairs.len());
        of.pairs.iter().map(|p| p.text.as_str()).collect::<Vec<_>>()
    };
    assert_eq!(pairs(PairProblem::Half), ["002", "P-04", "p4"]);
    assert_eq!(pairs(PairProblem::Twice), ["003"]);
    assert_eq!(pairs(PairProblem::NoRole), ["005"]);
    assert_eq!(found.alike[0].names, ["P-04", "p4"]);
    assert_eq!(found.pairs_unnamed, [11]);
}

#[test]
fn names_that_differ_in_more_than_their_writing_are_not_called_alike() {
    let mut study = study(false);
    study["columns"][0] = json!({ "name": "code", "holds": "person" });
    study["columns"].as_array_mut().unwrap().remove(1);
    let text = "code,sex,A1: I trust my colleague,A2: I doubt them\n1-1,male,1,1\n11,male,1,1\n10,male,1,1\n01,male,1,1\n٢٠,male,1,1\n20,male,1,1\n20,male,1,1\n";
    let found = filled("answers.csv", text, &study);
    assert_eq!(found.alike.len(), 1, "{:?}", found.alike);
    assert_eq!(found.alike[0].names, ["٢٠", "20"]);
    assert_eq!(
        (
            found.people_twice[0].text.as_str(),
            found.people_twice_total
        ),
        ("20", 1)
    );
    assert!(found.pairs.is_none());
}

#[test]
fn a_dictionary_is_saved_and_opened_and_a_wrong_one_is_refused() {
    let dir = folder();
    let path = dir.path().join("study.json");
    let study = study(true);
    save(&path, &sheet_of(study.clone())).unwrap();
    assert_eq!(open_dictionary(&path).unwrap(), study);
    let refused = |change: &dyn Fn(&mut Value)| {
        let mut wrong = study.clone();
        change(&mut wrong);
        fs::write(&path, wrong.to_string()).unwrap();
        open_dictionary(&path).unwrap_err().to_string()
    };
    assert!(refused(&|d| d["v"] = json!(2)).contains("dictionary_newer"));
    let wrongs: [&dyn Fn(&mut Value); 9] = [
        &|d| d["format"] = json!("other"),
        &|d| d["columns"] = json!([]),
        // A number that is an answer and no answer, two roles or columns that look the same, a name as long as a book.
        &|d| d["noAnswer"] = json!(5),
        &|d| d["columns"][1]["answers"][0] = d["columns"][1]["answers"][1].clone(),
        &|d| {
            d["columns"][3]["name"] = json!(format!(
                "{}\u{200f}",
                d["columns"][4]["name"].as_str().unwrap()
            ))
        },
        &|d| d["columns"][3]["name"] = json!("x".repeat(40_000)),
        // One name twice, a pair without roles, and a third role.
        &|d| d["columns"][3]["name"] = d["columns"][4]["name"].clone(),
        &|d| drop(d["columns"].as_array_mut().unwrap().remove(1)),
        &|d| {
            d["columns"][1]["answers"]
                .as_array_mut()
                .unwrap()
                .push(json!({ "text": "third" }))
        },
    ];
    for wrong in wrongs {
        assert!(refused(wrong).contains("dictionary_unreadable"));
    }
    fs::write(&path, "{").unwrap();
    assert!(open_dictionary(&path)
        .unwrap_err()
        .to_string()
        .contains("dictionary_unreadable"));
    assert!(save(&dir.path().join("a.docx"), &sheet_of(study)).is_err());
}

/// A part of a saved Excel file, as text.
fn part(path: &std::path::Path, name: &str) -> String {
    let mut zip = zip::ZipArchive::new(fs::File::open(path).unwrap()).unwrap();
    let mut text = String::new();
    std::io::Read::read_to_string(&mut zip.by_name(name).unwrap(), &mut text).unwrap();
    text
}

#[test]
fn the_files_keep_letters_codes_and_the_lists_of_answers() {
    let dir = folder();
    let (book, table) = (dir.path().join("s.xlsx"), dir.path().join("s.csv"));
    let sheet = sheet_of(study(true));
    save(&book, &sheet).unwrap();
    save(&table, &sheet).unwrap();
    assert!(fs::read(&table).unwrap().starts_with(b"\xef\xbb\xbf"));
    let cells = part(&book, "xl/worksheets/sheet1.xml");
    // The number for no answer is offered wherever there is a list.
    assert!(cells.contains("1,2,3,4,5,99"), "{cells}");
    assert!(cells.contains("ذكر,أنثى,99"), "{cells}");
    // The column of codes is text down to its end, so 007 that somebody types stays 007.
    let column = cells.split("<col ").nth(1).unwrap();
    let style: usize = column.split("style=\"").nth(1).unwrap()[..1]
        .parse()
        .unwrap();
    let styles = part(&book, "xl/styles.xml");
    let formats = styles.split("<cellXfs").nth(1).unwrap();
    assert!(
        formats
            .split("<xf ")
            .nth(style + 1)
            .unwrap()
            .contains("numFmtId=\"49\""),
        "{formats}"
    );
}

#[test]
fn a_pair_whose_second_person_only_has_a_code_is_a_half() {
    let study = study(false);
    let mut text = whole(&study);
    let line = text.lines().nth(2).unwrap().to_string();
    text = text.replace(&line, "001,deputy,,,");
    let found = filled("answers.csv", &text, &study);
    assert_eq!((found.rows, found.waiting, found.pairs), (5, 1, Some(3)));
    assert_eq!(found.pair_problems.len(), 1);
    let half = &found.pair_problems[0];
    assert_eq!(
        (&half.problem, half.pairs[0].text.as_str()),
        (&PairProblem::Half, "001")
    );
    assert_eq!(half.pairs[0].rows, [2]);
    // The person who did not answer left nothing empty.
    assert!(found.columns.is_empty(), "{:?}", found.columns);
}

#[test]
fn an_empty_sheet_never_takes_the_place_of_answers() {
    let dir = folder();
    let study = study(false);
    let over = |path: &PathBuf| {
        let answer = save(path, &sheet_of(study.clone())).map_err(|e| e.to_string());
        answer.err().unwrap_or_default()
    };
    // After a restart the app has not read the file yet.
    let unread = dir.path().join("unread.csv");
    fs::write(&unread, whole(&study)).unwrap();
    assert!(over(&unread).contains("sheet_has_answers"));
    assert_eq!(fs::read_to_string(&unread).unwrap(), whole(&study));
    check(&unread, None, &study).unwrap();
    assert!(over(&unread).contains("save_over_source"));
    // A sheet that nobody filled can be made again, also after it was checked.
    for name in ["empty.xlsx", "empty.csv"] {
        let empty = dir.path().join(name);
        for _ in 0..2 {
            assert_eq!(over(&empty), "");
            check(&empty, None, &study).unwrap();
        }
    }
}

/// A workbook with pages of the given lines.
fn pages(path: &std::path::Path, pages: &[(&str, &str)]) {
    let mut book = rust_xlsxwriter::Workbook::new();
    for (name, text) in pages {
        let sheet = book.add_worksheet().set_name(*name).unwrap();
        for (r, line) in text.lines().enumerate() {
            for (c, cell) in line.split(',').enumerate() {
                sheet.write_string(r as u32, c as u16, cell).unwrap();
            }
        }
    }
    book.save(path).unwrap();
}

#[test]
fn answers_on_another_page_or_in_a_closed_file_are_not_replaced_either() {
    let dir = folder();
    let study = study(false);
    let all = whole(&study);
    let codes: String = all
        .lines()
        .enumerate()
        .map(|(i, l)| match i {
            0 => format!("{l}\n"),
            _ => l.split(',').take(2).collect::<Vec<_>>().join(",") + "\n",
        })
        .collect();
    let path = |name: &str| dir.path().join(name);
    let refused = |name: &str| {
        let before = fs::read(path(name)).unwrap();
        let answer = save(&path(name), &sheet_of(study.clone()));
        let kept = fs::read(path(name)).unwrap() == before;
        assert_eq!(answer.is_err(), kept, "{name}");
        kept
    };
    pages(
        &path("second.xlsx"),
        &[("Answers", &codes), ("Filled", &all)],
    );
    pages(
        &path("cover.xlsx"),
        &[("Cover", "Our study"), ("Filled", &all)],
    );
    fs::write(
        path("locked.xlsx"),
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1 closed",
    )
    .unwrap();
    for name in ["second.xlsx", "cover.xlsx", "locked.xlsx"] {
        assert!(refused(name), "{name}");
    }
    // A cover does not keep the answers behind it from being looked at.
    assert_eq!(check(&path("cover.xlsx"), None, &study).unwrap().rows, 6);
    // Codes of the app under another name are no answers, and a file without anything can go.
    pages(
        &path("codes.xlsx"),
        &[("Answers", "Family,Name\nP001,S001\nP001,S002")],
    );
    fs::write(path("nothing.csv"), "").unwrap();
    for name in ["codes.xlsx", "nothing.csv"] {
        assert!(!refused(name), "{name}");
    }
    // The page that explains the columns is not taken for answers.
    save(&path("own.xlsx"), &{
        let mut sheet = sheet_of(study.clone());
        sheet.meanings = vec![
            vec!["Column".into(), "Answers".into()],
            vec!["sex".into(), "male, female".into()],
        ];
        sheet
    })
    .unwrap();
    // The same headings again: the sheet that is saved now explains its columns in the same way.
    let mut own = sheet_of(study.clone());
    own.meanings = vec![
        vec!["Column".into(), "Answers".into()],
        vec!["sex".into(), "male, female".into()],
    ];
    save(&path("own.xlsx"), &own).unwrap();
    // Answers typed beside the explanation, and a page with the questions down its side, are answers.
    for (name, page) in [
        ("beside.xlsx", "Column,Answers\nsex,\"male\",5"),
        ("across.xlsx", "Question,S001,S002\nsex,male,female"),
    ] {
        pages(&path(name), &[("Answers", &codes), ("Meanings", page)]);
        assert!(save(&path(name), &own).is_err(), "{name}");
    }
}

#[test]
fn answers_in_the_second_of_two_columns_with_one_name_are_seen() {
    let study = study(false);
    let twice = |(i, l): (usize, &str)| {
        let cells: Vec<&str> = l.split(',').collect();
        let (codes, answers) = cells.split_at(2);
        let first = if i == 0 {
            answers.join(",")
        } else {
            ",".repeat(answers.len() - 1)
        };
        format!("{},{first},{}\n", codes.join(","), answers.join(","))
    };
    let text: String = whole(&study).lines().enumerate().map(twice).collect();
    let found = filled("answers.csv", &text, &study);
    assert_eq!((found.rows, found.waiting), (6, 0));
    assert!(!found.doubled.is_empty());
}

#[test]
fn a_column_of_the_researcher_does_not_hide_who_did_not_answer() {
    let study = study(false);
    let line = |(i, l): (usize, &str)| match i {
        0 => format!("{l},class\n"),
        2 => "001,deputy,,,,5a\n".to_string(),
        _ => format!("{l},5a\n"),
    };
    let text: String = whole(&study).lines().enumerate().map(line).collect();
    let found = filled("answers.csv", &text, &study);
    assert_eq!((found.rows, found.waiting), (5, 1));
    assert_eq!(found.pair_problems[0].problem, PairProblem::Half);
    assert_eq!(found.extra, ["class"]);
}

#[test]
fn questions_without_a_list_and_places_are_looked_at_too() {
    let mut study = study(false);
    let columns = study["columns"].as_array_mut().unwrap();
    columns.insert(2, json!({ "name": "school", "holds": "place" }));
    columns.insert(3, json!({ "name": "age", "holds": "group" }));
    let text = "branch,role,school,age,sex,A1: I trust my colleague,A2: I doubt them\n\
        001,Manager,X,,Male,4,2\n001,deputy,Y,,99,4,2\n\
        002,manager,,,male,4,2\n002,deputy,X,,male,4,2\n";
    let found = filled("answers.csv", text, &study);
    let of = |name: &str| found.columns.iter().find(|c| c.name == name).unwrap();
    assert_eq!((of("age").empty, of("age").unknown_total), (4, 0));
    assert_eq!(
        of("sex").spelled,
        [["Male".to_string(), "male".to_string()]]
    );
    assert_eq!((of("sex").no_answer, of("sex").unknown_total), (1, 1));
    assert_eq!(found.places_unnamed, [4]);
    // A capital letter does not hide who somebody is.
    assert_eq!(found.pair_problems.len(), 1, "{:?}", found.pair_problems);
    assert_eq!(found.pair_problems[0].problem, PairProblem::TwoPlaces);
    assert_eq!(found.pair_problems[0].pairs[0].text, "001");
}

#[test]
fn a_doubled_column_and_a_title_above_the_table_are_named() {
    let study = study(false);
    let twice: String = whole(&study)
        .lines()
        .map(|l| format!("{l},{}\n", l.split(',').nth(3).unwrap()))
        .collect();
    let found = filled("twice.csv", &twice, &study);
    assert_eq!(found.doubled, ["A1: I trust my colleague"]);
    assert!(found.extra.is_empty() && !found.is_other);
    let titled = format!("Our study,,,,\n{}", whole(&study));
    assert!(filled("titled.csv", &titled, &study).is_other);
}

#[test]
fn formulas_without_a_result_and_merged_cells_are_named() {
    let dir = folder();
    let study = study(false);
    let path = dir.path().join("made by a script.xlsx");
    let mut book = rust_xlsxwriter::Workbook::new();
    let sheet = book.add_worksheet();
    for (r, line) in whole(&study).lines().enumerate() {
        for (c, cell) in line.split(',').enumerate() {
            let (r, c) = (r as u32, c as u16);
            if r > 0 && c == 3 {
                let formula = rust_xlsxwriter::Formula::new("=1+1").set_result("#N/A");
                sheet.write_formula(r, c, formula).unwrap();
            } else {
                sheet.write_string(r, c, cell).unwrap();
            }
        }
    }
    let format = rust_xlsxwriter::Format::new();
    sheet.merge_range(1, 0, 2, 0, "001", &format).unwrap();
    book.save(&path).unwrap();
    let found = check(&path, None, &study).unwrap();
    assert_eq!(found.merged, [2]);
    assert_eq!(
        (found.no_result.clone(), found.no_result_total),
        (vec!["A1: I trust my colleague".to_string()], 6),
        "{found:?}"
    );
}
