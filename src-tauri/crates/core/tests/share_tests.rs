//! Long work is shared with other copies of R. The numbers stay the same digit for digit, a copy that ends
//! early costs nothing but time, and stopping the analysis ends every copy.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};
use thesis_studio_core::data_analysis::DataAnalysisRequest;
use thesis_studio_core::runner::query_process_identity;
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::AppService;

const SHARE: &str = include_str!("../../../resources/r_bridge/share.R");

/// Forty steps that take their time. Each gives random numbers and who worked on it.
const WORK: &str = r#"
source("share.R")
SHARE_FROM <- 0.5
set.seed(7)
me <- Sys.getpid()
draw <- function(i) c(rnorm(3), sample.int(50L, 2L + i %% 3L))
found <- share_work(40L, function(i) {
  x <- draw(i)
  Sys.sleep(0.1)
  if (file.exists("ends") && Sys.getpid() != me) quit(save = "no", status = 1L)
  if (i %% 7L == 0L) NULL else list(x = x, by = Sys.getpid())
}, draw)
# Also what is drawn afterwards goes on from the same place.
numbers <- c(unlist(lapply(found, `[[`, "x")), runif(2L))
writeLines(c(sprintf("%.17g", numbers), sum(vapply(found, is.null, NA))), "numbers")
writeLines(as.character(length(unique(unlist(lapply(found, `[[`, "by"))))), "workers")
"#;

/// A thousand short steps, and the computer is busy with something else during the first one.
const BUSY: &str = r#"
source("share.R")
SHARE_FROM <- 0.5
share_start <- function(job, helpers) {
  writeLines(as.character(length(job$steps)), "parts")
  FALSE
}
set.seed(7)
found <- share_work(1000L, function(i) {
  if (i == 1L) Sys.sleep(0.6)
  rnorm(1L)
}, function(i) rnorm(1L))
set.seed(7)
stopifnot(identical(unlist(found), rnorm(1000L)))
"#;

/// Each part costs files, and those of a thousand take longer than the work on Windows.
fn one_slow_step_does_not_cut_the_work_into_crumbs(rscript: &Path) {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("share.R"), SHARE).unwrap();
    fs::write(dir.path().join("busy.R"), BUSY).unwrap();
    let done = Command::new(rscript)
        .args(["--vanilla", "busy.R"])
        .current_dir(dir.path())
        .env("TMPDIR", ".")
        .env("THESIS_STUDIO_HELPERS", "3")
        .output()
        .unwrap();
    assert!(
        done.status.success(),
        "{}",
        String::from_utf8_lossy(&done.stderr)
    );
    let parts = fs::read_to_string(dir.path().join("parts")).unwrap();
    let parts: usize = parts.trim().parse().unwrap();
    assert!(parts <= 200, "{parts} parts");
}

fn worked(rscript: &Path, helpers: &str, room: &str, ends: bool) -> (String, usize) {
    let dir = tempfile::tempdir().unwrap();
    fs::write(dir.path().join("share.R"), SHARE).unwrap();
    fs::write(dir.path().join("work.R"), WORK).unwrap();
    if ends {
        fs::write(dir.path().join("ends"), "").unwrap();
    }
    let done = Command::new(rscript)
        .args(["--vanilla", "work.R"])
        .current_dir(dir.path())
        .env("TMPDIR", ".")
        .env("THESIS_STUDIO_HELPERS", helpers)
        .env("THESIS_STUDIO_ROOM", room)
        .output()
        .unwrap();
    assert!(
        done.status.success(),
        "{}",
        String::from_utf8_lossy(&done.stderr)
    );
    assert!(!dir.path().join("share-1").exists(), "its files are left");
    let read = |name: &str| fs::read_to_string(dir.path().join(name)).unwrap();
    (read("numbers"), read("workers").trim().parse().unwrap())
}

fn the_numbers_are_the_same_however_many_copies_help(rscript: &Path) {
    let (alone, workers) = worked(rscript, "0", "8000", false);
    assert_eq!(workers, 1);
    let (shared, workers) = worked(rscript, "3", "8000", false);
    assert!(workers > 1, "nobody helped");
    assert_eq!(shared, alone);
    // Without room in the memory nobody is asked to help.
    let (full, workers) = worked(rscript, "3", "50", false);
    assert_eq!((full.as_str(), workers), (alone.as_str(), 1));
    // Copies that end in the middle of their part leave it to the first one.
    let (left, workers) = worked(rscript, "2", "8000", true);
    assert_eq!((left.as_str(), workers), (alone.as_str(), 1));
}

/// The copies that a run started, by the files that they leave in its folder.
fn copies(temporary: &Path) -> Vec<u32> {
    let inside = |folder: &Path| -> Vec<PathBuf> {
        let entries = fs::read_dir(folder).into_iter().flatten().flatten();
        entries.map(|e| e.path()).collect()
    };
    let runs = inside(temporary);
    let files = runs.iter().flat_map(|run| inside(&run.join("share-1")));
    let name = |p: PathBuf| p.file_name().unwrap().to_string_lossy().into_owned();
    files
        .filter_map(|p| name(p).strip_prefix("copy-")?.parse().ok())
        .collect()
}

fn a_stopped_analysis_ends_the_copies_too() {
    let cores = std::thread::available_parallelism().map_or(1, |n| n.get());
    let mut computer = sysinfo::System::new();
    computer.refresh_memory();
    // The app keeps 1 GB free and asks nobody to help on such a computer.
    if cores < 2 || computer.available_memory() < 2 << 30 {
        eprintln!("SKIPPED: this computer is too small to share work");
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let temporary = dir.path().join("temporary");
    fs::create_dir(&temporary).unwrap();
    for name in ["TMPDIR", "TMP", "TEMP"] {
        std::env::set_var(name, &temporary);
    }
    // Axes of four questions each, for people who lean a little one way. With so many, one R needs far longer than
    // the three seconds from which work is shared (SHARE_FROM), also on a computer that is several times faster.
    const AXES: u32 = 10;
    let names: Vec<String> = (1..=4 * AXES).map(|q| format!("Q{q}")).collect();
    let mut text = names.join(",") + "\n";
    for person in 0..400_u32 {
        let answer = |q: u32| 1 + (person * 7 % 5 + (person * (q + 3) * 31 + q * 17) % 97 % 3) % 5;
        let row: Vec<String> = (0..4 * AXES).map(|q| answer(q).to_string()).collect();
        text += &(row.join(",") + "\n");
    }
    let data = dir.path().join("answers.csv");
    fs::write(&data, text).unwrap();
    let app = std::sync::Arc::new(AppService::open_in_memory(None).unwrap());
    let open = app
        .open_dataset(data.to_str().unwrap(), None, None, None)
        .unwrap();
    let axis = |a: u32| {
        let items: Vec<String> = (1..=4).map(|q| format!("V{}", 4 * a + q)).collect();
        serde_json::json!({"name": format!("Axis {a}"), "items": items})
    };
    let request: DataAnalysisRequest = serde_json::from_value(serde_json::json!({
        "token": open.token, "analysis": "pls", "variables": [],
        "structure": {
            "constructs": (0..AXES).map(axis).collect::<Vec<_>>(),
            "paths": (1..AXES).map(|a| [a - 1, a]).collect::<Vec<_>>(),
        },
        "details": {"samples": 10000},
    }))
    .unwrap();
    let work = {
        let app = app.clone();
        std::thread::spawn(move || {
            app.stoppable(Some("long"), |s| s.run_data_analysis(&request))
                .map(|_| ())
        })
    };
    let deadline = Instant::now() + Duration::from_secs(60);
    let mut started = vec![];
    while started.is_empty() {
        assert!(!work.is_finished(), "{:?}", work.join());
        assert!(Instant::now() < deadline, "nobody helps");
        std::thread::sleep(Duration::from_millis(20));
        started = copies(&temporary);
    }
    // It says how far it has come, and later more.
    let mut before = 0;
    for _ in 0..2 {
        before = loop {
            assert!(Instant::now() < deadline, "no progress is said");
            match app.analysis_progress("long") {
                Some((done, 10_000)) if done > before => break done,
                Some((_, all)) => assert_eq!(all, 10_000),
                None => {}
            }
            std::thread::sleep(Duration::from_millis(20));
        };
    }
    app.stop_analysis("long");
    let said = work.join().unwrap().unwrap_err().to_string();
    assert!(said.contains("|stopped|"), "{said}");
    assert_eq!(app.analysis_progress("long"), None);
    assert_eq!(fs::read_dir(&temporary).unwrap().count(), 0);
    let deadline = Instant::now() + Duration::from_secs(5);
    while started.iter().any(|p| query_process_identity(*p).is_some()) {
        assert!(Instant::now() < deadline, "a copy still runs");
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// The only test of this file: the temporary folder is one for the whole program.
#[test]
fn long_work_is_shared() {
    let Some(rscript) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
        return;
    };
    the_numbers_are_the_same_however_many_copies_help(&rscript);
    one_slow_step_does_not_cut_the_work_into_crumbs(&rscript);
    a_stopped_analysis_ends_the_copies_too();
}
