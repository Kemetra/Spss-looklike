//! Results as one page for a browser: nothing in a result is read as code, the page asks the
//! network for nothing, and everything stands under its own card and tab.

use base64::Engine;
use sha2::{Digest, Sha256};
use thesis_studio_core::export_docs::SimpleDoc;
use thesis_studio_core::export_html::page;

/// One black dot.
const DOT: &str =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";

fn doc(more: serde_json::Value) -> SimpleDoc {
    let mut all = serde_json::json!({"locale": "en", "title": "Result", "paragraphs": [], "tables": [], "footnotes": []});
    for (key, value) in more.as_object().unwrap() {
        all[key] = value.clone();
    }
    serde_json::from_value(all).unwrap()
}

fn between<'a>(text: &'a str, from: &str, to: &str) -> &'a str {
    let rest = text.split_once(from).unwrap_or_else(|| panic!("{from}")).1;
    rest.split_once(to).unwrap_or_else(|| panic!("{to}")).0
}

/// The page without the letters of its fonts, its style and its script.
fn body(html: &str) -> &str {
    between(html, "<body>", "<script type=")
}

fn place(card: &str, tab: &str, at: i64) -> serde_json::Value {
    serde_json::json!({"part": "The relationships", "card": card, "tab": tab, "at": at})
}

#[test]
fn nothing_in_a_result_is_read_as_code() {
    let bad = "</script><script>alert(1)</script><img src=x onerror=\"alert('2')\">\u{1b}";
    let html = page(
        &[doc(serde_json::json!({
            "title": bad, "paragraphs": [bad], "footnotes": [bad], "facts": [[bad, bad]],
            "pictures": [
                {"data": DOT, "width": 60, "height": 20, "title": bad, "reading": [bad]},
                {"data": "\" onerror=\"alert(3)", "width": 60, "height": 20, "title": "broken"},
            ],
            "tables": [{"title": bad, "term": bad, "about": bad, "legend": bad, "headers": ["", bad], "rows": [[bad, bad]],
                "place": {"part": bad, "card": bad, "tab": bad, "at": 1}}],
            "blocks": [{"type": "text", "text": bad}, {"type": "code", "text": bad}, {"type": "source", "text": bad},
                {"type": "heading", "level": 2, "text": bad}, {"type": "text", "text": bad},
                {"type": "bars", "caption": bad, "max": 1.0, "bars": [{"name": bad, "value": 1.0, "text": bad}]}],
        }))],
        bad,
    );
    assert_eq!(
        html.matches("<script").count(),
        2,
        "the words and the script of the page"
    );
    assert_eq!(html.matches("</script>").count(), 2);
    // One drawing is a drawing, and the other cannot be read.
    assert_eq!(body(&html).matches("<img").count(), 1);
    assert!(!body(&html).contains("<img src=x"));
    assert!(!body(&html).contains("onerror=\"") && !html.contains('\u{1b}'));
}

#[test]
fn the_page_needs_nothing_from_outside_and_runs_only_its_own_script() {
    let html = page(&[doc(serde_json::json!({}))], "");
    let rules = between(
        &html,
        "http-equiv=\"Content-Security-Policy\" content=\"",
        "\"",
    );
    assert!(rules.starts_with("default-src 'none'"));
    assert!(!rules.contains("http"));
    let script = html.rsplit_once("<script>").unwrap().1;
    let script = script.split_once("</script>").unwrap().0;
    // A browser reads every end of line as one sign.
    assert!(!script.contains('\r'));
    let sum = base64::engine::general_purpose::STANDARD.encode(Sha256::digest(script));
    assert!(rules.contains(&format!("script-src 'sha256-{sum}'")));
    for outside in ["src=\"http", "href=\"http", "url(http", "@import", "<link"] {
        assert!(!html.contains(outside), "{outside}");
    }
    assert_eq!(html.matches("url(data:font/woff2;base64,").count(), 4);
}

#[test]
fn tables_and_drawings_stand_in_their_cards_in_the_order_of_their_places() {
    let table = |title: &str, about: Option<&str>, place: serde_json::Value| serde_json::json!({"title": title, "about": about, "headers": ["", "Loading"], "rows": [["Q1", "0.8"]], "place": place});
    let html = page(
        &[doc(serde_json::json!({
            "tables": [
                table("Loadings: Ease", Some("Ease"), place("Items", "Loadings", 30)),
                table("Loadings: Trust", Some("Trust"), place("Items", "Loadings", 30)),
                table("Weights", None, place("Items", "Weights", 31)),
                table("Paths", None, place("Paths", "", 10)),
                table("Without a place", None, serde_json::Value::Null),
            ],
            "pictures": [{"data": DOT, "width": 60, "height": 20, "title": "The paths", "place": place("Paths", "", 11)}],
        }))],
        "",
    );
    let body = body(&html);
    let at = |text: &str| body.find(text).unwrap_or_else(|| panic!("{text}"));
    let cards: Vec<&str> = (body.split("<h3>").skip(1))
        .map(|c| c.split_once("</h3>").unwrap().0)
        .collect();
    assert_eq!(cards, ["Paths", "Items", "Without a place"]);
    // Both scales share one table, each under its own name.
    let items = between(body, "<h3>Items</h3>", "</section>");
    assert_eq!(items.matches("<table").count(), 2);
    assert_eq!(items.matches("class=\"group\"").count(), 2);
    assert_eq!(items.matches("class=\"pane\"").count(), 2);
    assert!(at("data-tab=\"Loadings\"") < at("data-tab=\"Weights\""));
    // A table and a drawing together need their names; one alone is named by its card.
    assert!(
        between(body, "<h3>Paths</h3>", "</section>").contains("<figcaption>Paths</figcaption>")
    );
    assert!(!between(body, "<h3>Without a place</h3>", "</section>").contains("figcaption"));
    // Every line of the menu leads to a card.
    for link in body.split("href=\"#c").skip(1) {
        assert!(body.contains(&format!("id=\"c{}\"", link.split_once('"').unwrap().0)));
    }
}

#[test]
fn marks_never_speak_by_colour_alone() {
    let html = page(
        &[doc(serde_json::json!({"locale": "ar", "tables": [{
            "title": "ت", "headers": ["", "AVE", "VIF", "Sig."], "rows": [["س", "0.41", "6.2", "< .001"], ["ص", "0.70", "1.0", ".400"]],
            "marks": [["low", "high", "clear"], ["good", null, "unclear"]], "legend": "العلامة ▾ تعني أقل من الحد",
        }]}))],
        "",
    );
    let body = body(&html);
    assert!(html.contains("<html lang=\"ar\" dir=\"rtl\">"));
    assert!(body.contains("<td class=\"n out\"><bdi dir=\"ltr\">▾ 0.41</bdi></td>"));
    assert!(body.contains("▴ 6.2"));
    assert!(body.contains("<td class=\"n clear\"><bdi dir=\"ltr\">&lt; .001</bdi></td>"));
    // A number as wished, and a relationship that is not clear, are read from the number itself.
    assert!(body.contains("<td class=\"n good\"><bdi dir=\"ltr\">0.70</bdi></td>"));
    assert!(body.contains("<td class=\"n out\"><bdi dir=\"ltr\">.400</bdi></td>"));
    assert!(body.contains("<td class=\"n\"><bdi dir=\"ltr\">1.0</bdi></td>"));
    assert!(body.contains("<p class=\"legend\">"));
}

#[test]
fn the_note_of_a_table_stands_right_under_it() {
    let table = |title: &str, note: &str| serde_json::json!({"title": title, "headers": ["", "B"], "rows": [["Trust", "0.41"]], "note": note});
    let html = page(
        &[doc(
            serde_json::json!({"tables": [table("One", "Other people & another file."), table("Two", "")]}),
        )],
        "",
    );
    let body = body(&html);
    assert_eq!(
        body.matches(
            "</table></div><p class=\"legend\">Other people &amp; another file.</p></figure>"
        )
        .count()
            + body
                .matches(
                    "</table><p class=\"legend\">Other people &amp; another file.</p></figure>"
                )
                .count(),
        1
    );
    assert_eq!(body.matches("class=\"legend\"").count(), 1);
}

#[test]
fn drawings_side_by_side_say_the_same_thing_once() {
    let of = |title: &str, reading: &str, tab: &str| serde_json::json!({"data": DOT, "width": 60, "height": 20, "title": title, "reading": [reading], "place": place("Card", tab, 1)});
    let html = page(
        &[doc(serde_json::json!({"pictures": [
            of("One", "Reach the line.", ""), of("Two", "Reach the line.", ""), of("Three", "Half of it.", ""),
            of("Four", "In a tab.", "Tab"), of("Five", "In a tab.", "Tab"),
        ]}))],
        "",
    );
    let body = body(&html);
    assert_eq!(body.matches("Reach the line.").count(), 1);
    assert!(body.contains("<p class=\"reading for-all\">Reach the line.</p></div>"));
    assert!(body.contains("<p class=\"reading\">Half of it.</p></figure>"));
    // Under a tab they follow one another, so each keeps its own.
    assert_eq!(
        body.matches("<p class=\"reading\">In a tab.</p>").count(),
        2
    );
}

#[test]
fn the_top_says_what_the_report_is_about() {
    let sources = serde_json::json!(["Author, A. (2020). *Title*."]);
    let result = |more: serde_json::Value| {
        let mut all = serde_json::json!({
            "title": "Model: A, B", "heading": {"name": "Model", "about": "A, B"}, "sources": sources,
            "tables": [{"title": "T", "headers": ["", "b"], "rows": [["x", "1"]], "place": place("Card", "", 1)}],
        });
        for (key, value) in more.as_object().unwrap() {
            all[key] = value.clone();
        }
        doc(all)
    };
    let one = page(&[result(serde_json::json!({}))], "");
    let top = between(&one, "<header class=\"top\">", "</header>");
    assert!(
        top.contains("<h1>Model</h1><p class=\"about\">Report on <bdi dir=\"ltr\">A, B</bdi></p>")
    );
    // The way to the sources leads to the card that holds them.
    let card = between(top, "<a href=\"#", "\"");
    let cited = between(&one, &format!("id=\"{card}\"><h3>"), "</section>");
    assert!(cited.starts_with("How to cite") && cited.contains("<i>Title</i>"));
    assert!(one.contains("<title>Model: A, B</title>"));
    // The name of the app stands over the menu, and over the title where there is no menu.
    assert_eq!(body(&one).matches("Thesis <b>Studio</b>").count(), 2);

    // A title of one line, without sources, has neither.
    let bare = page(
        &[result(serde_json::json!({"heading": null, "sources": []}))],
        "",
    );
    let top = between(&bare, "<header class=\"top\">", "</header>");
    assert!(top.contains("<h1>Model: A, B</h1>") && !top.contains("<p"));

    // Of several results, each has its own title and leads to its own sources.
    let two = page(
        &[result(serde_json::json!({})), result(serde_json::json!({}))],
        "All",
    );
    assert!(two.contains("<h1>All</h1>") && two.matches("<h2>Model</h2>").count() == 2);
    let ways: Vec<&str> = (two.split("class=\"cite\"><a href=\"#").skip(1))
        .map(|w| w.split_once('"').unwrap().0)
        .collect();
    assert_eq!(ways, ["c2", "c4"]);
}

#[test]
fn several_results_are_told_apart() {
    let of = |title: &str, file: &str| {
        doc(
            serde_json::json!({"title": title, "paragraphs": ["A"], "answer": true, "facts": [["Data file", file]]}),
        )
    };
    let html = page(
        &[
            of("Model", "one.csv"),
            of("Model", "two.csv"),
            of("Other", "three.csv"),
        ],
        "My results",
    );
    let menu = between(&html, "<nav", "</nav>");
    assert_eq!(menu.matches("<details").count(), 3);
    assert_eq!(menu.matches("<details open>").count(), 1);
    // The file is named only where the titles are the same.
    assert!(menu.contains("one.csv") && menu.contains("two.csv") && !menu.contains("three.csv"));
    assert!(html.contains("<title>My results</title>"));
    let ids: Vec<&str> = (html.split("class=\"card\" id=\"").skip(1))
        .map(|c| c.split_once('"').unwrap().0)
        .collect();
    assert_eq!(ids, ["c1", "c2", "c3"]);
}

#[test]
fn a_chapter_and_the_output_of_a_script_keep_their_order() {
    let html = page(
        &[doc(serde_json::json!({"blocks": [
            {"type": "text", "text": "before"},
            {"type": "heading", "level": 2, "text": "Results"},
            {"type": "text", "text": "words"},
            {"type": "heading", "level": 3, "text": "Smaller"},
            {"type": "table", "title": "T", "headers": ["", "p"], "rows": [["1", "1.5e-05"]]},
            {"type": "source", "text": "Welch (1947). *Biometrika*, 28."},
        ]}))],
        "",
    );
    let body = body(&html);
    let cards: Vec<&str> = (body.split("<h3>").skip(1))
        .map(|c| c.split_once("</h3>").unwrap().0)
        .collect();
    assert_eq!(cards, ["The output", "Results"]);
    assert!(body.contains("<h4 class=\"name\">Smaller</h4>"));
    // The tables of R read from the left.
    assert!(body.contains("<table class=\"r\" dir=\"ltr\">"));
    assert!(body.contains("<i>Biometrika</i>"));
}

#[test]
fn drawings_stand_under_the_tabs_and_the_words_at_the_end() {
    let table = |title: &str, place: serde_json::Value| serde_json::json!({"title": title, "headers": ["", "A"], "rows": [["B", "0.8"]], "place": place});
    let end = serde_json::json!({"part": "In words", "card": "In short", "at": 99});
    let html = page(
        &[doc(serde_json::json!({
            "paragraphs": ["A leads to B."], "footnotes": ["How it was done."], "sources": ["Hair, J. (2019). *Book <b>*. Press."], "explained": end,
            "tables": [
                {"title": "List", "headers": ["", "A"], "rows": [["B", "0.8"]],
                    "place": {"part": "Results", "card": "Paths", "term": "Path coefficients", "tab": "List", "at": 2}},
                {"title": "Square", "grid": true, "headers": ["Row", "A"], "rows": [["2", "-0.8"]],
                    "place": {"part": "Results", "card": "Paths", "term": "Path coefficients", "tab": "Matrix", "at": 1}},
                table("Alone", serde_json::json!({"part": "Results", "card": "Fit", "tab": "List", "at": 4})),
            ],
            "pictures": [
                {"data": DOT, "width": 60, "height": 20, "title": "Bars", "place": {"part": "Results", "card": "Paths", "tab": "", "at": 0}},
                {"data": DOT, "width": 60, "height": 20, "title": "Fit bars", "place": {"part": "Results", "card": "Fit", "tab": "", "at": 5}},
            ],
        }))],
        "",
    );
    let body = body(&html);
    let names: Vec<&str> = (body.split("<h3>").skip(1))
        .map(|c| c.split_once("</h3>").unwrap().0)
        .collect();
    assert_eq!(
        names[1..],
        ["Fit", "In short", "Notes and method", "How to cite"]
    );
    let paths = between(body, "<h3>Paths", "</section>");
    let order = [
        "data-tab=\"Matrix\"",
        "data-tab=\"List\"",
        "<div class=\"below\">",
        "<figcaption>Bars</figcaption>",
    ];
    let places: Vec<usize> = (order.iter())
        .map(|o| paths.find(o).unwrap_or_else(|| panic!("{o}")))
        .collect();
    assert!(places.is_sorted(), "{places:?}");
    assert_eq!(paths.matches("class=\"pane\"").count(), 2);
    // Thousands of numbers without a style of their own.
    assert!(paths.contains("<table class=\"grid\">") && paths.contains("<td>-0.8</td>"));
    // One tab needs no name.
    let fit = between(body, "<h3>Fit</h3>", "</section>");
    assert!(!fit.contains("pane-title") && fit.contains("class=\"below\""));
    assert!(body.contains(
        "<p class=\"source\" dir=\"ltr\">Hair, J. (2019). <i>Book &lt;b&gt;</i>. Press.</p>"
    ));
}

#[test]
fn a_drawing_of_lines_brings_no_script_into_the_page() {
    let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 20" width="60" height="20" onload="alert(1)"><script>alert(2)</script><image href="https://example.org/a.png" width="9" height="9"/><text x="9" y="15" font-size="12" fill="#000000">0.58</text></svg>"##;
    let html = page(
        &[doc(
            serde_json::json!({"pictures": [{"data": DOT, "svg": svg, "width": 60, "height": 20, "title": "Model"}]}),
        )],
        "",
    );
    let data = between(body(&html), "src=\"data:image/svg+xml;base64,", "\"");
    let lines = {
        use base64::Engine;
        let bytes = (base64::engine::general_purpose::STANDARD.decode(data)).unwrap();
        String::from_utf8(bytes).unwrap()
    };
    assert!(lines.contains("<path"));
    for bad in ["alert", "script", "example.org", "<image", "<text"] {
        assert!(!lines.contains(bad), "{bad}");
    }
}

#[test]
fn names_in_the_other_language_stand_in_the_order_in_which_they_are_said() {
    let shown = |locale: &str, name: &str| {
        let html = page(
            &[doc(serde_json::json!({
                "locale": locale,
                "heading": {"name": "Result", "about": name},
                "paragraphs": ["الفرق واضح (r = 0.384، p = .002)."],
                "tables": [{"title": "Table", "about": name, "headers": ["", "x"], "rows": [[name, name]]}, {"title": "Table", "about": "B", "headers": ["", "x"], "rows": [["b", "1"]]}],
            }))],
            "",
        );
        assert!(body(&html).contains("p\u{a0}=\u{a0}.002"));
        body(&html).to_string()
    };
    // From the right, "after minus before" would be read as "before minus after".
    let name = "إناث: القياس البعدي minus القياس القبلي";
    assert!(
        shown("en", name)
            .matches(&format!("<bdi dir=\"ltr\">{name}</bdi>"))
            .count()
            >= 3
    );
    // The code of a question stands before it, and a range keeps its order after Arabic letters.
    let name = "QU1: المكان هادئ";
    assert!(
        shown("ar", name)
            .matches(&format!("<bdi dir=\"rtl\">{name}</bdi>"))
            .count()
            >= 3
    );
    assert!(
        shown("ar", "العمر 18-25").contains("<bdi dir=\"rtl\">العمر \u{200e}18-25\u{200e}</bdi>")
    );
    assert!(!shown("ar", name).contains("<bdi>") && !shown("en", name).contains("<bdi>"));
}

#[test]
fn numbers_beside_arabic_names_keep_their_order_in_every_line_of_the_page() {
    for locale in ["en", "ar"] {
        let name = "العمر [0.066, 0.934]";
        let html = page(
            &[doc(serde_json::json!({
                "locale": locale,
                "title": name,
                "heading": {"name": name, "about": ""},
                "paragraphs": [format!("{name}، 18-25")],
                "tables": [{"title": name, "headers": ["", name], "rows": [["b", "1"]]}],
                "blocks": [{"type": "bars", "caption": name, "max": 100.0, "bars": [{"name": name, "value": 50.0, "text": "50%"}]}],
            }))],
            "",
        );
        let kept =
            "العمر <span dir=\"ltr\">[0.066, 0.934]</span><span class=\"from-right\"></span>";
        for (open, close) in [
            ("<h1>", "</h1>"),
            ("<h3>", "</h3>"),
            ("<p class=\"lead\">", "، "),
            ("<th scope=\"col\" class=\"n\">", "</th>"),
        ] {
            let line = format!("{open}{kept}{close}");
            assert!(
                body(&html).contains(&line)
                    || body(&html).contains(
                        &line
                            .replace(" class=\"lead\"", "")
                            .replace(" class=\"n\"", "")
                    ),
                "{line}"
            );
        }
        assert!(body(&html).contains("<span dir=\"ltr\">18-25</span>"));
        // Every "i" beside a bar is drawn as a bar: its name must bring none.
        let bar = body(&html).split("class=\"bars\"").nth(1).unwrap();
        // On an Arabic page a name has marks instead, as before.
        let shown = if locale == "en" { kept } else { "]\u{200e}" };
        assert!(
            bar.contains(&format!("{shown}</bdi><span><i style")),
            "{bar}"
        );
        let bars = body(&html).matches("<i ").count();
        assert_eq!(bars, 1);
    }
}

#[test]
fn the_number_of_a_table_stays_in_one_piece_on_the_page() {
    for (locale, line, kept) in [
        (
            "en",
            "See Table 4-14.",
            "See Table <span class=\"table-number\">4-14</span>.",
        ),
        (
            "ar",
            "جدول \u{200e}(4-14)\u{200e}: الأعمار",
            "<span class=\"table-number\">(4-14)</span>",
        ),
        // Both numbers of a list, and one whose brackets stand apart from it.
        (
            "en",
            "Tables 4-14 to 4-16",
            "<span class=\"table-number\">4-14</span> to <span class=\"table-number\">4-16</span>",
        ),
        (
            "ar",
            "جدول (4-14): الأعمار",
            "<span dir=\"ltr\" class=\"table-number\">4-14</span>",
        ),
    ] {
        let html = page(
            &[doc(
                serde_json::json!({ "locale": locale, "title": line, "paragraphs": [line, "Aged 18-25."] }),
            )],
            "",
        );
        assert!(body(&html).matches(kept).count() >= 2, "{locale}");
        assert!(body(&html).contains("Aged 18-25."), "{locale}");
        assert!(html.contains(".table-number {"));
    }
}

#[test]
fn paper_gets_every_column_of_a_wide_table_and_the_screen_still_has_one() {
    let names: Vec<String> = (1..=20).map(|n| format!("Question {n}")).collect();
    let table = |count: usize| {
        let rows: Vec<Vec<String>> = (0..count)
            .map(|r| {
                std::iter::once(format!("{}: Pearson Correlation", names[r]))
                    .chain((0..count).map(|c| format!("0.{:03}", r * 20 + c)))
                    .collect()
            })
            .collect();
        let heads: Vec<&str> = std::iter::once("")
            .chain(names[..count].iter().map(String::as_str))
            .collect();
        serde_json::json!({"title": "Correlations", "headers": heads, "rows": rows, "note": "Said once."})
    };
    let html = page(&[doc(serde_json::json!({"tables": [table(20)]}))], "study");
    let body = body(&html);
    assert_eq!(body.matches("class=\"scroll").count(), 1);
    assert_eq!(body.matches("<figure").count(), 1);
    assert_eq!(body.matches("Said once.").count(), 1);
    let sheets = body.split_once("<div class=\"sheets\">").unwrap().1;
    assert!(sheets.contains("Correlations (continued)"));
    for number in 0..400 {
        let cell = format!(">0.{number:03}<");
        assert_eq!(sheets.matches(&cell).count(), 1, "{cell}");
    }
    // What a page holds is there once.
    let html = page(&[doc(serde_json::json!({"tables": [table(4)]}))], "study");
    assert!(!html.contains("<div class=\"sheets\">"));
}

#[test]
fn the_other_rows_of_a_name_are_marked_to_stay_with_it() {
    let rows = [["A: r", "1", "0.2"], ["p", "", ".04"], ["N", "9", "9"]];
    let table =
        serde_json::json!({"title": "Correlations", "headers": ["", "A", "B"], "rows": rows});
    let html = page(&[doc(serde_json::json!({"tables": [table]}))], "study");
    assert_eq!(body(&html).matches("<tr class=\"on\">").count(), 2);
}
