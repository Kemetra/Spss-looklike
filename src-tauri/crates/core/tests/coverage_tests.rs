use std::path::PathBuf;
use thesis_studio_core::coverage::{coverage, Coverage, Frame, Pairs};
use thesis_studio_core::CoreResult;

const HEAD: &str = "Timestamp,Email Address,Pair,Role,Region,Q1,Q2";

struct Study {
    _dir: tempfile::TempDir,
    path: PathBuf,
}

/// Each row: pair, role, region, and the answer to both questions.
fn study(rows: &[[&str; 4]]) -> Study {
    let lines = rows.iter().enumerate().map(|(i, [pair, role, region, q])| {
        format!("2026-12-20 10:{i:02}:00,secret{i}@example.org,{pair},{role},{region},{q},{q}\n")
    });
    written(&format!("{HEAD}\n{}", lines.collect::<String>()))
}

fn written(text: &str) -> Study {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("all.csv");
    std::fs::write(&path, text).unwrap();
    Study { _dir: dir, path }
}

fn frame() -> Frame {
    Frame {
        pair: Some("Pair".into()),
        role: Some("Role".into()),
        roles: ["Mother".into(), "Father".into()],
        group: Some("Region".into()),
        person: None,
        expected: vec![],
    }
}

impl Study {
    fn look(&self, frame: &Frame) -> CoreResult<Coverage> {
        coverage(&self.path, frame)
    }
    fn pairs(&self, frame: &Frame) -> Pairs {
        self.look(frame).unwrap().pairs.unwrap()
    }
}

/// Whole: V1, V2. Halves: V3 (mother), V4 (father).
const PLAIN: [[&str; 4]; 6] = [
    ["V1", "Mother", "North", "4"],
    ["V1", "Father", "North", "3"],
    ["V2", "Father", "South", "5"],
    ["V2", "Mother", "South", "2"],
    ["V3", "Mother", "South", "1"],
    ["V4", "Father", "South", "1"],
];

fn with(more: &[[&'static str; 4]]) -> Study {
    study(&[&PLAIN[..], more].concat())
}

#[test]
fn whole_pairs_and_the_side_of_each_half_are_counted() {
    let study = study(&PLAIN);
    let now = study.look(&frame()).unwrap();
    assert_eq!((now.rows, now.only_codes), (6, 0));
    let expected = Pairs {
        codes: 4,
        whole: 2,
        halves: [1, 1, 0],
        by_role: [3, 3],
        ..Pairs::default()
    };
    assert_eq!(now.pairs.unwrap(), expected);
    let groups: Vec<_> = (now.groups.iter())
        .map(|g| (g.text.as_str(), g.people, g.pairs, g.whole))
        .collect();
    assert_eq!(groups, [("South", 4, 3, 1), ("North", 2, 1, 1)]);
}

#[test]
fn a_pair_with_a_mistake_is_never_counted_as_whole() {
    let twice = with(&[
        ["V5", "Mother", "North", "1"],
        ["V5", "Mother", "North", "2"],
    ])
    .pairs(&frame());
    assert_eq!((twice.whole, twice.same_role), (2, 1));
    let three = with(&[["V1", "Father", "North", "1"]]).pairs(&frame());
    assert_eq!((three.whole, three.too_many), (1, 1));
    let unknown = with(&[
        ["V5", "Mother", "North", "1"],
        ["V5", "Fahter", "North", "2"],
    ])
    .pairs(&frame());
    assert_eq!((unknown.whole, unknown.unclear_role), (2, 1));
    let half = with(&[["V5", "", "North", "1"]]).pairs(&frame());
    assert_eq!((half.halves, half.unclear_role), ([1, 1, 1], 0));
    let unnamed = with(&[["", "Mother", "North", "1"]]).pairs(&frame());
    assert_eq!((unnamed.codes, unnamed.unnamed), (4, 1));
    for p in [twice, three, unknown, half, unnamed] {
        let sum =
            p.whole + p.halves.iter().sum::<usize>() + p.same_role + p.too_many + p.unclear_role;
        assert_eq!(sum, p.codes);
    }
}

#[test]
fn codes_that_differ_only_in_writing_stay_apart_and_are_counted() {
    let now = with(&[["v-03", "Father", "South", "1"]]).pairs(&frame());
    assert_eq!((now.codes, now.whole, now.alike), (5, 2, 1));
    // V10 and V1 are two codes.
    assert_eq!(
        with(&[["V10", "Father", "South", "1"]])
            .pairs(&frame())
            .alike,
        0
    );
}

#[test]
fn a_pair_in_two_places_is_whole_and_belongs_to_neither() {
    let now = with(&[
        ["V5", "Mother", "North", "1"],
        ["V5", "Father", "South", "2"],
    ])
    .look(&frame())
    .unwrap();
    let pairs = now.pairs.unwrap();
    assert_eq!((pairs.whole, pairs.two_places), (3, 1));
    let whole: usize = now.groups.iter().map(|g| g.whole).sum();
    assert_eq!(whole, 2);
    assert_eq!(now.groups.iter().map(|g| g.people).sum::<usize>(), 8);
    // One of the two left it empty: the other one says where.
    let one = with(&[["V5", "Mother", "North", "1"], ["V5", "Father", "", "2"]])
        .look(&frame())
        .unwrap();
    assert_eq!(one.pairs.unwrap().two_places, 0);
    assert_eq!(
        one.groups.iter().find(|g| g.text == "North").unwrap().whole,
        2
    );
}

#[test]
fn a_row_that_only_has_codes_is_no_answer() {
    let now = with(&[["V3", "Father", "South", ""]])
        .look(&frame())
        .unwrap();
    assert_eq!((now.rows, now.only_codes), (6, 1));
    assert_eq!(now.pairs.unwrap().whole, 2);
}

#[test]
fn without_roles_two_answers_are_a_pair_and_the_side_of_a_half_is_not_known() {
    let no_role = Frame {
        role: None,
        ..frame()
    };
    let now = study(&PLAIN).pairs(&no_role);
    assert_eq!((now.whole, now.halves, now.by_role), (2, [0, 0, 2], [0, 0]));
    // The same when the column was chosen and its two roles were not given yet.
    let not_yet = Frame {
        roles: ["Mother".into(), String::new()],
        ..frame()
    };
    let now = study(&PLAIN).look(&not_yet).unwrap();
    assert_eq!(now.pairs.unwrap().halves, [0, 0, 2]);
    assert_eq!(now.role_answers, ["Father", "Mother"]);
    let at = now.role_columns.iter().position(|c| c == "Role").unwrap();
    assert_eq!(now.role_fits.len(), now.role_columns.len());
    // No sheet names anybody, so everybody is somebody else.
    assert!(now.role_fits[at].found.is_empty() && now.role_fits[at].others);
}

#[test]
fn roles_are_known_in_any_case_and_spacing() {
    let roles = Frame {
        roles: [" mother".into(), "FATHER ".into()],
        ..frame()
    };
    assert_eq!(study(&PLAIN).pairs(&roles).whole, 2);
}

#[test]
fn without_pairs_only_people_are_counted() {
    let now = study(&PLAIN)
        .look(&Frame {
            pair: None,
            ..frame()
        })
        .unwrap();
    assert!(now.pairs.is_none());
    assert_eq!(now.groups.iter().map(|g| g.people).sum::<usize>(), 6);
}

#[test]
fn a_column_that_could_name_people_is_neither_offered_nor_shown() {
    let rows =
        "code,phone,mail,region,q\n1,0100,a@x.org,N,1\n2,0101,b@x.org,N,2\n3,0102,b@x.org,S,2\n1,0103,a@x.org,S,2\n2,0104,a@x.org,N,1\n3,0105,a@x.org,N,1\n";
    let study = written(rows);
    let plain = Frame {
        pair: None,
        role: None,
        roles: Default::default(),
        group: None,
        person: Some("region".into()),
        expected: vec![],
    };
    let now = study.look(&plain).unwrap();
    assert_eq!(now.group_columns, ["q"]);
    for name in ["code", "phone", "mail", "region", "gone"] {
        let now = study
            .look(&Frame {
                group: Some(name.into()),
                ..plain.clone()
            })
            .unwrap();
        assert_eq!(
            (now.refused.as_slice(), now.groups.len()),
            (&["group".to_string()][..], 0),
            "{name}"
        );
        let now = study
            .look(&Frame {
                pair: Some("q".into()),
                role: Some(name.into()),
                ..plain.clone()
            })
            .unwrap();
        // Its answers are only compared with the two names that the person wrote.
        assert_eq!(now.refused.is_empty(), name != "gone", "{name}");
        assert!(now.role_answers.is_empty());
        assert!(now.columns.iter().any(|c| c == "phone"));
    }
    // The code of the pair is no place either.
    let same = study
        .look(&Frame {
            pair: Some("region".into()),
            group: Some("region".into()),
            person: None,
            ..plain.clone()
        })
        .unwrap();
    assert_eq!(same.refused, ["group"]);
}

#[test]
fn no_code_no_mail_and_no_answer_leaves_the_file() {
    let study = with(&[["V3", "Mother", "North", "7"], ["v-4", "", "South", "8"]]);
    let said = serde_json::to_string(&study.look(&frame()).unwrap()).unwrap();
    for hidden in ["V1", "V3", "v-4", "secret", "example.org"] {
        assert!(!said.contains(hidden), "{hidden}: {said}");
    }
}

#[test]
fn a_pair_column_that_is_gone_is_said() {
    let now = study(&PLAIN)
        .look(&Frame {
            pair: Some("Old".into()),
            ..frame()
        })
        .unwrap();
    assert!(now.pairs.is_none());
    assert_eq!(now.refused, ["pair"]);
    assert!(now.pair_columns.contains(&"Pair".to_string()));
}

#[test]
fn a_cell_that_says_no_answer_is_empty() {
    let now = with(&[
        ["NA", "Mother", "NA", "3"],
        ["V3", "Father", "South", "NA"],
        ["\u{200f}V4", "Mother", "South", "2"],
    ])
    .look(&frame())
    .unwrap();
    let pairs = now.pairs.unwrap();
    assert_eq!(
        (now.only_codes, pairs.unnamed, pairs.whole, pairs.codes),
        (1, 1, 3, 4)
    );
    assert_eq!(now.groups.last().unwrap().text, "");
}

#[test]
fn of_the_people_in_a_role_column_only_those_of_the_sheet_are_named() {
    let expected = Frame {
        expected: vec!["mother ".into(), "FATHER".into()],
        ..frame()
    };
    let fit = |study: &Study| {
        let now = study.look(&expected).unwrap();
        let at = now.role_columns.iter().position(|c| c == "Role").unwrap();
        // Not a word of anybody else, whoever it is.
        let told = serde_json::to_string(&now.role_fits).unwrap();
        assert!(!told.contains("Sara") && !told.contains("North"), "{told}");
        now.role_fits[at].clone()
    };
    let both = fit(&study(&PLAIN));
    assert_eq!(both.found, [Some("Mother".into()), Some("Father".into())]);
    assert!(!both.others);
    let stray: Vec<[&str; 4]> = vec![
        ["V5", "Sara 0100", "South", "1"],
        ["V5", "Mother", "South", "1"],
        ["V6", "Father", "South", "1"],
    ];
    let stray = fit(&with(&stray));
    assert_eq!(stray.found, both.found);
    assert!(stray.others);
    let one = study(&[
        ["V1", "Mother", "North", "4"],
        ["V2", "Mother", "North", "4"],
        ["V3", "Mother", "North", "4"],
    ]);
    assert_eq!(
        (fit(&one).found, fit(&one).others),
        (vec![Some("Mother".into()), None], false)
    );
}
