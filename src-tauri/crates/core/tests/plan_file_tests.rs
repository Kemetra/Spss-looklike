//! Reading a research plan. Every document here is invented.

use std::io::Write;
use thesis_studio_core::plan_file::{read, PlanFile};
use zip::write::SimpleFileOptions;

const STYLES: &str = r#"<w:styles xmlns:w="w">
    <w:style w:styleId="1"><w:name w:val="heading 1"/></w:style>
    <w:style w:styleId="20"><w:name w:val="heading 2"/></w:style>
    <w:style w:styleId="TOC1"><w:name w:val="toc 1"/></w:style>
    <w:style w:styleId="own"><w:name w:val="عنوان الجامعة"/><w:pPr><w:outlineLvl w:val="2"/></w:pPr></w:style>
</w:styles>"#;

fn open(body: &str) -> PlanFile {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("خطة البحث.docx");
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
    let document =
        format!(r#"<w:document xmlns:w="w" xmlns:mc="mc"><w:body>{body}</w:body></w:document>"#);
    for (name, xml) in [
        ("word/document.xml", document.as_str()),
        ("word/styles.xml", STYLES),
    ] {
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(xml.as_bytes()).unwrap();
    }
    zip.finish().unwrap();
    let before = std::fs::read(&path).unwrap();
    let plan = read(&path).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), before);
    plan
}

fn p(style: &str, run: &str, text: &str) -> String {
    format!(
        r#"<w:p><w:pPr>{style}<w:rPr><w:b/></w:rPr></w:pPr><w:r><w:rPr>{run}</w:rPr><w:t>{text}</w:t></w:r></w:p>"#
    )
}

#[test]
fn reads_the_lines_in_order_with_their_headings() {
    let style = |id: &str| format!(r#"<w:pStyle w:val="{id}"/>"#);
    let row = |cells: &[&str]| {
        let cells: String = cells
            .iter()
            .map(|c| format!("<w:tc>{}</w:tc>", p("", "", c)))
            .collect();
        format!("<w:tr>{cells}</w:tr>")
    };
    let plan = open(&format!(
        "{}{}{}{}{}<w:tbl>{}{}</w:tbl>{}{}{}",
        p(&style("TOC1"), "", "الفرضيات 7"),
        p(&style("1"), "", "الإطار  العام"),
        p(&style("20"), "", "الفرضيات"),
        p("", "", "توجد علاقة &lt; قوية"),
        "<w:p/>",
        row(&["م", "العبارة"]),
        row(&["1", ""]),
        p("", "<w:bCs/>", "حدود الدراسة:"),
        p("", r#"<w:b w:val="0"/>"#, "نص عادي"),
        p(&style("own"), "", "عنوان فرعي"),
    ));
    let lines: Vec<(&str, Option<u8>, bool, bool)> = plan
        .lines
        .iter()
        .map(|l| (l.text.as_str(), l.level, l.bold, l.table))
        .collect();
    assert_eq!(
        lines,
        [
            ("الإطار العام", Some(1), false, false),
            ("الفرضيات", Some(2), false, false),
            ("توجد علاقة < قوية", None, false, false),
            ("م | العبارة", None, false, true),
            ("1", None, false, true),
            ("حدود الدراسة:", None, true, false),
            ("نص عادي", None, false, false),
            ("عنوان فرعي", Some(3), false, false),
        ]
    );
    assert_eq!(
        (plan.file_name.as_str(), plan.words),
        ("خطة البحث.docx", 16)
    );
}

#[test]
fn leaves_out_deleted_and_hidden_words_and_keeps_cells_together() {
    let plan = open(
        r#"<w:p><w:r><w:t>بقي</w:t></w:r><w:del><w:r><w:t>حذف</w:t></w:r></w:del><w:r><w:rPr><w:vanish/></w:rPr><w:t>مخفي</w:t></w:r><w:r><w:tab/><w:t>هنا</w:t></w:r></w:p>
        <w:tbl><w:tr><w:tc><w:p><w:r><w:t>سطر</w:t></w:r></w:p><w:p><w:r><w:t>وسطر</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>داخل</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:tc><w:tc><w:p><w:r><w:t>آخر</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"#,
    );
    let texts: Vec<&str> = plan.lines.iter().map(|l| l.text.as_str()).collect();
    assert_eq!(texts, ["بقي هنا", "سطر وسطر داخل | آخر"]);
}
