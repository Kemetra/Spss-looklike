//! Files that look ordinary and lead an analysis astray: thousands marks, large codes, a total beside
//! its parts, a group without any spread, a first item that belongs nowhere. Tests that need R are
//! skipped without it.

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::PathBuf;
use thesis_studio_core::data_analysis::{run_analysis, DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::dataset::{
    load_built_in_csv, load_table_file, look_at_table_file, ColumnKind, Dataset,
};
use thesis_studio_core::error::CoreError;
use thesis_studio_core::runtime::find_rscript_executable;

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// Numbers from 0 to 1 that are the same in every run.
fn chance(mut state: u32) -> impl FnMut() -> f64 {
    move || {
        state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        f64::from(state >> 8) / f64::from(1u32 << 24)
    }
}

fn open(text: &str) -> Dataset {
    load_built_in_csv("data.csv", text.as_bytes()).unwrap()
}

fn csv(names: &[&str], rows: impl Iterator<Item = Vec<f64>>) -> Dataset {
    let mut text = format!("{}\n", names.join(","));
    for row in rows {
        let cells: Vec<String> = row.iter().map(f64::to_string).collect();
        text += &format!("{}\n", cells.join(","));
    }
    open(&text)
}

fn ask(data: &Dataset, mut parts: Value) -> Result<DataAnalysisResult, (String, String)> {
    parts["token"] = data.summary.token.clone().into();
    let request: DataAnalysisRequest = serde_json::from_value(parts).unwrap();
    let rscript: PathBuf = find_rscript_executable(None).unwrap();
    run_analysis(data, &request, &rscript).map_err(|e| match e {
        CoreError::Data { code, detail } => (code, detail),
        other => panic!("{other}"),
    })
}

fn notes(result: &DataAnalysisResult, code: &str) -> Vec<String> {
    (result.notes.iter())
        .filter(|n| n.code == code)
        .map(|n| n.detail.key.clone())
        .collect()
}

fn cell(result: &DataAnalysisResult, id: &str, row: &str, col: &str) -> f64 {
    let t = (result.tables.iter().find(|t| t.id == id)).unwrap_or_else(|| panic!("no table {id}"));
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows.iter().find(|r| r.label.key == row).unwrap().cells[c].unwrap()
}

#[test]
fn thousands_marks_are_read_or_pointed_out() {
    let range = |text: &str, i: usize| {
        let data = open(text);
        let c = &data.summary.columns[i];
        assert_eq!(c.kind, ColumnKind::Numeric, "{text}");
        let doubt = c.doubtful_number.clone().map(|d| (d.text, d.value));
        (c.low.unwrap(), c.high.unwrap(), doubt)
    };
    let sure = |low, high| (low, high, None);
    let told = |low, high, text: &str, value| (low, high, Some((text.to_string(), value)));
    // Excel in Egypt: ";" between the columns, "." before the decimals.
    let egypt = "income;mean\n950;3.5\n1,200;4.25\n2,300;2\n";
    assert_eq!(range(egypt, 0), sure(950.0, 2300.0));
    let europe = "income;mean\n950;3,5\n1.200;4,25\n2.300;2\n";
    assert_eq!(range(europe, 0), sure(950.0, 2300.0));
    assert_eq!(range(europe, 1), sure(2.0, 4.25));
    // Only the numbers around it show what the mark means, so the person is told.
    let alone = "income;sex\n950;1\n1,200;2\n2,300;1\n";
    assert_eq!(range(alone, 0), told(950.0, 2300.0, "1,200", 1200.0));
    let thirds = "mean;sex\n3;1\n3,333;2\n4,667;1\n";
    assert_eq!(range(thirds, 0), told(3.0, 4.667, "3,333", 3.333));
    let quoted = "income,sex\n950,1\n\"1,200\",2\n";
    assert_eq!(range(quoted, 0), told(950.0, 1200.0, "1,200", 1200.0));
    assert_eq!(range("a,b\n1.234,1\n2.5,2\n", 0), sure(1.234, 2.5));
}

#[test]
fn words_that_look_the_same_are_one_answer() {
    let data = open("sex,age\nذكر,20\n\u{200f}ذكر\u{200f},n/a\nأنثى,\u{200e}30\n");
    let [sex, age] = &data.summary.columns[..] else {
        panic!()
    };
    assert_eq!(sex.distinct, 2);
    assert_eq!(
        (age.kind, age.valid, age.missing),
        (ColumnKind::Numeric, 2, 1)
    );
    // Among words it may be an answer of its own, and a dash may be a zero.
    let data = open("a,b\nna,-\nyes,3\nno,4\n");
    assert_eq!(data.summary.columns[0].distinct, 3);
    assert_eq!(data.summary.columns[1].kind, ColumnKind::Text);
}

#[test]
fn large_codes_give_the_same_answer_as_small_ones() {
    if !has_r() {
        return;
    }
    let differences = [[1.0, 2.0, 3.0], [50_000.0, 100_000.0, 150_000.0]].map(|codes| {
        let mut chance = chance(5);
        let rows = (0..90).map(|i| {
            let age = 20.0 + (30.0 * chance()).round();
            let y = [0.0, 5.0, 9.0][i % 3] + 0.1 * age + chance();
            vec![codes[i % 3], age, y]
        });
        let data = csv(&["income", "age", "y"], rows);
        [(0, 1), (1, 2)].map(|(from, to)| {
            let question = json!({ "factor": "V1", "from": codes[from], "to": codes[to] });
            let parts = json!({ "analysis": "ask", "outcome": "V3", "variables": ["V1", "V2"], "categories": ["V1"], "question": question });
            cell(&ask(&data, parts).unwrap(), "answer", "difference", "diff")
        })
    });
    for (small, large) in differences[0].iter().zip(differences[1]) {
        assert!((small - large).abs() < 1e-9 && *small > 3.0);
    }
}

#[test]
fn a_total_is_not_explained_by_its_own_parts() {
    if !has_r() {
        return;
    }
    let mut chance = chance(7);
    let rows: Vec<Vec<f64>> = (0..60)
        .map(|_| {
            let parts = [0; 3].map(|_| (100.0 * chance()).round() / 30.0);
            let mean = parts.iter().sum::<f64>() / 3.0;
            let rounded = (mean * 1000.0).round() / 1000.0;
            [&parts[..], &[parts.iter().sum(), rounded]].concat()
        })
        .collect();
    let data = csv(&["a", "b", "c", "total", "mean"], rows.into_iter());
    let explain = |outcome: &str, robust: bool| {
        let parts = json!({ "analysis": "regression", "outcome": outcome, "variables": ["V1", "V2", "V3"], "robust": robust });
        ask(&data, parts)
    };
    for robust in [false, true] {
        assert_eq!(explain("V4", robust).unwrap_err().0, "perfect_fit");
        assert_eq!(
            notes(&explain("V5", robust).unwrap(), "nearly_exact"),
            ["V5"]
        );
    }
}

#[test]
fn a_group_without_spread_stops_errors_that_come_from_the_people() {
    if !has_r() {
        return;
    }
    for still in [1.0, 2.0, 3.0] {
        let mut chance = chance(11);
        let rows = (0..60).map(|i| {
            let group = f64::from(i % 3 + 1);
            let x = 50.0 + 20.0 * chance();
            let y = 0.5 * group * x + 6.0 * chance();
            vec![x, group, if group == still { 50.0 } else { y }]
        });
        let data = csv(&["x", "group", "y"], rows);
        let compare = |robust: bool| {
            let parts = json!({ "analysis": "moderation", "outcome": "V3", "model": { "focal": "V1", "moderator": "V2" }, "categories": ["V2"], "robust": robust });
            ask(&data, parts)
        };
        assert_eq!(compare(true).unwrap_err().0, "robust_unavailable");
        assert!(compare(false).is_ok());
    }
}

/// Three axes in a row with four items each. The first item belongs to none of them.
fn a_first_item_that_belongs_nowhere() -> Dataset {
    let mut chance = chance(17);
    let names: Vec<String> = (1..=12).map(|i| format!("q{i}")).collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    let rows = (0..100).map(|_| {
        let a = chance();
        let b = 0.5 * a + 0.5 * chance();
        let c = 0.5 * b + 0.5 * chance();
        let answers = (0..12).map(|i| {
            let mood = [a, b, c][i / 4];
            let own = chance();
            let answer = if i == 0 {
                1.0 + 4.0 * own
            } else {
                1.0 + 2.6 * mood + 1.4 * own
            };
            (answer + 0.5).floor()
        });
        answers.collect()
    });
    csv(&names, rows)
}

#[test]
fn a_model_is_found_whichever_item_comes_first() {
    if !has_r() {
        return;
    }
    let data = a_first_item_that_belongs_nowhere();
    let fit = |first: [&str; 4]| {
        let axes = json!([
            { "name": "A", "items": first },
            { "name": "B", "items": ["V5", "V6", "V7", "V8"] },
            { "name": "C", "items": ["V9", "V10", "V11", "V12"] },
        ]);
        let structure = json!({ "constructs": axes, "paths": [[0, 1], [1, 2]], "errors": [] });
        ask(&data, json!({ "analysis": "sem", "structure": structure })).unwrap()
    };
    let (weak, strong) = (fit(["V1", "V2", "V3", "V4"]), fit(["V2", "V1", "V3", "V4"]));
    for col in ["chi2", "df", "p"] {
        let [a, b] = [&weak, &strong].map(|r| cell(r, "sem_test", "model", col));
        assert!((a - b).abs() < 1e-6, "{col}: {a} {b}");
    }
    for row in ["L1|L2", "L2|L3"] {
        let [a, b] = [&weak, &strong].map(|r| cell(r, "sem_paths", row, "beta").abs());
        assert!((a - b).abs() < 1e-5, "{row}: {a} {b}");
    }
    // The arrow that was left out is tested against the measures alone.
    let measures = cell(&weak, "sem_measurement", "measurement", "df");
    assert_eq!(measures + 1.0, cell(&weak, "sem_test", "model", "df"));
}

#[test]
fn people_with_a_weight_of_zero_are_left_out_and_counted() {
    if !has_r() {
        return;
    }
    let weights = [0.0, 1.0, 2.0, 1.0, 0.0, 3.0, 1.0, 2.0];
    let row = |i: usize| vec![(i * i % 7) as f64, weights[i]];
    let weigh = |data: &Dataset| {
        ask(
            data,
            json!({ "analysis": "weighted", "variables": ["V1"], "more": { "task": "column" }, "further": { "others": ["V2"] } }),
        )
    };
    let all = weigh(&csv(&["x", "w"], (0..8).map(row))).unwrap();
    let kept = weigh(&csv(
        &["x", "w"],
        (0..8).filter(|i| weights[*i] > 0.0).map(row),
    ))
    .unwrap();
    assert_eq!(notes(&all, "zero_weights"), ["2"]);
    for col in ["n", "weighted_mean", "se"] {
        assert_eq!(
            cell(&all, "weighted_means", "V1", col),
            cell(&kept, "weighted_means", "V1", col)
        );
    }
    let below = csv(
        &["x", "w"],
        (0..8).map(|i| vec![i as f64, weights[i] - 1.0]),
    );
    assert_eq!(weigh(&below).unwrap_err().0, "weight_not_positive");
}

#[test]
fn the_search_for_hidden_groups_ends_when_more_groups_only_get_worse() {
    if !has_r() {
        return;
    }
    let mut chance = chance(3);
    let rows = (0..240).map(|i| {
        let middle = if i % 3 == 0 { 6.0 } else { 2.0 };
        let mut bell = || (0..12).map(|_| chance()).sum::<f64>() - 6.0;
        (0..4).map(|_| middle + bell()).collect()
    });
    let result = ask(
        &csv(&["a", "b", "c", "d"], rows),
        json!({ "analysis": "profiles", "variables": ["V1", "V2", "V3", "V4"] }),
    )
    .unwrap();
    assert_eq!(notes(&result, "lowest_bic"), ["2"]);
    assert_eq!(notes(&result, "profiles_stopped"), ["4"]);
    assert_eq!(cell(&result, "profile_sizes", "group2", "n"), 80.0);
    assert!(cell(&result, "profile_test", "one_fewer", "p") < 0.05);
}

/// Why a file does not open, both when the person looks at it and when it is read again.
fn refused(ending: &str, bytes: &[u8], sheet: Option<&str>) -> (String, String) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(format!("answers.{ending}"));
    std::fs::write(&path, bytes).unwrap();
    let new = serde_json::from_value(json!({ "propose": true, "asWritten": true })).unwrap();
    let looked = look_at_table_file(&path, sheet, None, Some(new)).map(|(data, _)| data);
    let [first, again] = [looked, load_table_file(&path, sheet, None, None)].map(|r| match r {
        Err(CoreError::Data { code, detail }) => (code, detail),
        Err(other) => panic!("{other}"),
        Ok(data) => panic!("opened {:?}", data.summary.sheet),
    });
    assert_eq!(first, again);
    first
}

/// A sheet "Answers" with a table and what `more` adds, and a sheet "Old" with another table.
fn two_sheets(more: impl Fn(&mut rust_xlsxwriter::Worksheet)) -> Vec<u8> {
    let mut book = rust_xlsxwriter::Workbook::new();
    for (name, first) in [("Answers", 1.0), ("Old", 50.0)] {
        let sheet = book.add_worksheet().set_name(name).unwrap();
        for c in 0..3 {
            sheet.write_string(0, c, format!("q{c}")).unwrap();
            for r in 1..6 {
                sheet.write_number(r, c, first + f64::from(r)).unwrap();
            }
        }
        if name == "Answers" {
            more(sheet);
        }
    }
    book.save_to_buffer().unwrap()
}

/// The same file with only half of its first sheet.
fn with_half_a_sheet(book: &[u8]) -> Vec<u8> {
    let mut old = zip::ZipArchive::new(std::io::Cursor::new(book)).unwrap();
    let mut new = zip::ZipWriter::new(std::io::Cursor::new(vec![]));
    for i in 0..old.len() {
        let mut part = old.by_index(i).unwrap();
        let mut bytes = vec![];
        part.read_to_end(&mut bytes).unwrap();
        if part.name().unwrap() == "xl/worksheets/sheet1.xml" {
            bytes.truncate(bytes.len() / 2);
        }
        let plain = zip::write::SimpleFileOptions::default();
        new.start_file(part.name().unwrap(), plain).unwrap();
        new.write_all(&bytes).unwrap();
    }
    new.finish().unwrap().into_inner()
}

#[test]
fn a_sheet_that_cannot_be_read_does_not_give_way_to_another() {
    let told = |code: &str| (code.to_string(), "Answers".to_string());
    let damaged = with_half_a_sheet(&two_sheets(|_| ()));
    // A cell in the last corner of Excel, and one that only makes the sheet too long.
    let corner = two_sheets(|s| {
        s.write_number(1_048_575, 16_383, 1.0).unwrap();
    });
    let below = two_sheets(|s| {
        s.write_string(400_000, 0, " x").unwrap();
    });
    for (book, code) in [
        (&damaged, "sheet_unreadable"),
        (&corner, "far_cell"),
        (&below, "far_cell"),
    ] {
        assert_eq!(refused("xlsx", book, None), told(code));
        assert_eq!(refused("xlsx", book, Some("Answers")), told(code));
        // The other sheet opens when the person chooses it.
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("answers.xlsx");
        std::fs::write(&path, book).unwrap();
        let old = load_table_file(&path, Some("Old"), None, None).unwrap();
        assert_eq!(old.summary.preview[0], ["51", "51", "51"]);
    }
    // This one has more columns than the app takes, and all of them are filled.
    let wide = two_sheets(|s| {
        for c in 0..1_001 {
            s.write_number(1, c, 1.0).unwrap();
        }
    });
    let too_many = ("too_many_cells".to_string(), String::new());
    assert_eq!(refused("xlsx", &wide, None), too_many);
}

#[test]
fn a_chart_sheet_before_the_table_is_passed_over() {
    let mut book = rust_xlsxwriter::Workbook::new();
    let mut chart = rust_xlsxwriter::Chart::new(rust_xlsxwriter::ChartType::Column);
    chart.add_series().set_values("Data!$A$2:$A$3");
    let first = book.add_chartsheet();
    first.insert_chart(0, 0, &chart).unwrap();
    let sheet = book.add_worksheet().set_name("Data").unwrap();
    for (r, cell) in ["age", "20", "30"].into_iter().enumerate() {
        sheet.write_string(r as u32, 0, cell).unwrap();
    }
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("chart.xlsx");
    book.save(&path).unwrap();
    let data = load_table_file(&path, None, None, None).unwrap();
    assert_eq!(data.summary.sheet.as_deref(), Some("Data"));
}

/// An Excel file as it was before 2007, with one sheet of two columns and one merged place. It says that it
/// has `merged` of them.
fn old_excel(merged: u16) -> Vec<u8> {
    fn record(kind: u16, body: &[u16]) -> Vec<u8> {
        let head = [kind, body.len() as u16 * 2];
        let words = head.iter().chain(body);
        words.flat_map(|w| w.to_le_bytes()).collect()
    }
    let start = record(0x0809, &[0x0600, 0x0005, 0, 0]);
    let end = record(0x000A, &[]);
    // The place of the sheet in the book, and its name "Old".
    let sheet_at = start.len() + 16 + end.len();
    let name = [0x0003, u16::from_le_bytes(*b"Ol"), u16::from(b'd')];
    let sheet = record(0x0085, &[&[sheet_at as u16, 0, 0][..], &name[..]].concat());
    assert_eq!(sheet.len(), 16);
    let mut book = [&start[..], &sheet, &end, &start].concat();
    for (column, letter) in [(0, b'a'), (1, b'b')] {
        book.extend(record(0x0204, &[0, column, 0, 1, u16::from(letter) << 8]));
        for row in 1..5 {
            let number = (f64::from(row * 10 + column).to_bits()).to_le_bytes();
            let number = number
                .as_chunks::<2>()
                .0
                .iter()
                .map(|w| u16::from_le_bytes(*w));
            let cell: Vec<u16> = [row, column, 0].into_iter().chain(number).collect();
            book.extend(record(0x0203, &cell));
        }
    }
    book.extend(record(0x00E5, &[merged, 1, 2, 0, 0]));
    book.extend(end);
    book.resize(4096, 0);

    // Around it a file of blocks of 512 bytes: the list of blocks, the list of names, and the book in eight.
    let (none, last, list) = (u32::MAX, 0xFFFF_FFFE_u32, 0xFFFF_FFFD_u32);
    let mut out = b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1".to_vec();
    out.extend([0; 16]);
    out.extend([0x3E, 0, 3, 0, 0xFE, 0xFF, 9, 0, 6, 0, 0, 0, 0, 0, 0, 0]);
    let mut words = vec![0, 1, 1, 0, 4096, last, 0, last, 0, 0];
    words.resize(118, none);
    words.extend([list, last, 3, 4, 5, 6, 7, 8, 9, last]);
    words.resize(118 + 128, none);
    out.extend(words.iter().flat_map(|w| w.to_le_bytes()));
    for (name, kind, child, first, size) in [
        ("Root Entry", 5, 1, last, 0),
        ("Workbook", 2, none, 2, 4096),
        ("", 0, none, 0, 0),
        ("", 0, none, 0, 0),
    ] {
        let mut entry: Vec<u8> = name.encode_utf16().flat_map(u16::to_le_bytes).collect();
        let length = if name.is_empty() { 0 } else { entry.len() + 2 };
        entry.resize(64, 0);
        entry.extend([length as u8, 0, kind, 1]);
        entry.extend([none, none, child].iter().flat_map(|w| w.to_le_bytes()));
        entry.resize(116, 0);
        entry.extend([first, size, 0].iter().flat_map(|w: &u32| w.to_le_bytes()));
        out.extend(entry);
    }
    out.extend(book);
    out
}

#[test]
fn a_damaged_old_excel_file_gives_a_message() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("whole.xls");
    std::fs::write(&path, old_excel(1)).unwrap();
    let whole = load_table_file(&path, None, None, None).unwrap().summary;
    assert_eq!(whole.sheet.as_deref(), Some("Old"));
    assert_eq!(
        (whole.rows, &whole.preview[0][..]),
        (4, &["10", "11"].map(String::from)[..])
    );
    // The reader of such files stops with a panic when there are fewer merged places than the file says.
    assert_eq!(refused("xls", &old_excel(257), None).0, "file_damaged");
}

const COLUMNS: [&str; 11] = [
    "x1", "x2", "y", "g2", "g3", "i1", "i2", "i3", "i4", "yes", "before",
];

/// Forty-eight people with every kind of column that the common analyses need.
fn healthy() -> Vec<Vec<f64>> {
    let mut chance = chance(29);
    (0..48)
        .map(|i| {
            let (g2, g3) = (f64::from(i % 2 + 1), f64::from(i / 2 % 3 + 1));
            let (x1, x2) = (10.0 * chance(), 10.0 * chance());
            let y = 20.0 + x1 + 0.5 * x2 + g2 + 6.0 * chance();
            let tone = 3.0 * chance();
            let mut item = || (1.0 + tone + 2.0 * chance()).round();
            let items = [item(), item(), item(), item()];
            let yes = f64::from(x1 + 8.0 * chance() > 9.0);
            let before = y - 1.0 + 3.0 * chance();
            let mut row = vec![x1, x2, y, g2, g3];
            row.extend(items);
            row.extend([yes, before]);
            row
        })
        .collect()
}

/// Is `v` between the ends, but for rounding?
fn within(low: f64, v: f64, high: f64) -> bool {
    let little = 1e-12 * low.abs().max(high.abs());
    low - little <= v && v <= high + little
}

/// What a result says that cannot be: a chance, a correlation or a share beyond its limits, an
/// interval that is turned round, has one end or does not hold its own number.
fn nonsense(result: &DataAnalysisResult) -> Vec<String> {
    let mut found = Vec::new();
    for t in &result.tables {
        let place = |key: &str| t.columns.iter().position(|c| c.key == key);
        for row in &t.rows {
            let mut say = |what: &str| found.push(format!("{} {} {what}", t.id, row.label.key));
            for (c, cell) in t.columns.iter().zip(&row.cells) {
                let Some(value) = *cell else { continue };
                if (c.key == "p" || c.key.starts_with("p_")) && !(0.0..=1.0).contains(&value) {
                    say(&c.key);
                }
                if matches!(c.key.as_str(), "se" | "sd") && value < 0.0 {
                    say(&c.key);
                }
                let limits = match c.key.as_str() {
                    "r" => -1.0..=1.0,
                    "r2" | "partial_eta2" => 0.0..=1.0,
                    "alpha" => f64::NEG_INFINITY..=1.0,
                    _ => continue,
                };
                if value < limits.start() - 1e-12 || value > limits.end() + 1e-12 {
                    say(&c.key);
                }
            }
            let own = ["diff", "b", "r", "mean", "alpha"].into_iter();
            let own = own.filter_map(place).find_map(|c| row.cells[c]);
            for (low, high) in [("ci_low", "ci_high"), ("effect_low", "effect_high")] {
                if let (Some(low), Some(high)) = (place(low), place(high)) {
                    match (row.cells[low], row.cells[high]) {
                        (None, None) => {}
                        (Some(a), Some(b)) if a <= b && own.is_none_or(|v| within(a, v, b)) => {}
                        _ => say("interval"),
                    }
                }
            }
        }
    }
    found
}

/// Every chance (p) of a result, with its place. The start of a model is left out: it moves
/// with the zero of the outcome.
fn chances(result: &DataAnalysisResult) -> Vec<(String, f64)> {
    let mut found = Vec::new();
    for t in &result.tables {
        for row in t
            .rows
            .iter()
            .filter(|r| !matches!(r.label.key.as_str(), "intercept" | "constant"))
        {
            for (c, cell) in t.columns.iter().zip(&row.cells) {
                if let (true, Some(p)) = (c.key == "p", *cell) {
                    found.push((format!("{} {}", t.id, row.label.key), p));
                }
            }
        }
    }
    found
}

#[test]
fn a_damaged_file_gets_a_reason_or_numbers_that_can_be() {
    if !has_r() {
        return;
    }
    let analyses = [
        (
            "describe",
            json!({ "analysis": "descriptives", "variables": ["V1", "V3"] }),
        ),
        (
            "groups",
            json!({ "analysis": "compare_groups", "outcome": "V3", "group": "V5", "variables": [] }),
        ),
        (
            "paired",
            json!({ "analysis": "repeated", "variables": ["V3", "V11"] }),
        ),
        (
            "together",
            json!({ "analysis": "correlation", "variables": ["V1", "V2", "V3"] }),
        ),
        (
            "regression",
            json!({ "analysis": "regression", "outcome": "V3", "variables": ["V1", "V2"] }),
        ),
        (
            "two way",
            json!({ "analysis": "factorial", "outcome": "V3", "group": "V4", "second": "V5", "variables": [] }),
        ),
        (
            "yes or no",
            json!({ "analysis": "logistic", "outcome": "V10", "event": 1, "variables": ["V1", "V2"] }),
        ),
        (
            "items",
            json!({ "analysis": "reliability", "variables": ["V6", "V7", "V8", "V9"] }),
        ),
    ];
    type Damage = fn(usize, &mut Vec<f64>);
    type Case<'a> = (&'a str, usize, Damage, &'a [(&'a str, &'a str)]);
    // What each analysis has to say of the damage: a reason, or "" for a result.
    let cases: [Case; 10] = [
        (
            "a factor twice",
            48,
            |_, r| r[1] = r[0],
            &[
                ("together", ""),
                ("regression", "overlapping_predictors x2"),
                ("yes or no", "overlapping_predictors x2"),
            ],
        ),
        (
            "a factor nearly twice",
            48,
            |i, r| r[1] = r[0] + (i % 7) as f64 * 1e-9,
            &[
                ("together", ""),
                ("regression", "overlapping_predictors x2"),
                ("yes or no", "overlapping_predictors x2"),
            ],
        ),
        (
            "a factor without spread",
            48,
            |_, r| r[0] = 5.0,
            &[
                ("describe", ""),
                ("together", "constant_column x1"),
                ("regression", "constant_column x1"),
                ("yes or no", "constant_column x1"),
            ],
        ),
        (
            "an outcome without spread",
            48,
            |_, r| r[2] = 3.0,
            &[
                ("describe", ""),
                ("groups", "constant_column y"),
                ("paired", ""),
                ("together", "constant_column y"),
                ("regression", "constant_column y"),
                ("two way", "constant_column y"),
            ],
        ),
        (
            "an outcome that is a factor",
            48,
            |_, r| r[2] = r[0],
            &[("together", ""), ("regression", "perfect_fit ")],
        ),
        (
            "a second time that is the first",
            48,
            |_, r| r[10] = r[2],
            &[("paired", "no_differences ")],
        ),
        (
            "a group of one person",
            48,
            |i, r| {
                r[4] = if i == 0 {
                    3.0
                } else {
                    f64::from(i as u32 / 2 % 2 + 1)
                }
            },
            &[
                ("groups", "group_too_small 3"),
                ("two way", "empty_cell 2 - 3"),
            ],
        ),
        (
            "one item four times",
            48,
            |_, r| (6..9).for_each(|k| r[k] = r[5]),
            &[("items", "")],
        ),
        (
            "an item without spread",
            48,
            |_, r| r[7] = 4.0,
            &[("items", "constant_column i3")],
        ),
        (
            "four people",
            4,
            |_, _| {},
            &[
                ("describe", ""),
                ("groups", ""),
                ("paired", ""),
                ("together", ""),
                ("regression", ""),
                ("two way", "too_few_rows "),
                ("yes or no", "separated x1"),
                ("items", "constant_column i4"),
            ],
        ),
    ];
    // Without this number a result says nothing, however sound the rest of it is.
    let main = |what: &str, result: &DataAnalysisResult| match what {
        "describe" => {
            cell(result, "descriptives", "V1", "mean") + cell(result, "descriptives", "V3", "mean")
        }
        "groups" if result.tables.iter().any(|t| t.id == "t_test") => {
            cell(result, "t_test", "welch", "p")
        }
        "groups" => cell(result, "anova", "between", "p"),
        "paired" => cell(result, "paired_test", "V3|V11", "p"),
        "together" => {
            cell(result, "correlation_pairs", "V1|V2", "r")
                + cell(result, "correlation_pairs", "V1|V3", "r")
        }
        "regression" => cell(result, "coefficients", "V1", "b"),
        "two way" => cell(result, "between_effects", "V4", "p"),
        "items" => cell(result, "reliability", "scale", "alpha"),
        other => panic!("no main number for {other}"),
    };
    let request = |what: &str| analyses.iter().find(|a| a.0 == what).unwrap().1.clone();
    let mut wrong = Vec::new();
    for (name, people, damage, answers) in cases {
        let mut rows = healthy();
        rows.truncate(people);
        rows.iter_mut().enumerate().for_each(|(i, r)| damage(i, r));
        let data = csv(&COLUMNS, rows.into_iter());
        for (what, answer) in answers {
            let (said, odd) = match ask(&data, request(what)) {
                Ok(result) => {
                    main(what, &result);
                    (String::new(), nonsense(&result))
                }
                Err((code, detail)) => (format!("{code} {detail}"), Vec::new()),
            };
            if said != *answer || !odd.is_empty() {
                wrong.push(format!("{name}, {what}: {said:?} {odd:?}"));
            }
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");

    // The same outcome in other units is the same finding.
    let told = |units: fn(f64) -> f64| {
        let mut rows = healthy();
        rows.iter_mut().for_each(|r| r[2] = units(r[2]));
        let data = csv(&COLUMNS, rows.into_iter());
        ["groups", "together", "regression", "two way"].map(|what| {
            let result = ask(&data, request(what)).unwrap();
            assert_eq!(nonsense(&result), Vec::<String>::new(), "{what}");
            chances(&result)
        })
    };
    let plain = told(|y| y);
    assert!(plain.iter().all(|p| !p.is_empty()));
    for units in [|y: f64| y * 1e9 + 1e12, |y: f64| y * 1e-9] {
        for (now, before) in told(units).iter().zip(&plain) {
            assert_eq!(now.len(), before.len());
            for (a, b) in now.iter().zip(before) {
                assert_eq!(a.0, b.0);
                assert!((a.1 / b.1 - 1.0).abs() < 1e-3, "{a:?} {b:?}");
            }
        }
    }
}
