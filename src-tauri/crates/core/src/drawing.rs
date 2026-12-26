//! Drawings as lines. A picture made of dots blurs when it is made larger; lines stay sharp at any
//! size. The page sends each drawing as an SVG with its words in it. Programs differ in the fonts
//! they have and in how they set Arabic, so a file gets the shapes of the letters instead.

use std::sync::{Arc, OnceLock};
use usvg::fontdb::{Database, Family, Query, Weight, ID};
use usvg::{FontResolver, ImageHrefResolver, Indent, Node, Options, Tree, WriteOptions};

/// IBM Plex Sans Arabic, the letters of the app, under the SIL Open Font License.
pub(crate) const LETTERS: [&[u8]; 3] = [
    include_bytes!("../../../resources/drawing_fonts/IBMPlexSansArabic-Regular.ttf"),
    include_bytes!("../../../resources/drawing_fonts/IBMPlexSansArabic-Medium.ttf"),
    include_bytes!("../../../resources/drawing_fonts/IBMPlexSansArabic-SemiBold.ttf"),
];
pub(crate) const OWN: &str = "IBM Plex Sans Arabic";
/// Where a letter that our font does not have comes from, such as β. Without this list it comes
/// from any font of the computer, and may be slanted.
const OTHERS: [&str; 5] = [
    "Segoe UI",
    "Arial",
    "DejaVu Sans",
    "Liberation Sans",
    "Noto Sans",
];

/// Our letters and those of the computer. Reading their names takes a moment, so it is done once.
fn fonts() -> Arc<Database> {
    static FONTS: OnceLock<Arc<Database>> = OnceLock::new();
    FONTS
        .get_or_init(|| {
            let mut db = Database::new();
            for letters in LETTERS {
                db.load_font_data(letters.to_vec());
            }
            db.load_system_fonts();
            // What a drawing gets where the computer has none of the fonts that it names.
            db.set_sans_serif_family(OWN);
            db.set_serif_family(OWN);
            Arc::new(db)
        })
        .clone()
}

fn options() -> Options<'static> {
    let usual = FontResolver::default_fallback_selector();
    Options {
        font_family: OWN.into(),
        fontdb: fonts(),
        font_resolver: FontResolver {
            select_font: FontResolver::default_font_selector(),
            select_fallback: Box::new(move |letter, used, db| {
                let weight = used.first().and_then(|id| db.face(*id)).map(|f| f.weight);
                let has = |id: &ID| !used.contains(id) && has_letter(db, *id, letter);
                OTHERS
                    .iter()
                    .filter_map(|name| {
                        db.query(&Query {
                            families: &[Family::Name(name)],
                            weight: weight.unwrap_or(Weight::NORMAL),
                            ..Query::default()
                        })
                    })
                    .find(has)
                    .or_else(|| usual(letter, used, db))
            }),
        },
        // A drawing holds no pictures, and never asks for a file.
        image_href_resolver: ImageHrefResolver {
            resolve_data: Box::new(|_, _, _| None),
            resolve_string: Box::new(|_, _| None),
        },
        ..Options::default()
    }
}

fn has_letter(db: &Database, id: ID, letter: char) -> bool {
    db.with_face_data(id, |data, index| {
        ttf_parser::Face::parse(data, index).is_ok_and(|f| f.glyph_index(letter).is_some())
    })
    .unwrap_or(false)
}

/// Whether every word has shapes. A word for which no font was found would be missing without a sign.
fn all_written(nodes: &[Node]) -> bool {
    nodes.iter().all(|node| match node {
        Node::Group(group) => all_written(group.children()),
        Node::Text(text) => {
            let empty = text.chunks().iter().all(|c| c.text().trim().is_empty());
            empty || !text.flattened().children().is_empty()
        }
        _ => true,
    })
}

/// The drawing with the shapes of its letters, so that it looks the same in every program. None where
/// something of it would be lost: the file then keeps the picture made of dots.
pub(crate) fn outlines(svg: &str) -> Option<String> {
    let tree = Tree::from_str(svg, &options()).ok()?;
    all_written(tree.root().children()).then(|| {
        tree.to_string(&WriteOptions {
            preserve_text: false,
            // A hundredth of a dot of the screen.
            coordinates_precision: 2,
            transforms_precision: 5,
            indent: Indent::None,
            attributes_indent: Indent::None,
            ..WriteOptions::default()
        })
    })
}

/// The width and height of a drawing on paper, in points. None where a word of it has no letters.
pub(crate) fn points(svg: &str) -> Option<(f64, f64)> {
    let tree = Tree::from_str(svg, &options()).ok()?;
    let size = tree.size();
    let side = |dots: f32| f64::from(dots) * 0.75;
    all_written(tree.root().children()).then(|| (side(size.width()), side(size.height())))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn drawing(words: &str) -> String {
        format!(
            r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40" width="200" height="40"><rect width="200" height="40" fill="#ffffff"/><text x="190" y="20" text-anchor="end" font-family="No Such Font" font-size="13" font-weight="600">{words}</text></svg>"##
        )
    }

    #[test]
    fn words_become_shapes_whatever_fonts_there_are() {
        let empty = outlines(&drawing("")).unwrap();
        for words in [
            "Mean 3.238",
            "متوسط الرضا",
            "\u{202b}β = 0.48 الرضا\u{202c}",
        ] {
            let shapes = outlines(&drawing(words)).unwrap();
            assert!(!shapes.contains("<text"), "{words}");
            assert!(shapes.len() > empty.len() + 300, "{words}: {shapes}");
        }
    }

    #[test]
    fn nothing_that_is_no_drawing_goes_in() {
        for bad in ["", "<html></html>", "<svg", "\u{0}"] {
            assert!(outlines(bad).is_none(), "{bad}");
        }
        let link = r#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><image href="/etc/hostname" width="9" height="9"/><script>x</script></svg>"#;
        let out = outlines(link).unwrap();
        assert!(!out.contains("image") && !out.contains("script"), "{out}");
    }
}
