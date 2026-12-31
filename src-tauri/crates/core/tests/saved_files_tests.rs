//! The three files that are handed in hold the same titles, drawings and headings.

use base64::Engine;
use std::io::{Cursor, Read};
use thesis_studio_core::export_docs::{simple_docx, SimpleDoc};
use thesis_studio_core::export_pdf::pdf;
use thesis_studio_core::export_xlsx::workbook;
use thesis_studio_core::look::Look;
use thesis_studio_core::service::AppService;

/// One black dot.
const DOT: &str =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";

fn report(locale: &str) -> SimpleDoc {
    serde_json::from_value(serde_json::json!({
        "locale": locale, "title": "المقارنة \"1\" #set", "answer": true,
        "paragraphs": ["الفرق واضح (B = 0.5، p = .002).", "سطر ثان."],
        "footnotes": ["ملاحظة", "الملف: a\\b.csv، Thesis Studio"],
        "pictures": [{"data": DOT, "width": 600, "height": 200, "title": "شكل 1\nالمتوسطات", "reading": ["كل نقطة متوسط مجموعة."]}],
        "tables": [{
            "title": "جدول 1\nالمتوسطات (Means): العمر", "term": "Means",
            "headers": ["", "العدد (N)", "فترة الثقة: من", "فترة الثقة: إلى"],
            "heads": [{"text": ""}, {"text": "العدد (N)"}, {"text": "فترة الثقة", "parts": ["من", "إلى"]}],
            "rows": [["ذكر", "40", "-0.5", "1.25"], ["أنثى", "41", "", "كلمة"]],
            "numbers": [[40.0, -0.5, 1.25], [41.0, null, null]],
        }],
        "blocks": [
            {"type": "picture", "data": "not a picture", "width": 10, "height": 10, "title": "x"},
            {"type": "bars", "caption": "المتوسط", "max": 5.0, "bars": [{"name": "ذكور", "value": 2.5, "text": "2.5"}]},
            {"type": "source", "text": "Welch (1947). *Biometrika*, 28."},
            {"type": "code", "text": "x <- c(\"a\")"},
        ],
    }))
    .unwrap()
}

fn looks() -> Vec<Look> {
    ["app", "spss", "apa", "thesis"]
        .map(|style| {
            let look = serde_json::json!({"style": style, "font": "Arial", "textSize": 14, "tableSize": 12});
            serde_json::from_value(look).unwrap()
        })
        .into()
}

fn part(bytes: &[u8], name: &str) -> String {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut data = Vec::new();
    zip.by_name(name).unwrap().read_to_end(&mut data).unwrap();
    String::from_utf8_lossy(&data).into_owned()
}

#[test]
fn a_drawing_and_shared_headings_go_to_word() {
    for look in looks() {
        let bytes = simple_docx(&[report("ar")], &look).unwrap();
        let xml = part(&bytes, "word/document.xml");
        assert_eq!(xml.matches("<w:drawing>").count(), 1);
        let place = |text: &str| xml.find(text).unwrap_or_else(|| panic!("{text}"));
        assert!(place(">شكل ") < place("<w:drawing>"));
        assert!(place("<w:drawing>") < place("كل نقطة"));
        // The answer stands out, and an English name has a line of its own without brackets.
        assert_eq!(xml.matches(r#"w:val="Answer"/>"#).count(), 1);
        assert_eq!(xml.matches(r#"w:val="Source"/>"#).count(), 1);
        assert!(xml.contains("(B\u{a0}=\u{a0}0.5,\u{a0}p\u{a0}=\u{a0}.002)"));
        for text in ["المتوسطات: العمر", "Means", "N"] {
            assert!(xml.contains(&format!(">{text}<")), "{text}");
        }
        // One heading over two columns, and the others go down over both rows of headings.
        assert_eq!(xml.matches(r#"<w:gridSpan w:val="2"/>"#).count(), 1);
        assert_eq!(xml.matches(r#"<w:vMerge w:val="restart"/>"#).count(), 2);
        assert_eq!(xml.matches("<w:tblHeader/>").count(), 2);
    }
}

#[test]
fn the_last_note_under_a_table_leaves_room_before_the_words() {
    let doc: SimpleDoc = serde_json::from_value(serde_json::json!({
        "locale": "ar", "title": "الفصل", "answer": false, "paragraphs": [], "footnotes": [],
        "pictures": [], "tables": [],
        "blocks": [
            {"type": "table", "own": true, "title": "جدول \u{200e}(4-12)\u{200e}: الأعمار", "headers": ["", "العدد"], "rows": [["18-24", "3"]]},
            {"type": "text", "text": "ملاحظة أولى", "tone": "note"},
            {"type": "text", "text": "ملاحظة ثانية", "tone": "note"},
            {"type": "text", "text": "كلام بعدها"},
        ],
    }))
    .unwrap();
    let bytes = simple_docx(&[doc], &looks()[0]).unwrap();
    let xml = part(&bytes, "word/document.xml");
    assert_eq!(xml.matches(r#"<w:spacing w:after="200"/>"#).count(), 1);
    assert!(xml.find("ملاحظة أولى") < xml.find(r#"<w:spacing w:after="200"/>"#));
}

#[test]
fn a_drawing_and_shared_headings_go_to_excel() {
    for look in looks() {
        let bytes = workbook(&[report("ar")], &look).unwrap();
        assert!(part(&bytes, "xl/media/image1.png").contains("PNG"));
        let mut book: calamine::Xlsx<_> = calamine::Reader::new(Cursor::new(bytes)).unwrap();
        let sheet = calamine::Reader::worksheet_range_at(&mut book, 0)
            .unwrap()
            .unwrap();
        let at = |text: &str| {
            let shown = |c: &calamine::Data| c.to_string();
            let mut cells = sheet.used_cells();
            let cell = cells.find(|c| shown(c.2) == text);
            cell.map(|c| (c.0, c.1)).unwrap_or_else(|| panic!("{text}"))
        };
        // The drawing is 200 dots high, which is ten rows.
        assert!(at("كل نقطة متوسط مجموعة.").0 >= at("المتوسطات").0 + 10);
        // The English name is under the Arabic one.
        assert_eq!(at("Means").0, at("المتوسطات: العمر").0 + 1);
        assert_eq!(at("العدد\nN").0, at("Means").0 + 1);
        let (over, from, to) = (at("فترة الثقة"), at("من"), at("إلى"));
        assert_eq!((over.0 + 1, over.1), from);
        assert_eq!((from.0, from.1 + 1), to);
        assert_eq!(at("-0.5"), (from.0 + 1, from.1));
    }
}

#[test]
fn excel_reads_an_english_line_with_arabic_names_from_the_left() {
    let (joined, name) = ("إناث: القياس البعدي minus القياس القبلي", "المنصة سهلة");
    let doc = |locale: &str| -> SimpleDoc {
        serde_json::from_value(serde_json::json!({
            "locale": locale, "title": "Result", "paragraphs": [], "footnotes": [],
            "tables": [{"title": "", "headers": ["", "x"], "rows": [[joined, "a"], [name, "b"]]}],
        }))
        .unwrap()
    };
    for look in looks() {
        // The direction of the cell that holds a text: 1 is from the left, 2 from the right.
        let order = |locale: &str, text: &str| {
            let bytes = workbook(&[doc(locale)], &look).unwrap();
            let after = |xml: &str, from: &str| xml.split_once(from).unwrap().1.to_string();
            let strings = part(&bytes, "xl/sharedStrings.xml");
            let at = strings
                .split("<si>")
                .position(|s| s.contains(text))
                .unwrap()
                - 1;
            let sheet = part(&bytes, "xl/worksheets/sheet1.xml");
            let cell = (sheet.split("<c ").skip(1))
                .find(|c| c.contains(&format!("t=\"s\"><v>{at}</v>")))
                .unwrap();
            let style: usize = (after(cell, "s=\"").split('"').next().unwrap())
                .parse()
                .unwrap();
            let formats = after(&part(&bytes, "xl/styles.xml"), "<cellXfs");
            let format = formats.split("<xf ").nth(style + 1).unwrap().to_string();
            (format.split_once("readingOrder=\"")).map_or(0, |(_, n)| n[..1].parse::<u8>().unwrap())
        };
        assert_eq!([order("en", joined), order("en", name)], [1, 0]);
        assert_eq!(
            [order("ar", "المنصة"), order("ar", "القياس البعدي")],
            [2, 2]
        );
    }
}

#[test]
fn every_look_and_both_languages_go_to_pdf() {
    for look in looks() {
        for locale in ["ar", "en"] {
            let bytes = pdf(&[report(locale), report(locale)], &look).unwrap();
            assert!(bytes.starts_with(b"%PDF-"));
            let count = |what: &[u8]| bytes.windows(what.len()).filter(|w| *w == what).count();
            assert!(count(b"/Subtype /Image") + count(b"/Subtype/Image") > 0);
        }
    }
}

#[test]
fn the_dot_is_a_picture() {
    let engine = base64::engine::general_purpose::STANDARD;
    assert!(engine.decode(DOT).unwrap().starts_with(b"\x89PNG"));
}

/// What has to be known about a table goes with it, and not only in Word.
#[test]
fn the_note_of_a_table_stands_right_under_it_in_excel() {
    let mut doc = report("en");
    doc.tables[0].note = "The results do not rest on the same people.".into();
    let rows = doc.tables[0].rows.len() as u32;
    let bytes = workbook(&[doc], &Look::default()).unwrap();
    let mut book: calamine::Xlsx<_> = calamine::Reader::new(Cursor::new(bytes)).unwrap();
    let sheet = calamine::Reader::worksheet_range_at(&mut book, 0)
        .unwrap()
        .unwrap();
    let row = |text: &str| {
        let mut cells = sheet.used_cells();
        let cell = cells.find(|c| c.2.to_string().starts_with(text));
        cell.map(|c| c.0 as u32).unwrap_or_else(|| panic!("{text}"))
    };
    let first = report("en").tables[0].rows[0][0].clone();
    assert_eq!(row("The results do not rest"), row(&first) + rows);
}

/// Excel allows 409 points for a row, and refuses to open a file with more.
#[test]
fn a_very_long_text_does_not_make_a_row_that_excel_refuses() {
    let mut doc = report("ar");
    doc.tables[0].rows[1][3] = "كلمة طويلة ".repeat(900);
    let bytes = workbook(&[doc], &Look::default()).unwrap();
    let sheet = part(&bytes, "xl/worksheets/sheet1.xml");
    let heights = sheet.split(" ht=\"").skip(1);
    let highest = heights
        .map(|h| h.split('"').next().unwrap().parse::<f64>().unwrap())
        .fold(0.0, f64::max);
    assert!((300.0..=409.0).contains(&highest), "{highest}");
}

/// A drawing that the page made is saved as it is, and nothing else can be written this way.
#[test]
fn a_drawing_is_saved_as_svg_png_and_pdf() {
    let dir = tempfile::tempdir().unwrap();
    let path = |name: &str| dir.path().join(name).to_str().unwrap().to_string();
    let svc = AppService::open_in_memory(None).unwrap();
    let drawing = r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 80" width="16cm" height="8cm"><text x="90" y="40">متوسط</text></svg>"#;

    svc.save_picture(&path("رسم.svg"), drawing).unwrap();
    assert_eq!(std::fs::read_to_string(path("رسم.svg")).unwrap(), drawing);
    svc.save_picture(&path("a.PNG"), DOT).unwrap();
    let engine = base64::engine::general_purpose::STANDARD;
    assert_eq!(
        std::fs::read(path("a.PNG")).unwrap(),
        engine.decode(DOT).unwrap()
    );

    // The page is as large as the drawing, and its words can be found.
    svc.save_picture(&path("a.pdf"), drawing).unwrap();
    let pdf = std::fs::read(path("a.pdf")).unwrap();
    let text = String::from_utf8_lossy(&pdf);
    assert!(text.contains("[0 0 453.54") && text.contains("226.77"));
    assert!(text.contains("/ToUnicode") && !text.contains("/Subtype /Image"));

    for (name, data) in [
        ("b.pdf", "<script>"),
        ("b.pdf", DOT),
        ("a.html", drawing),
        ("a", drawing),
        ("b.svg", "<script>"),
        ("b.svg", DOT),
        ("b.png", drawing),
    ] {
        assert!(svc.save_picture(&path(name), data).is_err(), "{name}");
        assert!(!std::path::Path::new(&path(name)).exists(), "{name}");
    }
}

/// The same drawing twice: once with lines, and once with words that no program could be trusted to draw.
fn drawn(locale: &str) -> SimpleDoc {
    let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200" width="600" height="200"><rect width="600" height="200" fill="#ffffff"/><text x="300" y="90" font-family="IBM Plex Sans Arabic" font-size="20" font-weight="600" text-anchor="middle" fill="#10292c">0.635 الرضا</text></svg>"##;
    serde_json::from_value(serde_json::json!({
        "locale": locale, "title": "الرسم", "paragraphs": [], "footnotes": [], "tables": [],
        "pictures": [
            {"data": DOT, "svg": svg, "width": 600, "height": 200, "title": "خطوط"},
            {"data": DOT, "svg": "<svg", "width": 600, "height": 200, "title": "نقط"},
        ],
    }))
    .unwrap()
}

#[test]
fn a_drawing_goes_to_word_as_lines_with_dots_for_older_programs() {
    let bytes = simple_docx(&[drawn("ar")], &Look::default()).unwrap();
    let names: Vec<String> = (zip::ZipArchive::new(Cursor::new(&bytes)).unwrap())
        .file_names()
        .flatten()
        .filter_map(|n| n.strip_prefix("word/media/").map(String::from))
        .collect();
    assert_eq!(names, ["image1.png", "image1.svg", "image2.png"]);
    let lines = part(&bytes, "word/media/image1.svg");
    assert!(lines.contains("<path") && !lines.contains("<text"));
    assert!(part(&bytes, "[Content_Types].xml").contains("image/svg+xml"));
    // Each picture names its dots, and the first one its lines too.
    let xml = part(&bytes, "word/document.xml");
    let links = part(&bytes, "word/_rels/document.xml.rels");
    let after = |text: &str, key: &str| {
        let rest = text.split_once(key).unwrap().1;
        rest.split('"').next().unwrap().to_string()
    };
    let targets: Vec<String> = (xml.split("r:embed=").skip(1))
        .map(|p| format!("Id=\"{}\"", after(p, "\"")))
        .map(|id| after(links.split_once(&id).unwrap().1, "Target=\""))
        .collect();
    assert_eq!(
        targets,
        ["media/image1.png", "media/image1.svg", "media/image2.png"]
    );
}

#[test]
fn the_words_of_a_drawing_stay_words_in_pdf() {
    let bytes = pdf(&[drawn("ar")], &Look::default()).unwrap();
    let count = |what: &[u8]| bytes.windows(what.len()).filter(|w| *w == what).count();
    // One picture is dots. The other is lines, in the heavier letters that it asks for.
    assert_eq!(count(b"/Subtype /Image") + count(b"/Subtype/Image"), 1);
    assert!(count(b"IBMPlexSansArabic-SmBld") > 0);
}

/// The look "app" is navy, and the marks that carry a result are burnt orange: nothing of the old teal is left.
#[test]
fn no_file_of_the_app_look_keeps_the_old_colours() {
    let app = looks().remove(0);
    let word = part(
        &simple_docx(&[report("ar")], &app).unwrap(),
        "word/document.xml",
    );
    let styles = part(
        &simple_docx(&[report("ar")], &app).unwrap(),
        "word/styles.xml",
    );
    let page = thesis_studio_core::export_html::page(&[report("ar")], "report");
    for (name, text) in [
        ("word", word),
        ("word styles", styles),
        ("report page", page),
    ] {
        let low = text.to_lowercase();
        for old in [
            "00747d", "00525a", "e3f1f1", "e0f0f0", "10292c", "7fa6a9", "c9d8d9", "f1f6f6",
        ] {
            assert!(!low.contains(old), "{name} still has {old}");
        }
    }
}

/// Only the look "app" is navy and orange: the bars of the SPSS, APA and thesis looks are as they were.
#[test]
fn only_the_app_look_has_orange_bars() {
    for (i, look) in looks().into_iter().enumerate() {
        let xml = part(
            &simple_docx(&[report("ar")], &look).unwrap(),
            "word/document.xml",
        );
        let (bar, track) = if i == 0 {
            ("B23A12", "F3D9CD")
        } else {
            ("00747D", "E3F1F1")
        };
        assert!(xml.contains(&format!(r#"w:fill="{bar}""#)), "look {i}");
        assert!(xml.contains(&format!(r#"w:fill="{track}""#)), "look {i}");
    }
}

/// The save window asks whether to replace a file, and does not know that the file holds the answers.
#[test]
fn results_never_take_the_place_of_a_data_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = |name: &str| dir.path().join(name).to_str().unwrap().to_string();
    let svc = AppService::open_in_memory(None).unwrap();
    let export = |dest: &str| svc.export_reports(dest, &[report("ar")], &Look::default());
    let over_data = |r: thesis_studio_core::error::CoreResult<()>| matches!(r, Err(thesis_studio_core::error::CoreError::Data { code, .. }) if code == "save_over_source");
    let mut book = rust_xlsxwriter::Workbook::new();
    let sheet = book.add_worksheet();
    for (r, cell) in ["age", "20", "30"].into_iter().enumerate() {
        sheet.write_string(r as u32, 0, cell).unwrap();
    }
    let bytes = book.save_to_buffer().unwrap();
    for name in ["open.xlsx", "looked at.xlsx", "repeated.xlsx", "other.xlsx"] {
        std::fs::write(path(name), &bytes).unwrap();
    }
    let looked = svc.preview_dataset(&path("looked at.xlsx"), None, None, None);
    looked.unwrap();
    let repeated = svc.open_repeat_dataset(Some(&path("repeated.xlsx")), None, None, None, "ar");
    repeated.unwrap();
    let token = svc
        .open_dataset(&path("open.xlsx"), None, None, None)
        .unwrap()
        .token;

    std::fs::create_dir(path("folder")).unwrap();
    for name in [
        "open.xlsx",
        "looked at.xlsx",
        "repeated.xlsx",
        "folder/../open.xlsx",
    ] {
        assert!(over_data(export(&path(name))), "{name}");
        assert_eq!(std::fs::read(path(name)).unwrap(), bytes, "{name}");
    }
    // The file stays the person's own after it was changed in Excel, and after another one was opened.
    std::fs::write(path("open.xlsx"), b"changed").unwrap();
    svc.open_sample_dataset(None, "ar").unwrap();
    assert!(over_data(export(&path("open.xlsx"))));
    assert_eq!(std::fs::read(path("open.xlsx")).unwrap(), b"changed");
    assert!(svc.save_dataset(&token, &path("new.sav")).is_err());

    // Any other file can be replaced, as the person said in the save window.
    export(&path("other.xlsx")).unwrap();
    export(&path("other.xlsx")).unwrap();
    assert_ne!(std::fs::read(path("other.xlsx")).unwrap(), bytes);
    // A pack of evidence is a zip, and data can come in one too.
    let mut zip = zip::ZipWriter::new(Cursor::new(vec![]));
    let plain = zip::write::SimpleFileOptions::default();
    zip.start_file("answers.csv", plain).unwrap();
    std::io::Write::write_all(&mut zip, b"age,score\n20,1\n30,2\n").unwrap();
    std::fs::write(path("data.zip"), zip.finish().unwrap().into_inner()).unwrap();
    svc.open_dataset(&path("data.zip"), None, None, None)
        .unwrap();
    let pack =
        thesis_studio_core::evidence_pack::save(std::path::Path::new(&path("data.zip")), &[], "ar");
    assert!(over_data(pack));
}

/// Files and stores that older versions of the app really wrote (tests/data/saved/README.md). An update finds both on
/// the computer: they open, say what they said, and can be saved again.
#[test]
fn work_that_older_versions_saved_opens_as_it_was() {
    let kept = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/data/saved");
    let mut seen = 0;
    for entry in std::fs::read_dir(kept).unwrap() {
        let file = entry.unwrap().path();
        if file.extension().is_none_or(|e| e != "tsout") {
            continue;
        }
        seen += 1;
        let name = file.file_name().unwrap().to_string_lossy().into_owned();
        // Copies: a store changes as soon as it is opened.
        let dir = tempfile::tempdir().unwrap();
        let (thesis, store) = (dir.path().join("a.tsout"), dir.path().join("db.sqlite"));
        std::fs::copy(&file, &thesis).unwrap();
        std::fs::copy(file.with_extension("sqlite"), &store).unwrap();
        let written: serde_json::Value =
            serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();

        let svc = AppService::open(&store, None).unwrap();
        let path = thesis.to_str().unwrap();
        let opened = svc.open_output_file(path).unwrap();
        assert_eq!(opened, written, "{name}");
        // The store was not set aside as damaged, and holds the same results and the place of the data.
        let draft = svc.load_outputs_draft().unwrap().expect(&name);
        assert_eq!(draft["items"], written["items"], "{name}");
        let session = svc.load_analysis_session().unwrap().expect(&name);
        assert_eq!(session["source"], written["work"]["source"], "{name}");

        let last = written["savedAt"].as_str();
        svc.save_output_file(path, &opened, last).unwrap();
        assert_eq!(svc.open_output_file(path).unwrap(), written, "{name}");
    }
    assert!(seen >= 3, "{seen}");
}

/// "العمر 18-25" would be drawn as 25-18, and "[0.066, 0.934]" as "]0.934 ,0.066[".
#[test]
fn numbers_beside_arabic_names_are_kept_in_order_in_every_english_file() {
    let (ages, interval) = ("العمر 18-25", "الفترة [0.066, 0.934]");
    let kept = [("العمر", "18-25"), ("الفترة", "[0.066, 0.934]")]
        .map(|(name, n)| format!("{name} \u{200f}\u{202a}{n}\u{202c}\u{200f}"));
    let doc: SimpleDoc = serde_json::from_value(serde_json::json!({
        "locale": "en", "title": interval, "footnotes": [],
        "paragraphs": [format!("The average of “{ages}” is 3.2 - 4.1.")],
        "tables": [{"title": interval, "headers": ["", interval, format!("{ages} (Age 18-25)")], "rows": [[ages, "1", "1"], ["Age 18-25", "2", "2"]]}],
        "blocks": [{"type": "bars", "caption": interval, "max": 5.0, "bars": [{"name": ages, "value": 2.5, "text": "2.5"}]},
            {"type": "source", "text": ages}],
    }))
    .unwrap();
    let deck = serde_json::from_value(serde_json::json!({"locale": "en", "slides": [
        {"title": interval, "cover": false, "lines": [ages], "note": interval,
         "bars": {"caption": interval, "max": 5.0, "bars": [{"name": ages, "value": 2.5, "text": "2.5"}]},
         "table": {"headers": ["", interval], "rows": [[ages, "Age 18-25"]]}}]}))
    .unwrap();
    let word = simple_docx(std::slice::from_ref(&doc), &looks()[0]).unwrap();
    let excel = workbook(&[doc], &looks()[0]).unwrap();
    let slides = thesis_studio_core::export_pptx::presentation(&deck).unwrap();
    for (file, text) in [
        ("Word", part(&word, "word/document.xml")),
        ("Excel", part(&excel, "xl/sharedStrings.xml")),
        ("slides", part(&slides, "ppt/slides/slide1.xml")),
    ] {
        for (name, kept) in [ages, interval].iter().zip(&kept) {
            assert!(text.contains(kept.as_str()), "{file}: {name}");
            // No place is left without the marks, such as a heading with an English name under it.
            // The plain name in a tag, which a shape of a slide has, is not shown.
            let mut shown = text.split('>').filter_map(|t| t.split('<').next());
            assert!(!shown.any(|t| t.contains(name)), "{file}: {name}");
        }
        // English keeps its letters as they are.
        assert!(text.contains(">Age 18-25<"), "{file}");
        assert_eq!(text.contains("is 3.2 - 4.1."), file != "slides", "{file}");
    }
}

#[test]
fn the_number_of_a_table_stays_in_one_piece_in_word() {
    let piece = |text: &str| format!(r#"<w:t xml:space="preserve">{text}</w:t>"#);
    for (locale, line, chapter, table) in [
        ("en", "See Table 4-14.", "4", "14"),
        ("ar", "جدول \u{200e}(4-14)\u{200e}: الأعمار", "(4", "14)"),
        ("ar", "جدول (4-14): الأعمار", "(4", "14)"),
    ] {
        let doc: SimpleDoc = serde_json::from_value(serde_json::json!({
            "locale": locale, "title": "t", "footnotes": [],
            "paragraphs": [line, "Aged 18-25 on 2026-12-29"],
            "tables": [{"title": line, "headers": ["", line], "rows": [["18-25", "-0.5"]]}],
        }))
        .unwrap();
        let word = part(
            &simple_docx(&[doc], &looks()[0]).unwrap(),
            "word/document.xml",
        );
        // In the words, in the title of the table and in its heading.
        let kept = format!("{}<w:noBreakHyphen/>{}", piece(chapter), piece(table));
        assert_eq!(word.matches(&kept).count(), 3, "{locale}: {word}");
        assert_eq!(word.matches("<w:noBreakHyphen/>").count(), 3, "{locale}");
        // This hyphen holds no two numbers together after Arabic letters as "-" does: the mark before it does.
        if locale == "ar" {
            let marked = format!("{}{kept}", piece("\u{200e}"));
            assert_eq!(word.matches(&marked).count(), 3, "{word}");
        }
        // Other numbers keep the hyphen that a search finds.
        for other in ["18-25", "2026-12-29", "-0.5"] {
            assert!(word.contains(other), "{locale} {other}");
        }
    }
    // Both numbers of a list.
    let list: SimpleDoc = serde_json::from_value(serde_json::json!({
        "locale": "en", "title": "t", "footnotes": [], "tables": [],
        "paragraphs": ["Tables 4-14 to 4-16, aged 18-25"],
    }))
    .unwrap();
    let word = part(
        &simple_docx(&[list], &looks()[0]).unwrap(),
        "word/document.xml",
    );
    assert_eq!(word.matches("<w:noBreakHyphen/>").count(), 2, "{word}");
    assert!(word.contains("18-25"), "{word}");
}

/// Twenty correlations as SPSS writes them, with columns too many for any page.
fn wide(locale: &str) -> SimpleDoc {
    let names: Vec<_> = (0..20).map(|i| format!("Axis {i} item")).collect();
    let mut rows = Vec::new();
    for name in &names {
        for (first, cell) in [
            (format!("{name}: Pearson Correlation"), "0.423"),
            ("Sig. (2-tailed)".to_string(), "< .001"),
            ("N".to_string(), "400"),
        ] {
            let mut row = vec![first];
            row.extend(vec![cell.to_string(); 20]);
            rows.push(row);
        }
    }
    let mut headers = vec![String::new()];
    headers.extend(names);
    serde_json::from_value(serde_json::json!({
        "locale": locale, "title": "Relations", "paragraphs": ["One."], "footnotes": [],
        "tables": [
            {"title": "Correlations", "headers": headers, "rows": rows,
             "numbers": vec![vec![0.5; 20]; 60], "note": "Under it."},
            {"title": "Small", "headers": ["", "N"], "rows": [["a", "1"]], "numbers": [[1.0]]},
        ],
    }))
    .unwrap()
}

#[test]
fn a_wide_table_goes_on_under_itself_in_word() {
    for look in looks() {
        for (locale, further) in [("en", "Correlations (continued)"), ("ar", "تابع: ")] {
            let xml = part(
                &simple_docx(&[wide(locale)], &look).unwrap(),
                "word/document.xml",
            );
            let parts = xml.matches(further).count();
            assert!(parts >= 1);
            assert_eq!(xml.matches("<w:tbl>").count(), parts + 2);
            assert_eq!(xml.matches(">0.423<").count(), 400);
            assert_eq!(xml.matches("Under it.").count(), 1);
            // "Pearson Correlation" and "Sig." stay on the page of the row after them; "N" may end a page.
            let rows: Vec<_> = xml.split("<w:tr>").collect();
            let kept = |text: &str| {
                let all: Vec<_> = rows.iter().filter(|r| r.contains(text)).collect();
                assert_eq!(all.len(), 20 * (parts + 1));
                all.iter().filter(|r| r.contains("<w:keepNext/>")).count()
            };
            assert_eq!(kept(">0.423<"), 20 * (parts + 1));
            assert_eq!(kept("001<"), 20 * (parts + 1));
            // After the last row of a part comes a title, which has a `keepNext` of its own in its style only.
            assert_eq!(kept(">400<"), 0);
        }
    }
}

#[test]
fn a_very_wide_table_has_a_sheet_of_its_own_in_excel() {
    for look in looks() {
        let bytes = workbook(&[wide("en"), wide("ar")], &look).unwrap();
        let mut book: calamine::Xlsx<_> =
            calamine::Reader::new(Cursor::new(bytes.clone())).unwrap();
        let names = calamine::Reader::sheet_names(&book);
        assert_eq!(
            names,
            [
                "1. Relations",
                "1-1. Correlations",
                "2. Relations",
                "2-1. Correlations"
            ]
        );
        let cells = calamine::Reader::worksheet_range(&mut book, "1-1. Correlations").unwrap();
        let numbers = |r: &[calamine::Data]| {
            r.iter()
                .filter(|c| **c == calamine::Data::Float(0.5))
                .count()
        };
        assert_eq!(cells.rows().map(numbers).sum::<usize>(), 60 * 20);
        // Its headings and the names of its rows stand on every page, in letters that can be read.
        let names = part(&bytes, "xl/workbook.xml");
        assert!(
            names.contains("'1-1. Correlations'!$A:$A,'1-1. Correlations'!$2:$2"),
            "{names}"
        );
        let own = part(&bytes, "xl/worksheets/sheet2.xml");
        assert!(
            own.contains(r#"scale="80""#)
                && own.contains("<rowBreaks")
                && !own.contains("fitToWidth")
        );
        // The other sheet keeps to one page in width, and leads to it.
        let first = part(&bytes, "xl/worksheets/sheet1.xml");
        assert!(first.contains("'1-1. Correlations'!A1") && first.contains("fitToPage"));
    }
}

#[test]
fn a_wide_table_goes_to_pdf_whole() {
    for look in looks() {
        for locale in ["en", "ar"] {
            assert!(pdf(&[wide(locale)], &look).unwrap().starts_with(b"%PDF-"));
        }
    }
}

#[test]
fn the_pages_are_counted_without_a_file() {
    use thesis_studio_core::export_pdf::pages;
    for look in looks() {
        let one = pages(&[wide("en")], &look).unwrap();
        let two = pages(&[wide("en"), wide("ar")], &look).unwrap();
        assert!(one >= 1 && two > one, "{one} {two}");
    }
}
