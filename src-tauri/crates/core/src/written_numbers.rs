//! Numbers as people and spreadsheets write them. "," and "." may each stand before the decimals or
//! between the thousands: a file whose columns are separated by ";" comes from settings that write
//! 1.200,50 (most of Europe) or 1,200.50 (Egypt). Most cells show which one it is. A cell such as
//! "1,200" does not, so it is read with the help of the cells around it.

use serde::Serialize;

/// Units that people write beside a number, the ways to write one unit together.
const UNITS: [&[&str]; 17] = [
    &[
        "سنة",
        "سنه",
        "سنوات",
        "سنين",
        "عام",
        "عاما",
        "عامًا",
        "أعوام",
        "اعوام",
        "year",
        "years",
        "yr",
        "yrs",
        "y",
    ],
    &[
        "شهر",
        "شهرا",
        "شهرًا",
        "شهور",
        "أشهر",
        "اشهر",
        "month",
        "months",
    ],
    &["أسبوع", "اسبوع", "أسابيع", "اسابيع", "week", "weeks"],
    &["يوم", "يوما", "يومًا", "أيام", "ايام", "day", "days"],
    &["ساعة", "ساعه", "ساعات", "hour", "hours", "hr", "hrs"],
    &[
        "دقيقة",
        "دقيقه",
        "دقائق",
        "minute",
        "minutes",
        "min",
        "mins",
    ],
    &["كجم", "كيلو", "كيلوجرام", "كغ", "kg", "kgs"],
    &["سم", "سنتيمتر", "cm"],
    &["%", "٪", "في المئة", "بالمئة", "في المائة", "بالمائة"],
    &["جنيه", "جنيها", "جنيهًا", "ج.م", "egp"],
    &["ريال", "ريالا", "sar"],
    &["درهم", "درهما", "aed"],
    &["دينار", "دينارا", "kwd", "jod"],
    &["دولار", "دولارا", "$", "usd"],
    &["درجة", "درجه", "درجات", "point", "points"],
    &["مرة", "مره", "مرات", "time", "times"],
    &["طالب", "طلاب", "student", "students"],
];

/// "35 years": the number and which unit stands beside it. More words, as in "under 35 years", say
/// something else than the number.
pub(crate) fn with_unit(cell: &str) -> Option<(f64, usize)> {
    let text = cell.trim().to_lowercase();
    UNITS.iter().enumerate().find_map(|(unit, ways)| {
        ways.iter().find_map(|way| {
            let number = text.strip_suffix(way).or_else(|| text.strip_prefix(way))?;
            Some((alone(number.trim())?, unit))
        })
    })
}

/// How a number was read although it could also have been another one.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DoubtfulNumber {
    pub text: String,
    pub value: f64,
}

/// What a cell says about its own marks.
#[derive(Clone, Copy, PartialEq)]
enum Marks {
    /// No mark at all.
    None,
    /// This one stands before the decimals.
    Decimal(char),
    /// This one stands between the thousands, and there are no decimals.
    Thousands(char),
    /// One mark before exactly three digits, as in "1,200".
    Either(char),
}

/// "1", "200", "300": groups of three after a first one that is not empty and not a zero.
fn grouped(whole: &str, mark: char) -> bool {
    let mut groups = whole.trim_start_matches(['+', '-']).split(mark);
    let digits = |g: &str| g.bytes().all(|b| b.is_ascii_digit());
    groups
        .next()
        .is_some_and(|g| (1..=3).contains(&g.len()) && digits(g) && !g.starts_with('0'))
        && groups.all(|g| g.len() == 3 && digits(g))
}

/// The cell in plain digits, with what its marks say. `None` when it is not a number.
/// `arabic`: the comma of an Arabic keyboard counts as one too.
fn read(cell: &str, arabic: bool) -> Option<(String, Marks)> {
    // Most cells of a questionnaire are digits and nothing else.
    if !cell.is_empty() && cell.bytes().all(|b| b.is_ascii_digit()) {
        return Some((cell.to_string(), Marks::None));
    }
    let mut text: String = cell
        .chars()
        .filter(|c| *c != '٬')
        .map(|c| match c {
            '٠'..='٩' => char::from(b'0' + (c as u32 - '٠' as u32) as u8),
            '۰'..='۹' => char::from(b'0' + (c as u32 - '۰' as u32) as u8),
            '\u{a0}' | '\u{2009}' | '\u{202f}' | '’' => '\'',
            '−' => '-',
            '،' if arabic => ',',
            other => other,
        })
        .collect();
    // `parse` alone would also accept words such as "inf" and "nan".
    if !text.starts_with(|c: char| c.is_ascii_digit() || "+-.,٫".contains(c))
        || !text.ends_with(|c: char| c.is_ascii_digit() || ".,٫".contains(c))
    {
        return None;
    }
    // Spaces that do not break a line and apostrophes only ever stand between thousands.
    if text.contains('\'') {
        let whole = text.split(['.', ',', '٫']).next().unwrap_or_default();
        if !grouped(whole, '\'') {
            return None;
        }
        text = text.replace('\'', "");
    }
    if text.contains('٫') {
        return Some((text.replace('٫', "."), Marks::Decimal('.')));
    }
    let count = |mark| text.matches(mark).count();
    let marks = match (count(','), count('.')) {
        (0, 0) => Marks::None,
        (0, many) | (many, 0) => {
            let mark = if count(',') > 0 { ',' } else { '.' };
            if many > 1 {
                if !grouped(&text, mark) {
                    return None;
                }
                Marks::Thousands(mark)
            } else if grouped(&text, mark) {
                Marks::Either(mark)
            } else {
                Marks::Decimal(mark)
            }
        }
        _ => {
            let at = text.rfind([',', '.'])?;
            let mark = char::from(text.as_bytes()[at]);
            let other = if mark == ',' { '.' } else { ',' };
            if count(mark) > 1 || !grouped(&text[..at], other) {
                return None;
            }
            Marks::Decimal(mark)
        }
    };
    Some((text, marks))
}

fn value(text: &str, marks: Marks, either_is_decimal: bool) -> Option<f64> {
    let finite = |v: &f64| v.is_finite();
    let decimal = match marks {
        Marks::None => return text.parse().ok().filter(finite),
        Marks::Decimal(mark) => mark,
        Marks::Either(mark) if either_is_decimal => mark,
        Marks::Thousands(mark) | Marks::Either(mark) => other(mark),
    };
    let plain = text.replace(other(decimal), "").replace(decimal, ".");
    plain.parse().ok().filter(finite)
}

fn other(mark: char) -> char {
    if mark == ',' {
        '.'
    } else {
        ','
    }
}

/// A number whose cell is looked at by itself, before anybody said what a comma means in its file.
pub(crate) fn alone(cell: &str) -> Option<f64> {
    let (text, marks) = read(cell, false).filter(|(_, m)| *m != Marks::Decimal(','))?;
    value(&text, marks, marks != Marks::Either(','))
}

/// Whether a whole number is so long that a number in a calculation cannot hold its last digits, such as
/// that of a bank card. Two people would then have the same number, so it has to stay as it is written.
pub(crate) fn loses_digits(cell: &str) -> bool {
    const ALWAYS_EXACT: usize = 15;
    if cell.len() <= ALWAYS_EXACT {
        return false;
    }
    let Some((text, Marks::None)) = read(cell, false) else {
        return false;
    };
    let digits = text.trim_start_matches('0');
    let whole = digits.bytes().all(|b| b.is_ascii_digit());
    whole && value(digits, Marks::None, false).is_some_and(|n| format!("{n}") != digits)
}

/// Whether the cell shows by itself that its comma stands before decimals. `None` when it is not a
/// number, whatever a comma means.
pub(crate) fn shows_decimal_comma(cell: &str) -> Option<bool> {
    read(cell, true).map(|(_, marks)| marks == Marks::Decimal(','))
}

/// Which marks stand before decimals, in the cells that show it by themselves.
#[derive(Clone, Copy, Default)]
pub(crate) struct Seen {
    comma: bool,
    point: bool,
}

impl Seen {
    fn add(&mut self, marks: Marks) {
        match marks {
            Marks::Decimal(',') | Marks::Thousands('.') => self.comma = true,
            Marks::Decimal(_) | Marks::Thousands(_) => self.point = true,
            Marks::None | Marks::Either(_) => {}
        }
    }

    /// The mark before the decimals, when all cells agree on it.
    fn mark(self) -> Option<char> {
        match (self.comma, self.point) {
            (true, false) => Some(','),
            (false, true) => Some('.'),
            _ => None,
        }
    }
}

/// What is known about the commas of a file before its numbers are read. In a file where neither is
/// true a comma never stands before decimals, because "1,3" may also be two answers of one person.
#[derive(Clone, Copy, Default, PartialEq)]
pub(crate) struct Commas {
    /// ";" separates the columns, so both marks may stand before decimals.
    pub semicolons: bool,
    /// The person said that 60,5 is sixty and a half here.
    pub agreed: bool,
}

/// How the numbers of one file are written.
#[derive(Clone, Copy)]
pub(crate) struct Writing {
    commas: Commas,
    seen: Seen,
}

impl Writing {
    /// `columns` are the filled cells of each column.
    pub(crate) fn of<'a>(commas: Commas, columns: impl Iterator<Item = Vec<&'a str>>) -> Self {
        let mut seen = Seen::default();
        // In other files one column says nothing about another, so there is nothing to look for.
        for cells in columns.take_while(|_| commas.semicolons) {
            // Columns of words may hold dates, versions and other things with marks.
            let Some(marks) = cells
                .iter()
                .map(|c| read(c, commas.agreed).map(|(_, m)| m))
                .collect::<Option<Vec<_>>>()
            else {
                continue;
            };
            marks.into_iter().for_each(|m| seen.add(m));
        }
        Self { commas, seen }
    }

    /// The numbers of a column, and the first one that could have been read in another way.
    pub(crate) fn numbers(&self, cells: &[String]) -> (Vec<Option<f64>>, Option<DoubtfulNumber>) {
        let Commas { semicolons, agreed } = self.commas;
        let read: Vec<Option<(String, Marks)>> = cells
            .iter()
            .map(|c| {
                let known = |m| semicolons || agreed || m != Marks::Decimal(',');
                read(c, agreed).filter(|(_, m)| known(*m))
            })
            .collect();
        let mut own = Seen::default();
        read.iter().flatten().for_each(|(_, m)| own.add(*m));
        let (comma, comma_sure) = self.either_is_decimal(',', &read, own);
        let (point, point_sure) = self.either_is_decimal('.', &read, own);
        let mut doubtful = None;
        let numbers = read
            .iter()
            .zip(cells)
            .map(|(r, cell)| {
                let (text, marks) = r.as_ref()?;
                let is_comma = *marks == Marks::Either(',');
                let number = value(text, *marks, if is_comma { comma } else { point })?;
                let sure = if is_comma { comma_sure } else { point_sure };
                if !sure && matches!(marks, Marks::Either(_)) && doubtful.is_none() {
                    doubtful = Some(DoubtfulNumber {
                        text: cell.clone(),
                        value: number,
                    });
                }
                Some(number)
            })
            .collect();
        (numbers, doubtful)
    }

    /// Whether `mark` in cells such as "1,200" stands before decimals, and whether that is sure.
    fn either_is_decimal(
        &self,
        mark: char,
        read: &[Option<(String, Marks)>],
        own: Seen,
    ) -> (bool, bool) {
        if let Some(decimal) = own.mark() {
            return (decimal == mark, true);
        }
        // Files with "," between the columns are written with a point before the decimals.
        if !self.commas.semicolons {
            return (mark == '.', mark == '.');
        }
        let near = nearer_as_decimal(mark, read);
        match (self.seen.mark(), near) {
            (Some(decimal), near) => (decimal == mark, near.is_none_or(|n| n == (decimal == mark))),
            (None, Some(near)) => (near, false),
            (None, None) => (true, false),
        }
    }
}

/// Beside numbers without a mark, one of the two readings of "1,200" usually stands out: 1200 fits
/// among 950 and 640, and 1.2 among 1 and 3. `None` when the column has nothing to compare with.
fn nearer_as_decimal(mark: char, read: &[Option<(String, Marks)>]) -> Option<bool> {
    let middle = |wanted: Marks| {
        let mut sizes: Vec<f64> = read
            .iter()
            .flatten()
            .filter(|(_, m)| *m == wanted)
            .filter_map(|(text, m)| value(text, *m, true))
            .map(f64::abs)
            .filter(|v| *v > 0.0)
            .collect();
        sizes.sort_by(f64::total_cmp);
        sizes.get(sizes.len() / 2).copied()
    };
    let plain = middle(Marks::None)?;
    let marked = middle(Marks::Either(mark))?;
    // The place halfway between a number and a thousand times that number.
    Some(plain < marked * 1000f64.sqrt())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn column(semicolons: bool, cells: &[&str], others: &[&[&str]]) -> (Vec<f64>, Option<String>) {
        let all = std::iter::once(cells).chain(others.iter().copied());
        let commas = Commas {
            semicolons,
            agreed: false,
        };
        let writing = Writing::of(commas, all.map(<[&str]>::to_vec));
        let cells: Vec<String> = cells.iter().map(|c| c.to_string()).collect();
        let (numbers, doubtful) = writing.numbers(&cells);
        let numbers = numbers.into_iter().map(|n| n.unwrap_or(f64::NAN)).collect();
        (numbers, doubtful.map(|d| d.text))
    }

    #[test]
    fn a_whole_number_that_would_change_is_found() {
        for changed in [
            "290010101000000001",
            "٢٩٠٠١٠١٠١٠٠٠٠٠٠٠٠١",
            "0004111111111111111119",
        ] {
            assert!(loses_digits(changed), "{changed}");
        }
        for same in [
            "29001010100013",
            "9007199254740991",
            "100000000000000000000",
            "0000000000000000",
            "123456.123456789012345",
            "0.12345678901234567",
            "IDENTITY 12345678901234567",
            "",
        ] {
            assert!(!loses_digits(same), "{same}");
        }
    }

    #[test]
    fn a_cell_that_shows_its_marks_is_read_as_it_shows() {
        for semicolons in [true, false] {
            let read = |cell| column(semicolons, &[cell], &[]).0[0];
            assert_eq!(read("1,200.50"), 1200.5);
            assert_eq!(read("1.200,50").is_nan(), !semicolons);
            assert_eq!(read("1,200,300"), 1_200_300.0);
            assert_eq!(read("-3.25"), -3.25);
            assert_eq!(read("١٢٫٥"), 12.5);
            assert_eq!(read("١٬٢٠٠"), 1200.0);
            assert_eq!(read("1\u{202f}200"), 1200.0);
            assert_eq!(read("1'200.5"), 1200.5);
            assert_eq!(read("2e3"), 2000.0);
            assert_eq!(read("−4"), -4.0);
            for cell in [
                "1,2,3",
                "12.05.2020",
                "1.2.3",
                "inf",
                "nan",
                "5 kg",
                "-",
                ",",
                "1,20.5",
            ] {
                assert!(read(cell).is_nan(), "{cell}");
            }
        }
        assert_eq!(
            column(true, &["3,5", ",5", "0,125", "1234,567"], &[]).0,
            [3.5, 0.5, 0.125, 1234.567]
        );
        // In a file with "," between the columns this may be two answers of one person.
        assert!(column(false, &["1,3"], &[]).0[0].is_nan());
    }

    #[test]
    fn thousands_are_told_from_decimals_by_the_numbers_around_them() {
        let incomes = ["950", "1,200", "875", "2,300"];
        assert_eq!(
            column(true, &incomes, &[]),
            (vec![950.0, 1200.0, 875.0, 2300.0], Some("1,200".into()))
        );
        assert_eq!(
            column(true, &["950", "1.200", "875"], &[]).0,
            [950.0, 1200.0, 875.0]
        );
        assert_eq!(
            column(false, &incomes, &[]),
            (vec![950.0, 1200.0, 875.0, 2300.0], Some("1,200".into()))
        );
        // The mean of three answers, rounded to three decimals.
        assert_eq!(
            column(true, &["3", "3,333", "3,667", "4"], &[]).0,
            [3.0, 3.333, 3.667, 4.0]
        );
        // Nothing to compare with: as the settings of such a file write it, and the person is told.
        assert_eq!(
            column(true, &["1,200", "2,300"], &[]),
            (vec![1.2, 2.3], Some("1,200".into()))
        );
    }

    #[test]
    fn another_cell_or_column_shows_what_the_marks_mean() {
        assert_eq!(
            column(true, &["1,200", "2,300.5"], &[]),
            (vec![1200.0, 2300.5], None)
        );
        assert_eq!(
            column(true, &["1.200", "3,5"], &[]),
            (vec![1200.0, 3.5], None)
        );
        assert_eq!(
            column(true, &["1,200", "2,300"], &[&["3.5", "4.25"]]),
            (vec![1200.0, 2300.0], None)
        );
        assert_eq!(
            column(true, &["1.200", "2.300"], &[&["3,5", "4,25"]]),
            (vec![1200.0, 2300.0], None)
        );
        assert_eq!(
            column(true, &["1,200", "2,300"], &[&["3,5", "4,25"]]),
            (vec![1.2, 2.3], None)
        );
        // Dates in a column of words say nothing about numbers.
        assert_eq!(
            column(true, &["1,200", "2,300"], &[&["3.5", "May"]]).0,
            [1.2, 2.3]
        );
        // Both kinds typed by hand: each cell as it shows.
        assert_eq!(column(true, &["3.5", "4,5"], &[]).0, [3.5, 4.5]);
    }

    #[test]
    fn a_comma_is_the_point_once_the_person_says_so() {
        let agreed = Commas {
            semicolons: false,
            agreed: true,
        };
        let read = |cells: &[&str]| {
            let cells: Vec<String> = cells.iter().map(|c| c.to_string()).collect();
            let (numbers, doubtful) = Writing::of(agreed, std::iter::empty()).numbers(&cells);
            (numbers, doubtful.map(|d| d.text))
        };
        assert_eq!(
            read(&["60,5", "71،25", "3,125"]).0,
            [Some(60.5), Some(71.25), Some(3.125)]
        );
        // No cell of this column shows a decimal, so its commas part the thousands, and that is said.
        assert_eq!(
            read(&["1,234", "950"]),
            (vec![Some(1234.0), Some(950.0)], Some("1,234".into()))
        );
        assert_eq!(read(&["1,2,3"]).0, [None]);
        assert_eq!(alone("60,5"), None);
        assert_eq!(alone("1,234"), Some(1234.0));
        assert_eq!(shows_decimal_comma("60,5"), Some(true));
        assert_eq!(shows_decimal_comma("1,234"), Some(false));
        assert_eq!(shows_decimal_comma("60,5 kg"), None);
    }
}
