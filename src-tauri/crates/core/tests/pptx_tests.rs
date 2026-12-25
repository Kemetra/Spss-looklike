use std::io::Read;
use thesis_studio_core::export_pptx::{presentation, Deck};

fn deck(locale: &str) -> Deck {
    serde_json::from_value(serde_json::json!({
        "locale": locale,
        "slides": [
            {"title": "A & B <1>", "cover": true, "lines": ["Name"], "bars": null, "table": null, "note": ""},
            {"title": "One", "cover": false, "lines": ["Clear"], "note": "t = 2",
             "bars": {"caption": "Mean", "max": 5.0, "bars": [{"name": "x", "value": 2.5, "text": "2.5"}, {"name": "y", "value": 0.0, "text": "0"}]},
             "table": {"headers": ["Q", "N", "C"], "rows": [["a", "r = -0.2", "Yes"], ["b"]]}},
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
        let names: Vec<String> = zip.file_names().map(String::from).collect();
        let mut read = |name: &str| {
            let mut text = String::new();
            zip.by_name(name)
                .unwrap()
                .read_to_string(&mut text)
                .unwrap();
            text
        };
        for name in &names {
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
        let (whole, filled) = (wide("E4EDF3"), wide("1F5F8B"));
        assert_eq!((filled[0], filled[1]), (whole[0] / 2, 12_700));
        assert_eq!(second.matches("<a:tr ").count(), 3);
        assert_eq!(second.matches("<a:tc>").count(), 9);
    }
}
