//! What stays whole when something is interrupted: a full disk, an R that stops half way or never answers.
#![cfg(unix)]

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tempfile::tempdir;
use thesis_studio_core::data_analysis::{DataAnalysisRequest, DataAnalysisResult};
use thesis_studio_core::runtime::probe_r_within;
use thesis_studio_core::AppService;

/// A program that takes the place of R and does what `body` says.
fn acting_r(folder: &Path, body: &str) -> PathBuf {
    let path = folder.join("Rscript");
    fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
    path
}

fn analysed_by(body: &str) -> Result<DataAnalysisResult, String> {
    let dir = tempdir().unwrap();
    // Asked who it is, it says nothing: only an analysis runs in a folder of its own.
    let rscript = acting_r(
        dir.path(),
        &format!("case \"$*\" in --version|*' -e '*) exit;; esac\n{body}"),
    );
    let data = dir.path().join("ردود.csv");
    fs::write(&data, "أ,ب\n1,2\n2,3\n3,5\n4,4\n").unwrap();
    let app = AppService::open_in_memory(None).unwrap();
    app.set_rscript_path(Some(rscript.to_string_lossy().into_owned()))
        .unwrap();
    let open = app
        .open_dataset(data.to_str().unwrap(), None, None, None)
        .unwrap();
    let request: DataAnalysisRequest = serde_json::from_value(serde_json::json!({
        "token": open.token, "analysis": "correlation", "variables": ["V1", "V2"],
    }))
    .unwrap();
    app.run_data_analysis(&request).map_err(|e| e.to_string())
}

const WHOLE: &str = r#""table","row","col","value"
"_n","used","value","4"
"correlation_pairs","V1|V2","r","0.80000000000000004"
"_r","version","value","4.3.3"
"#;

/// R ends without an error when the disk is full, and leaves the first part of its answer.
#[test]
fn a_result_that_was_cut_short_is_never_shown() {
    let answer = |text: &str| analysed_by(&format!("printf '%s' '{text}' > result.csv"));
    let result = answer(WHOLE).unwrap();
    assert_eq!((result.rows_used, result.tables.len()), (4, 1));
    // Wherever it was cut: between two rows, in the middle of a number, or before the first one.
    for (end, _) in WHOLE.char_indices() {
        let Err(said) = answer(&WHOLE[..end]) else {
            panic!("shown after {end} letters: {:?}", &WHOLE[..end]);
        };
        assert_eq!(said, "data_error|r_incomplete|", "after {end} letters");
    }
}

#[test]
fn a_result_that_is_not_text_is_refused_in_words() {
    let said = analysed_by(r"printf 'table,row,col,value\n\377\376,\001,,\n' > result.csv");
    assert_eq!(said.unwrap_err(), "data_error|r_incomplete|");
}

/// Everything the app shows about R waits for this answer.
#[test]
fn an_r_that_never_answers_is_given_up_with_all_it_started() {
    let dir = tempdir().unwrap();
    let mark = dir.path().join("still here");
    let rscript = acting_r(
        dir.path(),
        &format!("(sleep 3; touch '{}') &\nsleep 60", mark.display()),
    );
    let asked = Instant::now();
    let probe = probe_r_within(&rscript, Duration::from_millis(400));
    assert!(probe.version.is_none() && probe.packages.is_empty());
    assert!(
        asked.elapsed() < Duration::from_secs(3),
        "{:?}",
        asked.elapsed()
    );
    std::thread::sleep(Duration::from_secs(4));
    assert!(!mark.exists(), "a process of that R was left running");
}
