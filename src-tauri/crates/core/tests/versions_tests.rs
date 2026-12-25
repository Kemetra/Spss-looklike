use std::path::Path;
use thesis_studio_core::dataset::{load_table_file, Dataset};
use thesis_studio_core::versions::{compare_versions, RenamedColumn, VersionChanges};

fn open(dir: &Path, name: &str, text: &str) -> Dataset {
    let path = dir.join(name);
    std::fs::write(&path, text).unwrap();
    load_table_file(&path, None, None, None).unwrap()
}

fn compare(old: &str, new: &str, by: Option<&str>) -> VersionChanges {
    let dir = tempfile::tempdir().unwrap();
    let (old, new) = (
        open(dir.path(), "old.csv", old),
        open(dir.path(), "new.csv", new),
    );
    compare_versions(&old, &new, by).unwrap()
}

/// Twelve people with a number, a group and four answers that differ from person to person.
fn people() -> Vec<Vec<String>> {
    (1..=12usize)
        .map(|n| {
            let mut row = vec![format!("{}", 100 + n)];
            row.push(["North", "South"][n % 2].into());
            row.extend((0..5usize).map(|q| format!("{}", 1 + (n * (q + 2) + n * n * (q + 1)) % 5)));
            row
        })
        .collect()
}
fn csv(head: &str, rows: &[Vec<String>]) -> String {
    let rows: Vec<String> = rows.iter().map(|r| r.join(",")).collect();
    format!("{head}\n{}\n", rows.join("\n"))
}
const HEAD: &str = "Number,Place,Q1,Q2,Q3,Q4,Q5";

#[test]
fn the_same_file_has_no_changes() {
    let text = csv(HEAD, &people());
    let found = compare(&text, &text, None);
    assert_eq!(found.matched, 12);
    assert_eq!(found.key.as_deref(), Some("Number"));
    assert!(found.changed.is_empty() && !found.reordered);
    assert_eq!(found.old.sha256, found.new.sha256);
}

#[test]
fn changes_are_found_with_and_without_a_column_that_names_people() {
    let old = people();
    let mut new = old.clone();
    new[4][3] = "9".into();
    new[7][2] = String::new();
    new.remove(2);
    new.push(vec![
        "200".into(),
        "East".into(),
        "8".into(),
        "8".into(),
        "8".into(),
        "8".into(),
        "8".into(),
    ]);
    new.swap(0, 5);
    for by in [None, Some("Number"), Some("")] {
        let found = compare(&csv(HEAD, &old), &csv(HEAD, &new), by);
        assert_eq!(found.matched, 11, "{by:?}");
        assert!(found.reordered);
        // The first person stands in row 2 of the file, under the names of the columns.
        assert_eq!((found.rows_removed, found.rows_added), (vec![4], vec![13]));
        let names: Vec<_> = found
            .changed
            .iter()
            .map(|c| (c.name.as_str(), c.cells, c.emptied))
            .collect();
        assert_eq!(names, [("Q1", 1, 1), ("Q2", 1, 0)]);
        let cell = &found.changed[1].examples[0];
        assert_eq!(
            (cell.old_row, cell.new_row, cell.after.as_str()),
            (6, 5, "9")
        );
    }
}

#[test]
fn numbers_given_out_again_do_not_match_everyone_with_a_stranger() {
    let old = people();
    let mut new = old.clone();
    new.remove(3);
    for (n, row) in new.iter_mut().enumerate() {
        row[0] = format!("{}", 101 + n);
    }
    let found = compare(&csv(HEAD, &old), &csv(HEAD, &new), None);
    assert_eq!(found.key, None);
    assert_eq!(found.rows_removed, [5]);
    assert_eq!(found.changed.len(), 1);
    assert_eq!(
        (found.changed[0].name.as_str(), found.changed[0].cells),
        ("Number", 8)
    );
}

#[test]
fn columns_that_came_went_or_got_another_name() {
    let old = people();
    let new: Vec<Vec<String>> = (old.iter())
        .map(|r| {
            let mut r = r.clone();
            r.remove(3);
            r.push("7".into());
            r
        })
        .collect();
    let found = compare(
        &csv(HEAD, &old),
        &csv("Number,Region,Q1,Q3,Q4,Q5,Q6", &new),
        None,
    );
    assert_eq!(found.columns_removed, ["Q2"]);
    assert_eq!(found.columns_added, ["Q6"]);
    let renamed = RenamedColumn {
        from: "Place".into(),
        to: "Region".into(),
    };
    assert_eq!(found.columns_renamed, [renamed]);
    assert!(found.changed.is_empty());
}

#[test]
fn files_with_nothing_in_common_say_so() {
    let dir = tempfile::tempdir().unwrap();
    let (a, b) = (
        open(dir.path(), "a.csv", "A\n1\n2\n"),
        open(dir.path(), "b.csv", "B\n1\n2\n"),
    );
    let error = compare_versions(&a, &b, None).unwrap_err().to_string();
    assert!(error.contains("nothing_shared"), "{error}");
    let key = compare_versions(&a, &a, Some("B")).unwrap_err().to_string();
    assert!(key.contains("not_a_key"), "{key}");
}
