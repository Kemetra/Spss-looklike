use std::collections::HashMap;
use std::path::{Path, PathBuf};
use thesis_studio_core::dataset::{load_table_file, Dataset};
use thesis_studio_core::measurements::{combine, preview, Combined, Combining};
use thesis_studio_core::spss_file::{open_sav, open_sav_as, save};

struct Study {
    dir: tempfile::TempDir,
    how: serde_json::Value,
}

impl Study {
    fn of(files: &[(&str, String)]) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let times: Vec<_> = (files.iter())
            .map(|(name, text)| {
                let path = dir.path().join(format!("{name}.csv"));
                std::fs::write(&path, text).unwrap();
                serde_json::json!({ "path": path, "name": name })
            })
            .collect();
        let how = serde_json::json!({ "times": times });
        Study { dir, how }
    }
    fn by(mut self, names: &[&str]) -> Self {
        for (t, name) in names.iter().enumerate() {
            self.how["times"][t]["by"] = (*name).into();
        }
        self
    }
    fn with(mut self, key: &str, value: serde_json::Value) -> Self {
        self.how[key] = value;
        self
    }
    fn how(&self) -> Combining {
        serde_json::from_value(self.how.clone()).unwrap()
    }
    fn files(&self) -> Vec<Dataset> {
        (self.how().times.iter())
            .map(|t| {
                let path = PathBuf::from(t.file.path.as_deref().unwrap());
                match path.extension().is_some_and(|e| e == "sav") {
                    true => open_sav(&path).unwrap(),
                    false => load_table_file(&path, t.file.sheet.as_deref(), None, t.file.reading)
                        .unwrap(),
                }
            })
            .collect()
    }
    fn look(&self) -> Combined {
        preview(&self.how(), &self.files()).unwrap()
    }
    fn write(&self) -> (Combined, Dataset) {
        let seen: Vec<String> = self.look().times.iter().map(|t| t.sha256.clone()).collect();
        let dest = self.dir.path().join("all.xlsx");
        let made = combine(&self.how(), &self.files(), &dest, &seen).unwrap();
        let data = load_table_file(&dest, None, None, None).unwrap();
        assert_eq!(made.sha256, data.sha256);
        assert_eq!(made.combined.people, data.summary.rows);
        let names: Vec<&String> = data.summary.columns.iter().map(|c| &c.name).collect();
        let said: Vec<&String> = made.combined.columns.iter().map(|c| &c.name).collect();
        assert_eq!(names, said);
        (made.combined, data)
    }
    fn refused(&self, dest: &Path, seen: &[String]) -> String {
        let made = combine(&self.how(), &self.files(), dest, seen);
        made.unwrap_err().to_string()
    }
}

/// The table by person and column, as the person reads it.
fn read(data: &Dataset, key: &str) -> HashMap<(String, String), String> {
    let place = |name: &str| (data.summary.columns.iter()).position(|c| c.name == name);
    let text = |c: usize, row: usize| {
        data.columns[c].values[row].map_or(String::new(), |v| data.value_text(c, v))
    };
    let who = place(key).unwrap();
    (0..data.summary.rows)
        .flat_map(|row| {
            (0..data.columns.len()).map(move |c| {
                let name = data.summary.columns[c].name.clone();
                ((text(who, row), name), text(c, row))
            })
        })
        .collect()
}
fn at(table: &HashMap<(String, String), String>, who: &str, column: &str) -> String {
    table[&(who.to_string(), column.to_string())].clone()
}

/// A code that is not the number of the row.
fn code(n: usize) -> String {
    format!("S{}", 100 + n * 37 % 101)
}
const PEOPLE: usize = 20;
/// Answers that differ from person to person and from time to time.
fn answer(n: usize, item: usize, time: usize) -> usize {
    1 + (n * (item + 2) + n * n * (time + 1) + item * time) % 5
}
fn file(people: &[usize], time: usize) -> String {
    let rows = people.iter().map(|n| {
        let gender = ["ذكر", "أنثى"][n % 2];
        let answers: Vec<_> = (0..4).map(|i| answer(*n, i, time).to_string()).collect();
        format!("{},{gender},{},{}", code(*n), 20 + n % 9, answers.join(","))
    });
    let rows: Vec<String> = rows.collect();
    format!("الكود,النوع,العمر,س1,س2,س3,س4\n{}\n", rows.join("\n"))
}

#[test]
fn everyone_gets_their_own_answers_whatever_the_order_of_the_rows() {
    let first: Vec<usize> = (1..=PEOPLE).collect();
    // Two people did not come back, and three are new.
    let second: Vec<usize> = (1..=PEOPLE + 3)
        .rev()
        .filter(|n| *n != 4 && *n != 9)
        .collect();
    let study = Study::of(&[("قبل", file(&first, 0)), ("بعد", file(&second, 1))]);
    let found = study.look();
    assert_eq!(found.keys[0], ["الكود", "الكود"]);
    assert_eq!(found.times[1].by.as_deref(), Some("الكود"));
    assert!(!found.times[0].counts_rows);
    assert_eq!(
        (found.matched, found.people, found.apart_total),
        (18, 18, 5)
    );
    assert_eq!((found.times[0].missing, found.times[1].missing), (3, 2));
    let four = found.apart.iter().find(|a| a.text == code(4)).unwrap();
    assert_eq!(four.rows, [Some(5), None]);

    let (_, data) = study.write();
    let table = read(&data, "الكود");
    for n in second.iter().filter(|n| first.contains(n)) {
        let who = code(*n);
        assert_eq!(at(&table, &who, "النوع"), ["ذكر", "أنثى"][n % 2]);
        for item in 0..4 {
            for (time, name) in ["قبل", "بعد"].iter().enumerate() {
                let column = format!("س{} ({name})", item + 1);
                let own = answer(*n, item, time).to_string();
                assert_eq!(at(&table, &who, &column), own, "{who} {column}");
            }
        }
    }
    let names: Vec<&str> = (data.summary.columns.iter())
        .map(|c| c.name.as_str())
        .collect();
    assert_eq!(names[..4], ["الكود", "النوع", "العمر", "س1 (قبل)"]);
    assert_eq!(names[7], "س1 (بعد)");
}

#[test]
fn people_of_one_measurement_stay_only_when_the_person_wants_them() {
    let study = Study::of(&[
        ("Before", file(&[1, 2, 3, 4, 5, 6, 7], 0)),
        ("After", file(&[8, 3, 2, 1, 6, 5, 4], 1)),
        ("Later", file(&[2, 3, 4, 5, 6, 1, 8], 2)),
    ])
    .with("keepApart", true.into());
    let (found, data) = study.write();
    assert_eq!((found.matched, found.people), (6, 8));
    let table = read(&data, "الكود");
    assert_eq!(at(&table, &code(7), "س1 (After)"), "");
    assert_eq!(
        at(&table, &code(7), "س1 (Before)"),
        answer(7, 0, 0).to_string()
    );
    assert_eq!(
        at(&table, &code(8), "س2 (Later)"),
        answer(8, 1, 2).to_string()
    );
    // A fact comes from the first measurement that has it.
    assert_eq!(at(&table, &code(8), "النوع"), "ذكر");
}

#[test]
fn a_column_that_only_counts_the_rows_is_never_taken_without_the_person() {
    let rows = |shift: usize| -> String {
        let rows = (1..=9).map(|n| format!("{n},{}\n", (n * 7 + shift * n * n) % 5));
        format!("م,س1\n{}", rows.collect::<String>())
    };
    let study = Study::of(&[("قبل", rows(1)), ("بعد", rows(2))]);
    let found = study.look();
    assert_eq!(found.keys, [["م", "م"]]);
    assert_eq!((found.matched, found.people), (0, 0));
    assert!(found.times.iter().all(|t| t.by.is_none()));
    let seen: Vec<String> = found.times.iter().map(|t| t.sha256.clone()).collect();
    let dest = study.dir.path().join("all.xlsx");
    assert!(study.refused(&dest, &seen).contains("measure_no_key"));
    assert!(!dest.exists());

    let study = study.by(&["م", "م"]);
    let found = study.look();
    assert_eq!(found.matched, 9);
    assert!(found.times.iter().all(|t| t.counts_rows));
}

#[test]
fn a_person_who_stands_twice_is_left_out_until_the_person_says_which_answers_count() {
    let before = file(&[1, 2, 3, 4, 5, 6], 0);
    let after = format!(
        "{}{}",
        file(&[1, 2, 3, 4, 5, 6], 1),
        "S174,ذكر,22,5,5,5,5\n,ذكر,22,1,1,1,1\n"
    );
    assert_eq!(code(2), "S174");
    let study = Study::of(&[("قبل", before), ("بعد", after)]).by(&["الكود", "الكود"]);
    let found = study.look();
    assert_eq!(
        (found.matched, found.repeated_total, found.apart_total),
        (5, 1, 0)
    );
    assert_eq!(found.repeated[0].rows, [3, 8]);
    assert_eq!(
        (found.repeated[0].time, found.times[1].nameless.clone()),
        (1, vec![9])
    );

    let own = |how: &str| {
        let study = Study::of(&[
            ("قبل", file(&[1, 2, 3, 4, 5, 6], 0)),
            (
                "بعد",
                format!("{}S174,ذكر,22,5,5,5,5\n", file(&[1, 2, 3, 4, 5, 6], 1)),
            ),
        ]);
        let (found, data) = study
            .by(&["الكود", "الكود"])
            .with("repeated", how.into())
            .write();
        assert_eq!(found.matched, 6);
        at(&read(&data, "الكود"), "S174", "س1 (بعد)")
    };
    assert_eq!(own("first"), answer(2, 0, 1).to_string());
    assert_eq!(own("last"), "5");
}

#[test]
fn names_that_are_nearly_alike_are_only_proposed() {
    let table = |names: [&str; 6], time: usize| {
        let row = |(n, name): (usize, &&str)| format!("{name},{}\n", answer(n, 0, time));
        let rows: String = names.iter().enumerate().map(row).collect();
        format!("الاسم,س1\n{rows}")
    };
    let first = [
        "محمد أحمد علي",
        "منى سعيد حسن",
        "هدى علي عمر",
        "سامي فؤاد نجيب",
        "ليلى حسن كامل",
        "عمر خالد",
    ];
    let second = [
        "محمد احمد على",
        "منى  سعـيد حسن",
        "هدى علي عمر",
        "سامي فواد نجيب",
        "ليلى حسن كامل",
        "دينا فتحي",
    ];
    let study = Study::of(&[("قبل", table(first, 0)), ("بعد", table(second, 1))]);
    let found = study.look();
    // One space more and a drawn-out letter are no other name.
    assert_eq!((found.matched, found.apart_total), (3, 6));
    let pairs: Vec<(&str, &str)> = (found.near.iter())
        .map(|n| (n.first.text.as_str(), n.second.text.as_str()))
        .collect();
    assert_eq!(
        pairs,
        [
            ("محمد أحمد علي", "محمد احمد على"),
            ("سامي فؤاد نجيب", "سامي فواد نجيب")
        ]
    );

    let same =
        serde_json::json!([{ "time": 1, "text": "محمد احمد على", "knownAs": "محمد أحمد علي" }]);
    let (found, data) = study.with("same", same).write();
    assert_eq!((found.matched, found.near.len()), (4, 1));
    let table = read(&data, "الاسم");
    assert_eq!(
        at(&table, "محمد أحمد علي", "س1 (بعد)"),
        answer(0, 0, 1).to_string()
    );
}

#[test]
fn a_code_is_not_mended_because_it_looks_like_another() {
    let table =
        |codes: [&str; 4]| format!("كود,س1\n{}", codes.map(|c| format!("{c},3\n")).concat());
    let study = Study::of(&[
        ("قبل", table(["AB1201", "AB1202", "AB1203", "AB1204"])),
        ("بعد", table(["AB1201", "AB1202", "AB1203", "AB1205"])),
    ]);
    let found = study.look();
    assert_eq!((found.matched, found.near.len()), (3, 0));
}

#[test]
fn a_code_is_the_same_as_a_number_and_as_a_text() {
    let study = Study::of(&[
        (
            "before",
            "Student ID,Q1\n0105,1\n0212,2\n0333,3\n0419,4\nx7,5\n".into(),
        ),
        ("after", "code,Q1\n٤١٩,2\n٣٣٣,2\n٢١٢,1\n١٠٥,2\n".into()),
    ]);
    let found = study.look();
    assert_eq!(found.keys[0], ["Student ID", "code"]);
    assert_eq!((found.matched, found.apart_total), (4, 1));
}

#[test]
fn a_telephone_number_is_the_same_with_a_plus_and_without() {
    let phones = |plus: &str| -> String {
        let rows = (1..5).map(|i| format!("{plus}201001234{},{}\n", 100 + i * 77, i % 3));
        format!("phone,Q1\n{}", rows.collect::<String>())
    };
    let mut study = Study::of(&[("before", phones("+")), ("after", phones(""))]);
    for whole in [false, true] {
        for time in 0..2 {
            let reading =
                serde_json::json!({ "header": null, "decimalComma": false, "asWritten": whole });
            study.how["times"][time]["reading"] = reading;
        }
        let found = study.look();
        assert_eq!(found.keys[0], ["phone", "phone"]);
        assert_eq!((found.matched, found.apart_total), (4, 0));
        // What the reading of a file changes is told of each of them.
        let told = found.times.iter().map(|t| t.changes.len());
        assert_eq!(told.collect::<Vec<_>>(), [usize::from(whole), 0]);
    }
}

#[test]
fn a_measurement_that_came_later_gets_the_partner_of_the_chosen_column() {
    let people = [1, 2, 3, 4, 5, 6];
    let third = file(&people, 2).replace("الكود", "كود الطالب");
    let study = Study::of(&[
        ("a", file(&people, 0)),
        ("b", file(&people, 1)),
        ("c", third),
    ])
    .by(&["الكود"]);
    let found = study.look();
    assert_eq!(found.times[2].by.as_deref(), Some("كود الطالب"));
    assert_eq!(found.matched, 6);
    // A column that is not in the file is asked for again.
    let found = Study::of(&[("a", file(&people, 0)), ("b", file(&people, 1))])
        .by(&["Code", "الكود"])
        .look();
    assert_eq!((found.times[0].by.as_deref(), found.matched), (None, 0));
}

#[test]
fn a_fact_that_differs_is_named_and_nothing_of_it_is_lost() {
    let people = [1, 2, 3, 4, 5, 6, 7, 8];
    let after = file(&people, 1).replace("S174,ذكر", "S174,أنثى");
    let study = Study::of(&[("قبل", file(&people, 0)), ("بعد", after)]);
    let found = study.look();
    let gender = found.shared.iter().find(|c| c.name == "النوع").unwrap();
    assert_eq!((gender.once, gender.fact), (false, true));
    assert_eq!((gender.compared, gender.differing), (8, 1));
    assert_eq!(gender.examples[0].person, "S174");
    assert_eq!(gender.examples[0].values, ["ذكر", "أنثى"]);
    let age = found.shared.iter().find(|c| c.name == "العمر").unwrap();
    assert!(age.once && !age.fact);
    // The changes of an answer are what the study is about, so they are no list of mistakes.
    let item = found.shared.iter().find(|c| c.name == "س1").unwrap();
    assert!(!item.once && item.examples.is_empty());

    let (_, data) = study.write();
    let table = read(&data, "الكود");
    assert_eq!(at(&table, "S174", "النوع (قبل)"), "ذكر");
    assert_eq!(at(&table, "S174", "النوع (بعد)"), "أنثى");
}

#[test]
fn a_column_is_taken_once_or_each_time_as_the_person_says() {
    let people = [1, 2, 3, 4, 5, 6];
    let study = Study::of(&[("قبل", file(&people, 0)), ("بعد", file(&people, 1))])
        .with("once", serde_json::json!({ "العمر": false, "س1": true }));
    let (found, data) = study.write();
    let names: Vec<&str> = found.columns.iter().map(|c| c.name.as_str()).collect();
    assert!(
        names.contains(&"العمر (بعد)") && names.contains(&"س1") && !names.contains(&"س1 (بعد)")
    );
    let age = found
        .columns
        .iter()
        .find(|c| c.name == "العمر (بعد)")
        .unwrap();
    assert_eq!(
        (age.time, &age.from),
        (Some(1), &vec![Some("العمر".into()); 2])
    );
    let table = read(&data, "الكود");
    assert_eq!(at(&table, &code(3), "س1"), answer(3, 0, 0).to_string());
}

#[test]
fn a_question_of_one_measurement_keeps_its_name() {
    let before = "id,Q1,Consent\nk4,1,yes\nk9,2,yes\nk2,3,no\nk7,4,yes\n";
    let after = "id,Q1,Liked it\nk9,2,a lot\nk4,3,a lot\nk7,5,a little\nk2,1,no\n";
    let study = Study::of(&[("before", before.into()), ("after", after.into())]);
    let (found, data) = study.write();
    let names: Vec<&str> = found.columns.iter().map(|c| c.name.as_str()).collect();
    assert_eq!(
        names,
        ["id", "Q1 (before)", "Consent", "Q1 (after)", "Liked it"]
    );
    assert_eq!(at(&read(&data, "id"), "k7", "Liked it"), "a little");
}

#[test]
fn two_sheets_of_one_file_are_two_measurements() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("study.xlsx");
    let mut book = rust_xlsxwriter::Workbook::new();
    for (time, name) in ["Pre", "Post"].iter().enumerate() {
        let sheet = book.add_worksheet();
        sheet.set_name(*name).unwrap();
        sheet.write_string(0, 0, "Code").unwrap();
        sheet.write_string(0, 1, "Score").unwrap();
        for n in 0..6u32 {
            // The second sheet stands in the opposite order.
            let who = if time == 0 { n } else { 5 - n };
            sheet
                .write_number(n + 1, 0, 29_801_011_234_567.0 + who as f64 * 7.0)
                .unwrap();
            sheet
                .write_number(n + 1, 1, who as f64 * 1.5 + time as f64 * 0.1)
                .unwrap();
        }
    }
    book.save(&path).unwrap();
    let how = serde_json::json!({ "times": [
        { "path": path, "sheet": "Pre", "name": "before" },
        { "path": path, "sheet": "Post", "name": "after" },
    ]});
    let (found, data) = Study { dir, how }.write();
    assert_eq!(found.matched, 6);
    let table = read(&data, "Code");
    for n in 0..6u32 {
        // Every digit of a long number stays.
        let who = format!("{}", 29_801_011_234_567u64 + u64::from(n) * 7);
        assert_eq!(
            at(&table, &who, "Score (before)"),
            format!("{}", f64::from(n) * 1.5)
        );
        assert_eq!(
            at(&table, &who, "Score (after)"),
            format!("{}", ((f64::from(n) * 1.5 + 0.1) * 10.0).round() / 10.0)
        );
    }
}

#[test]
fn the_names_of_answers_in_spss_files_are_kept() {
    let dir = tempfile::tempdir().unwrap();
    let mut times = vec![];
    for (time, name) in ["pre", "post"].iter().enumerate() {
        let rows: String = (1..=8)
            .map(|n| format!("c{},{},{}\n", n * 37 % 11, 1 + n % 2, answer(n, 0, time)))
            .collect();
        let csv = dir.path().join("t.csv");
        std::fs::write(&csv, format!("code,v2,q1\n{rows}")).unwrap();
        let mut data = load_table_file(&csv, None, None, None).unwrap();
        data.columns[1].labels = [(1, "Male".to_string()), (2, "Female".to_string())].into();
        data.columns[2].labels = [(1, "Never".to_string()), (5, "Always".to_string())].into();
        data.summary.columns[1].description = Some("Gender".into());
        data.summary.columns[2].description = Some("How often do you read?".into());
        let path = dir.path().join(format!("{name}.sav"));
        save(&data, &path).unwrap();
        times.push(serde_json::json!({ "path": path, "name": name }));
    }
    let study = Study {
        dir,
        how: serde_json::json!({ "times": times }),
    };
    let found = study.look();
    assert_eq!((found.extension, found.matched), ("sav", 8));
    // A short name says little, so its question tells what does not change in a person.
    let gender = &found.shared[0];
    let about = (gender.name.as_str(), gender.asked.as_deref());
    assert_eq!((about, gender.fact), (("v2", Some("Gender")), true));
    let seen: Vec<String> = found.times.iter().map(|t| t.sha256.clone()).collect();
    let wrong = study.dir.path().join("all.xlsx");
    assert!(study.refused(&wrong, &seen).contains(".sav"));
    let dest = study.dir.path().join("all.sav");
    let made = combine(&study.how(), &study.files(), &dest, &seen).unwrap();
    let data = open_sav(&dest).unwrap();
    assert_eq!(data.columns.len(), made.combined.columns.len());
    let columns = &data.summary.columns;
    assert_eq!(columns[1].name, "v2");
    assert_eq!(data.columns[1].labels[&2], "Female");
    assert_eq!(columns[3].name, "q1_post");
    assert_eq!(
        columns[3].description.as_deref(),
        Some("How often do you read? (post)")
    );
    assert_eq!(data.columns[3].labels[&5], "Always");
    let as_asked = serde_json::from_value(serde_json::json!({ "labelNames": true })).unwrap();
    let asked = open_sav_as(&dest, Some(as_asked)).unwrap().summary.columns;
    let called = |i: usize| (asked[i].name.as_str(), asked[i].code.as_deref());
    assert_eq!(called(1), ("Gender", Some("v2")));
    assert_eq!(
        called(3),
        ("How often do you read? (post)", Some("q1_post"))
    );
    let who = |n: usize| format!("c{}", n * 37 % 11);
    for row in 0..8 {
        let n =
            (1..=8).find(|n| who(*n) == data.value_text(0, data.columns[0].values[row].unwrap()));
        assert_eq!(
            data.columns[3].values[row],
            Some(answer(n.unwrap(), 0, 1) as f64)
        );
    }
}

#[test]
fn nothing_is_written_over_a_source_or_after_a_file_changed() {
    let people = [1, 2, 3, 4, 5, 6];
    let study = Study::of(&[("a", file(&people, 0)), ("b", file(&people, 1))]);
    let seen: Vec<String> = study
        .look()
        .times
        .iter()
        .map(|t| t.sha256.clone())
        .collect();
    // A file that stayed on another computer has only a name here, and no folder to write it in.
    let bare = Path::new("no folder.xlsx");
    // What an earlier run left behind when it failed.
    let _ = std::fs::remove_file(bare);
    let refused = study.refused(bare, &seen);
    assert!(refused.contains("measure_save_failed") && !bare.exists());
    let dest = study.dir.path().join("all.xlsx");
    std::fs::write(study.dir.path().join("b.csv"), file(&people, 2)).unwrap();
    assert!(study.refused(&dest, &seen).contains("measure_changed"));
    assert!(!dest.exists());

    let (_, _) = study.write();
    let mut again = study.how.clone();
    again["times"][1]["path"] = serde_json::json!(dest);
    let over = Study {
        dir: study.dir,
        how: again,
    };
    let kept = std::fs::read(&dest).unwrap();
    let seen: Vec<String> = (over.files().iter()).map(|d| d.sha256.clone()).collect();
    assert!(over.refused(&dest, &seen).contains("measure_over_source"));
    assert_eq!(std::fs::read(&dest).unwrap(), kept);
}

#[test]
fn measurements_need_names_of_their_own_and_at_least_two_of_them() {
    let people = [1, 2, 3];
    let one = Study::of(&[("a", file(&people, 0))]);
    let error = |s: &Study| preview(&s.how(), &s.files()).unwrap_err().to_string();
    assert!(error(&one).contains("measure_one_file"));
    let mut two = Study::of(&[("a", file(&people, 0)), ("b", file(&people, 1))]);
    two.how["times"][1]["name"] = " A ".into();
    assert!(error(&two).contains("measure_names"));
}
