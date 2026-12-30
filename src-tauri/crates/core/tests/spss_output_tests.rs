//! Output files of SPSS, and the invented people that are run in both programs.
//!
//! The files in `spv/` were made by PSPP, a separate program that saves in the format of SPSS:
//! `reader.spv` from `reader.sps`, and `trial.spv` from a few questions of our own trial commands.
//! PSPP cannot run every command, which is why one question there has no answer.

use std::io::Write;
use std::path::{Path, PathBuf};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::spss_trial::{commands, compare, open, Verdict};
use thesis_studio_core::spv_file::{parse, read, OutputPart, SpssOutput, SpssTable};
use thesis_studio_core::{CoreError, CoreResult};

fn file(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/spv")
        .join(name)
}

fn code<T>(result: CoreResult<T>) -> String {
    match result.err().expect("expected an error") {
        CoreError::Data { code, .. } => code,
        other => panic!("not a data error: {other}"),
    }
}

fn tables(output: &SpssOutput) -> Vec<&SpssTable> {
    (output.parts.iter())
        .filter_map(|p| match p {
            OutputPart::Table(t) => Some(t),
            _ => None,
        })
        .collect()
}

/// The parts of a file as an archive with one of them changed, or left out.
fn changed(name: &str, member: &str, to: Option<&[u8]>) -> Vec<u8> {
    let bytes = std::fs::read(file(name)).unwrap();
    let mut from = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let mut out = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let plain = zip::write::SimpleFileOptions::default();
    for i in 0..from.len() {
        let mut part = from.by_index(i).unwrap();
        let mut held = Vec::new();
        std::io::copy(&mut part, &mut held).unwrap();
        if part.name().unwrap() == member {
            match to {
                Some(to) => held = to.to_vec(),
                None => continue,
            }
        }
        out.start_file(part.name().unwrap(), plain).unwrap();
        out.write_all(&held).unwrap();
    }
    out.finish().unwrap().into_inner()
}

#[test]
fn an_output_file_shows_its_names_texts_and_tables_in_order() {
    let output = read(&file("reader.spv")).unwrap();
    assert_eq!(
        (output.file_name.as_str(), output.version.as_str()),
        ("reader.spv", "21.0")
    );
    let headings: Vec<&str> = (output.parts.iter())
        .filter_map(|p| match p {
            OutputPart::Heading { text } => Some(text.as_str()),
            _ => None,
        })
        .collect();
    // Commands that show nothing, such as Value Labels, are not in the list.
    assert_eq!(
        headings,
        [
            "Title",
            "Data List",
            "Frequencies",
            "Descriptives",
            "Crosstabs",
            "Crosstabs",
            "Ctables",
            "Correlations",
            "Frequencies"
        ]
    );
    assert!(output.parts.iter().any(
        |p| matches!(p, OutputPart::Text { text, log: false } if text == "Trial of the reader")
    ));
    assert!(output.parts.iter().any(
        |p| matches!(p, OutputPart::Text { text, log: true } if text.contains("NOSUCHCOMMAND"))
    ));
    // A chart is named, so that nobody thinks the page shows everything.
    assert!(output.parts.contains(&OutputPart::Missing {
        what: "chart",
        title: "إجابة السؤال".into()
    }));
}

#[test]
fn a_table_keeps_its_labels_and_the_full_numbers() {
    let output = read(&file("reader.spv")).unwrap();
    let tables = tables(&output);

    let counts = tables[1];
    assert_eq!(
        (counts.title.as_str(), counts.command.as_str()),
        ("إجابة السؤال", "FREQUENCIES")
    );
    assert_eq!(counts.label_columns, 2);
    // "Valid" is written once for its two rows.
    assert_eq!(
        counts.rows[0],
        ["Valid", "نعم", "2", "40.0%", "50.0%", "50.0%"]
    );
    assert_eq!(counts.rows[1][..3], ["", "لا", "2"]);
    assert_eq!(
        counts.numbers[2],
        [Some(1.0), Some(20.0), None, None],
        "empty places hold no number"
    );

    let about = tables[2];
    assert_eq!(about.rows[0][0], "Length < 5 & more");
    // As SPSS writes it, without the zero before the point; the number itself is whole.
    assert_eq!(about.rows[0][4], ".05");
    assert!((about.numbers[0][1].unwrap() - 2.61).abs() < 1e-12);
    assert_eq!(about.rows[1][4..], ["30-Nov-2024", "25-Mar-2025"]);

    let crossed = tables[4];
    assert_eq!(
        crossed.headers,
        ["", "", "", "group – أ", "group – ب", "Total"]
    );
    let days = tables[6];
    let written: Vec<&str> = days.rows.iter().map(|r| r[0].as_str()).collect();
    assert_eq!(written, ["day", "", "", "", "", "", "", ""]);

    // One table for each choice of a layer, and its caption.
    assert_eq!(tables[7].title, "Custom Tables (Layers: day, 31-Dec-2024)");
    assert_eq!(tables[7].footnotes, ["Notes for the reader"]);
    assert_eq!(tables[10].title, "Custom Tables (Layers: day, 25-Mar-2025)");
}

#[test]
fn a_file_that_cannot_be_read_says_why() {
    assert_eq!(code(read(Path::new("old.spo"))), "spv_too_old");
    assert_eq!(code(read(Path::new("thesis.docx"))), "spv_wrong_kind");
    assert_eq!(code(read(Path::new("gone.spv"))), "file_not_found");
    assert_eq!(code(parse(b"not a zip", "a.spv")), "spv_unreadable");
    assert_eq!(
        code(parse(b"\x1c\0\0\0\0\0\0\0ENCRYPTEDSPV\0", "a.spv")),
        "spv_password"
    );
    let mut empty = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    empty
        .start_file("notes.txt", zip::write::SimpleFileOptions::default())
        .unwrap();
    let empty = empty.finish().unwrap().into_inner();
    assert_eq!(code(parse(&empty, "a.spv")), "spv_unreadable");
}

#[test]
fn a_damaged_table_is_named_and_the_others_still_open() {
    let member = "0000000002_lightTableData.bin";
    let whole = {
        let bytes = std::fs::read(file("reader.spv")).unwrap();
        let mut from = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
        let mut held = Vec::new();
        std::io::copy(&mut from.by_name(member).unwrap(), &mut held).unwrap();
        held
    };
    let count = tables(&read(&file("reader.spv")).unwrap()).len();
    // Every length of it: a cut file must never bring the app down.
    for cut in (0..whole.len()).step_by(37) {
        let output = parse(
            &changed("reader.spv", member, Some(&whole[..cut])),
            "cut.spv",
        )
        .unwrap();
        assert_eq!(tables(&output).len(), count - 1, "cut at {cut}");
        assert!(output.parts.iter().any(|p| matches!(
            p,
            OutputPart::Missing {
                what: "damaged",
                ..
            }
        )));
    }
    // Changed bytes may give other text, or a damaged table, but always an answer.
    for at in (0..whole.len()).step_by(11) {
        let mut other = whole.clone();
        other[at] = 0xff;
        parse(&changed("reader.spv", member, Some(&other)), "other.spv").unwrap();
    }
    let without = parse(&changed("reader.spv", member, None), "without.spv").unwrap();
    assert_eq!(tables(&without).len(), count - 1);
}

#[test]
fn the_commands_for_spss_are_complete_and_plain() {
    let text = commands().unwrap();
    // Older versions read the file in the character set of Windows.
    assert!(text.is_ascii());
    assert_eq!(text.matches('\n').count(), text.matches("\r\n").count());
    assert!(text.lines().all(|l| l.len() < 250));
    let people = text
        .lines()
        .skip_while(|l| *l != "BEGIN DATA")
        .skip(1)
        .take_while(|l| *l != "END DATA.");
    assert_eq!(people.count(), 160);
    // Each command ends with a point and stands in its question.
    let questions: Vec<&str> = text.split("ECHO \"TS-CHECK ").skip(1).collect();
    assert_eq!(questions.len(), 44, "43 questions and the end");
    for q in questions {
        assert!(q.trim_end().ends_with('.'), "{q}");
    }
    assert!(text.trim_end().ends_with("RESTORE."));
}

#[test]
fn the_output_of_the_trial_is_recognised() {
    let found = open(&file("trial.spv")).unwrap();
    assert_eq!(found.answered, ["t_test", "chi_square", "kappa"]);
    assert!(found.unanswered.contains(&"partial".to_string()));
    assert_eq!(found.answered.len() + found.unanswered.len(), 43);
    assert_eq!(code(open(&file("reader.spv"))), "trial_other_output");
}

#[test]
fn the_numbers_of_both_programs_stand_side_by_side() {
    let Some(rscript) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return;
    };
    let path = file("trial.spv");
    for id in ["t_test", "chi_square"] {
        let result = compare(&path, id, &rscript).unwrap();
        for (i, v) in result.values.iter().enumerate() {
            assert_eq!(v.verdict, Verdict::Agrees, "{id} {i}: {v:?}");
        }
    }
    // PSPP has its own formula for this error, so the page must show a real difference as one.
    let kappa = compare(&path, "kappa", &rscript).unwrap().values;
    assert_eq!(kappa[0].verdict, Verdict::Agrees);
    assert_eq!(kappa[1].verdict, Verdict::Differs);
    assert!((kappa[1].spss.unwrap() - 0.053_747_08).abs() < 1e-7);
    // A question without tables has nothing to compare with.
    let partial = compare(&path, "partial", &rscript).unwrap().values;
    assert!(partial
        .iter()
        .all(|v| v.ours.is_some() && v.spss.is_none() && v.verdict == Verdict::Unclear));
    assert!(compare(&path, "no_such_question", &rscript).is_err());
}
