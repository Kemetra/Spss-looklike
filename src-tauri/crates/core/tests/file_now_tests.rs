use std::path::Path;
use std::time::{Duration, SystemTime};
use thesis_studio_core::dataset::{load_table_file, DatasetSummary};
use thesis_studio_core::file_now::{FileNow, KnownFile};
use thesis_studio_core::table_file::Reading;
use thesis_studio_core::AppService;

const ANSWERS: &str = "Age,Gender\n21,F\n34,M\n28,F\n";

/// Writes the file as if it was saved an hour before `ago` hours ago.
fn save(path: &Path, text: &str, ago: u64) {
    std::fs::write(path, text).unwrap();
    let file = std::fs::File::options().write(true).open(path).unwrap();
    let then = SystemTime::now() - Duration::from_secs(3600 * ago);
    file.set_modified(then).unwrap();
}

fn open(path: &Path, reading: Option<Reading>) -> DatasetSummary {
    load_table_file(path, None, None, reading).unwrap().summary
}

fn look(service: &AppService, path: &Path, known: &[&str]) -> Option<FileNow> {
    let file: KnownFile = serde_json::from_value(serde_json::json!({
        "path": path, "sheet": null, "encoding": null, "reading": null, "known": known,
    }))
    .unwrap();
    service.files_now(&[file]).remove(0)
}

#[test]
fn a_file_that_nobody_touched_is_the_one_that_is_known() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("survey.csv");
    save(&path, ANSWERS, 9);
    let service = AppService::open_in_memory(None).unwrap();
    let read = open(&path, None);
    let now = look(&service, &path, &[&read.sha256]).unwrap();
    assert_eq!((now.sha256, now.table), (read.sha256, None));
}

#[test]
fn new_answers_are_found_each_time_they_come() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("survey.csv");
    save(&path, ANSWERS, 9);
    let service = AppService::open_in_memory(None).unwrap();
    let read = open(&path, None);
    look(&service, &path, &[&read.sha256]);
    // One answer is another one, and the file is as long as before.
    for (text, ago, rows) in [
        ("Age,Gender\n21,F\n35,M\n28,F\n", 5, 3),
        ("Age,Gender\n21,F\n35,M\n28,F\n40,M\n", 2, 4),
        // Saved a moment ago, twice, with the same time.
        ("Age,Gender\n21,F\n35,M\n28,F\n41,M\n", 0, 4),
        ("Age,Gender\n21,F\n35,M\n28,F\n42,M\n", 0, 4),
    ] {
        save(&path, text, ago);
        let now = look(&service, &path, &[&read.sha256]).unwrap();
        let (seen, table) = (open(&path, None), now.table.unwrap());
        assert_eq!((now.sha256, table.rows), (seen.sha256, rows));
        assert_eq!(table.contents, seen.contents);
        assert_ne!(table.contents, read.contents);
    }
}

#[test]
fn a_file_that_was_only_saved_again_holds_the_same_table() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("survey.csv");
    save(&path, ANSWERS, 9);
    let service = AppService::open_in_memory(None).unwrap();
    let read = open(&path, None);
    save(&path, "Age,Gender,\r\n21,F,\r\n34,M\r\n28,F,\r\n", 3);
    let now = look(&service, &path, &[&read.sha256]).unwrap();
    assert_ne!(now.sha256, read.sha256);
    assert_eq!(now.table.unwrap().contents, read.contents);
}

#[test]
fn a_file_that_is_gone_says_nothing_and_one_that_cannot_be_read_is_another() {
    let dir = tempfile::tempdir().unwrap();
    let service = AppService::open_in_memory(None).unwrap();
    assert_eq!(look(&service, &dir.path().join("gone.csv"), &[]), None);
    assert_eq!(look(&service, dir.path(), &[]), None);
    let path = dir.path().join("survey.xlsx");
    save(&path, "this is no table", 3);
    assert_eq!(look(&service, &path, &[]).unwrap().table, None);
}

#[test]
fn what_an_analysis_depends_on_is_part_of_the_contents() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("survey.csv");
    let contents = |text: &str, reading| {
        save(&path, text, 3);
        open(&path, reading).contents
    };
    let first = contents(ANSWERS, None);
    let comma = Reading {
        decimal_comma: true,
        ..Default::default()
    };
    let others = [
        // A name, the order of the people, the place of a row, a cell that moved, and how numbers are read.
        contents("Years,Gender\n21,F\n34,M\n28,F\n", None),
        contents("Age,Gender\n34,M\n21,F\n28,F\n", None),
        contents("Age,Gender\n21,F\n,\n34,M\n28,F\n", None),
        contents("Age,Gender\n21,F\n34,\nM,28\nF,\n", None),
        contents(ANSWERS, Some(comma)),
    ];
    for (i, other) in others.iter().enumerate() {
        assert!(*other != first && !others[..i].contains(other), "{i}");
    }
}
