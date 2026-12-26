use std::io::{Cursor, Read};
use thesis_studio_core::export_docs::{simple_docx, SimpleDoc};
use thesis_studio_core::look::Look;

/// A published source is left to right with one part in italics; bars carry their numbers as text.
#[test]
fn sources_and_bars_go_to_word() {
    let report: SimpleDoc = serde_json::from_value(serde_json::json!({
        "locale": "ar", "title": "المراجع", "paragraphs": [], "tables": [], "footnotes": [],
        "blocks": [
            {"type": "source", "text": "Welch, B. L. (1947). A & B. *Biometrika, 34*(1), 28."},
            {"type": "bars", "caption": "المتوسط", "max": 5.0, "bars": [
                {"name": "ذكور", "value": 2.5, "text": "2.5 من 5"},
                {"name": "إناث", "value": 0.0, "text": "0 من 5"}]},
        ],
    }))
    .unwrap();
    let bytes = simple_docx(&[report], &Look::default()).unwrap();
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut xml = String::new();
    (zip.by_name("word/document.xml").unwrap())
        .read_to_string(&mut xml)
        .unwrap();
    let at = xml.find("Biometrika, 34").unwrap();
    let run = xml[..at].rfind("<w:r>").unwrap();
    assert!(xml[run..at].contains("<w:i/>"));
    let paragraph = xml[..at].rfind("<w:p>").unwrap();
    assert!(!xml[paragraph..at].contains("<w:bidi/>"));
    assert!(!xml.contains('*'));
    assert!(xml.contains("A &amp; B."));
    for text in ["المتوسط", "2.5", " من ", "إناث"] {
        assert!(xml.contains(text), "{text}");
    }
}

fn document(blocks: serde_json::Value) -> String {
    let report: SimpleDoc = serde_json::from_value(serde_json::json!({
        "locale": "en", "title": "Paper", "paragraphs": [], "tables": [], "footnotes": [], "blocks": blocks,
    }))
    .unwrap();
    let bytes = simple_docx(&[report], &Look::default()).unwrap();
    let mut xml = String::new();
    (zip::ZipArchive::new(Cursor::new(bytes)).unwrap())
        .by_name("word/document.xml")
        .unwrap()
        .read_to_string(&mut xml)
        .unwrap();
    xml
}

/// A bar beside a name of four lines would be four lines high.
#[test]
fn a_long_name_stands_above_its_bar() {
    const LONG: &str = "My manager describes an attractive vision for the department";
    let cells = |name: &str| {
        let xml = document(
            serde_json::json!([{"type": "bars", "caption": "Average", "max": 5.0, "bars": [
            {"name": name, "value": 2.5, "text": "2.5"}, {"name": "Short", "value": 5.0, "text": "5"}]}]),
        );
        assert!(xml.contains(name));
        // The last bar holds nothing to the page after it.
        assert!(!xml[xml.rfind("<w:tbl>").unwrap()..].contains("<w:keepNext/>"));
        xml.matches("<w:tc>").count()
    };
    assert_eq!(cells("Female"), 8);
    assert_eq!(cells(LONG), 6);
}

#[test]
fn a_column_of_sentences_is_read_from_its_start() {
    let xml = document(
        serde_json::json!([{"type": "table", "own": true, "title": "Items",
        "headers": ["No.", "Meaning", "Direction"],
        "rows": [["1", "I am satisfied with the nature of the work that I do", "As it is"], ["2", "Short", "Reversed"]]}]),
    );
    let style = |text: &str| {
        let at = xml.find(text).unwrap();
        let start = xml[..at].rfind("<w:pStyle w:val=\"").unwrap() + 17;
        xml[start..at].split('"').next().unwrap().to_string()
    };
    assert_eq!(style("I am satisfied"), "CellName");
    assert_eq!(style("Short"), "CellName");
    assert_eq!(style("Reversed"), "Cell");
    // The number of a row needs no more room than it takes.
    let widths: Vec<i64> = (xml.split("<w:gridCol w:w=\"").skip(1))
        .map(|w| w.split('"').next().unwrap().parse().unwrap())
        .collect();
    assert!(
        widths[0] < 1200 && widths[2] < 2500 && widths[1] > 5000,
        "{widths:?}"
    );
}
