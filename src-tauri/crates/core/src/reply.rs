//! Columns that a survey program writes by itself: the number of a reply, when it came, and from where.
//! They say nothing that a question asked, so the lists of columns show them last.

use crate::data_check::plain;
use crate::dataset::ColumnKind;

/// With fewer people, different values are usual.
const FEWEST: usize = 5;

/// Names that only a survey program gives, without spaces and marks: SurveyMonkey, Microsoft Forms, Google
/// Forms, Qualtrics, KoboToolbox and LimeSurvey.
const ONLY_PROGRAMS: &str = "respondentid collectorid customdata1 ipaddress ipaddr responseid recordeddate \
    recipientlastname recipientfirstname recipientemail externalreference locationlatitude \
    locationlongitude distributionchannel userlanguage durationinseconds starttime completiontime \
    lastmodifiedtime timestamp submissiontime validationstatus submittedby submissionid formhubuuid \
    metainstanceid deviceid submitdate lastpage startlanguage datestamp refurl uuid \
    وقتالبدء وقتالاكمال وقتاخرتعديل طابعزمني الطابعالزمني";
/// These can be questions too, so what stands under them has to say it: one value, or another for everybody.
const ALSO_QUESTIONS: &str =
    "start end today startdate enddate status progress finished version tags notes \
    token seed username email emailaddress mail name firstname lastname fullname phone \
    البريدالالكتروني عنوانالبريدالالكتروني الايميل الاسم الاسمالاول الاسمالاخير اسمالمستخدم";
/// A number that is another one for everybody, under one of these, counts the replies.
const NUMBERS: &str =
    "id no num number serial serialnumber index code case caseid respondent participantid \
    subjectid studentid م رقم الرقم مسلسل المسلسل المعرف كود الكود الرقمالمسلسل رقمالاستمارة \
    رقمالاستبيان رقمالمبحوث رقمالمشارك رقمالطالب";

/// Under these stands who somebody is, and not what the program noted of the reply.
const PEOPLE: &str =
    "recipientlastname recipientfirstname recipientemail externalreference username \
    email emailaddress mail name firstname lastname fullname phone البريدالالكتروني \
    عنوانالبريدالالكتروني الايميل الاسم الاسمالاول الاسمالاخير اسمالمستخدم \
    participantcode respondentcode subjectcode studentcode patientcode personcode patientid personid \
    كودالمشارك كودالمبحوث كودالطالب كودالمريض";

/// Whether a column with this name says who somebody is. A number that only counts the rows can have such a
/// name too, so look at its numbers first.
pub(crate) fn names_people(name: &str) -> bool {
    let name = plain(name);
    among(PEOPLE, &name) || among(NUMBERS, &name)
}

fn among(names: &str, name: &str) -> bool {
    names.split_whitespace().any(|n| plain(n) == name)
}

/// `cells`: what the people have in the column, without the empty ones.
pub(crate) fn is_about(name: &str, kind: ColumnKind, cells: &[&str]) -> bool {
    let name = plain(name);
    if among(ONLY_PROGRAMS, &name) {
        return true;
    }
    // For most columns of numbers the name has already said it.
    if kind == ColumnKind::Numeric && !among(ALSO_QUESTIONS, &name) && !among(NUMBERS, &name) {
        return false;
    }
    let mut different = cells.to_vec();
    different.sort_unstable();
    different.dedup();
    let many = cells.len() >= FEWEST;
    let everybody = many && different.len() == cells.len();
    if among(ALSO_QUESTIONS, &name) {
        let words = kind == ColumnKind::Text && many && different.len() * 10 >= cells.len() * 9;
        return different.len() < 2 || words;
    }
    if kind == ColumnKind::Numeric {
        let whole = |c: &&str| c.chars().all(char::is_numeric);
        return everybody && among(NUMBERS, &name) && cells.iter().all(whole);
    }
    let all = |says: fn(&str) -> bool| cells.iter().all(|c| says(c));
    many && different.len() > 1
        && (all(is_moment) || all(is_mail) || all(is_address) || all(is_token))
}

/// A day with the time, such as "03/01/2026 09:00:00 AM" or "2026-03-01T09:00:00.000+02:00".
fn is_moment(cell: &str) -> bool {
    let numbers = cell.split(|c: char| !c.is_numeric());
    let letters = cell.chars().filter(|c| c.is_alphabetic()).count();
    cell.contains(':') && numbers.filter(|n| !n.is_empty()).count() >= 5 && letters <= 5
}

fn is_mail(cell: &str) -> bool {
    let known = |(who, at): (&str, &str)| !who.is_empty() && at.contains('.');
    !cell.contains(' ') && cell.split_once('@').is_some_and(known)
}

/// The address of a computer: 41.33.1.20.
fn is_address(cell: &str) -> bool {
    cell.split('.').count() == 4 && cell.split('.').all(|n| n.parse::<u8>().is_ok())
}

/// Letters and digits that only a program writes: 4f1c2d3e5a6b7c8d.
fn is_token(cell: &str) -> bool {
    let hex = cell.chars().filter(char::is_ascii_hexdigit).count();
    let dashes = cell.chars().filter(|c| *c == '-').count();
    hex >= 16 && hex + dashes == cell.chars().count() && cell.contains(|c: char| c.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(name: &str, kind: ColumnKind, cells: &[&str]) -> bool {
        is_about(name, kind, cells)
    }

    #[test]
    fn what_a_program_writes_is_told_from_questions() {
        use ColumnKind::{Numeric, Text};
        let ids = ["1", "2", "3", "4", "5", "6"];
        let days = [
            "2026-03-01T09:00:00.000+02:00",
            "2026-03-01T09:20:00.000+02:00",
        ]
        .repeat(3);
        let times = ["03/01/2026 09:00:00 AM", "03/01/2026 9:20:00 ص"].repeat(3);
        let mails = ["a@b.com", "c@d.org", "e@f.net", "g@h.com", "i@j.com"];
        let tokens = ["4f1c2d3e5a6b7c8d", "0f8fad5b-d9cb-469f-a165-70867728950e"].repeat(3);
        for (name, kind, cells) in [
            ("Respondent ID", Numeric, &ids[..]),
            ("Collector ID", Numeric, &["400000000", "400000000"]),
            ("Custom Data 1", Text, &[]),
            ("وقت الإكمال", Text, &["2026-03-01", "2026-03-01"]),
            ("_status", Text, &["submitted_via_web", "submitted_via_web"]),
            ("البريد الإلكتروني", Text, &["anonymous", "anonymous"]),
            ("الاسم", Text, &["منى", "علي", "هدى", "سعيد", "نور"]),
            ("م", Numeric, &ids),
            ("رقم الاستمارة", Numeric, &ids),
            ("متى أرسلت؟", Text, &days),
            ("متى أرسلت؟", Text, &times),
            ("كيف نتواصل معك؟", Text, &mails),
            (
                "كيف نتواصل معك؟",
                Text,
                &[
                    "41.33.1.20",
                    "41.33.1.21",
                    "10.0.0.1",
                    "10.0.0.2",
                    "1.1.1.1",
                ],
            ),
            ("رمزك", Text, &tokens),
        ] {
            assert!(said(name, kind, cells), "{name} {cells:?}");
        }
        for (name, kind, cells) in [
            // Answers that come again, and numbers that measure something.
            (
                "Status",
                Text,
                &["Single", "Married", "Single", "Single", "Married", "Single"][..],
            ),
            ("start", Numeric, &["10", "12", "14", "16", "18", "20"]),
            ("العمر", Numeric, &["21", "22", "23", "24", "25", "26"]),
            (
                "السنة",
                Numeric,
                &["2019", "2020", "2021", "2022", "2023", "2024"],
            ),
            ("رقم الفصل", Numeric, &["1", "2", "1", "2", "1", "2"]),
            ("الرقم", Numeric, &["1.5", "2", "3", "4", "5", "6"]),
            (
                "أي تعليقات؟",
                Text,
                &["جيد", "لا شيء", "شكرًا", "ممتاز", "أحتاج 12:30 لا 1:45"],
            ),
            (
                "تاريخ الميلاد",
                Text,
                &["1/2/2001", "3/4/2002", "5/6/2003", "7/8/2004", "9/9/2005"],
            ),
            ("المدة", Text, &["1:20", "2:15", "3:40", "0:55", "1:05"]),
        ] {
            assert!(!said(name, kind, cells), "{name} {cells:?}");
        }
    }
}
