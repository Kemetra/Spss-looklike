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

/// The file was worked on elsewhere since this app opened it: at another computer, or in a shared folder.
#[test]
fn a_thesis_that_was_saved_elsewhere_since_is_not_replaced_unasked() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("رسالتي.tsout");
    let path = path.to_str().unwrap();
    let app = AppService::open_in_memory(None).unwrap();
    let doc = |at: &str| serde_json::json!({"format": "thesis-studio-output", "v": 1, "savedAt": at, "items": [at]});
    // The first saving of this thesis, and the next one over it.
    app.save_output_file(path, &doc("1"), Some("0")).unwrap();
    app.save_output_file(path, &doc("2"), Some("1")).unwrap();
    app.save_output_file(path, &doc("other computer"), None)
        .unwrap();
    let refused = app.save_output_file(path, &doc("3"), Some("2"));
    assert_eq!(
        refused.unwrap_err().to_string(),
        "data_error|output_changed|"
    );
    assert_eq!(app.open_output_file(path).unwrap(), doc("other computer"));
    // The person chose this very place again in the save window.
    app.save_output_file(path, &doc("3"), None).unwrap();
    assert_eq!(app.open_output_file(path).unwrap(), doc("3"));
    fs::write(path, "half of a fi").unwrap();
    assert!(app.save_output_file(path, &doc("4"), Some("3")).is_err());
    // A memory stick that was emptied has nothing to lose.
    fs::remove_file(path).unwrap();
    app.save_output_file(path, &doc("4"), Some("3")).unwrap();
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

/// A power cut can leave the store of the app as zeros or as half a file, and the app must still open.
#[test]
fn a_damaged_store_is_set_aside_and_the_app_opens() {
    type Damage = fn(Vec<u8>) -> Vec<u8>;
    let damages: [(&str, Damage); 3] = [
        ("zeros", |b| vec![0; b.len()]),
        ("half", |b| b[..b.len() / 2].to_vec()),
        ("another file", |_| b"not a store".repeat(500)),
    ];
    for (name, damage) in damages {
        let dir = tempdir().unwrap();
        let path = dir.path().join("بيانات البرنامج.sqlite");
        let open = || AppService::open(&path, None).unwrap_or_else(|e| panic!("{name}: {e}"));
        let app = open();
        app.save_outputs_draft(&serde_json::json!({"items": ["x"]}))
            .unwrap();
        assert_eq!(app.damaged_store(), None);
        drop(app);
        let bytes = damage(fs::read(&path).unwrap());
        fs::write(&path, &bytes).unwrap();

        let app = open();
        assert_eq!(app.load_outputs_draft().unwrap(), None);
        // Nothing is deleted: somebody may still get the work out of it.
        let aside = app.damaged_store().expect(name);
        assert!(!aside.partly, "{name}");
        assert_eq!(fs::read(aside.place).unwrap(), bytes);
        app.save_outputs_draft(&serde_json::json!({"items": ["y"]}))
            .unwrap();
        drop(app);
        let app = open();
        assert_eq!(app.damaged_store(), None);
        assert_eq!(app.load_outputs_draft().unwrap().unwrap()["items"][0], "y");
    }
}

/// One damaged page of the store, whichever it is. Work that cannot be read is named and kept, and the rest goes on.
#[test]
fn a_store_with_one_damaged_page_opens_and_says_what_it_lost() {
    const PAGE: usize = 4096;
    const KEPT: &str = "tests/data/saved/2026-12-28-before-joined-tables.sqlite";
    type Loads =
        fn(&AppService) -> thesis_studio_core::error::CoreResult<Option<serde_json::Value>>;
    let parts: [Loads; 3] = [
        AppService::load_outputs_draft,
        AppService::load_analysis_session,
        AppService::load_analysis_history,
    ];
    let whole = fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join(KEPT)).unwrap();
    let dir = tempdir().unwrap();
    let path = dir.path().join("store.sqlite");
    let all = |app: &AppService| parts.map(|load| load(app).unwrap());
    fs::write(&path, &whole).unwrap();
    let before = all(&AppService::open(&path, None).unwrap());
    assert!(before.iter().all(Option::is_some));

    let (mut without, mut lost) = ([0; 3], 0);
    for page in 0..whole.len() / PAGE {
        for file in fs::read_dir(dir.path()).unwrap() {
            fs::remove_file(file.unwrap().path()).unwrap();
        }
        let mut bytes = whole.clone();
        bytes[page * PAGE..][..PAGE].fill(0);
        fs::write(&path, &bytes).unwrap();
        let app = AppService::open(&path, None).unwrap_or_else(|e| panic!("page {page}: {e}"));
        let now = all(&app);
        for (i, (now, before)) in now.iter().zip(&before).enumerate() {
            assert!(now.is_none() || now == before, "page {page}");
            without[i] += usize::from(now.is_none());
        }
        let Some(damaged) = app.damaged_store() else {
            assert_eq!(now, before, "page {page}: lost without a word");
            continue;
        };
        lost += 1;
        assert!(
            fs::read(&damaged.place).unwrap() == bytes,
            "page {page}: the damaged store was changed"
        );
        assert_eq!(
            damaged.partly,
            now.iter().any(Option::is_some),
            "page {page}"
        );
        // The app keeps work again, and says it only once.
        app.save_outputs_draft(&serde_json::json!({ "items": [] }))
            .unwrap();
        drop(app);
        let app = AppService::open(&path, None).unwrap();
        assert_eq!(app.damaged_store(), None, "page {page}");
        assert!(damaged.place.exists());
    }
    println!("{lost} pages, without {without:?}");
    // Each part is lost with its own pages only, and not with those of the others.
    assert!(without.iter().all(|n| (1..whole.len() / PAGE).contains(n)));
}

/// A damaged text that is no text at all once stopped the app at its start.
#[test]
fn a_store_with_a_text_that_is_no_text_opens_and_keeps_the_rest() {
    const KEPT: &str = "tests/data/saved/2026-12-28-before-joined-tables.sqlite";
    let dir = tempdir().unwrap();
    let path = dir.path().join("store.sqlite");
    fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join(KEPT), &path).unwrap();
    let before = AppService::open(&path, None)
        .unwrap()
        .load_analysis_history()
        .unwrap();
    assert!(before.is_some());
    let store = rusqlite::Connection::open(&path).unwrap();
    let changed = store.execute(
        "UPDATE saved_state SET payload_json = CAST(x'7b2261223a22fffe227d' AS TEXT) WHERE name = 'outputs'",
        [],
    );
    assert_eq!(changed.unwrap(), 1);
    drop(store);

    let app = AppService::open(&path, None).unwrap();
    assert!(app.damaged_store().expect("nothing was said").partly);
    assert_eq!(app.load_outputs_draft().unwrap(), None);
    assert_eq!(app.load_analysis_history().unwrap(), before);
}
