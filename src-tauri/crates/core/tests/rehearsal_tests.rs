//! `scripts/rehearsal/accept.R` on a small pack of invented numbers: each planted fault is caught, the
//! good line beside it passes, and nothing of the study is printed. The folder has a space and Arabic
//! letters in its name, as a researcher's own folder can. The commands run in it with plain names, because
//! Arabic names do not arrive reliably as arguments on every Windows.

use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use thesis_studio_core::evidence_pack::{pack, PackFile, MANIFEST};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::security::sha256_bytes;

const HEAD: [&str; 16] = [
    "id",
    "label",
    "cover",
    "analysis",
    "title",
    "settings",
    "table",
    "row",
    "column",
    "expected",
    "tolerance",
    "source",
    "claim",
    "kind",
    "target",
    "seen",
];
/// The columns that every file of expected numbers has; the others can be left out.
const NEEDED: usize = 13;

const TITLE: &str = "Invented climate study";
const RIGHT: &str = "people=186;request.method=pearson;request.group=mother";
const SCRIPT_RIGHT: &str = "people=186;clusters=12;draws=9999;seed=1";
const CSV: &str = "draws of the script.csv";
const DRAWS: &str =
    "effect,estimate,people,clusters,draws,seed\nbetween,0.2137,186,12,9999,1\nwithin,0.0519,186,12,9999,1\n";

#[derive(Clone)]
struct Line(Vec<String>);

impl Line {
    fn set(mut self, column: &str, value: &str) -> Line {
        self.0[HEAD.iter().position(|h| *h == column).unwrap()] = value.into();
        self
    }
}

fn line(id: &str, values: &[(&str, &str)]) -> Line {
    let empty = Line(vec![String::new(); HEAD.len()])
        .set("id", id)
        .set("label", "confirmatory");
    values.iter().fold(empty, |l, (k, v)| l.set(k, v))
}

/// A number of the app, agreed as the app has it.
fn app(id: &str, row: &str, column: &str, expected: &str) -> Line {
    line(
        id,
        &[
            ("cover", "app"),
            ("analysis", "correlation"),
            ("title", TITLE),
            ("settings", RIGHT),
            ("row", row),
            ("column", column),
            ("expected", expected),
            ("tolerance", "0.0005"),
            ("source", "invented output"),
        ],
    )
}

fn script(id: &str) -> Line {
    line(
        id,
        &[
            ("cover", "script"),
            ("title", CSV),
            ("settings", SCRIPT_RIGHT),
            ("row", "between"),
            ("column", "estimate"),
            ("expected", "0.2137"),
            ("tolerance", "0.00005"),
            ("source", "invented output"),
        ],
    )
}

/// The line without which nothing is accepted: a person has held the preparation against the plan.
fn prepared() -> Line {
    line(
        "prepared",
        &[
            // Counted apart from the lines of the tests.
            ("label", "supplementary"),
            ("cover", "person"),
            ("source", "codebook held against the plan"),
            ("kind", "workflow"),
            ("target", "Preparation"),
            ("seen", "yes"),
        ],
    )
}

fn file(name: &str, text: &str) -> PackFile {
    PackFile {
        name: name.into(),
        text: text.into(),
    }
}

fn files() -> Vec<PackFile> {
    // Three invented rows. The code of the pack reads them again, so a clean R gives the same numbers.
    let data = "b,p\n0.412,0.048\n0.418,0.2\n-0.004,0.9\n";
    let numbers: Vec<(usize, &str, &str)> = (data.lines().skip(1).enumerate())
        .flat_map(|(i, l)| {
            let (b, p) = l.split_once(',').unwrap();
            [(i + 1, "b", b), (i + 1, "p", p)]
        })
        .collect();
    let rows = ["climate", "trust", "leader"];
    let mut tables = String::from("title,row_key,row,column_key,column,number\n");
    let mut code = String::from(
        "tables <- list(m = read.csv(\"data.csv\"))\napp <- read.csv(text = \"table,row,column,value\n",
    );
    for (row, column, value) in &numbers {
        tables += &format!(
            "Coefficients,{0},{0},{column},{column},{value}\n",
            rows[row - 1]
        );
        code += &format!("m,{row},{column},{value}\n");
    }
    code += "\", colClasses = c(\"character\", \"integer\", \"character\", \"numeric\"))\n\
        app$same <- abs(mapply(function(r, c) tables$m[r, c], app$row, app$column) - app$value) < 1e-9\n";
    let index = format!(
        "\u{feff}result,numbers,sha256,analysis,title,people,codebook,plan,evidence,old\n01,{},{},correlation,{TITLE},186,,planned,,\n",
        numbers.len(),
        sha256_bytes(data.as_bytes())
    );
    vec![
        file("results.csv", &index),
        file("results/01/code.R", &code),
        file("results/01/data.csv", data),
        file("results/01/tables.csv", &tables),
        file(
            "results/01/settings.json",
            "{\n \"analysis\": \"correlation\",\n \"request\": {\n  \"method\": \"pearson\",\n  \"group\": \"mother\"\n }\n}\n",
        ),
    ]
}

/// As the researcher does: the scripts are copied into the folder of the study.
fn copy_scripts(folder: &Path) {
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scripts/rehearsal");
    for script in ["accept.R", "blank.R"] {
        std::fs::copy(from.join(script), folder.join(script)).unwrap();
    }
}

struct Study {
    rscript: PathBuf,
    _temporary: tempfile::TempDir,
    folder: PathBuf,
}

struct Came {
    status: i32,
    said: String,
    states: Vec<String>,
}

impl Study {
    fn new(rscript: PathBuf) -> Study {
        let temporary = tempfile::tempdir().unwrap();
        let folder = temporary.path().join("حزمة الدراسة a pack");
        let zip = pack(&files(), "en").unwrap();
        let mut archive = zip::ZipArchive::new(Cursor::new(zip)).unwrap();
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).unwrap();
            let path = folder.join("pack").join(&*entry.name().unwrap());
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            let mut bytes = vec![];
            entry.read_to_end(&mut bytes).unwrap();
            std::fs::write(path, bytes).unwrap();
        }
        std::fs::write(folder.join(CSV), DRAWS).unwrap();
        let mut thesis =
            zip::ZipWriter::new(std::fs::File::create(folder.join("thesis.docx")).unwrap());
        thesis
            .start_file(
                "word/document.xml",
                zip::write::SimpleFileOptions::default(),
            )
            .unwrap();
        thesis
            .write_all(b"<w:document><w:body><w:p><w:r><w:t>Climate, B = 0.412, p &lt; .05.</w:t></w:r></w:p></w:body></w:document>")
            .unwrap();
        thesis.finish().unwrap();
        copy_scripts(&folder);
        Study {
            rscript,
            _temporary: temporary,
            folder,
        }
    }

    /// The command on these lines, with the first `columns` columns of the file.
    fn run_with(&self, lines: &[Line], columns: usize, more: &[String]) -> Came {
        let quoted = |values: &mut dyn Iterator<Item = &str>| {
            values
                .map(|v| format!("\"{v}\""))
                .collect::<Vec<_>>()
                .join(",")
        };
        let mut text = quoted(&mut HEAD.into_iter().take(columns)) + "\n";
        // A file without the columns of a kind cannot have it.
        let seen_to = (columns == HEAD.len()).then(prepared);
        for l in lines.iter().chain(&seen_to) {
            text += &(quoted(&mut l.0.iter().take(columns).map(String::as_str)) + "\n");
        }
        let expected = self.folder.join("expected.csv");
        std::fs::write(&expected, text).unwrap();
        let details = self.folder.join("details.csv");
        let _ = std::fs::remove_file(&details);
        // In the folder, with plain names: the folder itself has Arabic letters, the arguments do not.
        let done = Command::new(&self.rscript)
            .args([
                "--vanilla",
                "accept.R",
                "pack",
                "expected.csv",
                "thesis.docx",
                "--details=details.csv",
            ])
            .args(more)
            .current_dir(&self.folder)
            .output()
            .unwrap();
        let said = String::from_utf8_lossy(&done.stdout).replace("\r\n", "\n");
        let errors = String::from_utf8_lossy(&done.stderr);
        assert!(errors.is_empty(), "{said}{errors}");
        // Counts and fingerprints only: no number, name, target or path of the study.
        for secret in [
            "0.412",
            "0.418",
            "0.2137",
            "0.048",
            "B =",
            TITLE,
            "climate",
            "trust",
            "between",
            "draws",
            "mother",
            "pearson",
            "Table 4",
            "Figure 4",
            "invented",
            "h-1",
            "الدراسة",
            "a pack",
        ] {
            assert!(!said.contains(secret), "{secret} is printed: {said}");
        }
        // No field of these tests holds a comma, so a line splits at each one. The state is the one before the last.
        let states = std::fs::read_to_string(details)
            .map(|text| {
                (text.lines().skip(1))
                    .filter(|l| !l.starts_with("\"prepared\""))
                    .map(|l| {
                        let fields: Vec<&str> = l.split(',').collect();
                        fields[fields.len() - 2].trim_matches('"').to_string()
                    })
                    .collect()
            })
            .unwrap_or_default();
        Came {
            status: done.status.code().unwrap(),
            said,
            states,
        }
    }

    fn run(&self, lines: &[Line]) -> Came {
        self.run_with(lines, HEAD.len(), &[])
    }

    /// Each line beside what has to come of it.
    fn check(&self, cases: &[(Line, &str)], status: i32) -> String {
        let lines: Vec<Line> = cases.iter().map(|(l, _)| l.clone()).collect();
        let came = self.run(&lines);
        assert_eq!(came.states.len(), cases.len(), "{}", came.said);
        for ((l, state), found) in cases.iter().zip(&came.states) {
            assert_eq!(found, state, "line {:?}: {}", l.0, came.said);
        }
        assert_eq!(came.status, status, "{}", came.said);
        came.said
    }
}

fn study() -> Option<Study> {
    let Some(rscript) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        return None;
    };
    Some(Study::new(rscript))
}

#[test]
fn right_lines_pass_and_each_planted_fault_is_caught() {
    let Some(study) = study() else {
        return;
    };
    let good = [
        app("h-1", "climate", "b", "0.412").set("claim", "B = 0.412"),
        app("h-2", "climate", "p", "0.048").set("claim", "p < .05"),
        app("h-3", "trust", "b", "0.418"),
        script("h-4"),
    ];
    let said = study.check(
        &[
            (good[0].clone(), "PASS"),
            (good[1].clone(), "PASS"),
            (good[2].clone(), "PASS"),
            (good[3].clone(), "PASS (R SCRIPT)"),
        ],
        0,
    );
    assert!(said.contains("has code for is the same"), "{said}");
    assert!(said.contains("\nACCEPTED"), "{said}");
    assert!(
        said.contains("By a script, confirmatory: PASS (R SCRIPT) 1"),
        "{said}"
    );
    assert!(!said.contains("Targets, table"), "{said}");
    // A file without the optional columns compares the same, and cannot have the line of the preparation.
    let plain = study.run_with(&good, NEEDED, &[]);
    assert_eq!(plain.status, 2, "{}", plain.said);
    assert!(
        plain.said.contains("In the app, confirmatory: PASS 3"),
        "{}",
        plain.said
    );
    assert!(
        plain.said.contains("how the data were read and prepared"),
        "{}",
        plain.said
    );

    let settings = |s: &str| app("x", "climate", "b", "0.412").set("settings", s);
    study.check(
        &[
            // The wrong sample, method and group or role.
            (settings(&RIGHT.replace("186", "185")), "OTHER SETTINGS"),
            (
                settings(&RIGHT.replace("pearson", "spearman")).set("id", "x2"),
                "OTHER SETTINGS",
            ),
            (
                settings(&RIGHT.replace("mother", "father")).set("id", "x3"),
                "OTHER SETTINGS",
            ),
            // The number of one variable asked of another row, close to it.
            (app("x4", "trust", "b", "0.412"), "DIFFERS"),
            // The other direction, and an altered value.
            (app("x5", "climate", "b", "-0.412"), "DIFFERS"),
            (app("x6", "climate", "b", "0.414"), "DIFFERS"),
            // A target that the app does not have.
            (app("x7", "salary", "b", "0.412"), "NOT FOUND"),
            (
                app("x8", "climate", "b", "0.412").set("title", "No such result"),
                "NOT FOUND",
            ),
            // Nothing says whose number it is, so it is not passed over, and a wrong one stays wrong.
            (settings("").set("id", "x9"), "SETTINGS NOT CHECKED"),
            (
                settings("request.method=pearson").set("id", "x10"),
                "SETTINGS NOT CHECKED",
            ),
            (
                settings("").set("id", "x11").set("expected", "0.5"),
                "DIFFERS",
            ),
        ],
        1,
    );

    let script = |id: &str, s: &str| script(id).set("settings", s);
    let print = sha256_bytes(DRAWS.as_bytes()).to_uppercase();
    let fingerprinted = script("s-1", &format!("{SCRIPT_RIGHT};file.sha256={print}"));
    study.check(&[(fingerprinted.clone(), "PASS (R SCRIPT)")], 0);
    study.check(
        &[
            (
                script("s-2", &SCRIPT_RIGHT.replace("186", "185")),
                "OTHER SETTINGS",
            ),
            (
                script("s-3", &SCRIPT_RIGHT.replace("seed=1", "seed=2")),
                "OTHER SETTINGS",
            ),
            (script("s-4", "people=186;blocks=12"), "OTHER SETTINGS"),
            (script("s-5", "clusters=12;seed=1"), "SETTINGS NOT CHECKED"),
            (script("s-6", ""), "SETTINGS NOT CHECKED"),
            (
                script("s-7", SCRIPT_RIGHT).set("row", "nobody"),
                "NOT FOUND",
            ),
        ],
        1,
    );
    // The file of the script was written again, with another number for another row.
    std::fs::write(study.folder.join(CSV), DRAWS.replace("0.0519", "0.0520")).unwrap();
    study.check(&[(fingerprinted, "OTHER SETTINGS")], 1);
    std::fs::write(
        study.folder.join(CSV),
        DRAWS.to_string() + "between,0.2137,186,12,9999,1\n",
    )
    .unwrap();
    study.check(&[(script("s-8", SCRIPT_RIGHT), "AMBIGUOUS")], 1);
    std::fs::write(study.folder.join(CSV), DRAWS).unwrap();

    let twice = study.run(&[good[0].clone(), good[0].clone()]);
    assert_eq!(twice.status, 1);
    assert!(twice.said.contains("an id of its own"), "{}", twice.said);

    // The expected numbers were changed after they were agreed.
    let agreed = format!(
        "--sha256={}",
        sha256_bytes(&std::fs::read(study.folder.join("expected.csv")).unwrap())
    );
    let fitted = study.run_with(&[good[0].clone()], HEAD.len(), &[agreed]);
    assert_eq!(fitted.status, 1, "{}", fitted.said);
    assert!(
        fitted.said.contains("Nothing was compared"),
        "{}",
        fitted.said
    );

    // A value that was changed inside the pack.
    let tables = study.folder.join("pack/results/01/tables.csv");
    let kept = std::fs::read_to_string(&tables).unwrap();
    std::fs::write(&tables, kept.replace("0.412", "0.414")).unwrap();
    let altered = study.run(&good);
    assert_eq!(altered.status, 1, "{}", altered.said);
    assert!(
        altered.said.contains("not as the app saved them"),
        "{}",
        altered.said
    );
    std::fs::write(&tables, kept).unwrap();
    assert!(study.folder.join("pack").join(MANIFEST).exists());
}

#[test]
fn spaces_and_capitals_in_the_words_of_a_setting_do_not_matter() {
    let Some(study) = study() else {
        return;
    };
    std::fs::write(
        study.folder.join(CSV),
        "effect,estimate,people,weights,factors,enumerated\nbetween,0.2137,186,webb,a+b,no\n",
    )
    .unwrap();
    let typed = app("a", "climate", "b", "0.412").set(
        "settings",
        " People = 186 ; request.method = Pearson ;request.group= mother",
    );
    let written = script("b").set(
        "settings",
        "people = 186; weights = Webb; factors = a + b; enumerated=NO",
    );
    // The name of a group is a word of the study, and its capitals count.
    let other =
        app("c", "climate", "b", "0.412").set("settings", "people=186;request.group=Mother");
    study.check(
        &[
            (typed, "PASS"),
            (written, "PASS (R SCRIPT)"),
            (other, "OTHER SETTINGS"),
        ],
        1,
    );
    // A heading and a value as the script has them, and the names of columns, whose capitals count.
    std::fs::write(
        study.folder.join("other.csv"),
        "effect,estimate,people,Weights,factors\nbetween,0.2137,186,W1,Math + Science\n",
    )
    .unwrap();
    let of = |id: &str, settings: &str| {
        script(id)
            .set("title", "other.csv")
            .set("settings", settings)
    };
    study.check(
        &[
            (
                of("d", "People=186; Weights=W1; factors=Math + Science"),
                "PASS (R SCRIPT)",
            ),
            (
                of("e", "people=186; weights=W1; factors=Math+Science"),
                "PASS (R SCRIPT)",
            ),
            (of("f", "people=186; Weights=w1"), "OTHER SETTINGS"),
        ],
        1,
    );
}

#[test]
fn a_near_number_with_another_conclusion_is_not_passed() {
    let Some(study) = study() else {
        return;
    };
    let near = |id: &str, row: &str, column: &str, expected: &str| {
        app(id, row, column, expected).set("tolerance", "0.01")
    };
    study.check(
        &[
            // The app has .048.
            (near("a", "climate", "p", "0.047"), "PASS"),
            (near("b", "climate", "p", "0.052"), "DECISION DIFFERS"),
            // .050 is the limit itself in rounded form.
            (near("c", "climate", "p", "0.050"), "PASS"),
            // The app has -0.004.
            (near("d", "leader", "b", "-0.003"), "PASS"),
            (near("e", "leader", "b", "0.004"), "DECISION DIFFERS"),
            (near("f", "leader", "b", "0"), "PASS"),
        ],
        2,
    );
}

#[test]
fn targets_are_counted_whole_and_what_a_person_saw_counts_apart() {
    let Some(study) = study() else {
        return;
    };
    let of = |l: Line, kind: &str, target: &str| l.set("kind", kind).set("target", target);
    let seen = |id: &str, seen: &str| {
        line(
            id,
            &[
                ("cover", "person"),
                ("seen", seen),
                ("source", "the writer looked at the figure"),
            ],
        )
    };
    let number = |id: &str, expected: &str| app(id, "climate", "b", expected);
    let cases = [
        (of(number("a", "0.412"), "table", "Table 4-1"), "PASS"),
        (of(script("b"), "table", "Table 4-1"), "PASS (R SCRIPT)"),
        (of(number("c", "0.412"), "table", "Table 4-2"), "PASS"),
        (of(number("d", "0.5"), "table", "Table 4-2"), "DIFFERS"),
        (
            of(line("e", &[("cover", "none")]), "table", "Table 4-3"),
            "NOT COVERED",
        ),
        (
            of(seen("f", "yes"), "figure", "Figure 4-1"),
            "SEEN BY A PERSON",
        ),
        (of(seen("g", ""), "figure", "Figure 4-2"), "NOT COVERED"),
        (
            of(seen("h", "No"), "figure", "Figure 4-3"),
            "REFUSED BY A PERSON",
        ),
        (
            of(seen("i", "yes").set("source", ""), "figure", "Figure 4-4"),
            "NO REFERENCE",
        ),
    ];
    let said = study.check(&cases, 1);
    assert!(said.contains("Targets, table: 1 of 3 passed"), "{said}");
    assert!(said.contains("Targets, figure: 1 of 4 passed"), "{said}");
    assert!(!said.contains("belong to no target"), "{said}");
    // What a person saw counts as passed, and is not enough alone: no number was compared.
    let said = study.check(&[(seen("j", "yes"), "SEEN BY A PERSON")], 2);
    assert!(said.contains("No number was compared"), "{said}");
    let said = study.check(
        &[
            (seen("j", "yes"), "SEEN BY A PERSON"),
            (number("n", "0.412"), "PASS"),
        ],
        0,
    );
    assert!(!said.contains("No number was compared"), "{said}");
    assert!(
        said.contains("Looked at by a person, confirmatory: SEEN BY A PERSON 1"),
        "{said}"
    );

    for (bad, says) in [
        (
            of(seen("k", "yes"), "poster", "Poster 7"),
            "The kind of a line is one of",
        ),
        (seen("k", "yes").set("kind", "figure"), "or neither"),
        (seen("k", "maybe"), "yes, no or nothing"),
        (
            number("k", "0.412").set("seen", "no"),
            "Only a line of cover person",
        ),
    ] {
        let came = study.run(&[bad]);
        assert_eq!(came.status, 1, "{}", came.said);
        assert!(came.said.contains(says), "{}", came.said);
        assert!(
            !came.said.contains("poster") && !came.said.contains("maybe"),
            "{}",
            came.said
        );
    }
}

#[test]
fn what_a_line_leaves_unsaid_is_counted_and_what_it_cannot_say_stops() {
    let Some(study) = study() else {
        return;
    };
    let good = app("a", "climate", "b", "0.412");
    let only = "lines name the sample and nothing of the method";
    // The sample alone can pass, and is counted. A plan says nothing of the method either.
    let bare = good.clone().set("settings", "people=186");
    let said = study.check(
        &[
            (bare.clone(), "PASS"),
            (script("b").set("settings", "people=186"), "PASS (R SCRIPT)"),
            (good.clone().set("id", "c"), "PASS"),
        ],
        0,
    );
    assert!(said.contains(&format!("To look at: 2 {only}")), "{said}");
    let said = study.check(&[(good.clone(), "PASS")], 0);
    assert!(!said.contains(only), "{said}");

    // The number of people is a whole number above 0, also where the file of a script says "NA".
    std::fs::write(study.folder.join(CSV), DRAWS.replace("186", "NA")).unwrap();
    study.check(
        &[(
            script("d").set("settings", "people=NA"),
            "SETTINGS NOT CHECKED",
        )],
        2,
    );
    // One number, written in two ways.
    std::fs::write(study.folder.join(CSV), DRAWS.replace("9999", "1e+05")).unwrap();
    let draws = |id: &str, n: &str| script(id).set("settings", &format!("people=186.0;draws={n}"));
    study.check(&[(draws("e", "100000"), "PASS (R SCRIPT)")], 0);
    study.check(&[(draws("f", "100001"), "OTHER SETTINGS")], 1);
    std::fs::write(study.folder.join(CSV), DRAWS).unwrap();

    // One target, in other letters, spaces and digits.
    let of = |id: &str, target: &str| {
        good.clone()
            .set("id", id)
            .set("kind", "table")
            .set("target", target)
    };
    let said = study.check(
        &[
            (of("g", "Table 4-1"), "PASS"),
            (of("h", "table  4 - 1"), "PASS"),
            (of("i", "Table \u{664}-\u{661}"), "PASS"),
            (of("j", "Table 4.1"), "PASS"),
            (of("k", "Table (4/1)"), "PASS"),
            (of("l", "Table A-1"), "PASS"),
            (of("m", "table A1"), "PASS"),
            (of("n", "Table 4-1a"), "PASS"),
        ],
        0,
    );
    assert!(said.contains("Targets, table: 3 of 3 passed"), "{said}");

    for column in [
        "analysis",
        "table",
        "row",
        "column",
        "expected",
        "tolerance",
        "claim",
    ] {
        let seen = line(
            "p",
            &[("cover", "person"), ("seen", "yes"), ("source", "x")],
        );
        let came = study.run(&[seen.set(column, "1")]);
        assert_eq!(came.status, 1, "{column}: {}", came.said);
        assert!(
            came.said.contains("A line of cover person has nothing"),
            "{column}: {}",
            came.said
        );
    }

    // A heading in capitals would be passed over without a word.
    let came = study.run(&[good]);
    assert_eq!(came.status, 0, "{}", came.said);
    let file = study.folder.join("expected.csv");
    let text = std::fs::read_to_string(&file).unwrap();
    for heading in ["Kind", "TARGET", "seen "] {
        let small = heading.trim().to_lowercase();
        std::fs::write(
            &file,
            text.replacen(&format!("\"{small}\""), &format!("\"{heading}\""), 1),
        )
        .unwrap();
        let (status, told) = command(
            &study.rscript,
            &study.folder,
            &["accept.R", "pack", "expected.csv"],
        );
        assert_eq!(status, 1, "{heading}: {told}");
        assert!(told.contains("in other letters"), "{heading}: {told}");
    }
}

/// Only what the command defines by name is taken from it.
#[test]
fn a_p_value_is_known_by_the_usual_headings_of_r() {
    let Some(study) = study() else {
        return;
    };
    let code = r#"for (e in parse("accept.R", encoding = "UTF-8"))
  if (is.call(e) && identical(e[[1]], as.name("<-")) && identical(e[[2]], as.name("is_p"))) eval(e)
cat(is_p(c("p", "p_two", "p.value", "P.Value", "pvalue", "Pr(>|t|)", "Pr(>F)", "padj", "p.adj", "p_adj", "p_boot", "holm", "p (Holm)", "Sig.")), "\n")
cat(is_p(c("parts", "phi", "percent", "np", "pairs", "predicted", "precision", "b", "partial_eta2", "npar", "slope", "step")), "\n")
cat(is_p(c("Pr...t..", "Pr..F.", "Pr..Chisq.", "P>|t|", "P>|z|", "Asymp. Sig.", "Asymp..Sig...2.sided.", "Exact Sig. (2-tailed)", "Prob>F", "Prob > |t|", "fdr", "BH", "pboot", "pclose", "PValue")), "\n")
cat(is_p(c("pre", "partial", "price", "B", "beta", "significant", "Significance flag", "prob", "Pr", "asymp", "exact", "bhat", "prop.t")), "\n")
cat(is_p(c("\u03b7p\u00b2", "\u03b7\u00b2p", "\u03c9\u00b2p", "sig^2", "sig.sq", "P.I. low", "p-tau", "partial eta p2")), "\n")
cat(is_p(c("Sig. (2-tailed)", "p_tau", "p_beta")), "\n")
cat(is_p(c("Sig. (2-seitig)", "Sig. 2", "Sig. (2-ended)", "p (\u03b7\u00b2)")), "\n")
cat(is_p(c("sigma", "Sigma^2", "sigma2", "sig\u00b2", "sig_sq", "\u03c9\u00b2", "eta_p2", "partial.eta.p")), "\n")
"#;
    std::fs::write(study.folder.join("p.R"), code).unwrap();
    let (status, told) = command(&study.rscript, &study.folder, &["p.R"]);
    assert_eq!(status, 0, "{told}");
    let lines: Vec<Vec<&str>> = told
        .lines()
        .map(|l| l.split_whitespace().collect())
        .collect();
    assert_eq!(lines[0], ["TRUE"; 14], "{told}");
    assert_eq!(lines[1], ["FALSE"; 12], "{told}");
    assert_eq!(lines[2], ["TRUE"; 15], "{told}");
    assert_eq!(lines[3], ["FALSE"; 13], "{told}");
    assert_eq!(lines[4], ["FALSE"; 8], "{told}");
    assert_eq!(lines[5], ["TRUE"; 3], "{told}");
    assert_eq!(lines[6], ["TRUE"; 4], "{told}");
    assert_eq!(lines[7], ["FALSE"; 8], "{told}");
}

// --- blank.R: the list that the researcher starts from ---

/// Every number of this pack starts so, and no name does.
const MARK: &str = "0.71";

fn quoted_line(fields: &[&str]) -> String {
    let quoted: Vec<String> = fields
        .iter()
        .map(|f| format!("\"{}\"", f.replace('"', "\"\"")))
        .collect();
    quoted.join(",") + "\n"
}

/// One result: its files, and the line of it in results.csv. A cell is title, row key, row, column key, column.
fn result(
    number: &str,
    analysis: &str,
    title: &str,
    cells: &[[&str; 5]],
    index: &mut String,
    values: &mut Vec<(String, String)>,
) -> Vec<PackFile> {
    let mut data = String::from("v\n");
    let mut tables = quoted_line(&[
        "table",
        "title",
        "row",
        "column",
        "shown",
        "number",
        "row_key",
        "column_key",
    ]);
    let mut app = String::from("table,row,column,value\n");
    let mut seen: Vec<&str> = vec![];
    for (i, [table, row_key, row, column_key, column]) in cells.iter().enumerate() {
        let value = format!("{MARK}{number}{:02}", i + 1);
        if !seen.contains(table) {
            seen.push(table);
        }
        let n = (seen.iter().position(|t| t == table).unwrap() + 1).to_string();
        tables += &quoted_line(&[&n, table, row, column, &value, &value, row_key, column_key]);
        data += &format!("{value}\n");
        app += &format!("m,{},1,{value}\n", i + 1);
        values.push((format!("r{number}-{}", i + 1), value));
    }
    let code = format!(
        "tables <- list(m = read.csv(\"data.csv\"))\napp <- read.csv(text = \"{app}\", colClasses = c(\"character\", \"integer\", \"character\", \"numeric\"))\napp$same <- abs(tables$m[app$row, 1] - app$value) < 1e-9\n"
    );
    let joined = analysis == "joined";
    *index += &quoted_line(&[
        number,
        &cells.len().to_string(),
        &sha256_bytes(data.as_bytes()),
        analysis,
        title,
        if joined { "" } else { "186" },
        "",
        if joined { "" } else { "planned" },
        "",
        "",
    ]);
    let settings = format!(
        "{{\n \"analysis\": \"{analysis}\",\n \"request\": {{\n  \"method\": \"pearson\",\n  \"ranks\": false,\n  \"robust\": true\n }}\n}}\n"
    );
    [
        ("code.R", code),
        ("data.csv", data),
        ("tables.csv", tables),
        ("settings.json", settings),
    ]
    .iter()
    .map(|(name, text)| file(&format!("results/{number}/{name}"), text))
    .collect()
}

/// The titles of the lists of people who went up or down, as the page of the app writes them.
fn row_list_titles() -> Vec<String> {
    let page = include_str!("../../../../src/views/furtherReport.ts");
    ["growth_up: [", "growth_down: ["]
        .iter()
        .flat_map(|key| {
            let line = page.lines().find(|l| l.trim().starts_with(key)).unwrap();
            line.split('"')
                .skip(1)
                .step_by(2)
                .map(String::from)
                .collect::<Vec<_>>()
        })
        .collect()
}

/// The pack, and the number behind each id that blank.R can give.
fn listed_files() -> (Vec<PackFile>, Vec<(String, String)>) {
    let mut index = String::from("\u{feff}");
    index += &quoted_line(&[
        "result", "numbers", "sha256", "analysis", "title", "people", "codebook", "plan",
        "evidence", "old",
    ]);
    let mut values = vec![];
    let mut all = vec![];
    let went = row_list_titles();
    assert_eq!(went.len(), 4);
    let [up, up_ar, down, down_ar] = [&went[0], &went[1], &went[2], &went[3]].map(String::as_str);
    let results: [(&str, &str, &str, Vec<[&str; 5]>); 7] = [
        (
            "01",
            "correlation",
            "Garden and family",
            vec![
                ["Pairs", "V1|V2", "المناخ المدرسي", "r", "r"],
                ["Pairs", "V1|V2", "المناخ المدرسي", "p", "p"],
                // Excel would take such a name as a formula, so the key is written.
                ["Pairs", "V3", "=soil", "r", "r"],
                // Two tables with one title: the rows tell them apart.
                ["Pairs", "V4", "water", "r", "r"],
            ],
        ),
        (
            "02",
            "correlation",
            "Garden and school",
            vec![["Pairs", "V1|V2", "المناخ المدرسي", "r", "r"]],
        ),
        (
            "03",
            "reliability",
            "Seeds of the garden",
            vec![
                ["Scale", "scale", "All items", "alpha", "Alpha"],
                // Categories that are numbers are no rows of the file.
                ["Answers", "1", "1", "n", "n"],
                ["Answers", "2", "2", "n", "n"],
                // Lists with a line for each person, in each form that the app has.
                ["Signs", "row12", "Row 12", "signs", "Signs"],
                ["Scores of each person", "", "12", "", "Climate"],
                [up, "7", "7", "slope", "Slope"],
                [up_ar, "8", "8", "slope", "Slope"],
                [down, "9", "9", "slope", "Slope"],
                [down_ar, "10", "10", "slope", "Slope"],
            ],
        ),
        (
            "04",
            "descriptives",
            "Twice the same",
            vec![["Means", "V1", "soil", "mean", "Mean"]],
        ),
        (
            "05",
            "descriptives",
            "Twice the same",
            vec![["Means", "V1", "soil", "mean", "Mean"]],
        ),
        (
            "06",
            "joined",
            "Put together",
            vec![["Means", "V1", "soil", "mean", "Mean"]],
        ),
        (
            "07",
            "regression",
            "Growth of the plants",
            vec![
                ["Coefficients", "V1", "sun", "b", "B"],
                // Nothing tells these two apart.
                ["Coefficients", "V2", "rain", "b", "B"],
                ["Coefficients", "V2", "rain", "b", "B"],
            ],
        ),
    ];
    for (number, analysis, title, cells) in results {
        all.extend(result(
            number,
            analysis,
            title,
            &cells,
            &mut index,
            &mut values,
        ));
    }
    all.push(file("results.csv", &index));
    (all, values)
}

/// A paragraph of Word. `runs` is what stands between its marks.
fn paragraph(style: &str, runs: &str) -> String {
    let style = match style {
        "" => String::new(),
        s => format!("<w:pPr><w:pStyle w:val=\"{s}\"/></w:pPr>"),
    };
    format!("<w:p>{style}{runs}</w:p>")
}

fn run_of(text: &str) -> String {
    format!("<w:r><w:t xml:space=\"preserve\">{text}</w:t></w:r>")
}

fn said(text: &str) -> String {
    paragraph("", &run_of(text))
}

fn mark(kind: &str) -> String {
    format!("<w:r><w:fldChar w:fldCharType=\"{kind}\"/></w:r>")
}

/// An instruction of a field, cut in two as Word often does.
fn instruction(text: &str) -> String {
    let (one, two) = text.split_at(2);
    format!("<w:r><w:instrText xml:space=\"preserve\">{one}</w:instrText></w:r><w:r><w:instrText>{two}</w:instrText></w:r>")
}

fn chapter_xml() -> String {
    let tabbed =
        |text: &str, page: &str| format!("{}<w:r><w:tab/></w:r>{}", run_of(text), run_of(page));
    let seq = |before: &str, number: &str, after: &str| {
        run_of(before)
            + &mark("begin")
            + &instruction(" SEQ Table \\* ARABIC ")
            + &mark("separate")
            + &run_of(number)
            + &mark("end")
            + &run_of(after)
    };
    let body = [
        // The list of tables at the front: a field of Word, a style of Word and a typed line.
        paragraph(
            "",
            &(mark("begin")
                + &instruction(" TOC \\h \\c \"Table\" ")
                + &mark("separate")
                + &run_of("Table 4-1: Marks of the plots")),
        ),
        paragraph("", &(run_of("جدول (4-2) متوسطات الحديقة") + &mark("end"))),
        paragraph("a9", &run_of("Table 8-8: From a style")),
        paragraph("", &tabbed("Table 9-9 A typed line", "40")),
        said("Table 4-2 shows the means of the plots."),
        said("As can be seen (see Table 4-2), the plots differ."),
        said("الجدول (4-2) يوضح متوسطات الحديقة."),
        paragraph("", &seq("Table 4-", "1", ": Marks of the plots")),
        // A caption style of an Arabic Word, known by its name in the styles.
        paragraph("a3", &run_of("جدول رقم (٤ - ٢) متوسطات الحديقة")),
        said("Table 4.3 Means of the plots"),
        said("Table 4-4"),
        paragraph("", &run_of("شكل ٤-٧: نمو النبات")),
        paragraph(
            "",
            &(run_of("Figure ")
                + "<w:fldSimple w:instr=\" SEQ Figure \">"
                + &run_of("3")
                + "</w:fldSimple>"
                + &run_of(" The garden")),
        ),
        said("Table A1: The questions"),
        said("جدول (أ-1): الأسئلة"),
        said("Table 4.4. The plots again"),
        said("جدول (4-2) تابع"),
        paragraph(
            "",
            "<w:del w:id=\"1\"><w:r><w:delText>Table 7-7: Deleted</w:delText></w:r></w:del>",
        ),
        paragraph(
            "",
            &format!(
                "<mc:AlternateContent><mc:Fallback>{}</mc:Fallback></mc:AlternateContent>",
                run_of("Table 6-6: The second copy of a box")
            ),
        ),
    ];
    format!(
        "<w:document><w:body>{}</w:body></w:document>",
        body.concat()
    )
}

const STYLES: &str = "<w:styles><w:style w:type=\"paragraph\" w:styleId=\"a3\"><w:name w:val=\"caption\"/></w:style><w:style w:type=\"paragraph\" w:styleId=\"a9\"><w:name w:val=\"table of figures\"/></w:style></w:styles>";

/// The pack and the chapter in a folder with a space and Arabic letters. The command runs in that folder
/// with plain names, as the page tells the researcher to do.
fn set_up(folder: &Path, files: &[PackFile], chapter: &str) {
    let zip = pack(files, "en").unwrap();
    let mut archive = zip::ZipArchive::new(Cursor::new(zip)).unwrap();
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).unwrap();
        let path = folder.join("pack").join(&*entry.name().unwrap());
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut bytes = vec![];
        entry.read_to_end(&mut bytes).unwrap();
        std::fs::write(path, bytes).unwrap();
    }
    let mut word = zip::ZipWriter::new(std::fs::File::create(folder.join("chapter.docx")).unwrap());
    for (name, text) in [("word/document.xml", chapter), ("word/styles.xml", STYLES)] {
        word.start_file(name, zip::write::SimpleFileOptions::default())
            .unwrap();
        word.write_all(text.as_bytes()).unwrap();
    }
    word.finish().unwrap();
    copy_scripts(folder);
}

fn command(rscript: &Path, folder: &Path, args: &[&str]) -> (i32, String) {
    let done = Command::new(rscript)
        .arg("--vanilla")
        .args(args)
        .current_dir(folder)
        .output()
        .unwrap();
    let errors = String::from_utf8_lossy(&done.stderr);
    // R on Windows ends its lines with "\r\n".
    let said = String::from_utf8_lossy(&done.stdout).replace("\r\n", "\n");
    assert!(errors.is_empty(), "{said}{errors}");
    for secret in [
        MARK,
        "Garden",
        "garden",
        "soil",
        "المناخ",
        "Table 4",
        "Figure",
        "الدراسة",
        "Seeds",
    ] {
        assert!(!said.contains(secret), "{secret} is printed: {said}");
    }
    (done.status.code().unwrap(), said)
}

#[test]
fn the_blank_list_has_every_caption_and_every_number_and_accept_finds_each_line() {
    let Some(rscript) = find_rscript_executable(None) else {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        return;
    };
    let temporary = tempfile::tempdir().unwrap();
    let folder = temporary.path().join("حزمة الدراسة a pack");
    let (files, values) = listed_files();
    set_up(&folder, &files, &chapter_xml());
    let blank = ["blank.R", "pack", "chapter.docx", "blank.csv"];

    let inside = command(
        &rscript,
        &folder,
        &["blank.R", "pack", "chapter.docx", "pack/blank.csv"],
    );
    assert_eq!(inside.0, 1, "{}", inside.1);
    assert!(!folder.join("pack/blank.csv").exists());

    let (status, told) = command(&rscript, &folder, &blank);
    assert_eq!(status, 0, "{told}");
    for part in [
        "Captions found in the chapter: 7 tables, 2 figures.",
        "(SEQ): 2, by the caption style: 1, by the words at the start of a paragraph: 6.",
        "4 lines of a list of contents, tables or figures, 2 paragraphs",
        "1 captions of a continued table",
        "2 captions have the same name",
        "Lines for numbers of the pack: 9, from 4 of its 7 results.",
        "Left out: 6 tables with a line for each person.",
        "Left out: 2 results with the same kind and title",
        "Left out: 1 results that only join",
        "Left out: 2 numbers that have no row and column",
    ] {
        assert!(told.contains(part), "{part} is not said: {told}");
    }

    let bytes = std::fs::read(folder.join("blank.csv")).unwrap();
    let text = String::from_utf8(bytes.clone()).unwrap();
    let text = text.strip_prefix('\u{feff}').expect("a mark for Excel");
    assert!(!text.contains(MARK), "a number of the app: {text}");
    assert!(!text.contains("186"), "the sample of the app: {text}");
    let lines: Vec<Vec<String>> = text
        .lines()
        .map(|l| {
            let inner = l.strip_prefix('"').unwrap().strip_suffix('"').unwrap();
            inner.split("\",\"").map(String::from).collect()
        })
        .collect();
    assert_eq!(lines[0], HEAD);
    let at = |name: &str| HEAD.iter().position(|h| *h == name).unwrap();
    let (chapter, numbers): (Vec<_>, Vec<_>) =
        lines[1..].iter().partition(|l| l[at("cover")] != "app");
    for l in &lines[1..] {
        for empty in ["label", "expected", "tolerance", "source", "claim", "seen"] {
            assert_eq!(l[at(empty)], "", "{empty}: {l:?}");
        }
    }
    let targets: Vec<(&str, &str, &str, &str)> = chapter
        .iter()
        .map(|l| {
            let one = |name: &str| l[at(name)].as_str();
            (one("id"), one("cover"), one("kind"), one("target"))
        })
        .collect();
    assert_eq!(
        targets,
        [
            ("T-4-1", "none", "table", "Table 4-1"),
            ("T-4-2", "none", "table", "Table 4-2"),
            ("T-4-3", "none", "table", "Table 4-3"),
            ("T-4-4", "none", "table", "Table 4-4"),
            ("F-4-7", "person", "figure", "Figure 4-7"),
            ("F-3", "person", "figure", "Figure 3"),
            ("T-A-1", "none", "table", "Table A-1"),
            ("T-أ-1", "none", "table", "Table أ-1"),
            ("T-4-4-2", "none", "table", "Table 4-4"),
            ("W-preparation", "person", "workflow", "Preparation"),
        ]
    );
    let ids: Vec<&str> = numbers.iter().map(|l| l[at("id")].as_str()).collect();
    assert_eq!(
        ids,
        ["r01-1", "r01-2", "r01-3", "r01-4", "r02-1", "r03-1", "r03-2", "r03-3", "r07-1"]
    );
    for l in &numbers {
        assert_eq!(
            l[at("settings")],
            // "false" of a choice that this kind of analysis cannot make says nothing, and "true" is always asked.
            match l[at("analysis")].as_str() {
                "correlation" => "people=?; plan=?; request.method=?; request.robust=?",
                _ => "people=?; plan=?; request.robust=?",
            },
            "{l:?}"
        );
        assert!(!l[at("title")].is_empty(), "{l:?}");
        assert_eq!((l[at("kind")].as_str(), l[at("target")].as_str()), ("", ""));
    }
    let formula = numbers.iter().find(|l| l[at("id")] == "r01-3").unwrap();
    assert_eq!(formula[at("row")], "V3");

    // The same lines from the same pack and chapter, and a file that is there is not written over.
    let again = command(
        &rscript,
        &folder,
        &["blank.R", "pack", "chapter.docx", "again.csv"],
    );
    assert_eq!(again.0, 0, "{}", again.1);
    assert_eq!(std::fs::read(folder.join("again.csv")).unwrap(), bytes);
    std::fs::write(folder.join("blank.csv"), "mine").unwrap();
    assert_eq!(command(&rscript, &folder, &blank).0, 1);
    assert_eq!(
        std::fs::read_to_string(folder.join("blank.csv")).unwrap(),
        "mine"
    );

    // Filled with the agreed numbers, every line of the pack passes. Two are left as they were.
    let typed = "people=186; plan=planned; request.method=pearson; request.ranks=false; request.robust=true";
    let mut expected = quoted_line(&HEAD);
    for (i, l) in numbers.iter().enumerate() {
        let mut l = (*l).clone();
        if i >= 2 {
            let value = &values.iter().find(|(id, _)| *id == l[at("id")]).unwrap().1;
            l[at("label")] = "confirmatory".into();
            l[at("expected")] = value.clone();
            l[at("tolerance")] = "0.0000001".into();
            l[at("source")] = "invented output".into();
            l[at("settings")] = typed.into();
        }
        expected += &quoted_line(&l.iter().map(String::as_str).collect::<Vec<_>>());
    }
    let looked = prepared();
    expected += &quoted_line(&looked.0.iter().map(String::as_str).collect::<Vec<_>>());
    let accept = |lines: &str| {
        std::fs::write(folder.join("expected.csv"), lines).unwrap();
        command(&rscript, &folder, &["accept.R", "pack", "expected.csv"])
    };
    let (status, told) = accept(&expected);
    let used = numbers.len() - 2;
    assert!(
        told.contains(&format!("In the app, confirmatory: PASS {used}\n")),
        "{told}"
    );
    assert!(
        told.contains("2 lines of the blank list were not used"),
        "{told}"
    );
    assert!(
        told.contains(&format!("Expected numbers: {} lines", used + 1)),
        "{told}"
    );
    assert_eq!(status, 0, "{told}");
    // Filled in, and the settings left as they came: nothing of them is passed, the sample neither.
    let untouched = expected.replace(typed, "people=?; plan=?; request.method=?");
    let (status, told) = accept(&untouched);
    assert_eq!(status, 2, "{told}");
    assert!(
        told.contains(&format!(
            "In the app, confirmatory: SETTINGS NOT CHECKED {used}\n"
        )),
        "{told}"
    );
    assert!(
        told.contains(&format!(
            "To look at: {used} lines still have a ? in settings"
        )),
        "{told}"
    );
    // One "?" that is left is enough.
    let (status, told) = accept(&expected.replacen("request.ranks=false", "request.ranks = ?", 1));
    assert_eq!(status, 2, "{told}");
    assert!(
        told.contains(&format!("PASS {}, SETTINGS NOT CHECKED 1\n", used - 1)),
        "{told}"
    );
    // An empty line that a person wrote has no "?": it is judged, and not passed over.
    let mut by_hand = numbers[0].clone();
    by_hand[at("id")] = "mine".into();
    by_hand[at("settings")] = "people=186".into();
    let by_hand = quoted_line(&by_hand.iter().map(String::as_str).collect::<Vec<_>>());
    let (status, told) = accept(&(expected.clone() + &by_hand));
    assert_eq!(status, 2, "{told}");
    assert!(
        told.contains("In the app, without a label: NO REFERENCE 1\n"),
        "{told}"
    );
    assert!(
        told.contains("2 lines of the blank list were not used"),
        "{told}"
    );
    // A line of which something is filled in is judged, and needs its label.
    let first = quoted_line(&numbers[0].iter().map(String::as_str).collect::<Vec<_>>());
    let mut half = numbers[0].clone();
    half[at("source")] = "invented output".into();
    let half = quoted_line(&half.iter().map(String::as_str).collect::<Vec<_>>());
    let (status, told) = accept(&expected.replace(&first, &half));
    assert_eq!(status, 1, "{told}");
    assert!(told.contains("The label of a line is one of"), "{told}");
    // Nothing at all filled in.
    let (status, told) = accept(&(quoted_line(&HEAD) + &first));
    assert_eq!(status, 1, "{told}");
    assert!(told.contains("No line of the file is filled in"), "{told}");
}

/// The list that blank.R writes for this pack and this chapter, and what it says of them.
struct Blank {
    rscript: PathBuf,
    _temporary: tempfile::TempDir,
    folder: PathBuf,
    said: String,
    lines: Vec<Vec<String>>,
}

impl Blank {
    fn of(files: &[PackFile], paragraphs: &[String]) -> Option<Blank> {
        let Some(rscript) = find_rscript_executable(None) else {
            assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
            return None;
        };
        let temporary = tempfile::tempdir().unwrap();
        let folder = temporary.path().join("حزمة الدراسة a pack");
        let chapter = format!(
            "<w:document><w:body>{}</w:body></w:document>",
            paragraphs.concat()
        );
        set_up(&folder, files, &chapter);
        let (status, said) = command(
            &rscript,
            &folder,
            &["blank.R", "pack", "chapter.docx", "blank.csv"],
        );
        assert_eq!(status, 0, "{said}");
        let text = std::fs::read_to_string(folder.join("blank.csv")).unwrap();
        let lines = (text.lines().skip(1))
            .map(|l| {
                let inner = l.strip_prefix('"').unwrap().strip_suffix('"').unwrap();
                inner.split("\",\"").map(String::from).collect()
            })
            .collect();
        Some(Blank {
            rscript,
            _temporary: temporary,
            folder,
            said,
            lines,
        })
    }

    /// Of the lines of the chapter: id and target.
    fn targets(&self) -> Vec<(&str, &str)> {
        (self.lines.iter())
            .filter(|l| l[at("cover")] != "app" && l[at("kind")] != "workflow")
            .map(|l| (l[at("id")].as_str(), l[at("target")].as_str()))
            .collect()
    }
}

fn at(name: &str) -> usize {
    HEAD.iter().position(|h| *h == name).unwrap()
}

/// accept.R on these lines: how it ended, what it said, and the state of each line by its id.
fn accepted(rscript: &Path, folder: &Path, expected: &str) -> (i32, String, Vec<(String, String)>) {
    std::fs::write(folder.join("expected.csv"), expected).unwrap();
    let _ = std::fs::remove_file(folder.join("details.csv"));
    let (status, said) = command(
        rscript,
        folder,
        &["accept.R", "pack", "expected.csv", "--details=details.csv"],
    );
    let states = std::fs::read_to_string(folder.join("details.csv"))
        .map(|text| {
            (text.lines().skip(1))
                .filter(|l| !l.starts_with("\"prepared\""))
                .map(|l| {
                    let fields: Vec<&str> = l.split(',').map(|f| f.trim_matches('"')).collect();
                    (fields[0].to_string(), fields[fields.len() - 2].to_string())
                })
                .collect()
        })
        .unwrap_or_default();
    (status, said, states)
}

/// The runs of a numbering field of Word with its words around it.
fn field(sequence: &str, before: &str, number: &str, after: &str) -> String {
    run_of(before)
        + &mark("begin")
        + &instruction(&format!(" SEQ {sequence} "))
        + &mark("separate")
        + &run_of(number)
        + &mark("end")
        + &run_of(after)
}

/// A caption as a numbering field of Word writes it.
fn numbered(sequence: &str, before: &str, number: &str, after: &str) -> String {
    paragraph("", &field(sequence, before, number, after))
}

#[test]
fn a_caption_in_a_box_after_a_break_or_in_other_words_is_found_or_counted() {
    let boxed = paragraph(
        "",
        &(run_of("The beds of the garden are shown here.")
            + "<w:r><w:drawing><w:txbxContent>"
            + &said("Table 1: In a box")
            + "</w:txbxContent></w:drawing></w:r>"),
    );
    let pictured = paragraph(
        "",
        &(run_of("North side")
            + "<w:r><w:drawing></w:drawing></w:r><w:r><w:br/></w:r>"
            + &run_of("Figure 2: The beds")),
    );
    let paragraphs = [
        boxed,
        pictured,
        numbered("Chart", "Chart ", "3", ": Heights"),
        numbered("Exhibit", "Exhibit ", "4", ": Seeds"),
        said("Table IV: Soils"),
        said("Table4-7: Water"),
        said("Table #8 Light"),
        said("(Table 4-12) Warmth"),
        said("Appendix A, Table 1: The questions"),
        said("الشكل البياني (4-3) نمو النبات"),
        said("(see Table 4-12) the beds differ."),
        // Not understood: a numbering field or a caption style, and no name that is known.
        numbered("Table", "Tabelle ", "5", ": Beete"),
        paragraph("a3", &run_of("The plan of the beds")),
        // Neither a table nor a figure, a field that only sets the number, and a style without words.
        numbered("Equation", "Equation ", "1", ""),
        numbered("Table \\h", "Results", "", ""),
        paragraph("a3", ""),
    ];
    let Some(blank) = Blank::of(&listed_files().0, &paragraphs) else {
        return;
    };
    assert_eq!(
        blank.targets(),
        [
            ("T-1", "Table 1"),
            ("F-2", "Figure 2"),
            ("F-3", "Figure 3"),
            ("F-4", "Figure 4"),
            ("T-IV", "Table IV"),
            ("T-4-7", "Table 4-7"),
            ("T-8", "Table 8"),
            ("T-4-12", "Table 4-12"),
            ("T-A-1", "Table A-1"),
            ("F-4-3", "Figure 4-3"),
        ],
        "{}",
        blank.said
    );
    assert!(
        blank.said.contains(
            "Not understood: 2 paragraphs that are numbered or styled as a caption. Add each"
        ),
        "{}",
        blank.said
    );
}

#[test]
fn a_letter_or_a_spaced_number_stays_and_only_the_same_number_is_continued() {
    let paragraphs = [
        said("Table 4-3a: Beds"),
        said("Table 4-3b: Paths"),
        said("Table 4 - 2: Seeds"),
        said("Table 4-5: Continued professional development"),
        said("جدول 4-6: تابعية الطلاب"),
        said("Table 4-5 (continued)"),
        said("جدول 4-6 تابع"),
        said("Table 4-3a: Beds, continued"),
        // Says that it is continued, and no such table was found before: it is not lost.
        said("Table 4-9 (continued)"),
    ];
    let Some(blank) = Blank::of(&listed_files().0, &paragraphs) else {
        return;
    };
    let targets: Vec<&str> = blank.targets().iter().map(|t| t.1).collect();
    assert_eq!(
        targets,
        [
            "Table 4-3a",
            "Table 4-3b",
            "Table 4-2",
            "Table 4-5",
            "Table 4-6",
            "Table 4-9",
        ],
        "{}",
        blank.said
    );
    assert!(
        blank.said.contains("3 captions of a continued table"),
        "{}",
        blank.said
    );
}

#[test]
fn no_two_lines_of_the_blank_list_have_the_same_id() {
    let paragraphs = [
        said("Table 1: Beds"),
        said("Table 1: Paths"),
        said("Table 1-2: Seeds"),
    ];
    let Some(blank) = Blank::of(&listed_files().0, &paragraphs) else {
        return;
    };
    let ids: Vec<&str> = blank.targets().iter().map(|t| t.0).collect();
    assert_eq!(ids, ["T-1", "T-1-3", "T-1-2"], "{}", blank.said);
}

#[test]
fn a_label_that_a_spreadsheet_rewrites_never_picks_another_row() {
    let mut index = String::from("\u{feff}");
    index += &quoted_line(&[
        "result", "numbers", "sha256", "analysis", "title", "people", "codebook", "plan",
        "evidence", "old",
    ]);
    let mut values = vec![];
    let mut files = vec![];
    // Table, row key, row, column key, column.
    let labels: Vec<[&str; 5]> = vec![
        // A spreadsheet makes 1.1 of both.
        ["Items", "1.10", "1.10", "n", "n"],
        ["Items", "1.1", "1.1", "n", "n"],
        // Rewritten, and the key is not.
        ["Items", "V3", "MAR1", "n", "n"],
        ["Items", "V4", "TRUE", "n", "n"],
        ["Items", "V5", "1E5", "n", "n"],
        ["Items", "V6", "-1", "n", "n"],
        // Rewritten, and the key too.
        ["Items", "1-2", "1-2", "n", "n"],
        ["Items", "007", "007", "n", "n"],
        // A category that is a plain number stays.
        ["Items", "2", "2", "n", "3/4"],
        // The title of the table is rewritten, and the row tells it apart.
        ["1.10", "V7", "soil", "n", "n"],
    ];
    let one: Vec<[&str; 5]> = vec![["Means", "V1", "water", "mean", "Mean"]];
    for (number, analysis, title, cells) in [
        ("01", "correlation", "Beds", &labels),
        // Titles that a spreadsheet would make the same, one that it makes a date, and one with a count of the app.
        ("02", "descriptives", "1.10", &one),
        ("03", "descriptives", "1.1", &one),
        ("04", "descriptives", "3/4", &one),
        ("05", "descriptives", "Heights (without 7 people)", &one),
        ("06", "descriptives", "الأطوال (من دون أشخاص عددهم 7)", &one),
    ] {
        files.extend(result(
            number,
            analysis,
            title,
            cells,
            &mut index,
            &mut values,
        ));
    }
    files.push(file("results.csv", &index));
    let Some(blank) = Blank::of(&files, &[said("Table 1: Beds")]) else {
        return;
    };
    let found: Vec<[&str; 5]> = (blank.lines.iter())
        .filter(|l| l[at("cover")] == "app")
        .map(|l| ["id", "title", "table", "row", "column"].map(|n| l[at(n)].as_str()))
        .collect();
    assert_eq!(
        found,
        [
            ["r01-3", "Beds", "Items", "V3", "n"],
            ["r01-4", "Beds", "Items", "V4", "n"],
            ["r01-5", "Beds", "Items", "V5", "n"],
            ["r01-6", "Beds", "Items", "V6", "n"],
            ["r01-9", "Beds", "Items", "2", "n"],
            ["r01-10", "Beds", "", "soil", "n"],
            [
                "r05-1",
                "Heights (without ? people)",
                "Means",
                "water",
                "Mean"
            ],
            [
                "r06-1",
                "الأطوال (من دون أشخاص عددهم ?)",
                "Means",
                "water",
                "Mean"
            ],
        ],
        "{}",
        blank.said
    );
    for part in [
        "Left out: 2 results with the same kind and title",
        "Left out: 5 numbers that have no row and column",
    ] {
        assert!(blank.said.contains(part), "{}", blank.said);
    }

    let value = |id: &str| values.iter().find(|v| v.0 == id).unwrap().1.clone();
    let filled = |l: &[String], id: &str, expected: &str| {
        let mut l = l.to_vec();
        for (name, text) in [
            ("id", id),
            ("label", "confirmatory"),
            ("settings", "people=186"),
            ("expected", expected),
            ("tolerance", "0.0000001"),
            ("source", "invented output"),
        ] {
            l[at(name)] = text.into();
        }
        l
    };
    let joined = |l: Vec<String>| quoted_line(&l.iter().map(String::as_str).collect::<Vec<_>>());
    let mut expected = quoted_line(&HEAD);
    for l in blank.lines.iter().filter(|l| l[at("cover")] == "app") {
        let id = l[at("id")].clone();
        let mut l = filled(l, &id, &value(&id));
        // The person types the count that the plan has.
        l[at("title")] = l[at("title")].replace('?', "7");
        expected += &joined(l);
    }
    // Lines that a person wrote, or that a spreadsheet gave back: 1.1 for what was 1.10.
    let by_hand = |id: &str, analysis: &str, title: &str, row: &str, column: &str, number: &str| {
        let mut l = vec![String::new(); HEAD.len()];
        for (name, text) in [
            ("cover", "app"),
            ("analysis", analysis),
            ("title", title),
            ("row", row),
            ("column", column),
        ] {
            l[at(name)] = text.into();
        }
        joined(filled(&l, id, number))
    };
    expected += &by_hand("row", "correlation", "", "1.1", "n", &value("r01-2"));
    expected += &by_hand(
        "title",
        "descriptives",
        "1.1",
        "water",
        "Mean",
        &value("r03-1"),
    );
    std::fs::write(
        blank.folder.join("s.csv"),
        "effect,estimate,people\n1.1,0.5,186\n1.10,0.7,186\n",
    )
    .unwrap();
    let mut script = vec![String::new(); HEAD.len()];
    for (name, text) in [
        ("cover", "script"),
        ("title", "s.csv"),
        ("row", "1.1"),
        ("column", "estimate"),
    ] {
        script[at(name)] = text.into();
    }
    expected += &joined(filled(&script, "script", "0.5"));
    // The count in a title is not typed yet.
    expected += &by_hand(
        "untyped",
        "descriptives",
        "Heights (without ? people)",
        "water",
        "Mean",
        &value("r05-1"),
    );

    let (status, told, states) = accepted(&blank.rscript, &blank.folder, &expected);
    let states: Vec<(&str, &str)> = (states.iter())
        .map(|(a, b)| (a.as_str(), b.as_str()))
        .collect();
    assert_eq!(
        states,
        [
            ("r01-3", "PASS"),
            ("r01-4", "PASS"),
            ("r01-5", "PASS"),
            ("r01-6", "PASS"),
            ("r01-9", "PASS"),
            ("r01-10", "PASS"),
            ("r05-1", "PASS"),
            ("r06-1", "PASS"),
            ("row", "AMBIGUOUS"),
            ("title", "AMBIGUOUS"),
            ("script", "AMBIGUOUS"),
            ("untyped", "SETTINGS NOT CHECKED"),
        ],
        "{told}"
    );
    assert_eq!(status, 1, "{told}");
}

#[test]
fn semicolons_of_excel_are_read_and_a_decimal_comma_is_said_and_not_guessed() {
    let Some(study) = study() else {
        return;
    };
    let good = [app("h-1", "climate", "b", "0.412"), script("h-4")];
    let written = |lines: &[Line], between: &str| {
        let mut text = HEAD.join(between) + "\n";
        for l in lines.iter().chain([&prepared()]) {
            // As Excel writes it: a cell with a separator in it is quoted.
            let cells: Vec<String> = (l.0.iter())
                .map(|v| {
                    if v.contains(between) {
                        format!("\"{v}\"")
                    } else {
                        v.clone()
                    }
                })
                .collect();
            text += &(cells.join(between) + "\n");
        }
        format!("\u{feff}{text}")
    };
    let text = written(&good, ";");
    assert!(text.contains(&format!("\"{RIGHT}\"")), "{text}");
    // A table of Excel writes a line of its own above the headings.
    let arabic = "\u{639}\u{645}\u{648}\u{62f}";
    for (between, word) in [
        (";", "Column"),
        (",", arabic),
        (";", "Spalte"),
        (";", "Field "),
    ] {
        let above: Vec<String> = (1..=HEAD.len()).map(|i| format!("{word}{i}")).collect();
        let text = written(&good, between).replacen('\u{feff}', "", 1);
        let text = format!("\u{feff}{}\n{text}", above.join(between));
        let (status, told, states) = accepted(&study.rscript, &study.folder, &text);
        assert_eq!(status, 0, "{word}: {told}");
        assert_eq!(states.len(), 2, "{told}");
    }
    let (status, told, states) = accepted(&study.rscript, &study.folder, &text);
    assert_eq!(status, 0, "{told}");
    assert_eq!(states.len(), 2, "{told}");

    // Any other line above the headings is not dropped: here a wrong number was sorted up there.
    let wrong = app("h-9", "climate", "b", "0.9");
    let sorted = written(std::slice::from_ref(&wrong), ";");
    let sorted = sorted.lines().nth(1).unwrap();
    let turned = "Column2;Column1".to_string();
    for first in [sorted, &turned] {
        let text = written(&good, ";").replacen('\u{feff}', "", 1);
        std::fs::write(
            study.folder.join("expected.csv"),
            format!("\u{feff}{first}\n{text}"),
        )
        .unwrap();
        let (status, told) = command(
            &study.rscript,
            &study.folder,
            &["accept.R", "pack", "expected.csv"],
        );
        assert_eq!(status, 1, "{told}");
        assert!(
            told.contains("put the headings on the first line"),
            "{told}"
        );
    }

    let commas = [
        good[0].clone().set("expected", "0,412"),
        good[1].clone().set("tolerance", "0,00005"),
    ];
    for between in [";", ","] {
        let (status, told, states) =
            accepted(&study.rscript, &study.folder, &written(&commas, between));
        assert_eq!(status, 2, "{told}");
        assert!(
            states.iter().all(|s| s.1 == "NO REFERENCE"),
            "{states:?} {told}"
        );
        assert!(
            told.contains("To look at: 2 lines have a comma in expected or tolerance"),
            "{told}"
        );
    }
}

#[test]
fn a_bootstrap_p_of_zero_is_not_below_one_divided_by_its_draws() {
    let Some(study) = study() else {
        return;
    };
    std::fs::write(
        study.folder.join(CSV),
        "effect,p_boot,p_cr2,people,draws\nbetween,0,0.0000001,186,199\nwithin,0,1,186,1000\nbelow,0,1,186,999\n",
    )
    .unwrap();
    let claim = |id: &str, column: &str, expected: &str, claim: &str| {
        script(id)
            .set("settings", "people=186")
            .set("column", column)
            .set("expected", expected)
            .set("claim", claim)
    };
    // The thesis of this study says "p < .05". 1 of 199 is .005.
    study.check(
        &[
            (claim("a", "p_boot", "0", "p < .05"), "PASS (R SCRIPT)"),
            (
                claim("b", "p_boot", "0", "p < .001"),
                "CLAIM HAS ANOTHER NUMBER",
            ),
            // 1 of 1000 is .001 itself, which can be said; 1 of 999 is above it. (The thesis lacks the words.)
            (
                claim("d", "p_boot", "0", "p < .001").set("row", "within"),
                "CLAIM NOT IN THESIS",
            ),
            (
                claim("e", "p_boot", "0", "p < .001").set("row", "below"),
                "CLAIM HAS ANOTHER NUMBER",
            ),
            // Not from draws, so held against the number itself.
            (
                claim("c", "p_cr2", "0.0000001", "p < .001"),
                "CLAIM NOT IN THESIS",
            ),
        ],
        1,
    );
}

/// A paragraph in the caption style, with these lines and line breaks between them.
fn captioned(lines: &[&str]) -> String {
    let runs: Vec<String> = lines.iter().map(|l| run_of(l)).collect();
    paragraph("a3", &runs.join("<w:r><w:br/></w:r>"))
}

#[test]
fn every_caption_of_a_paragraph_is_found_and_every_one_without_a_line_is_counted() {
    let two_figures = paragraph(
        "",
        &("<w:r><w:drawing></w:drawing></w:r>".to_string()
            + &run_of("Figure 4-1: Beds")
            + "<w:r><w:br/></w:r>"
            + &run_of("Figure 4-2: Paths")),
    );
    let paragraphs = [
        two_figures,
        captioned(&["Table 5-1: Water", "Table 5-2: Light"]),
        // One is understood and one is not: the paragraph is counted.
        paragraph(
            "",
            &(field("Figure", "Figure ", "6", ": Soils")
                + "<w:r><w:br/></w:r>"
                + &field("Figure", "Graph ", "7", "")),
        ),
        // A label of the author's own, in Latin and in Arabic letters, and a style without a known word.
        paragraph("a3", &field("Map", "Map ", "1", ": The garden")),
        numbered(
            "\u{635}\u{648}\u{631}\u{629}",
            "\u{635}\u{648}\u{631}\u{629} ",
            "2",
            "",
        ),
        paragraph(
            "a3",
            &(run_of("Graph 4-1") + "<w:r><w:tab/></w:r>" + &run_of("2020")),
        ),
        // An equation, and a line of a list of contents, are not asked for.
        paragraph("a3", &field("Equation", "Equation ", "3", "")),
        paragraph(
            "a9",
            &(run_of("Graph 9") + "<w:r><w:tab/></w:r>" + &run_of("7")),
        ),
    ];
    let Some(blank) = Blank::of(&listed_files().0, &paragraphs) else {
        return;
    };
    let targets: Vec<&str> = blank.targets().iter().map(|t| t.1).collect();
    assert_eq!(
        targets,
        [
            "Figure 4-1",
            "Figure 4-2",
            "Table 5-1",
            "Table 5-2",
            "Figure 6"
        ],
        "{}",
        blank.said
    );
    assert!(
        blank.said.contains("Not understood: 4 paragraphs"),
        "{}",
        blank.said
    );
}

#[test]
fn a_number_after_a_spaced_dash_belongs_to_the_caption_only_where_it_shows() {
    let paragraphs = [
        said("Table 2 - 12 items of the scale"),
        said("Table 3 \u{2013} 95% intervals"),
        said("Figure 1 - 3 groups compared"),
        said("Table 4 - 2: Means"),
        said("Table 4 - 3"),
        said("(Table 4 - 4) Means"),
        // A numbering field tells which digits are the number.
        numbered("Table", "Table 4 - ", "6", " Means of the plots"),
        numbered("Table", "Table ", "7", " - 12 items of the scale"),
    ];
    let Some(blank) = Blank::of(&listed_files().0, &paragraphs) else {
        return;
    };
    let targets: Vec<&str> = blank.targets().iter().map(|t| t.1).collect();
    assert_eq!(
        targets,
        [
            "Table 2",
            "Table 3",
            "Figure 1",
            "Table 4-2",
            "Table 4-3",
            "Table 4-4",
            "Table 4-6",
            "Table 7",
        ],
        "{}",
        blank.said
    );
}

/// As the app writes the settings of a result, with invented choices.
const CHOSEN: &str = r#"{
 "analysis": "regression",
 "request": {
  "analysis": "regression",
  "categories": [],
  "completeRows": false,
  "details": {
   "fillMeans": true,
   "level": 90,
   "oneSided": true
  },
  "further": {
   "count": null,
   "others": [],
   "split": false
  },
  "group": null,
  "map": null,
  "matters": 0.3,
  "method": "pearson",
  "missingCodes": [
   {
    "column": "V2",
    "value": 9
   }
  ],
  "only": {
   "column": "V4",
   "groups": 2,
   "text": "North"
  },
  "outcome": "V1",
  "paired": false,
  "ranks": false,
  "robust": false,
  "scheffe": false,
  "structure": {
   "constructs": [
    {
     "items": [
      "V1",
      "V2"
     ],
     "name": "A"
    },
    {
     "items": [
      "V3",
      "V4",
      "V5"
     ],
     "name": "B"
    }
   ],
   "paths": [
    [
     0,
     1
    ]
   ]
  },
  "theories": {},
  "variables": [
   "V2",
   "V3"
  ]
 },
 "code": {
  "checked_with_r": "4.3.3",
  "data_sha256": "ab",
  "file": "code.R",
  "numbers": 1,
  "only_r": true,
  "same": 1,
  "seeds": [
   "20261229"
  ]
 }
}
"#;

#[test]
fn every_choice_of_a_result_is_asked_for_and_held_against_it() {
    let mut index = String::from("\u{feff}");
    index += &quoted_line(&[
        "result", "numbers", "sha256", "analysis", "title", "people", "codebook", "plan",
        "evidence", "old",
    ]);
    let mut values = vec![];
    let cell: Vec<[&str; 5]> = vec![["Coefficients", "V2", "water", "b", "B"]];
    let mut files = result(
        "01",
        "regression",
        "Harvest",
        &cell,
        &mut index,
        &mut values,
    );
    // A title alone of its kind that a spreadsheet would make a date is no less spoiled.
    files.extend(result(
        "02",
        "descriptives",
        "3/4",
        &cell,
        &mut index,
        &mut values,
    ));
    files.push(file("results.csv", &index));
    for f in &mut files {
        if f.name == "results/01/settings.json" {
            f.text = CHOSEN.into();
        }
    }
    let Some(blank) = Blank::of(&files, &[said("Table 1: Harvest")]) else {
        return;
    };
    let numbers: Vec<&Vec<String>> = (blank.lines.iter())
        .filter(|l| l[at("cover")] == "app")
        .collect();
    assert_eq!(numbers.len(), 1, "{}", blank.said);
    assert_eq!(numbers[0][at("title")], "Harvest");
    // Nothing that stands empty, no "false" of what a regression cannot choose, and no method left over in it.
    let asked = [
        "people",
        "plan",
        "request.details.fillMeans",
        "request.details.level",
        "request.details.oneSided",
        "request.missingCodes.1.column",
        "request.missingCodes.1.value",
        "request.only.column",
        "request.only.text",
        "request.outcome",
        "request.robust",
        "request.structure.constructs.1.items",
        "request.structure.constructs.1.name",
        "request.structure.constructs.2.items",
        "request.structure.constructs.2.name",
        "request.structure.paths",
        "request.variables",
        "code.seeds",
    ];
    assert_eq!(
        numbers[0][at("settings")],
        asked.map(|k| format!("{k}=?")).join("; ")
    );

    let right = "people=186; plan=planned; request.categories=none; request.details.fillMeans=true; request.details.level=90; request.details.oneSided=TRUE; request.further.count=none; request.further.split=false; request.group=none; request.map=none; request.method=Pearson; request.missingCodes.1.column=V2; request.missingCodes.1.value=9; request.outcome=V1; request.structure.constructs.1.items=V1 + V2; request.structure.constructs.1.name=A; request.structure.constructs.2.items=V3+V4+V5; request.structure.constructs.2.name=B; request.structure.paths=0+1; request.only.column=V4; request.only.text=North; request.robust=false; request.variables=V2 + V3; code.seeds=20261229";
    let cases = [
        ("right", right.to_string(), "PASS"),
        // The app leaves this one out when it is not chosen.
        (
            "left-out",
            format!("{right}; request.details.contrasts=false"),
            "PASS",
        ),
        (
            "chosen",
            format!("{right}; request.details.contrasts=true"),
            "OTHER SETTINGS",
        ),
        // Any other key that is not there says nothing.
        (
            "absent",
            format!("{right}; request.further.times=false"),
            "OTHER SETTINGS",
        ),
        (
            "means",
            right.replace("fillMeans=true", "fillMeans=false"),
            "OTHER SETTINGS",
        ),
        (
            "word",
            right.replace("text=North", "text=north"),
            "OTHER SETTINGS",
        ),
        (
            "column",
            right.replace("column=V4", "column=v4"),
            "OTHER SETTINGS",
        ),
        // The same items in the same order, and one of them in the other construct.
        (
            "grouping",
            right
                .replace("1.items=V1 + V2", "1.items=V1+V2+V3")
                .replace("2.items=V3+V4+V5", "2.items=V4+V5"),
            "OTHER SETTINGS",
        ),
        // A title of one's own does not say the column.
        (
            "outcome",
            right.replace("outcome=V1", "outcome=V9"),
            "OTHER SETTINGS",
        ),
        // A regression draws nothing, so no start is known of it.
        (
            "seed",
            format!("{right}; request.details.seed=20251225"),
            "OTHER SETTINGS",
        ),
        // What stands empty is not asked for, and a plan that has it can still say it.
        (
            "written-in",
            format!("{right}; request.group=V7"),
            "OTHER SETTINGS",
        ),
        // Deleted: it passes, and is counted.
        (
            "deleted",
            right.replace("; request.only.text=North", ""),
            "PASS",
        ),
    ];
    let mut expected = quoted_line(&HEAD);
    for (id, settings, _) in &cases {
        let mut l = numbers[0].clone();
        for (name, text) in [
            ("id", *id),
            ("label", "confirmatory"),
            ("settings", settings),
            ("expected", &values[0].1),
            ("tolerance", "0.0000001"),
            ("source", "invented output"),
        ] {
            l[at(name)] = text.into();
        }
        expected += &quoted_line(&l.iter().map(String::as_str).collect::<Vec<_>>());
    }
    let (_, told, states) = accepted(&blank.rscript, &blank.folder, &expected);
    let states: Vec<(&str, &str)> = (states.iter())
        .map(|(a, b)| (a.as_str(), b.as_str()))
        .collect();
    assert_eq!(states, cases.map(|(id, _, state)| (id, state)), "{told}");
    assert!(
        told.contains("To look at: 1 lines leave out a setting that has a value in the pack"),
        "{told}"
    );

    // The numbers can all pass, and nothing is accepted before a person has looked at the preparation.
    let csv = |l: &[String]| quoted_line(&l.iter().map(String::as_str).collect::<Vec<_>>());
    let right_only = expected.lines().take(2).collect::<Vec<_>>().join("\n") + "\n";
    let mut looked = (blank.lines.iter())
        .find(|l| l[at("id")] == "W-preparation")
        .unwrap()
        .clone();
    looked[at("label")] = "confirmatory".into();
    for (seen, source, status) in [("", "", 2), ("yes", "codebook held against the plan", 0)] {
        looked[at("seen")] = seen.into();
        looked[at("source")] = source.into();
        let lines = format!("{right_only}{}", csv(&looked));
        let (ended, told, _) = accepted(&blank.rscript, &blank.folder, &lines);
        assert_eq!(ended, status, "{told}");
        assert!(!told.contains("leave out a setting"), "{told}");
    }
}

/// blank.R says what it asks for and accept.R what was left out: one rule, written in both.
#[test]
fn both_scripts_ask_for_the_same_settings() {
    let rule = |script: &str| {
        let script = script.replace("\r\n", "\n");
        let from = script.find("# --- What is asked for.").unwrap();
        let to = script
            .find("# --- The end of what is asked for. ---")
            .unwrap();
        script[from..to].to_string()
    };
    let blank = rule(include_str!("../../../../scripts/rehearsal/blank.R"));
    assert!(blank.contains("asked_keys <- function"));
    assert_eq!(
        blank,
        rule(include_str!("../../../../scripts/rehearsal/accept.R"))
    );
}

/// What is asked for and what the app leaves out, by the functions of the two scripts themselves.
#[test]
fn a_left_over_method_a_left_out_default_and_the_levels_of_the_app() {
    let Some(study) = study() else {
        return;
    };
    let needs: serde_json::Value =
        serde_json::from_str(include_str!("../../../resources/analyses/needs.json")).unwrap();
    let mut with_level: Vec<&str> = (needs.as_object().unwrap().iter())
        .filter(|(_, v)| v["level"] == true)
        .map(|(k, _)| k.as_str())
        .collect();
    with_level.sort_unstable();
    let code = r#"for (e in parse("accept.R", encoding = "UTF-8"))
  if (is.call(e) && identical(e[[1]], as.name("<-")) && deparse(e[[2]])[1] %in% c("NOT_ASKED", "CAN_BE_TRUE", "asked_keys", "BY_OMISSION", "LEVEL_KINDS", "DRAWN_KINDS", "left_out_value")) eval(e)
cat(sort(LEVEL_KINDS, method = "radix"), "\n")
says <- function(kind, ...) cat(sub("request.", "", asked_keys(c(request.method = "pearson", ...), kind, ""), fixed = TRUE), "\n")
says("correlation")
says("partial")
says("regression")
says("shake", request.shake.base = "correlation")
says("shake", request.shake.base = "regression")
left <- function(kind, key, ...) cat(left_out_value(paste0("request.", key), c(request.analysis = kind, ...), kind), "\n")
left("regression", "details.level")
left("descriptives", "details.level")
left("raters", "details.level", request.rating.task = "experts")
left("shake", "details.level", request.shake.base = "correlation")
left("mediation", "details.seed")
left("pls", "details.samples")
left("sem", "details.samples", request.details.ordered = "true")
left("moderation", "details.seed")
left("find_factors", "factoring.rule", request.factoring.count = "null")
left("find_factors", "factoring.rule", request.factoring.count = "3")
"#;
    std::fs::write(study.folder.join("asked.R"), code).unwrap();
    let (status, told) = command(&study.rscript, &study.folder, &["asked.R"]);
    assert_eq!(status, 0, "{told}");
    let lines: Vec<&str> = told.lines().map(str::trim).collect();
    assert_eq!(lines[0], with_level.join(" "));
    assert_eq!(
        lines[1..],
        [
            "people method",
            "people method",
            "people",
            "people method shake.base",
            "people shake.base",
            "95",
            "NA",
            "NA",
            "95",
            "20251225",
            "5000",
            "NA",
            "NA",
            "parallel",
            "NA",
        ]
    );
}

#[test]
fn a_line_without_a_label_is_named_and_no_words_of_the_person_are() {
    let Some(study) = study() else {
        return;
    };
    let of = |id: &str| line(id, &[("cover", "none")]).set("label", "");
    let came = study.run(&[
        app("good", "climate", "b", "0.412"),
        of("T-4-1").set("kind", "table").set("target", "Table 4-1"),
        of("my own words"),
        of("r01-12"),
    ]);
    assert_eq!(came.status, 1, "{}", came.said);
    assert!(
        (came.said).contains("Lines that have none of these: 3. With the id T-4-1, r01-12. In these rows of the file: 4."),
        "{}",
        came.said
    );
    assert!(!came.said.contains("my own"), "{}", came.said);
}

/// places.R uses every pattern once where there are no more of them than draws, and the row says so.
#[test]
fn the_example_of_the_guide_is_a_row_that_places_r_can_write() {
    let guide = include_str!("../../../../docs/CHAPTER-REHEARSAL.md");
    let examples: Vec<&str> = (guide.split('`'))
        .filter(|s| s.contains("clusters=") && s.contains("draws="))
        .collect();
    assert!(!examples.is_empty());
    for example in examples {
        let of = |key: &str| {
            (example.split("; "))
                .find_map(|p| p.strip_prefix(key)?.strip_prefix('='))
                .unwrap()
        };
        let patterns = 2_u64.pow(of("clusters").parse().unwrap());
        if patterns <= 9999 {
            assert_eq!(of("draws"), patterns.to_string(), "{example}");
            assert_eq!(of("seed"), "none", "{example}");
        }
    }
}

/// Without the line of the preparation nothing is accepted.
#[test]
fn nothing_is_accepted_before_a_person_has_seen_to_the_preparation() {
    let Some(study) = study() else {
        return;
    };
    let good = app("good", "climate", "b", "0.412");
    let quoted = |l: &Line| quoted_line(&l.0.iter().map(String::as_str).collect::<Vec<_>>());
    let other = prepared().set("id", "other").set("target", "Cleaning");
    for (lines, status, count_by_target) in [
        (vec![good.clone()], 2, false),
        (vec![good.clone(), other], 2, true),
        (vec![good.clone(), prepared()], 0, false),
    ] {
        let text = quoted_line(&HEAD) + &lines.iter().map(quoted).collect::<String>();
        std::fs::write(study.folder.join("expected.csv"), text).unwrap();
        let (ended, told) = command(
            &study.rscript,
            &study.folder,
            &["accept.R", "pack", "expected.csv"],
        );
        assert_eq!(ended, status, "{told}");
        // The line of the preparation alone makes nobody count by target; a line of another task does.
        assert_eq!(
            told.contains("belong to no target"),
            count_by_target,
            "{told}"
        );
        assert_eq!(
            told.contains("how the data were read and prepared"),
            status != 0,
            "{told}"
        );
    }
}
