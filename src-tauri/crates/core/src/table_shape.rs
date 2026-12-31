//! Where the parts of a table stand, for Word, Excel and PDF alike: how wide each column is, how
//! large the letters are, and how far a number moves so that the decimal points line up.

use crate::export_docs::SimpleTable;
use std::cmp::Ordering;

/// Twentieths of a point, as Word measures.
pub(crate) const PAGE: f64 = 9026.0;
/// The room at each side of the words in a cell.
pub(crate) const SIDE: f64 = 80.0;
/// Letters are never smaller than this, in points.
const SMALLEST: f64 = 7.0;
/// As small as they get only to give the names of the rows more room.
const SMALL: f64 = 8.0;
/// A name such as "Job satisfaction 1", in shares of the letter size.
const SHORT_NAME: f64 = 12.0;
const MARKS: [char; 2] = ['\u{200e}', '\u{200f}'];
/// From one name to the next, in a line that is read from the right.
const ARROW: char = '←';
/// Between the names of a recipe. The report writes a plus sign with a mark at each side, and here
/// one letter that nobody types stands for it: "A + غياب B + C" keeps each name beside its word.
const PLUS: char = '\u{e02b}';
const PLUS_BETWEEN: &str = "\u{200f}+\u{200f}";

/// One heading. With parts, it stands over several columns, each with its own small heading.
#[derive(Debug, Clone, serde::Deserialize)]
pub struct Head {
    pub text: String,
    #[serde(default)]
    pub parts: Vec<String>,
}

pub(crate) fn is_arabic(c: char) -> bool {
    matches!(c, '\u{600}'..='\u{6ff}' | '\u{750}'..='\u{77f}' | '\u{8a0}'..='\u{8ff}' | '\u{fb50}'..='\u{fdff}' | '\u{fe70}'..='\u{feff}')
}

fn from_right(c: char) -> bool {
    is_arabic(c) || matches!(c, '\u{590}'..='\u{5ff}')
}

/// The direction of a name or a cell, on a page for a browser and in Excel, by the rule of `directionOn` in direction.ts: both are
/// held against directions.json. Left to guess, both take it from the first letter. An
/// Arabic page would show "QU1: المكان هادئ" from its end, and an English one would turn "البعدي minus
/// القبلي" round, so that it says the opposite.
pub(crate) fn way(rtl: bool, text: &str) -> &'static str {
    let Some(last) = text.rfind(|c| from_right(c) || c == '\u{200f}') else {
        return "ltr";
    };
    if rtl {
        return "rtl";
    }
    // A word of the app that joins names. A code, a file, an address or the name of a brand is none.
    let joins = |c: char| c.is_alphanumeric() || "_@/-.".contains(c);
    let whole = text.replace("://", "/");
    let small_word = (whole.split(|c| !joins(c))).any(|word| {
        let word = word.trim_end_matches('.');
        word.len() > 1 && word.chars().all(|c| c.is_ascii_lowercase())
    });
    // English after a colon, behind the last letter of the name: "القياس القبلي: Mean".
    let end = &text[last..];
    let end = end.trim_start_matches(|c: char| from_right(c) || !c.is_alphabetic());
    let named = text[..text.len() - end.len()].ends_with(": ")
        && end.starts_with(|c: char| c.is_ascii_alphabetic());
    match small_word || named {
        true => "ltr",
        false => "auto",
    }
}

/// A part of a line. `turned`: numbers that a browser would draw in the wrong order. `behind`: they
/// follow a word, and stay at its left side.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Part {
    pub text: String,
    pub turned: bool,
    pub behind: bool,
}

/// A line of either language with Arabic in it, in parts, by the rule of `numbersApart` in
/// direction.ts: both are held against ranges.json. "العمر 18-25" would be drawn as 25-18.
pub(crate) fn numbers_apart(text: &str) -> Vec<Part> {
    let all: Vec<char> = text.chars().collect();
    let mut parts = Vec::new();
    let mut plain = String::new();
    let from_left = way(true, text) == "ltr";
    let mut at = 0;
    while at < all.len() {
        let end = match from_left {
            true => all.len(),
            false => marked_already(&all, at).unwrap_or(at),
        };
        if end > at {
            plain.extend(&all[at..end]);
            at = end;
            continue;
        }
        let word = |c: &char| c.is_ascii_alphanumeric() || *c == '_';
        let apart = !(all[..at].last()).is_some_and(|c| word(c) || ".%".contains(*c));
        let signed = || {
            let end = number(&all, at, true).filter(|_| SIGNS.contains(&all[at]))?;
            (!all.get(end).is_some_and(word)).then_some(end)
        };
        let found = (apart.then(|| pair(&all, at)).flatten())
            .or_else(signed)
            .map(|end| (end, is_turned(&all, at, end)));
        match found {
            Some((end, true)) => {
                if !plain.is_empty() {
                    parts.push(Part {
                        text: std::mem::take(&mut plain),
                        ..Part::default()
                    });
                }
                parts.push(Part {
                    text: all[at..end].iter().collect(),
                    turned: true,
                    behind: last_letter(&all[..at]).is_some(),
                });
                at = end;
            }
            Some((end, false)) => {
                plain.extend(&all[at..end]);
                at = end;
            }
            None => {
                plain.push(all[at]);
                at += 1;
            }
        }
    }
    if !plain.is_empty() {
        parts.push(Part {
            text: plain,
            ..Part::default()
        });
    }
    parts
}

/// A line of an English file or of a slide, whose Arabic names keep their numbers in order: "العمر 18-25" would be
/// drawn as 25-18. These marks are older than the ones a browser gets, and Word and Excel know them.
pub(crate) fn with_numbers_kept(text: &str) -> String {
    (numbers_apart(text).into_iter())
        .map(|part| match (part.turned, part.behind) {
            (false, _) => part.text,
            (true, false) => format!("\u{202a}{}\u{202c}", part.text),
            // The marks around it hold it at the left side of the name before it.
            (true, true) => format!("\u{200f}\u{202a}{}\u{202c}\u{200f}", part.text),
        })
        .collect()
}

/// A line of a file in the language of its page, with the marks that it needs.
pub(crate) fn line_of(rtl: bool, text: &str) -> String {
    match rtl {
        true => with_marks(text),
        false => with_numbers_kept(text),
    }
}

const SIGNS: [char; 3] = ['-', '−', '+'];

/// What has marks for its direction already stays as it is. Between two marks with an Arabic word
/// there, each mark belongs to something else: "“ذكور”\u{200e} and “إناث”\u{200e}".
fn marked_already(all: &[char], at: usize) -> Option<usize> {
    let close = match all[at] {
        '\u{2066}' => '\u{2069}',
        '\u{200e}' => '\u{200e}',
        _ => return None,
    };
    let inside = all[at + 1..].iter().position(|&c| c == close)?;
    let end = at + inside + 2;
    let own = close == '\u{2069}' || !all[at..end].iter().any(|&c| from_right(c));
    own.then_some(end)
}

/// The end of a number that begins here, with its sign. A dash that touches a word is no minus, but
/// "و-0.5" is "and -0.5". `first`: neither is one with a number and a space before it.
fn number(all: &[char], from: usize, first: bool) -> Option<usize> {
    let mut at = from;
    let before = |n: usize| from.checked_sub(n).map(|i| all[i]);
    if SIGNS.contains(all.get(at)?) {
        let touches = before(1).is_some_and(|c| c != 'ـ' && c.is_alphanumeric());
        let behind = first
            && before(1).is_some_and(char::is_whitespace)
            && before(2).is_some_and(|c| c == '%' || c.is_numeric());
        let joined = before(1).is_some_and(|c| "وفبكل".contains(c))
            && !before(2).is_some_and(char::is_alphabetic);
        if (touches || behind) && !joined {
            return None;
        }
        at += 1;
    }
    if all.get(at) == Some(&'.') {
        at += 1;
    }
    if !all.get(at)?.is_ascii_digit() {
        return None;
    }
    let long = (all[at..].iter())
        .take_while(|c| c.is_ascii_digit() || ".,:/".contains(**c))
        .count();
    let last = all[at..at + long].iter().rposition(char::is_ascii_digit)?;
    let end = at + last + 1;
    Some(end + usize::from(all.get(end) == Some(&'%')))
}

/// The end of a range, a date or a difference, or of the two ends of an interval in their brackets.
fn pair(all: &[char], from: usize) -> Option<usize> {
    if all[from] == '[' {
        let end = number(all, from + 1, true)?;
        let next = all.get(end..end + 2)? == [',', ' '];
        let end = number(all, end + 2, true).filter(|_| next)?;
        return (all.get(end) == Some(&']')).then_some(end + 1);
    }
    let space = |at: usize| at + usize::from(all.get(at).is_some_and(|c| c.is_whitespace()));
    let mut end = number(all, from, true)?;
    let mut found = None;
    loop {
        let dash = space(end);
        let next = (all.get(dash))
            .filter(|c| "-−–—\u{2011}×+".contains(**c))
            .and_then(|_| number(all, space(dash + 1), false));
        match next {
            Some(next) => end = next,
            None => return found,
        }
        found = Some(end);
    }
}

fn last_letter(before: &[char]) -> Option<char> {
    (before.iter().rev().copied()).find(|&c| c.is_alphabetic() || MARKS.contains(&c))
}

/// After English, as in "CI [0.066, 0.934]", numbers are in their order already.
fn is_turned(all: &[char], from: usize, to: usize) -> bool {
    match last_letter(&all[..from]) {
        Some(c) => c == '\u{200f}' || from_right(c),
        None => {
            let plain = |c: &char| c.is_ascii_digit() || ".,:/-".contains(*c);
            !(all[from].is_ascii_digit() && all[from..to].iter().all(plain))
        }
    }
}

/// The parts of a line that is read from the right: `true` marks one that is read from the left,
/// such as "(p < .001)" or "SPSS". Without this, its brackets and signs change places.
pub(crate) fn pieces(text: &str) -> Vec<(String, bool)> {
    let all = latin_commas(text);
    // A line without a word of Arabic, such as "Sig.", keeps its last point at its end.
    // An arrow between two English names still points from the first to the second.
    if all.iter().any(|c| c.is_alphabetic())
        && !(all.iter()).any(|&c| is_arabic(c) || c == ARROW || c == PLUS)
    {
        return vec![(all.into_iter().collect(), true)];
    }
    let strong = |c: char| c.is_alphanumeric() && !is_arabic(c);
    let mut found: Vec<(String, bool)> = Vec::new();
    let mut done = 0;
    let mut at = 0;
    while at < all.len() {
        if !strong(all[at]) {
            at += 1;
            continue;
        }
        let (mut from, mut to) = (at, at + 1);
        for (i, &c) in all.iter().enumerate().skip(at) {
            // The marks of an Arabic quotation close the name: in "«A» (5%)" the bracket stands outside it.
            if is_arabic(c) || "\n«»".contains(c) || c == ARROW || c == PLUS {
                break;
            }
            if strong(c) {
                to = i + 1;
            }
        }
        // Signs that touch the number belong to it: "-.05", "< .001", "95%".
        while from > done && "-−+±.<>=≤≥".contains(all[from - 1]) {
            from -= 1;
            if from > done + 1 && all[from - 1] == ' ' && "<>=≤≥".contains(all[from - 2]) {
                from -= 1;
            }
        }
        while to < all.len() && "%*".contains(all[to]) {
            to += 1;
        }
        // A bracket opened inside is closed inside, and the other way round.
        while let Some((start, end)) = bracket(&all, done, from, to) {
            (from, to) = (start, end);
        }
        // Questions of a survey in English are names too: "How old are you?".
        while to < all.len() && "?!".contains(all[to]) {
            to += 1;
        }
        // In "عددها 5 (n = 220)" the number belongs to the Arabic words before it: in one part
        // with the bracket it would stand after it.
        if let Some(end) = all[from..to].iter().position(|&c| c == ' ') {
            let own = |c: &char| c.is_ascii_digit() || "-−+.,%".contains(*c);
            if all[from..from + end].iter().all(own) && all[from + end + 1] == '(' {
                to = from + end;
            }
        }
        if from > done {
            found.push((all[done..from].iter().collect(), false));
        }
        found.push((whole_numbers(&all[from..to]), true));
        (done, at) = (to, to);
    }
    if done < all.len() {
        found.push((all[done..].iter().collect(), false));
    }
    for (part, left) in &mut found {
        if !*left {
            *part = (part.replace(ARROW, "\u{200f}←\u{200f}")).replace(PLUS, PLUS_BETWEEN);
            if part == " " {
                *part = "\u{200f} ".into();
            }
            // So would the marks of a quotation: "«A» (5%)", "«A» «B»".
            if part.contains(['«', '»']) && !part.chars().any(char::is_alphanumeric) {
                *part = format!("\u{200f}{part}\u{200f}");
            }
            // Between two parts that are read from the left, a comma alone would join them into one.
            if part.contains('،') && !part.chars().any(char::is_alphanumeric) {
                *part = part.replace('،', "\u{200f}،\u{200f}");
            }
        }
    }
    found
}

/// Numbers such as "(p = .002)" are not cut at the end of a line. A long row of them, such as
/// "t(111.71) = -0.213, p = .831, d = -0.039", may go on after a comma, or a narrow column would
/// cut it in the middle of a number.
fn whole_numbers(part: &[char]) -> String {
    if !part.iter().any(|c| ['=', '<', '>'].contains(c)) {
        return part.iter().collect();
    }
    let long = part.len() > 24;
    // Inside brackets that stand around all of it, a comma is still one between two numbers.
    let around = i32::from(part[0] == '(' && part[part.len() - 1] == ')');
    let mut open = 0_i32;
    let mut out = String::new();
    for (i, &c) in part.iter().enumerate() {
        match c {
            '(' | '[' => open += 1,
            ')' | ']' => open -= 1,
            _ => {}
        }
        let next = long && open == around && i > 0 && part[i - 1] == ',';
        out.push(if c == ' ' && !next { '\u{a0}' } else { c });
    }
    out
}

/// The letters of a text without its marks. Inside a bracket of numbers, such as
/// "(B = 0.480, p < .001)", the comma is the Latin one: an Arabic one would cut it in two.
fn latin_commas(text: &str) -> Vec<char> {
    let text = text.replace(PLUS_BETWEEN, &PLUS.to_string());
    let mut all: Vec<char> = text.chars().filter(|c| !MARKS.contains(c)).collect();
    let mut from = 0;
    while let Some(open) = all[from..].iter().position(|&c| c == '(') {
        let open = from + open;
        from = open + 1;
        let Some(close) = all[from..].iter().position(|&c| "()".contains(c)) else {
            break;
        };
        let inside = &mut all[from..from + close];
        let numbers = inside.iter().any(|c| "<>=".contains(*c));
        if numbers && !inside.iter().any(|&c| c != '،' && is_arabic(c)) {
            inside
                .iter_mut()
                .filter(|c| **c == '،')
                .for_each(|c| *c = ',');
        }
    }
    all
}

/// An Arabic heading and the English name that stands in brackets after it. The name gets a line
/// of its own without brackets, as on the screen.
pub(crate) fn term_of(text: &str) -> (String, Option<String>) {
    let text = plain(text);
    let found = text.strip_suffix(')').and_then(|t| t.rsplit_once(" ("));
    match found {
        Some((name, term))
            if name.contains(is_arabic) && !term.contains(|c| is_arabic(c) || c == ')') =>
        {
            (one_letter(name), Some(term.into()))
        }
        _ => (one_letter(&text), None),
    }
}

/// A single letter or a short number stays with the word before it: "درجات الحرية 1".
pub(crate) fn one_letter(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for (i, word) in text.split(' ').enumerate() {
        if i > 0 {
            let number = word.len() <= 3 && word.bytes().all(|b| b.is_ascii_digit());
            let short = word.chars().count() == 1 || (number && !word.is_empty());
            out.push(if short { '\u{a0}' } else { ' ' });
        }
        out.push_str(word);
    }
    out
}

/// The part `from..to` with one more bracket at its sides, where the brackets ask for it.
fn bracket(all: &[char], done: usize, from: usize, to: usize) -> Option<(usize, usize)> {
    [('(', ')'), ('[', ']')].iter().find_map(|&(open, close)| {
        let count = |sign| all[from..to].iter().filter(|&&c| c == sign).count();
        let (opened, closed) = (count(open), count(close));
        let before = from > done && all[from - 1] == open;
        let sign = |c: &char| c.is_alphanumeric() || *c == open || *c == close;
        let next = all[to..].iter().position(sign).map_or(to, |i| to + i);
        let after = all.get(next) == Some(&close);
        match opened.cmp(&closed) {
            Ordering::Greater if after => Some((from, next + 1)),
            Ordering::Equal if before && after => Some((from - 1, next + 1)),
            Ordering::Less if before => Some((from - 1, to)),
            _ => None,
        }
    })
}

/// The same line for a program that decides the direction by itself: marks close each part that
/// begins or ends with a sign.
pub(crate) fn with_marks(text: &str) -> String {
    marked(text).into_iter().map(|(part, _)| part).collect()
}

/// The parts of a line, as `pieces`, each with the marks that it needs.
pub(crate) fn marked(text: &str) -> Vec<(String, bool)> {
    let mut arabic = false;
    (pieces(text).into_iter())
        .map(|(part, left)| {
            arabic |= part.contains(|c: char| is_arabic(c) && c.is_alphabetic());
            // A line across turns the numbers at its sides round after Arabic letters: "2026-12-29"
            // would be drawn as "29-12-2026". Before them only "2–4" and "2 - 4" are turned.
            let safe = |c: char| c.is_ascii_digit() || ".,:/".contains(c) || (c == '-' && !arabic);
            let number = part.starts_with(|c: char| c.is_ascii_digit())
                && !part.chars().all(safe)
                && !part.chars().all(char::is_alphanumeric);
            match left {
                true if number => (format!("\u{200e}{part}\u{200e}"), true),
                true => (closed(&part), true),
                false => (part, false),
            }
        })
        .collect()
}

fn closed(part: &str) -> String {
    let ends = |c: Option<char>| c.is_some_and(|c| !c.is_alphanumeric());
    if ends(part.chars().next()) || ends(part.chars().last()) {
        format!("\u{200e}{part}\u{200e}")
    } else {
        part.to_string()
    }
}

pub(crate) fn plain(text: &str) -> String {
    text.chars().filter(|c| !MARKS.contains(c)).collect()
}

/// About how wide a letter is, as a share of the size of the letters. `wide`: a font like Arial.
fn letter(c: char, wide: bool) -> f64 {
    match c {
        '0'..='9' => [0.5, 0.556][usize::from(wide)],
        '.' | ',' | ' ' | '\u{a0}' | ':' | 'i' | 'l' | 'I' | 'j' | '|' | '\'' => {
            [0.25, 0.278][usize::from(wide)]
        }
        '-' | '(' | ')' | '[' | ']' | 'f' | 't' | 'r' => 0.333,
        '<' | '>' | '=' | '+' | '×' => [0.564, 0.584][usize::from(wide)],
        '*' => [0.5, 0.389][usize::from(wide)],
        '%' | 'm' | 'M' | 'W' | 'w' => 0.85,
        '\u{64b}'..='\u{65f}' | '\u{670}' | '\u{200e}' | '\u{200f}' => 0.0,
        'ا' | 'أ' | 'إ' | 'آ' | 'ل' | 'د' | 'ذ' | 'ر' | 'ز' | 'و' => 0.36,
        'س' | 'ش' | 'ص' | 'ض' => 0.8,
        c if is_arabic(c) => 0.52,
        c if c.is_uppercase() => 0.7,
        // The small raised letters of notes.
        '\u{2b0}'..='\u{2ff}' | '\u{1d2c}'..='\u{1dbf}' | '\u{2070}'..='\u{209f}' => 0.35,
        _ => 0.54,
    }
}

pub(crate) fn width(text: &str, wide: bool) -> f64 {
    text.chars().map(|c| letter(c, wide)).sum()
}

/// A number as the screen writes it, cut before its decimal point: "< .001" is "< " and ".001".
fn cut(text: &str) -> Option<(&str, &str)> {
    let start = text
        .trim_start_matches(['<', '>', '=', '≤', '≥', '~', ' ', '\u{a0}'])
        .trim_start_matches(['-', '−', '+']);
    let whole = start.trim_start_matches(|c: char| c.is_ascii_digit() || c == ',');
    let tail = whole.strip_prefix('.').map_or(whole, |d| {
        d.trim_start_matches(|c: char| c.is_ascii_digit())
    });
    let digits = &start[..start.len() - tail.len()];
    if !digits.contains(|c: char| c.is_ascii_digit()) {
        return None;
    }
    // "E-005", "%", "**" and the letters of notes may follow.
    let rest = tail.strip_prefix(['E', 'e']).map_or(tail, |e| {
        e.trim_start_matches(|c: char| c.is_ascii_digit() || "+-".contains(c))
    });
    let note = |c: char| "%*†".contains(c) || (letter(c, true) == 0.35 && !c.is_ascii());
    rest.chars()
        .all(note)
        .then(|| text.split_at(text.len() - whole.len()))
}

/// The widest part before and after the decimal points of a column, in shares of the letter size.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub(crate) struct Numbers {
    before: f64,
    after: f64,
    /// After the point in most cells: one that is nearly zero has more digits, such as "0.00006".
    usual: f64,
}

#[derive(Debug)]
pub(crate) struct Shape {
    /// The size of the letters in points.
    pub size: f64,
    /// Twentieths of a point; together they fill the page between its margins.
    pub widths: Vec<f64>,
    numbers: Vec<Option<Numbers>>,
    /// The rows that only count, such as the "N" under the correlations.
    counts: Vec<bool>,
    wide: bool,
}

/// The rows under the numbers of the same name that hold only whole numbers, such as "N: 400, 400".
/// They are another thing than the numbers over them, so they end where those end, and not at their
/// decimal points. In a row of its own, 100 is one more number of its column.
pub(crate) fn only_counts(table: &SimpleTable) -> Vec<bool> {
    let whole = |row: &Vec<String>| {
        let mut cells = (row.iter().skip(1).map(|c| plain(c)))
            .filter(|c| !c.is_empty())
            .peekable();
        cells.peek().is_some() && cells.all(|c| c.bytes().all(|b| b.is_ascii_digit() || b == b','))
    };
    (goes_on(table).iter().zip(&table.rows))
        .map(|(on, row)| *on && whole(row))
        .collect()
}

impl Shape {
    /// About how high each row is in points, the headings first.
    pub fn heights(&self, table: &SimpleTable) -> Vec<f64> {
        let needed = |cells: &[String]| {
            let cell = |(c, text): (usize, &String)| -> f64 {
                let room = (self.widths[c] - 2.0 * SIDE).max(1.0) / (self.size * 20.0);
                // Words do not fill a line, and another font may be wider.
                let part = |l: &str| (width(l, self.wide) * 1.25 / room).ceil().max(1.0);
                plain(text).split('\n').map(part).sum()
            };
            let cells = cells.iter().enumerate().take(self.widths.len());
            cells.map(cell).fold(1.0, f64::max) * self.size * 1.5 + 10.0
        };
        let heads = needed(&lowest_heads(table)) + 30.0;
        std::iter::once(heads)
            .chain(table.rows.iter().map(|row| needed(row)))
            .collect()
    }

    /// The name of a row. An English name in brackets after an Arabic one, such as "(Sig. 2-tailed)",
    /// gets a line of its own where the line has no room for both, or its end would cut it in two.
    pub fn row_name(&self, text: &str) -> String {
        let name = one_letter(text);
        let room = (self.widths[0] - 2.0 * SIDE) / (self.size * 20.0);
        // Another font may be a little wider.
        let fits = |part: &str| width(&plain(part), self.wide) * 1.1 <= room;
        if fits(&name) || text.contains('\n') {
            return name;
        }
        match (term_of(text), name.rfind(" (")) {
            ((_, Some(term)), Some(at)) if term.contains(' ') && fits(&name[at + 1..]) => {
                format!("{}\n{}", &name[..at], &name[at + 1..])
            }
            _ => name,
        }
    }

    /// The room to leave after a number that stands at the end of its cell, in twentieths of a
    /// point; none for text. `centred`: the numbers stand in the middle of the column together.
    pub fn after_number(
        &self,
        row: usize,
        column: usize,
        text: &str,
        centred: bool,
    ) -> Option<f64> {
        let all = self.numbers.get(column).copied().flatten()?;
        let text = plain(text);
        let (_, after) = cut(&text)?;
        let em = self.size * 20.0;
        let free = self.widths[column] - 2.0 * SIDE - (all.before + all.after) * em;
        let middle = if centred { (free / 2.0).max(0.0) } else { 0.0 };
        if self.counts.get(row) == Some(&true) {
            return Some(middle + (all.after - all.usual) * em);
        }
        Some(middle + ((all.after - width(after, self.wide)) * em).max(0.0))
    }
}

impl Shape {
    /// The height, in twentieths of a point, that the lower of two rows of headings needs so that
    /// a heading that reaches down over both is seen whole, also where they stand again on the next page.
    pub fn lower_heads(&self, table: &SimpleTable) -> f64 {
        let mut column = 0;
        let mut lines: f64 = 2.0;
        for head in &table.heads {
            if head.parts.is_empty() {
                let room = (self.widths[column] - 2.0 * SIDE).max(1.0) / (self.size * 20.0);
                let (name, term) = term_of(&head.text);
                let needed = (width(&name, self.wide) * 1.25 / room).ceil().max(1.0);
                lines = lines.max(needed + f64::from(u8::from(term.is_some())));
            }
            column += head.parts.len().max(1);
        }
        (lines - 1.0) * self.size * 20.0 * 1.35 + 40.0
    }
}

fn numbers_of(table: &SimpleTable, column: usize, wide: bool) -> Option<Numbers> {
    let cells: Vec<String> = (table.rows.iter())
        .filter_map(|row| row.get(column))
        .map(|cell| plain(cell))
        .filter(|cell| !cell.is_empty())
        .collect();
    let mut all = Numbers::default();
    let mut found = 0;
    let mut ends = Vec::new();
    for (before, after) in cells.iter().filter_map(|cell| cut(cell)) {
        found += 1;
        all.before = all.before.max(width(before, wide));
        all.after = all.after.max(width(after, wide));
        if !after.is_empty() {
            ends.push(width(after, wide));
        }
    }
    ends.sort_by(f64::total_cmp);
    all.usual = ends.get(ends.len() / 2).copied().unwrap_or_default();
    (column > 0 && found * 2 > cells.len()).then_some(all)
}

/// The number of a table or a drawing in a chapter, such as "(4-14)", "Table 4-14" or both of
/// "Tables 4-14 to 4-16", apart from the rest of its line: a line that ends after "(4-" sends its reader to another table.
pub(crate) fn chapter_numbers(text: &str) -> Vec<(&str, bool)> {
    let digits = |s: &str| s.chars().take_while(char::is_ascii_digit).count();
    let number = |s: &str| {
        let first = digits(s);
        let second = digits(s[first..].strip_prefix('-')?);
        let is_one = (1..=3).contains(&first) && (1..=3).contains(&second);
        is_one.then_some(first + 1 + second)
    };
    let mut parts = vec![];
    let (mut done, mut at) = (0, 0);
    let mut listed = false;
    while let Some(step) = text[at..].find('-') {
        let dash = at + step;
        at = dash + 1;
        let start = text[..dash]
            .trim_end_matches(|c: char| c.is_ascii_digit())
            .len();
        let before = &text[..start];
        let Some(length) = number(&text[start..]) else {
            continue;
        };
        let end = start + length;
        let bracketed = before.ends_with('(') && text[end..].starts_with(')');
        let named = ["Table ", "Tables ", "Figure ", "Figures "]
            .iter()
            .any(|word| before.ends_with(word))
            || (listed && matches!(text.get(done..start), Some(" to " | " and " | ", ")));
        let after = text[end..].chars().next();
        if !bracketed && (!named || after == Some('-')) {
            continue;
        }
        let around = usize::from(bracketed);
        parts.push((&text[done..start - around], false));
        parts.push((&text[start - around..end + around], true));
        done = end + around;
        at = done;
        listed = !bracketed;
    }
    parts.push((&text[done..], false));
    parts.retain(|(part, _)| !part.is_empty());
    parts
}

/// The same words with "r = 0.44" and "p < .001" in one piece: at the end of a line the sign would
/// stand without its number.
pub(crate) fn unbroken(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find([' ', '\u{a0}']) {
        let (before, from) = rest.split_at(at);
        out.push_str(before);
        let mut next = from.chars().skip(1);
        let sign = next.next().filter(|c| "=<>≤≥".contains(*c));
        let spaced = matches!(next.next(), Some(' ' | '\u{a0}'));
        let number =
            (next.find(|c| !"-−.\u{200e}".contains(*c))).is_some_and(|c| c.is_ascii_digit());
        let name = before.ends_with(|c: char| c.is_alphanumeric() || "²)\u{200e}".contains(c));
        let space = from.chars().next().map_or(1, char::len_utf8);
        rest = match sign {
            Some(sign) if spaced && number && name => {
                out.extend(['\u{a0}', sign, '\u{a0}']);
                let after = &from[space + sign.len_utf8()..];
                &after[after.chars().next().map_or(0, char::len_utf8)..]
            }
            _ => {
                out.push_str(&from[..space]);
                &from[space..]
            }
        };
    }
    out + rest
}

/// Whether each column holds sentences, such as the items of a questionnaire. They are read from the
/// side where the row starts; short answers and names stand in the middle. As `isTold` on the screen.
pub(crate) fn sentences(table: &SimpleTable) -> Vec<bool> {
    const WORDS: usize = 5;
    let word = |w: &&str| w.contains(char::is_alphabetic);
    let long =
        |cell: &String| (cell.lines()).any(|l| l.split_whitespace().filter(word).count() >= WORDS);
    (0..table.headers.len())
        .map(|c| {
            c > 0
                && numbers_of(table, c, false).is_none()
                && (table.rows.iter().filter_map(|row| row.get(c))).any(long)
        })
        .collect()
}

/// The widths that a column asks for, in shares of the letter size.
#[derive(Debug, Clone, Copy)]
struct Wants {
    /// No number is cut.
    number: f64,
    /// No word is cut either.
    need: f64,
    /// The same with less room beside the words of the heading, for a table that is full.
    tight: f64,
    /// Most cells take one line.
    want: f64,
}

fn wants(table: &SimpleTable, heads: &[String], column: usize, wide: bool) -> Wants {
    let words = |text: &str| {
        one_letter(&plain(text))
            .split([' ', '\n'])
            .map(|w| width(w, wide))
            .fold(0.0, f64::max)
    };
    let head = heads.get(column).map_or("", String::as_str);
    // Headings are bold, and may take two lines. The computer may use another font, so words get
    // some room more than they need: a word that is cut is worse than a wide column.
    let mut need = words(head) * 1.4;
    let mut tight = words(head) * 1.2;
    let mut want = need.max(width(&term_of(head).0, wide) * 1.1 / 1.8);
    let mut number: f64 = 0.0;
    for cell in table.rows.iter().filter_map(|row| row.get(column)) {
        let text = plain(cell);
        // A cell may hold several lines of its own.
        let whole = text.split('\n').map(|l| width(l, wide)).fold(0.0, f64::max);
        let is_number = cut(&plain(cell)).is_some();
        if is_number {
            number = number.max(whole);
        }
        // An arrow at the end of a line points at nothing, so short names keep to one line.
        let route = cell.contains([ARROW, '→']) && whole < 9.0;
        // Some programs cut "الثابت (Constant)" inside its English word and not at the space.
        let parts = pieces(cell);
        let term = |(part, left): &(String, bool)| {
            *left && part.starts_with('(') && part.contains(char::is_alphabetic)
        };
        let both = parts.len() > 1 && parts.last().is_some_and(term) && whole < 9.0;
        // "B = 0.051," is one word in the file, so it is one here.
        let held: String = parts.into_iter().map(|(part, _)| part).collect();
        let least = match (is_number, route || both) {
            (true, _) => whole,
            (_, true) => whole * 1.15,
            _ => words(&held) * 1.15,
        };
        (need, tight) = (need.max(least), tight.max(least));
        want = want.max(whole);
    }
    if let Some(n) = numbers_of(table, column, wide) {
        number = number.max(n.before + n.after);
    }
    (need, tight) = (need.max(number), tight.max(number));
    Wants {
        number,
        need,
        tight,
        want: want.max(need),
    }
}

/// The headings that stand right above the columns: the parts, where a heading has parts.
pub(crate) fn lowest_heads(table: &SimpleTable) -> Vec<String> {
    if !has_two_rows(table) {
        return table.headers.clone();
    }
    (table.heads.iter())
        .flat_map(|h| match h.parts.is_empty() {
            true => vec![h.text.clone()],
            false => h.parts.clone(),
        })
        .collect()
}

/// Whether the headings take two rows. Headings that do not fit the columns are not used.
pub(crate) fn has_two_rows(table: &SimpleTable) -> bool {
    let columns: usize = table.heads.iter().map(|h| h.parts.len().max(1)).sum();
    columns == table.headers.len() && table.heads.iter().any(|h| !h.parts.is_empty())
}

/// Shares out the room that columns of text have left, bit by bit, each time to the column that
/// makes the most rows high. Then a long list beside a short word does not stand in a thin column.
fn lowest_rows(
    table: &SimpleTable,
    heads: &[String],
    from: Vec<f64>,
    em: f64,
    wide: bool,
) -> Vec<f64> {
    const BIT: f64 = 40.0;
    let mut widths = from;
    let lines = |cells: &[String]| -> Vec<Vec<f64>> {
        let cell = |text: &String| {
            plain(text)
                .split('\n')
                .map(|l| width(l, wide) * 1.1 * em)
                .collect()
        };
        cells.iter().take(heads.len()).map(cell).collect()
    };
    let rows: Vec<Vec<Vec<f64>>> = std::iter::once(lines(heads))
        .chain(table.rows.iter().map(|r| lines(r)))
        .collect();
    let mut left = PAGE - widths.iter().sum::<f64>();
    while left > BIT {
        let mut gain = vec![0.0; widths.len()];
        for row in &rows {
            let high = |(c, cell): (usize, &Vec<f64>)| {
                let room = widths[c] - 2.0 * SIDE;
                let long = cell.iter().filter(|l| **l > room).map(|l| l / room);
                (
                    c,
                    cell.iter().map(|l| (l / room).max(1.0)).sum::<f64>(),
                    long.sum::<f64>() / room,
                )
            };
            let highest = row
                .iter()
                .enumerate()
                .map(high)
                .max_by(|a, b| a.1.total_cmp(&b.1));
            if let Some((c, _, less)) = highest {
                gain[c] += less;
            }
        }
        let Some((most, _)) = (gain.iter().enumerate())
            .filter(|(_, g)| **g > 0.0)
            .max_by(|a, b| a.1.total_cmp(b.1))
        else {
            break;
        };
        widths[most] += BIT;
        left -= BIT;
    }
    let more = left / widths.len() as f64;
    widths.iter().map(|w| w + more).collect()
}

/// For each row, whether it stays on one page with the row before it. In "Trust: Pearson Correlation",
/// "Sig." and "N", only the first row says whose numbers these are. What people said under
/// "Interview 1: Ali" is text, and goes on over pages.
pub(crate) fn goes_on(table: &SimpleTable) -> Vec<bool> {
    const MOST: usize = 6;
    const LONGEST: usize = 16;
    let short =
        |row: &Vec<String>| (row.iter().skip(1)).all(|cell| plain(cell).chars().count() <= LONGEST);
    let named: Vec<bool> = (table.rows.iter())
        .map(|row| row.first().is_some_and(|name| plain(name).contains(": ")))
        .collect();
    let mut out = vec![false; named.len()];
    let mut from = None;
    for r in 0..=named.len() {
        if r < named.len() && !named[r] {
            continue;
        }
        let group = from.filter(|from| r - from <= MOST && table.rows[*from..r].iter().all(short));
        if let Some(from) = group {
            out[from + 1..r].fill(true);
        }
        from = Some(r);
    }
    out
}

/// The room that a heading asks for where it may go on to a second line.
fn on_two_lines(text: &str, wide: bool) -> f64 {
    let text = plain(text);
    (text.match_indices(' '))
        .map(|(at, _)| width(&text[..at], wide).max(width(&text[at + 1..], wide)))
        .fold(width(&text, wide), f64::min)
}

/// What each column asks for, the headings over several columns included.
fn asked(table: &SimpleTable, heads: &[String], wide: bool) -> Vec<Wants> {
    let mut each: Vec<Wants> = (0..table.headers.len().max(1))
        .map(|c| wants(table, heads, c, wide))
        .collect();
    if has_two_rows(table) {
        // A heading over several columns stands in one line, and in two where the page has no room.
        let mut column = 0;
        for head in &table.heads {
            let count = head.parts.len().max(1);
            if count > 1 {
                let part = width(&plain(&head.text), wide) * 1.25 / count as f64;
                let least = on_two_lines(&head.text, wide) * 1.2 / count as f64;
                for one in &mut each[column..column + count] {
                    (one.need, one.want) = (one.need.max(part), one.want.max(part));
                    one.tight = one.tight.max(least);
                }
            }
            column += count;
        }
    }
    each
}

/// The room at both sides of the words in a cell, with a little for its lines.
const SIDES: f64 = 2.0 * SIDE + 20.0;

/// As much of the page as one column may ask for: the names of the rows, or one long cell, do not
/// take the room of all the others.
fn at_most(column: usize) -> f64 {
    PAGE * if column == 0 { 0.4 } else { 0.45 }
}

/// Some columns of a table, after the names of its rows.
fn with_columns(table: &SimpleTable, heads: Vec<Head>, columns: &[usize]) -> SimpleTable {
    let mut kept = vec![0];
    kept.extend(columns);
    fn after_names<T: Clone>(rows: &[Vec<T>], columns: &[usize]) -> Vec<Vec<T>> {
        let cells = |row: &Vec<T>| {
            columns
                .iter()
                .filter_map(|c| row.get(c - 1).cloned())
                .collect()
        };
        rows.iter().map(cells).collect()
    }
    let cell = |row: &Vec<String>, c: &usize| row.get(*c).cloned().unwrap_or_default();
    SimpleTable {
        headers: kept.iter().map(|c| cell(&table.headers, c)).collect(),
        heads,
        rows: (table.rows.iter())
            .map(|row| kept.iter().map(|c| cell(row, c)).collect())
            .collect(),
        numbers: after_names(&table.numbers, columns),
        marks: after_names(&table.marks, columns),
        ..table.clone()
    }
}

/// The title over a further part of a table: "Table 3 (continued)", and in Arabic "تابع جدول (3)".
fn continued(title: &str, rtl: bool) -> String {
    let (first, rest) = match title.split_once('\n') {
        Some((first, rest)) => (first, format!("\n{rest}")),
        None => (title, String::new()),
    };
    match rtl {
        _ if title.is_empty() => String::new(),
        true if first.starts_with("جدول") => format!("تابع {title}"),
        true => format!("تابع: {title}"),
        false => format!("{first} (continued){rest}"),
    }
}

/// A table as pages can hold it, and the size of its letters. Where the words of its columns would
/// be cut, the table goes on in further parts under one another, each with the names of the rows.
/// The words under a table stand once, under its last part.
pub(crate) fn on_pages(
    table: &SimpleTable,
    size: f64,
    wide: bool,
    rtl: bool,
) -> (Vec<SimpleTable>, f64) {
    let each = asked(table, &lowest_heads(table), wide);
    let least = |c: usize, size: f64| (each[c].tight * size * 20.0 + SIDES).min(at_most(c));
    let all: f64 = (0..each.len()).map(|c| least(c, SMALLEST.min(size))).sum();
    if each.len() < 3 || all <= PAGE {
        return (vec![table.clone()], size);
    }
    // The further parts give room for letters that read well, and for names of two lines.
    let small = SMALL.min(size);
    let em = small * 20.0;
    let names = ((each[0].want * 1.1 / 2.0).max(each[0].tight) * em + SIDES).min(at_most(0));
    let wide_of = |c: usize| (each[c].need * em + SIDES).min(at_most(c));
    // Columns under one heading stay together, where a page can hold them.
    let two_rows = has_two_rows(table);
    let mut groups: Vec<(Option<&Head>, Vec<usize>)> = Vec::new();
    if two_rows {
        let mut column = 0;
        for head in &table.heads {
            let next = column + head.parts.len().max(1);
            let own: Vec<usize> = (column.max(1)..next).collect();
            let together = names + own.iter().map(|c| wide_of(*c)).sum::<f64>() <= PAGE;
            match together {
                true => groups.push((Some(head), own)),
                false => groups.extend(own.into_iter().map(|c| (Some(head), vec![c]))),
            }
            column = next;
        }
        groups.retain(|(_, own)| !own.is_empty());
    } else {
        groups.extend((1..each.len()).map(|c| (None, vec![c])));
    }
    // `most`: how many groups a part may hold.
    let fill = |most: &dyn Fn(usize) -> usize| {
        let mut parts: Vec<Vec<usize>> = Vec::new();
        let (mut used, mut first) = (PAGE, 0);
        for (g, (_, own)) in groups.iter().enumerate() {
            let more: f64 = own.iter().map(|c| wide_of(*c)).sum();
            if parts.is_empty() || used + more > PAGE || g - first >= most(parts.len() - 1) {
                parts.push(vec![]);
                (used, first) = (names, g);
            }
            used += more;
            parts.last_mut().expect("one was added").push(g);
        }
        parts
    };
    let mut parts = fill(&|_| usize::MAX);
    // The columns are shared out evenly, so that the last part is no lonely column.
    let (each_has, over) = (groups.len() / parts.len(), groups.len() % parts.len());
    let even = fill(&|part| each_has + usize::from(part < over));
    if even.len() == parts.len() {
        parts = even;
    }
    let count = parts.len();
    let tables: Vec<SimpleTable> = (parts.into_iter().enumerate())
        .map(|(n, own)| {
            let columns: Vec<usize> = own.iter().flat_map(|g| groups[*g].1.clone()).collect();
            let mut heads: Vec<Head> = Vec::new();
            if two_rows {
                heads.push(table.heads[0].clone());
                let mut last = None;
                for g in own {
                    let (Some(head), under) = &groups[g] else {
                        continue;
                    };
                    let parts = match head.parts.is_empty() {
                        true => vec![],
                        false => under
                            .iter()
                            .map(|c| lowest_heads(table)[*c].clone())
                            .collect(),
                    };
                    match heads.last_mut() {
                        // The pieces of a heading that no page holds whole.
                        Some(same) if last.is_some_and(|l| std::ptr::eq(l, *head)) => {
                            same.parts.extend(parts);
                        }
                        _ => heads.push(Head {
                            text: head.text.clone(),
                            parts,
                        }),
                    }
                    last = Some(*head);
                }
            }
            let mut part = with_columns(table, heads, &columns);
            if n > 0 {
                part.title = continued(&table.title, rtl);
            }
            if n + 1 < count {
                part.note.clear();
            }
            part
        })
        .collect();
    let size = (tables.iter())
        .map(|t| shape(t, size, wide).size)
        .fold(size, f64::min);
    (tables, size)
}

pub(crate) fn shape(table: &SimpleTable, size: f64, wide: bool) -> Shape {
    let columns = table.headers.len().max(1);
    let heads = lowest_heads(table);
    let each = asked(table, &heads, wide);
    let sides = SIDES;
    let sum = |of: fn(&Wants) -> f64, size: f64| -> f64 {
        each.iter().map(|w| of(w) * size * 20.0 + sides).sum()
    };
    // Beside columns of numbers, only the names of the rows can use more room than they need.
    let numbers = columns > 1 && (1..columns).all(|c| numbers_of(table, c, wide).is_some());
    // Where the smallest letters leave the headings no spare room, larger ones do without it too.
    let spare = !numbers || sum(|w| w.need, SMALLEST.min(size)) <= PAGE;
    let own: fn(&Wants) -> f64 = match spare {
        true => |w| w.need,
        false => |w| w.tight,
    };
    let least = |size: f64| sum(own, size);
    let mut size = size;
    while least(size) > PAGE && size > SMALLEST {
        size = (size - 0.5).max(SMALLEST);
    }
    // Names in a narrow column make high rows. Letters a little smaller give a short name one
    // line and a long one two.
    let lines = |size: f64| {
        let room = PAGE - least(size) + own(&each[0]) * size * 20.0;
        each[0].want * 1.1 / (room / (size * 20.0)).max(0.01)
    };
    let (most_lines, smallest) = match each[0].want < SHORT_NAME {
        _ if !spare => (2.0, SMALLEST.min(size)),
        true => (1.0, SMALL + 1.0),
        false => (2.0, SMALL),
    };
    while numbers && lines(size) > most_lines && size > smallest {
        size = (size - 0.5).max(smallest);
    }
    let em = size * 20.0;
    let most = at_most;
    let need: Vec<f64> = each.iter().map(|w| w.need * em + sides).collect();
    let want: Vec<f64> = (each.iter().enumerate())
        .map(|(c, w)| (w.want * em + sides).min(most(c)).max(need[c]))
        .collect();
    let tight: Vec<f64> = each.iter().map(|w| w.tight * em + sides).collect();
    let (needed, wanted): (f64, f64) = (need.iter().sum(), want.iter().sum());
    // Beside many columns of numbers, a long name asks for two lines before the headings get more
    // room than their words need.
    let two_lines = (each[0].want * 1.1 / 2.0 * em + sides).min(most(0));
    let (spare, asked) = (PAGE - tight.iter().sum::<f64>(), two_lines - need[0]);
    let full = numbers && spare >= 0.0 && PAGE - needed < asked;
    let widths = if wanted <= PAGE {
        let mut from = want;
        if numbers {
            let whole = (each[0].want * em + sides).min(PAGE * 0.55);
            from[0] = whole.min(from[0] + PAGE - wanted).max(from[0]);
        }
        // What is left goes to the sentences. Without any it is shared out evenly, so that columns
        // of numbers keep one width.
        let told = sentences(table);
        let takers = match told.iter().filter(|t| **t).count() {
            0 => columns,
            some => some,
        };
        let more = (PAGE - from.iter().sum::<f64>()) / takers as f64;
        (from.iter().enumerate())
            .map(|(c, w)| match takers == columns || told[c] {
                true => w + more,
                false => *w,
            })
            .collect()
    } else if full {
        let mut from = tight;
        let name = asked.clamp(0.0, spare);
        from[0] += name;
        let headings: f64 = need.iter().skip(1).sum::<f64>() - from.iter().skip(1).sum::<f64>();
        let part = ((spare - name) / headings.max(1.0)).min(1.0);
        for (own, need) in from.iter_mut().zip(&need).skip(1) {
            *own += (need - *own) * part;
        }
        from[0] += PAGE - from.iter().sum::<f64>();
        from
    } else if needed <= PAGE && !numbers {
        lowest_rows(table, &heads, need, em, wide)
    } else if needed <= PAGE {
        let mut from = need;
        if numbers {
            from[0] = want[0].min(from[0] + PAGE - needed);
        }
        let used: f64 = from.iter().sum();
        let part = (PAGE - used) / (wanted - used).max(1.0);
        (from.iter().zip(&want))
            .map(|(n, w)| n + (w - n) * part)
            .collect()
    } else {
        // Words may be cut, a number never is: it would read as two.
        // The headings give way first, because the names of the rows say what the numbers are about.
        let mut least: Vec<f64> = each.iter().map(|w| w.number * em + sides).collect();
        let others: f64 = least.iter().skip(1).sum();
        if numbers && others + need[0] < PAGE {
            least[0] = need[0];
        }
        let numbers: f64 = least.iter().sum();
        let part = (PAGE - numbers) / (tight.iter().sum::<f64>() - numbers).max(1.0);
        match numbers < PAGE {
            true => (least.iter().zip(&tight))
                .map(|(l, n)| l + (n - l) * part)
                .collect(),
            false => least.iter().map(|l| l * PAGE / numbers).collect(),
        }
    };
    Shape {
        size,
        widths,
        numbers: (0..columns).map(|c| numbers_of(table, c, wide)).collect(),
        counts: only_counts(table),
        wide,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same list as in direction.test.ts.
    #[test]
    fn each_text_of_the_list_has_its_direction() {
        let list = include_str!("../../../../src/i18n/directions.json");
        let list: Vec<serde_json::Value> = serde_json::from_str(list).unwrap();
        assert!(list.len() > 30);
        for line in list {
            let text = line["text"].as_str().unwrap();
            assert_eq!(way(line["page"] == "ar", text), line["way"], "{text}");
        }
        for text in [
            "البريد name@site.org",
            "الملف answers.csv",
            "رابط site.org/page",
        ] {
            assert_eq!(way(false, text), "auto", "{text}");
        }
    }

    /// The same list as in direction.test.ts.
    #[test]
    fn numbers_keep_their_order_beside_arabic_words() {
        let list = include_str!("../../../../src/i18n/ranges.json");
        let list: Vec<(String, String)> = serde_json::from_str(list).unwrap();
        assert!(list.len() > 30);
        for (text, shown) in list {
            let parts = numbers_apart(&text);
            let one = |p: &Part| match (p.turned, p.behind) {
                (true, true) => format!("{{{}}}>", p.text),
                (true, false) => format!("{{{}}}", p.text),
                _ => p.text.clone(),
            };
            assert_eq!(parts.iter().map(one).collect::<String>(), shown);
            assert_eq!(parts.into_iter().map(|p| p.text).collect::<String>(), text);
            // A file gets the same numbers between marks, and no other letter changes.
            let marks = |c: &char| ('\u{202a}'..='\u{202e}').contains(c) || *c == '\u{200f}';
            let kept = with_numbers_kept(&text);
            assert_eq!(kept.matches('\u{202a}').count(), shown.matches('{').count());
            assert_eq!(kept.chars().filter(|c| !marks(c)).collect::<String>(), text);
        }
    }

    #[test]
    fn a_sign_and_its_number_stay_in_one_line() {
        assert_eq!(
            unbroken("up (r = -0.442, p < .001). A = B, 5 < x"),
            "up (r\u{a0}=\u{a0}-0.442, p\u{a0}<\u{a0}.001). A = B, 5 < x"
        );
        let same = "R²\u{a0}=\u{a0}0.29 of it ";
        assert_eq!(unbroken(same), same);
    }

    #[test]
    fn the_number_of_a_table_is_found_and_nothing_else() {
        let found = |text: &str| -> Vec<String> {
            let parts = chapter_numbers(text);
            assert_eq!(parts.iter().map(|p| p.0).collect::<String>(), text);
            (parts.iter())
                .filter(|p| p.1)
                .map(|p| p.0.to_string())
                .collect()
        };
        assert_eq!(found("جدول \u{200e}(4-14)\u{200e}: العمر"), ["(4-14)"]);
        assert_eq!(
            found("Tables 4-14 to 4-16 and 4-20, 18-25 to 4-1"),
            ["4-14", "4-16", "4-20", "18-25", "4-1"]
        );
        assert_eq!(found("(4-1) to 4-3"), ["(4-1)"]);
        assert_eq!(
            found("(4-1) and Figure 4-2, Table 12-103."),
            ["(4-1)", "4-2", "12-103"]
        );
        for other in [
            "العمر 18-25",
            "2026-12-29",
            "(2026-12)",
            "Table 4-",
            "(4-14",
            "-",
            "(1-2-3)",
            "",
        ] {
            assert_eq!(found(other), Vec::<String>::new(), "{other}");
        }
    }

    fn left(text: &str) -> Vec<String> {
        let mut parts = pieces(text);
        for part in &mut parts {
            part.0 = part.0.replace('\u{a0}', " ");
        }
        assert_eq!(
            plain(&parts.iter().map(|p| p.0.as_str()).collect::<String>()),
            plain(text)
        );
        parts.into_iter().filter(|p| p.1).map(|p| p.0).collect()
    }

    #[test]
    fn signs_and_brackets_stay_with_their_english() {
        for (text, expected) in [
            ("القيمة الاحتمالية (Sig.)", vec!["(Sig.)"]),
            (
                "العلاقة موجبة (B = 0.480, p < .001).",
                vec!["(B = 0.480, p < .001)"],
            ),
            (
                "فترة الثقة 95% [-0.005, 0.073] تشمل الصفر",
                vec!["95% [-0.005, 0.073]"],
            ),
            ("جدول \u{200e}(4-1)\u{200e}: وصف", vec!["(4-1)"]),
            ("(أنثى) 66", vec!["66"]),
            ("معامل الانحدار (B) = 0.48.", vec!["(B) = 0.48"]),
            ("متوسط الفرق (M) 3.2", vec!["(M) 3.2"]),
            ("Sig.", vec!["Sig."]),
            ("أصغر < .001", vec!["< .001"]),
            (
                "اختبار ليفين (Levene's Test (W))",
                vec!["(Levene's Test (W))"],
            ),
            ("الأول - الثالث", vec![]),
            ("«متوسط» 3.458.", vec!["3.458"]),
            (
                "الفرق في «How old are you?» واضح.",
                vec!["How old are you?"],
            ),
            (
                "العمر: How old are you (in years)?",
                vec!["How old are you (in years)?"],
            ),
        ] {
            assert_eq!(left(text), expected, "{text}");
        }
        assert_eq!(with_marks("قيمة (Sig.)"), "قيمة \u{200e}(Sig.)\u{200e}");
        assert_eq!(with_marks("برنامج SPSS"), "برنامج SPSS");
        for part in ["2026-12-29", "1-5", "2–4", "3×2"] {
            let text = format!("بتاريخ {part} هنا");
            assert_eq!(
                with_marks(&text),
                format!("بتاريخ \u{200e}{part}\u{200e} هنا")
            );
        }
        for part in ["2–4", "2 - 4"] {
            assert_eq!(with_marks(part), format!("\u{200e}{part}\u{200e}"));
        }
        // Alone, or before the first Arabic letter, these are not turned round, and a cell of Excel
        // can still be found by what it says.
        for text in [
            "2026-12-29",
            "3a",
            "العمر 3a",
            "إصدار 4.3.3 هنا",
            "18-25",
            "2024-001",
            "18-25 سنة",
        ] {
            assert_eq!(with_marks(text), text);
        }
        // Each name of a recipe is a part of its own, so "غياب" stays beside the name after it.
        assert_eq!(
            with_marks("Fun \u{200f}+\u{200f} غياب Ease \u{200f}+\u{200f} Use"),
            "Fun \u{200f}+\u{200f} غياب Ease \u{200f}+\u{200f} Use"
        );
        assert_eq!(
            left("Fun \u{200f}+\u{200f} غياب Ease \u{200f}+\u{200f} Use"),
            ["Fun", "Ease", "Use"]
        );
        // A name in Arabic quotation marks ends at them, whatever follows.
        assert_eq!(
            left("الأكثر: «Facebook» (78.9%)، «TikTok» (36.8%)."),
            ["Facebook", "(78.9%)", "TikTok", "(36.8%)"]
        );
        assert_eq!(
            with_marks("بين «A» (5%)"),
            "بين «A\u{200f}» \u{200f}\u{200e}(5%)\u{200e}"
        );
        // Without marks at its sides, an arrow between two English names would turn round.
        let route = "EASE \u{200f}←\u{200f} USE \u{200f}←\u{200f} STAY";
        assert_eq!(with_marks("EASE ← USE ← STAY"), route);
        assert_eq!(with_marks(&format!("\u{200f}{route}")), route);
        assert_eq!(left("المسار: EASE ← الرضا ← STAY."), ["EASE", "STAY"]);
        assert_eq!(pieces("فرق (p = .643).")[1].0, "(p\u{a0}=\u{a0}.643)");
        // A number and the bracket after it follow one another from the right.
        assert_eq!(left("عددها 5 (n = 220)؛"), ["5", "(n = 220)"]);
        assert_eq!(
            left("إصدار 4.3.3 (R Core Team, 2024)."),
            ["4.3.3", "(R Core Team, 2024)"]
        );
        assert_eq!(left("القيمة F = 5.4 (p = .005)."), ["F = 5.4 (p = .005)"]);
        assert_eq!(
            with_marks("عددها 5 (n)"),
            "عددها 5\u{200f} \u{200e}(n)\u{200e}"
        );
        // A long row of numbers goes on after a comma, never inside a number or a bracket.
        let parts =
            pieces("الفرق: F(2, 76.772) = 6.960, p = .002، حجمه 95% [0.066, 0.934]، p = .020");
        let row = "F(2,\u{a0}76.772)\u{a0}=\u{a0}6.960, p\u{a0}=\u{a0}.002";
        assert_eq!(parts[1].0, row);
        // Two parts that are read from the left stay two, one after the other from the right.
        assert!(
            parts.iter().any(|p| p.0 == "\u{200f}،\u{200f} " && !p.1),
            "{parts:?}"
        );
    }

    #[test]
    fn a_number_is_cut_before_its_decimal_point() {
        for (text, expected) in [
            ("< .001", Some(("< ", ".001"))),
            ("-12.50**", Some(("-12", ".50**"))),
            ("120", Some(("120", ""))),
            ("33.3%", Some(("33", ".3%"))),
            ("1.2E-005", Some(("1", ".2E-005"))),
            (".283ᵃ", Some(("", ".283ᵃ"))),
            ("0.1 - 0.4", None),
            ("ذكر", None),
            ("-", None),
        ] {
            assert_eq!(cut(text), expected, "{text}");
        }
    }

    #[test]
    fn two_short_names_and_their_arrow_keep_to_one_line() {
        let name = "EASE \u{200f}←\u{200f} USE";
        let table = SimpleTable {
            headers: vec!["القيمة".into(); 10],
            rows: vec![std::iter::once(name.into())
                .chain(vec!["0.123".into(); 9])
                .collect()],
            ..Default::default()
        };
        let shape = shape(&table, 10.0, true);
        let needed = width(&plain(name), true) * shape.size * 20.0;
        assert!(shape.widths[0] - 2.0 * SIDE >= needed, "{shape:?}");
    }

    #[test]
    fn the_english_name_of_a_heading_stands_alone() {
        for (text, name, term) in [
            ("القيمة الاحتمالية (Sig.)", "القيمة الاحتمالية", Some("Sig.")),
            ("درجات الحرية 1 (df1)", "درجات الحرية\u{a0}1", Some("df1")),
            ("الأول (العدد)", "الأول (العدد)", None),
            ("Levene (W)", "Levene (W)", None),
        ] {
            assert_eq!(term_of(text), (name.to_string(), term.map(String::from)));
        }
    }

    #[test]
    fn a_bracket_of_numbers_has_a_latin_comma_and_is_one_piece() {
        let parts = pieces("موجبة (B = 0.480، p < .001)، ثم");
        assert_eq!(parts[1].0.replace('\u{a0}', " "), "(B = 0.480, p < .001)");
        assert!(parts[2].0.starts_with('،'));
        let (names, other) = (pieces("(أ، ب = 1)"), pieces("(3، 4)"));
        let has = |p: &[(String, bool)]| p.iter().any(|p| p.0.contains('،'));
        assert!(has(&names) && has(&other));
    }

    fn table(headers: &[&str], rows: &[&[&str]]) -> SimpleTable {
        let own = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        SimpleTable {
            own: true,
            title: String::new(),
            headers: own(headers),
            heads: vec![],
            term: None,
            rows: rows.iter().map(|r| own(r)).collect(),
            ..Default::default()
        }
    }

    #[test]
    fn decimal_points_stand_under_one_another() {
        let t = table(
            &["", "F"],
            &[&["a", "13.338"], &["b", "120"], &["c", "< .05"]],
        );
        let s = shape(&t, 10.0, true);
        let end = |text: &str| {
            s.after_number(0, 1, text, true).unwrap() + width(cut(text).unwrap().1, true) * 200.0
        };
        assert!((end("13.338") - end("120")).abs() < 0.01);
        assert!((end("13.338") - end("< .05")).abs() < 0.01);
        assert_eq!(s.after_number(0, 1, "ذكر", true), None);
        assert_eq!(s.after_number(0, 0, "12", true), None);
    }

    #[test]
    fn a_statistic_in_an_arabic_cell_has_room_for_its_number() {
        let long = "الفرض الرابع: تؤثر القيادة التحويلية والرضا الوظيفي والالتزام في الأداء";
        let test = "تحليل الوساطة بالانحدار الخطي، مع فترات ثقة بإعادة المعاينة";
        let result = "القيادة التحويلية: B = 0.051, t(219) = 0.817, p = .415";
        let t = table(
            &["الفرض", "الاختبار", "النتيجة", "القرار"],
            &[&[long, test, result, "مدعوم جزئيًا (2 من 3)"]],
        );
        let s = shape(&t, 10.0, true);
        let room = |c: usize| (s.widths[c] - 2.0 * SIDE) / (s.size * 20.0);
        assert!(room(2) >= width("t(219) = 0.817,", true), "{s:?}");
        // The short decision may take two lines; the English name of a row does not.
        let t = table(&["", "ب"], &[&["الثابت (Constant)", "2.098"]]);
        let s = shape(&t, 10.0, true);
        assert!(s.widths[0] - 2.0 * SIDE >= width("الثابت (Constant)", true) * s.size * 20.0);
    }

    #[test]
    fn numbers_stay_whole_beside_long_headings_and_names_get_the_spare_room() {
        let room = |s: &Shape, c: usize| (s.widths[c] - 2.0 * SIDE) / (s.size * 20.0);
        let mut heads = vec![""];
        heads.extend(["الاستقلالية_الوظيفية"; 12]);
        let mut row = vec!["الاستقلالية_الوظيفية"];
        row.extend(["-0.876"; 12]);
        let full = shape(&table(&heads, &[&row]), 10.0, true);
        assert!((full.widths.iter().sum::<f64>() - PAGE).abs() < 1.0);
        assert!(
            (1..13).all(|c| room(&full, c) >= width("-0.876", true)),
            "{full:?}"
        );

        // Six columns of numbers under short headings, and a name of some words.
        let name = "الدعم التنظيمي المدرك من الإدارة العليا";
        let mut row = vec![name];
        row.extend(["0.876"; 6]);
        let heads = ["", "أ", "ب", "ج", "د", "ه", "و"];
        let names = shape(&table(&heads, &[&row]), 10.0, true);
        assert!(room(&names, 0) >= width(name, true), "{names:?}");
    }

    #[test]
    fn long_text_gets_the_room_that_short_text_does_not_need() {
        let long =
            "يوجد أثر ذو دلالة إحصائية للقيادة التحويلية في الأداء الوظيفي لدى العاملين في المستشفى";
        let list =
            "القيادة التحويلية والأداء الوظيفي: r = 0.343\nالرضا الوظيفي والأداء الوظيفي: r = 0.511";
        let s = shape(
            &table(
                &["الفرضية", "الاختبار", "النتيجة", "القرار"],
                &[
                    &[long, "ارتباط بيرسون", list, "تأكد"],
                    &[long, "الانحدار الخطي المتعدد", list, "تأكد جزئيًا"],
                ],
            ),
            10.0,
            true,
        );
        assert!((s.widths.iter().sum::<f64>() - PAGE).abs() < 1.0);
        assert!(
            s.widths[0] > s.widths[1] && s.widths[2] > s.widths[1] * 1.3,
            "{s:?}"
        );
        assert!(s.widths[3] < s.widths[1], "{s:?}");
    }

    #[test]
    fn a_long_name_beside_many_numbers_takes_the_room_of_the_headings_first() {
        let heads = [
            "",
            "المعامل",
            "الخطأ المعياري",
            "المعامل المعياري",
            "قيمة ت",
            "الاحتمالية",
            "التباين المشترك",
            "الارتباط الجزئي",
            "تضخم التباين",
            "الحد الأدنى",
        ];
        let name = "القيادة التحويلية في المؤسسة";
        let mut row = vec![name];
        row.extend(["0.343"; 9]);
        let s = shape(&table(&heads, &[&row]), 10.0, true);
        let room = (s.widths[0] - 2.0 * SIDE) / (s.size * 20.0);
        assert!((s.widths.iter().sum::<f64>() - PAGE).abs() < 1.0);
        assert!(room * 2.0 >= width(name, true), "{s:?}");
    }

    #[test]
    fn columns_fill_the_page_and_a_full_table_gets_smaller_letters() {
        let few = shape(&table(&["", "N"], &[&["a", "1"]]), 10.0, true);
        assert!((few.widths.iter().sum::<f64>() - PAGE).abs() < 1.0);
        assert_eq!(few.size, 10.0);
        let row = ["12345.678"; 14];
        let many = shape(&table(&row, &[&row]), 10.0, true);
        assert!(many.size < 10.0 && many.size >= SMALLEST);
        assert!((many.widths.iter().sum::<f64>() - PAGE).abs() < 1.0);
    }

    /// The correlations as SPSS writes them: three rows for each name.
    fn correlations(names: &[String]) -> SimpleTable {
        let mut rows = Vec::new();
        for (r, name) in names.iter().enumerate() {
            let row = |first: String, cell: &dyn Fn(usize) -> String| -> Vec<String> {
                std::iter::once(first)
                    .chain((0..names.len()).map(cell))
                    .collect()
            };
            rows.push(row(
                format!("{name}: Pearson Correlation"),
                &|c| match c == r {
                    true => "1".into(),
                    false => format!("-0.{}", 100 + r * 40 + c),
                },
            ));
            rows.push(row("Sig. (2-tailed)".into(), &|c| match c == r {
                true => String::new(),
                false => "< .001".into(),
            }));
            rows.push(row("N".into(), &|_| "400".into()));
        }
        SimpleTable {
            title: "Correlations".into(),
            headers: std::iter::once(String::new())
                .chain(names.iter().cloned())
                .collect(),
            numbers: rows.iter().map(|r| vec![Some(1.0); r.len() - 1]).collect(),
            note: "Below.".into(),
            rows,
            ..table(&[], &[])
        }
    }

    #[test]
    fn a_table_wider_than_a_page_goes_on_in_parts_and_loses_nothing() {
        for name in [
            "Axis 1 item",
            "القيادة التحويلية فقرة",
            "Responsiveness_of_staff",
        ] {
            for (count, wide, size) in [
                (8, true, 10.0),
                (14, false, 12.0),
                (20, true, 16.0),
                (40, false, 10.0),
            ] {
                let names: Vec<_> = (0..count).map(|i| format!("{name} {i}")).collect();
                let whole = correlations(&names);
                let (parts, letters) = on_pages(&whole, size, wide, false);
                assert!(count < 14 || parts.len() > 1);
                // Every column once, in order, with its own cells beside the names of the rows.
                let heads: Vec<_> = parts.iter().flat_map(|p| p.headers[1..].to_vec()).collect();
                assert_eq!(heads, whole.headers[1..]);
                for (r, row) in whole.rows.iter().enumerate() {
                    let cells: Vec<_> =
                        parts.iter().flat_map(|p| p.rows[r][1..].to_vec()).collect();
                    assert_eq!(cells, row[1..]);
                    assert!(parts.iter().all(|p| p.rows[r][0] == row[0]));
                }
                let fewest = parts.iter().map(|p| p.headers.len()).min().unwrap();
                assert!(
                    parts.len() == 1 || fewest > 2,
                    "{name} {count}: a lonely column"
                );
                for part in &parts {
                    assert!(part
                        .numbers
                        .iter()
                        .all(|r| r.len() + 1 == part.headers.len()));
                    let s = shape(part, letters, wide);
                    assert!(
                        parts.len() == 1 || s.size == letters,
                        "one size of letters in all parts"
                    );
                    assert!((s.widths.iter().sum::<f64>() - PAGE).abs() < 1.0);
                    for row in std::iter::once(&part.headers).chain(&part.rows) {
                        for (c, cell) in row.iter().enumerate() {
                            let room = (s.widths[c] - 2.0 * SIDE) / (s.size * 20.0);
                            let is_number = cut(cell).is_some();
                            let least = match is_number {
                                true => width(cell, wide),
                                false => {
                                    cell.split(' ').map(|w| width(w, wide)).fold(0.0, f64::max)
                                }
                            };
                            assert!(room >= least, "{name} {count}: {cell} in {room}");
                        }
                    }
                }
                // Words under the table stand once, at its end.
                let notes: Vec<_> = parts.iter().map(|p| p.note.as_str()).collect();
                assert_eq!(notes.concat(), "Below.");
                assert_eq!(notes.last(), Some(&"Below."));
            }
        }
    }

    #[test]
    fn a_heading_over_columns_goes_on_two_lines_before_the_table_is_divided() {
        let group = |text: &str| Head {
            text: text.into(),
            parts: vec!["Lower".into(), "Upper".into()],
        };
        let one = |text: &str| Head {
            text: text.into(),
            parts: vec![],
        };
        // Six columns of short numbers under long headings.
        let heads = vec![
            one(""),
            one("Model 1: Standardised"),
            group("Model 1: 95% CI of the standardised value"),
            one("Model 2: Standardised"),
            group("Model 2: 95% CI of the standardised value"),
        ];
        let t = SimpleTable {
            headers: vec![String::new(); 7],
            heads,
            ..table(
                &[],
                &[
                    &["Ease", "0.626", "0.442", "0.772", "0.626", "0.442", "0.772"],
                    &["Use", "0.309", "0.079", "0.518", "0.309", "0.079", "0.518"],
                ],
            )
        };
        let t = SimpleTable {
            numbers: vec![vec![Some(1.0); 6]; 2],
            ..t
        };
        let (parts, size) = on_pages(&t, 10.0, true, false);
        assert_eq!(parts.len(), 1);
        let s = shape(&parts[0], size, true);
        assert!(s.size >= 8.0, "{}", s.size);
        assert!((s.widths.iter().sum::<f64>() - PAGE).abs() < 1.0);
        // Each half of the heading has its room, and so has every word under it.
        let em = s.size * 20.0;
        let over = s.widths[2] + s.widths[3] - 2.0 * SIDE;
        assert!(over >= on_two_lines("Model 1: 95% CI of the standardised value", true) * em);
        assert!(s.widths[1] - 2.0 * SIDE >= width("Standardised", true) * em);
    }

    #[test]
    fn letters_get_smaller_before_the_names_go_on_many_lines() {
        let name = "The service was explained to me clearly by the staff";
        let heads = [
            "",
            "Standardised",
            "Unstandardised",
            "Correlation",
            "Std. Deviation",
            "Mean",
            "Loading",
            "t",
            "Loading",
            "p",
        ];
        let row = [
            name, "0.626", "0.442", "0.772", "0.626", "3.442", "0.772", "2.11", "118", "0.012",
        ];
        let t = SimpleTable {
            numbers: vec![vec![Some(1.0); 9]],
            ..table(&heads, &[&row])
        };
        let s = shape(&t, 10.0, true);
        let lines = width(name, true) * s.size * 20.0 / (s.widths[0] - 2.0 * SIDE);
        assert!(lines <= 3.0, "{} {lines}", s.size);
    }

    #[test]
    fn the_last_part_is_no_lonely_column() {
        for count in 8..=60 {
            let names: Vec<String> = (1..=count)
                .map(|n| format!("Question number {n}"))
                .collect();
            let (parts, _) = on_pages(&correlations(&names), 10.0, true, false);
            let sizes: Vec<usize> = parts.iter().map(|p| p.headers.len() - 1).collect();
            assert_eq!(sizes.iter().sum::<usize>(), count);
            let (most, least) = (sizes.iter().max(), sizes.iter().min());
            assert!(most.unwrap() - least.unwrap() <= 1, "{count}: {sizes:?}");
        }
    }

    #[test]
    fn columns_under_one_heading_stay_together() {
        let names: Vec<_> = (0..9).map(|i| format!("Hospital_department_{i}")).collect();
        let mut heads = vec![Head {
            text: String::new(),
            parts: vec![],
        }];
        let mut headers = vec![String::new()];
        for name in &names {
            heads.push(Head {
                text: name.clone(),
                parts: vec!["count".into(), "%".into()],
            });
            headers.extend([format!("{name} (count)"), format!("{name} %")]);
        }
        let row: Vec<_> = (0..19).map(|c| format!("{c}.5")).collect();
        let whole = SimpleTable {
            heads,
            headers,
            rows: vec![row],
            ..table(&[], &[])
        };
        let (parts, _) = on_pages(&whole, 10.0, true, false);
        assert!(parts.len() > 1);
        for part in &parts {
            assert!(has_two_rows(part));
            assert!(
                part.heads[1..].iter().all(|h| h.parts == ["count", "%"]),
                "{:?}",
                part.heads
            );
        }
        // One heading over more than a page stands over each piece of itself.
        let parts: Vec<_> = (0..30).map(|i| format!("Department_{i}")).collect();
        let mut headers = vec![String::new()];
        headers.extend(parts.clone());
        let row = vec!["1.25".to_string(); 31];
        let heads = vec![
            Head {
                text: String::new(),
                parts: vec![],
            },
            Head {
                text: "Hospitals".into(),
                parts,
            },
        ];
        let (parts, _) = on_pages(
            &SimpleTable {
                heads,
                headers,
                rows: vec![row],
                ..table(&[], &[])
            },
            10.0,
            true,
            false,
        );
        assert!(parts.len() > 1);
        assert!(parts
            .iter()
            .all(|p| has_two_rows(p) && p.heads.len() == 2 && p.heads[1].text == "Hospitals"));
    }

    #[test]
    fn a_table_that_a_page_holds_stays_whole() {
        let words = table(&["a", "b", "c"], &[&["one", "two", "https://example.org/a-very-long-address/that-no-column-can-hold/without-a-cut-in-the-middle-of-it"]]);
        let numbers = table(&["", "Mean", "SD", "N"], &[&["Trust", "3.2", "0.9", "400"]]);
        for t in [words, numbers] {
            let (parts, size) = on_pages(&t, 10.0, true, false);
            assert_eq!((parts.len(), size), (1, 10.0));
            assert_eq!(parts[0].rows, t.rows);
        }
    }

    #[test]
    fn a_further_part_says_that_it_goes_on() {
        assert_eq!(
            continued("Table 3\nCorrelations", false),
            "Table 3 (continued)\nCorrelations"
        );
        assert_eq!(continued("Correlations", false), "Correlations (continued)");
        assert_eq!(
            continued("جدول (3): الارتباط", true),
            "تابع جدول (3): الارتباط"
        );
        assert_eq!(continued("الارتباط", true), "تابع: الارتباط");
        assert_eq!(continued("", true), "");
    }

    #[test]
    fn a_name_stays_on_the_page_of_its_other_rows() {
        let names: Vec<_> = (0..2).map(|i| format!("Axis {i}")).collect();
        assert_eq!(
            goes_on(&correlations(&names)),
            [false, true, true, false, true, true]
        );
        // Rows that all have names of their own go to the page where they fit, and so does a long list.
        assert_eq!(
            goes_on(&table(&["", "N"], &[&["a", "1"], &["b", "2"]])),
            [false, false]
        );
        let mut long = vec![["Trust: all", "1"]];
        long.extend([["more", "1"]; 9]);
        let long: Vec<&[&str]> = long.iter().map(|r| r.as_slice()).collect();
        assert!(!goes_on(&table(&["", "N"], &long)).contains(&true));
        // What people said is no group of numbers.
        let said = "It helped me to follow the course from home";
        let talks = table(
            &["", "Said"],
            &[&["Interview 1: Ali", said], &["again", "Yes"]],
        );
        assert!(!goes_on(&talks).contains(&true));
    }

    #[test]
    fn an_english_name_in_brackets_is_not_cut_at_the_end_of_a_line() {
        let row = "القيمة الاحتمالية (Sig. 2-tailed)";
        let mut made = shape(&table(&["", "أ"], &[&[row, "0.1"]]), 9.0, true);
        assert_eq!(made.row_name(row), row);
        made.widths[0] = 1756.0;
        assert_eq!(made.row_name(row), "القيمة الاحتمالية\n(Sig. 2-tailed)");
        assert_eq!(made.row_name("العدد (N)"), "العدد (N)");
        // Where even the bracket is too long for a line, it goes on as before.
        made.widths[0] = 900.0;
        assert_eq!(made.row_name(row), row);
    }

    #[test]
    fn a_row_that_only_counts_ends_where_the_numbers_over_it_end() {
        let t = table(
            &["", "a", "b"],
            &[
                &["a: r", "0.423", "0.555"],
                &["Sig.", "< .001", ".002"],
                &["b: r", "0.000062", "0.101"],
                &["N", "400", "1,250"],
            ],
        );
        let s = shape(&t, 10.0, true);
        for c in [1, 2] {
            let after = |r: usize| s.after_number(r, c, &t.rows[r][c], true).unwrap();
            assert!((after(3) - after(0)).abs() < 0.01);
        }
        // Whole numbers among decimals keep their place under the points.
        let t = table(
            &["", "Percent", "Cumulative Percent"],
            &[
                &["a", "30.5", "30.5"],
                &["b", "69.5", "100"],
                &["Total", "100", "100"],
            ],
        );
        assert!(!only_counts(&t).contains(&true));
        let s = shape(&t, 10.0, true);
        assert_eq!(
            s.after_number(1, 2, "100", true),
            s.after_number(2, 2, "100", true)
        );
        // In a further part with a single column, too.
        let one = table(
            &["", "a"],
            &[&["a: r", "0.42"], &["Sig.", ""], &["N", "400"]],
        );
        assert_eq!(only_counts(&one), [false, false, true]);
    }
}
