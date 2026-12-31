//! scripts/rehearsal/places.R, run the way a person runs it: on the page "R scripts". The stored values come
//! from sources that share none of its code, on the same invented gardens: the CR2 errors, degrees of
//! freedom and p from clubSandwich, the bootstrap with every sign pattern from the numpy functions in
//! scripts/rehearsal/check_places.py (`--expected` prints them). Skipped where R is not installed.

use std::collections::HashMap;
use std::fs;
use std::time::{Duration, Instant};
use tempfile::{tempdir, TempDir};
use thesis_studio_core::r_jobs::{Block, Outcome, ScriptResult, ScriptStatus};
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::AppService;

const SCRIPT: &str = include_str!("../../../../scripts/rehearsal/places.R");
const GARDENS: &str = include_str!("data/places_gardens.csv");

/// b, se_cr2, df_cr2, p_cr2, t_boot, p_boot.
type Expected = [(&'static str, [f64; 6]); 3];

#[rustfmt::skip]
const BESIDE_REGIONS: Expected = [
    ("الماء", [0.26996457201564883, 0.3247971430109084, 4.553353520733438, 0.44724912090191277, 0.8236951068117147, 0.5390625]),
    ("التربة=طينية", [0.731278266617453, 0.7737184509293966, 5.235886489928204, 0.38612709756443636, 0.9879675704472569, 0.4375]),
    ("التربة=مختلطة", [0.9057245365879741, 0.508367212233073, 4.861494597818333, 0.13657670594902252, 1.8485214527864753, 0.13671875]),
];

#[rustfmt::skip]
const BESIDE_THE_GARDENS: Expected = [
    ("الماء", [0.6316855854365236, 0.34442566305823813, 4.517145491134446, 0.1323266711016497, 1.8977268712902118, 0.06640625]),
    ("التربة=طينية", [0.0729123134469673, 0.62183314758741, 5.0533085363509125, 0.9111769024710773, 0.11368620708596751, 0.9140625]),
    ("التربة=مختلطة", [-0.10302307665191456, 0.5717369384852414, 5.111999016448792, 0.8639270565056005, -0.16948191111877073, 0.84375]),
];

struct App {
    service: AppService,
    dir: TempDir,
}

/// `None` without R.
fn app() -> Option<App> {
    let found = find_rscript_executable(None);
    assert!(
        found.is_some() || std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none(),
        "R was not found"
    );
    found?;
    let dir = tempdir().unwrap();
    let mut service = AppService::open_in_memory(None).unwrap();
    service.set_library_root(dir.path().join("libraries"));
    Some(App { service, dir })
}

impl App {
    /// Runs places.R on `data`, with these lines in place of its block of settings.
    fn run(&self, data: &str, fixed: &str, factors: &str) -> ScriptResult {
        self.run_with(data, fixed, factors, "")
    }

    /// The same, with lines of settings that replace some of those.
    fn run_with(&self, data: &str, fixed: &str, factors: &str, other: &str) -> ScriptResult {
        let path = self.dir.path().join("حدائق.csv");
        fs::write(&path, data).unwrap();
        let token = self
            .service
            .open_dataset(path.to_str().unwrap(), None, None, None)
            .unwrap()
            .token;
        let start = SCRIPT.find("# ---- Settings").unwrap();
        let end = SCRIPT.find("# ---- End of settings").unwrap();
        let settings = format!(
            r#"result <- "المحصول"
factors <- {factors}
controls <- "العمر"
categories <- c()
fixed <- {fixed}
place <- "الحديقة"
test <- c()
level <- 0.95
weights <- "rademacher"
draws <- 9999
seed <- 1
statistic <- "CR1"
restricted <- TRUE
no_answer <- c()
{other}
"#
        );
        let code = format!("{}{settings}{}", &SCRIPT[..start], &SCRIPT[end..]);
        self.service.start_script(code, Some(&token)).unwrap();
        let deadline = Instant::now() + Duration::from_secs(120);
        loop {
            match self.service.r_job().unwrap().outcome {
                Some(Outcome::Script(result)) => return result,
                Some(other) => panic!("not a script result: {other:?}"),
                None => assert!(Instant::now() < deadline, "the job did not end"),
            }
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    /// The rows of places.csv by their first column, each cell by the name of its column.
    fn written(&self) -> HashMap<String, HashMap<String, String>> {
        let copy = self.dir.path().join("copy.csv");
        self.service
            .save_script_file("places.csv", copy.to_str().unwrap())
            .unwrap();
        let mut reader = csv::Reader::from_path(copy).unwrap();
        let headers = reader.headers().unwrap().clone();
        assert_eq!(&headers[0], "coefficient");
        reader
            .records()
            .map(|record| {
                let record = record.unwrap();
                let cells = headers.iter().zip(record.iter());
                let row = cells.map(|(h, c)| (h.to_string(), c.to_string()));
                (record[0].to_string(), row.collect())
            })
            .collect()
    }
}

const FACTORS: &str = r#"c("الماء", "التربة")"#;

#[test]
fn errors_and_bootstrap_agree_with_two_other_sources() {
    let Some(app) = app() else { return };
    for (fixed, name, expected) in [
        ("المنطقة", "region", BESIDE_REGIONS),
        ("الحديقة", "garden", BESIDE_THE_GARDENS),
    ] {
        let result = app.run(GARDENS, &format!("\"{fixed}\""), FACTORS);
        assert_eq!(result.status, ScriptStatus::Finished, "{result:?}");
        assert_eq!(result.files, ["places.csv"]);
        let rows = app.written();
        assert_eq!(rows.len(), expected.len(), "{rows:?}");
        for (coefficient, values) in expected {
            let row = &rows[coefficient];
            let columns = ["b", "se_cr2", "df_cr2", "p_cr2", "t_boot", "p_boot"];
            for (column, value) in columns.iter().zip(values) {
                let found: f64 = row[*column].parse().unwrap();
                assert!(
                    (found - value).abs() <= 1e-8 * value.abs().max(1.0),
                    "{name} {coefficient} {column}: {found} instead of {value}"
                );
            }
            for (column, value) in [
                ("people", "62"),
                ("clusters", "9"),
                ("result", "المحصول"),
                ("factors", "الماء+التربة"),
                ("controls", "العمر"),
                ("categories", ""),
                ("cluster", "الحديقة"),
                ("fixed", fixed),
                ("weights", "rademacher"),
                ("draws", "512"),
                ("enumerated", "yes"),
                ("failed", "0"),
                ("seed", "none"),
                ("null", "restricted"),
                ("statistic", "CR1"),
                ("level", "0.95"),
            ] {
                assert_eq!(row[column], value, "{name} {column}");
            }
        }
    }
}

#[test]
fn refuses_what_it_cannot_answer() {
    let Some(app) = app() else { return };
    let refusal = |data: &str, fixed: &str, factors: &str| {
        let result = app.run(data, fixed, factors);
        assert_eq!(result.status, ScriptStatus::Error, "{result:?}");
        assert!(result.files.is_empty());
        match result.blocks.last() {
            Some(Block::Error { text, .. }) => text.clone(),
            other => panic!("not an error: {other:?}"),
        }
    };
    let two: Vec<&str> = GARDENS
        .lines()
        .enumerate()
        .filter(|(i, line)| *i == 0 || line.contains(",g01,") || line.contains(",g02,"))
        .map(|(_, line)| line)
        .collect();
    let said = refusal(&two.join("\n"), r#""المنطقة""#, FACTORS);
    assert!(said.contains("At least 3"), "{said}");
    // Every garden lies in one region, so beside the gardens the region says nothing.
    let said = refusal(GARDENS, r#""الحديقة""#, r#""المنطقة""#);
    assert!(said.contains("beside the fixed effects"), "{said}");
    // accept.R splits its settings at ";", so such a name could not be asked for.
    let renamed = GARDENS.replacen("العمر", "العمر;2", 1);
    let said = refusal(&renamed, r#""المنطقة""#, r#"c("الماء", "العمر;2")"#);
    assert!(said.contains("Rename it"), "{said}");
}

fn said(result: &ScriptResult) -> String {
    assert_eq!(result.status, ScriptStatus::Finished, "{result:?}");
    result
        .blocks
        .iter()
        .filter_map(|b| match b {
            Block::Text { text, .. } => Some(text.as_str()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Six gardens, three of each arm, whose means are +1 or -1 about 10: under some sign patterns every arm is
/// all alike, so a draw has no variance, with a numerator of zero (0/0) or without (an infinite t).
fn two_arms(codes: [&str; 2]) -> String {
    let gardens = [
        (1, 1.0),
        (1, 1.0),
        (1, -1.0),
        (0, -1.0),
        (0, -1.0),
        (0, 1.0),
    ];
    let mut csv = String::from("المحصول,الماء,الحديقة\n");
    for (i, (arm, mean)) in gardens.into_iter().enumerate() {
        for part in [-0.5, -0.25, 0.25, 0.5] {
            let y = 10.0 + mean + part;
            csv.push_str(&format!("{y},{},g{i}\n", codes[arm]));
        }
    }
    csv
}

const ALONE: &str = "controls <- c()";

#[test]
fn a_draw_without_variance_counts_unless_it_is_nothing_over_nothing() {
    let Some(app) = app() else { return };
    let result = app.run_with(&two_arms(["0", "1"]), "c()", r#""الماء""#, ALONE);
    assert_eq!(result.status, ScriptStatus::Finished, "{result:?}");
    let row = &app.written()["الماء"];
    assert_eq!(row["draws"], "64");
    assert_eq!(row["failed"], "2");
    // Both from the numpy of check_places.py, which follows the definition.
    for (column, value) in [
        ("t_boot", 0.7731921410338597),
        ("p_boot", 0.7096774193548387),
    ] {
        let found: f64 = row[column].parse().unwrap();
        assert!((found - value).abs() <= 1e-9, "{column}: {found}");
    }
}

#[test]
fn the_lowest_p_is_said_only_with_the_null_imposed() {
    let Some(app) = app() else { return };
    let data = two_arms(["0", "1"]);
    let run = |restricted: &str| {
        let other = format!("{ALONE}\nlevel <- 0.99\nrestricted <- {restricted}");
        said(&app.run_with(&data, "c()", r#""الماء""#, &other))
    };
    assert!(run("TRUE").contains("cannot be below"));
    assert!(!run("FALSE").contains("cannot be below"));
}

#[test]
fn whole_numbers_are_written_as_digits() {
    let Some(app) = app() else { return };
    let other = format!("{ALONE}\ncategories <- \"الماء\"\nweights <- \"webb\"\ndraws <- 100000");
    let result = app.run_with(&two_arms(["100000", "200000"]), "c()", r#""الماء""#, &other);
    assert!(said(&result).contains("compared with 100000)"));
    let rows = app.written();
    let row = &rows["الماء=200000"];
    assert_eq!(row["draws"], "100000");
    assert_eq!(row["categories"], "الماء");
    assert_eq!(row["controls"], "");
}
