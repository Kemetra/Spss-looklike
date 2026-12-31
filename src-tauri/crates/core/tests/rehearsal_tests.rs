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
        for l in lines {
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
        ],
        0,
    );
    assert!(said.contains("Targets, table: 1 of 1 passed"), "{said}");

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
fn set_up(folder: &Path, files: &[PackFile]) {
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
    for (name, text) in [
        ("word/document.xml", chapter_xml().as_str()),
        ("word/styles.xml", STYLES),
    ] {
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
    let said = String::from_utf8_lossy(&done.stdout).into_owned();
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
    set_up(&folder, &files);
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
            "people=186; plan=planned; request.method=pearson; request.ranks=false; request.robust=true",
        );
        let single = ["reliability", "regression"].contains(&l[at("analysis")].as_str());
        assert_eq!(l[at("title")].is_empty(), single, "{l:?}");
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
    let mut expected = quoted_line(&HEAD);
    for (i, l) in numbers.iter().enumerate() {
        let mut l = (*l).clone();
        if i >= 2 {
            let value = &values.iter().find(|(id, _)| *id == l[at("id")]).unwrap().1;
            l[at("label")] = "confirmatory".into();
            l[at("expected")] = value.clone();
            l[at("tolerance")] = "0.0000001".into();
            l[at("source")] = "invented output".into();
        }
        expected += &quoted_line(&l.iter().map(String::as_str).collect::<Vec<_>>());
    }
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
        told.contains(&format!("Expected numbers: {used} lines")),
        "{told}"
    );
    assert_eq!(status, 0, "{told}");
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
