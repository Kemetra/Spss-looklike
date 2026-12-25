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
