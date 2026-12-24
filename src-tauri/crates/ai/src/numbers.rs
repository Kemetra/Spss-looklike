//! Marks numbers in the AI's text that are not in the result it was given.

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Segment {
    pub text: String,
    /// A number that is not in the result, so the person must check it.
    pub unverified: bool,
}

struct Found {
    start: usize,
    end: usize,
    /// "1,234" may be a thousand or a decimal, so a number can have two readings.
    readings: Vec<(f64, i32)>,
    percent: bool,
}

/// Arabic-Indic and Persian digits and separators, as their plain equivalents.
fn plain(c: char) -> char {
    match c {
        '٠'..='٩' => char::from(b'0' + (c as u32 - '٠' as u32) as u8),
        '۰'..='۹' => char::from(b'0' + (c as u32 - '۰' as u32) as u8),
        '٫' => '.',
        '٬' => ',',
        '٪' => '%',
        _ => c,
    }
}

fn find(text: &str) -> Vec<Found> {
    let chars: Vec<(usize, char)> = text.char_indices().map(|(i, c)| (i, plain(c))).collect();
    let digit = |i: usize| chars.get(i).is_some_and(|(_, c)| c.is_ascii_digit());
    let mut found = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let starts = digit(i) || (chars[i].1 == '.' && digit(i + 1) && (i == 0 || !digit(i - 1)));
        if !starts {
            i += 1;
            continue;
        }
        let first = i;
        while digit(i) || (matches!(chars.get(i), Some((_, '.' | ','))) && digit(i + 1)) {
            i += 1;
        }
        // The 2 of "R2" and the 1 of "V1" are names, not results.
        if first > 0 && chars[first - 1].1.is_ascii_alphabetic() {
            continue;
        }
        let token: String = chars[first..i].iter().map(|(_, c)| c).collect();
        let mut after = i;
        while matches!(chars.get(after), Some((_, ' ' | '\u{a0}'))) {
            after += 1;
        }
        found.push(Found {
            start: chars[first].0,
            end: chars.get(i).map_or(text.len(), |(at, _)| *at),
            readings: readings(&token),
            percent: matches!(chars.get(after), Some((_, '%'))),
        });
    }
    found
}

fn readings(token: &str) -> Vec<(f64, i32)> {
    let read = |s: String| {
        let decimals = s.split_once('.').map_or(0, |(_, d)| d.len() as i32);
        s.parse::<f64>().ok().map(|v| (v, decimals))
    };
    let mut all: Vec<_> = read(token.replace(',', "")).into_iter().collect();
    if token.matches(',').count() == 1 && !token.contains('.') {
        all.extend(read(token.replace(',', ".")));
    }
    all
}

/// Signs are ignored, because "lower by 2.1" is a right way to write -2.1.
pub fn check(text: &str, source: &str) -> Vec<Segment> {
    // The confidence level and the usual threshold are conventions, not results.
    let mut known = vec![95.0, 0.05];
    known.extend(
        find(source)
            .iter()
            .flat_map(|f| f.readings.iter().map(|r| r.0)),
    );
    let matches = |f: &Found| {
        f.readings.iter().any(|&(value, decimals)| {
            let half = 0.5 * 10f64.powi(-decimals) + 1e-9;
            known.iter().any(|k| {
                (k - value).abs() <= half || (f.percent && (k * 100.0 - value).abs() <= half)
            })
        })
    };
    let mut segments = Vec::new();
    let mut push = |text: &str, unverified| {
        if !text.is_empty() {
            segments.push(Segment {
                text: text.to_string(),
                unverified,
            });
        }
    };
    let mut at = 0;
    for f in find(text).iter().filter(|f| !matches(f)) {
        push(&text[at..f.start], false);
        push(&text[f.start..f.end], true);
        at = f.end;
    }
    push(&text[at..], false);
    segments
}

#[cfg(test)]
mod tests {
    use super::check;

    fn flagged(text: &str, source: &str) -> Vec<String> {
        check(text, source)
            .into_iter()
            .filter(|s| s.unverified)
            .map(|s| s.text)
            .collect()
    }

    #[test]
    fn accepts_numbers_of_the_result_however_they_are_written() {
        let source = "t 2.134 | p < .001 | diff -4.27 | n 1234 | share 0.256";
        for text in [
            "t = 2.13, p < 0.001",
            "ت = ٢٫١٣ وعدد الأفراد ١٬٢٣٤",
            "lower by 4.3 for 1,234 people",
            "وبلغت ٢٥٫٦٪ عند مستوى 0.05",
            "95% CI, R2, 25.6 %",
        ] {
            assert_eq!(flagged(text, source), Vec::<String>::new(), "{text}");
        }
    }

    #[test]
    fn marks_invented_numbers_and_keeps_the_text_whole() {
        let text = "الفرق ٣٫٩ ثم 2.13، والقيمة 0.72.";
        assert_eq!(flagged(text, "2.134"), ["٣٫٩", "0.72"]);
        let whole: String = check(text, "2.134").into_iter().map(|s| s.text).collect();
        assert_eq!(whole, text);
    }

    #[test]
    fn more_digits_than_the_result_has_are_marked() {
        assert_eq!(flagged("2.1387", "2.13"), ["2.1387"]);
    }

    #[test]
    fn a_letter_stuck_to_an_arabic_number_does_not_hide_it() {
        assert_eq!(flagged("و15 طالب", "20"), ["15"]);
    }
}
