use std::io::Read;
use thesis_studio_core::export_pptx::{presentation, Deck};

fn deck(locale: &str) -> Deck {
    serde_json::from_value(serde_json::json!({
        "locale": locale,
        "slides": [
            {"title": "A & B <1>", "cover": true, "lines": ["Name"], "bars": null, "table": null, "note": ""},
            {"title": "One", "cover": false, "lines": ["Clear"], "note": "t = 2",
             "bars": {"caption": "Mean", "max": 5.0, "bars": [{"name": "x", "value": 2.5, "text": "2.5"}, {"name": "y", "value": 0.0, "text": "0"}]},
             "table": {"headers": ["Q", "N", "C"], "rows": [["a", "r = -0.2", "Yes"], ["b", "x: r = 0.1\ny: r = 0.2", "No"]]}},
        ],
    }))
    .unwrap()
}

fn well_formed(text: &str, name: &str) {
    let mut reader = quick_xml::Reader::from_str(text);
    let mut depth = 0i32;
    loop {
        match reader
            .read_event()
            .unwrap_or_else(|e| panic!("{name}: {e}"))
        {
            quick_xml::events::Event::Start(_) => depth += 1,
            quick_xml::events::Event::End(_) => depth -= 1,
            quick_xml::events::Event::Eof => break,
            _ => {}
        }
    }
    assert_eq!(depth, 0, "{name}");
}

#[test]
fn every_part_that_is_named_is_in_the_file_and_can_be_read() {
    for locale in ["ar", "en"] {
        let bytes = presentation(&deck(locale)).unwrap();
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
        let names: Vec<String> = zip.file_names().flatten().map(String::from).collect();
        let mut read = |name: &str| {
            let mut text = String::new();
            zip.by_name(name)
                .unwrap()
                .read_to_string(&mut text)
                .unwrap();
            text
        };
        for name in names.iter().filter(|n| !n.ends_with(".png")) {
            well_formed(&read(name), name);
        }
        let types = read("[Content_Types].xml");
        for part in types
            .split("PartName=\"/")
            .skip(1)
            .map(|p| p.split('"').next().unwrap())
        {
            assert!(names.iter().any(|n| n == part), "{part}");
        }
        let first = read("ppt/slides/slide1.xml");
        assert!(first.contains("A &amp; B &lt;1&gt;") && first.contains(r#"<p:ph type="title"/>"#));
        let second = read("ppt/slides/slide2.xml");
        assert_eq!(second.contains(r#"rtl="1""#), locale == "ar");
        // Two findings in one cell are two lines.
        assert_eq!(second.matches(": r = 0.").count(), 2);
        assert!(!second.contains("0.1\ny"));
        // Half of the scale is half of the longest bar, and nothing is a line that can still be seen.
        let wide = |color: &str| -> Vec<i64> {
            (second
                .split("<p:sp>")
                .filter(|s| s.contains(color) && s.contains("noFill")))
            .map(|s| {
                s.split("cx=\"")
                    .nth(1)
                    .unwrap()
                    .split('"')
                    .next()
                    .unwrap()
                    .parse()
                    .unwrap()
            })
            .collect()
        };
        let (whole, filled) = (wide("F3D9CD"), wide("B23A12"));
        assert_eq!((filled[0], filled[1]), (whole[0] / 2, 12_700));
        assert_eq!(second.matches("<a:tr ").count(), 3);
        assert_eq!(second.matches("<a:tc>").count(), 9);
    }
}

/// One dot, as a PNG.
const DOT: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

#[test]
fn a_drawing_stands_beside_its_words_or_over_them() {
    let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" width="700" height="140"><text x="9" y="30" font-size="20" fill="#000000">0.58</text></svg>"##;
    let numbers = |xml: &str, of: &str| -> Vec<i64> {
        let part = xml.split(of).nth(1).unwrap();
        ["<a:off x=\"", " y=\"", "<a:ext cx=\"", " cy=\""]
            .map(|key| part.split(key).nth(1).unwrap().split('"').next().unwrap())
            .map(|n| n.parse().unwrap())
            .into()
    };
    for (locale, width, height) in [
        ("ar", 700.0, 140.0),
        ("en", 700.0, 140.0),
        ("ar", 480.0, 400.0),
        ("en", 480.0, 400.0),
    ] {
        let deck: Deck = serde_json::from_value(serde_json::json!({
            "locale": locale,
            "slides": [
                {"title": "Alone", "cover": false, "lines": [], "bars": null, "table": null, "note": "",
                 "picture": {"data": DOT, "svg": svg, "width": width, "height": height, "title": "The model <1>"}},
                {"title": "With words", "cover": false, "lines": ["One"], "bars": null, "table": null, "note": "",
                 "picture": {"data": DOT, "width": width, "height": height, "title": "Dots only"}},
            ],
        }))
        .unwrap();
        let bytes = presentation(&deck).unwrap();
        let mut zip = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
        let mut read = |name: &str| {
            let mut bytes = Vec::new();
            zip.by_name(name)
                .unwrap_or_else(|e| panic!("{name}: {e}"))
                .read_to_end(&mut bytes)
                .unwrap();
            bytes
        };
        assert!(read("ppt/media/image1.png").starts_with(b"\x89PNG"));
        let lines = String::from_utf8(read("ppt/media/image1.svg")).unwrap();
        assert!(lines.contains("<path") && !lines.contains("<text"));
        let links = String::from_utf8(read("ppt/slides/_rels/slide1.xml.rels")).unwrap();
        assert!(links.contains(r#"Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png""#));
        assert!(links.contains(r#"Id="rId3""#) && links.contains("../media/image1.svg"));
        let alone = String::from_utf8(read("ppt/slides/slide1.xml")).unwrap();
        well_formed(&alone, "slide1");
        assert!(alone.contains(r#"descr="The model &lt;1&gt;""#) && alone.contains("asvg:svgBlip"));
        let with = String::from_utf8(read("ppt/slides/slide2.xml")).unwrap();
        well_formed(&with, "slide2");
        assert!(!with.contains("svgBlip"));
        let (drawing, words) = (numbers(&with, "<p:pic>"), numbers(&with, r#"name="Body"#));
        let shape = drawing[2] as f64 / drawing[3] as f64;
        assert!((shape - width / height).abs() < 0.01, "{shape}");
        let apart =
            |a: &[i64], b: &[i64], i: usize| a[i] + a[i + 2] <= b[i] || b[i] + b[i + 2] <= a[i];
        if width / height > 3.0 {
            assert!(drawing[1] + drawing[3] <= words[1], "{drawing:?} {words:?}");
        } else {
            assert!(apart(&drawing, &words, 0), "{drawing:?} {words:?}");
            // An Arabic reader begins at the right.
            assert_eq!(words[0] > drawing[0], locale == "ar");
        }
        for area in [&drawing, &words, &numbers(&alone, "<p:pic>")] {
            assert!(area[0] >= 720_000 && area[0] + area[2] <= 12_192_000 - 720_000);
            assert!(area[1] >= 1_650_000 && area[1] + area[3] <= 6_000_000);
        }
    }
}

#[test]
fn a_decision_with_its_reason_has_room() {
    let widths = |answer: &str| -> Vec<i64> {
        let deck: Deck = serde_json::from_value(serde_json::json!({
            "locale": "en",
            "slides": [{"title": "Decisions", "cover": false, "lines": [], "bars": null, "note": "",
                        "table": {"headers": ["Q", "N", "D"], "rows": [["a", "r = 0.2", "Supported"], ["b", "r = 0.3", answer]]}}],
        }))
        .unwrap();
        let bytes = presentation(&deck).unwrap();
        let mut xml = String::new();
        zip::ZipArchive::new(std::io::Cursor::new(bytes))
            .unwrap()
            .by_name("ppt/slides/slide1.xml")
            .unwrap()
            .read_to_string(&mut xml)
            .unwrap();
        (xml.split("<a:gridCol w=\"").skip(1))
            .map(|w| w.split('"').next().unwrap().parse().unwrap())
            .collect()
    };
    let (short, long) = (
        widths("No sufficient evidence *"),
        widths("Supported, but one person alone decides this answer *"),
    );
    assert!(short[2] < short[0] / 3, "{short:?}");
    assert_eq!(long[2], long[0]);
    assert!(long.iter().sum::<i64>() <= short.iter().sum::<i64>() + 3);
}
