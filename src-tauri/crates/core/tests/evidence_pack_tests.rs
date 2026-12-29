//! The ZIP of a pack of evidence: safe names, checksums that find a changed letter, the same bytes
//! each time, and a script that runs all the others with R alone.

use std::io::{Cursor, Read};
use std::path::Path;
use std::process::Command;
use thesis_studio_core::evidence_pack::{pack, save, PackFile, MANIFEST, RUN_ALL};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::security::sha256_bytes;

fn file(name: &str, text: &str) -> PackFile {
    PackFile {
        name: name.into(),
        text: text.into(),
    }
}

fn unpack(zip: &[u8], to: &Path) {
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).unwrap();
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).unwrap();
        let path = to.join(&*entry.name().unwrap());
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut bytes = vec![];
        entry.read_to_end(&mut bytes).unwrap();
        std::fs::write(path, bytes).unwrap();
    }
}

/// The files that are not as the list of checksums says.
fn changed(folder: &Path) -> Vec<String> {
    let list = std::fs::read_to_string(folder.join(MANIFEST)).unwrap();
    (list.lines())
        .filter_map(|l| l.split_once("  "))
        .filter(|(sum, name)| sha256_bytes(&std::fs::read(folder.join(name)).unwrap()) != *sum)
        .map(|(_, name)| name.to_string())
        .collect()
}

#[test]
fn a_name_that_could_leave_the_folder_is_refused() {
    for name in [
        "../a.csv",
        "/etc/a",
        "C:/a.csv",
        "a\\b.csv",
        "results/../../a",
        "نتيجة.csv",
        "a//b",
        "",
        RUN_ALL,
        MANIFEST,
    ] {
        assert!(pack(&[file(name, "")], "en").is_err(), "{name}");
    }
    assert!(pack(&[file("a.csv", "1"), file("a.csv", "2")], "en").is_err());
}

#[test]
fn the_same_files_give_the_same_bytes_and_a_changed_letter_is_found() {
    let files = [
        file("README.html", "<p>نص</p>"),
        file("results/01/tables.csv", "a,b\n1,2\n"),
    ];
    let folder = tempfile::tempdir().unwrap();
    let dest = folder.path().join("pack.zip");
    save(&dest, &files, "ar").unwrap();
    let zip = std::fs::read(&dest).unwrap();
    assert_eq!(zip, pack(&files, "ar").unwrap());
    let to = folder.path().join("open");
    unpack(&zip, &to);
    let list = std::fs::read_to_string(to.join(MANIFEST)).unwrap();
    assert_eq!(list.lines().count(), 3, "every file but the list itself");
    assert!(changed(&to).is_empty());
    std::fs::write(to.join("results/01/tables.csv"), "a,b\n1,3\n").unwrap();
    assert_eq!(changed(&to), ["results/01/tables.csv"]);
}

const SCRIPT: &str = r#"file <- read.csv("data.csv")
tables <- list(m = data.frame(mean = mean(file$x)))
app <- read.csv(text = "table,row,column,value
m,1,mean,2
", colClasses = c("character", "integer", "character", "numeric"))
app$same <- abs(tables$m$mean - app$value) < 1e-9
"#;

#[test]
fn one_script_runs_all_the_others_without_the_app() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    let data = "x\n1\n3\n";
    let index = format!(
        // With the mark at the start that Excel needs for Arabic.
        "\u{feff}result,numbers,sha256,title\n01,1,{},متوسط\n02,0,,\n",
        sha256_bytes(data.as_bytes())
    );
    let mut files = vec![
        file("results.csv", &index),
        file("results/01/code.R", SCRIPT),
    ];
    let run = |files: &[PackFile], spoil: Option<(&str, &str)>| {
        let folder = tempfile::tempdir().unwrap();
        // A space in the name of the folder, as many have.
        let to = folder.path().join("a pack");
        unpack(&pack(files, "en").unwrap(), &to);
        if let Some((name, text)) = spoil {
            std::fs::write(to.join(name), text).unwrap();
        }
        let done = (Command::new(&rscript)
            .arg("--vanilla")
            .arg(to.join(RUN_ALL)))
        .output()
        .unwrap();
        let said = String::from_utf8_lossy(&done.stdout) + String::from_utf8_lossy(&done.stderr);
        (done.status.code().unwrap(), said.into_owned())
    };
    let (status, said) = run(&files, None);
    assert_eq!(status, 2, "{said}");
    assert!(said.contains("without the answers of people"), "{said}");

    files.push(file("results/01/data.csv", data));
    let (status, said) = run(&files, None);
    assert_eq!(status, 0, "{said}");
    assert!(said.contains("All the numbers are the same: 1"), "{said}");

    let (status, said) = run(&files, Some(("results/01/data.csv", "x\n1\n5\n")));
    assert_eq!(status, 1, "{said}");
    assert!(said.contains("Changed file: results/01/data.csv"), "{said}");
    assert!(
        said.contains("not the one it was calculated from"),
        "{said}"
    );

    let none = "result,numbers,sha256\n01,0,\n";
    let (status, said) = run(&[file("results.csv", none)], None);
    assert_eq!(status, 2, "{said}");
    assert!(said.contains("no code for any result"), "{said}");

    // Another number of the app, in a pack that is whole.
    let wrong = SCRIPT.replace("m,1,mean,2", "m,1,mean,2.5");
    let mut other = files.clone();
    other[1] = file("results/01/code.R", &wrong);
    let (status, said) = run(&other, None);
    assert_eq!(status, 1, "{said}");
    assert!(said.contains("0 of 1 numbers are the same"), "{said}");
}

/// What a reviewer finds in an empty place: a missing or altered input is named, and only code that the app wrote is run.
#[test]
fn a_missing_or_altered_input_is_named_and_altered_code_never_runs() {
    let Some(rscript) = find_rscript_executable(None) else {
        return;
    };
    let data = "x\n1\n3\n";
    let sum = sha256_bytes(data.as_bytes());
    let files = [
        file(
            "results.csv",
            &format!("result,numbers,sha256\n01,1,{sum}\n02,1,{sum}\n"),
        ),
        file("results/01/code.R", SCRIPT),
        file("results/01/data.csv", data),
        file("results/02/code.R", SCRIPT),
        file("results/02/data.csv", data),
    ];
    let run = |files: &[PackFile], locale: &str, spoil: &dyn Fn(&Path)| {
        let folder = tempfile::tempdir().unwrap();
        let to = folder.path().join("pack");
        unpack(&pack(files, locale).unwrap(), &to);
        spoil(&to);
        let done = (Command::new(&rscript)
            .arg("--vanilla")
            .arg(to.join(RUN_ALL)))
        .output()
        .unwrap();
        let said = String::from_utf8_lossy(&done.stdout) + String::from_utf8_lossy(&done.stderr);
        // Every altered script of this test leaves this trace when it runs.
        assert!(!folder.path().join("trace").exists(), "{said}");
        (done.status.code().unwrap(), said.into_owned())
    };
    let gone = |name: &'static str| move |to: &Path| std::fs::remove_file(to.join(name)).unwrap();
    let trace = format!("file.create(\"../../../trace\")\n{SCRIPT}");
    let spoiled = |to: &Path| std::fs::write(to.join("results/01/code.R"), &trace).unwrap();

    // The other result still runs, and the whole is no success.
    let (status, said) = run(&files, "en", &spoiled);
    assert_eq!(status, 1, "{said}");
    assert!(said.contains("Changed file: results/01/code.R"), "{said}");
    assert!(
        said.contains("not run, because its code is missing or was changed: results/01/code.R"),
        "{said}"
    );
    assert!(said.contains("Result 02: 1 of 1"), "{said}");

    for (name, says) in [
        ("results/01/code.R", "was changed: results/01/code.R"),
        ("results/01/data.csv", "not here: results/01/data.csv"),
        ("results.csv", "so no script was run"),
        (MANIFEST, "so no script was run"),
    ] {
        let (status, said) = run(&files, "en", &gone(name));
        assert_eq!(status, 1, "{name}: {said}");
        assert!(said.contains(&format!("Missing file: {name}")), "{said}");
        assert!(said.contains(says), "{name}: {said}");
        assert!(!said.contains("Error"), "{name}: {said}");
    }
    // A list that was cut or damaged is no list.
    let cut = |to: &Path| {
        let list = std::fs::read_to_string(to.join(MANIFEST)).unwrap();
        let lines: Vec<&str> = list.lines().collect();
        std::fs::write(to.join(MANIFEST), lines[..lines.len() - 1].join("\n")).unwrap();
    };
    let garbled = |to: &Path| std::fs::write(to.join(MANIFEST), b"\xe9\xff\n").unwrap();
    let emptied = |to: &Path| std::fs::write(to.join(MANIFEST), "").unwrap();
    for (how, spoil) in [
        ("cut", &cut as &dyn Fn(&Path)),
        ("garbled", &garbled),
        ("emptied", &emptied),
    ] {
        let (status, said) = run(&files, "en", spoil);
        assert_eq!(status, 1, "{how}: {said}");
        assert!(
            said.contains(&format!("Damaged file: {MANIFEST}")),
            "{said}"
        );
        assert!(
            !said.contains("Result 0") && !said.contains("Error"),
            "{how}: {said}"
        );
    }
    // The numbers of an earlier run do not stay.
    run(&files, "en", &|to| {
        std::fs::create_dir(to.join("again")).unwrap();
        std::fs::write(to.join("again/01.csv"), "old").unwrap();
        std::fs::write(to.join("again/2024.csv"), "mine").unwrap();
        spoiled(to);
        Command::new(&rscript)
            .arg("--vanilla")
            .arg(to.join(RUN_ALL))
            .output()
            .unwrap();
        assert!(!to.join("again/01.csv").exists() && to.join("again/02.csv").exists());
        // What a person keeps there does.
        assert!(to.join("again/2024.csv").exists());
    });
    // A file that the list does not know, where the app writes its own.
    let (status, said) = run(&files, "en", &|to| {
        std::fs::create_dir_all(to.join("codebook")).unwrap();
        std::fs::write(to.join("codebook/7.csv"), "x").unwrap();
    });
    assert_eq!(status, 1, "{said}");
    assert!(
        said.contains("Not a file of the pack: codebook/7.csv"),
        "{said}"
    );
    assert!(
        said.contains("But the files of the pack are not as the app saved them"),
        "{said}"
    );
    // Without the list, an altered script could not be told from the one of the app.
    let (status, said) = run(&files, "en", &|to| {
        spoiled(to);
        gone(MANIFEST)(to);
    });
    assert_eq!(status, 1, "{said}");
    // A list of results that points at other code.
    let (status, said) = run(&files, "en", &|to| {
        std::fs::write(to.join("code.R"), &trace).unwrap();
        std::fs::write(to.join("results.csv"), "result,numbers,sha256\n..,1,\n").unwrap();
    });
    assert_eq!(status, 1, "{said}");
    assert!(said.contains("Changed file: results.csv"), "{said}");
    assert!(said.contains("Not a file of the pack: code.R"), "{said}");
    // All the answers were taken out of a pack that had them.
    let (status, said) = run(&files, "en", &|to| {
        gone("results/01/data.csv")(to);
        gone("results/02/data.csv")(to);
    });
    assert_eq!(status, 1, "{said}");
    assert!(!said.contains("without the answers of people"), "{said}");
    assert!(said.contains("not here: results/02/data.csv"), "{said}");

    // A pack without the answers says exactly which files it needs, in both languages.
    let bare = [files[0].clone(), files[1].clone(), files[3].clone()];
    for locale in ["en", "ar"] {
        let (status, said) = run(&bare, locale, &|_| {});
        assert_eq!(status, 2, "{said}");
        for id in ["01", "02"] {
            assert!(
                said.contains(&format!("results/{id}/data.csv  {sum}")),
                "{said}"
            );
        }
    }
    // The right answers, put where the page says.
    let (status, said) = run(&bare, "en", &|to| {
        for id in ["01", "02"] {
            std::fs::write(to.join(format!("results/{id}/data.csv")), data).unwrap();
        }
    });
    assert_eq!(status, 0, "{said}");
    assert!(said.contains("Answers added to the pack: results/01/data.csv"));
    assert!(!said.contains("Not a file of the pack"), "{said}");

    // Where no sum can be made, nothing runs. A newer R makes them itself.
    let folder = tempfile::tempdir().unwrap();
    unpack(&pack(&files, "en").unwrap(), folder.path());
    let script = std::fs::read_to_string(folder.path().join(RUN_ALL)).unwrap();
    let blind = script.replace(
        "asked <- commandArgs(TRUE)",
        "sha256 <- function(files) NULL\nasked <- commandArgs(TRUE)",
    );
    assert_ne!(script, blind);
    std::fs::write(folder.path().join(RUN_ALL), blind).unwrap();
    let done = (Command::new(&rscript).arg("--vanilla"))
        .arg(folder.path().join(RUN_ALL))
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&done.stdout);
    assert_eq!(done.status.code(), Some(2), "{said}");
    assert!(
        said.contains("has no tool for SHA-256 sums") && !said.contains("Result 0"),
        "{said}"
    );
}
