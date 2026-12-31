//! "Analyse my data": opening files, and results checked against published values of R's own
//! example data. Tests that need R are skipped where R is not installed.

use std::collections::BTreeSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tempfile::tempdir;
use thesis_studio_core::data_analysis::{
    run_analysis, AnalysisKind, CauseMap, Claim, Construct, CorrelationMethod, DataAnalysisRequest,
    DataAnalysisResult, Further, MapNode, MissingCode, Model, Question, ResultTable, Structure,
    Theory,
};
use thesis_studio_core::dataset::{
    load_built_in_csv, load_table_file, ColumnKind, Dataset, DatasetSummary,
};
use thesis_studio_core::export_docs::{simple_docx, SimpleBlock, SimpleDoc, SimpleTable};
use thesis_studio_core::look::{Look, LookStyle};
use thesis_studio_core::number_checks;
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::spss_file::open_sav;
use thesis_studio_core::{AppService, CoreError, CoreResult};

fn open_bytes(name: &str, bytes: &[u8]) -> CoreResult<Dataset> {
    let dir = tempdir().unwrap();
    let path = dir.path().join(name);
    fs::write(&path, bytes).unwrap();
    load_table_file(&path, None, None, None)
}

fn open_csv(text: &str) -> Dataset {
    open_bytes("data.csv", text.as_bytes()).unwrap()
}

fn error_code<T>(result: CoreResult<T>) -> String {
    match result.err().expect("expected an error") {
        CoreError::Data { code, .. } => code,
        other => panic!("not a data error: {other}"),
    }
}

fn names(data: &Dataset) -> Vec<&str> {
    data.summary
        .columns
        .iter()
        .map(|c| c.name.as_str())
        .collect()
}

#[test]
fn opens_the_csv_files_that_arabic_excel_writes() {
    let text = "النوع;الدرجة\nذكر;3,5\nأنثى;٤٫٢٥\n";
    // The older Windows-1256 encoding has no Arabic-Indic digits.
    let legacy = "النوع;الدرجة\nذكر;3,5\nأنثى;4,25\n";
    let (legacy, _, unmappable) = encoding_rs::WINDOWS_1256.encode(legacy);
    assert!(!unmappable);
    let utf16: Vec<u8> = [0xFF, 0xFE]
        .into_iter()
        .chain(text.encode_utf16().flat_map(u16::to_le_bytes))
        .collect();
    let with_mark = format!("\u{feff}{text}");

    for bytes in [
        legacy.as_ref(),
        &utf16,
        with_mark.as_bytes(),
        text.as_bytes(),
    ] {
        let data = open_bytes("data.csv", bytes).unwrap();
        assert_eq!(names(&data), ["النوع", "الدرجة"]);
        assert_eq!(data.columns[1].values, [Some(3.5), Some(4.25)]);
        assert_eq!(data.summary.preview[0], ["ذكر", "3.5"]);
    }
}

#[test]
fn explains_a_number_column_that_has_some_text() {
    let data = open_csv("age\n20\n21\n22\n23\n24\n25\n26\n27\n28\nunknown\n");
    let col = &data.summary.columns[0];
    assert_eq!(col.kind, ColumnKind::Text);
    assert_eq!(
        (col.stray_text[0].text.as_str(), col.stray_cells),
        ("unknown", 1)
    );

    let data = open_csv("v\ninf\nnan\n3\n");
    assert_eq!(data.summary.columns[0].kind, ColumnKind::Text);
}

#[test]
fn every_column_gets_its_own_name() {
    let data = open_csv("a,a,,\n1,2,3,\n4,5,6,\n");
    assert_eq!(names(&data), ["a", "a (2)", "(3)"]);
    let keys: Vec<_> = data.summary.columns.iter().map(|c| &c.key).collect();
    assert_eq!(keys, ["V1", "V2", "V3"]);
}

#[test]
fn counts_missing_cells_and_skips_blank_rows() {
    let data = open_csv("a,b\n1,x\n,\nNA,y\n3,\n");
    assert_eq!(data.summary.rows, 3);
    assert_eq!(data.summary.columns[0].missing, 1);
    assert_eq!(data.summary.columns[0].kind, ColumnKind::Numeric);
    assert_eq!(data.summary.columns[1].missing, 1);
}

/// A spreadsheet shows the same row numbers, whichever program ended the lines.
#[test]
fn rows_have_the_same_numbers_on_windows() {
    let text = "a,b\n1,x\n\n2,\"two\nlines\"\n3,y\n,\n4,z";
    for text in [text.to_string(), text.replace('\n', "\r\n")] {
        assert_eq!(open_csv(&text).row_numbers, [2, 4, 5, 7], "{text:?}");
    }
}

#[test]
fn refuses_empty_and_unknown_files() {
    assert_eq!(error_code(open_bytes("a.csv", b"")), "file_empty");
    assert_eq!(error_code(open_bytes("a.csv", b"a,b\n")), "file_empty");
    assert_eq!(error_code(open_bytes("a.pdf", b"x")), "not_a_table");
    assert_eq!(error_code(open_bytes("a.xyz", b"x")), "unsupported_file");
    assert_eq!(
        error_code(open_bytes("a.xlsx", b"not excel")),
        "file_damaged"
    );
    assert_eq!(
        error_code(load_table_file(
            Path::new("/nowhere/a.csv"),
            None,
            None,
            None
        )),
        "file_not_found"
    );
}

/// A workbook with an empty first sheet and the data in the second.
fn small_workbook() -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    let rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    let pkg = "http://schemas.openxmlformats.org/package/2006";
    let files = [
        (
            "[Content_Types].xml",
            format!(
                r#"<Types xmlns="{pkg}/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>"#
            ),
        ),
        (
            "_rels/.rels",
            format!(
                r#"<Relationships xmlns="{pkg}/relationships"><Relationship Id="r1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>"#
            ),
        ),
        (
            "xl/workbook.xml",
            format!(
                r#"<workbook xmlns="{ns}" xmlns:r="{rel}"><sheets><sheet name="Empty" sheetId="1" r:id="r1"/><sheet name="البيانات" sheetId="2" r:id="r2"/></sheets></workbook>"#
            ),
        ),
        (
            "xl/_rels/workbook.xml.rels",
            format!(
                r#"<Relationships xmlns="{pkg}/relationships"><Relationship Id="r1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="{rel}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>"#
            ),
        ),
        (
            "xl/worksheets/sheet1.xml",
            format!(r#"<worksheet xmlns="{ns}"><sheetData/></worksheet>"#),
        ),
        (
            "xl/worksheets/sheet2.xml",
            format!(
                r#"<worksheet xmlns="{ns}"><sheetData>
          <row r="1"><c r="A1" t="inlineStr"><is><t>المجموعة</t></is></c><c r="B1" t="inlineStr"><is><t>score</t></is></c></row>
          <row r="2"><c r="A2" t="inlineStr"><is><t>أ</t></is></c><c r="B2"><v>0.1</v></c></row>
          <row r="3"><c r="A3" t="inlineStr"><is><t>ب</t></is></c><c r="B3" t="e"><v>#DIV/0!</v></c></row>
        </sheetData></worksheet>"#
            ),
        ),
    ];
    for (name, text) in files {
        zip.start_file(name, zip::write::SimpleFileOptions::default())
            .unwrap();
        zip.write_all(text.as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

#[test]
fn opens_the_first_excel_sheet_that_has_data() {
    let data = open_bytes("book.xlsx", &small_workbook()).unwrap();
    assert_eq!(data.summary.sheet.as_deref(), Some("البيانات"));
    assert_eq!(data.summary.sheets, ["Empty", "البيانات"]);
    assert_eq!(names(&data), ["المجموعة", "score"]);
    assert_eq!(data.columns[1].values, [Some(0.1), None]);
}

fn rscript() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    if found.is_none() {
        assert!(
            std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none(),
            "R is required here but was not found"
        );
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

fn request(
    data: &Dataset,
    kind: AnalysisKind,
    outcome: &str,
    group: &str,
    variables: &[&str],
) -> DataAnalysisRequest {
    let key = |name: &str| {
        let i = names(data).iter().position(|n| *n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    DataAnalysisRequest {
        token: data.summary.token.clone(),
        analysis: kind,
        outcome: (!outcome.is_empty()).then(|| key(outcome)),
        group: (!group.is_empty()).then(|| key(group)),
        variables: variables.iter().map(|v| key(v)).collect(),
        method: Default::default(),
        complete_rows: false,
        robust: false,
        ranks: false,
        scheffe: false,
        paired: false,
        categories: vec![],
        missing_codes: vec![],
        model: None,
        structure: None,
        theories: vec![],
        map: None,
        question: None,
        shake: None,
        further: Default::default(),
        matters: None,
        event: None,
        second: None,
        factoring: None,
        rating: None,
        more: Default::default(),
        leave_out: vec![],
        only: None,
        details: Default::default(),
    }
}

#[track_caller]
fn close(result: &DataAnalysisResult, table: &str, row: usize, col: &str, expected: f64) {
    let t = result.tables.iter().find(|t| t.id == table).unwrap();
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    let got = t.rows[row].cells[c].unwrap();
    // Expected values are printed to a limited number of digits.
    assert!(
        (got - expected).abs() <= 6e-4 * expected.abs().max(0.1),
        "{table}[{row}].{col}: got {got}, expected {expected}"
    );
}

const SLEEP: &str = "extra,group\n0.7,1\n-1.6,1\n-0.2,1\n-1.2,1\n-0.1,1\n3.4,1\n3.7,1\n0.8,1\n0,1\n2,1\n1.9,2\n0.8,2\n1.1,2\n0.1,2\n-0.1,2\n4.4,2\n5.5,2\n1.6,2\n4.6,2\n3.4,2\n";

#[test]
fn two_groups_match_the_published_sleep_example() {
    let Some(r) = rscript() else { return };
    let data = open_csv(SLEEP);
    let req = request(&data, AnalysisKind::CompareGroups, "extra", "group", &[]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "group_stats", 0, "mean", 0.75);
    close(&res, "group_stats", 1, "mean", 2.33);
    close(&res, "t_test", 1, "t", -1.8608);
    close(&res, "t_test", 1, "df", 18.0);
    close(&res, "t_test", 1, "p", 0.07919);
    close(&res, "t_test", 0, "df", 17.776);
    close(&res, "t_test", 0, "p", 0.07939);
    close(&res, "t_test", 0, "ci_low", -3.3654832);
    close(&res, "t_test", 0, "ci_high", 0.2054832);
    // The interval of each group is that of t.test(x) on the group alone.
    close(&res, "group_ranges", 0, "ci_low", -0.5297804);
    close(&res, "group_ranges", 0, "ci_high", 2.0297804);
    close(&res, "group_ranges", 1, "ci_low", 0.8976775);
    close(&res, "group_ranges", 1, "ci_high", 3.7623225);
    assert_eq!(res.rows_used, 20);
}

/// The people of each group by their value, and that they come after every other table.
fn dots(res: &DataAnalysisResult) -> Vec<(String, f64)> {
    let first = res.tables.iter().position(|t| t.id == "group_dots");
    let last = &res.tables[first.unwrap_or(res.tables.len())..];
    assert!(last.iter().all(|t| t.id == "group_dots"));
    (last.iter())
        .map(|t| {
            let keys: Vec<&str> = t.columns.iter().map(|c| c.key.as_str()).collect();
            assert_eq!(keys, ["value", "people"]);
            let people = t.rows.iter().map(|r| r.cells[1].unwrap()).sum();
            (t.subject.as_ref().unwrap().names[0].clone(), people)
        })
        .collect()
}

#[test]
fn a_comparison_counts_the_people_behind_each_value_when_they_can_be_drawn() {
    let Some(r) = rscript() else { return };
    let csv = |people: usize, values: usize| {
        let row = |i: usize| format!("{},{}\n", i % values, ["a", "b", "c"][i % 3]);
        format!("score,team\n{}", (0..people).map(row).collect::<String>())
    };
    for (people, values, drawn) in [
        (100, 7, true),
        (400, 29, true),
        (401, 7, false),
        (100, 31, false),
    ] {
        let data = open_csv(&csv(people, values));
        let req = request(&data, AnalysisKind::CompareGroups, "score", "team", &[]);
        let res = run_analysis(&data, &req, &r).unwrap();
        let found = dots(&res);
        assert_eq!(found.len(), if drawn { 3 } else { 0 }, "{people} {values}");
        let stats = res.tables.iter().find(|t| t.id == "group_stats").unwrap();
        for ((name, people), row) in found.iter().zip(&stats.rows) {
            assert_eq!((name, Some(*people)), (&row.label.names[0], row.cells[0]));
        }
    }
}

const PLANT: &str = "weight,group\n4.17,ctrl\n5.58,ctrl\n5.18,ctrl\n6.11,ctrl\n4.50,ctrl\n4.61,ctrl\n5.17,ctrl\n4.53,ctrl\n5.33,ctrl\n5.14,ctrl\n4.81,trt1\n4.17,trt1\n4.41,trt1\n3.59,trt1\n5.87,trt1\n3.83,trt1\n6.03,trt1\n4.89,trt1\n4.32,trt1\n4.69,trt1\n6.31,trt2\n5.12,trt2\n5.54,trt2\n5.50,trt2\n5.37,trt2\n5.29,trt2\n4.92,trt2\n6.15,trt2\n5.80,trt2\n5.26,trt2\n";

#[test]
fn three_groups_match_the_published_plant_growth_example() {
    let Some(r) = rscript() else { return };
    let data = open_csv(PLANT);
    let req = request(&data, AnalysisKind::CompareGroups, "weight", "group", &[]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "anova", 0, "f", 4.846);
    close(&res, "anova", 0, "p", 0.01591);
    close(&res, "anova", 1, "ss", 10.49209);
    // Published as trt1-ctrl, trt2-ctrl, trt2-trt1; here the sign is the other way round.
    close(&res, "tukey", 0, "diff", 0.371);
    close(&res, "tukey", 0, "p", 0.3908711);
    close(&res, "tukey", 1, "p", 0.1979960);
    close(&res, "tukey", 2, "p", 0.0120064);
    close(&res, "tukey", 2, "ci_low", -1.5562);
    let tukey = res.tables.iter().find(|t| t.id == "tukey").unwrap();
    assert_eq!(tukey.rows[2].label.names, ["trt1", "trt2"]);
}

#[test]
fn regression_matches_the_published_cars_example() {
    let Some(r) = rscript() else { return };
    let data = open_csv("speed,dist\n4,2\n4,10\n7,4\n7,22\n8,16\n9,10\n10,18\n10,26\n10,34\n11,17\n11,28\n12,14\n12,20\n12,24\n12,28\n13,26\n13,34\n13,34\n13,46\n14,26\n14,36\n14,60\n14,80\n15,20\n15,26\n15,54\n16,32\n16,40\n17,32\n17,40\n17,50\n18,42\n18,56\n18,76\n18,84\n19,36\n19,46\n19,68\n20,32\n20,48\n20,52\n20,56\n20,64\n22,66\n23,54\n24,70\n24,92\n24,93\n24,120\n25,85\n");
    let req = request(&data, AnalysisKind::Regression, "dist", "", &["speed"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "coefficients", 0, "b", -17.5791);
    close(&res, "coefficients", 1, "b", 3.9324);
    close(&res, "coefficients", 1, "se", 0.4155);
    close(&res, "coefficients", 1, "t", 9.464);
    close(&res, "coefficients", 1, "beta", 0.8068949);
    close(&res, "model", 0, "r2", 0.6511);
    close(&res, "model", 0, "adj_r2", 0.6438);
    close(&res, "anova", 0, "f", 89.57);

    // Python's statsmodels 0.14: OLS(...).fit(cov_type="HC3", use_t=True).
    let robust = DataAnalysisRequest {
        robust: true,
        ..req.clone()
    };
    let res = run_analysis(&data, &robust, &r).unwrap();
    assert!(res.robust);
    close(&res, "coefficients", 0, "se", 5.93180332);
    close(&res, "coefficients", 1, "b", 3.93240876);
    close(&res, "coefficients", 1, "se", 0.42753722);
    close(&res, "coefficients", 1, "ci_low", 3.07278757);
    close(&res, "coefficients", 1, "ci_high", 4.79202995);
    close(&res, "robust_test", 0, "f", 84.5998228);
    close(&res, "anova", 0, "f", 89.57);

    // The only person of a group has no spread to measure.
    let alone = open_csv("y,city\n1,a\n2,a\n4,a\n3,b\n5,b\n9,c\n");
    let mut req = request(&alone, AnalysisKind::Regression, "y", "", &["city"]);
    run_analysis(&alone, &req, &r).unwrap();
    req.robust = true;
    assert_eq!(
        error_code(run_analysis(&alone, &req, &r)),
        "robust_unavailable"
    );

    let req = request(&data, AnalysisKind::Correlation, "", "", &["speed", "dist"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "correlation_pairs", 0, "r", 0.8068949);
    // R prints 0.6816422 and 0.8862106 for cor.test(speed, dist).
    close(&res, "correlation_pairs", 0, "ci_low", 0.6816422);
    close(&res, "correlation_pairs", 0, "ci_high", 0.8862106);
}

#[test]
fn regression_compares_text_groups_with_the_first_one() {
    let Some(r) = rscript() else { return };
    let data = open_csv(PLANT);
    let req = request(&data, AnalysisKind::Regression, "weight", "", &["group"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "coefficients", 1, "b", -0.371);
    close(&res, "coefficients", 2, "b", 0.494);
    let t = res.tables.iter().find(|t| t.id == "coefficients").unwrap();
    assert_eq!(t.rows[1].label.names, ["trt1"]);
    let note = res
        .notes
        .iter()
        .find(|n| n.code == "reference_group")
        .unwrap();
    assert_eq!(note.detail.names, ["ctrl"]);
}

const ATTITUDE: &str = "rating,complaints,privileges,learning,raises,critical,advance\n43,51,30,39,61,92,45\n63,64,51,54,63,73,47\n71,70,68,69,76,86,48\n61,63,45,47,54,84,35\n81,78,56,66,71,83,47\n43,55,49,44,54,49,34\n58,67,42,56,66,68,35\n71,75,50,55,70,66,41\n72,82,72,67,71,83,31\n67,61,45,47,62,80,41\n64,53,53,58,58,67,34\n67,60,47,39,59,74,41\n69,62,57,42,55,63,25\n68,83,83,45,59,77,35\n77,77,54,72,79,77,46\n81,90,50,72,60,54,36\n74,85,64,69,79,79,63\n65,60,65,75,55,80,60\n65,70,46,57,75,85,46\n50,58,68,54,64,78,52\n50,40,33,34,43,64,33\n64,61,52,62,66,80,41\n53,66,52,50,63,80,37\n40,37,42,58,50,57,49\n63,54,42,48,66,75,33\n66,77,66,63,88,76,72\n78,75,58,74,80,78,49\n48,57,44,45,51,83,38\n85,85,71,71,77,74,55\n82,82,39,59,64,78,39\n";

#[test]
fn reliability_matches_the_published_attitude_example() {
    let Some(r) = rscript() else { return };
    let data = open_csv(ATTITUDE);
    let all = names(&data);
    let req = request(&data, AnalysisKind::Reliability, "", "", &all);
    let res = run_analysis(&data, &req, &r).unwrap();
    // psych::alpha(attitude) prints raw alpha 0.84.
    let t = res.tables.iter().find(|t| t.id == "reliability").unwrap();
    let alpha = t.rows[0].cells[0].unwrap();
    assert!((alpha - 0.84).abs() < 0.005, "alpha {alpha}");
}

#[test]
fn points_out_a_reverse_worded_item() {
    let Some(r) = rscript() else { return };
    let data = open_csv("a,b,c,d\n1,2,5,1\n2,2,4,2\n3,3,3,3\n4,5,2,5\n5,4,1,4\n5,5,1,5\n");
    let req = request(
        &data,
        AnalysisKind::Reliability,
        "",
        "",
        &["a", "b", "c", "d"],
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    let flagged: Vec<_> = res
        .notes
        .iter()
        .filter(|n| n.code == "reversed_item")
        .flat_map(|n| &n.detail.names)
        .collect();
    assert_eq!(flagged, ["c"]);
}

#[test]
fn the_result_that_assumes_nothing_about_spread_comes_first() {
    let Some(r) = rscript() else { return };
    let data = open_csv(PLANT);
    let req = request(&data, AnalysisKind::CompareGroups, "weight", "group", &[]);
    let res = run_analysis(&data, &req, &r).unwrap();
    let ids: Vec<_> = res.tables.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(
        ids,
        [
            "group_stats",
            "welch_anova",
            "games_howell",
            "anova",
            "tukey",
            "effect_size",
            "levene",
            // One for each group, for the drawing on the screen alone.
            "group_dots",
            "group_dots",
            "group_dots"
        ]
    );
}

#[test]
fn confirmed_no_answer_codes_are_left_out() {
    let Some(r) = rscript() else { return };
    let data = open_csv("age,score\n20,1\n30,2\n40,3\n999,4\n");
    assert_eq!(data.summary.columns[0].suspect_codes, [999.0]);
    assert!(data.summary.columns[1].suspect_codes.is_empty());
    let mut req = request(&data, AnalysisKind::Descriptives, "", "", &["age"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "descriptives", 0, "max", 999.0);
    req.missing_codes = vec![MissingCode {
        column: "V1".into(),
        value: 999.0,
    }];
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "descriptives", 0, "mean", 30.0);
    close(&res, "descriptives", 0, "missing", 1.0);
}

#[test]
fn quartiles_follow_the_spss_definition() {
    let Some(r) = rscript() else { return };
    // Type 6 puts the quartiles of 1..=8 at positions 2.25 and 6.75.
    let data = open_csv("x,y\n1,1\n2,1\n3,1\n4,1\n5,1\n,1\n6,1\n7,1\n8,1\n");
    let req = request(&data, AnalysisKind::Descriptives, "", "", &["x"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "descriptives", 0, "q1", 2.25);
    close(&res, "descriptives", 0, "q3", 6.75);
    close(&res, "descriptives", 0, "missing", 1.0);
}

#[test]
fn correlation_can_be_limited_to_complete_rows() {
    let Some(r) = rscript() else { return };
    let data = open_csv("a,b,c\n1,2,1\n2,1,3\n3,4,2\n4,3,NA\n5,6,5\n");
    let mut req = request(&data, AnalysisKind::Correlation, "", "", &["a", "b", "c"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "correlation_pairs", 0, "n", 5.0);
    req.complete_rows = true;
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "correlation_pairs", 0, "n", 4.0);
    assert_eq!(res.rows_used, 4);
}

#[test]
fn spearman_treats_scores_that_are_equal_on_paper_as_ties() {
    let Some(r) = rscript() else { return };
    // 0.1 + 0.2 is stored as 0.30000000000000004, which is how an averaged score arrives.
    let data = open_csv("a,b\n0.1,1\n0.30000000000000004,2\n0.3,3\n0.5,4\n");
    let mut req = request(&data, AnalysisKind::Correlation, "", "", &["a", "b"]);
    req.method = CorrelationMethod::Spearman;
    let res = run_analysis(&data, &req, &r).unwrap();
    // Ranks 1, 2.5, 2.5, 4 against 1, 2, 3, 4 give 4.5 / sqrt(4.5 * 5).
    close(&res, "correlation_pairs", 0, "r", 0.9486833);
}

#[test]
fn number_codes_can_be_used_as_categories() {
    let Some(r) = rscript() else { return };
    let data = open_csv("y,city\n1,1\n2,1\n3,1\n9,2\n8,2\n7,2\n4,3\n5,3\n6,3\n");
    let mut req = request(&data, AnalysisKind::Regression, "y", "", &["city"]);
    req.categories = req.variables.clone();
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "coefficients", 1, "b", 6.0);
    close(&res, "coefficients", 2, "b", 3.0);
}

#[test]
fn several_correlations_also_get_an_adjusted_p() {
    let Some(r) = rscript() else { return };
    let data = open_csv(ATTITUDE);
    let req = request(
        &data,
        AnalysisKind::Correlation,
        "",
        "",
        &["rating", "complaints", "critical"],
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    let t = res
        .tables
        .iter()
        .find(|t| t.id == "correlation_pairs")
        .unwrap();
    let col = |k: &str| t.columns.iter().position(|c| c.key == k).unwrap();
    let smallest = t.rows[0].cells[col("p")].unwrap();
    let adjusted = t.rows[0].cells[col("p_holm")].unwrap();
    assert!((adjusted / smallest - 3.0).abs() < 1e-9);
}

#[test]
fn descriptives_count_each_answer() {
    let Some(r) = rscript() else { return };
    let data = open_csv("النوع,العمر\nذكر,20\nأنثى,30.5\nأنثى,\nأنثى,41\n");
    let req = request(
        &data,
        AnalysisKind::Descriptives,
        "",
        "",
        &["النوع", "العمر"],
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "descriptives", 0, "mean", 30.5);
    close(&res, "descriptives", 0, "missing", 1.0);
    let t = res.tables.iter().find(|t| t.id == "frequencies").unwrap();
    assert_eq!(t.subject.as_ref().unwrap().names, ["النوع"]);
    assert_eq!(t.rows[0].label.names, ["أنثى"]);
    assert_eq!(t.rows[0].cells[..2], [Some(3.0), Some(75.0)]);
}

#[test]
fn problems_in_the_data_get_a_plain_reason() {
    let Some(r) = rscript() else { return };
    let data = open_csv("y,same,one,tiny,word\n1,5,a,a,x\n2,5,a,b,y\n3,5,a,b,x\n4,5,a,b,y\n");
    let run = |kind, outcome: &str, group: &str, vars: &[&str]| {
        run_analysis(&data, &request(&data, kind, outcome, group, vars), &r)
    };
    use AnalysisKind::*;
    let code = |res| error_code(res);
    assert_eq!(code(run(CompareGroups, "y", "one", &[])), "need_two_groups");
    assert_eq!(
        code(run(CompareGroups, "y", "tiny", &[])),
        "group_too_small"
    );
    assert_eq!(
        code(run(CompareGroups, "same", "word", &[])),
        "constant_column"
    );
    assert_eq!(code(run(CompareGroups, "word", "y", &[])), "not_numeric");
    assert_eq!(
        code(run(Correlation, "", "", &["y", "same"])),
        "constant_column"
    );
    assert_eq!(code(run(Correlation, "", "", &["y"])), "choose_columns");
    assert_eq!(code(run(Regression, "y", "", &["same"])), "constant_column");
    assert_eq!(
        code(run(Regression, "y", "", &["tiny", "word", "one"])),
        "constant_column"
    );
}

#[test]
fn a_result_never_comes_from_a_file_opened_later() {
    let Some(r) = rscript() else { return };
    let data = open_csv(SLEEP);
    let mut req = request(&data, AnalysisKind::CompareGroups, "extra", "group", &[]);
    req.token = "older".into();
    assert_eq!(error_code(run_analysis(&data, &req, &r)), "file_changed");
}

#[test]
fn opens_the_spss_file_that_ships_with_r() {
    let Some(r) = rscript() else { return };
    let out = std::process::Command::new(&r)
        .args([
            "--vanilla",
            "-e",
            "cat(system.file('files','electric.sav',package='foreign'))",
        ])
        .output()
        .unwrap();
    let path = String::from_utf8(out.stdout).unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let summary = svc.open_dataset(&path, None, None, None).unwrap();
    assert_eq!(summary.rows, 240);
    assert_eq!(summary.columns.len(), 13);
    let col = &summary.columns[1];
    assert_eq!(col.name, "FIRSTCHD");
    assert_eq!(col.description.as_deref(), Some("FIRST CHD EVENT"));
    assert_eq!(summary.preview[0][1], "NONFATALMI");
}

#[test]
fn the_word_file_reads_right_to_left_in_arabic() {
    let doc = |locale: &str| SimpleDoc {
        locale: locale.into(),
        title: "مقارنة <أ> & ب".into(),
        paragraphs: vec!["جملة".into()],
        tables: vec![SimpleTable {
            own: false,
            title: "جدول".into(),
            heads: vec![],
            term: None,
            headers: vec!["العدد".into()],
            rows: vec![vec!["5".into()]],
            numbers: vec![],
            ..Default::default()
        }],
        pictures: vec![],
        answer: false,
        footnotes: vec![],
        blocks: vec![],
        ..Default::default()
    };
    let xml = |locale: &str| {
        let bytes = simple_docx(&[doc(locale)], &Look::default()).unwrap();
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
        let mut file = zip.by_name("word/document.xml").unwrap();
        let mut text = String::new();
        std::io::Read::read_to_string(&mut file, &mut text).unwrap();
        text
    };
    assert!(xml("ar").contains("<w:bidiVisual/>"));
    assert!(xml("ar").contains("مقارنة &lt;أ&gt; &amp; ب"));
    assert!(!xml("en").contains("<w:bidiVisual/>"));
}

/// Reads the data block (from line 61) of a NIST Statistical Reference Dataset.
fn nist(file: &str, header: &str) -> Dataset {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/nist")
        .join(file);
    let mut csv = format!("{header}\n");
    for line in fs::read_to_string(path).unwrap().lines().skip(60) {
        let cells: Vec<&str> = line.split_whitespace().collect();
        if cells.len() == 2 {
            csv += &format!("{}\n", cells.join(","));
        }
    }
    open_csv(&csv)
}

fn cell(result: &DataAnalysisResult, table: &str, row: usize, col: &str) -> f64 {
    let t = result.tables.iter().find(|t| t.id == table).unwrap();
    let c = t.columns.iter().position(|c| c.key == col).unwrap();
    t.rows[row].cells[c].unwrap()
}

#[track_caller]
fn certified(got: f64, expected: f64) {
    let error = ((got - expected) / expected).abs();
    assert!(error <= 1e-8, "got {got}, certified {expected}");
}

#[test]
fn anova_meets_the_nist_certified_values() {
    let Some(r) = rscript() else { return };
    let run = |file| {
        let data = nist(file, "group,y");
        let req = request(&data, AnalysisKind::CompareGroups, "y", "group", &[]);
        run_analysis(&data, &req, &r)
    };
    let res = run("SiRstv.dat").unwrap();
    certified(cell(&res, "anova", 0, "f"), 1.18046237440255);
    certified(cell(&res, "anova", 1, "ss"), 2.16636560000000E-01);
    let res = run("SmLs04.dat").unwrap();
    certified(cell(&res, "anova", 0, "f"), 21.0);
    // With two groups, t squared equals F.
    let res = run("AtmWtAg.dat").unwrap();
    certified(cell(&res, "t_test", 1, "t").powi(2), 1.59467335677930E+01);
    // Differences in the 13th digit are refused instead of computed wrongly.
    assert_eq!(error_code(run("SmLs07.dat")), "constant_column");
}

#[test]
fn regression_meets_the_nist_certified_values() {
    let Some(r) = rscript() else { return };
    let data = nist("Norris.dat", "y,x");
    let req = request(&data, AnalysisKind::Regression, "y", "", &["x"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    certified(cell(&res, "coefficients", 0, "b"), -0.262323073774029);
    certified(cell(&res, "coefficients", 1, "b"), 1.00211681802045);
    certified(cell(&res, "coefficients", 1, "se"), 0.429796848199937E-03);

    let data = open_csv(include_str!("../../../resources/checks/longley.csv"));
    let predictors = &names(&data)[1..];
    let req = request(&data, AnalysisKind::Regression, "TOTEMP", "", predictors);
    let res = run_analysis(&data, &req, &r).unwrap();
    for (row, expected) in [
        -3482258.63459582,
        15.0618722713733,
        -0.358191792925910E-01,
        -2.02022980381683,
        -1.03322686717359,
        -0.511041056535807E-01,
        1829.15146461355,
    ]
    .into_iter()
    .enumerate()
    {
        certified(cell(&res, "coefficients", row, "b"), expected);
    }
}

#[test]
fn letters_of_a_csv_file_can_be_read_another_way() {
    let dir = tempdir().unwrap();
    let path = dir.path().join("data.csv");
    let (bytes, ..) = encoding_rs::WINDOWS_1256.encode("النوع,x\nذكر,1\n");
    fs::write(&path, &bytes).unwrap();
    let found = load_table_file(&path, None, None, None).unwrap();
    assert_eq!(found.summary.encoding.as_deref(), Some("windows-1256"));
    let other = load_table_file(&path, None, Some("windows-1252"), None).unwrap();
    assert_ne!(names(&other)[0], "النوع");
    let back = load_table_file(&path, None, Some("windows-1256"), None).unwrap();
    assert_eq!(names(&back)[0], "النوع");
    assert!(load_table_file(&path, None, Some("nonsense"), None).is_err());
}

#[test]
fn looking_at_a_file_leaves_the_open_one_alone() {
    let Some(_) = rscript() else { return };
    let dir = tempdir().unwrap();
    let path = |name: &str, text: &str| {
        let p = dir.path().join(name);
        fs::write(&p, text).unwrap();
        p.display().to_string()
    };
    let (first, second) = (path("a.csv", "x\n1\n2\n3\n"), path("b.csv", "x\n7\n8\n9\n"));
    let svc = AppService::open_in_memory(None).unwrap();
    let mean = |token: &str| {
        let req =
            serde_json::json!({"token": token, "analysis": "descriptives", "variables": ["V1"]});
        svc.run_data_analysis(&serde_json::from_value(req).unwrap())
            .map(|r| r.tables[0].rows[0].cells[2])
    };
    let open = svc.open_dataset(&first, None, None, None).unwrap();
    let seen = svc.preview_dataset(&second, None, None, None).unwrap();
    assert_eq!(mean(&open.token).unwrap(), Some(2.0));
    // What was seen is what opens, even if the file is gone by then.
    fs::remove_file(&second).unwrap();
    assert_eq!(
        error_code(svc.open_previewed_dataset("older")),
        "file_changed"
    );
    assert_eq!(mean(&open.token).unwrap(), Some(2.0));
    fs::write(&second, "x\n7\n8\n9\n").unwrap();
    let seen_again = svc.preview_dataset(&second, None, None, None).unwrap();
    assert_eq!(seen.summary.sha256, seen_again.summary.sha256);
    svc.open_previewed_dataset(&seen_again.summary.token)
        .unwrap();
    assert_eq!(mean(&seen_again.summary.token).unwrap(), Some(8.0));
    assert_eq!(error_code(mean(&open.token)), "file_changed");
}

#[test]
fn repeating_on_another_file_leaves_the_open_one_alone() {
    let Some(_) = rscript() else { return };
    let dir = tempdir().unwrap();
    let path = |name: &str, text: &str| {
        let p = dir.path().join(name);
        fs::write(&p, text).unwrap();
        p.display().to_string()
    };
    let (first, second) = (
        path("a.csv", "x\n1\n2\n3\n"),
        path("b.csv", "x\n7\n8\n99\n"),
    );
    let svc = AppService::open_in_memory(None).unwrap();
    let mean = |token: &str| {
        let req =
            serde_json::json!({"token": token, "analysis": "descriptives", "variables": ["V1"]});
        svc.run_data_analysis(&serde_json::from_value(req).unwrap())
            .map(|r| r.tables[0].rows[0].cells[2])
    };
    let open = svc.open_dataset(&first, None, None, None).unwrap();
    let other = svc
        .open_repeat_dataset(Some(&second), None, None, None, "en")
        .unwrap();
    let without_code = serde_json::json!({"missing": [{"column": "V1", "value": 99}], "codings": [], "axes": [], "words": {"coded": "number", "reversed": "reversed"}});
    let prepared = svc
        .prepare_dataset(&other.token, &serde_json::from_value(without_code).unwrap())
        .unwrap();
    assert_eq!(mean(&prepared.token).unwrap(), Some(7.5));
    assert_eq!(mean(&open.token).unwrap(), Some(2.0));
    assert_eq!(error_code(mean(&other.token)), "file_changed");
    let sample = svc
        .open_repeat_dataset(None, None, None, None, "ar")
        .unwrap();
    assert_eq!(sample.rows, 120);
}

#[test]
fn the_sample_is_the_same_questionnaire_in_both_languages() {
    let svc = AppService::open_in_memory(None).unwrap();
    let ar = svc.open_sample_dataset(None, "ar").unwrap();
    let en = svc.open_sample_dataset(None, "en").unwrap();
    assert!(ar.file_name.contains("خيالية") && en.file_name.contains("fictional"));
    assert_eq!((ar.rows, ar.columns.len()), (120, 19));
    for (a, e) in ar.columns.iter().zip(&en.columns) {
        assert_eq!((a.valid, a.distinct, a.kind), (e.valid, e.distinct, e.kind));
    }
    assert_eq!(ar.columns[1].suspect_codes, [99.0]);
}

#[test]
fn the_years_of_the_sample_stand_in_their_order_and_older_work_keeps_its_own() {
    let svc = AppService::open_in_memory(None).unwrap();
    let years = |s: &DatasetSummary| -> Vec<String> {
        (s.columns[2].answers.iter())
            .map(|a| a.text.clone())
            .collect()
    };
    let new = thesis_studio_core::table_file::Reading {
        answer_order: thesis_studio_core::order::LATEST,
        as_written: true,
        names_apart: true,
        ..Default::default()
    };
    let now = svc.open_sample_dataset(Some(new), "ar").unwrap();
    assert_eq!(years(&now), ["الأول", "الثاني", "الثالث"]);
    // What is kept of it, the first way that knows this order and nothing else, brings it back.
    let kept = now.reading.unwrap();
    let only_order = thesis_studio_core::table_file::Reading {
        answer_order: 1,
        ..Default::default()
    };
    assert_eq!(kept, only_order);
    let again = svc
        .open_repeat_dataset(None, None, None, Some(kept), "ar")
        .unwrap();
    assert_eq!(years(&again), years(&now));
    // Work from before says nothing about an order.
    let before = svc.open_sample_dataset(None, "ar").unwrap();
    assert_eq!(years(&before), ["الأول", "الثالث", "الثاني"]);
    assert_eq!((before.reading, &before.contents), (None, &now.contents));
    // The English years have the same order by the alphabet, so nothing changes there.
    for reading in [None, Some(new)] {
        let english = svc.open_sample_dataset(reading, "en").unwrap();
        assert_eq!(years(&english), ["First", "Second", "Third"]);
    }
}

#[test]
fn work_in_progress_survives_closing_the_app() {
    let dir = tempdir().unwrap();
    let db = dir.path().join("app.sqlite");
    let work = serde_json::json!({"path": "C:\\بيانات.csv", "choices": {"chosen": ["V1"]}});
    {
        let svc = AppService::open(&db, None).unwrap();
        assert_eq!(svc.load_analysis_session().unwrap(), None);
        svc.save_analysis_session(Some(&serde_json::json!({"old": true})))
            .unwrap();
        svc.save_analysis_session(Some(&work)).unwrap();
    }
    let svc = AppService::open(&db, None).unwrap();
    assert_eq!(svc.load_analysis_session().unwrap(), Some(work));
    svc.save_analysis_session(None).unwrap();
    assert_eq!(svc.load_analysis_session().unwrap(), None);
    let huge = serde_json::json!("x".repeat(2 * 1024 * 1024));
    assert!(svc.save_analysis_session(Some(&huge)).is_err());
}

/// Columns of the model are given by name.
fn model_request(
    data: &Dataset,
    outcome: &str,
    focal: &str,
    mediators: &[&str],
    moderator: Option<&str>,
) -> DataAnalysisRequest {
    let key = |name: &str| {
        let i = names(data).iter().position(|n| *n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    let kind = match moderator {
        Some(_) => AnalysisKind::Moderation,
        None => AnalysisKind::Mediation,
    };
    let mut req = request(data, kind, outcome, "", &[]);
    req.model = Some(Model {
        focal: key(focal),
        mediators: mediators.iter().map(|m| key(m)).collect(),
        moderator: moderator.map(key),
        ..Default::default()
    });
    req
}

// The expected values of these tests come from statsmodels, and the interval from 40,000 bootstrap
// samples drawn and refitted in Python.
#[test]
fn mediation_matches_statsmodels_on_the_attitude_example() {
    let Some(r) = rscript() else { return };
    let data = open_csv(ATTITUDE);
    let mut req = model_request(&data, "rating", "complaints", &["learning"], None);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "indirect", 0, "b", 0.11109218);
    let t = res.tables.iter().find(|t| t.id == "indirect").unwrap();
    assert_eq!(
        t.rows[0].label.names,
        ["complaints", "learning", "rating"],
        "the route in its order"
    );
    let cell = |col| t.rows[0].cells[t.columns.iter().position(|c| c.key == col).unwrap()].unwrap();
    assert!((cell("boot_se") - 0.0833).abs() < 0.004);
    assert!((cell("boot_low") + 0.0209).abs() < 0.012);
    assert!((cell("boot_high") - 0.3061).abs() < 0.012);
    assert_eq!(res.model.as_ref().unwrap().mediators, ["learning"]);

    // The same people are drawn every time, so a report can be repeated exactly.
    let again = run_analysis(&data, &req, &r).unwrap();
    let boot = |r: &DataAnalysisResult| {
        let t = r.tables.iter().find(|t| t.id == "indirect").unwrap();
        t.rows[0].cells.clone()
    };
    assert_eq!(boot(&res), boot(&again));

    let model = req.model.as_mut().unwrap();
    model.mediators = vec!["V4".into(), "V5".into()];
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "indirect", 0, "b", 0.11608623);
    close(&res, "indirect", 1, "b", -0.01496463);
    close(&res, "indirect", 2, "b", 0.11608623 - 0.01496463);

    let model = req.model.as_mut().unwrap();
    model.serial = true;
    req.robust = true;
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "indirect", 0, "b", 0.11608623);
    close(&res, "indirect", 1, "b", -0.00997058);
    close(&res, "indirect", 2, "b", -0.00499405);
    close(&res, "effects", 1, "b", 0.65348822);
    close(&res, "effects", 1, "se", 0.13969261);
    close(&res, "effects", 1, "p", 7.86292807e-05);
}

#[test]
fn moderation_reports_the_ranges_of_the_moderator() {
    let Some(r) = rscript() else { return };
    // y = x * w exactly, plus a small pattern: the slope changes sign at w = 0.
    let mut csv = String::from("x,w,y,g\n");
    for i in 0..60 {
        let (x, w) = ((i % 7) as f64 - 3.0, (i % 11) as f64 - 5.0);
        let wobble = if i % 3 == 0 { 0.4 } else { -0.2 };
        let g = ["a", "b", "c"][i % 3];
        csv.push_str(&format!("{x},{w},{},{g}\n", x * w + wobble));
    }
    let data = open_csv(&csv);
    let res = run_analysis(&data, &model_request(&data, "y", "x", &[], Some("w")), &r).unwrap();
    let t = res.tables.iter().find(|t| t.id == "regions").unwrap();
    let col = |name| t.columns.iter().position(|c| c.key == name).unwrap();
    let directions: Vec<_> = t.rows.iter().map(|r| r.cells[col("direction")]).collect();
    assert_eq!(directions, [Some(-1.0), Some(0.0), Some(1.0)]);
    let people: f64 = t
        .rows
        .iter()
        .map(|r| r.cells[col("percent")].unwrap())
        .sum();
    assert!((people - 100.0).abs() < 1e-9);

    // A text moderator gives one relationship per group and no ranges.
    let res = run_analysis(&data, &model_request(&data, "y", "x", &[], Some("g")), &r).unwrap();
    let t = res.tables.iter().find(|t| t.id == "conditional").unwrap();
    let groups: Vec<_> = t.rows.iter().map(|r| r.label.names[0].as_str()).collect();
    assert_eq!(groups, ["a", "b", "c"]);
    assert!(res.tables.iter().all(|t| t.id != "regions"));
}

#[test]
fn models_explain_choices_that_cannot_work() {
    let data = open_csv(ATTITUDE);
    let code = |req: &DataAnalysisRequest| error_code(run_analysis(&data, req, Path::new("none")));
    let req = |mediators: &[&str], moderator| {
        model_request(&data, "rating", "complaints", mediators, moderator)
    };
    assert_eq!(code(&req(&[], None)), "choose_columns");
    assert_eq!(code(&req(&["complaints"], None)), "same_column_twice");
    assert_eq!(code(&req(&[], Some("rating"))), "same_column_twice");
    let mut wrong = req(&["learning"], None);
    wrong.categories = vec!["V4".into()];
    assert_eq!(code(&wrong), "not_numeric");

    let Some(r) = rscript() else { return };
    let data = open_csv("x,g,m,two,y\n1,a,2,1,3\n2,b,3,2,5\n3,c,5,1,4\n4,a,4,2,8\n5,b,7,1,6\n6,c,6,2,9\n7,a,9,1,8\n");
    let run = |outcome, focal, m| {
        error_code(run_analysis(
            &data,
            &model_request(&data, outcome, focal, &[m], None),
            &r,
        ))
    };
    assert_eq!(run("y", "g", "m"), "two_categories_only");
    assert_eq!(run("y", "x", "two"), "result_with_two_values");
}

/// The first two columns are the cause and the result; the rest are held constant.
fn map_request(data: &Dataset, columns: &[&str], claims: &[&[usize]]) -> DataAnalysisRequest {
    let mut req = request(data, AnalysisKind::CauseMap, columns[1], "", &columns[2..]);
    let hidden = MapNode {
        name: "motivation".into(),
        hidden: true,
        ..Default::default()
    };
    let key = |name: &&str| {
        let i = names(data).iter().position(|n| n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    let drawn = columns.iter().map(|c| MapNode {
        name: key(c),
        ..Default::default()
    });
    req.map = Some(CauseMap {
        nodes: drawn.chain([hidden]).collect(),
        arrows: vec![[0, 1]],
        focal: 0,
        outcome: 1,
        held: (2..columns.len()).collect(),
        lacking: vec![columns.len()],
        claims: claims.iter().map(|c| c.to_vec()).collect(),
    });
    req
}

// The expected values come from the R packages sensemakr 0.1.6 and stats (cor.test, anova).
#[test]
fn a_cause_map_matches_sensemakr_on_the_attitude_example() {
    let Some(r) = rscript() else { return };
    let data = open_csv(ATTITUDE);
    let columns = ["complaints", "rating", "learning", "raises"];
    let req = map_request(&data, &columns, &[&[0, 2], &[2, 3, 0]]);
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "map_effect", 1, "b", 0.65348822);
    close(&res, "map_effect", 1, "se", 0.13637497);
    close(&res, "overturn", 0, "partial_r2", 46.89739);
    close(&res, "overturn", 0, "to_gone", 59.67588);
    close(&res, "overturn", 0, "to_unclear", 40.66124);
    close(&res, "hidden_cause", 1, "r2_factor", 19.02960);
    close(&res, "hidden_cause", 1, "r2_result", 20.65105);
    close(&res, "hidden_cause", 1, "b", 0.50029339);
    close(&res, "map_checks", 0, "p", 0.00050002);
    close(&res, "map_checks", 1, "r", 0.40414003);
    close(&res, "map_checks", 1, "p", 0.02967944);
    let map = res.map.unwrap();
    let shown: Vec<_> = map.nodes.iter().map(|n| n.name.as_str()).collect();
    assert_eq!(
        shown,
        ["complaints", "rating", "learning", "raises", "motivation"]
    );
    let checks = res.tables.iter().find(|t| t.id == "map_checks").unwrap();
    assert_eq!(
        checks.rows[1].label.names,
        ["learning", "raises", "complaints"]
    );
}

#[test]
fn a_cause_map_that_does_not_fit_is_refused() {
    let data = open_csv(ATTITUDE);
    let good = map_request(&data, &["complaints", "rating", "learning"], &[]);
    let refused = |change: &dyn Fn(&mut CauseMap)| {
        let mut req = good.clone();
        change(req.map.as_mut().unwrap());
        run_analysis(&data, &req, Path::new("none")).is_err_and(|e| {
            // Anything else would mean that R was started.
            matches!(e, CoreError::InvalidArgument(_) | CoreError::Data { .. })
        })
    };
    assert!(!refused(&|_| {}), "a good map reaches R");
    assert!(refused(&|m| m.held = vec![]));
    assert!(
        refused(&|m| m.held = vec![3]),
        "a hidden cause is no column"
    );
    assert!(refused(&|m| m.arrows.push([0, 9])));
    assert!(refused(&|m| m.claims.push(vec![0])));
    assert!(refused(&|m| m.lacking = vec![0]));
    assert!(refused(&|m| m.outcome = 0));
    assert!(refused(&|m| m.nodes[2].name = "V1".into()));
}

#[test]
fn output_files_are_replaced_whole_and_checked_when_opened() {
    use serde_json::json;
    let dir = tempfile::tempdir().unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let path = dir.path().join("مخرجات.tsout");
    let path = path.to_str().unwrap();
    let doc = |n: f64| json!({ "format": "thesis-studio-output", "v": 1, "items": [n] });
    svc.save_output_file(path, &doc(0.1 + 0.2), None).unwrap();
    assert_eq!(svc.open_output_file(path).unwrap(), doc(0.1 + 0.2));
    svc.save_output_file(path, &doc(2.0), None).unwrap();
    // A name as long as a disk allows leaves no room for a longer one beside it.
    let long = dir.path().join(format!("{}.tsout", "ر".repeat(124)));
    svc.save_output_file(long.to_str().unwrap(), &doc(2.0), None)
        .unwrap();
    assert_eq!(svc.open_output_file(path).unwrap(), doc(2.0));
    // Only these two files: no half-written copy stays behind, whatever its name.
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 2);

    let code = |r: Result<serde_json::Value, _>| match r {
        Err(CoreError::Data { code, .. }) => code,
        other => panic!("{other:?}"),
    };
    for (text, expected) in [
        ("not json", "output_unreadable"),
        ("{\"format\":\"other\",\"v\":1}", "output_unreadable"),
        (
            "{\"format\":\"thesis-studio-output\",\"v\":3}",
            "output_newer",
        ),
    ] {
        std::fs::write(path, text).unwrap();
        assert_eq!(code(svc.open_output_file(path)), expected);
    }
    assert_eq!(
        code(svc.open_output_file(&format!("{path}.missing"))),
        "file_not_found"
    );
    // A data file can never be overwritten by mistake.
    assert!(svc
        .save_output_file(
            dir.path().join("data.sav").to_str().unwrap(),
            &doc(1.0),
            None
        )
        .is_err());

    // Settings have a name of their own, and neither file passes for the other.
    let mine = dir.path().join("إعداداتي.tsset");
    let mine = mine.to_str().unwrap();
    let settings = |v: u64| json!({ "format": "thesis-studio-settings", "v": v, "textSize": 115 });
    svc.save_output_file(mine, &settings(1), None).unwrap();
    assert_eq!(svc.open_output_file(mine).unwrap(), settings(1));
    assert!(svc.save_output_file(mine, &doc(1.0), None).is_err());
    svc.save_output_file(mine, &settings(2), None).unwrap();
    assert_eq!(code(svc.open_output_file(mine)), "output_newer");
    std::fs::write(mine, doc(1.0).to_string()).unwrap();
    assert_eq!(code(svc.open_output_file(mine)), "output_unreadable");
    std::fs::write(path, settings(1).to_string()).unwrap();
    assert_eq!(code(svc.open_output_file(path)), "output_unreadable");

    // So has a template of a thesis. Under the name of a thesis it is refused in words, also by versions that do not know it.
    let template = dir.path().join("قالب.tstemplate");
    let template = template.to_str().unwrap();
    let steps = |v: u64| json!({ "format": "thesis-studio-template", "v": v, "steps": [] });
    svc.save_output_file(template, &steps(1), None).unwrap();
    assert_eq!(svc.open_output_file(template).unwrap(), steps(1));
    assert!(svc.save_output_file(template, &doc(1.0), None).is_err());
    assert!(svc.save_output_file(path, &steps(1), None).is_err());
    svc.save_output_file(template, &steps(2), None).unwrap();
    assert_eq!(code(svc.open_output_file(template)), "output_newer");
    std::fs::write(template, doc(1.0).to_string()).unwrap();
    assert_eq!(code(svc.open_output_file(template)), "output_unreadable");
    std::fs::write(path, steps(1).to_string()).unwrap();
    assert_eq!(code(svc.open_output_file(path)), "output_unreadable");

    assert_eq!(svc.load_outputs_draft().unwrap(), None);
    svc.save_outputs_draft(&doc(3.0)).unwrap();
    assert_eq!(svc.load_outputs_draft().unwrap(), Some(doc(3.0)));
    assert_eq!(svc.load_analysis_session().unwrap(), None);
}

/// A page may only open what the app wrote, or what the person opened in it, and never a file that runs.
#[test]
fn only_files_of_this_app_can_be_opened_from_a_page() {
    use serde_json::json;
    let dir = tempfile::tempdir().unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let at = |name: &str| dir.path().join(name).to_str().unwrap().to_string();
    let code = |r: Result<(), CoreError>| match r {
        Err(CoreError::Data { code, .. }) => code,
        other => panic!("{other:?}"),
    };
    let picture = at("رسم.svg");
    std::fs::write(&picture, "<svg/>").unwrap();
    assert_eq!(code(svc.may_open_saved(&picture)), "saved_unknown");
    assert_eq!(code(svc.may_show_saved(&picture)), "saved_unknown");
    svc.save_picture(&picture, "<svg width=\"1\"/>").unwrap();
    svc.may_open_saved(&picture).unwrap();
    svc.may_show_saved(&picture).unwrap();
    std::fs::remove_file(&picture).unwrap();
    assert_eq!(code(svc.may_open_saved(&picture)), "saved_gone");
    assert_eq!(code(svc.may_show_saved(&picture)), "saved_gone");

    // A script is saved as text, and opening one could run it.
    let script = at("script.R");
    svc.write_script_file(&script, "1 + 1").unwrap();
    assert_eq!(code(svc.may_open_saved(&script)), "saved_kind");
    svc.may_show_saved(&script).unwrap();

    // The thesis that was open the last time can be shown before it is saved again.
    let thesis = at("رسالتي.tsout");
    std::fs::write(&thesis, "{}").unwrap();
    assert_eq!(code(svc.may_show_saved(&thesis)), "saved_unknown");
    svc.save_outputs_draft(&json!({ "path": thesis })).unwrap();
    svc.load_outputs_draft().unwrap();
    svc.may_show_saved(&thesis).unwrap();
}

#[test]
fn the_second_copy_of_a_file_takes_a_free_name() {
    let dir = tempfile::tempdir().unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let at = |name: &str| dir.path().join(name).to_str().unwrap().to_string();
    let free = || svc.free_path(&at("نتائج v1.2.docx"), "English").unwrap();
    assert_eq!(free(), at("نتائج v1.2 - English.docx"));
    std::fs::write(free(), "mine").unwrap();
    assert_eq!(free(), at("نتائج v1.2 - English (2).docx"));
    assert!(svc.free_path("/", "English").is_err());
}

/// Two constructs with a common source behind each, and one item worded in reverse.
fn two_constructs() -> Dataset {
    let mut csv = String::from("a1,a2,a3,b1,b2,b3\n");
    for i in 0..80usize {
        let (a, wobble) = ((i % 5) as f64, |k: usize| ((i * k) % 7) as f64 / 7.0);
        let b = a + 2.0 * wobble(3);
        csv.push_str(&format!(
            "{},{},{},{},{},{}\n",
            a + wobble(2),
            a + wobble(5),
            6.0 - a + wobble(4),
            b + wobble(6),
            b + wobble(11),
            b + wobble(13)
        ));
    }
    open_csv(&csv)
}

fn structure_request(
    data: &Dataset,
    paths: &[[usize; 2]],
    items: &[&[&str]],
) -> DataAnalysisRequest {
    let mut req = request(data, AnalysisKind::Pls, "", "", &[]);
    let key = |name: &&str| {
        let i = names(data).iter().position(|n| n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    req.structure = Some(Structure {
        constructs: items
            .iter()
            .enumerate()
            .map(|(i, items)| Construct {
                name: format!("Axis {}", i + 1),
                items: items.iter().map(key).collect(),
                formative: false,
                range: None,
                parts: vec![],
            })
            .collect(),
        paths: paths.to_vec(),
        moderations: vec![],
        errors: vec![],
        rests: vec![],
        released: vec![],
    });
    req
}

#[test]
fn pls_names_the_constructs_and_repeats_exactly() {
    let Some(r) = rscript() else { return };
    let data = two_constructs();
    let req = structure_request(
        &data,
        &[[0, 1]],
        &[&["a1", "a2", "a3"], &["b1", "b2", "b3"]],
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    let table = |id: &str| res.tables.iter().find(|t| t.id == id).unwrap();
    assert_eq!(table("pls_paths").rows[0].label.names, ["Axis 1", "Axis 2"]);
    let loadings = table("pls_loadings");
    assert_eq!(loadings.subject.as_ref().unwrap().names, ["Axis 1"]);
    // The construct points where most of its items point.
    assert!(loadings.rows[0].cells[0].unwrap() > 0.8);
    assert!(loadings.rows[2].cells[0].unwrap() < -0.8);
    let note = res.notes.iter().find(|n| n.code == "negative_loading");
    assert_eq!(note.unwrap().detail.names, ["a3"]);
    assert_eq!(table("cross_loadings").columns[1].names, ["Axis 2"]);
    let shown = res.structure.as_ref().unwrap();
    assert_eq!(shown.constructs[1].items, ["b1", "b2", "b3"]);
    let again = run_analysis(&data, &req, &r).unwrap();
    let boot = |r: &DataAnalysisResult| {
        let t = r.tables.iter().find(|t| t.id == "pls_paths").unwrap();
        t.rows[0].cells.clone()
    };
    assert_eq!(boot(&res), boot(&again));

    // One item on each side: the path is their plain correlation.
    let req = structure_request(&data, &[[0, 1]], &[&["a1"], &["b1"]]);
    let res = run_analysis(&data, &req, &r).unwrap();
    let pair = request(&data, AnalysisKind::Correlation, "", "", &["a1", "b1"]);
    let pair = run_analysis(&data, &pair, &r).unwrap();
    let r_value = pair.tables.iter().find(|t| t.id == "correlation_pairs");
    let r_value = r_value.unwrap();
    let c = r_value.columns.iter().position(|c| c.key == "r").unwrap();
    close(&res, "pls_paths", 0, "b", r_value.rows[0].cells[c].unwrap());
}

/// The tables behind the model, each against a formula or a number that another table already has.
#[test]
fn pls_shows_what_is_behind_the_model() {
    let Some(r) = rscript() else { return };
    let data = two_constructs();
    let items = ["a1", "a2", "a3", "b1", "b2", "b3"];
    let req = structure_request(&data, &[[0, 1]], &[&items[..3], &items[3..]]);
    let res = run_analysis(&data, &req, &r).unwrap();
    let table = |id: &str| res.tables.iter().find(|t| t.id == id).unwrap();
    let cell = |id: &str, row: usize, key: &str| {
        let t = table(id);
        let c = t.columns.iter().position(|c| c.key == key).unwrap();
        t.rows[row].cells[c].unwrap_or_else(|| panic!("{id} {row} {key}"))
    };
    let same = |a: f64, b: f64| assert!((a - b).abs() < 1e-9, "{a} {b}");
    let b = cell("pls_paths", 0, "b");

    // One arrow leaves nothing out, so both models are one. Its size gives R2 and f2.
    // These items repeat one another, so there is no chi-square to compare.
    for row in 0..2 {
        same(
            cell("pls_fit", row, "saturated"),
            cell("pls_fit", row, "estimated"),
        );
    }
    let srmr = cell("pls_fit", 0, "saturated");
    assert!(srmr > 0.0 && srmr < 0.2, "{srmr}");
    same(cell("pls_fit", 1, "saturated"), srmr * srmr * 21.0);
    same(cell("pls_r2", 0, "r2"), b * b);
    same(cell("pls_f2_boot", 0, "b"), b * b / (1.0 - b * b));

    same(
        cell("pls_paths_boot", 0, "bias"),
        cell("pls_paths_boot", 0, "boot_mean") - b,
    );
    for id in ["pls_paths_boot", "pls_r2_boot", "pls_f2_boot"] {
        assert!(cell(id, 0, "boot_low") < cell(id, 0, "boot_mean"));
        assert!(cell(id, 0, "boot_mean") < cell(id, 0, "boot_high"));
        assert!(cell(id, 0, "bc_low") < cell(id, 0, "bc_high"));
    }

    // The rule of Kock & Hadaya (2018), with the two-sided quantile because the test of a path is two-sided.
    let need = ((1.959_963_985 + 0.841_621_234) / b).powi(2).ceil();
    assert_eq!(cell("pls_power", 0, "need_05_80"), need);
    assert!(cell("pls_power", 0, "power_05") > 99.0);
    let least = (1.959_963_985 + 0.841_621_234) / 80f64.sqrt();
    assert!((cell("pls_least", 0, "least_05_80") - least).abs() < 1e-6);

    let seen = request(&data, AnalysisKind::Descriptives, "", "", &items);
    let seen = run_analysis(&data, &seen, &r).unwrap();
    let seen = seen.tables.iter().find(|t| t.id == "descriptives").unwrap();
    for key in ["mean", "sd"] {
        let c = seen.columns.iter().position(|c| c.key == key).unwrap();
        for (row, item) in seen.rows.iter().enumerate() {
            same(cell("pls_items_seen", row, key), item.cells[c].unwrap());
        }
    }

    // The drawing of the samples: 24 bars that hold each sample once, from the least to the most.
    let bars: f64 = (1..=24)
        .map(|i| cell("pls_spread", 0, &format!("bar{i}")))
        .sum();
    assert!(bars > 1000.0 && bars.fract() == 0.0, "{bars}");
    let end = cell("pls_spread", 0, "start") + 24.0 * cell("pls_spread", 0, "step");
    assert!(cell("pls_spread", 0, "start") < cell("pls_paths_boot", 0, "boot_low"));
    assert!(end > cell("pls_paths_boot", 0, "boot_high"));
}

/// Everything a printed report of the model has, kept away from the tables that others read.
#[test]
fn pls_keeps_the_people_and_the_squares_for_the_page() {
    let Some(r) = rscript() else { return };
    let data = two_constructs();
    let items = ["a1", "a2", "a3", "b1", "b2", "b3"];
    let req = structure_request(&data, &[[0, 1]], &[&items[..3], &items[3..]]);
    let res = run_analysis(&data, &req, &r).unwrap();
    assert!(res.tables.iter().all(|t| !t.id.starts_with("full/")));
    let table = |id: &str| {
        let found = res.printout.iter().find(|t| t.id == id);
        found.unwrap_or_else(|| panic!("{id}"))
    };
    let of = |t: &ResultTable, name: &str, row: usize| {
        let c = t.columns.iter().position(|c| c.names == [name]);
        t.rows[row].cells[c.unwrap_or_else(|| panic!("{} {name}", t.id))].unwrap()
    };
    let same = |a: f64, b: f64| assert!((a - b).abs() < 1e-5, "{a} {b}");

    // A person is named by the row in the file: the first one stands under the headings.
    let answers = table("pls_answers");
    assert_eq!(answers.rows.len(), 80);
    assert_eq!(answers.rows[0].label.key, "row2");
    assert_eq!(answers.columns.len(), 6);

    // Scores have a mean of 0 and a spread of 1, and an item is its loading times the score and
    // what is left of it.
    let scores = table("pls_scores");
    let axes: Vec<&str> = (scores.columns.iter())
        .map(|c| c.names[0].as_str())
        .collect();
    let loading = |item: &str| {
        let t = (res.tables.iter())
            .find(|t| t.id == "pls_loadings" && t.rows.iter().any(|r| r.label.names == [item]));
        let t = t.unwrap_or_else(|| panic!("{item}"));
        let row = t.rows.iter().find(|r| r.label.names == [item]).unwrap();
        row.cells[t.columns.iter().position(|c| c.key == "loading").unwrap()].unwrap()
    };
    for (axis, item) in [(axes[0], "a1"), (axes[1], "b2")] {
        let x: Vec<f64> = (0..80).map(|i| of(scores, axis, i)).collect();
        same(x.iter().sum::<f64>() / 80.0, 0.0);
        same(x.iter().map(|v| v * v).sum::<f64>() / 80.0, 1.0);
        for i in [0, 41, 79] {
            let whole = of(table("pls_answers_standard"), item, i);
            same(
                whole,
                loading(item) * x[i] + of(table("pls_item_left"), item, i),
            );
        }
    }
    // One arrow: the square of the axes holds its size.
    let paths = res.tables.iter().find(|t| t.id == "pls_paths").unwrap();
    let b = (paths.columns.iter()).position(|c| c.key == "b").unwrap();
    same(
        of(table("pls_joined"), axes[1], 0),
        paths.rows[0].cells[b].unwrap(),
    );

    let settings = table("pls_settings");
    let keys: Vec<&str> = (settings.rows.iter())
        .map(|r| r.label.key.as_str())
        .collect();
    assert_eq!(keys[..3], ["most_rounds", "tolerance", "rounds"]);
    assert_eq!(keys[3..6], ["boot_samples", "boot_used", "boot_seed"]);
    assert_eq!(keys[6..], ["predict_parts", "predict_times"]);
    let rounds = settings.rows[2].cells[0].unwrap();
    assert_eq!(table("pls_rounds").rows.len() as f64, rounds + 1.0);
}

/// The map of the items is the map of the axes, shared out by weight, and predictions add up.
#[test]
fn pls_maps_the_items_and_predicts_people_it_has_not_seen() {
    let Some(r) = rscript() else { return };
    let (name, bytes) = number_checks::sample_questionnaire("en");
    let data = load_built_in_csv(name, bytes).unwrap();
    let all = names(&data);
    let (ease, joy) = (three_of(&all, "Ease"), three_of(&all, "Satisfaction"));
    let sides: [&[&str]; 2] = [&ease, &joy];
    let res = run_analysis(&data, &structure_request(&data, &[[0, 1]], &sides), &r).unwrap();
    let table = |id: &str| {
        let found = (res.tables.iter().chain(&res.printout)).find(|t| t.id == id);
        found.unwrap_or_else(|| panic!("{id}"))
    };
    let column = |id: &str, col: &str| -> Vec<f64> {
        let t = table(id);
        let c = t
            .columns
            .iter()
            .position(|c| c.key == col || c.names == [col]);
        let c = c.unwrap_or_else(|| panic!("{id} {col}"));
        t.rows.iter().map(|r| r.cells[c].unwrap()).collect()
    };
    let same = |a: f64, b: f64| assert!((a - b).abs() < 1e-4, "{a} {b}");
    let mean = |x: &[f64]| x.iter().sum::<f64>() / x.len() as f64;

    let shares = column("pls_item_levels", "weight_100");
    same(shares[..3].iter().sum(), 1.0);
    same(shares[3..].iter().sum(), 1.0);
    let items = column("pls_item_importance", "importance");
    assert_eq!(items.len(), 3);
    let axes = table("pls_importance");
    same(items.iter().sum(), axes.rows[0].cells[0].unwrap());
    let levels = column("pls_axis_levels", "performance");
    let names: Vec<&str> = (table("pls_scores_100").columns.iter())
        .map(|c| c.names[0].as_str())
        .collect();
    same(mean(&column("pls_scores_100", names[0])), levels[0]);
    same(
        mean(&column("pls_answers_100", joy[1])),
        column("pls_item_levels", "performance")[4],
    );

    // The loss is the square of the RMSE, and Q² compares it with that of the average.
    let [rmse, lines, average, q2] =
        ["rmse", "rmse_lm", "rmse_ia", "q2_predict"].map(|c| column("pls_predict", c));
    let loss = column("pls_cvpat_items_average", "loss");
    for i in 0..3 {
        same(loss[i], rmse[i] * rmse[i]);
        same(
            column("pls_cvpat_items_average", "loss_other")[i],
            average[i] * average[i],
        );
        same(
            column("pls_cvpat_items_lines", "loss_other")[i],
            lines[i] * lines[i],
        );
        same(q2[i], 1.0 - (rmse[i] / average[i]).powi(2));
    }
    let together = column("pls_cvpat_average", "loss");
    assert_eq!(together.len(), 2);
    same(together[1], mean(&loss));
    // What was predicted for a person and its error make the answer.
    for (answer, (given, left)) in (column("pls_answers", joy[0]).iter()).zip(
        (column("pls_predict_items", joy[0]).iter()).zip(&column("pls_predict_items_left", joy[0])),
    ) {
        same(*answer, given + left);
    }

    // With one item on each side the model is the linear regression itself, so nothing is tested.
    let one = structure_request(&data, &[[0, 1]], &[&ease[..1], &joy[..1]]);
    let res = run_analysis(&data, &one, &r).unwrap();
    let lines = res
        .tables
        .iter()
        .find(|t| t.id == "pls_cvpat_lines")
        .unwrap();
    let t = lines.columns.iter().position(|c| c.key == "t").unwrap();
    assert_eq!(lines.rows[0].cells[t], None);
}

#[test]
fn pls_does_not_predict_from_too_few_people() {
    let Some(r) = rscript() else { return };
    let mut text = String::from("a1,a2,b1,b2\n");
    for i in 0..24 {
        let x = (i * 7 % 24) as f64;
        let of = |k: usize| x + (i * k % 11) as f64;
        text += &format!("{},{},{},{}\n", of(3), of(5), of(8), of(9));
    }
    let data = open_csv(&text);
    let req = structure_request(&data, &[[0, 1]], &[&["a1", "a2"], &["b1", "b2"]]);
    let res = run_analysis(&data, &req, &r).unwrap();
    assert!(res.tables.iter().all(|t| t.id != "pls_predict"));
    assert!(res.notes.iter().any(|n| n.code == "predict_few"));
}

#[test]
fn pls_explains_models_that_cannot_work() {
    let data = two_constructs();
    let code = |req: &DataAnalysisRequest| error_code(run_analysis(&data, req, Path::new("none")));
    let ab: [&[&str]; 2] = [&["a1", "a2"], &["b1", "b2"]];
    assert_eq!(code(&structure_request(&data, &[], &ab)), "choose_columns");
    let twice: [&[&str]; 2] = [&["a1", "a2"], &["b1", "a2"]];
    assert_eq!(
        code(&structure_request(&data, &[[0, 1]], &twice)),
        "same_column_twice"
    );
    assert!(run_analysis(
        &data,
        &structure_request(&data, &[[0, 5]], &ab),
        Path::new("none")
    )
    .is_err());

    let Some(r) = rscript() else { return };
    let run = |paths: &[[usize; 2]], items: &[&[&str]]| {
        error_code(run_analysis(
            &data,
            &structure_request(&data, paths, items),
            &r,
        ))
    };
    assert_eq!(run(&[[0, 1], [1, 0]], &ab), "model_circle");
    let three: [&[&str]; 3] = [&["a1", "a2"], &["b1", "b2"], &["b3"]];
    assert_eq!(run(&[[0, 1]], &three), "construct_alone");
}

fn sem_request(
    data: &Dataset,
    paths: &[[usize; 2]],
    items: &[&[&str]],
    errors: &[[&str; 2]],
) -> DataAnalysisRequest {
    let mut req = structure_request(data, paths, items);
    req.analysis = AnalysisKind::Sem;
    let key = |name: &str| {
        let i = names(data).iter().position(|n| *n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    req.structure.as_mut().unwrap().errors = errors.iter().map(|p| p.map(key)).collect();
    req
}

const THREE_EACH: [&[&str]; 2] = [&["a1", "a2", "a3"], &["b1", "b2", "b3"]];
const EASE: &str = "Ease 1: The platform is easy to use";
const JOY: &str = "Satisfaction 1: I am satisfied with the experience";

/// The first three items whose names start with this word.
fn three_of<'a>(all: &[&'a str], word: &str) -> Vec<&'a str> {
    let found = all.iter().filter(|n| n.starts_with(word));
    found.copied().take(3).collect()
}

#[test]
fn sem_tests_the_axes_with_and_without_arrows() {
    let Some(r) = rscript() else { return };
    let (name, bytes) = number_checks::sample_questionnaire("en");
    let data = load_built_in_csv(name, bytes).unwrap();
    let all = names(&data);
    let (ease, joy) = (three_of(&all, "Ease"), three_of(&all, "Satisfaction"));
    let axes: [&[&str]; 2] = [&ease, &joy];
    let cfa = run_analysis(&data, &sem_request(&data, &[], &axes, &[]), &r).unwrap();
    let has = |res: &DataAnalysisResult, id: &str| res.tables.iter().any(|t| t.id == id);
    assert!(has(&cfa, "sem_joined") && !has(&cfa, "sem_paths"));
    let req = sem_request(&data, &[[0, 1]], &axes, &[[EASE, JOY]]);
    let res = run_analysis(&data, &req, &r).unwrap();
    let table = |id: &str| res.tables.iter().find(|t| t.id == id).unwrap();
    assert_eq!(table("sem_paths").rows[0].label.names, ["Axis 1", "Axis 2"]);
    assert_eq!(table("sem_errors").rows[0].label.names, [EASE, JOY]);
    let kept = res.structure.as_ref().unwrap();
    assert_eq!(kept.errors, [[EASE.to_string(), JOY.to_string()]]);
    let again = run_analysis(&data, &req, &r).unwrap();
    let paths = |r: &DataAnalysisResult| {
        let t = r.tables.iter().find(|t| t.id == "sem_paths").unwrap();
        t.rows[0].cells.clone()
    };
    assert_eq!(paths(&res), paths(&again));

    // With one arrow between two axes, the arrow says the same as their correlation.
    let plain = run_analysis(&data, &sem_request(&data, &[[0, 1]], &axes, &[]), &r).unwrap();
    let cell = |res: &DataAnalysisResult, id: &str, col: &str| {
        let t = res.tables.iter().find(|t| t.id == id).unwrap();
        let c = t.columns.iter().position(|c| c.key == col).unwrap();
        t.rows[0].cells[c].unwrap()
    };
    assert!((cell(&plain, "sem_paths", "beta") - cell(&cfa, "sem_joined", "r")).abs() < 1e-6);
    assert!((cell(&plain, "sem_test", "chi2") - cell(&cfa, "sem_test", "chi2")).abs() < 1e-6);
}

/// The printed report of a CB-SEM model: every table agrees with the others.
#[test]
fn sem_keeps_the_scores_and_the_matrices_for_the_page() {
    let Some(r) = rscript() else { return };
    let (name, bytes) = number_checks::sample_questionnaire("en");
    let data = load_built_in_csv(name, bytes).unwrap();
    let all = names(&data);
    let (ease, joy) = (three_of(&all, "Ease"), three_of(&all, "Satisfaction"));
    let axes: [&[&str]; 2] = [&ease, &joy];
    let req = sem_request(&data, &[[0, 1]], &axes, &[[EASE, JOY]]);
    let res = run_analysis(&data, &req, &r).unwrap();
    assert!(res.tables.iter().all(|t| !t.id.starts_with("full/")));
    let printed = |id: &str| {
        let found = res.printout.iter().find(|t| t.id == id);
        found.unwrap_or_else(|| panic!("{id}"))
    };
    let main = |id: &str| res.tables.iter().find(|t| t.id == id).unwrap();
    let cell = |t: &ResultTable, row: usize, col: &str| {
        let c = t.columns.iter().position(|c| c.key == col);
        t.rows[row].cells[c.unwrap_or_else(|| panic!("{} {col}", t.id))]
    };
    let same = |a: f64, b: f64| assert!((a - b).abs() < 1e-5, "{a} {b}");

    // The scores of ten Berge have the covariances that the model found for the axes.
    let scores = printed("sem_scores_berge");
    let n = res.rows_used as f64;
    assert_eq!(scores.rows.len(), res.rows_used);
    assert!(scores.rows[0].label.key.starts_with("row"));
    let found = printed("sem_axes_covariance");
    for (i, j) in [(0, 0), (0, 1), (1, 1)] {
        let sum: f64 = (scores.rows.iter())
            .map(|r| r.cells[i].unwrap() * r.cells[j].unwrap())
            .sum();
        same(sum / n, found.rows[i].cells[j].unwrap());
    }
    // What is left over is the answers minus the model.
    for (i, j) in [(0, 0), (0, 3), (2, 5)] {
        let at = |id: &str| printed(id).rows[i].cells[j].unwrap();
        same(
            at("sem_left"),
            at("sem_items_covariance") - at("sem_items_given"),
        );
    }
    // Robust errors go with the same estimates, and the scaled chi-square with the usual one.
    let (usual, robust) = (main("sem_paths"), printed("sem_paths_robust"));
    assert_eq!(cell(usual, 0, "b"), cell(robust, 0, "b"));
    let error = cell(robust, 0, "se").unwrap() / cell(usual, 0, "se").unwrap();
    assert!(error > 0.3 && error < 3.0 && error != 1.0, "{error}");
    let fit = printed("sem_fit_all");
    let row = |key: &str| fit.rows.iter().position(|r| r.label.key == key).unwrap();
    let chi = |col: &str| cell(fit, row("chi2"), col).unwrap();
    same(chi("model"), cell(main("sem_test"), 0, "chi2").unwrap());
    same(
        chi("model_scaled") * cell(fit, row("scaling"), "model_scaled").unwrap(),
        chi("model"),
    );
    same(
        cell(fit, row("chi2_n"), "model").unwrap(),
        chi("model") * n / (n - 1.0),
    );
    // Two loadings of each axis are looked for, its first one is fixed.
    let unknowns = printed("sem_unknowns").rows.len() as f64;
    assert_eq!(cell(main("sem_test"), 0, "unknowns"), Some(unknowns));
    assert_eq!(printed("sem_loadings_robust").rows.len(), 6);
    assert_eq!(cell(printed("sem_loadings_robust"), 0, "se"), None);

    // Without arrows there are no relationships to print.
    let req = sem_request(&data, &[], &axes, &[]);
    let cfa = run_analysis(&data, &req, &r).unwrap();
    let ids: Vec<&str> = cfa.printout.iter().map(|t| t.id.as_str()).collect();
    assert!(ids.contains(&"sem_scores_bartlett") && !ids.contains(&"sem_paths_robust"));
}

#[test]
fn sem_explains_models_that_cannot_work() {
    let data = two_constructs();
    let code = |req: &DataAnalysisRequest, r: &Path| error_code(run_analysis(&data, req, r));
    let none = Path::new("none");
    // A pair must be two different items of the model.
    for pair in [["a1", "a1"], ["a1", "b3"]] {
        let req = sem_request(&data, &[], &[&["a1", "a2", "a3"]], &[pair]);
        assert!(run_analysis(&data, &req, none).is_err());
    }
    let Some(r) = rscript() else { return };
    let two = sem_request(&data, &[], &[&["a1", "a2"]], &[]);
    let why = String::from(run_analysis(&data, &two, &r).expect_err("four asked"));
    assert_eq!(why, "data_error|too_many_unknowns|4/3");
    let circle = sem_request(&data, &[[0, 1], [1, 0]], &THREE_EACH, &[]);
    assert_eq!(code(&circle, &r), "model_circle");
}

/// The number behind a note of the model A: V1 to V3 leads to B: V4 to V6, for these answers and 300 drawn samples.
fn sem_notes(r: &Path, answers: &str) -> impl Fn(&str) -> Option<u32> {
    let dir = tempfile::tempdir().unwrap();
    let scripts = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../resources/r_bridge");
    for file in std::fs::read_dir(scripts).unwrap() {
        let file = file.unwrap();
        std::fs::copy(file.path(), dir.path().join(file.file_name())).unwrap();
    }
    let answers = format!("V1,V2,V3,V4,V5,V6 {answers} ");
    std::fs::write(dir.path().join("data.csv"), answers.replace(' ', "\n")).unwrap();
    let choices = "constructs=A,B items_A=V1,V2,V3 items_B=V4,V5,V6 paths=A:B samples=300";
    let ran = std::process::Command::new(r)
        .current_dir(dir.path())
        .args(["--vanilla", "analyze_data.R", "sem"])
        .args(choices.split(' '))
        .output()
        .unwrap();
    assert!(ran.status.success(), "{ran:?}");
    let result = std::fs::read_to_string(dir.path().join("result.csv")).unwrap();
    move |note: &str| {
        let at = format!("\"_note\",\"{note}\",\"value\",\"");
        let rest = result.split_once(&at).map(|(_, rest)| rest)?;
        rest.split('"').next()?.parse::<u32>().ok()
    }
}

/// With 17 people, half of the drawn samples have no solution. Searching each of them to the end took longer
/// than the app waits, so the person got no result at all. The app draws 5,000; this draws 300.
#[test]
fn sem_with_few_people_gives_up_on_a_sample_in_time() {
    let Some(r) = rscript() else { return };
    let said = sem_notes(
        &r,
        "1,2,2,1,1,1 4,3,4,5,5,3 5,4,4,1,1,4 4,1,2,3,3,1 1,3,2,3,3,4 3,2,3,3,3,5 5,5,4,5,5,4 2,2,5,3,1,5 \
         3,5,1,3,4,3 1,1,1,1,2,2 5,5,5,4,5,4 3,3,5,2,3,3 5,5,4,2,3,5 2,2,1,1,3,2 5,4,1,3,1,2 4,1,5,4,3,3 5,2,5,4,1,4",
    );
    assert_eq!(said("boot_samples"), Some(300));
    assert!((100..150).contains(&said("boot_dropped").unwrap()));
    assert_eq!(said("samples_tried"), None);
}

/// Most samples of these 14 people have no solution, so there are no intervals. The result says how many were tried.
#[test]
fn sem_without_intervals_says_how_many_samples_had_a_solution() {
    let Some(r) = rscript() else { return };
    let said = sem_notes(
        &r,
        "4,3,2,4,3,2 4,2,3,3,1,4 3,3,5,4,5,4 4,3,2,4,4,4 3,3,4,2,3,3 5,5,4,1,4,3 3,5,5,1,1,2 4,2,4,4,3,2 \
         1,3,2,3,3,3 5,4,3,4,1,3 4,2,1,2,1,2 3,3,3,2,5,2 2,3,5,3,2,2 2,3,1,3,2,2",
    );
    assert_eq!(said("samples_tried"), Some(200));
    assert!(said("samples_solved").unwrap() < 100);
    assert_eq!(said("boot_samples"), None);
}

/// Two axes of four items in two schools. In the second, `belong3` is answered higher by everyone.
fn schools_request(data: &Dataset, released: &[&str]) -> DataAnalysisRequest {
    let axes: [&[&str]; 2] = [
        &["belong1", "belong2", "belong3", "belong4"],
        &["effort1", "effort2", "effort3", "effort4"],
    ];
    let mut req = sem_request(data, &[], &axes, &[]);
    req.analysis = AnalysisKind::Fairness;
    let key = |name: &str| {
        let i = names(data).iter().position(|n| *n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    req.group = Some(key("school"));
    req.structure.as_mut().unwrap().released = released.iter().map(|v| key(v)).collect();
    req
}

#[test]
fn fairness_finds_the_item_that_differs_between_groups() {
    let Some(r) = rscript() else { return };
    let data = open_csv(include_str!("../../../resources/checks/two_schools.csv"));
    let run = |released: &[&str]| run_analysis(&data, &schools_request(&data, released), &r);
    let table = |res: &DataAnalysisResult, id: &str| {
        res.tables.iter().find(|t| t.id == id).unwrap().clone()
    };
    let cell = |t: &ResultTable, row: usize, col: &str| {
        t.rows[row].cells[t.columns.iter().position(|c| c.key == col).unwrap()].unwrap()
    };
    let strict = run(&[]).unwrap();
    let items = table(&strict, "fair_items_intercepts");
    let most = (0..8)
        .max_by(|a, b| cell(&items, *a, "chi2").total_cmp(&cell(&items, *b, "chi2")))
        .unwrap();
    assert_eq!(items.rows[most].label.names, ["belong3"]);
    // It was made 0.9 higher in the second school.
    assert!((cell(&items, most, "change") - 0.9).abs() < 0.2);
    assert!(cell(&table(&strict, "fair_changes"), 1, "cfi_change") < -0.05);
    let means = table(&strict, "fair_means");
    assert_eq!(means.subject.unwrap().names.last().unwrap(), "South");
    assert_eq!(means.rows[0].label.names, ["Axis 1"]);

    let partial = run(&["belong3"]).unwrap();
    assert!(cell(&table(&partial, "fair_changes"), 1, "cfi_change") > -0.01);
    assert_eq!(partial.structure.unwrap().released, ["belong3"]);
}

#[test]
fn fairness_explains_what_it_cannot_compare() {
    let data = open_csv(include_str!("../../../resources/checks/two_schools.csv"));
    let none = Path::new("none");
    let too_many = schools_request(&data, &["belong1", "belong2", "belong3"]);
    let code = |req: &DataAnalysisRequest, r: &Path| error_code(run_analysis(&data, req, r));
    assert_eq!(code(&too_many, none), "too_many_released");
    let mut alone = schools_request(&data, &[]);
    alone.group = None;
    assert_eq!(code(&alone, none), "choose_columns");
    // Only this analysis has groups whose items may differ.
    let mut sem = schools_request(&data, &["belong3"]);
    sem.analysis = AnalysisKind::Sem;
    assert!(run_analysis(&data, &sem, none).is_err());
    let Some(r) = rscript() else { return };
    let mut rows = String::from("g,a,b,c\n");
    for i in 0..70 {
        rows += &format!(
            "{},{},{},{}\n",
            i % 7,
            i % 5,
            (i * i) % 5,
            (i * 3 + i / 7) % 5
        );
    }
    let data = open_csv(&rows);
    let mut req = sem_request(&data, &[], &[&["a", "b", "c"]], &[]);
    req.analysis = AnalysisKind::Fairness;
    req.group = Some("V1".into());
    assert_eq!(
        error_code(run_analysis(&data, &req, &r)),
        "too_many_compared"
    );
}

/// Each claim is a target, a sign and a place.
fn theory(claims: &[(&str, Option<i8>, Option<u8>)], tied_equal: bool) -> Theory {
    Theory {
        name: String::new(),
        claims: claims
            .iter()
            .map(|(target, sign, place)| Claim {
                target: target.to_string(),
                sign: *sign,
                place: *place,
            })
            .collect(),
        tied_equal,
    }
}

const GROUPS: &str = "g,y\na,5\na,6\na,7\na,6\nb,4\nb,5\nb,4\nb,3\nc,1\nc,2\nc,1\nc,3\n";

#[test]
fn theories_about_groups_are_weighed_against_each_other() {
    let Some(r) = rscript() else { return };
    let data = open_csv(GROUPS);
    let place = |a, b, c| {
        [
            ("V1=1", None, Some(a)),
            ("V1=2", None, Some(b)),
            ("V1=3", None, Some(c)),
        ]
    };
    let run = |first: Theory, second: Theory| {
        let mut req = request(&data, AnalysisKind::Theories, "y", "g", &[]);
        req.theories = vec![first, second];
        run_analysis(&data, &req, &r)
    };
    let cell = |res: &DataAnalysisResult, table: &str, row: usize, col: &str| {
        let t = res.tables.iter().find(|t| t.id == table).unwrap();
        t.rows[row].cells[t.columns.iter().position(|c| c.key == col).unwrap()].unwrap()
    };

    let right = theory(&place(1, 2, 3), true);
    let wrong = theory(&place(3, 2, 1), true);
    let equal = theory(&place(1, 1, 1), true);
    let res = run(right.clone(), wrong.clone()).unwrap();
    assert!(cell(&res, "theory_ratio", 0, "first") > 1000.0);
    assert!(cell(&res, "theory_support", 0, "chance") > 80.0);
    assert_eq!(res.theories[0].claims[0].target, "a");
    // Every order of three groups with equal spread takes a sixth of the room.
    let t = res.tables.iter().find(|t| t.id == "theory_prior");
    assert!(t.is_none(), "orders do not depend on the starting point");

    // Changing sides turns the answer round and nothing else.
    let turned = run(wrong, right.clone()).unwrap();
    assert_eq!(
        cell(&res, "theory_ratio", 0, "first"),
        cell(&turned, "theory_ratio", 0, "second")
    );

    // An equality is compared with three starting points.
    let res = run(right, equal.clone()).unwrap();
    let t = res.tables.iter().find(|t| t.id == "theory_prior").unwrap();
    assert_eq!(t.rows.len(), 3);

    // Two opposite orders leave nothing over.
    let a_first = [("V1=1", None, Some(1)), ("V1=2", None, Some(2))];
    let b_first = [("V1=1", None, Some(2)), ("V1=2", None, Some(1))];
    let res = run(theory(&a_first, true), theory(&b_first, true)).unwrap();
    assert_eq!(
        res.tables
            .iter()
            .find(|t| t.id == "theory_support")
            .unwrap()
            .rows
            .len(),
        2
    );
    assert!(res.notes.iter().any(|n| n.code == "theories_cover_all"));

    let same = run(equal.clone(), theory(&place(2, 2, 2), true));
    assert_eq!(error_code(same), "theories_same");
    let silent = run(equal.clone(), theory(&place(1, 1, 1), false));
    assert_eq!(error_code(silent), "theory_empty");
    let mut nobody = equal.clone();
    nobody.claims[0].target = "V1=9".into();
    assert_eq!(error_code(run(equal, nobody)), "group_missing");
}

#[test]
fn theories_about_factors_keep_to_the_chosen_columns() {
    let data = open_csv(ATTITUDE);
    let mut req = request(
        &data,
        AnalysisKind::Theories,
        "rating",
        "",
        &["complaints", "learning"],
    );
    let key = |name: &str| {
        let i = names(&data).iter().position(|n| *n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    let (complaints, learning, raises) = (key("complaints"), key("learning"), key("raises"));
    let none = |req: &DataAnalysisRequest| error_code(run_analysis(&data, req, Path::new("none")));
    assert_eq!(none(&req), "choose_columns");
    let matters = theory(
        &[
            (&complaints, Some(1), Some(1)),
            (&learning, Some(1), Some(2)),
        ],
        true,
    );
    let outside = theory(&[(&raises, Some(1), None)], true);
    req.theories = vec![matters.clone(), outside];
    assert_eq!(none(&req), "choose_columns");

    let Some(r) = rscript() else { return };
    let nothing = theory(
        &[(&complaints, Some(0), None), (&learning, Some(0), None)],
        true,
    );
    req.theories = vec![matters, nothing];
    let res = run_analysis(&data, &req, &r).unwrap();
    let t = res.tables.iter().find(|t| t.id == "theory_ratio").unwrap();
    assert!(t.rows[0].cells[0].unwrap() > 1000.0);
    assert_eq!(res.theories[1].claims[1].target, "learning");
}

/// The numbers that SPSS prints beside the ones above. Expected values: NumPy and SciPy.
#[test]
fn tables_carry_the_numbers_that_spss_prints_beside_them() {
    let Some(r) = rscript() else { return };
    let run = |csv: &str, kind, outcome: &str, group: &str, vars: &[&str]| {
        let data = open_csv(csv);
        run_analysis(&data, &request(&data, kind, outcome, group, vars), &r).unwrap()
    };

    let two = run(SLEEP, AnalysisKind::CompareGroups, "extra", "group", &[]);
    close(&two, "t_test", 0, "se_diff", 0.8490910);
    close(&two, "t_test", 1, "se_diff", 0.8490910);

    let three = run(PLANT, AnalysisKind::CompareGroups, "weight", "group", &[]);
    close(&three, "group_stats", 0, "ci_low", 4.6148816);
    close(&three, "group_stats", 0, "ci_high", 5.4491184);
    close(&three, "group_stats", 0, "max", 6.11);
    close(&three, "group_stats", 3, "n", 30.0);
    close(&three, "group_stats", 3, "sd", 0.7011918);
    close(&three, "group_stats", 3, "ci_low", 4.8111707);
    close(&three, "group_stats", 3, "min", 3.59);
    close(&three, "tukey", 0, "se_diff", 0.2787816);
    close(&three, "games_howell", 0, "se_diff", 0.3114349);

    let items = &[
        "rating",
        "complaints",
        "privileges",
        "learning",
        "raises",
        "critical",
        "advance",
    ];
    let scale = run(ATTITUDE, AnalysisKind::Reliability, "", "", items);
    close(&scale, "items", 0, "n", 30.0);
    close(&scale, "items", 0, "scale_mean", 358.4333333);
    close(&scale, "items", 0, "scale_var", 2388.1160920);

    let model = run(
        ATTITUDE,
        AnalysisKind::Regression,
        "rating",
        "",
        &["complaints", "privileges"],
    );
    close(&model, "coefficients", 1, "tolerance", 0.6883143);

    let related = run(ATTITUDE, AnalysisKind::Correlation, "", "", &items[..2]);
    close(&related, "correlation_descriptives", 0, "mean", 64.6333333);
    close(&related, "correlation_descriptives", 0, "sd", 12.1725619);
    close(&related, "correlation_descriptives", 0, "n", 30.0);
}

#[test]
fn frequencies_add_up_and_keep_missing_answers_apart() {
    let Some(r) = rscript() else { return };
    let data = open_csv("x,y\na,1\nb,1\nb,1\n,1\n");
    let req = request(&data, AnalysisKind::Descriptives, "", "", &["x"]);
    let res = run_analysis(&data, &req, &r).unwrap();
    let t = res.tables.iter().find(|t| t.id == "frequencies").unwrap();
    let rows: Vec<_> = t.rows.iter().map(|r| r.label.key.as_str()).collect();
    assert_eq!(rows[2..], ["valid_total", "missing", "total"]);
    close(&res, "frequencies", 0, "cum_percent", 100.0 / 3.0);
    close(&res, "frequencies", 1, "cum_percent", 100.0);
    close(&res, "frequencies", 2, "n", 3.0);
    close(&res, "frequencies", 4, "n", 4.0);
    let valid = t.columns.iter().position(|c| c.key == "valid_percent");
    assert_eq!(t.rows[4].cells[valid.unwrap()], None);
    close(&res, "statistics", 0, "V1", 3.0);
    close(&res, "statistics", 1, "V1", 1.0);
}

fn two_reports(locale: &str) -> Vec<SimpleDoc> {
    let doc = |title: &str, p: &str, value: f64| SimpleDoc {
        locale: locale.into(),
        title: title.into(),
        paragraphs: vec!["=1+1".into()],
        tables: vec![SimpleTable {
            own: false,
            title: "T".into(),
            heads: vec![],
            term: None,
            headers: vec!["".into(), "Mean".into(), "Sig.".into(), "Name".into()],
            rows: vec![vec!["a".into(), "-0.750".into(), p.into(), "Enter".into()]],
            numbers: vec![vec![Some(-0.7501234567), Some(value), None]],
            ..Default::default()
        }],
        pictures: vec![],
        answer: false,
        footnotes: vec!["note".into()],
        blocks: vec![],
        ..Default::default()
    };
    // Excel allows 31 letters in a sheet name, and neither these signs nor the same name twice.
    vec![
        doc(
            "نتيجة: هل [يختلف] المتوسط بين المجموعتين؟",
            "< .001",
            1.5e-9,
        ),
        doc("نتيجة: هل [يختلف] المتوسط بين المجموعتين؟", ".035", 0.0351),
    ]
}

#[test]
fn the_whole_list_goes_to_excel_as_numbers_that_look_like_the_screen() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("out.xlsx");
    let svc = AppService::open_in_memory(None).unwrap();
    svc.export_reports(path.to_str().unwrap(), &two_reports("ar"), &Look::default())
        .unwrap();

    let mut book: calamine::Xlsx<_> = calamine::open_workbook(&path).unwrap();
    let names = calamine::Reader::sheet_names(&book);
    assert_eq!(names.len(), 2);
    assert_ne!(names[0], names[1]);
    let sheet = calamine::Reader::worksheet_range(&mut book, &names[0]).unwrap();
    let cells: Vec<_> = sheet.used_cells().map(|(_, _, c)| c.clone()).collect();
    assert!(cells.contains(&calamine::Data::Float(-0.7501234567)));
    assert!(cells.contains(&calamine::Data::Float(1.5e-9)));
    assert!(cells.contains(&calamine::Data::String("\u{200e}=1+1\u{200e}".into())));
    assert!(cells.contains(&calamine::Data::String("Enter".into())));

    let part = |name: &str| {
        let mut zip = zip::ZipArchive::new(std::fs::File::open(&path).unwrap()).unwrap();
        std::io::read_to_string(zip.by_name(name).unwrap()).unwrap()
    };
    let styles = part("xl/styles.xml");
    assert!(
        styles.contains(r#"formatCode="&quot;&lt; .001&quot;_0_0""#),
        "{styles}"
    );
    assert!(styles.contains(r#"formatCode=".000_0_0""#), "{styles}");
    // Arabic beside an English name keeps its order only in a cell that reads from the right.
    assert!(styles.contains(r#"readingOrder="2""#), "{styles}");
    let sheet = part("xl/worksheets/sheet1.xml");
    assert!(sheet.contains(r#"rightToLeft="1""#));
    assert!(
        !sheet.contains("<f>"),
        "typed text must not become a formula"
    );
}

#[test]
fn the_whole_list_goes_to_one_word_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("out.docx");
    let svc = AppService::open_in_memory(None).unwrap();
    svc.export_reports(path.to_str().unwrap(), &two_reports("en"), &Look::default())
        .unwrap();
    let mut zip = zip::ZipArchive::new(std::fs::File::open(&path).unwrap()).unwrap();
    let xml = std::io::read_to_string(zip.by_name("word/document.xml").unwrap()).unwrap();
    assert_eq!(xml.matches("Heading1").count(), 2);
    assert!(xml.contains("&lt; .001") && xml.contains(".035"));

    let other = dir.path().join("out.exe");
    let refused = svc.export_reports(
        other.to_str().unwrap(),
        &two_reports("en"),
        &Look::default(),
    );
    assert!(refused.is_err() && !other.exists());
}

/// Every look, the app's own first.
fn looks() -> [Look; 4] {
    [
        LookStyle::App,
        LookStyle::Spss,
        LookStyle::Apa,
        LookStyle::Thesis,
    ]
    .map(|style| Look {
        style,
        font: "Sakkal <Majalla>".into(),
        text_size: 16,
        table_size: 13,
    })
}

#[test]
fn a_look_changes_no_number_in_excel() {
    let dir = tempfile::tempdir().unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let docs = [two_reports("ar"), vec![script_report()]].concat();
    let read = |look: &Look| {
        let path = dir.path().join("look.xlsx");
        svc.export_reports(path.to_str().unwrap(), &docs, look)
            .unwrap();
        let mut book: calamine::Xlsx<_> = calamine::open_workbook(&path).unwrap();
        (0..docs.len())
            .map(|n| {
                calamine::Reader::worksheet_range_at(&mut book, n)
                    .unwrap()
                    .unwrap()
            })
            .map(|sheet| {
                sheet
                    .used_cells()
                    .map(|(r, c, v)| (r, c, v.clone()))
                    .collect::<Vec<_>>()
            })
            .collect::<Vec<_>>()
    };
    let [own, others @ ..] = looks();
    let expected = read(&own);
    for look in &others {
        assert_eq!(read(look), expected, "{look:?}");
    }
}

#[test]
fn a_look_changes_no_text_in_word() {
    let docs = [two_reports("ar"), two_reports("en"), vec![script_report()]].concat();
    let part = |look: &Look, name: &str| {
        let bytes = simple_docx(&docs, look).unwrap();
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
        let xml = std::io::read_to_string(zip.by_name(name).unwrap()).unwrap();
        xml
    };
    let texts = |look: &Look| {
        let xml = part(look, "word/document.xml");
        xml.split("<w:t xml:space=\"preserve\">")
            .skip(1)
            .map(|x| x.split("</w:t>").next().unwrap().to_string())
            .collect::<Vec<_>>()
    };
    let [own, others @ ..] = looks();
    let expected = texts(&own);
    assert!(expected.len() > 40);
    for look in &others {
        assert_eq!(texts(look), expected, "{look:?}");
    }
    let styles = part(&others[2], "word/styles.xml");
    assert!(styles.contains(r#"w:cs="Sakkal &lt;Majalla&gt;""#));
    assert!(
        styles.contains(r#"<w:szCs w:val="32"/>"#) && styles.contains(r#"<w:szCs w:val="26"/>"#)
    );
}

#[test]
fn a_title_of_two_lines_has_its_number_above_its_name() {
    let mut doc = two_reports("en").remove(0);
    doc.tables[0].title = "Table 1\nMeans".into();
    doc.paragraphs = vec!["(p < .001)".into()];
    let bytes = simple_docx(&[doc], &looks()[2]).unwrap();
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let xml = std::io::read_to_string(zip.by_name("word/document.xml").unwrap()).unwrap();
    assert!(xml.contains(">Table 1</w:t>") && xml.contains(">Means</w:t>"));
    assert!(xml.contains("(p\u{a0}&lt;\u{a0}.001)"));
}

/// The smallest PNG header that says how large the picture is.
fn picture(width: u32, height: u32) -> String {
    use base64::Engine;
    let mut png = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
    png.extend(width.to_be_bytes());
    png.extend(height.to_be_bytes());
    png.extend([8, 2, 0, 0, 0, 0, 0, 0, 0]);
    base64::engine::general_purpose::STANDARD.encode(png)
}

fn script_report() -> SimpleDoc {
    SimpleDoc {
        locale: "ar".into(),
        title: "سكريبت".into(),
        paragraphs: vec![],
        tables: vec![],
        pictures: vec![],
        answer: false,
        footnotes: vec![],
        blocks: vec![
            SimpleBlock::Code {
                text: format!("=2+2 <b>\nsecond\u{1b}[0m\n{}", "x".repeat(40_000)),
            },
            SimpleBlock::Table(SimpleTable {
                own: false,
                title: String::new(),
                heads: vec![],
                term: None,
                headers: vec!["".into(), "p".into()],
                rows: vec![vec!["1".into(), "1.5e-05".into()]],
                numbers: vec![vec![Some(1.5e-5)]],
                ..Default::default()
            }),
            SimpleBlock::Image {
                data: picture(1600, 1100),
                alt: "رسم".into(),
            },
            SimpleBlock::Image {
                data: "not a picture".into(),
                alt: "".into(),
            },
            SimpleBlock::Text {
                text: "end".into(),
                tone: Default::default(),
            },
        ],
        ..Default::default()
    }
}

#[test]
fn the_output_of_a_script_goes_to_word_in_its_order_with_its_plots() {
    let bytes = simple_docx(&[script_report()], &Look::default()).unwrap();
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let mut part = |name: &str| {
        let mut data = Vec::new();
        std::io::Read::read_to_end(&mut zip.by_name(name).unwrap(), &mut data).unwrap();
        String::from_utf8_lossy(&data).into_owned()
    };
    let xml = part("word/document.xml");
    let places: Vec<_> = ["=2+2 &lt;b&gt;", "1.5e-05", "<w:drawing>", ">end<"]
        .iter()
        .map(|x| xml.find(x).unwrap_or_else(|| panic!("{x} is missing")))
        .collect();
    assert!(places.is_sorted());
    assert_eq!(xml.matches("<w:drawing>").count(), 1);
    // The plot keeps its shape and fits between the margins.
    let size = |name: &str| {
        let at = xml.find("<wp:extent").unwrap();
        let from = at + xml[at..].find(&format!("{name}=\"")).unwrap() + name.len() + 2;
        xml[from..]
            .split('"')
            .next()
            .unwrap()
            .parse::<f64>()
            .unwrap()
    };
    assert!(size("cx") <= 5_731_510.0);
    assert!((size("cx") / size("cy") - 1600.0 / 1100.0).abs() < 1e-3);
    assert!(part("[Content_Types].xml").contains(r#"Extension="png""#));
    assert!(part("word/_rels/document.xml.rels").contains("media/image1.png"));
    assert!(part("word/media/image1.png").contains("PNG"));
}

#[test]
fn a_chapter_goes_to_word_with_headings_captions_and_its_own_direction() {
    let doc: SimpleDoc = serde_json::from_value(serde_json::json!({
        "locale": "ar", "title": "النتائج", "paragraphs": [], "tables": [], "footnotes": [],
        "blocks": [
            {"type": "heading", "level": 2, "text": "الفروض"},
            {"type": "heading", "level": 3, "text": "الفرض الأول"},
            {"type": "table", "own": true, "title": "جدول (4-1): وصف", "headers": ["", "ت"], "rows": [["أ", "-0.5"]]},
            {"type": "text", "text": "ملاحظة", "tone": "note"},
            {"type": "text", "text": "القرار", "tone": "strong"},
        ],
    }))
    .unwrap();
    for look in [
        Look::default(),
        serde_json::from_value(serde_json::json!({"style": "thesis", "font": "Arial", "textSize": 14, "tableSize": 12})).unwrap(),
    ] {
        let bytes = simple_docx(std::slice::from_ref(&doc), &look).unwrap();
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
        let mut part = |name: &str| std::io::read_to_string(zip.by_name(name).unwrap()).unwrap();
        let (xml, styles) = (part("word/document.xml"), part("word/styles.xml"));
        for style in ["Heading1", "Heading2", "Heading3", "TableTitle", "Note"] {
            // The empty line under a table is a small one too.
            let count = if style == "Note" { 2 } else { 1 };
            assert_eq!(xml.matches(&format!(r#"w:val="{style}"/>"#)).count(), count, "{style}");
            assert!(styles.contains(&format!(r#"w:styleId="{style}""#)), "{style}");
        }
        // Word finds its headings and captions by these names.
        for name in ["heading 2", "heading 3", "caption"] {
            assert!(styles.contains(&format!(r#"<w:name w:val="{name}"/>"#)));
        }
        // The headings of a short table never stand alone at the end of a page.
        assert_eq!(xml.matches("<w:keepNext/>").count(), 2);
        assert!(xml.contains("<w:bidiVisual/>"));
        // A number is read from the left, so its sign stays in front.
        assert!(xml.contains(r#"<w:bidi w:val="0"/>"#) && xml.contains(">-0.5<"));
    }
}

#[test]
fn the_output_of_a_script_goes_to_excel() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("out.xlsx");
    let svc = AppService::open_in_memory(None).unwrap();
    svc.export_reports(path.to_str().unwrap(), &[script_report()], &Look::default())
        .unwrap();
    let mut book: calamine::Xlsx<_> = calamine::open_workbook(&path).unwrap();
    let sheet = calamine::Reader::worksheet_range_at(&mut book, 0)
        .unwrap()
        .unwrap();
    let at = |wanted: &calamine::Data| sheet.used_cells().find(|c| c.2 == wanted).map(|c| c.0);
    let text = |s: &str| calamine::Data::String(s.into());
    assert!(at(&text("=2+2 <b>")).is_some());
    assert!(at(&text("second")).is_some() || at(&text("second[0m")).is_some());
    let number = at(&calamine::Data::Float(1.5e-5)).unwrap();
    // The text after a plot starts below it.
    assert!(at(&text("end")).unwrap() > number + 15);
    let mut zip = zip::ZipArchive::new(std::fs::File::open(&path).unwrap()).unwrap();
    assert!(zip.by_name("xl/media/image1.png").is_ok());
    let styles = std::io::read_to_string(zip.by_name("xl/styles.xml").unwrap()).unwrap();
    assert!(styles.contains(r#"formatCode="0.0E+00_0_0""#), "{styles}");
    // R writes from the left. In a sheet that starts at the right, its long lines would be cut off.
    let xml = std::io::read_to_string(zip.by_name("xl/worksheets/sheet1.xml").unwrap()).unwrap();
    assert!(!xml.contains("rightToLeft"));
}

#[test]
fn a_list_too_large_to_open_again_is_not_saved() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("big.tsout");
    let path = path.to_str().unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let doc = |n: usize| serde_json::json!({"format": "thesis-studio-output", "v": 1, "items": ["x".repeat(n)]});
    svc.save_output_file(path, &doc(10), None).unwrap();
    let refused = svc.save_output_file(path, &doc(101 * 1024 * 1024), None);
    assert_eq!(error_code(refused), "output_too_large");
    assert_eq!(svc.open_output_file(path).unwrap(), doc(10));
}

/// Reads a file with R's own `foreign`, keeping the codes that stand for "no answer".
fn seen_by_r(r: &Path, sav: &Path, code: &str) -> String {
    let script = format!(
        "x <- suppressWarnings(foreign::read.spss(commandArgs(TRUE)[1], use.value.labels = FALSE, use.missings = FALSE)); {code}"
    );
    let out = std::process::Command::new(r)
        .args(["--vanilla", "-e", &script])
        .arg(sav)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8(out.stdout).unwrap()
}

const LONG_QUESTION: &str = "1. أشعر بالرضا عن الخدمات التي تقدمها الكلية للطلاب";

/// A questionnaire with answers in words, a code for "no answer", a long question and a reversed item.
fn prepared_questionnaire(dir: &Path) -> (AppService, DatasetSummary) {
    let path = dir.join("answers.csv");
    let long = "كلام ".repeat(120);
    fs::write(
        &path,
        format!(
            "age,النوع,with,{LONG_QUESTION},q2,q3,note\n\
             21.5,ذكر,1,موافق,4,2,{long}\n\
             99,أنثى,2,محايد,5,1,\n\
             ,ذكر,3,موافق,3,3,x\n"
        ),
    )
    .unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let opened = svc
        .open_dataset(path.to_str().unwrap(), None, None, None)
        .unwrap();
    let preparation = serde_json::from_value(serde_json::json!({
        "missing": [{"column": "V1", "value": 99.0}],
        "codings": [{"columns": ["V4"], "answers": [{"text": "موافق", "value": 5}, {"text": "محايد", "value": 3}]}],
        "axes": [{"key": "S1", "name": "الرضا", "items": ["C4", "V5", "V6"], "reversed": ["V6"], "min": 1, "max": 5, "minAnswered": 0.5}],
    }))
    .unwrap();
    let summary = svc.prepare_dataset(&opened.token, &preparation).unwrap();
    (svc, summary)
}

#[test]
fn the_data_goes_to_an_spss_file_and_comes_back_the_same() {
    let Some(r) = rscript() else { return };
    let dir = tempfile::tempdir().unwrap();
    let (svc, before) = prepared_questionnaire(dir.path());
    let sav = dir.path().join("بيانات.sav");
    svc.save_dataset(&before.token, sav.to_str().unwrap())
        .unwrap();

    let after = open_sav(&sav).unwrap().summary;
    let names: Vec<_> = after.columns.iter().map(|c| c.name.as_str()).collect();
    // WITH is a word of SPSS's own language, and a whole question is no name for a variable.
    assert_eq!(
        names,
        [
            "age",
            "النوع",
            "with_",
            "V4",
            "q2",
            "q3",
            "note",
            "C4",
            "R6",
            "الرضا"
        ]
    );
    let about = |i: usize| after.columns[i].description.as_deref();
    assert_eq!(about(0), None);
    assert_eq!(about(3), Some(LONG_QUESTION));
    assert!(about(7).unwrap().starts_with(LONG_QUESTION));
    assert_eq!(after.preview.len(), before.preview.len());
    for (was, is) in before.preview.iter().zip(&after.preview) {
        for (i, (a, b)) in was.iter().zip(is).enumerate() {
            assert_eq!(a.trim(), b, "column {i}");
        }
    }

    // 99 is still in the file, declared as "no answer". An empty cell is not 99.
    let ages = seen_by_r(
        &r,
        &sav,
        "cat(x[[1]]); cat('|', attr(x, 'missings')[[1]]$value)",
    );
    assert_eq!(ages.trim(), "21.5 99 NA| 99");
}

#[test]
fn two_people_in_a_row_keep_their_own_no_answer_codes_in_an_spss_file() {
    let Some(r) = rscript() else { return };
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("families.csv");
    // The rows of the file are in another order than the rows of the families.
    fs::write(
        &path,
        "family,who,age,rooms,q1,q2\n\
         F9,Mother,99,99,1,1\n\
         F1,Father,99,99,1,1\n\
         F1,Father,41,3,4,4\n\
         F2,Mother,99,99,5,3\n\
         F2,Father,52,99,3,3\n\
         F1,Mother,33,3,2,4\n",
    )
    .unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let opened = svc
        .open_dataset(path.to_str().unwrap(), None, None, None)
        .unwrap();
    let preparation = serde_json::from_value(serde_json::json!({
        // One person is left out, so the rows no longer stand where the file has them.
        "excluded": [{"type": "rows", "rows": [3]}],
        "missing": [{"column": "V3", "value": 99.0}, {"column": "V4", "value": 99.0}],
        "axes": [{"key": "S1", "name": "Care", "items": ["V5", "V6"], "reversed": [], "min": 1, "max": 5, "minAnswered": 1.0}],
        "joined": {"unit": "V1", "role": "V2", "first": "Mother", "second": "Father"},
    }))
    .unwrap();
    let data = svc.prepare_dataset(&opened.token, &preparation).unwrap();
    let sav = dir.path().join("joined.sav");
    svc.save_dataset(&data.token, sav.to_str().unwrap())
        .unwrap();

    let names: Vec<_> = open_sav(&sav)
        .unwrap()
        .summary
        .columns
        .iter()
        .map(|c| c.name.clone())
        .collect();
    for name in ["Care", "Care_Mother", "Care_Father", "age_Mother", "rooms"] {
        assert!(names.contains(&name.to_string()), "{name}: {names:?}");
    }
    assert_eq!(names.iter().collect::<BTreeSet<_>>().len(), names.len());
    // Families in the order of the file: F1, then F2. The mean of two ages has no code.
    let seen = seen_by_r(
        &r,
        &sav,
        "for (v in c('V3', 'age_Mother', 'age_Father', 'rooms', 'Care')) cat(v, x[[v]], '')",
    );
    assert_eq!(
        seen.trim(),
        "V3 37 NA age_Mother 33 99 age_Father 41 52 rooms 3 99 Care 3.5 3.5"
    );
}

#[test]
fn names_that_spss_refuses_or_takes_for_the_same_are_changed() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("names.csv");
    fs::write(
        &path,
        "Q1,q1,2020,a b,$x,end.,(1),ALL\n1,2,3,4,5,6,7,8\n2,3,4,5,6,7,8,9\n",
    )
    .unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let token = svc
        .open_dataset(path.to_str().unwrap(), None, None, None)
        .unwrap()
        .token;
    let sav = dir.path().join("names.sav");
    svc.save_dataset(&token, sav.to_str().unwrap()).unwrap();
    let after = open_sav(&sav).unwrap().summary;
    let names: Vec<_> = after.columns.iter().map(|c| c.name.as_str()).collect();
    assert_eq!(names, ["Q1", "q1_2", "V3", "a_b", "x", "end", "V7", "ALL_"]);
    assert_eq!(after.columns[2].description.as_deref(), Some("2020"));
    assert_eq!(after.preview[0], ["1", "2", "3", "4", "5", "6", "7", "8"]);
}

#[test]
fn saving_the_data_never_replaces_the_file_it_came_from() {
    let dir = tempfile::tempdir().unwrap();
    let (svc, data) = prepared_questionnaire(dir.path());
    let sav = dir.path().join("original.sav");
    let target = sav.to_str().unwrap();
    svc.save_dataset(&data.token, target).unwrap();
    let original = fs::read(&sav).unwrap();

    let svc = AppService::open_in_memory(None).unwrap();
    let token = svc.open_dataset(target, None, None, None).unwrap().token;
    assert_eq!(
        error_code(svc.save_dataset(&token, target)),
        "save_over_source"
    );
    assert_eq!(fs::read(&sav).unwrap(), original);
    assert_eq!(
        error_code(svc.save_dataset("another file", target)),
        "file_changed"
    );
    assert!(svc
        .save_dataset(&token, dir.path().join("x.csv").to_str().unwrap())
        .is_err());
}

/// Writes a small SPSS file with the kinds of columns that this app itself never writes.
fn foreign_sav(path: &Path) {
    use ambers::{Compression, MissingSpec, SpssMetadata, Value};
    use arrow::array::{
        ArrayRef, Date32Array, DurationMicrosecondArray, Float64Array, StringArray,
        TimestampMicrosecondArray,
    };
    use std::sync::Arc;
    let moment = 1_525_601_410_000_000;
    let columns: [(&str, ArrayRef); 5] = [
        ("day", Arc::new(Date32Array::from(vec![Some(17_657), None]))),
        (
            "sent",
            Arc::new(TimestampMicrosecondArray::from(vec![Some(moment), None])),
        ),
        (
            "took",
            Arc::new(DurationMicrosecondArray::from(vec![
                36_610_000_000,
                125_500_000,
            ])),
        ),
        ("score", Arc::new(Float64Array::from(vec![0.1, 999.0]))),
        ("city", Arc::new(StringArray::from(vec!["القاهرة", "-"]))),
    ];
    let batch = arrow::record_batch::RecordBatch::try_from_iter(columns).unwrap();
    let mut meta = SpssMetadata::default();
    let all_nines = MissingSpec::Range {
        lo: 990.0,
        hi: 999.0,
    };
    let missing = &mut meta.variable_missing_values;
    missing.insert("score".into(), vec![all_nines]);
    missing.insert("city".into(), vec![MissingSpec::StringValue("-".into())]);
    let labels = [(Value::Numeric(999.0), "رفض الإجابة".to_string())];
    meta.variable_value_labels
        .insert("score".into(), labels.into_iter().collect());
    ambers::write_sav(path, &batch, &meta, Compression::Zlib, None).unwrap();
}

#[test]
fn an_spss_file_opens_without_r_with_its_dates_and_missing_codes() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("data.zsav");
    foreign_sav(&path);
    let svc = AppService::open_in_memory(None).unwrap();
    let opened = svc
        .open_dataset(path.to_str().unwrap(), None, None, None)
        .unwrap();
    assert_eq!(
        opened.preview,
        [
            [
                "2018-05-06",
                "2018-05-06 10:10:10",
                "10:10:10",
                "0.1",
                "القاهرة"
            ],
            ["", "", "00:02:05.5", "", ""]
        ]
    );
    assert!(opened.columns[3].labelled);
}

#[test]
fn a_damaged_spss_file_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("data.sav");
    foreign_sav(&path);
    let whole = fs::read(&path).unwrap();
    for bytes in [&whole[..200], b"not SPSS at all"] {
        fs::write(&path, bytes).unwrap();
        assert_eq!(error_code(open_sav(&path)), "sav_unreadable");
    }
}

/// Runs one of the rank, repeated or category analyses with extra choices.
fn run_with(
    data: &Dataset,
    req: DataAnalysisRequest,
    set: impl Fn(&mut DataAnalysisRequest),
) -> CoreResult<DataAnalysisResult> {
    let mut req = req;
    set(&mut req);
    run_analysis(data, &req, &rscript().expect("checked by the test"))
}

/// The page sends people who look for Cochran's Q here, so with 1 and 0 it has to be that number. Its formula stands in the
/// test: (k - 1)(k * sum of the squared columns - total squared) / (k * total - sum of the squared rows).
#[test]
fn friedman_on_yes_and_no_is_cochrans_q() {
    if rscript().is_none() {
        return;
    }
    let people = [
        [1, 1, 0],
        [1, 1, 1],
        [0, 1, 0],
        [1, 1, 0],
        [0, 0, 0],
        [1, 1, 0],
        [1, 0, 0],
        [1, 1, 1],
        [0, 1, 0],
        [1, 1, 0],
        [0, 1, 1],
        [1, 1, 0],
        [0, 0, 0],
        [1, 0, 1],
        [1, 1, 0],
        [0, 1, 0],
    ];
    let k = 3.0;
    let columns: f64 = (0..3)
        .map(|c| people.iter().map(|p| f64::from(p[c])).sum::<f64>().powi(2))
        .sum();
    let rows = people.iter().map(|p| f64::from(p.iter().sum::<i32>()));
    let (total, squares) = (rows.clone().sum::<f64>(), rows.map(|r| r * r).sum::<f64>());
    let q = (k - 1.0) * (k * columns - total * total) / (k * total - squares);

    let mut text = "first,second,third\n".to_string();
    for [a, b, c] in people {
        text += &format!("{a},{b},{c}\n");
    }
    let data = open_csv(&text);
    let req = request(
        &data,
        AnalysisKind::Repeated,
        "",
        "",
        &["first", "second", "third"],
    );
    let res = run_with(&data, req, |r| r.ranks = true).unwrap();
    let chi2 = cell(&res, "friedman", 0, "chi2");
    assert!((chi2 - q).abs() < 1e-9, "{chi2} is not {q}");
    assert_eq!(cell(&res, "friedman", 0, "df"), 2.0);
}

/// Expected values are printed in R's documentation of `t.test`, `kruskal.test`, `friedman.test`,
/// `mcnemar.test` and `fisher.test`, for data from published books.
#[test]
fn paired_and_rank_tests_match_published_examples() {
    if rscript().is_none() {
        return;
    }
    let close = |a: f64, b: f64, tol: f64| assert!((a - b).abs() < tol, "{a} is not {b}");

    // Student's sleep data (1908).
    let data = open_csv(
        "a,b\n0.7,1.9\n-1.6,0.8\n-0.2,1.1\n-1.2,0.1\n-0.1,-0.1\n3.4,4.4\n3.7,5.5\n0.8,1.6\n0,4.6\n2,3.4\n",
    );
    let req = || request(&data, AnalysisKind::Repeated, "", "", &["a", "b"]);
    let res = run_with(&data, req(), |_| {}).unwrap();
    close(cell(&res, "paired_test", 0, "t"), -4.0621, 5e-5);
    close(cell(&res, "paired_test", 0, "p"), 0.002833, 5e-7);
    close(cell(&res, "paired_test", 0, "diff"), -1.58, 1e-12);
    close(cell(&res, "paired_test", 0, "ci_low"), -2.4598858, 5e-8);
    let res = run_with(&data, req(), |r| r.ranks = true).unwrap();
    // Nine people changed, all in one direction: 2 of the 512 patterns are as extreme.
    close(cell(&res, "wilcoxon", 0, "p_exact"), 2.0 / 512.0, 1e-12);
    close(cell(&res, "effect_size", 0, "value"), -1.0, 1e-12);

    // Hollander and Wolfe (1973), rounding first base.
    let times = [
        [5.40, 5.50, 5.55],
        [5.85, 5.70, 5.75],
        [5.20, 5.60, 5.50],
        [5.55, 5.50, 5.40],
        [5.90, 5.85, 5.70],
        [5.45, 5.55, 5.60],
        [5.40, 5.40, 5.35],
        [5.45, 5.50, 5.35],
        [5.25, 5.15, 5.00],
        [5.85, 5.80, 5.70],
        [5.25, 5.20, 5.10],
        [5.65, 5.55, 5.45],
        [5.60, 5.35, 5.45],
        [5.05, 5.00, 4.95],
        [5.50, 5.50, 5.40],
        [5.45, 5.55, 5.50],
        [5.55, 5.55, 5.35],
        [5.45, 5.50, 5.55],
        [5.50, 5.45, 5.25],
        [5.65, 5.60, 5.40],
        [5.70, 5.65, 5.55],
        [6.30, 6.30, 6.25],
    ];
    let mut text = "a,b,c\n".to_string();
    for [a, b, c] in times {
        text += &format!("{a},{b},{c}\n");
    }
    let data = open_csv(&text);
    let req = request(&data, AnalysisKind::Repeated, "", "", &["a", "b", "c"]);
    let res = run_with(&data, req, |r| r.ranks = true).unwrap();
    close(cell(&res, "friedman", 0, "chi2"), 11.143, 5e-4);
    close(cell(&res, "friedman", 0, "p"), 0.003805, 5e-7);
    // The pairs as SPSS compares them: mean ranks 53/22, 47/22 and 32/22, standard error sqrt(12 / 132).
    close(
        cell(&res, "friedman_dunn", 1, "rank_diff"),
        21.0 / 22.0,
        1e-9,
    );
    let z = 21.0 / 22.0 / (12.0f64 / 132.0).sqrt();
    close(cell(&res, "friedman_dunn", 1, "z"), z, 1e-9);
    let p = cell(&res, "friedman_dunn", 1, "p");
    close(
        cell(&res, "friedman_dunn", 1, "p_bonferroni"),
        3.0 * p,
        1e-12,
    );
    close(cell(&res, "friedman_dunn", 0, "p_bonferroni"), 1.0, 1e-12);

    // 20 of 30 people went up. SPSS uses (10 + 0.5 - 15) / sqrt(30 / 4) once more than 25 changed.
    let data = open_csv(&("a,b\n".to_string() + &"1,2\n".repeat(20) + &"2,1\n".repeat(10)));
    let req = request(&data, AnalysisKind::Repeated, "", "", &["a", "b"]);
    let res = run_with(&data, req, |r| r.ranks = true).unwrap();
    close(cell(&res, "sign_test", 0, "p"), 0.098737, 5e-7);
    close(cell(&res, "sign_test", 0, "z"), -1.643168, 5e-7);
    close(cell(&res, "sign_test", 0, "p_approx"), 0.100348, 5e-7);

    // Hollander and Wolfe (1973), mucociliary efficiency.
    let data = open_csv(
        "y,g\n2.9,1\n3.0,1\n2.5,1\n2.6,1\n3.2,1\n3.8,2\n2.7,2\n4.0,2\n2.4,2\n2.8,3\n3.4,3\n3.7,3\n2.2,3\n2.0,3\n",
    );
    let req = request(&data, AnalysisKind::CompareGroups, "y", "g", &[]);
    let res = run_with(&data, req, |r| r.ranks = true).unwrap();
    close(cell(&res, "kruskal", 0, "h"), 0.77143, 5e-6);
    close(cell(&res, "kruskal", 0, "p"), 0.68, 5e-4);
}

fn pairs_csv(counts: &[(&str, &str, usize)]) -> String {
    let mut text = "first,second\n".to_string();
    for (a, b, n) in counts {
        text += &format!("{a},{b}\n").repeat(*n);
    }
    text
}

#[test]
fn category_tests_match_published_examples() {
    if rscript().is_none() {
        return;
    }
    let close = |a: f64, b: f64, tol: f64| assert!((a - b).abs() < tol, "{a} is not {b}");

    // Agresti (1990), approval of a president in two surveys of the same people.
    let approval = [
        ("Approve", "Approve", 794),
        ("Approve", "Disapprove", 150),
        ("Disapprove", "Approve", 86),
        ("Disapprove", "Disapprove", 570),
    ];
    let data = open_csv(&pairs_csv(&approval));
    let req = || request(&data, AnalysisKind::Association, "first", "second", &[]);
    let res = run_with(&data, req(), |r| r.paired = true).unwrap();
    // Without the continuity correction the value is (150 - 86)^2 / 236. `mcnemar.test` prints 16.818 with it.
    close(cell(&res, "mcnemar", 0, "chi2"), 4096.0 / 236.0, 1e-9);
    close(cell(&res, "mcnemar", 2, "chi2"), 16.818, 5e-4);
    close(cell(&res, "mcnemar", 2, "p"), 4.115e-5, 5e-9);
    assert_eq!(res.rows_used, 1600);
    assert_eq!(res.tables[0].rows[0].label.names, ["Approve"]);

    // Fisher's tea drinker: p = 0.4857.
    let data = open_csv(&pairs_csv(&[
        ("Milk", "Milk", 3),
        ("Milk", "Tea", 1),
        ("Tea", "Milk", 1),
        ("Tea", "Tea", 3),
    ]));
    let req = request(&data, AnalysisKind::Association, "first", "second", &[]);
    let res = run_with(&data, req, |_| {}).unwrap();
    close(cell(&res, "chi_square", 3, "p"), 0.4857, 5e-5);
    close(cell(&res, "chi_square", 1, "chi2"), 2.0, 1e-12);

    // Agresti (2002), job satisfaction: p = 0.7827. Low expected counts, so Fisher's test leads.
    let table = [[1, 2, 1, 0], [3, 3, 6, 1], [10, 10, 14, 9], [6, 7, 12, 11]];
    let mut counts = vec![];
    let levels = ["a", "b", "c", "d"];
    for (i, row) in table.iter().enumerate() {
        for (j, n) in row.iter().enumerate() {
            counts.push((levels[i], levels[j], *n));
        }
    }
    let data = open_csv(&pairs_csv(&counts));
    let req = request(&data, AnalysisKind::Association, "first", "second", &[]);
    let res = run_with(&data, req, |_| {}).unwrap();
    close(cell(&res, "chi_square", 1, "p"), 0.7827, 0.005);
    assert!(res.notes.iter().any(|n| n.code == "fisher_leads"));
}

#[test]
fn the_same_answer_is_found_under_another_code() {
    if rscript().is_none() {
        return;
    }
    // Codes follow the order of appearance or the alphabet, so each column may number its words alone.
    let mut text = "first,second\n".to_string();
    for (a, b, n) in [
        ("نعم", "لا", 9),
        ("لا", "نعم", 2),
        ("نعم", "نعم", 5),
        ("لا", "لا", 4),
    ] {
        text += &format!("{a},{b}\n").repeat(n);
    }
    let data = open_csv(&text);
    let req = || request(&data, AnalysisKind::Association, "first", "second", &[]);
    let res = run_with(&data, req(), |r| r.paired = true).unwrap();
    // 11 people changed, 2 of them one way: 2 * (1 + 11 + 55) / 2^11.
    let p = cell(&res, "mcnemar", 1, "p");
    assert!((p - 134.0 / 2048.0).abs() < 1e-12, "{p}");
    let change = res.tables.iter().find(|t| t.id == "share_change").unwrap();
    let share = change.rows[0].cells[0].unwrap();
    let expected = if change.subject.as_ref().unwrap().names == ["نعم"] {
        70.0
    } else {
        30.0
    };
    assert!((share - expected).abs() < 1e-9, "{share}");

    let other = open_csv("first,second\nyes,Yes\nno,No\nyes,No\n");
    let req = request(&other, AnalysisKind::Association, "first", "second", &[]);
    let refused = run_with(&other, req, |r| r.paired = true);
    assert_eq!(error_code(refused), "same_answers_needed");
    let other = open_csv("first,second\na,a\nb,b\nc,a\n");
    let req = request(&other, AnalysisKind::Association, "first", "second", &[]);
    let refused = run_with(&other, req, |r| r.paired = true);
    assert_eq!(error_code(refused), "two_answers_needed");
}

#[test]
fn tests_for_the_same_people_say_when_nothing_changed() {
    if rscript().is_none() {
        return;
    }
    let data = open_csv("a,b,c,d\n1.1,1.1,2.1,5\n2.3,2.3,3.3,5\n4.7,4.7,5.7,6\n5,5,6,9\n");
    let run = |columns: &[&str], ranks: bool| {
        let req = request(&data, AnalysisKind::Repeated, "", "", columns);
        run_with(&data, req, |r| r.ranks = ranks)
    };
    assert_eq!(error_code(run(&["a", "b"], false)), "no_differences");
    assert_eq!(error_code(run(&["a", "b"], true)), "no_differences");
    assert_eq!(error_code(run(&["a", "c"], false)), "constant_difference");
    assert_eq!(error_code(run(&["a"], false)), "choose_columns");
    // One pair without a spread does not hide the other pairs.
    let res = run(&["a", "b", "d"], false).unwrap();
    let pairs = res
        .tables
        .iter()
        .find(|t| t.id == "repeated_pairs")
        .unwrap();
    assert_eq!(pairs.rows.len(), 3);
    assert!(run(&["a", "b", "d"], true).is_ok());
}

#[test]
fn scheffe_is_shown_only_when_asked_for() {
    if rscript().is_none() {
        return;
    }
    let data = open_csv("y,g\n1,a\n2,a\n4,a\n3,b\n5,b\n6,b\n7,c\n9,c\n8,c\n");
    let req = || request(&data, AnalysisKind::CompareGroups, "y", "g", &[]);
    let has = |r: &DataAnalysisResult| r.tables.iter().any(|t| t.id == "scheffe");
    assert!(!has(&run_with(&data, req(), |_| {}).unwrap()));
    let res = run_with(&data, req(), |r| r.scheffe = true).unwrap();
    assert!(has(&res));
    let (scheffe, tukey) = (cell(&res, "scheffe", 1, "p"), cell(&res, "tukey", 1, "p"));
    assert!(scheffe > tukey, "Scheffé is the more cautious one");
}

/// Averages of averages, such as 3.3888..., must tie exactly where the whole numbers behind them do.
#[test]
fn averages_that_are_equal_on_paper_keep_their_ties() {
    if rscript().is_none() {
        return;
    }
    let (mut whole, mut averages) = ("a,b\n".to_string(), "a,b\n".to_string());
    let mut seed = 7u64;
    let mut next = || {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        18 + (seed >> 16) % 73
    };
    for _ in 0..300 {
        let (a, b) = (next(), next());
        whole += &format!("{a},{b}\n");
        averages += &format!("{},{}\n", a as f64 / 18.0, b as f64 / 18.0);
    }
    let p = |text: &str| {
        let data = open_csv(text);
        let req = request(&data, AnalysisKind::Repeated, "", "", &["a", "b"]);
        let res = run_with(&data, req, |r| r.ranks = true).unwrap();
        (
            cell(&res, "wilcoxon", 0, "z"),
            cell(&res, "sign_test", 0, "p"),
        )
    };
    let (one, two) = (p(&whole), p(&averages));
    assert!((one.0 - two.0).abs() < 1e-12, "{one:?} {two:?}");
    assert_eq!(one.1, two.1);
}

#[test]
fn a_question_about_a_regression_matches_statsmodels() {
    let Some(r) = rscript() else { return };
    let ask = |data: &Dataset, outcome, factors: &[&str], from, to, robust| {
        let mut req = request(data, AnalysisKind::Regression, outcome, "", factors);
        req.robust = robust;
        let seen = run_analysis(data, &req, &r).unwrap().factors;
        req.analysis = AnalysisKind::Ask;
        req.question = Some(Question {
            factor: seen[0].key.clone(),
            from,
            to,
            matters: Some(0.5),
        });
        (run_analysis(data, &req, &r), seen)
    };
    // Python's statsmodels 0.14: OLS(...).fit(), and fit(cov_type="HC3", use_t=True), then t_test.
    let check = |res: &DataAnalysisResult, values: [[f64; 4]; 3]| {
        let cells = [
            ("answer", 0, "diff"),
            ("expected", 0, "expected"),
            ("expected", 1, "expected"),
        ];
        for ((table, row, col), [b, se, low, high]) in cells.into_iter().zip(values) {
            close(res, table, row, col, b);
            close(res, table, row, "se", se);
            close(res, table, row, "ci_low", low);
            close(res, table, row, "ci_high", high);
        }
    };

    let data = open_csv(ATTITUDE);
    let factors = ["complaints", "learning"];
    let (res, seen) = ask(&data, "rating", &factors, 55.0, 75.0, false);
    let [low, _, _, high] = seen[0].range.unwrap();
    assert_eq!((seen.len(), low, high), (2, 37.0, 90.0));
    let res = res.unwrap();
    check(
        &res,
        [
            [12.87035272, 2.36954859, 8.00844062, 17.73226482],
            [57.16852875, 1.85411833, 53.36419218, 60.97286532],
            [70.03888148, 1.59354733, 66.76919243, 73.30857052],
        ],
    );
    let q = res.question.unwrap();
    assert_eq!(
        (q.factor.as_str(), q.from.as_str(), q.to.as_str()),
        ("complaints", "55", "75")
    );
    assert_eq!((q.groups, q.others), (false, vec!["learning".to_string()]));
    let (res, _) = ask(&data, "rating", &factors, 55.0, 75.0, true);
    check(
        &res.unwrap(),
        [
            [12.87035272, 2.44819269, 7.84707626, 17.89362919],
            [57.16852875, 2.01689108, 53.03021009, 61.30684742],
            [70.03888148, 1.59162425, 66.77313826, 73.30462469],
        ],
    );
    // Nobody has a value of 95, and equal values are not a question.
    let (res, _) = ask(&data, "rating", &factors, 55.0, 95.0, false);
    assert_eq!(error_code(res), "outside_seen");
    let (res, _) = ask(&data, "rating", &factors, 55.0, 55.0, false);
    assert_eq!(error_code(res), "incomplete_question");

    // Two groups, neither of them the one the regression compares with.
    let data = open_csv(PLANT);
    let (_, seen) = ask(&data, "weight", &["group"], 1.0, 2.0, false);
    let value = |name| {
        seen[0]
            .groups
            .iter()
            .find(|g| g.text == name)
            .unwrap()
            .value
    };
    let (res, _) = ask(
        &data,
        "weight",
        &["group"],
        value("trt1"),
        value("trt2"),
        true,
    );
    let res = res.unwrap();
    check(
        &res,
        [
            [0.865, 0.30291037, 0.24347926, 1.48652074],
            [4.661, 0.26455857, 4.11817066, 5.20382934],
            [5.526, 0.14752443, 5.22330488, 5.82869512],
        ],
    );
    let q = res.question.unwrap();
    assert_eq!(
        (q.from.as_str(), q.to.as_str(), q.groups),
        ("trt1", "trt2", true)
    );
}

// The expected values come from Python, which hides each person in turn and fits the regression
// again. The app uses a formula instead (scripts/reference_values.py has the same calculation).
#[test]
fn prediction_for_new_people_matches_refitting_without_each_person() {
    let Some(r) = rscript() else { return };
    let data = open_csv(ATTITUDE);
    let mut req = request(
        &data,
        AnalysisKind::Prediction,
        "rating",
        "",
        &["complaints", "learning"],
    );
    let res = run_analysis(&data, &req, &r).unwrap();
    close(&res, "prediction", 1, "r2", 0.66380493);
    close(&res, "prediction", 1, "mae", 6.25028486);
    close(&res, "prediction", 1, "rmse", 7.17859240);
    close(&res, "prediction", 3, "mae", 9.67126437);
    close(&res, "prediction_range", 0, "half_width", 14.80308412);
    close(&res, "prediction_range", 0, "inside", 100.00000000);
    let rows = |res: &DataAnalysisResult, id: &str| -> Vec<Vec<Option<f64>>> {
        let t = res.tables.iter().find(|t| t.id == id).unwrap();
        t.rows.iter().map(|r| r.cells.clone()).collect()
    };
    let r2: Vec<f64> = rows(&res, "prediction")
        .iter()
        .map(|c| c[0].unwrap())
        .collect();
    assert!(r2[0] > r2[1], "a model flatters itself on its own people");
    assert!((r2[1] - r2[2]).abs() < 0.05, "both ways of hiding agree");
    assert_eq!(r2[3], 0.0);
    let people: f64 = rows(&res, "prediction_groups")
        .iter()
        .map(|c| c[0].unwrap())
        .sum();
    assert_eq!(people, 30.0);

    // Neither robust standard errors nor the order of the rows changes a prediction.
    req.robust = true;
    let robust = run_analysis(&data, &req, &r).unwrap();
    assert!(!robust.robust);
    assert_eq!(rows(&robust, "prediction"), rows(&res, "prediction"));
    let (head, body) = ATTITUDE.split_once('\n').unwrap();
    let mut lines: Vec<&str> = body.lines().collect();
    lines.reverse();
    let turned = open_csv(&format!("{head}\n{}\n", lines.join("\n")));
    req.token = turned.summary.token.clone();
    let turned = run_analysis(&turned, &req, &r).unwrap();
    for id in ["prediction", "prediction_range", "prediction_groups"] {
        for (a, b) in rows(&turned, id).iter().zip(rows(&res, id)) {
            for (a, b) in a.iter().zip(b) {
                assert!((a.unwrap_or(0.0) - b.unwrap_or(0.0)).abs() < 1e-9, "{id}");
            }
        }
    }
}

#[test]
fn prediction_explains_people_who_cannot_be_hidden() {
    let Some(r) = rscript() else { return };
    let run = |people: usize, alone: usize| {
        let mut csv = String::from("y,x,g\n");
        for i in 0..people {
            let g = if i < alone { "rare" } else { "usual" };
            csv.push_str(&format!("{},{},{g}\n", (i * 7) % 11, (i * 5) % 13));
        }
        let data = open_csv(&csv);
        let req = request(&data, AnalysisKind::Prediction, "y", "", &["x", "g"]);
        run_analysis(&data, &req, &r)
    };
    assert_eq!(error_code(run(19, 5)), "too_few_to_hide");
    assert_eq!(error_code(run(40, 1)), "cannot_hide_person");
    // Two people of a kind are sometimes hidden together. Such a division is drawn again.
    let res = run(40, 2).unwrap();
    let t = res.tables.iter().find(|t| t.id == "prediction").unwrap();
    assert_eq!(t.rows.len(), 4);
}

/// The two questions about a model of constructs: what matters most, and whether two groups share it.
#[test]
fn pls_compares_two_groups_and_ranks_what_matters() {
    // The arrow is strong in the first group and points the other way in the second.
    let mut csv = String::from("a1,a2,b1,b2,who,town\n");
    for i in 0..160usize {
        let (a, wobble) = ((i % 5) as f64, |k: usize| ((i * k) % 7) as f64 / 7.0);
        let men = i % 2 == 0;
        let b = if men { a } else { 4.0 - a } + wobble(3);
        csv.push_str(&format!(
            "{},{},{},{},{},{}\n",
            a + wobble(2),
            a + wobble(5),
            b + wobble(4),
            b + wobble(6),
            if men { "Men" } else { "Women" },
            ["x", "y", "z"][i % 3]
        ));
    }
    let data = open_csv(&csv);
    let key = |name: &str| {
        let i = names(&data).iter().position(|n| *n == name).unwrap();
        data.summary.columns[i].key.clone()
    };
    let mut req = structure_request(&data, &[[0, 1]], &[&["a1", "a2"], &["b1", "b2"]]);
    req.group = Some(key("a1"));
    let without_r =
        |req: &DataAnalysisRequest| error_code(run_analysis(&data, req, Path::new("none")));
    assert_eq!(without_r(&req), "same_column_twice");
    req.group = Some(key("who"));
    let range = |req: &mut DataAnalysisRequest, range| {
        req.structure.as_mut().unwrap().constructs[0].range = Some(range);
    };
    range(&mut req, [5.0, 5.0]);
    assert_eq!(without_r(&req), "wrong_range");

    let Some(r) = rscript() else { return };
    range(&mut req, [0.0, 10.0]);
    let res = run_analysis(&data, &req, &r).unwrap();
    let table = |id: &str| res.tables.iter().find(|t| t.id == id).unwrap();
    let paths = table("pls_group_paths");
    assert_eq!(paths.columns[0].names, ["Men"]);
    assert_eq!(paths.columns[1].names, ["Women"]);
    assert!(paths.rows[0].cells[0].unwrap() > 0.8 && paths.rows[0].cells[1].unwrap() < -0.8);
    assert!(paths.rows[0].cells[3].unwrap() < 0.01);
    assert_eq!(table("pls_group_sizes").rows[1].cells[0], Some(80.0));
    let importance = table("pls_importance");
    assert_eq!(importance.subject.as_ref().unwrap().names, ["Axis 2"]);
    // The first axis goes from 0 to 10 as the person wrote, and its answers stay below 5.
    assert!(importance.rows[0].cells[1].unwrap() < 50.0);
    let noted: Vec<_> = res
        .notes
        .iter()
        .filter(|n| n.code == "seen_range")
        .collect();
    assert_eq!(noted.len(), 1);
    assert_eq!(noted[0].detail.names, ["Axis 2"]);

    range(&mut req, [0.0, 2.0]);
    assert_eq!(error_code(run_analysis(&data, &req, &r)), "outside_range");
    range(&mut req, [0.0, 10.0]);
    req.group = Some(key("town"));
    assert_eq!(
        error_code(run_analysis(&data, &req, &r)),
        "exactly_two_groups"
    );
}

fn shown(res: &DataAnalysisResult, table: &str, row: &str, col: &str) -> f64 {
    let t = res.tables.iter().find(|t| t.id == table).expect(table);
    let r = t.rows.iter().find(|r| r.label.key == row).expect(row);
    r.cells[t.columns.iter().position(|c| c.key == col).expect(col)].expect("a number")
}

/// Refused before R starts, so these need no R.
#[test]
fn later_analyses_check_their_choices_first() {
    let data = open_csv("a,b,c,d,w\n1,2,3,4,x\n2,3,4,6,y\n3,5,5,7,x\n");
    let refused = |kind, variables: &[&str], further: Further| {
        let mut req = request(&data, kind, "", "", variables);
        req.further = further;
        error_code(run_analysis(&data, &req, Path::new("none")))
    };
    let times = |t: &[f64]| Further {
        times: t.to_vec(),
        ..Default::default()
    };
    let growth = |t: &[f64]| refused(AnalysisKind::Growth, &["a", "b", "c"], times(t));
    assert_eq!(growth(&[0.0, 1.0]), "wrong_times");
    assert_eq!(growth(&[0.0, 2.0, 1.0]), "wrong_times");
    assert_eq!(growth(&[0.0, 1.0, f64::NAN]), "wrong_times");
    let twice = Further {
        others: vec!["V1".into()],
        count: Some(2),
        ..Default::default()
    };
    assert_eq!(
        refused(AnalysisKind::Profiles, &["a", "b"], twice),
        "same_column_twice"
    );
    let many = Further {
        count: Some(9),
        ..Default::default()
    };
    assert_eq!(
        refused(AnalysisKind::Profiles, &["a", "b"], many),
        "choose_columns"
    );
    assert_eq!(
        refused(
            AnalysisKind::Growth,
            &["a", "b", "w"],
            times(&[0.0, 1.0, 2.0])
        ),
        "not_numeric"
    );
    assert_eq!(
        refused(AnalysisKind::Nested, &["a"], Further::default()),
        "choose_columns"
    );
}

/// The orthodontic measurements of Potthoff and Roy (1964). The numbers of the model itself are in
/// `checks.json`; here: the people who grew, by the rows of the file, and the two sides of a factor.
#[test]
fn change_over_time_names_the_rows_of_the_file() {
    let Some(r) = rscript() else { return };
    let data = open_csv(include_str!("../../../resources/checks/potthoff_wide.csv"));
    let waves = ["age8", "age10", "age12", "age14"];
    let mut req = request(&data, AnalysisKind::Growth, "", "", &waves);
    req.further = Further {
        times: vec![8.0, 10.0, 12.0, 14.0],
        others: vec!["V1".into()],
        ..Default::default()
    };
    let res = run_analysis(&data, &req, &r).unwrap();
    assert_eq!(res.further.others, ["sex"]);
    assert_eq!(shown(&res, "growth_people", "total", "up"), 27.0);
    // Row 1 of the file holds the names of the columns. The boy with the steepest line is the 24th child.
    let up = res.tables.iter().find(|t| t.id == "growth_up").unwrap();
    assert_eq!(up.rows[0].label.key, "25");
    let slope = shown(&res, "growth_coefficients", "V1=2|time", "b");
    assert!((slope - -0.304830).abs() < 1e-5 || (slope - 0.304830).abs() < 1e-5);

    let data = open_csv(include_str!("../../../resources/checks/potthoff_long.csv"));
    let mut req = request(&data, AnalysisKind::Nested, "distance", "child", &["age"]);
    req.further.split = true;
    let res = run_analysis(&data, &req, &r).unwrap();
    // Every child was measured at the same ages, so only the side inside a child is left.
    let t = &res
        .tables
        .iter()
        .find(|t| t.id == "nested_coefficients")
        .unwrap();
    let keys: Vec<_> = t.rows.iter().map(|r| r.label.key.as_str()).collect();
    assert_eq!(keys, ["constant", "V3|within"]);
    assert_eq!(t.rows[1].label.names, ["age"]);

    let few = open_csv("g,y\na,1\na,2\nb,3\nb,5\nc,4\nc,9\n");
    let req = request(&few, AnalysisKind::Nested, "y", "g", &[]);
    assert_eq!(error_code(run_analysis(&few, &req, &r)), "too_few_places");
}

#[test]
fn missing_answers_keep_everyone_and_repeat_exactly() {
    let Some(r) = rscript() else { return };
    let data = open_csv(include_str!("../../../resources/checks/gaps.csv"));
    let mut req = request(
        &data,
        AnalysisKind::MissingAnswers,
        "satisfaction",
        "",
        &["stress", "support"],
    );
    req.further.others = vec!["V3".into()];
    let res = run_analysis(&data, &req, &r).unwrap();
    assert_eq!((res.rows_used, res.rows_total), (120, 120));
    assert_eq!(shown(&res, "missing_model", "left_out", "n"), 73.0);
    assert_eq!(shown(&res, "missing_people", "incomplete", "n"), 47.0);
    let (filled, plain) = (
        shown(&res, "missing_coefficients", "V2", "se"),
        shown(&res, "missing_left_out", "V2", "se"),
    );
    assert!(filled < plain, "using everyone is surer: {filled}, {plain}");
    let again = run_analysis(&data, &req, &r).unwrap();
    assert_eq!(
        format!("{:?}", again.tables),
        format!("{:?}", res.tables),
        "the same file gives the same numbers"
    );

    let req = request(&data, AnalysisKind::MissingAnswers, "hours", "", &["hours"]);
    assert_eq!(
        error_code(run_analysis(&data, &req, &r)),
        "same_column_twice"
    );
    let whole = open_csv(include_str!("../../../resources/checks/potthoff_wide.csv"));
    let req = request(&whole, AnalysisKind::MissingAnswers, "age14", "", &["age8"]);
    assert_eq!(
        error_code(run_analysis(&whole, &req, &r)),
        "nothing_missing"
    );
}

#[test]
fn hidden_groups_are_found_and_compared() {
    let Some(r) = rscript() else { return };
    // Two clear kinds of people, 40 and 30, whose third column goes with the kind.
    let mut csv = String::from("a,b,c\n");
    for i in 0..70 {
        let (base, wave) = (if i < 40 { 0.0 } else { 6.0 }, f64::from(i * 37 % 11) / 5.0);
        let other = f64::from(i * 53 % 13) / 6.0;
        csv += &format!(
            "{},{},{}\n",
            base + wave,
            base - other,
            base / 6.0 + wave - other
        );
    }
    let data = open_csv(&csv);
    let mut req = request(&data, AnalysisKind::Profiles, "", "", &["a", "b"]);
    req.further = Further {
        others: vec!["V3".into()],
        count: Some(2),
        ..Default::default()
    };
    let res = run_analysis(&data, &req, &r).unwrap();
    assert_eq!(shown(&res, "profile_sizes", "group1", "n"), 40.0);
    assert_eq!(shown(&res, "profile_sizes", "group2", "n"), 30.0);
    assert!(shown(&res, "profile_test", "one_fewer", "p") < 0.05);
    assert!(shown(&res, "profile_z", "V1", "group2") > 0.5);
    assert!(shown(&res, "profile_differences", "V3", "p") < 0.05);
}

const THOUGHTS: &str = "who,why,why2,again\n\
    a,السعر غالي,x,x\n\
    b,السعر غالي,x,x\n\
    c,الموقع بطيء والسعر عالي,y,z\n\
    d,,z,y\n\
    e,لا أعرف,z,z\n\
    f,الموقع بطيء,x,x\n";

/// Written answers with two codes, one answer not read yet, and a second reader for three of them.
fn coded_thoughts(svc: &AppService, dir: &Path) -> (DatasetSummary, serde_json::Value) {
    let path = dir.join("thoughts.csv");
    fs::write(&path, THOUGHTS).unwrap();
    let opened = svc
        .open_dataset(path.to_str().unwrap(), None, None, None)
        .unwrap();
    let written = svc.written_answers(&opened.token, "V2").unwrap();
    assert_eq!((written.answers.len(), written.blank), (4, 1));
    assert_eq!((written.answers[0].count, written.answers[0].row), (2, 2));
    let id: Vec<&String> = written.answers.iter().map(|a| &a.id).collect();
    let preparation = serde_json::json!({
        "themes": [{
            "column": "V2",
            "codes": [{"id": 1, "name": "السعر"}, {"id": 3, "name": "السرعة"}],
            "answers": {id[0].as_str(): [1], id[1].as_str(): [1, 3], id[2].as_str(): [], "gone": [3]},
            "second": {id[0].as_str(): [1], id[1].as_str(): [1], id[2].as_str(): []},
        }],
        "words": {"mentioned": "ذُكر", "notMentioned": "لم يُذكر", "secondReader": "القارئ الثاني"},
    });
    let wanted = serde_json::from_value(preparation.clone()).unwrap();
    (
        svc.prepare_dataset(&opened.token, &wanted).unwrap(),
        preparation,
    )
}

#[test]
fn codes_of_written_answers_become_columns() {
    let dir = tempfile::tempdir().unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let (data, preparation) = coded_thoughts(&svc, dir.path());
    let about = |key: &str| data.columns.iter().find(|c| c.key == key).unwrap();
    // The blank answer and the one that nobody has read yet are gaps, not "not mentioned".
    let price = about("T2x1");
    assert_eq!((price.valid, price.missing), (4, 2));
    assert_eq!(price.name, "السعر");
    assert_eq!(price.description.as_deref(), Some("why"));
    let counts: Vec<_> = (price.answers.iter())
        .map(|a| (a.text.as_str(), a.value, a.count))
        .collect();
    assert_eq!(counts, [("لم يُذكر", 0.0, 1), ("ذُكر", 1.0, 3)]);
    assert_eq!(about("T2x3").answers[1].count, 1);
    assert_eq!(about("U2x3").name, "السرعة (القارئ الثاني)");

    let refused = |change: &dyn Fn(&mut serde_json::Value)| {
        let mut next = preparation.clone();
        change(&mut next["themes"][0]);
        let next = serde_json::from_value(next).unwrap();
        svc.prepare_dataset(&data.token, &next)
            .unwrap_err()
            .to_string()
    };
    assert!(refused(&|t| t["codes"][1]["name"] = " السعر".into()).contains("theme_codes"));
    assert!(refused(&|t| t["codes"][1]["id"] = 1.into()).contains("theme_codes"));
    assert!(refused(&|t| t["codes"][1]["id"] = 9.into()).contains("theme_codes"));
    assert!(svc.written_answers(&data.token, "T2x1").is_err());

    // In SPSS they are numbers with labels.
    let sav = dir.path().join("coded.sav");
    svc.save_dataset(&data.token, sav.to_str().unwrap())
        .unwrap();
    let saved = open_sav(&sav).unwrap();
    assert_eq!(saved.columns[4].labels[&1], "ذُكر");
    assert_eq!(saved.columns[4].values[3], None);
}

#[test]
fn codes_are_counted_and_two_readers_compared() {
    if rscript().is_none() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let svc = AppService::open_in_memory(None).unwrap();
    let (data, _) = coded_thoughts(&svc, dir.path());
    let mut req: DataAnalysisRequest = serde_json::from_value(serde_json::json!({
        "token": data.token, "analysis": "descriptives", "variables": ["T2x3", "T2x1"],
    }))
    .unwrap();
    let res = svc.run_data_analysis(&req).unwrap();
    let ids: Vec<_> = res.tables.iter().map(|t| t.id.as_str()).collect();
    assert_eq!(ids, ["theme_counts"]);
    assert_eq!(shown(&res, "theme_counts", "T2x1", "n"), 3.0);
    assert_eq!(shown(&res, "theme_counts", "T2x1", "percent"), 75.0);
    assert_eq!(shown(&res, "theme_counts", "no_theme", "n"), 1.0);
    assert_eq!(shown(&res, "theme_counts", "answers_read", "n"), 4.0);
    assert_eq!(res.preparation.themes.len(), 1);
    assert_eq!(res.preparation.themes[0].unread, 1);

    req.analysis = AnalysisKind::Readers;
    req.further.others = vec!["U2x3".into(), "U2x1".into()];
    let res = svc.run_data_analysis(&req).unwrap();
    assert_eq!(shown(&res, "readers", "T2x3", "agreed"), 75.0);
    assert_eq!(shown(&res, "readers", "T2x1", "kappa"), 1.0);

    // The same answers have other codes in the other column, because each column counts its own.
    req.variables = vec!["V3".into()];
    req.further.others = vec!["V4".into()];
    let res = svc.run_data_analysis(&req).unwrap();
    assert!((shown(&res, "readers", "V3", "agreed") - 400.0 / 6.0).abs() < 1e-9);
    req.further.others = vec!["V3".into()];
    let same = svc.run_data_analysis(&req).unwrap_err();
    assert!(same.to_string().contains("same_column_twice"));
}
