//! Reading the comments of a thesis. Every document here is invented.

use std::io::Write;
use std::path::PathBuf;
use thesis_studio_core::comments_file::{read, CommentsFile};
use thesis_studio_core::CoreError;
use zip::write::SimpleFileOptions;

fn file(parts: &[(&str, String)]) -> (tempfile::TempDir, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("رسالة.docx");
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
    for (name, xml) in parts {
        zip.start_file(*name, SimpleFileOptions::default()).unwrap();
        zip.write_all(xml.as_bytes()).unwrap();
    }
    zip.finish().unwrap();
    (dir, path)
}

fn document(body: &str) -> (&'static str, String) {
    (
        "word/document.xml",
        format!(r#"<w:document xmlns:w="w" xmlns:mc="mc"><w:body>{body}</w:body></w:document>"#),
    )
}
fn comments(list: &str) -> (&'static str, String) {
    (
        "word/comments.xml",
        format!(r#"<w:comments xmlns:w="w" xmlns:w14="w14">{list}</w:comments>"#),
    )
}
fn comment(id: u32, text: &str) -> String {
    format!(
        r#"<w:comment w:id="{id}" w:author="د. منى &amp; زملاء" w:date="2026-12-01T10:00:00Z"><w:p w14:paraId="0000000{id}"><w:r><w:annotationRef/></w:r><w:r><w:t>{text}</w:t></w:r></w:p></w:comment>"#
    )
}
fn p(text: &str) -> String {
    format!("<w:p><w:r><w:t>{text}</w:t></w:r></w:p>")
}
fn from(id: u32) -> String {
    format!(r#"<w:commentRangeStart w:id="{id}"/>"#)
}
fn to(id: u32) -> String {
    format!(r#"<w:commentRangeEnd w:id="{id}"/><w:r><w:commentReference w:id="{id}"/></w:r>"#)
}

fn open(parts: &[(&str, String)]) -> CommentsFile {
    let (_dir, path) = file(parts);
    let before = std::fs::read(&path).unwrap();
    let found = read(&path).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), before);
    found
}

#[test]
fn finds_the_words_the_paragraph_and_the_heading_of_a_comment() {
    let body = format!(
        r#"<w:p><w:pPr><w:pStyle w:val="1"/></w:pPr><w:r><w:t>الفصل الرابع</w:t></w:r></w:p>
        <w:p><w:r><w:t>بلغ المتوسط </w:t></w:r>{}<w:r><w:t>3.41 &lt; 5</w:t></w:r>{}<w:r><w:t> درجات</w:t></w:r></w:p>
        <w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr>{}<w:r><w:t>الفصل الخامس</w:t></w:r>{}</w:p>"#,
        from(7),
        to(7),
        from(3),
        to(3),
    );
    let styles = ("word/styles.xml", r#"<w:styles xmlns:w="w"><w:style w:styleId="1"><w:name w:val="heading 1"/></w:style></w:styles>"#.to_string());
    // The list of comments has its own order; the text decides here.
    let found = open(&[
        document(&body),
        styles,
        comments(&(comment(3, "غيّر العنوان") + &comment(7, "راجع &quot;الرقم&quot;"))),
    ]);
    let [first, second] = &found.comments[..] else {
        panic!("{:?}", found.comments)
    };
    assert_eq!(first.text, "راجع \"الرقم\"");
    assert_eq!(first.author, "د. منى & زملاء");
    assert_eq!(first.date.as_deref(), Some("2026-12-01T10:00:00Z"));
    assert_eq!(first.quote, "3.41 < 5");
    assert_eq!(first.passage, "بلغ المتوسط 3.41 < 5 درجات");
    assert_eq!(first.heading, "الفصل الرابع");
    assert_eq!((first.table, first.resolved), (None, false));
    assert_eq!(
        (second.quote.as_str(), second.heading.as_str()),
        ("الفصل الخامس", "الفصل الخامس")
    );
    assert!(!found.tracked_changes);
}

#[test]
fn counts_tables_as_the_number_check_does() {
    let cell =
        |inside: &str| format!("<w:tbl><w:tr><w:tc><w:p>{inside}</w:p></w:tc></w:tr></w:tbl>");
    let body = [
        cell(""),
        format!(
            "<mc:AlternateContent><mc:Fallback>{}</mc:Fallback></mc:AlternateContent>",
            cell("")
        ),
        cell(&format!("{}<w:r><w:t>0.05</w:t></w:r>{}", from(0), to(0))),
        // Starts between two paragraphs and runs over both.
        from(1),
        p("أول"),
        p("ثان"),
        to(1),
        // No range: only the place of the mark.
        r#"<w:p><w:r><w:t>آخر</w:t></w:r><w:r><w:commentReference w:id="2"/></w:r></w:p>"#.into(),
    ]
    .concat();
    let found = open(&[
        document(&body),
        comments(&[0, 1, 2].map(|i| comment(i, "؟")).concat()),
    ]);
    assert_eq!(
        found.comments.iter().map(|c| c.table).collect::<Vec<_>>(),
        [Some(1), None, None]
    );
    assert_eq!(found.comments[1].quote, "أول ثان");
    assert_eq!(found.comments[1].passage, "أول");
    assert_eq!(
        (
            found.comments[2].quote.as_str(),
            found.comments[2].passage.as_str()
        ),
        ("", "آخر")
    );
}

#[test]
fn puts_replies_under_their_comment_and_keeps_what_was_resolved() {
    let rels = ("word/_rels/document.xml.rels", r#"<Relationships><Relationship Type="http://x/relationships/comments" Target="comments.xml"/><Relationship Type="http://x/relationships/commentsExtended" Target="/word/more.xml"/></Relationships>"#.to_string());
    let extended = ("word/more.xml", r#"<e:commentsEx xmlns:e="e"><e:commentEx e:paraId="00000001" e:done="1"/><e:commentEx e:paraId="00000002" e:paraIdParent="00000001" e:done="1"/><e:commentEx e:paraId="00000003" e:paraIdParent="00000002"/><e:commentEx e:paraId="00000004" e:done="0"/><e:commentEx e:paraId="00000005" e:paraIdParent="00000006"/><e:commentEx e:paraId="00000006" e:paraIdParent="00000005"/></e:commentsEx>"#.to_string());
    let body = format!(
        "<w:p>{}{}{}{}<w:r><w:t>س</w:t></w:r></w:p>",
        from(1),
        from(2),
        from(4),
        to(1)
    );
    let list: String = (1..=4).map(|i| comment(i, &format!("كلام {i}"))).collect();
    let found = open(&[document(&body), rels, extended, comments(&list)]);
    assert_eq!(found.comments.len(), 2);
    assert!(found.comments[0].resolved && !found.comments[1].resolved);
    let replies: Vec<&str> = found.comments[0]
        .replies
        .iter()
        .map(|r| r.text.as_str())
        .collect();
    assert_eq!(replies, ["كلام 2", "كلام 3"]);
}

#[test]
fn a_thread_that_goes_in_a_circle_ends() {
    let extended = ("word/commentsExtended.xml", r#"<e:commentsEx xmlns:e="e"><e:commentEx e:paraId="00000001" e:paraIdParent="00000002"/><e:commentEx e:paraId="00000002" e:paraIdParent="00000001"/></e:commentsEx>"#.to_string());
    let found = open(&[
        document(&p("نص")),
        extended,
        comments(&(comment(1, "أ") + &comment(2, "ب"))),
    ]);
    let said: usize = found.comments.iter().map(|c| 1 + c.replies.len()).sum();
    assert_eq!(said, 2);
}

#[test]
fn leaves_deleted_and_hidden_words_out_and_says_that_changes_were_tracked() {
    let body = format!(
        "<w:p>{}<w:r><w:t>باق</w:t></w:r><w:del><w:r><w:delText>محذوف</w:delText></w:r></w:del><w:moveFrom><w:r><w:t>منقول</w:t></w:r></w:moveFrom><w:r><w:rPr><w:vanish/></w:rPr><w:t>مخفي</w:t></w:r><w:ins><w:r><w:t> جديد</w:t></w:r></w:ins>{}</w:p>",
        from(1), to(1),
    );
    let found = open(&[document(&body), comments(&comment(1, "؟"))]);
    assert_eq!(found.comments[0].quote, "باق جديد");
    assert!(found.tracked_changes);
}

#[test]
fn keeps_only_the_first_words_of_a_long_passage() {
    let long = "كلمة ".repeat(2000);
    let body = format!(
        "<w:p>{}<w:r><w:t>{long}</w:t></w:r>{}</w:p>",
        from(1),
        to(1)
    );
    let found = open(&[document(&body), comments(&comment(1, "اختصر"))]);
    for text in [&found.comments[0].quote, &found.comments[0].passage] {
        assert!(text.chars().count() <= 301 && text.ends_with('…'), "{text}");
    }
}

#[test]
fn a_file_without_comments_has_none_and_other_files_are_refused() {
    assert!(open(&[document(&p("نص"))]).comments.is_empty());
    let dir = tempfile::tempdir().unwrap();
    for (name, code) in [
        ("a.doc", "thesis_old_word"),
        ("a.pdf", "thesis_not_word"),
        ("a.docx", "thesis_unreadable"),
    ] {
        let path = dir.path().join(name);
        std::fs::write(&path, b"not a word file").unwrap();
        match read(&path).unwrap_err() {
            CoreError::Data { code: found, .. } => assert_eq!(found, code),
            other => panic!("not a data error: {other}"),
        }
    }
}
