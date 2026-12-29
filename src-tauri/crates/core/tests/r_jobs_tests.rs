//! The person's own scripts and R libraries. Tests that need R are skipped where R is not installed.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Once;
use std::time::{Duration, Instant};
use tempfile::{tempdir, TempDir};
use thesis_studio_core::r_jobs::{
    library_folder_name, Block, LibraryAction, LibraryResult, Outcome, ScriptResult, ScriptStatus,
};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::{AppService, CoreError};

fn find_r() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    assert!(
        found.is_some() || std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none(),
        "R was not found"
    );
    found
}

/// Many of our users have an Arabic Windows user name, and so an Arabic temporary folder.
fn use_arabic_temp_folder() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        // R refuses a temporary folder with a space, except on Windows, where user names have them.
        let name = if cfg!(windows) {
            "مجلد أحمد"
        } else {
            "مجلد_أحمد"
        };
        let dir = std::env::temp_dir().join(name);
        fs::create_dir_all(&dir).unwrap();
        for name in ["TMPDIR", "TMP", "TEMP"] {
            std::env::set_var(name, &dir);
        }
    });
}

struct App {
    service: AppService,
    dir: TempDir,
}

/// `None` without R.
fn app() -> Option<App> {
    find_r()?;
    use_arabic_temp_folder();
    let dir = tempdir().unwrap();
    let mut service = AppService::open_in_memory(None).unwrap();
    service.set_library_root(dir.path().join("مكتبات"));
    Some(App { service, dir })
}

impl App {
    fn open(&self, text: &str) -> String {
        let path = self.dir.path().join("بيانات.csv");
        fs::write(&path, text).unwrap();
        self.service
            .open_dataset(path.to_str().unwrap(), None, None, None)
            .unwrap()
            .token
    }

    fn wait(&self) -> Outcome {
        let deadline = Instant::now() + Duration::from_secs(120);
        loop {
            if let Some(outcome) = self.service.r_job().unwrap().outcome {
                return outcome;
            }
            assert!(Instant::now() < deadline, "the job did not end");
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    fn run(&self, code: &str, token: Option<&str>) -> ScriptResult {
        self.service.start_script(code.into(), token).unwrap();
        match self.wait() {
            Outcome::Script(r) => r,
            other => panic!("not a script result: {other:?}"),
        }
    }

    fn libraries(&self, action: LibraryAction, names: &[&str]) -> Outcome {
        let names = names.iter().map(|n| n.to_string()).collect();
        self.service.start_library_job(action, names).unwrap();
        self.wait()
    }
}

fn text(result: &ScriptResult) -> String {
    let texts: Vec<&str> = result
        .blocks
        .iter()
        .filter_map(|b| match b {
            Block::Text { text, .. } => Some(text.as_str()),
            _ => None,
        })
        .collect();
    texts.join("\n")
}

const SCORES: &str = "الدرجة النهائية,النوع\n1,أنثى\n2,أنثى\n3,أنثى\n4,ذكر\n5,ذكر\n9,\n";

#[test]
fn shows_text_tables_and_plots_in_order() {
    let Some(app) = app() else { return };
    let token = app.open(SCORES);
    let result = app.run(
        "cat('بداية\\n')\n\
         aggregate(data$`الدرجة النهائية`, list(المجموعة = data$`النوع`), mean)\n\
         plot(data$`الدرجة النهائية`, main = 'رسم')\n\
         lines(1:3)\n\
         mean(data$`الدرجة النهائية`)\n",
        Some(&token),
    );
    assert_eq!(result.status, ScriptStatus::Finished, "{result:?}");
    let [Block::Text { text: first, .. }, Block::Table { headers, rows, .. }, Block::Plot { image, .. }, Block::Text { text: last, .. }] =
        &result.blocks[..]
    else {
        panic!("unexpected blocks: {:?}", result.blocks);
    };
    assert_eq!(first, "بداية");
    assert_eq!(headers, &["", "المجموعة", "x"]);
    assert_eq!(rows, &[["1", "أنثى", "2"], ["2", "ذكر", "4.5"]]);
    assert!(image.starts_with("iVBOR"), "not a PNG");
    assert_eq!(last, "[1] 4");
    assert_eq!(result.file_name.as_deref(), Some("بيانات.csv"));
    assert!(result.r_version.starts_with(|c: char| c.is_ascii_digit()));
}

#[test]
fn data_survives_a_cleared_workspace_and_missing_cells_are_na() {
    let Some(app) = app() else { return };
    let token = app.open(SCORES);
    let result = app.run(
        "rm(list = ls())\ncat(nrow(data), sum(is.na(data$`النوع`)), class(data$`النوع`))",
        Some(&token),
    );
    assert_eq!(text(&result), "6 1 character");
}

#[test]
fn spss_labels_reach_the_script() {
    let Some(app) = app() else { return };
    let out = Command::new(find_r().unwrap())
        .args([
            "--vanilla",
            "-e",
            "cat(system.file('files','electric.sav',package='foreign'))",
        ])
        .output()
        .unwrap();
    let path = String::from_utf8(out.stdout).unwrap();
    let token = app
        .service
        .open_dataset(&path, None, None, None)
        .unwrap()
        .token;
    let result = app.run(
        "cat(attr(data$FIRSTCHD, 'label'), names(attr(data$FIRSTCHD, 'labels'))[1], is.numeric(data$FIRSTCHD), sep = '; ')",
        Some(&token),
    );
    assert_eq!(text(&result), "FIRST CHD EVENT; NO CHD; TRUE");
}

#[test]
fn a_script_runs_without_a_file() {
    let Some(app) = app() else { return };
    let result = app.run("1 + 1", None);
    assert_eq!(text(&result), "[1] 2");
    assert_eq!(result.file_name, None);
}

#[test]
fn points_at_the_line_of_an_error() {
    let Some(app) = app() else { return };
    let error = |code: &str| {
        let result = app.run(code, None);
        assert_eq!(result.status, ScriptStatus::Error);
        match result.blocks.last().unwrap() {
            Block::Error {
                line,
                missing_library,
                text,
            } => (*line, missing_library.clone(), text.clone()),
            other => panic!("not an error: {other:?}"),
        }
    };
    let (line, _, message) = error("x <- 1\n\nstop('توقف')\nx");
    assert_eq!((line, message.as_str()), (Some(3), "توقف"));
    let (line, _, _) = error("x <- 1\ny <- (2\nz <- 3");
    assert_eq!(line, Some(3));
    let (line, missing, _) = error("library(noSuchLibrary)");
    assert_eq!((line, missing.as_deref()), (Some(1), Some("noSuchLibrary")));
    let (_, missing, _) = error("noSuchLibrary::f()");
    assert_eq!(missing.as_deref(), Some("noSuchLibrary"));
}

#[test]
fn separate_devices_keep_separate_plots() {
    let Some(app) = app() else { return };
    let result = app.run(
        "plot(1); dev.off()\nplot(2)\npar(mfrow = c(1, 2)); plot(3); plot(4)\n\
         png('mine.png'); plot(5); invisible(dev.off())\nquit()",
        None,
    );
    let plots = result
        .blocks
        .iter()
        .filter(|b| matches!(b, Block::Plot { .. }))
        .count();
    assert_eq!(plots, 3, "{:?}", text(&result));
    assert_eq!(result.files, ["mine.png"]);
    assert_eq!(result.status, ScriptStatus::Finished);
    assert!(!result.r_version.is_empty());
}

#[test]
fn saves_only_what_the_script_made() {
    let Some(app) = app() else { return };
    let result = app.run("write.csv(data.frame(a = 1), 'نتيجة.csv')", None);
    assert_eq!(result.files, ["نتيجة.csv"]);
    let dest = app.dir.path().join("copy.csv");
    let dest = dest.to_str().unwrap();
    app.service.save_script_file("نتيجة.csv", dest).unwrap();
    assert!(fs::read_to_string(dest).unwrap().contains("\"a\""));
    assert!(app.service.save_script_file("../script.R", dest).is_err());
}

/// A disk that fills up while a file is copied over an older one would destroy the older one.
#[test]
fn an_older_file_is_whole_until_the_new_one_is() {
    let Some(app) = app() else { return };
    app.run("cat('new', file = 'notes.txt')", None);
    let older = app.dir.path().join("notes.txt");
    fs::write(&older, "older").unwrap();
    // A second name for the same bytes on the disk shows whether they were written over.
    let same = app.dir.path().join("same.txt");
    fs::hard_link(&older, &same).unwrap();
    app.service
        .save_script_file("notes.txt", older.to_str().unwrap())
        .unwrap();
    assert_eq!(fs::read_to_string(&older).unwrap(), "new");
    assert_eq!(fs::read_to_string(&same).unwrap(), "older");
}

#[test]
fn stop_ends_r_and_what_it_started() {
    let Some(app) = app() else { return };
    let beat = app.dir.path().join("beat.txt");
    let beat_r = beat.to_str().unwrap().replace('\\', "/");
    let rscript = "file.path(R.home('bin'), 'Rscript')";
    let code = format!(
        "cat('started\\n')\n\
         writeLines(\"repeat {{ cat('x', file = '{beat_r}', append = TRUE); Sys.sleep(0.1) }}\", 'child.R')\n\
         system2({rscript}, c('--vanilla', 'child.R'), wait = FALSE)\nrepeat Sys.sleep(1)"
    );
    app.service.start_script(code, None).unwrap();
    let deadline = Instant::now() + Duration::from_secs(60);
    while !beat.exists() {
        assert!(Instant::now() < deadline, "the child did not start");
        std::thread::sleep(Duration::from_millis(50));
    }
    assert!(app.service.r_job().unwrap().output.contains("started"));
    let busy = app.service.start_script("1".into(), None).unwrap_err();
    assert!(matches!(busy, CoreError::Data { ref code, .. } if code == "r_busy"));

    app.service.stop_r_job();
    let Some(Outcome::Script(result)) = app.service.r_job().unwrap().outcome else {
        panic!("still running after stop");
    };
    assert_eq!(result.status, ScriptStatus::Stopped);
    assert_eq!(text(&result), "started");
    std::thread::sleep(Duration::from_millis(300));
    let size = fs::metadata(&beat).unwrap().len();
    std::thread::sleep(Duration::from_millis(700));
    assert_eq!(fs::metadata(&beat).unwrap().len(), size, "a child survived");
}

#[test]
fn endless_output_is_stopped() {
    let Some(app) = app() else { return };
    let result = app.run("line <- strrep('x', 1e5)\nrepeat cat(line, '\\n')", None);
    assert_eq!(result.status, ScriptStatus::TooMuchOutput);
    assert!(text(&result).chars().count() < 70_000);
}

/// A CRAN with two tiny libraries, `tsdemo` depending on `tsbase`, both at `version`.
fn write_source(root: &Path, version: &str) -> String {
    let make = root.join("make.R");
    fs::write(
        &make,
        r#"
args <- commandArgs(TRUE); root <- normalizePath(args[[1]], "/"); version <- args[[2]]
setwd(root)
windows <- .Platform$OS.type == "windows"
r <- file.path(R.home("bin"), "R")
out <- sub("^file:/+[^/]*/", "", utils::contrib.url("cran", if (windows) "win.binary" else "source"))
unlink("cran", recursive = TRUE); dir.create(out, recursive = TRUE)
dir.create("lib", showWarnings = FALSE)
for (p in c("tsbase", "tsdemo")) {
  dir.create(p, showWarnings = FALSE)
  dir.create(file.path(p, "R"), showWarnings = FALSE)
  writeLines(c(paste("Package:", p), paste("Version:", version), "Title: Demo", "Description: Demo.",
    "License: GPL-2", "Author: A", "Maintainer: A <a@example.org>", if (p == "tsdemo") "Imports: tsbase"), file.path(p, "DESCRIPTION"))
  writeLines("export(answer)", file.path(p, "NAMESPACE"))
  writeLines(if (p == "tsbase") "answer <- function() 42" else "answer <- function() tsbase::answer()", file.path(p, "R", "a.R"))
  Sys.setenv(R_LIBS = file.path(root, "lib"))
  if (windows) system2(r, c("CMD", "INSTALL", "--build", "--library=lib", p)) else system2(r, c("CMD", "build", p))
}
built <- list.files(".", if (windows) "[.]zip$" else "[.]tar[.]gz$")
built <- built[grepl(version, built, fixed = TRUE)]
file.copy(built, out)
tools::write_PACKAGES(out, type = if (windows) "win.binary" else "source")
"#,
    )
    .unwrap();
    let done = Command::new(find_r().unwrap())
        .args([make.to_str().unwrap(), root.to_str().unwrap(), version])
        .output()
        .unwrap();
    assert!(
        done.status.success(),
        "{}",
        String::from_utf8_lossy(&done.stderr)
    );
    let path = root.join("cran").display().to_string().replace('\\', "/");
    format!("file:///{}", path.trim_start_matches('/'))
}

#[test]
fn installs_uses_and_updates_libraries() {
    let Some(mut app) = app() else { return };
    let source = tempdir().unwrap();
    let changed = |outcome: Outcome| -> LibraryResult {
        match outcome {
            Outcome::Libraries(r) => r,
            other => panic!("not a library result: {other:?}"),
        }
    };
    app.service
        .set_library_sources(vec![write_source(source.path(), "1.0")]);

    let result = changed(app.libraries(LibraryAction::Install, &["tsdemo", "noSuchLibrary"]));
    assert_eq!(result.unknown, ["noSuchLibrary"]);
    assert_eq!(result.failed, [""; 0], "{}", result.log);
    assert_eq!(result.installed[0].name, "tsdemo");
    let own = |app: &App| -> Vec<String> {
        let all = app.service.list_libraries().unwrap();
        let own = all.iter().filter(|l| l.own);
        own.map(|l| format!("{} {}", l.name, l.version)).collect()
    };
    assert_eq!(own(&app), ["tsbase 1.0", "tsdemo 1.0"]);

    let result = app.run("library(tsdemo)\nanswer()", None);
    assert_eq!(text(&result), "[1] 42");
    assert!(result.libraries.contains(&"tsdemo 1.0".to_string()));

    let result = changed(app.libraries(LibraryAction::Update, &["tsdemo"]));
    assert!(result.installed.is_empty() && result.failed.is_empty());
    app.service
        .set_library_sources(vec![write_source(source.path(), "2.0")]);
    let result = changed(app.libraries(LibraryAction::Update, &["tsdemo"]));
    assert_eq!(result.installed.len(), 2, "{result:?}");
    assert_eq!(own(&app), ["tsbase 2.0", "tsdemo 2.0"]);
}

/// CRAN refuses a whole network for a while when many computers there ask at once: at first, or after it gave its list.
#[test]
fn a_copy_of_cran_gives_what_the_first_site_refuses() {
    let Some(mut app) = app() else { return };
    let folder = tempdir().unwrap();
    let whole = write_source(folder.path(), "1.0");
    let only_the_list = without(folder.path(), "only-the-list", &["tsbase", "tsdemo"]);
    // On Windows a library is unpacked although one that it needs was refused.
    let one_refused = without(folder.path(), "one-refused", &["tsbase"]);
    for first in ["http://127.0.0.1:9".into(), only_the_list, one_refused] {
        app.service
            .set_library_root(folder.path().join(format!("library-{}", first.len())));
        app.service
            .set_library_sources(vec![first.clone(), whole.clone()]);
        let Outcome::Libraries(result) = app.libraries(LibraryAction::Install, &["tsdemo"]) else {
            panic!("no libraries from the copy after {first}");
        };
        assert_eq!(result.failed, [""; 0], "{first}: {}", result.log);
        assert_eq!(result.installed[0].name, "tsdemo", "{first}");
        assert_eq!(text(&app.run("library(tsdemo)\nanswer()", None)), "[1] 42");
    }
}

/// The list of CRAN names libraries that only building one takes. The Windows installer brings none of those.
#[test]
fn a_library_that_works_is_not_called_failed_for_what_only_building_takes() {
    let Some(mut app) = app() else { return };
    let source = tempdir().unwrap();
    app.service
        .set_library_sources(vec![write_source(source.path(), "1.0")]);
    app.libraries(LibraryAction::Install, &["tsbase"]);
    for file in files_below(&source.path().join("cran")) {
        match file.file_name().unwrap().to_str().unwrap() {
            "PACKAGES" => {
                let list = fs::read_to_string(&file).unwrap();
                let list =
                    list.replace("Package: tsbase\n", "Package: tsbase\nLinkingTo: tsbuild\n");
                assert!(list.contains("LinkingTo"));
                let list = format!("{}\n\nPackage: tsbuild\nVersion: 1.0\n", list.trim_end());
                fs::write(&file, list).unwrap();
            }
            name if name.starts_with("PACKAGES") => fs::remove_file(&file).unwrap(),
            _ => {}
        }
    }
    let Outcome::Libraries(result) = app.libraries(LibraryAction::Install, &["tsdemo"]) else {
        panic!("no answer");
    };
    assert_eq!(result.failed, [""; 0], "{}", result.log);
    assert_eq!(result.installed[0].name, "tsdemo");
}

/// A copy can be behind the first site.
#[test]
fn an_older_copy_of_cran_never_replaces_a_newer_library() {
    let Some(mut app) = app() else { return };
    let [new, newest, old] = [(); 3].map(|()| tempdir().unwrap());
    app.service
        .set_library_sources(vec![write_source(new.path(), "1.5")]);
    app.libraries(LibraryAction::Install, &["tsdemo"]);
    write_source(newest.path(), "2.0");
    let refuses = without(newest.path(), "only-the-list", &["tsbase", "tsdemo"]);
    app.service
        .set_library_sources(vec![refuses, write_source(old.path(), "1.0")]);
    for action in [LibraryAction::Update, LibraryAction::Install] {
        let Outcome::Libraries(result) = app.libraries(action, &["tsdemo"]) else {
            panic!("no answer");
        };
        assert!(result.installed.is_empty(), "{result:?}");
        assert!(result.failed.contains(&"tsdemo".to_string()));
        let all = app.service.list_libraries().unwrap();
        let mut own = all.iter().filter(|l| l.own).peekable();
        assert!(own.peek().is_some() && own.all(|l| l.version == "1.5"));
    }
}

/// The CRAN in `root` once more as `name`, with its whole list, but without the files of some libraries.
fn without(root: &Path, name: &str, refused: &[&str]) -> String {
    let cran = root.join("cran");
    for file in files_below(&cran) {
        let of = file.file_name().unwrap().to_string_lossy().into_owned();
        if !refused.iter().any(|r| of.starts_with(r)) {
            let to = root.join(name).join(file.strip_prefix(&cran).unwrap());
            fs::create_dir_all(to.parent().unwrap()).unwrap();
            fs::copy(&file, to).unwrap();
        }
    }
    let path = root.join(name).display().to_string().replace('\\', "/");
    format!("file:///{}", path.trim_start_matches('/'))
}

fn files_below(folder: &Path) -> Vec<std::path::PathBuf> {
    let paths = fs::read_dir(folder).unwrap().map(|e| e.unwrap().path());
    paths
        .flat_map(|p| if p.is_dir() { files_below(&p) } else { vec![p] })
        .collect()
}

#[test]
fn says_when_there_is_no_connection_and_refuses_odd_names() {
    let Some(mut app) = app() else { return };
    app.service.set_library_sources(vec![
        "http://127.0.0.1:9".into(),
        "http://127.0.0.1:10".into(),
    ]);
    let outcome = app.libraries(LibraryAction::Install, &["psych"]);
    assert!(matches!(outcome, Outcome::Failed(ref e) if e.contains("no_connection")));
    for name in ["", "../x", "a b", "x');system('y", "-l"] {
        let refused = app
            .service
            .start_library_job(LibraryAction::Install, vec![name.into()]);
        assert!(refused.is_err(), "{name}");
    }
}

#[test]
fn one_library_folder_for_each_r_version() {
    let name = |v| library_folder_name(v);
    assert_eq!(
        name("Rscript (R) version 4.6.2 (2026-10-31)").as_deref(),
        Some("4.6")
    );
    assert_eq!(name("unknown"), None);
}

#[test]
fn opens_and_saves_script_files() {
    let dir = tempdir().unwrap();
    let app = AppService::open_in_memory(None).unwrap();
    let path = dir.path().join("سكريبت.R");
    let path = path.to_str().unwrap();
    app.write_script_file(path, "x <- 'أ'\n").unwrap();
    assert_eq!(app.read_script_file(path).unwrap(), "x <- 'أ'\n");
    let (old, _, _) = encoding_rs::WINDOWS_1256.encode("# تعليق\r\n1");
    fs::write(path, old).unwrap();
    assert_eq!(app.read_script_file(path).unwrap(), "# تعليق\n1");
    let other = dir.path().join("a.docx");
    assert!(app.write_script_file(other.to_str().unwrap(), "1").is_err());
    assert!(app.read_script_file(other.to_str().unwrap()).is_err());
}

#[test]
fn a_script_can_use_the_numbers_and_scores_of_a_prepared_questionnaire() {
    let Some(app) = app() else { return };
    let token = app.open("س1,س2,س3\nنعم,نعم,1\nلا,نعم,4\nلا,لا,5\n");
    let preparation = serde_json::from_value(serde_json::json!({
        "codings": [{ "columns": ["V1", "V2"], "answers": [{ "text": "نعم", "value": 5 }, { "text": "لا", "value": 1 }] }],
        "axes": [{ "key": "S1", "name": "الرضا", "items": ["C1", "C2", "V3"], "reversed": ["V3"], "min": 1, "max": 5, "minAnswered": 1.0 }],
        "words": { "coded": "رقم", "reversed": "معكوسة" },
    }))
    .unwrap();
    let prepared = app.service.prepare_dataset(&token, &preparation).unwrap();
    let result = app.run(
        "cat(names(data), sep = '|')\ncat('\\n')\ncat(round(data$`الرضا`, 2), data$`س3 (معكوسة)`)",
        Some(&prepared.token),
    );
    assert_eq!(result.status, ScriptStatus::Finished, "{result:?}");
    // Scores: (5+5+5)/3, (1+5+2)/3 and (1+1+1)/3.
    assert_eq!(
        text(&result),
        "س1|س2|س3|س1 (رقم)|س2 (رقم)|س3 (معكوسة)|الرضا\n5 2.67 1 5 2 1"
    );
}

/// A folder that looks like the R that the Windows installer brings. `script` is its Rscript.
#[cfg(unix)]
fn r_of_the_app(dir: &Path, script: &str) -> PathBuf {
    use std::os::unix::fs::PermissionsExt;
    let home = dir.join("r-runtime");
    let rscript = home.join("bin").join("Rscript");
    fs::create_dir_all(home.join("bin")).unwrap();
    fs::write(&rscript, format!("#!/bin/sh\n{script}\n")).unwrap();
    fs::set_permissions(&rscript, fs::Permissions::from_mode(0o755)).unwrap();
    home
}

#[cfg(unix)]
#[test]
fn the_r_of_the_app_is_used_unless_the_person_chose_another() {
    let Some(mut app) = app() else { return };
    let real = find_r().unwrap();
    let start = format!("exec '{}' \"$@\"", real.display());
    let home = r_of_the_app(app.dir.path(), &start);
    let place = |service: &AppService| service.get_runtime_snapshot(None).rscript_path.unwrap();
    let own = home.join("bin").join("Rscript").display().to_string();
    let theirs = real.display().to_string();

    // A copy that is not there changes nothing.
    app.service.set_own_r(app.dir.path().join("absent"));
    assert_eq!(place(&app.service), theirs);

    app.service.set_own_r(home.clone());
    let found = app.service.get_runtime_snapshot(None);
    assert!(found.r_available);
    assert_eq!(found.rscript_path.unwrap(), own);
    // The list says which libraries came with the app. `stats` is in every R.
    let all = app.service.list_libraries().unwrap();
    let stats = all.iter().find(|l| l.name == "stats").unwrap();
    assert!(!stats.with_app);
    let library = home.join("library").join("stats");
    fs::create_dir_all(&library).unwrap();
    let description = format!("Package: stats\nVersion: {}\n", stats.version);
    fs::write(library.join("DESCRIPTION"), description).unwrap();
    let all = app.service.list_libraries().unwrap();
    let with_app: Vec<&str> = (all.iter().filter(|l| l.with_app))
        .map(|l| l.name.as_str())
        .collect();
    assert_eq!(with_app, ["stats"]);

    app.service.set_rscript_path(Some(theirs.clone())).unwrap();
    assert_eq!(place(&app.service), theirs);
    assert!(!app.service.list_libraries().unwrap()[0].with_app);
    app.service.set_rscript_path(None).unwrap();
    assert_eq!(place(&app.service), own);
}

#[cfg(unix)]
#[test]
fn another_r_helps_when_the_r_of_the_app_does_not_start() {
    let Some(mut app) = app() else { return };
    let theirs = find_r().unwrap().display().to_string();
    let home = r_of_the_app(app.dir.path(), "exit 1");
    app.service.set_own_r(home);
    let found = app.service.get_runtime_snapshot(None);
    assert!(found.r_available, "{}", found.detection_note);
    assert_eq!(found.rscript_path.unwrap(), theirs);
    // Everything that starts R goes to the one that works.
    assert!(text(&app.run("cat(1 + 1)", None)).contains('2'));

    // Looking again asks the R of the app first: it may have been put back.
    let start = format!("exec '{theirs}' \"$@\"");
    let mended = r_of_the_app(app.dir.path(), &start);
    let found = app.service.set_rscript_path(None).unwrap();
    assert!(found
        .rscript_path
        .unwrap()
        .starts_with(mended.to_str().unwrap()));
}
