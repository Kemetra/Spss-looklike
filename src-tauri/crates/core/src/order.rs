//! The order that answers in words have by themselves: "less than 30" before "50 or more", a bachelor's
//! degree before a master's, "never" before "always". Where the answers say no order, the alphabet stands.
//!
//! The order decides the number of every answer, so it is part of how a file is read (`Reading`). What is
//! known here must stay as it is for saved work: a change of the order of answers that already have one
//! needs a new number beside `LATEST`.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::LazyLock;

/// The way of ordering that new files get. 0 is the alphabet, as every earlier version did it.
/// 2 also knows six and seven answers about satisfaction.
pub const LATEST: u8 = 2;
/// A column with more different answers holds names or free text.
const MOST: usize = 30;

/// The answers from the first to the last, or `None` where the alphabet is all there is to go by.
pub(crate) fn in_order<'a>(answers: &BTreeSet<&'a str>, way: u8) -> Option<Vec<&'a str>> {
    if way == 0 || !(2..=MOST).contains(&answers.len()) {
        return None;
    }
    let known: Vec<(&str, Vec<Token>)> = answers.iter().map(|t| (*t, tokens(t))).collect();
    let (last, main): (Vec<_>, Vec<_>) = (known.into_iter()).partition(|(_, t)| rank_at_end(t) > 0);
    let words: Vec<&[Token]> = main.iter().map(|(_, t)| t.as_slice()).collect();
    let texts: Vec<&str> = main.iter().map(|(text, _)| *text).collect();
    let digits = words
        .iter()
        .any(|t| t.iter().any(|t| matches!(t, Token::Number(_))));
    // The numbers that a form wrote beside its answers say more than the words.
    let by_words = |now: bool| now.then(|| scale(&texts, way)).flatten();
    let keys = by_words(!digits)
        .or_else(|| bands(&words))
        .or_else(|| own_numbers(&words))
        .or_else(|| by_words(digits))
        .or_else(|| education(&words));
    let known = keys.is_some();
    let mut ordered: Vec<(Key, &str)> = match keys {
        Some(keys) => keys.into_iter().zip(texts).collect(),
        None => texts.into_iter().map(|t| ([0.0; 3], t)).collect(),
    };
    ordered.sort_by(|(a, one), (b, other)| {
        let keys = a.iter().zip(b).map(|(x, y)| x.total_cmp(y));
        keys.fold(std::cmp::Ordering::Equal, |so_far, next| so_far.then(next))
            .then_with(|| pieces(one).cmp(&pieces(other)))
            .then_with(|| one.cmp(other))
    });
    let mut last: Vec<(u8, &str)> = last
        .iter()
        .map(|(text, t)| (rank_at_end(t), *text))
        .collect();
    last.sort_unstable();
    let ordered: Vec<&str> = (ordered.into_iter().map(|(_, t)| t))
        .chain(last.into_iter().map(|(_, t)| t))
        .collect();
    (known || !ordered.iter().eq(answers.iter())).then_some(ordered)
}

/// The first way up to `way` that puts the answers of a column, by their codes, in the same order.
/// 0 when they have no order that the app knows.
pub(crate) fn first_way(labels: &BTreeMap<i64, String>, way: u8) -> u8 {
    let answers = labels.values().map(String::as_str).collect();
    let now = in_order(&answers, way);
    if now.is_none() {
        return 0;
    }
    (1..way)
        .find(|earlier| in_order(&answers, *earlier) == now)
        .unwrap_or(way)
}

/// The codes 1, 2, 3 of the answers of a column.
pub(crate) fn numbered(answers: &BTreeSet<&str>, way: u8) -> BTreeMap<String, i64> {
    let ordered = in_order(answers, way).unwrap_or_else(|| answers.iter().copied().collect());
    ordered.into_iter().map(str::to_string).zip(1..).collect()
}

type Key = [f64; 3];

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Number(f64),
    Word(String),
    Sign(char),
}

/// A word without the differences that a typist does not notice, without "the" and the ending of the feminine.
fn plain_word(word: &str) -> String {
    let word = match word.strip_prefix("ال") {
        Some(rest) if rest.chars().count() > 1 => rest,
        _ => word,
    };
    match word.strip_suffix('ه') {
        Some(rest) if rest.chars().count() > 2 => rest.to_string(),
        _ => word.to_string(),
    }
}

/// The words, numbers and signs of an answer.
fn tokens(text: &str) -> Vec<Token> {
    let letters: Vec<char> = (text.chars())
        .filter(
            |c| !matches!(c, '\u{64b}'..='\u{652}' | 'ـ' | '\u{200b}'..='\u{200f}' | '\'' | '’'),
        )
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'أ' | 'إ' | 'آ' => 'ا',
            'ى' => 'ي',
            'ة' => 'ه',
            '٠'..='٩' => char::from(b'0' + (c as u32 - '٠' as u32) as u8),
            '٫' => '.',
            '٬' => ',',
            other => other,
        })
        .collect();
    let mut found = vec![];
    let mut at = 0;
    while at < letters.len() {
        let c = letters[at];
        let from = at;
        if c.is_ascii_digit() {
            let digit = |i: usize| letters.get(i).is_some_and(char::is_ascii_digit);
            while digit(at)
                || (at > from && matches!(letters.get(at), Some('.' | ',')) && digit(at + 1))
            {
                at += 1;
            }
            found.extend(
                numbers_in(&letters[from..at].iter().collect::<String>())
                    .into_iter()
                    .map(Token::Number),
            );
        } else if c.is_alphabetic() {
            while letters.get(at).is_some_and(|c| c.is_alphabetic()) {
                at += 1;
            }
            found.push(Token::Word(plain_word(
                &letters[from..at].iter().collect::<String>(),
            )));
        } else {
            if matches!(c, '+' | '<' | '>' | '≤' | '≥') {
                found.push(Token::Sign(c));
            }
            at += 1;
        }
    }
    found
}

/// "1,200" is one number, and "1.2.2020" is three.
fn numbers_in(text: &str) -> Vec<f64> {
    let groups: Vec<&str> = text.split(',').collect();
    let thousands = groups.len() > 1
        && groups[1..]
            .iter()
            .all(|g| g.split('.').next().is_some_and(|w| w.len() == 3));
    let whole = match thousands {
        true => text.replace(',', ""),
        false => text.replace(',', "."),
    };
    match whole.parse() {
        Ok(number) => vec![number],
        Err(_) => whole
            .split('.')
            .filter_map(|part| part.parse().ok())
            .collect(),
    }
}

/// Words and phrases as `tokens` leaves them.
fn phrase(text: &str) -> Vec<String> {
    let words = tokens(text).into_iter().filter_map(|t| match t {
        Token::Word(word) => Some(word),
        _ => None,
    });
    words.collect()
}

fn joined(tokens: &[Token]) -> String {
    let words = tokens.iter().filter_map(|t| match t {
        Token::Word(word) => Some(word.as_str()),
        _ => None,
    });
    words.collect::<Vec<_>>().join(" ")
}

fn set_of(texts: &[&str]) -> BTreeSet<String> {
    texts.iter().map(|t| phrase(t).join(" ")).collect()
}

static OTHERS: LazyLock<BTreeSet<String>> = LazyLock::new(|| {
    set_of(&[
        "أخرى",
        "أخرى حدد",
        "أخرى تذكر",
        "أخرى اذكرها",
        "غير ذلك",
        "شيء آخر",
        "other",
        "others",
        "other please specify",
        "something else",
        "none of the above",
    ])
});
static NO_ANSWER: LazyLock<BTreeSet<String>> = LazyLock::new(|| {
    set_of(&[
        "لا أعرف",
        "لا أعلم",
        "لا أدري",
        "لا رأي لي",
        "غير متأكد",
        "لا ينطبق",
        "غير منطبق",
        "بدون إجابة",
        "لا إجابة",
        "غير مبين",
        "غير محدد",
        "أفضل عدم الإجابة",
        "لا أرغب في الإجابة",
        "dont know",
        "do not know",
        "i dont know",
        "not sure",
        "unsure",
        "not applicable",
        "no answer",
        "not stated",
        "unknown",
        "prefer not to say",
        "prefer not to answer",
        "no opinion",
    ])
});

/// 0 for an answer that has a place, 1 for "other" and 2 for "I do not know", which stand at the end.
fn rank_at_end(tokens: &[Token]) -> u8 {
    let words = joined(tokens);
    if OTHERS.contains(&words) {
        1
    } else if NO_ANSWER.contains(&words) {
        2
    } else {
        0
    }
}

/// The pieces of a text, so that 9 stands before 10 also inside words.
fn pieces(text: &str) -> Vec<(u64, String)> {
    let mut found: Vec<(u64, String)> = vec![];
    let mut digits = false;
    for c in text.chars() {
        let is_digit = c.is_ascii_digit() || ('٠'..='٩').contains(&c);
        if found.is_empty() || is_digit != digits {
            found.push((0, String::new()));
            digits = is_digit;
        }
        let Some((number, words)) = found.last_mut() else {
            continue;
        };
        match c {
            '0'..='9' => {
                *number = number
                    .saturating_mul(10)
                    .saturating_add(u64::from(c as u32 - '0' as u32))
            }
            '٠'..='٩' => {
                *number = number
                    .saturating_mul(10)
                    .saturating_add(u64::from(c as u32 - '٠' as u32))
            }
            _ => words.push(c),
        }
    }
    found
}

/// What a word does beside a number.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Role {
    Number(f64),
    /// The numbers before it are thousands, or it is a thousand itself.
    Times(f64),
    /// How many years it lasts, and how many of them it says when no number stands beside it.
    Time(f64, f64),
    /// Something that is counted; it says nothing about the order.
    Counted(f64),
    Below,
    Above,
    Not,
    Between,
}

static ROLES: LazyLock<HashMap<String, Role>> = LazyLock::new(|| {
    let mut roles = HashMap::new();
    let mut add = |role: Role, words: &str| {
        for word in words.split_whitespace() {
            for plain in phrase(word) {
                roles.entry(plain).or_insert(role);
            }
        }
    };
    let digits: [(f64, &str); 22] = [
        (0.0, "صفر zero"),
        (1.0, "واحد واحدة one once أول أولى first"),
        (
            2.0,
            "اثنان اثنين اثنتان اثنتين اتنين two twice ثاني ثانية second",
        ),
        (3.0, "ثلاث ثلاثة three ثالث ثالثة third"),
        (4.0, "أربع أربعة four رابع رابعة fourth"),
        (5.0, "خمس خمسة five خامس خامسة fifth"),
        (6.0, "ست ستة six سادس سادسة sixth"),
        (7.0, "سبع سبعة seven سابع سابعة seventh"),
        (8.0, "ثمان ثماني ثمانية eight ثامن ثامنة eighth"),
        (9.0, "تسع تسعة nine تاسع تاسعة ninth"),
        (10.0, "عشر عشرة ten عاشر عاشرة tenth"),
        (11.0, "eleven eleventh"),
        (12.0, "twelve twelfth"),
        (15.0, "fifteen"),
        (18.0, "eighteen"),
        (20.0, "عشرون عشرين وعشرين وعشرون twenty"),
        (30.0, "ثلاثون ثلاثين وثلاثين وثلاثون thirty"),
        (40.0, "أربعون أربعين وأربعين وأربعون forty"),
        (50.0, "خمسون خمسين وخمسين وخمسون fifty"),
        (60.0, "ستون ستين وستين وستون sixty"),
        (100.0, "مئة مائة hundred"),
        (1000.0, "أخير أخيرة final last"),
    ];
    digits
        .iter()
        .for_each(|(n, words)| add(Role::Number(*n), words));
    add(Role::Times(1e3), "ألف آلاف ألفا thousand thousands k");
    add(Role::Times(1e6), "مليون ملايين million millions");
    add(Role::Number(2e3), "ألفان ألفين");
    for (years, one, two, more) in [
        (
            1.0,
            "سنة عام year",
            "سنتان سنتين عامان عامين",
            "سنوات سنين سنينا أعوام عاما years yr yrs",
        ),
        (
            1.0 / 12.0,
            "شهر month",
            "شهران شهرين",
            "شهور أشهر شهرا months",
        ),
        (
            7.0 / 365.0,
            "أسبوع week",
            "أسبوعان أسبوعين",
            "أسابيع أسبوعا weeks",
        ),
        (1.0 / 365.0, "يوم day", "يومان يومين", "أيام يوما days"),
        (
            1.0 / 8760.0,
            "ساعة hour",
            "ساعتان ساعتين",
            "ساعات hours hr hrs",
        ),
        (
            1.0 / 525_600.0,
            "دقيقة minute",
            "دقيقتان دقيقتين",
            "دقائق minutes min mins",
        ),
    ] {
        add(Role::Time(years, 1.0), one);
        add(Role::Time(years, 2.0), two);
        add(Role::Time(years, 0.0), more);
    }
    add(
        Role::Counted(1.0),
        "مرة طفل فرد دورة شخص ابن وظيفة لغة كتاب",
    );
    add(Role::Counted(2.0), "مرتان مرتين طفلان طفلين فردان فردين دورتان دورتين شخصان شخصين ابنان ابنين وظيفتان وظيفتين لغتان لغتين كتابان كتابين");
    add(
        Role::Counted(0.0),
        "مرات أطفال أفراد دورات أشخاص أبناء وظائف لغات كتب جنيه جنيها جنيهات ريال ريالا ريالات درهم درهما دينار دينارا دولار دولارا درجة درجات طالب طلاب \
         كيلو كجم كيلوجرام سم متر كم نقطة نقاط time times child children person persons people member members course courses book books point points \
         student students egp sar aed kwd usd kg cm km st nd rd th",
    );
    add(Role::Below, "أقل فأقل وأقل دون تحت حتى أصغر فأصغر أدنى فأدنى يقل تقل قبل less fewer under below younger lower most max maximum until before");
    add(
        Role::Above,
        "أكثر فأكثر وأكثر فوق أكبر فأكبر أعلى فأعلى وأعلى أزيد فأزيد يزيد تزيد يتجاوز تتجاوز يتعدى بعد more over above older greater higher least plus up after",
    );
    add(Role::Not, "لا ليس ليست not no");
    add(
        Role::Between,
        "من إلى ل بين ما وما فما و أو ان عن في على سن عمر العمر تقريبا حوالي منذ كل ثم to from between and or of than a an the about at in is old age aged years",
    );
    roles
});

/// What an answer about an amount says.
#[derive(Default)]
struct Amount {
    /// Each number, and the years that one of its unit lasts.
    numbers: Vec<(f64, Option<f64>)>,
    below: bool,
    above: bool,
    /// The words that say something else.
    rest: Vec<String>,
}

const NOTHING: [&str; 15] = [
    "لا يوجد",
    "لا توجد",
    "لا شيء",
    "بدون",
    "بلا",
    "لم",
    "ولا",
    "ليس لدي",
    "ليس لديه",
    "لا",
    "none",
    "nothing",
    "no",
    "never",
    "without",
];
static ZERO: LazyLock<Vec<Vec<String>>> =
    LazyLock::new(|| NOTHING.iter().map(|t| phrase(t)).collect());
fn says_nothing(tokens: &[Token]) -> bool {
    let word = |i: usize| match tokens.get(i) {
        Some(Token::Word(word)) => word.as_str(),
        _ => "",
    };
    ZERO.iter()
        .any(|start| start.iter().enumerate().all(|(i, w)| word(i) == w))
}

fn amount(tokens: &[Token]) -> Amount {
    let mut said = Amount::default();
    let role = |i: usize| match tokens.get(i) {
        Some(Token::Number(n)) => Some(Role::Number(*n)),
        Some(Token::Word(word)) => ROLES.get(word).copied(),
        _ => None,
    };
    let is_number = |i: usize| matches!(role(i), Some(Role::Number(_)));
    let (mut not, mut in_words) = (false, false);
    for (i, token) in tokens.iter().enumerate() {
        let beside = is_number(i + 1) || (i > 0 && is_number(i - 1));
        let words_before = std::mem::take(&mut in_words);
        match (role(i), token) {
            (Some(Role::Number(n)), Token::Word(_)) => {
                in_words = true;
                match said.numbers.last_mut().filter(|_| words_before) {
                    // "Five and twenty", "fifteen" in two words, and "twenty-five".
                    Some((last, _))
                        if (*last < 10.0 && (10.0..100.0).contains(&n))
                            || (*last >= 20.0 && *last < 100.0 && n < 10.0) =>
                    {
                        *last += n
                    }
                    _ => said.numbers.push((n, None)),
                }
            }
            (Some(Role::Number(n)), _) => said.numbers.push((n, None)),
            (Some(Role::Times(many)), _) if i > 0 && is_number(i - 1) => {
                (said.numbers.iter_mut())
                    .filter(|(n, _)| *n < many)
                    .for_each(|(n, _)| *n *= many);
            }
            (Some(Role::Times(many)), _) => said.numbers.push((many, None)),
            (Some(Role::Time(years, alone)), _) => {
                if alone > 0.0 && !beside {
                    said.numbers.push((alone, None));
                }
                (said.numbers.iter_mut())
                    .filter(|(_, unit)| unit.is_none())
                    .for_each(|(_, unit)| *unit = Some(years));
            }
            (Some(Role::Counted(alone)), _) if alone > 0.0 && !beside => {
                said.numbers.push((alone, None))
            }
            (Some(Role::Counted(_) | Role::Between), _) => {}
            (Some(Role::Not), _) => not = true,
            (Some(Role::Below), _) if not => said.above = true,
            (Some(Role::Below), _) => said.below = true,
            (Some(Role::Above), Token::Word(word))
                if word == "up"
                    && matches!(tokens.get(i + 1), Some(Token::Word(to)) if to == "to") =>
            {
                said.below = true
            }
            (Some(Role::Above), _) if not => said.below = true,
            (Some(Role::Above), _) => said.above = true,
            (None, Token::Sign('+' | '>' | '≥')) => said.above = true,
            (None, Token::Sign(_)) => said.below = true,
            (None, Token::Word(word)) => said.rest.push(word.clone()),
            (None, Token::Number(_)) => {}
        }
    }
    said.rest.sort_unstable();
    said
}

/// Amounts and ranges: "less than 5 years", "5 - 10", "more than 10", "grade 9", "the second year".
fn bands(answers: &[&[Token]]) -> Option<Vec<Key>> {
    let said: Vec<Option<Amount>> = (answers.iter())
        .map(|t| Some(amount(t)).filter(|said| !(said.numbers.is_empty() && says_nothing(t))))
        .collect();
    let amounts = || said.iter().flatten();
    if amounts().count() < 2
        || amounts().any(|a| {
            a.numbers.is_empty()
                || a.numbers.len() > 2
                || (a.numbers.len() == 1 && a.below && a.above)
        })
    {
        return None;
    }
    // "Grade 10 science" and "grade 9 arts" are about more than the number.
    let about: BTreeSet<&[String]> = amounts()
        .map(|a| a.rest.as_slice())
        .filter(|rest| !rest.is_empty())
        .collect();
    if about.len() > 1 {
        return None;
    }
    let units = || amounts().flat_map(|a| a.numbers.iter().map(|(_, unit)| *unit));
    let several = units()
        .flatten()
        .map(f64::to_bits)
        .collect::<BTreeSet<_>>()
        .len()
        > 1;
    if several && units().any(|unit| unit.is_none()) {
        return None;
    }
    let keys = said.iter().map(|said| {
        let Some(said) = said else {
            return [f64::NEG_INFINITY, f64::NEG_INFINITY, 0.0];
        };
        let numbers: Vec<f64> = (said.numbers.iter())
            .map(|(n, unit)| if several { n * unit.unwrap_or(1.0) } else { *n })
            .collect();
        match numbers[..] {
            [one, other] => [one.min(other), one.max(other), 0.0],
            [one, ..] if said.below => [f64::MIN, one, 0.0],
            [one, ..] if said.above => [one, f64::INFINITY, 0.0],
            [one, ..] => [one, one, 0.0],
            [] => [0.0; 3],
        }
    });
    let keys: Vec<Key> = keys.collect();
    several_places(&keys).then_some(keys)
}

fn several_places(keys: &[Key]) -> bool {
    keys.iter().any(|k| *k != keys[0])
}

/// Answers that the form itself numbered: "1 - never", "2 - rarely".
fn own_numbers(answers: &[&[Token]]) -> Option<Vec<Key>> {
    let first = |t: &&[Token]| match t {
        [Token::Number(n), rest @ ..] if rest.iter().any(|t| matches!(t, Token::Word(_))) => {
            Some([*n, 0.0, 0.0])
        }
        _ => None,
    };
    let keys: Vec<Key> = answers.iter().map(first).collect::<Option<_>>()?;
    let different: BTreeSet<u64> = keys.iter().map(|k| k[0].to_bits()).collect();
    (different.len() == keys.len()).then_some(keys)
}

/// Words that have an order, from the lowest to the highest. `|` stands between ways to write one place.
const SCALES: [&[&str]; 25] = [
    // Agreement.
    &[
        "لا أوافق بشدة|غير موافق بشدة|غير موافق على الإطلاق|لا أوافق إطلاقا|لا أوافق على الإطلاق|لا أوافق مطلقا|أعارض بشدة|معارض بشدة|غير موافق تماما|strongly disagree|completely disagree|totally disagree",
        "لا أوافق|غير موافق|أعارض|معارض|disagree",
        "لا أوافق إلى حد ما|غير موافق إلى حد ما|غير موافق نوعا ما|أعارض إلى حد ما|somewhat disagree|slightly disagree",
        "محايد|لا موافق ولا معارض|neutral|neither agree nor disagree|undecided",
        "موافق إلى حد ما|أوافق إلى حد ما|إلى حد ما|موافق نوعا ما|موافق أحيانا|somewhat agree|slightly agree",
        "أوافق|موافق|agree",
        "أوافق بشدة|موافق بشدة|موافق جدا|أوافق تماما|موافق تماما|strongly agree|completely agree|totally agree",
    ],
    // How often.
    &[
        "أبدا|مطلقا|إطلاقا|لا يحدث أبدا|لا يحدث|never",
        "نادرا|نادرا جدا|rarely|seldom|very rarely",
        "أحيانا|بعض الأحيان|sometimes|occasionally",
        "غالبا|كثيرا|often|usually|frequently",
        "دائما|دايما|always",
    ],
    &[
        "أبدا|مطلقا|لا أستخدمه|never",
        "نادرا|rarely|less often",
        "سنويا|مرة في السنة|yearly|annually|once a year",
        "شهريا|مرة في الشهر|monthly|once a month",
        "أسبوعيا|مرة في الأسبوع|weekly|once a week",
        "عدة مرات في الأسبوع|several times a week",
        "يوميا|كل يوم|مرة في اليوم|daily|every day|once a day",
        "عدة مرات في اليوم|عدة مرات يوميا|several times a day",
    ],
    // How much.
    &[
        "لا يوجد|منعدم|معدوم|none|not at all",
        "قليل جدا|منخفض جدا|ضعيف جدا|متدني جدا|very low|very poor|very small|very little",
        "قليل|منخفض|ضعيف|متدني|محدود|أقل من المتوسط|دون المتوسط|تحت المتوسط|low|poor|small|little|below average|below medium",
        "متوسط|medium|moderate|average|middle",
        "فوق المتوسط|أعلى من المتوسط|above average|above medium",
        "كبير|عال|عالي|مرتفع|high|large|much",
        "كبير جدا|عال جدا|عالي جدا|مرتفع جدا|very high|very large|very much",
    ],
    &["بدرجة قليلة جدا", "بدرجة قليلة", "بدرجة متوسطة", "بدرجة كبيرة", "بدرجة كبيرة جدا"],
    // Marks.
    &[
        "راسب|ضعيف جدا|fail|failed|very poor",
        "ضعيف|poor",
        "مقبول|fair|pass|acceptable",
        "متوسط|average",
        "جيد|good",
        "جيد جدا|very good",
        "ممتاز|excellent",
        "ممتاز مع مرتبة الشرف|outstanding",
    ],
    // Satisfaction.
    &[
        "غير راض تماما|غير راضي تماما|غير راض بشدة|غير راض على الإطلاق|غير راضي على الإطلاق|غير راض إطلاقا|غير راض جدا|very dissatisfied|completely dissatisfied",
        "غير راض|غير راضي|dissatisfied|unsatisfied",
        "محايد|neutral|neither satisfied nor dissatisfied",
        "راض إلى حد ما|راضي إلى حد ما|somewhat satisfied",
        "راض|راضي|satisfied",
        "راض جدا|راضي جدا|راض تماما|راضي تماما|راض بشدة|very satisfied|completely satisfied",
    ],
    // Importance.
    &[
        "غير مهم إطلاقا|غير مهم على الإطلاق|غير مهم تماما|not at all important|very unimportant",
        "غير مهم|not important|unimportant",
        "قليل الأهمية|slightly important|of little importance",
        "متوسط الأهمية|محايد|مهم إلى حد ما|neutral|moderately important|somewhat important",
        "مهم|important",
        "مهم جدا|very important",
        "مهم للغاية|بالغ الأهمية|extremely important",
    ],
    // How hard.
    &["سهل جدا|very easy", "سهل|easy", "متوسط|medium|moderate|neutral|محايد", "صعب|difficult|hard", "صعب جدا|very difficult|very hard"],
    // Yes and no, only where something stands between them.
    &["لا|no", "إلى حد ما|أحيانا|ربما|نوعا ما|sometimes|maybe|to some extent|somewhat|partly", "نعم|yes"],
    // How good somebody is at something.
    &["مبتدئ|beginner|novice|basic", "متوسط|intermediate", "متقدم|advanced", "خبير|محترف|expert|professional|fluent"],
    // Sizes.
    &["xs|extra small", "s|small|صغير", "m|medium|متوسط", "l|large|كبير", "xl|extra large|كبير جدا", "xxl", "xxxl"],
    // Money.
    &["فقير جدا|very poor", "فقير|poor|محدود", "متوسط|middle|average|middle class", "ميسور|جيد|well off", "غني|rich|wealthy|ثري", "غني جدا|very rich"],
    &["لا يكفي|غير كاف|غير كافي|not enough|insufficient", "يكفي بالكاد|بالكاد يكفي|يكفي إلى حد ما|كاف إلى حد ما|barely enough", "يكفي|كاف|كافي|enough|sufficient", "يكفي ويزيد|يكفي ويفيض|يكفي ويدخر|يكفي ويدخر منه|أكثر من كاف|أكثر من كافي|more than enough"],
    // Ages.
    &[
        "رضيع|infant|baby", "طفل|أطفال|child|children", "مراهق|مراهقون|مراهقين|teenager|adolescent|adolescents|teenagers", "شاب|شباب|young|youth|young adult|young adults",
        "بالغ|بالغون|راشد|راشدون|adult|adults", "متوسط العمر|منتصف العمر|middle aged|middle age", "كبير السن|كبار السن|مسن|مسنون|مسنين|elderly|old|older|senior|seniors|older adults",
    ],
    // Moments of a study and of a day.
    &["قبلي|قبل|القياس القبلي|pre|before|pretest|pre test|baseline", "أثناء|during|mid|midpoint", "بعدي|بعد|القياس البعدي|post|after|posttest|post test", "تتبعي|متابعة|المتابعة|القياس التتبعي|follow up|followup"],
    &["فجر|فجرا|dawn", "صباح|صباحا|صباحي|morning", "ظهر|ظهرا|noon", "عصر|عصرا|afternoon", "مساء|مسائي|evening", "ليل|ليلا|ليلي|night"],
    // The year and the week.
    &[
        "يناير|كانون الثاني|january|jan", "فبراير|شباط|february|feb", "مارس|آذار|march|mar", "أبريل|إبريل|نيسان|april|apr", "مايو|أيار|may", "يونيو|يونية|حزيران|june|jun",
        "يوليو|يولية|تموز|july|jul", "أغسطس|آب|august|aug", "سبتمبر|أيلول|september|sep|sept", "أكتوبر|تشرين الأول|october|oct", "نوفمبر|تشرين الثاني|november|nov", "ديسمبر|كانون الأول|december|dec",
    ],
    &["السبت|saturday|sat", "الأحد|sunday|sun", "الاثنين|الإثنين|monday|mon", "الثلاثاء|tuesday|tue", "الأربعاء|wednesday|wed", "الخميس|thursday|thu", "الجمعة|friday|fri"],
    // Ranks at a university, then those of teachers.
    &[
        "معيد|demonstrator|teaching assistant", "مدرس مساعد|محاضر مساعد|assistant lecturer", "مدرس|محاضر|lecturer", "أستاذ مساعد|assistant professor",
        "أستاذ مشارك|associate professor", "أستاذ|أستاذ دكتور|professor|full professor", "أستاذ متفرغ|أستاذ غير متفرغ|emeritus professor|professor emeritus",
    ],
    &["معلم مساعد|assistant teacher", "معلم|teacher", "معلم أول|senior teacher", "معلم أول أ", "معلم خبير|expert teacher", "كبير معلمين|كبير المعلمين|lead teacher|master teacher"],
    // Stages of a disease.
    &["سليم|طبيعي|normal|healthy", "خفيف|بسيط|mild", "متوسط|moderate", "شديد|severe", "شديد جدا|حرج|very severe|critical"],
    // Change.
    &["أسوأ بكثير|much worse", "أسوأ|worse", "كما هو|لم يتغير|بدون تغيير|same|no change|the same|unchanged", "أفضل|better", "أفضل بكثير|much better"],
    // Speed of agreement about likelihood.
    &["غير محتمل إطلاقا|مستبعد جدا|very unlikely", "غير محتمل|مستبعد|unlikely", "محايد|neutral|ممكن|possible", "محتمل|مرجح|likely", "محتمل جدا|مرجح جدا|very likely"],
    // Satisfaction with "somewhat" on both sides, from way 2 on.
    &[
        "غير راض تماما|غير راضي تماما|غير راض بشدة|غير راض على الإطلاق|غير راضي على الإطلاق|غير راض إطلاقا|غير راض جدا|very dissatisfied|completely dissatisfied",
        "غير راض|غير راضي|dissatisfied|unsatisfied",
        "غير راض إلى حد ما|غير راضي إلى حد ما|somewhat dissatisfied|slightly dissatisfied",
        "محايد|neutral|neither satisfied nor dissatisfied",
        "راض إلى حد ما|راضي إلى حد ما|somewhat satisfied|slightly satisfied",
        "راض|راضي|satisfied",
        "راض جدا|راضي جدا|راض تماما|راضي تماما|راض بشدة|very satisfied|completely satisfied",
    ],
];
/// How many of the scales the first way knows.
const FIRST_SCALES: usize = 24;

static PLACES: LazyLock<Vec<HashMap<String, usize>>> = LazyLock::new(|| {
    let place = |(i, ways): (usize, &&'static str)| {
        ways.split('|').map(move |way| (phrase(way).join(" "), i))
    };
    SCALES
        .iter()
        .map(|scale| scale.iter().enumerate().flat_map(place).collect())
        .collect()
});

/// The words of an answer, then those of its parts: "Agree / موافق".
fn ways_to_read(text: &str) -> Vec<Vec<String>> {
    let signs = |c: char| {
        matches!(
            c,
            '/' | '|' | '(' | ')' | '[' | ']' | '-' | '–' | '—' | ':' | '،' | ',' | '=' | '.'
        )
    };
    let whole = phrase(text);
    let parts: Vec<Vec<String>> = text
        .split(signs)
        .map(phrase)
        .filter(|w| !w.is_empty())
        .collect();
    if parts.len() < 2 {
        return vec![whole];
    }
    std::iter::once(whole).chain(parts).collect()
}

/// Answers that are words of one scale.
fn scale(texts: &[&str], way: u8) -> Option<Vec<Key>> {
    let ways: Vec<Vec<Vec<String>>> = texts.iter().map(|t| ways_to_read(t)).collect();
    // "A low income" and "a high income" share a word that says nothing about the order.
    let shared: BTreeSet<&String> = (ways.iter())
        .map(|w| w[0].iter().collect::<BTreeSet<_>>())
        .reduce(|a, b| &a & &b)
        .unwrap_or_default();
    let known = if way > 1 { SCALES.len() } else { FIRST_SCALES };
    let best = |without: bool| {
        let found = PLACES[..known]
            .iter()
            .enumerate()
            .filter_map(|(i, places)| {
                let place = |ways: &Vec<Vec<String>>| {
                    let of = |words: &Vec<String>| {
                        let words = words.iter().filter(|w| !without || !shared.contains(w));
                        places
                            .get(&words.map(String::as_str).collect::<Vec<_>>().join(" "))
                            .copied()
                    };
                    if let Some(whole) = of(&ways[0]) {
                        return Some(whole);
                    }
                    let parts: BTreeSet<usize> = ways[1..].iter().filter_map(of).collect();
                    parts.first().copied().filter(|_| parts.len() == 1)
                };
                let found: Vec<usize> = ways.iter().map(place).collect::<Option<_>>()?;
                let different = found.iter().collect::<BTreeSet<_>>().len();
                // "Yes" and "no" are two answers and not a scale.
                let enough = different > 1 && (different > 2 || i != YES_NO);
                enough.then_some((different, found))
            });
        // The first of the scales that tell most answers apart.
        found.reduce(|best, next| if next.0 > best.0 { next } else { best })
    };
    let (_, found) = best(false).or_else(|| (!shared.is_empty()).then(|| best(true)).flatten())?;
    Some(
        found
            .into_iter()
            .map(|place| [place as f64, 0.0, 0.0])
            .collect(),
    )
}
const YES_NO: usize = 9;

/// Words about education, each with its level. The longest one that fits is taken.
const LEVELS: [(f64, &str); 14] = [
    (0.0, "أمي|أمية|لا يقرأ ولا يكتب|غير متعلم|بدون مؤهل|بدون تعليم|بدون شهادة|لا يوجد|illiterate|uneducated|no education|no formal education|no schooling|none"),
    (1.0, "يقرأ ويكتب|محو أمية|رياض أطفال|روضة|تمهيدي|reads and writes|read and write|kindergarten|nursery"),
    (2.0, "ابتدائي|ابتدائية|primary|elementary"),
    (2.5, "أساسي|basic education"),
    (3.0, "إعدادي|إعدادية|preparatory|middle school|intermediate|lower secondary"),
    (3.5, "متوسط|متوسطة"),
    (4.0, "ثانوي|ثانوية|ثانوية عامة|توجيهي|secondary|high school|upper secondary"),
    (5.0, "فوق متوسط|فوق المتوسط|دبلوم|دبلومة|diploma|associate|associate degree|some college|معهد|معهد متوسط|معهد فوق متوسط"),
    (6.0, "جامعي|جامعية|جامعة|بكالوريوس|ليسانس|مؤهل عالي|تعليم عالي|معهد عالي|عالي|عال|bachelor|bachelors|undergraduate|university|college|ba|bsc|b sc|b a"),
    (7.0, "دبلوم عالي|دبلوم عال|دبلوم دراسات عليا|دبلومة دراسات عليا|دبلومة عليا|دبلوم خاص|دبلوم خاصة|دبلوم مهني|دبلوم مهنية|postgraduate diploma|higher diploma|high diploma|graduate diploma"),
    (7.5, "دراسات عليا|فوق جامعي|فوق الجامعي|بعد جامعي|بعد الجامعي|postgraduate|graduate|graduate studies"),
    (8.0, "ماجستير|master|masters|msc|m sc|ma|m a|mba"),
    (9.0, "دكتوراه|دكتوراة|دكتورا|phd|ph d|doctorate|doctoral"),
    (9.5, "بعد الدكتوراه|postdoc|post doc|postdoctoral"),
];
static EDUCATION: LazyLock<Vec<(Vec<String>, f64)>> = LazyLock::new(|| {
    let all = LEVELS
        .iter()
        .flat_map(|(level, ways)| ways.split('|').map(|way| (phrase(way), *level)));
    let mut all: Vec<_> = all.collect();
    all.sort_by_key(|(words, _)| std::cmp::Reverse(words.len()));
    all
});

/// Levels of education inside longer answers, such as "bachelor's degree or the like", also with a year:
/// "the third year of secondary school".
fn education(answers: &[&[Token]]) -> Option<Vec<Key>> {
    let level = |tokens: &&[Token]| {
        let words: Vec<&str> = (tokens.iter())
            .filter_map(|t| match t {
                Token::Word(word) => Some(word.as_str()),
                _ => None,
            })
            .collect();
        let (mut at, mut levels, mut beside) = (0, vec![], 0.0);
        while at < words.len() {
            let fits = EDUCATION.iter().find(|(way, _)| {
                words[at..].len() >= way.len() && way.iter().zip(&words[at..]).all(|(a, b)| a == b)
            });
            if let Some((way, level)) = fits {
                levels.push(level + beside);
                beside = 0.0;
                at += way.len();
                continue;
            }
            match ROLES.get(words[at]) {
                Some(Role::Below) => beside = -0.25,
                Some(Role::Above) => beside = 0.25,
                Some(Role::Between) => {}
                _ => beside = 0.0,
            }
            at += 1;
        }
        let (low, high) = (
            levels.iter().copied().reduce(f64::min)?,
            levels.iter().copied().reduce(f64::max)?,
        );
        let year = amount(tokens).numbers.first().map_or(0.0, |(n, _)| *n);
        Some([low, year, high])
    };
    let keys: Vec<Key> = answers.iter().map(level).collect::<Option<_>>()?;
    several_places(&keys).then_some(keys)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The answers in any order, and whether the app puts them in the order that they have here.
    fn stands(answers: &[&str]) {
        let set: BTreeSet<&str> = answers.iter().copied().collect();
        assert_eq!(set.len(), answers.len());
        let ordered = in_order(&set, LATEST).unwrap_or_else(|| set.iter().copied().collect());
        assert_eq!(ordered, answers);
    }

    #[test]
    fn amounts_go_from_the_lowest_to_the_highest() {
        stands(&["أقل من 30", "30 - 40", "أكثر من 40"]);
        stands(&[
            "أقل من 30 سنة",
            "من 30 إلى أقل من 40 سنة",
            "من 40 إلى أقل من 50 سنة",
            "50 سنة فأكثر",
        ]);
        stands(&[
            "5 سنوات فأقل",
            "6-10 سنوات",
            "11 – 15 سنة",
            "أكثر من 15 سنة",
        ]);
        stands(&["أقل من ٥ سنوات", "٥ - ١٠ سنوات", "أكثر من ١٠ سنوات"]);
        stands(&[
            "أقل من خمس سنوات",
            "من خمس إلى عشر سنوات",
            "أكثر من عشر سنوات",
        ]);
        stands(&[
            "من خمس سنوات إلى عشر سنوات",
            "من عشر سنوات إلى خمس عشرة سنة",
            "أكثر من خمسة عشر عاما",
        ]);
        stands(&["أقل من سنة", "من سنة إلى 3 سنوات", "أكثر من 3 سنوات"]);
        stands(&["أقل من 6 شهور", "6 شهور - سنة", "سنتان", "3 سنوات فأكثر"]);
        stands(&[
            "أقل من 3000 جنيه",
            "من 3,000 إلى 5,000 جنيه",
            "أكثر من 10 آلاف جنيه",
        ]);
        stands(&["لا يوجد", "دورة واحدة", "دورتان", "3 دورات فأكثر"]);
        stands(&["لا تزيد عن 5", "لا تقل عن 6"]);
        stands(&["Under 20", "20-29", "30-39", "40+"]);
        stands(&[
            "Less than a year",
            "1 to 5 years",
            "6 to 10 years",
            "More than 10 years",
        ]);
        stands(&["Up to 5", "6 to 10", "11 and up"]);
        stands(&["No experience", "Less than 5 years", "5 years or more"]);
        stands(&["$500 or less", "$501 - $1,000", "Over $1,000"]);
    }

    #[test]
    fn grades_and_years_go_by_their_number() {
        stands(&["الصف 9", "الصف 10", "الصف 11"]);
        stands(&[
            "الفرقة الأولى",
            "الفرقة الثانية",
            "الفرقة الثالثة",
            "الفرقة الرابعة",
        ]);
        stands(&["First year", "Second year", "Third year", "Final year"]);
        stands(&[
            "الأول الإعدادي",
            "الثاني الإعدادي",
            "الثالث الإعدادي",
            "الأول الثانوي",
            "الثاني الثانوي",
        ]);
        stands(&["Grade 9 arts", "Grade 10 arts", "Grade 10 science"]);
        stands(&["2 - أحيانا", "9 - نادرا", "10 - أبدا"]);
    }

    #[test]
    fn words_of_a_scale_go_from_the_lowest_to_the_highest() {
        stands(&[
            "غير موافق بشدة",
            "غير موافق",
            "محايد",
            "موافق",
            "موافق بشدة",
        ]);
        stands(&[
            "غير موافق بشدة / Strongly disagree",
            "محايد / Neutral",
            "موافق / Agree",
        ]);
        stands(&["أبدًا", "نادرًا", "أحيانًا", "غالبًا", "دائمًا"]);
        stands(&["Never", "Rarely", "Sometimes", "Often", "Always"]);
        stands(&["منخفض", "متوسط", "مرتفع"]);
        stands(&["دخل منخفض", "دخل متوسط", "دخل مرتفع"]);
        stands(&["Low", "Medium", "High"]);
        stands(&["ضعيف", "مقبول", "جيد", "جيد جدا", "ممتاز"]);
        stands(&["Poor", "Fair", "Good", "Very good", "Excellent"]);
        stands(&["معيد", "مدرس مساعد", "مدرس", "أستاذ مساعد", "أستاذ"]);
        stands(&["معلم", "معلم أول", "معلم خبير", "كبير معلمين"]);
        stands(&["قبلي", "بعدي", "تتبعي"]);
        stands(&["قبل البرنامج", "بعد البرنامج"]);
        stands(&["Pre", "Post", "Follow-up"]);
        stands(&["يناير", "فبراير", "مارس", "أبريل"]);
        stands(&["السبت", "الأحد", "الاثنين", "الثلاثاء"]);
        stands(&["لا", "إلى حد ما", "نعم"]);
    }

    #[test]
    fn education_goes_by_its_level() {
        stands(&[
            "ثانوي",
            "دبلوم",
            "بكالوريوس",
            "دبلوم عالي",
            "ماجستير",
            "دكتوراه",
        ]);
        stands(&["بكالوريوس", "ماجستير", "دكتوراه"]);
        stands(&[
            "أمي",
            "يقرأ ويكتب",
            "ابتدائي",
            "إعدادي",
            "ثانوي",
            "جامعي",
            "دراسات عليا",
        ]);
        stands(&[
            "أقل من الثانوية",
            "ثانوية عامة",
            "بكالوريوس أو ليسانس",
            "دراسات عليا",
        ]);
        stands(&["مؤهل متوسط", "مؤهل فوق متوسط", "مؤهل عالي", "دراسات عليا"]);
        stands(&["ابتدائي", "متوسط", "ثانوي", "جامعي"]);
        stands(&["درجة البكالوريوس", "درجة الماجستير فأعلى"]);
        stands(&[
            "High school",
            "Diploma",
            "Bachelor's degree",
            "Master's degree",
            "PhD",
        ]);
        stands(&[
            "Primary school",
            "Middle school",
            "High school",
            "University",
        ]);
    }

    #[test]
    fn other_and_no_answer_stand_at_the_end() {
        stands(&["طالب", "موظف", "أخرى"]);
        stands(&["منخفض", "متوسط", "مرتفع", "أخرى", "لا أعرف"]);
        stands(&["لا", "نعم", "لا أعرف"]);
        stands(&["Employee", "Student", "Other"]);
    }

    #[test]
    fn answers_without_an_order_stay_with_the_alphabet() {
        for answers in [
            &["أنثى", "ذكر"][..],
            &["Female", "Male"],
            &["لا", "نعم"],
            &["No", "Yes"],
            &["أرمل", "أعزب", "متزوج", "مطلق"],
            &["الإسكندرية", "الجيزة", "القاهرة"],
            &["تجريبية", "ضابطة"],
            &["قطاع خاص", "قطاع عام"],
            &["ثانوي أزهري", "قاهرة"],
        ] {
            let set: BTreeSet<&str> = answers.iter().copied().collect();
            assert_eq!(in_order(&set, LATEST), None, "{answers:?}");
        }
    }

    #[test]
    fn every_word_of_a_list_stands_once_in_its_scale() {
        for scale in SCALES {
            let mut seen = HashMap::new();
            for (i, ways) in scale.iter().enumerate() {
                for way in ways.split('|') {
                    let before = seen.insert(phrase(way).join(" "), i);
                    assert!(before.is_none_or(|b| b == i), "{way}");
                }
            }
        }
        assert!(SCALES[YES_NO][0].starts_with("لا|"));
    }

    #[test]
    fn the_alphabet_stays_for_files_that_were_read_with_it() {
        let set = BTreeSet::from(["أقل من 30", "30 - 40", "أكثر من 40"]);
        let codes = numbered(&set, 0);
        assert_eq!(codes["30 - 40"], 1);
        assert_eq!(numbered(&set, LATEST)["أقل من 30"], 1);
    }

    #[test]
    fn a_file_keeps_the_way_that_it_was_read_with() {
        let six = [
            "Very dissatisfied",
            "Dissatisfied",
            "Somewhat dissatisfied",
            "Somewhat satisfied",
            "Satisfied",
            "Very satisfied",
        ];
        stands(&six);
        let labels = |texts: &[&str]| (1..).zip(texts.iter().map(ToString::to_string)).collect();
        let set = BTreeSet::from(six);
        assert_eq!(numbered(&set, 1)["Dissatisfied"], 1);
        assert_eq!(first_way(&labels(&six), 1), 0);
        assert_eq!(first_way(&labels(&six), 2), 2);
        // What the first way knew keeps its number, so that the same file is not another one.
        assert_eq!(first_way(&labels(&["Never", "Rarely", "Always"]), 2), 1);
        assert_eq!(first_way(&labels(&["Female", "Male"]), 2), 0);
    }
}
