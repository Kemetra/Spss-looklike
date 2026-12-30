//! Writes the slides of a defence as a PowerPoint file. Every text, table and bar can be edited there.

use crate::export_docs::{xml_escape, Bars, Picture, Plot};
use crate::table_shape::with_numbers_kept;
use std::fmt::Write as _;
use std::io::{Cursor, Write};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, DateTime, ZipWriter};

#[derive(Debug, Clone, serde::Deserialize)]
pub struct Deck {
    pub locale: String,
    pub slides: Vec<Slide>,
}

#[derive(Debug, Clone, serde::Deserialize)]
pub struct Slide {
    pub title: String,
    pub cover: bool,
    pub lines: Vec<String>,
    pub bars: Option<Bars>,
    pub table: Option<SlideTable>,
    /// The drawing of the result. Its title is what a screen reader says.
    #[serde(default)]
    pub picture: Option<Picture>,
    pub note: String,
}

#[derive(Debug, Clone, serde::Deserialize)]
pub struct SlideTable {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

/// A wide slide, in EMU: 13.333 by 7.5 inches.
const WIDTH: i64 = 12_192_000;
const HEIGHT: i64 = 6_858_000;
const SIDE: i64 = 720_000;
const ROOM: i64 = WIDTH - 2 * SIDE;
const POINT: i64 = 12_700;

// The colours of the app, as in its Word and Excel files.
const INK: &str = "141E30";
const MUTED: &str = "2F3C54";
const ACCENT: &str = "17294A";
const DEEP: &str = "0E1C36";
const PALE: &str = "DAE3F0";
const BAND: &str = "F5F7FA";
const THIN: &str = "B9C6DA";

const MAIN: &str = r#"xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main""#;
const HEAD: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const GROUP: &str = r#"<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>"#;

#[derive(Clone, Copy)]
struct Area {
    x: i64,
    y: i64,
    w: i64,
    h: i64,
}

impl Area {
    fn xfrm(&self, tag: &str) -> String {
        format!(
            r#"<{tag}:xfrm><a:off x="{}" y="{}"/><a:ext cx="{}" cy="{}"/></{tag}:xfrm>"#,
            self.x, self.y, self.w, self.h
        )
    }
}

#[derive(Clone, Copy)]
struct Letters {
    /// In points.
    size: i64,
    color: &'static str,
    bold: bool,
}

struct Page {
    rtl: bool,
    shapes: String,
    next: usize,
}

impl Page {
    fn new(rtl: bool) -> Self {
        Page {
            rtl,
            shapes: String::new(),
            next: 2,
        }
    }

    fn id(&mut self) -> usize {
        self.next += 1;
        self.next - 1
    }

    fn paragraph(&self, text: &str, letters: Letters) -> String {
        // In a right-to-left paragraph, PowerPoint still counts "r" from the page.
        self.placed(text, letters, if self.rtl { "r" } else { "l" })
    }

    fn placed(&self, text: &str, letters: Letters, algn: &str) -> String {
        let Letters { size, color, bold } = letters;
        format!(
            r#"<a:p><a:pPr algn="{algn}" rtl="{}"/><a:r><a:rPr lang="{}" sz="{}" b="{}" dirty="0"><a:solidFill><a:srgbClr val="{color}"/></a:solidFill></a:rPr><a:t>{}</a:t></a:r></a:p>"#,
            u8::from(self.rtl),
            if self.rtl { "ar-EG" } else { "en-US" },
            size * 100,
            u8::from(bold),
            xml_escape(&with_numbers_kept(text))
        )
    }

    /// `role`: the title or the body of the slide, so that the outline and a screen reader know them.
    fn text(
        &mut self,
        area: Area,
        role: Option<&str>,
        anchor: &str,
        paragraphs: &[(String, Letters)],
    ) {
        let id = self.id();
        let (name, holder) = match role {
            Some("title") => ("Title", r#"<p:ph type="title"/>"#),
            Some(_) => ("Body", r#"<p:ph type="body" idx="1"/>"#),
            None => ("Text", ""),
        };
        let kind = if role.is_none() {
            r#"<p:cNvSpPr txBox="1"/>"#
        } else {
            r#"<p:cNvSpPr/>"#
        };
        let mut body: String = (paragraphs.iter())
            .map(|(text, letters)| self.paragraph(text, *letters))
            .collect();
        if body.is_empty() {
            body.push_str("<a:p/>");
        }
        let _ = write!(
            self.shapes,
            r#"<p:sp><p:nvSpPr><p:cNvPr id="{id}" name="{name} {id}"/>{kind}<p:nvPr>{holder}</p:nvPr></p:nvSpPr><p:spPr>{}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="{anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>{body}</p:txBody></p:sp>"#,
            area.xfrm("a")
        );
    }

    fn block(&mut self, area: Area, color: &str, name: &str) {
        let id = self.id();
        let _ = write!(
            self.shapes,
            r#"<p:sp><p:nvSpPr><p:cNvPr id="{id}" name="{}" descr="{0}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>{}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="{color}"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>"#,
            xml_escape(name),
            area.xfrm("a")
        );
    }

    /// The same place, measured from the side where the language starts.
    fn place_from_start(&self, start: i64, w: i64) -> i64 {
        if self.rtl {
            WIDTH - start - w
        } else {
            start
        }
    }

    fn bars(&mut self, bars: &Bars, area: Area) {
        let small = |size, color| Letters {
            size,
            color,
            bold: false,
        };
        let caption = Area { h: 330_000, ..area };
        self.text(
            caption,
            None,
            "t",
            &[(bars.caption.clone(), small(16, MUTED))],
        );
        let count = bars.bars.len().max(1) as i64;
        let step = ((area.h - 420_000) / count).min(760_000);
        let (names, values) = (3_200_000, 900_000);
        let longest = area.w - names - values - 240_000;
        for (i, bar) in bars.bars.iter().enumerate() {
            let y = area.y + 420_000 + step * i as i64;
            let h = step * 7 / 10;
            let part = (bar.value / bars.max).clamp(0.0, 1.0);
            let length = ((longest as f64 * part) as i64).max(POINT);
            let place = |x, w| Area { x, y, w, h };
            let name = place(self.place_from_start(area.x, names), names);
            let size = if step < 420_000 { 14 } else { 18 };
            self.text(name, None, "ctr", &[(bar.name.clone(), small(size, INK))]);
            let start = area.x + names + 120_000;
            let whole = place(self.place_from_start(start, longest), longest);
            self.block(whole, crate::look::MARK_SOFT, "");
            let filled = place(self.place_from_start(start, length), length);
            self.block(
                filled,
                crate::look::MARK,
                &format!("{}: {}", bar.name, bar.text),
            );
            let value = place(
                self.place_from_start(start + longest + 120_000, values),
                values,
            );
            let strong = Letters {
                bold: true,
                ..small(size, INK)
            };
            self.text(value, None, "ctr", &[(bar.text.clone(), strong)]);
        }
    }

    /// `n`: the number of the picture in the whole file. The slide has one, so its links have names of their own.
    fn picture(&mut self, plot: &Plot, alt: &str, n: usize, area: Area) {
        let id = self.id();
        let _ = write!(
            self.shapes,
            r#"<p:pic><p:nvPicPr><p:cNvPr id="{id}" name="Drawing {n}" descr="{}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill>{}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>{}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>"#,
            xml_escape(alt),
            plot.blip("rId2", "rId3"),
            area.xfrm("a")
        );
    }

    fn table(&mut self, table: &SlideTable, area: Area) {
        let columns = table.headers.len().max(1);
        // The question needs the most room, and "yes" or "no" the least. A decision with its reason is a sentence
        // (`LONG_ANSWER` in slides.ts).
        let sentences =
            (table.rows.iter()).any(|r| r.get(2).is_some_and(|t| t.chars().count() > 40));
        let widths: Vec<i64> = match columns {
            3 if sentences => vec![area.w * 36 / 100, area.w * 28 / 100, area.w * 36 / 100],
            3 => vec![area.w * 46 / 100, area.w * 40 / 100, area.w * 14 / 100],
            n => vec![area.w / n as i64; n],
        };
        let height = 480_000;
        let line = |side: &str, width: i64, color: &str| {
            format!(
                r#"<a:ln{side} w="{width}"><a:solidFill><a:srgbClr val="{color}"/></a:solidFill></a:ln{side}>"#
            )
        };
        // Lines between all cells and a shade behind every second row, so that no answer is read
        // in the row of another question. `row`: none for the headings.
        let cell = |text: &str, column: usize, row: Option<usize>| {
            let letters = Letters {
                size: 15,
                color: if row.is_none() { DEEP } else { INK },
                bold: row.is_none(),
            };
            // Each finding of a hypothesis has a line of its own.
            let words: String = (text.split('\n'))
                .map(|line| {
                    // "r = -0.2" keeps its order inside Arabic.
                    let plain =
                        self.rtl && !line.chars().any(|c| ('\u{621}'..='\u{64a}').contains(&c));
                    let line = match plain {
                        true => format!("\u{200e}{}\u{200e}", line.trim_matches('\u{200e}')),
                        false => line.to_string(),
                    };
                    match column {
                        0 => self.paragraph(&line, letters),
                        _ => self.placed(&line, letters, "ctr"),
                    }
                })
                .collect();
            let strong = |side, is: bool, width| match is {
                true => line(side, width, ACCENT),
                false => line(side, 6_350, THIN),
            };
            let fill = match row {
                None => PALE,
                Some(r) if r % 2 == 1 => BAND,
                Some(_) => "FFFFFF",
            };
            format!(
                r#"<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>{words}</a:txBody><a:tcPr anchor="ctr">{}{}{}{}<a:solidFill><a:srgbClr val="{fill}"/></a:solidFill></a:tcPr></a:tc>"#,
                line("L", 6_350, THIN),
                line("R", 6_350, THIN),
                match row {
                    None => line("T", 12_700, ACCENT),
                    Some(r) => strong("T", r == 0, 19_050),
                },
                match row {
                    None => line("B", 19_050, ACCENT),
                    Some(r) => strong("B", r + 1 == table.rows.len(), 12_700),
                }
            )
        };
        let row = |cells: String| format!(r#"<a:tr h="{height}">{cells}</a:tr>"#);
        let heads = table.headers.iter().enumerate();
        let mut rows = row(heads.map(|(c, h)| cell(h, c, None)).collect());
        for (n, r) in table.rows.iter().enumerate() {
            let cells = (0..columns).map(|c| cell(r.get(c).map_or("", |t| t.as_str()), c, Some(n)));
            rows.push_str(&row(cells.collect()));
        }
        let grid: String = (widths.iter())
            .map(|w| format!(r#"<a:gridCol w="{w}"/>"#))
            .collect();
        let id = self.id();
        let area = Area {
            h: height * (table.rows.len() as i64 + 1),
            ..area
        };
        let _ = write!(
            self.shapes,
            r#"<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{id}" name="Table {id}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>{}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" rtl="{}"/><a:tblGrid>{grid}</a:tblGrid>{rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>"#,
            area.xfrm("p"),
            u8::from(self.rtl)
        );
    }
}

/// Where a drawing stands, and where the words that go with it. A wide one has them under it, and another beside it.
fn beside(plot: &Plot, whole: Area, words: bool, rtl: bool) -> (Area, Area) {
    const GAP: i64 = 300_000;
    const UNDER: i64 = 1_150_000;
    // The letters of a drawing are made for a page, and a room needs them larger, but not without end.
    const DOT: f64 = 9_525.0;
    let fit = |w: i64, h: i64| {
        let scale = (w as f64 / plot.width)
            .min(h as f64 / plot.height)
            .min(DOT * 2.0);
        ((plot.width * scale) as i64, (plot.height * scale) as i64)
    };
    let middle = |w: i64, room: i64| (room - w) / 2;
    let (w, h) = fit(whole.w, whole.h);
    if !words {
        let drawing = Area {
            x: whole.x + middle(w, whole.w),
            y: whole.y + middle(h, whole.h),
            w,
            h,
        };
        return (drawing, whole);
    }
    let left = whole.w - w - GAP;
    if left >= whole.w * 3 / 10 {
        // The words come first, where the language starts.
        let (words_x, x) = match rtl {
            true => (whole.x + w + GAP, whole.x),
            false => (whole.x, whole.x + left + GAP),
        };
        let y = whole.y + middle(h, whole.h);
        return (
            Area { x, y, w, h },
            Area {
                x: words_x,
                w: left,
                ..whole
            },
        );
    }
    let (w, h) = fit(whole.w, whole.h - UNDER - GAP);
    let x = whole.x + middle(w, whole.w);
    let under = Area {
        y: whole.y + h + GAP,
        h: whole.h - h - GAP,
        ..whole
    };
    (Area { x, w, h, ..whole }, under)
}

fn slide_xml(slide: &Slide, plot: Option<(&Plot, usize)>, rtl: bool) -> String {
    let mut page = Page::new(rtl);
    let letters = |size, color, bold| Letters { size, color, bold };
    if slide.cover {
        page.block(
            Area {
                x: page.place_from_start(0, 240_000),
                y: 0,
                w: 240_000,
                h: HEIGHT,
            },
            ACCENT,
            "",
        );
        let title = Area {
            x: SIDE,
            y: 1_700_000,
            w: ROOM,
            h: 1_900_000,
        };
        let large = letters(
            if slide.title.chars().count() > 90 {
                32
            } else {
                40
            },
            INK,
            true,
        );
        page.text(title, Some("title"), "b", &[(slide.title.clone(), large)]);
        let lines: Vec<_> = (slide.lines.iter())
            .map(|l| (l.clone(), letters(22, MUTED, false)))
            .collect();
        let under = Area {
            y: 3_850_000,
            h: 1_400_000,
            ..title
        };
        page.text(under, Some("body"), "t", &lines);
    } else {
        let title = Area {
            x: SIDE,
            y: 450_000,
            w: ROOM,
            h: 1_000_000,
        };
        let large = letters(
            if slide.title.chars().count() > 70 {
                24
            } else {
                30
            },
            DEEP,
            true,
        );
        page.text(title, Some("title"), "ctr", &[(slide.title.clone(), large)]);
        let (top, bottom) = (1_650_000, 6_000_000);
        let mut y = top;
        let mut place = Area {
            x: SIDE,
            y,
            w: ROOM,
            h: bottom - top,
        };
        if let Some((plot, n)) = plot {
            let (drawing, words) = beside(plot, place, !slide.lines.is_empty(), rtl);
            let alt = slide.picture.as_ref().map_or("", |p| p.title.as_str());
            page.picture(plot, alt, n, drawing);
            place = words;
        }
        if let Some(bars) = slide.bars.as_ref().filter(|b| b.max > 0.0) {
            let h = 420_000 + 620_000 * (bars.bars.len() as i64).min(4);
            let h = if slide.lines.is_empty() {
                bottom - top
            } else {
                h
            };
            page.bars(
                bars,
                Area {
                    x: SIDE,
                    y,
                    w: ROOM,
                    h,
                },
            );
            y += h + 200_000;
        }
        if let Some(table) = &slide.table {
            page.table(
                table,
                Area {
                    x: SIDE,
                    y,
                    w: ROOM,
                    h: 0,
                },
            );
            y += 480_000 * (table.rows.len() as i64 + 1) + 250_000;
        }
        if !slide.lines.is_empty() {
            let size = if slide.lines.len() > 4 || y > top || plot.is_some() {
                18
            } else {
                22
            };
            let lines: Vec<_> = (slide.lines.iter())
                .map(|l| (l.clone(), letters(size, INK, false)))
                .collect();
            let area = Area {
                y: place.y.max(y),
                h: (place.y + place.h - place.y.max(y)).max(400_000),
                ..place
            };
            page.text(
                area,
                Some("body"),
                if place.w < ROOM { "ctr" } else { "t" },
                &lines,
            );
        }
        if !slide.note.is_empty() {
            let area = Area {
                x: SIDE,
                y: 6_200_000,
                w: ROOM,
                h: 380_000,
            };
            page.text(
                area,
                None,
                "ctr",
                &[(slide.note.clone(), letters(13, MUTED, false))],
            );
        }
    }
    format!(
        r#"{HEAD}<p:sld {MAIN}><p:cSld><p:spTree>{GROUP}{}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>"#,
        page.shapes
    )
}

fn relations(of: &[(String, String)]) -> String {
    let all: String = (of.iter().enumerate())
        .map(|(i, (kind, target))| {
            format!(
                r#"<Relationship Id="rId{}" Type="{REL}/{kind}" Target="{target}"/>"#,
                i + 1
            )
        })
        .collect();
    format!(
        r#"{HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{all}</Relationships>"#
    )
}

/// One plain style for titles and text; every slide says its own sizes.
fn holder(kind: &str, area: Area, id: usize) -> String {
    let index = if kind == "body" { r#" idx="1""# } else { "" };
    format!(
        r#"<p:sp><p:nvSpPr><p:cNvPr id="{id}" name="{kind} {id}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="{kind}"{index}/></p:nvPr></p:nvSpPr><p:spPr>{}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>"#,
        area.xfrm("a")
    )
}

fn theme() -> String {
    let color =
        |tag: &str, value: &str| format!(r#"<a:{tag}><a:srgbClr val="{value}"/></a:{tag}>"#);
    let colors: String = [
        ("dk1", INK),
        ("lt1", "FFFFFF"),
        ("dk2", MUTED),
        ("lt2", PALE),
        ("accent1", ACCENT),
        ("accent2", "B45309"),
        ("accent3", "2F7D5B"),
        ("accent4", "7A4E9E"),
        ("accent5", "A23E48"),
        ("accent6", "5B6770"),
        ("hlink", ACCENT),
        ("folHlink", "7A4E9E"),
    ]
    .iter()
    .map(|(tag, value)| color(tag, value))
    .collect();
    let font = r#"<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Arial"/>"#;
    let fill = r#"<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>"#;
    let line = format!(r#"<a:ln w="9525">{fill}</a:ln>"#);
    let effect = "<a:effectStyle><a:effectLst/></a:effectStyle>";
    format!(
        r#"{HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Thesis"><a:themeElements><a:clrScheme name="Thesis">{colors}</a:clrScheme><a:fontScheme name="Thesis"><a:majorFont>{font}</a:majorFont><a:minorFont>{font}</a:minorFont></a:fontScheme><a:fmtScheme name="Thesis"><a:fillStyleLst>{}</a:fillStyleLst><a:lnStyleLst>{}</a:lnStyleLst><a:effectStyleLst>{}</a:effectStyleLst><a:bgFillStyleLst>{}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>"#,
        fill.repeat(3),
        line.repeat(3),
        effect.repeat(3),
        fill.repeat(3)
    )
}

pub fn presentation(deck: &Deck) -> Result<Vec<u8>, String> {
    let rtl = deck.locale.eq_ignore_ascii_case("ar");
    let count = deck.slides.len();
    let title = Area {
        x: SIDE,
        y: 450_000,
        w: ROOM,
        h: 1_000_000,
    };
    let body = Area {
        y: 1_650_000,
        h: 4_350_000,
        ..title
    };
    let holders = holder("title", title, 2) + &holder("body", body, 3);
    let background = r#"<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>"#;
    let master = format!(
        r#"{HEAD}<p:sldMaster {MAIN}><p:cSld>{background}<p:spTree>{GROUP}{holders}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3000" b="1"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr marL="0" indent="0"><a:spcBef><a:spcPts val="900"/></a:spcBef><a:buNone/><a:defRPr sz="2200"/></a:lvl1pPr></p:bodyStyle><p:otherStyle/></p:txStyles></p:sldMaster>"#
    );
    let layout = format!(
        r#"{HEAD}<p:sldLayout {MAIN} type="obj" preserve="1"><p:cSld name="Title and text"><p:spTree>{GROUP}{holders}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>"#
    );
    let slide_ids: String = (0..count)
        .map(|i| format!(r#"<p:sldId id="{}" r:id="rId{}"/>"#, 256 + i, i + 3))
        .collect();
    let main = format!(
        r#"{HEAD}<p:presentation {MAIN} rtl="{}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>{slide_ids}</p:sldIdLst><p:sldSz cx="{WIDTH}" cy="{HEIGHT}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>"#,
        u8::from(rtl)
    );
    let part = |name: &str, kind: &str| {
        format!(
            r#"<Override PartName="/ppt/{name}" ContentType="application/vnd.openxmlformats-officedocument.{kind}+xml"/>"#
        )
    };
    let slides: String = (1..=count)
        .map(|n| part(&format!("slides/slide{n}.xml"), "presentationml.slide"))
        .collect();
    let types = format!(
        r#"{HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="svg" ContentType="image/svg+xml"/>{}{}{}{}{slides}</Types>"#,
        part("presentation.xml", "presentationml.presentation.main"),
        part(
            "slideMasters/slideMaster1.xml",
            "presentationml.slideMaster"
        ),
        part(
            "slideLayouts/slideLayout1.xml",
            "presentationml.slideLayout"
        ),
        part("theme/theme1.xml", "theme"),
    );
    let to = |kind: &str, target: &str| (kind.to_string(), target.to_string());
    let mut from_main = vec![
        to("slideMaster", "slideMasters/slideMaster1.xml"),
        to("theme", "theme/theme1.xml"),
    ];
    from_main.extend((1..=count).map(|n| to("slide", &format!("slides/slide{n}.xml"))));

    let mut files: Vec<(String, Vec<u8>)> = [
        ("[Content_Types].xml".into(), types),
        (
            "_rels/.rels".into(),
            relations(&[to("officeDocument", "ppt/presentation.xml")]),
        ),
        ("ppt/presentation.xml".into(), main),
        (
            "ppt/_rels/presentation.xml.rels".into(),
            relations(&from_main),
        ),
        ("ppt/slideMasters/slideMaster1.xml".into(), master),
        (
            "ppt/slideMasters/_rels/slideMaster1.xml.rels".into(),
            relations(&[
                to("slideLayout", "../slideLayouts/slideLayout1.xml"),
                to("theme", "../theme/theme1.xml"),
            ]),
        ),
        ("ppt/slideLayouts/slideLayout1.xml".into(), layout),
        (
            "ppt/slideLayouts/_rels/slideLayout1.xml.rels".into(),
            relations(&[to("slideMaster", "../slideMasters/slideMaster1.xml")]),
        ),
        ("ppt/theme/theme1.xml".into(), theme()),
    ]
    .map(|(name, text): (String, String)| (name, text.into_bytes()))
    .into();
    for (i, slide) in deck.slides.iter().enumerate() {
        let n = i + 1;
        let plot = slide.picture.as_ref().and_then(Plot::of);
        let mut links = vec![to("slideLayout", "../slideLayouts/slideLayout1.xml")];
        for (ext, bytes) in plot.iter().flat_map(Plot::parts) {
            links.push(to("image", &format!("../media/image{n}.{ext}")));
            files.push((format!("ppt/media/image{n}.{ext}"), bytes.to_vec()));
        }
        let xml = slide_xml(slide, plot.as_ref().map(|p| (p, n)), rtl);
        files.push((format!("ppt/slides/slide{n}.xml"), xml.into_bytes()));
        files.push((
            format!("ppt/slides/_rels/slide{n}.xml.rels"),
            relations(&links).into_bytes(),
        ));
    }

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .last_modified_time(DateTime::default());
        for (name, bytes) in &files {
            zip.start_file(name, options)
                .and_then(|()| Ok(zip.write_all(bytes)?))
                .map_err(|e| format!("ZIP write error on {name}: {e}"))?;
        }
        zip.finish().map_err(|e| format!("ZIP finish error: {e}"))?;
    }
    Ok(cursor.into_inner())
}
