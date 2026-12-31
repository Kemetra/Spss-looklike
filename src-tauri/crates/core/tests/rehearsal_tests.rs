//! `scripts/rehearsal/accept.R` on a small pack of invented numbers: each planted fault is caught, the
//! good line beside it passes, and nothing of the study is printed. The folder has a space and Arabic
//! letters in its name, as a researcher's own folder can.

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
            let path = folder.join("النتائج").join(&*entry.name().unwrap());
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            let mut bytes = vec![];
            entry.read_to_end(&mut bytes).unwrap();
            std::fs::write(path, bytes).unwrap();
        }
        std::fs::write(folder.join(CSV), DRAWS).unwrap();
        let mut thesis =
            zip::ZipWriter::new(std::fs::File::create(folder.join("الرسالة.docx")).unwrap());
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
        for l in lines {
            text += &(quoted(&mut l.0.iter().take(columns).map(String::as_str)) + "\n");
        }
        let expected = self.folder.join("expected.csv");
        std::fs::write(&expected, text).unwrap();
        let details = self.folder.join("details.csv");
        let _ = std::fs::remove_file(&details);
        let script =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scripts/rehearsal/accept.R");
        let done = Command::new(&self.rscript)
            .arg("--vanilla")
            .arg(script)
            .arg(self.folder.join("النتائج"))
            .arg(&expected)
            .arg(self.folder.join("الرسالة.docx"))
            .arg(format!("--details={}", details.display()))
            .args(more)
            .output()
            .unwrap();
        let said = String::from_utf8_lossy(&done.stdout).into_owned();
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
    assert!(!said.contains("Targets"), "{said}");
    // A file without the optional columns says the same.
    let plain = study.run_with(&good, NEEDED, &[]);
    assert_eq!(plain.status, 0, "{}", plain.said);
    // Only the fingerprint of the file is another one.
    let after = |told: &str| told.split_once('\n').unwrap().1.to_string();
    assert_eq!(after(&plain.said), after(&said));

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
    let tables = study.folder.join("النتائج/results/01/tables.csv");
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
    assert!(study.folder.join("النتائج").join(MANIFEST).exists());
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
    // What a person saw counts as passed.
    let said = study.check(&[(seen("j", "yes"), "SEEN BY A PERSON")], 0);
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
