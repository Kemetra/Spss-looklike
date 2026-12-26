use std::io::Write;
use std::path::{Path, PathBuf};
use thesis_studio_core::dataset::load_table_file;
use thesis_studio_core::responses::{
    add, preview, progress, Added, Addition, Edited, Keep, Person,
};
use thesis_studio_core::CoreResult;

const HEAD: &str = "Timestamp,Email Address,Group,Q1,Q2,Q3,Q4,Q5,Q6";

/// Person `n`, who answered at minute `n`. The answers differ from person to person.
fn person(n: usize) -> Vec<String> {
    let mut row = vec![
        format!(
            "2026/12/{:02} {}:{:02}:07 PM GMT+2",
            20 + n / 10,
            1 + n / 60,
            n % 60
        ),
        format!("p{n}@example.org"),
        ["North", "South"][n % 2].to_string(),
    ];
    row.extend((0..6u32).map(|q| (1 + n / 5usize.pow(q) % 5).to_string()));
    row
}

fn csv(head: &str, rows: &[Vec<String>]) -> String {
    let lines: Vec<String> = rows.iter().map(|r| r.join(",")).collect();
    format!("{head}\r\n{}\r\n", lines.join("\r\n"))
}

struct Form {
    dir: tempfile::TempDir,
    how: Addition,
}

impl Form {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("all.xlsx").to_string_lossy().into_owned();
        let how = Addition {
            path,
            start: true,
            file: String::new(),
            sheet: None,
            person: Person::Auto,
            keep: Keep::First,
            edited: Edited::New,
        };
        Form { dir, how }
    }
    fn file(&mut self, name: &str, bytes: impl AsRef<[u8]>) {
        let path = self.dir.path().join(name);
        std::fs::write(&path, bytes).unwrap();
        self.how.file = path.to_string_lossy().into_owned();
    }
    /// Adds the file, after the look that the screen takes first.
    fn add(&mut self) -> CoreResult<Added> {
        let look = preview(&self.how)?.look;
        let done = add(&self.how, &look)?;
        assert_eq!(done.sha256, progress(self.all(), None)?.sha256);
        self.how.start = false;
        Ok(done.added)
    }
    fn export(&mut self, head: &str, rows: &[Vec<String>]) -> Added {
        self.file("export.csv", csv(head, rows));
        self.add().unwrap()
    }
    fn all(&self) -> &Path {
        Path::new(&self.how.path)
    }
    fn column(&self, name: &str) -> Vec<String> {
        let data = load_table_file(self.all(), None, None, None).unwrap();
        let at = (data.summary.columns.iter())
            .position(|c| c.name == name)
            .unwrap_or_else(|| panic!("no column {name}"));
        (data.columns[at].values.iter())
            .map(|v| v.map_or(String::new(), |v| data.value_text(at, v)))
            .collect()
    }
}

fn people(n: std::ops::Range<usize>) -> Vec<Vec<String>> {
    n.map(person).collect()
}

#[test]
fn whole_exports_add_only_what_is_new_and_keep_every_row_in_its_place() {
    let mut form = Form::new();
    let first = form.export(HEAD, &people(0..20));
    assert_eq!((first.before, first.after, first.known), (0, 20, 0));
    assert_eq!(first.time_column.as_deref(), Some("Timestamp"));
    assert_eq!(first.person_column.as_deref(), Some("Email Address"));
    let before = form.column("Email Address");

    let mut newest_first = people(0..32);
    newest_first.reverse();
    let second = form.export(HEAD, &newest_first);
    assert_eq!((second.before, second.after, second.known), (20, 32, 20));
    assert_eq!((second.edited, second.gone, second.same_person), (0, 0, 0));
    assert_eq!(form.column("Email Address")[..20], before);

    let again = form.export(HEAD, &people(0..32));
    assert_eq!((again.after, again.known), (32, 32));
    // Only the later part, as when the person deletes the old responses from the form.
    let part = form.export(HEAD, &people(30..40));
    assert_eq!((part.after, part.known, part.gone), (40, 2, 0));
    let order = (0..20).chain((20..32).rev()).chain(32..40);
    let want: Vec<String> = order.map(|n| person(n)[3].clone()).collect();
    assert_eq!(form.column("Q1"), want);
    assert_eq!(form.column("Timestamp")[19], "2026-12-21 13:19:07");
}

#[test]
fn a_zip_from_google_and_a_sheet_are_the_same_responses() {
    let mut form = Form::new();
    let mut bytes = std::io::Cursor::new(vec![]);
    let mut zip = zip::ZipWriter::new(&mut bytes);
    let options = zip::write::SimpleFileOptions::default();
    zip.start_file("نموذج.csv", options).unwrap();
    zip.write_all(csv(HEAD, &people(0..12)).as_bytes()).unwrap();
    zip.finish().unwrap();
    form.file("نموذج.csv.zip", bytes.into_inner());
    assert_eq!(form.add().unwrap().after, 12);

    // The same people from a workbook: real times, numbers, headings of another language.
    let mut book = rust_xlsxwriter::Workbook::new();
    let sheet = book.add_worksheet();
    let head = HEAD
        .replace("Timestamp", "طابع زمني")
        .replace("Email Address", "عنوان البريد");
    for (c, h) in (0u16..).zip(head.split(',')) {
        sheet.write(0, c, h).unwrap();
    }
    let format = rust_xlsxwriter::Format::new().set_num_format("m/d/yyyy h:mm:ss");
    for (r, row) in (1u32..).zip(people(0..15)) {
        let minute = r - 1;
        let time = rust_xlsxwriter::ExcelDateTime::from_ymd(2026, 12, (20 + minute / 10) as u8)
            .and_then(|d| d.and_hms_milli(13, minute as u8, 7, 400))
            .unwrap();
        sheet.write_with_format(r, 0, &time, &format).unwrap();
        for (c, cell) in (1u16..).zip(&row[1..]) {
            match cell.parse::<f64>() {
                Ok(v) => sheet.write(r, c, v).unwrap(),
                Err(_) => sheet.write(r, c, cell).unwrap(),
            };
        }
    }
    form.file("sheet.xlsx", book.save_to_buffer().unwrap());
    let added = form.add().unwrap();
    assert_eq!(
        (added.after, added.known, added.edited),
        (15, 12, 0),
        "{added:?}"
    );
    assert!(added.columns_added.is_empty() && added.columns_missing.is_empty());
}

#[test]
fn another_clock_is_recognised_and_removed() {
    let mut form = Form::new();
    form.export(HEAD, &people(0..12));
    let mut away = people(0..14);
    for row in &mut away {
        // Nine hours earlier, written as Sheets writes it.
        row[0] = row[0].replace("2026/12/", "12/").replace(" PM GMT+2", "");
        let (date, time) = row[0].split_once(' ').unwrap();
        row[0] = format!("{date}/2026 {}", time.replacen("1:", "4:", 1));
    }
    let added = form.export(HEAD, &away);
    assert_eq!(
        (added.after, added.known, added.clock_minutes),
        (14, 12, -540)
    );
    assert_eq!(form.column("Timestamp")[13], "2026-12-21 13:13:07");
}

#[test]
fn an_edited_response_replaces_the_old_one_only_when_the_person_wants_it() {
    for (edited, want) in [(Edited::New, "9"), (Edited::Old, "3")] {
        for mail in [true, false] {
            let mut form = Form::new();
            form.how.edited = edited;
            let cut = |mut rows: Vec<Vec<String>>| {
                if !mail {
                    rows.iter_mut().for_each(|r| drop(r.remove(1)));
                }
                rows
            };
            let head = if mail {
                HEAD.into()
            } else {
                HEAD.replace("Email Address,", "")
            };
            form.export(&head, &cut(people(0..20)));
            // Google writes the time of the edit over the first one.
            let mut now = people(0..21);
            now[2][0] = person(50)[0].clone();
            now[2][3] = "9".into();
            let added = form.export(&head, &cut(now.clone()));
            assert_eq!(
                (added.after, added.known, added.edited, added.gone),
                (21, 20, 1, 0)
            );
            assert_eq!(
                (added.edited_cells[0].row, &*added.edited_cells[0].before),
                (4, "3")
            );
            assert_eq!(form.column("Q1")[2], want);
            assert_eq!(form.export(&head, &cut(now)).after, 21);
        }
    }
}

#[test]
fn a_person_who_answered_twice_stays_once_through_every_later_export() {
    for (keep, want) in [(Keep::First, "4"), (Keep::Last, "2")] {
        let mut form = Form::new();
        form.how.keep = keep;
        let mut rows = people(0..10);
        let mut twice = person(15);
        twice[1] = " P3@Example.org".into();
        twice[3] = "2".into();
        rows.push(twice);
        form.export(HEAD, &rows);
        for more in 16..18 {
            rows.push(person(more));
            let added = form.export(HEAD, &rows);
            assert_eq!(
                (added.after, added.same_person, added.edited),
                (more - 5, 1, 0)
            );
            assert_eq!(form.column("Q1")[3], want);
        }
        form.how.person = Person::Nobody;
        assert_eq!(form.export(HEAD, &rows).after, 13);
    }
}

#[test]
fn equal_answers_are_pointed_out_and_left_out_only_when_asked() {
    let mut form = Form::new();
    let head = HEAD.replace("Email Address,", "");
    let mut rows = people(0..10);
    rows.push(person(30));
    rows[10][2..].clone_from_slice(&person(4)[2..]);
    // The same line twice is one response.
    rows.push(rows[0].clone());
    rows.iter_mut().for_each(|r| drop(r.remove(1)));
    let added = form.export(&head, &rows);
    assert_eq!((added.after, added.repeated, added.twins), (11, 1, 1));
    form.how.person = Person::Answers;
    let added = form.export(&head, &rows);
    assert_eq!((added.after, added.same_person, added.twins), (10, 1, 0));
}

#[test]
fn two_people_of_one_second_are_two_people() {
    let mut form = Form::new();
    let mut rows = people(0..8);
    rows[7][0] = rows[1][0].clone();
    form.export(HEAD, &rows[..7]);
    let added = form.export(HEAD, &rows);
    assert_eq!((added.after, added.edited), (8, 0));
}

#[test]
fn without_times_rows_are_counted_by_their_contents() {
    let mut form = Form::new();
    let row = |a: &str| vec![a.to_string(), "1".into()];
    form.export("a,b", &[row("1"), row("1"), row("2")]);
    let added = form.export("a,b", &[row("1"), row("2"), row("1"), row("1"), row("3")]);
    assert_eq!((added.after, added.known, added.time_column), (5, 3, None));
}

#[test]
fn questions_that_change_are_followed_or_pointed_out() {
    let mut form = Form::new();
    form.export(HEAD, &people(0..10));
    let mut rows = people(0..12);
    rows.iter_mut()
        .enumerate()
        .for_each(|(i, r)| r.push(if i > 9 { "yes".into() } else { String::new() }));
    let head = format!("{},Q7", HEAD.replace("Q2", "Q2 in other words"));
    let added = form.export(&head, &rows);
    assert_eq!((added.after, added.edited), (12, 0));
    assert_eq!(added.columns_renamed[0].to, "Q2 in other words");
    assert_eq!(
        (
            added.columns_renamed.len(),
            added.columns_added,
            added.columns_missing.len()
        ),
        (1, vec!["Q7".to_string()], 0)
    );
    assert_eq!(form.column("Q2")[11], person(11)[4]);
    assert_eq!(form.column("Q7")[9..], ["", "yes", "yes"]);

    // No response in both files, so nothing tells that it is the same question.
    let added = form.export(&HEAD.replace("Q3", "Q3 new"), &people(20..22));
    assert_eq!(
        (added.after, added.columns_added, added.columns_missing),
        (
            14,
            vec!["Q3 new".to_string()],
            vec!["Q3".to_string(), "Q7".into()]
        )
    );
}

#[test]
fn responses_that_are_gone_stay_and_are_pointed_out() {
    let mut form = Form::new();
    form.export(HEAD, &people(0..10));
    let mut rows = people(0..11);
    rows.remove(4);
    let added = form.export(HEAD, &rows);
    assert_eq!((added.after, added.gone, added.gone_rows), (11, 1, vec![6]));
}

#[test]
fn nothing_is_written_that_the_person_has_not_seen() {
    let mut form = Form::new();
    form.export(HEAD, &people(0..10));
    form.file("new.csv", csv(HEAD, &people(0..12)));
    let look = preview(&form.how).unwrap().look;
    form.file("new.csv", csv(HEAD, &people(0..13)));
    let refused = |r: CoreResult<_>, code: &str| {
        let error = r.map(|_: ()| ()).unwrap_err().to_string();
        assert!(error.contains(code), "{error}");
    };
    refused(add(&form.how, &look).map(drop), "responses_changed");
    assert_eq!(progress(form.all(), None).unwrap().rows, 10);

    form.how.file = form.how.path.clone();
    refused(preview(&form.how).map(drop), "responses_same_file");
    form.file("other.csv", "x,y\n1,2\n");
    refused(preview(&form.how).map(drop), "responses_other_form");
    form.file("empty.zip", [0u8; 4]);
    assert!(preview(&form.how).is_err());

    // Another sheet of the person would be lost.
    let mut book = rust_xlsxwriter::Workbook::new();
    for name in ["a", "b"] {
        let sheet = book.add_worksheet().set_name(name).unwrap();
        sheet.write(0, 0, "x").unwrap().write(1, 0, 1).unwrap();
    }
    book.save(PathBuf::from(&form.how.path)).unwrap();
    form.file("other.csv", "x,y\n1,2\n");
    refused(preview(&form.how).map(drop), "responses_other_sheets");
}

#[test]
fn progress_counts_days_groups_and_people_who_stopped() {
    let mut form = Form::new();
    let mut rows = people(0..25);
    rows[3][2..].fill(String::new());
    form.export(HEAD, &rows);
    let now = progress(form.all(), Some("Group")).unwrap();
    assert_eq!((now.rows, now.half_empty), (25, 1));
    let days: Vec<_> = now.days.iter().map(|d| (&*d.text, d.count)).collect();
    assert_eq!(
        days,
        [("2026-12-20", 10), ("2026-12-21", 10), ("2026-12-22", 5)]
    );
    let groups: Vec<_> = now.groups.iter().map(|d| (&*d.text, d.count)).collect();
    assert_eq!(groups, [("North", 13), ("South", 11), ("", 1)]);
    assert!(!now.group_columns.contains(&"Email Address".to_string()));
    assert!(progress(form.all(), Some("Email Address"))
        .unwrap()
        .groups
        .is_empty());
}

#[test]
fn times_are_read_in_every_way_forms_write_them() {
    let ways = [
        [
            "2026/12/25 1:02:03 PM GMT+2",
            "2026/12/26 12:00:01 AM GMT+2",
        ],
        [
            "2026/12/25 1:02:03 م غرينتش+2",
            "2026/12/26 12:00:01 ص غرينتش+2",
        ],
        ["12/25/2026 13:02:03", "12/26/2026 0:00:01"],
        ["25/12/2026 13:02:03", "26/12/2026 00:00:01"],
        ["٢٥/١٢/٢٠٢٦، ١:٠٢:٠٣ م", "٢٦/١٢/٢٠٢٦، ١٢:٠٠:٠١ ص"],
        ["2026-12-25T13:02:03.500Z", "2026-12-26T00:00:01.000Z"],
        ["25.12.2026 1:02:03PM", "26.12.2026 12:00:01AM"],
    ];
    for way in ways {
        let mut form = Form::new();
        let rows: Vec<Vec<String>> = (1..)
            .zip(way)
            .map(|(n, t)| vec![t.into(), n.to_string()])
            .collect();
        let added = form.export("when,x", &rows);
        assert_eq!(added.time_column.as_deref(), Some("when"), "{way:?}");
        assert_eq!(
            form.column("when"),
            ["2026-12-25 13:02:03", "2026-12-26 00:00:01"],
            "{way:?}"
        );
    }
    // Day and month cannot be told apart yet, so the text stays. A later export tells.
    let mut form = Form::new();
    let row = |t: &str, x: &str| vec![t.to_string(), x.to_string()];
    let mut rows = vec![row("05/06/2026 10:00:00", "1")];
    form.export("when,x", &rows);
    assert_eq!(form.column("when"), ["05/06/2026 10:00:00"]);
    rows.push(row("13/06/2026 10:00:00", "2"));
    assert_eq!(form.export("when,x", &rows).after, 2);
    assert_eq!(
        form.column("when"),
        ["2026-06-05 10:00:00", "2026-06-13 10:00:00"]
    );
}

#[test]
fn without_times_the_first_of_two_responses_stays_even_when_the_last_was_wanted() {
    let mut form = Form::new();
    form.how.keep = Keep::Last;
    form.how.person = Person::Column {
        name: "code".into(),
    };
    let row = |code: &str, x: &str| vec![code.to_string(), x.to_string()];
    let rows = [row("a", "1"), row("b", "2"), row("a", "3")];
    for _ in 0..2 {
        assert_eq!(form.export("code,x", &rows).after, 2);
        assert_eq!(form.column("x"), ["1", "2"]);
    }
    form.how.person = Person::Column {
        name: "gone".into(),
    };
    let error = preview(&form.how).unwrap_err().to_string();
    assert!(error.contains("responses_no_column"), "{error}");
}

/// Person `n`, sent at this time.
fn at(n: usize, time: &str) -> Vec<String> {
    let mut row = person(n);
    row[0] = time.into();
    row
}

#[test]
fn a_date_that_can_be_read_two_ways_is_settled_by_the_responses_that_both_files_hold() {
    // 5 to 8 June, as the form writes it and as two sheets do. No day is above 12.
    let clear = |n: usize| at(n, &format!("2026/06/{:02} 10:0{n}:07", 5 + n));
    let month_first = |n: usize| at(n, &format!("6/{}/2026 10:0{n}:07", 5 + n));
    let day_first = |n: usize| at(n, &format!("0{}/06/2026 10:0{n}:07", 5 + n));
    let ways: [&dyn Fn(usize) -> Vec<String>; 3] = [&clear, &month_first, &day_first];
    for (a, first) in ways.iter().enumerate() {
        for (b, second) in ways.iter().enumerate() {
            for people in [1, 3] {
                let mut form = Form::new();
                form.export(HEAD, &(0..people).map(first).collect::<Vec<_>>());
                let added = form.export(HEAD, &(0..people + 1).map(second).collect::<Vec<_>>());
                let found = (added.known, added.after, added.edited);
                assert_eq!(found, (people, people + 1, 0), "{a} then {b}");
                if a == 0 || b == 0 {
                    assert_eq!(form.column("Timestamp")[0], "2026-06-05 10:00:07");
                }
            }
        }
    }
}

#[test]
fn a_sheet_with_the_newest_first_keeps_its_days() {
    let times = ["2/7/2026 9:00:00", "12/6/2026 9:00:00", "11/6/2026 9:00:00"];
    let rows: Vec<_> = times.iter().enumerate().map(|(n, t)| at(n, t)).collect();
    let mut form = Form::new();
    form.export(HEAD, &rows);
    assert_eq!(form.column("Timestamp")[0], "2026-07-02 09:00:00");

    // Rising one way and falling the other way: nobody can tell, so the text stays as it was.
    let rows = [at(0, "5/6/2026 9:00:00"), at(1, "4/7/2026 9:00:00")];
    let mut form = Form::new();
    form.export(HEAD, &rows);
    let stays = ["5/6/2026 9:00:00", "4/7/2026 9:00:00"];
    assert_eq!(form.column("Timestamp"), stays);
    assert_eq!(form.export(HEAD, &rows).known, 2);
}

#[test]
fn times_without_seconds_do_not_add_everyone_again() {
    let mut form = Form::new();
    form.export(HEAD, &people(0..20));
    let short = |n| {
        let time = person(n)[0].replace(":07 PM GMT+2", " PM");
        at(n, &time)
    };
    let added = form.export(HEAD, &(0..23).map(short).collect::<Vec<_>>());
    assert_eq!((added.known, added.after, added.edited), (20, 23, 0));
    assert_eq!(form.column("Timestamp")[0], "2026-12-20 13:00:07");
}
