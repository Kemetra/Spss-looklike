//! A whole study in one file: what goes along, what stays behind and is named, and what is refused.

use serde_json::{json, Map, Value};
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use tempfile::TempDir;
use thesis_studio_core::security::sha256_bytes;
use thesis_studio_core::service::AppService;
use thesis_studio_core::study_pack::{open, save, DataFile, Found, Sought, State, LIST};
use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

fn find(files: &[Sought], beside: Option<&Path>) -> Vec<Found> {
    let service = AppService::open_in_memory(None).unwrap();
    service.find_study_files(files, beside)
}

fn sought(path: impl Into<String>, sha: &str) -> Sought {
    Sought {
        path: path.into(),
        known: vec![sha.to_string()],
        tables: vec![],
    }
}

/// A made-up study on a computer of its own: two data files with one name in two folders, and a third one.
struct Study {
    disk: TempDir,
}

impl Study {
    fn new() -> Self {
        let disk = TempDir::new().unwrap();
        for (path, text) in [
            ("first/answers.csv", "score,sex\n1,f\n2,m\n"),
            ("second/answers.csv", "score,sex\n3,f\n4,m\n"),
            ("إجابات المعلمين.csv", "الدرجة\n5\n6\n"),
        ] {
            let path = disk.path().join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        }
        Self { disk }
    }

    fn at(&self, path: &str) -> PathBuf {
        self.disk.path().join(path)
    }

    fn text(&self, path: &str) -> String {
        self.at(path).to_string_lossy().into_owned()
    }

    fn sha(&self, path: &str) -> String {
        sha256_bytes(&fs::read(self.at(path)).unwrap())
    }

    fn doc(&self) -> Value {
        let work = |path: &str| json!({ "source": { "type": "file", "path": self.text(path) }, "sha256": self.sha(path), "fileName": "x" });
        json!({
            "format": "thesis-studio-output", "v": 2, "savedAt": "2026-12-27T10:00:00.000Z",
            "work": work("first/answers.csv"),
            "data": { "open": "a", "all": [
                { "id": "a", "work": work("first/answers.csv") },
                { "id": "b", "work": work("second/answers.csv"), "combined": { "times": [{ "path": self.text("إجابات المعلمين.csv") }] } },
            ] },
            "items": [
                { "id": "r", "kind": "analysis", "made": { "work": work("second/answers.csv") } },
                { "id": "s", "kind": "script", "code": "path <- 1" },
            ],
            "plans": [{ "id": "p", "text": "{\"path\":\"a/stays\"}", "rest": { "work": work("first/answers.csv") } }],
            "screens": [{ "title": "Mine", "values": { "y": { "mode": "columns", "columns": ["score"] } } }],
            "later": { "path": "C:\\Users\\Someone\\new.csv" },
        })
    }

    fn file(&self, path: &str, goes: bool) -> DataFile {
        let about = json!({ "entries": [path], "goes": goes });
        DataFile {
            paths: vec![self.text(path)],
            sha256: goes.then(|| self.sha(path)),
            about: about.as_object().unwrap().clone(),
        }
    }

    fn all(&self, goes: bool) -> Vec<DataFile> {
        let names = [
            "first/answers.csv",
            "second/answers.csv",
            "إجابات المعلمين.csv",
        ];
        names.map(|n| self.file(n, goes)).to_vec()
    }

    fn pack(&self, files: &[DataFile]) -> PathBuf {
        let dest = self.at("رسالتي.tsmove");
        let about = json!({ "results": [{ "id": "r" }] });
        let about = about.as_object().unwrap().clone();
        save(&dest, "رسالتي", self.doc(), files, about).unwrap();
        dest
    }
}

/// The files of a pack by name.
fn inside(pack: &Path) -> Vec<(String, Vec<u8>)> {
    let mut zip = ZipArchive::new(fs::File::open(pack).unwrap()).unwrap();
    (0..zip.len())
        .map(|i| {
            let mut entry = zip.by_index(i).unwrap();
            let mut bytes = vec![];
            entry.read_to_end(&mut bytes).unwrap();
            (entry.name().unwrap().to_string(), bytes)
        })
        .collect()
}

fn list_of(pack: &Path) -> Value {
    let all = inside(pack);
    serde_json::from_slice(&all.iter().find(|(n, _)| n == LIST).unwrap().1).unwrap()
}

/// The same pack after someone changed it.
fn changed(pack: &Path, change: impl Fn(&mut Vec<(String, Vec<u8>)>)) {
    let mut all = inside(pack);
    change(&mut all);
    let mut zip = ZipWriter::new(Cursor::new(vec![]));
    for (name, bytes) in all {
        zip.start_file(name, SimpleFileOptions::default()).unwrap();
        zip.write_all(&bytes).unwrap();
    }
    fs::write(pack, zip.finish().unwrap().into_inner()).unwrap();
}

/// The same pack with another list.
fn relisted(pack: &Path, change: impl Fn(&mut Value)) {
    changed(pack, |all| {
        let (_, bytes) = all.iter_mut().find(|(n, _)| n == LIST).unwrap();
        let mut list: Value = serde_json::from_slice(bytes).unwrap();
        change(&mut list);
        *bytes = serde_json::to_vec(&list).unwrap();
    });
}

fn code(error: impl ToString) -> String {
    let text = error.to_string();
    let mut parts = text.split('|').skip(1);
    parts.next().unwrap_or(&text).to_string()
}

/// Opening fails with this code and leaves nothing behind.
fn refused(pack: &Path, wanted: &str) {
    let there = TempDir::new().unwrap();
    assert_eq!(code(open(pack, there.path()).unwrap_err()), wanted);
    assert_eq!(fs::read_dir(there.path()).unwrap().count(), 0, "{wanted}");
}

#[test]
fn a_whole_study_arrives_on_another_computer() {
    let study = Study::new();
    let before = study.doc();
    let pack = study.pack(&study.all(true));
    let there = TempDir::new().unwrap();
    let arrived = open(&pack, there.path()).unwrap();
    let folder = there.path().join("رسالتي");
    assert_eq!(Path::new(&arrived.folder), folder);
    assert_eq!(Path::new(&arrived.thesis), folder.join("رسالتي.tsout"));
    assert_eq!(arrived.files, 3);

    let same = |name: &str, from: &str| {
        assert_eq!(
            fs::read(folder.join(name)).unwrap(),
            fs::read(study.at(from)).unwrap()
        );
        folder.join(name).to_string_lossy().into_owned()
    };
    let first = same("answers.csv", "first/answers.csv");
    let second = same("answers (2).csv", "second/answers.csv");
    let third = same("إجابات المعلمين.csv", "إجابات المعلمين.csv");
    assert_eq!(fs::read_dir(&folder).unwrap().count(), 4);

    // The thesis says all that it said, with the new places.
    let doc: Value = serde_json::from_slice(&fs::read(&arrived.thesis).unwrap()).unwrap();
    let mut wanted = before;
    wanted["work"]["source"]["path"] = json!(first);
    wanted["data"]["all"][0]["work"]["source"]["path"] = json!(first);
    wanted["data"]["all"][1]["work"]["source"]["path"] = json!(second);
    wanted["data"]["all"][1]["combined"]["times"][0]["path"] = json!(third);
    wanted["items"][0]["made"]["work"]["source"]["path"] = json!(second);
    // What is left of an approved plan goes on there.
    wanted["plans"][0]["rest"]["work"]["source"]["path"] = json!(first);
    wanted["later"]["path"] = json!("new.csv");
    assert_eq!(doc, wanted);
}

#[test]
fn nothing_goes_along_unasked_and_the_list_says_so() {
    let study = Study::new();
    let pack = study.pack(&study.all(false));
    let all = inside(&pack);
    let names: Vec<&str> = all.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names, ["رسالتي.tsout", LIST]);
    // The folders of this computer are nowhere in it.
    let home = study.disk.path().file_name().unwrap().to_string_lossy();
    for (name, bytes) in &all {
        let text = String::from_utf8_lossy(bytes);
        assert!(
            !text.contains(&*home) && !text.contains("Someone"),
            "{name}: {text}"
        );
    }
    let list = list_of(&pack);
    assert_eq!(list["format"], "thesis-studio-move");
    assert_eq!(
        list["engine"],
        json!(thesis_studio_core::data_analysis::ENGINE)
    );
    assert_eq!(list["results"][0]["id"], "r");
    assert_eq!(list["study"]["sha256"], json!(sha256_bytes(&all[0].1)));
    assert_eq!(list["data"].as_array().unwrap().len(), 3);
    assert_eq!(list["data"][1]["file"], "answers (2).csv");
    assert_eq!(list["data"][1]["sha256"], Value::Null);
    assert_eq!(list["data"][1]["entries"][0], "second/answers.csv");

    // There the thesis knows only the name. No file of that folder is the one that changed in its place.
    let there = TempDir::new().unwrap();
    let arrived = open(&pack, there.path()).unwrap();
    assert_eq!(arrived.files, 0);
    let doc: Value = serde_json::from_slice(&fs::read(&arrived.thesis).unwrap()).unwrap();
    let place = &doc["items"][0]["made"]["work"]["source"]["path"];
    assert_eq!(place, "answers (2).csv");
}

#[test]
fn a_second_opening_never_touches_the_first() {
    let study = Study::new();
    let pack = study.pack(&study.all(true));
    let there = TempDir::new().unwrap();
    let first = open(&pack, there.path()).unwrap();
    fs::write(&first.thesis, "work of a week").unwrap();
    let second = open(&pack, there.path()).unwrap();
    assert_eq!(Path::new(&second.folder), there.path().join("رسالتي (2)"));
    assert_eq!(fs::read_to_string(&first.thesis).unwrap(), "work of a week");
    let doc = fs::read_to_string(&second.thesis).unwrap();
    assert!(doc.contains("رسالتي (2)"));
}

#[test]
fn a_file_that_changed_or_went_is_not_taken() {
    let study = Study::new();
    let files = study.all(true);
    let dest = study.at("x.tsmove");
    fs::write(&dest, "an older pack").unwrap();
    let doc = study.doc();
    let tries = |wanted: &str| {
        let e = save(&dest, "x", doc.clone(), &files, Map::new()).unwrap_err();
        assert_eq!(code(e), wanted);
        assert_eq!(fs::read_to_string(&dest).unwrap(), "an older pack");
        // Nothing half-written stays either.
        let there = fs::read_dir(study.disk.path()).unwrap().flatten();
        assert_eq!(there.count(), 4);
    };
    fs::write(study.at("second/answers.csv"), "score,sex\n9,f\n").unwrap();
    tries("study_file_changed");
    fs::remove_file(study.at("second/answers.csv")).unwrap();
    tries("study_file_gone");
}

#[test]
fn the_pack_takes_only_its_own_ending_and_data() {
    let study = Study::new();
    let own = study.at("first/answers.csv");
    let e = save(&own, "x", study.doc(), &[], Map::new()).unwrap_err();
    assert!(e.to_string().contains(".tsmove"));
    // A thesis that somebody made can name any file of this computer as its data.
    fs::write(study.at("id_rsa"), "secret").unwrap();
    let e = save(
        &study.at("x.tsmove"),
        "x",
        study.doc(),
        &[study.file("id_rsa", true)],
        Map::new(),
    );
    assert_eq!(code(e.unwrap_err()), "study_unsafe");
}

#[test]
fn what_does_not_agree_with_its_list_is_refused() {
    let study = Study::new();
    let pack = || study.pack(&study.all(true));
    changed(&pack(), |all| all[1].1[0] ^= 1);
    refused(&study.at("رسالتي.tsmove"), "study_damaged");
    // Longer than it says, with the same beginning.
    changed(&pack(), |all| all[1].1.push(b'\n'));
    refused(&study.at("رسالتي.tsmove"), "study_damaged");
    // A file with a fingerprint and no size would else be left out without a word.
    relisted(&pack(), |list| list["data"][0]["size"] = Value::Null);
    refused(&study.at("رسالتي.tsmove"), "study_damaged");
    changed(&pack(), |all| drop(all.remove(2)));
    refused(&study.at("رسالتي.tsmove"), "study_damaged");
    changed(&pack(), |all| all[0].1.push(b' '));
    refused(&study.at("رسالتي.tsmove"), "study_damaged");
    // A copy that stopped half-way, and files of other kinds.
    let whole = fs::read(pack()).unwrap();
    fs::write(study.at("half.tsmove"), &whole[..whole.len() / 2]).unwrap();
    refused(&study.at("half.tsmove"), "study_unreadable");
    fs::write(study.at("text.tsmove"), "score\n1\n").unwrap();
    refused(&study.at("text.tsmove"), "study_unreadable");
    changed(&pack(), |all| all.retain(|(n, _)| n != LIST));
    refused(&study.at("رسالتي.tsmove"), "study_unreadable");
    refused(&study.at("nowhere.tsmove"), "file_not_found");
}

#[test]
fn a_pack_of_a_newer_version_waits_for_an_update() {
    let study = Study::new();
    let pack = study.pack(&study.all(true));
    relisted(&pack, |list| list["v"] = json!(2));
    refused(&pack, "study_newer");

    // The same for a newer thesis in a pack that is known.
    let pack = study.pack(&study.all(true));
    let mut doc = study.doc();
    doc["v"] = json!(3);
    let bytes = serde_json::to_vec(&doc).unwrap();
    changed(&pack, |all| all[0].1 = bytes.clone());
    relisted(&pack, |list| {
        list["study"]["sha256"] = json!(sha256_bytes(&bytes));
        list["study"]["size"] = json!(bytes.len());
    });
    refused(&pack, "output_newer");
}

#[test]
fn a_name_never_leads_out_of_the_folder() {
    let study = Study::new();
    for name in [
        "../answers.csv",
        "..\\answers.csv",
        "/tmp/answers.csv",
        "C:\\answers.csv",
        "a/b.csv",
        "run.exe",
        "macro.R",
        ".csv",
        "answers.csv.",
        "answers.csv ",
        "nul.csv",
        "COM1.csv",
        "a\n.csv",
        "a.csv:b.csv",
        "",
    ] {
        let pack = study.pack(&study.all(true));
        changed(&pack, |all| all[1].0 = name.to_string());
        relisted(&pack, |list| list["data"][0]["file"] = json!(name));
        refused(&pack, "study_unsafe");
        // A name of a file that stayed behind goes into the thesis.
        let pack = study.pack(&study.all(false));
        relisted(&pack, |list| list["data"][0]["file"] = json!(name));
        refused(&pack, "study_unsafe");
        let pack = study.pack(&study.all(true));
        relisted(&pack, |list| list["study"]["file"] = json!(name));
        refused(&pack, "study_unsafe");
    }
    // Two names that are one on Windows.
    let pack = study.pack(&study.all(true));
    relisted(&pack, |list| list["data"][1]["file"] = json!("ANSWERS.csv"));
    refused(&pack, "study_damaged");
}

#[test]
fn a_link_in_the_pack_is_no_file() {
    let study = Study::new();
    let pack = study.pack(&study.all(true));
    let target = "/etc/passwd";
    // The list knows the link, so its fingerprint is the right one.
    relisted(&pack, |list| {
        list["data"][0]["sha256"] = json!(sha256_bytes(target.as_bytes()));
        list["data"][0]["size"] = json!(target.len());
    });
    let all = inside(&pack);
    let mut zip = ZipWriter::new(Cursor::new(vec![]));
    for (name, bytes) in &all {
        let options = SimpleFileOptions::default();
        if name == "answers.csv" {
            zip.add_symlink(name, target, options).unwrap();
        } else {
            zip.start_file(name, options).unwrap();
            zip.write_all(bytes).unwrap();
        }
    }
    fs::write(&pack, zip.finish().unwrap().into_inner()).unwrap();
    refused(&pack, "study_damaged");
}

#[test]
fn a_small_pack_cannot_grow_without_end() {
    let study = Study::new();
    // It says that it is small and unpacks to a lot.
    let pack = study.pack(&study.all(true));
    changed(&pack, |all| all[1].1 = vec![b'a'; 8 << 20]);
    refused(&pack, "study_damaged");
    // It says how large it is, which is more than the app reads.
    let large = vec![b'a'; 101 << 20];
    changed(&pack, |all| {
        let mut list: Value = serde_json::from_slice(&all[4].1).unwrap();
        list["data"][0]["sha256"] = json!(sha256_bytes(&large));
        list["data"][0]["size"] = json!(large.len());
        all[4].1 = serde_json::to_vec(&list).unwrap();
        all[1].1 = large.clone();
    });
    refused(&pack, "study_too_large");
    // The files are each small enough, and too much together.
    relisted(&pack, |list| {
        let one = list["data"][0].clone();
        let many = (0..11).map(|i| {
            let mut one = one.clone();
            one["file"] = json!(format!("{i}.csv"));
            one["size"] = json!(100 << 20);
            one
        });
        list["data"] = many.collect();
    });
    refused(&pack, "study_too_large");
    // A size that no computer has.
    relisted(&pack, |list| list["data"][0]["size"] = json!(u64::MAX));
    refused(&pack, "study_too_large");
    relisted(&pack, |list| list["study"]["size"] = json!(u64::MAX));
    refused(&pack, "study_too_large");
    // More files than any study.
    let pack = study.pack(&study.all(false));
    relisted(&pack, |list| {
        let one = list["data"][0].clone();
        let many = (0..300).map(|i| {
            let mut one = one.clone();
            one["file"] = json!(format!("{i}.csv"));
            one
        });
        list["data"] = many.collect();
    });
    refused(&pack, "study_too_large");
    // A list of nothing but small things, which would take many times its size in memory.
    let many = |n: usize| Value::from(vec![json!({}); n]);
    let pack = study.pack(&study.all(false));
    relisted(&pack, |list| list["results"] = many(100_001));
    refused(&pack, "study_too_large");
    // What could not be opened is not written.
    let about = json!({ "results": many(100_001) });
    let about = about.as_object().unwrap().clone();
    let dest = study.at("much.tsmove");
    let error = save(&dest, "x", study.doc(), &[], about).unwrap_err();
    assert_eq!(
        (code(error), dest.exists()),
        ("study_too_large".into(), false)
    );
    // The file itself is larger than all that can be in it.
    #[cfg(unix)]
    {
        let empty = fs::File::create(&dest).unwrap();
        empty.set_len((1 << 30) + (25 << 20)).unwrap();
        refused(&dest, "study_too_large");
    }
    // A register of many entries.
    let pack = study.pack(&study.all(false));
    changed(&pack, |all| {
        all.extend((0..60_000).map(|i| (format!("{i}{}", "x".repeat(60)), vec![])));
    });
    refused(&pack, "study_unreadable");
}

#[test]
fn the_folder_that_was_chosen_can_be_out_of_reach() {
    let study = Study::new();
    let pack = study.pack(&study.all(true));
    let e = open(&pack, &study.at("nowhere")).unwrap_err();
    assert_eq!(code(e), "study_unpack_failed");
}

fn states(files: &[Sought], beside: Option<&Path>) -> Vec<State> {
    let all = find(files, beside).into_iter();
    all.map(|f| f.state).collect()
}

#[test]
fn each_data_file_is_looked_for_in_its_place_and_then_beside_the_thesis() {
    use State::*;
    let study = Study::new();
    let sought_in = |path: &str, sha: &str| sought(study.text(path), sha);
    let (first, second) = (
        study.sha("first/answers.csv"),
        study.sha("second/answers.csv"),
    );
    let there = study.at("there");
    fs::create_dir(&there).unwrap();
    let files = [
        sought_in("first/answers.csv", &first),
        sought_in("second/answers.csv", &first),
        sought_in("third/answers.csv", &second),
    ];
    assert_eq!(states(&files, Some(&there)), [Here, Changed, Gone]);
    // Another file under the same name is not taken for it, and the page can say that it is another one.
    fs::write(there.join("answers.csv"), "score,sex\n9,m\n").unwrap();
    assert_eq!(states(&files, Some(&there)), [Here, Changed, Other]);
    // A copy of a file that the thesis has already is no answer to where this one is.
    fs::copy(study.at("first/answers.csv"), there.join("answers.csv")).unwrap();
    assert_eq!(states(&files, Some(&there)), [Here, Changed, Gone]);
    fs::copy(study.at("second/answers.csv"), there.join("answers.csv")).unwrap();
    let found = find(&files, Some(&there));
    assert_eq!(found[2].state, Beside);
    assert_eq!(
        found[2].path.as_deref(),
        Some(&*there.join("answers.csv").to_string_lossy())
    );
    assert_eq!(states(&files, None), [Here, Changed, Gone]);
    // From another system, and as the pack itself writes them.
    let files = [
        sought("C:\\Users\\Someone\\answers.csv", &second),
        sought("answers.csv", &second),
        sought("..\\..", &second),
        sought("", &second),
    ];
    assert_eq!(states(&files, Some(&there)), [Beside, Beside, Gone, Gone]);
    // A bare name is nothing in the folder that the app was started from.
    let own = sought(
        "Cargo.toml",
        &sha256_bytes(&fs::read("Cargo.toml").unwrap()),
    );
    assert_eq!(states(&[own], Some(&there)), [Gone]);
    let service = AppService::open_in_memory(None).unwrap();
    let error = service.open_dataset("tests/data/files/README.md", None, None, None);
    assert_eq!(code(error.unwrap_err()), "file_not_found");
}

#[test]
fn two_files_of_one_name_are_told_apart_by_what_is_in_them() {
    use State::*;
    let study = Study::new();
    let pack = study.pack(&study.all(false));
    let there = TempDir::new().unwrap();
    let folder = open(&pack, there.path()).unwrap().folder;
    let folder = Path::new(&folder);
    let (first, second) = (
        study.sha("first/answers.csv"),
        study.sha("second/answers.csv"),
    );
    let files = [
        sought("answers.csv", &first),
        sought("answers (2).csv", &second),
    ];
    let place = |found: &Found| {
        let path = found.path.as_deref().map(Path::new);
        path.map(|p| p.file_name().unwrap().to_string_lossy().into_owned())
    };
    // The person cannot know which one was the second, and puts them there the other way round.
    let put = |from: &str, to: &str| fs::copy(study.at(from), folder.join(to)).unwrap();
    put("first/answers.csv", "answers (2).csv");
    put("second/answers.csv", "answers.csv");
    let found = find(&files, Some(folder));
    assert_eq!((found[0].state, found[1].state), (Beside, Beside));
    assert_eq!(place(&found[0]).unwrap(), "answers (2).csv");
    assert_eq!(place(&found[1]).unwrap(), "answers.csv");
    // Only one of them came, under the name that it always had.
    fs::remove_file(folder.join("answers (2).csv")).unwrap();
    assert_eq!(states(&files, Some(folder)), [Gone, Beside]);
    assert_eq!(states(&files[..1], Some(folder)), [Other]);
    // Another number is looked into as well, another name is not.
    fs::remove_file(folder.join("answers.csv")).unwrap();
    put("first/answers.csv", "Answers(11).CSV");
    put("second/answers.csv", "answers (new).csv");
    assert_eq!(states(&files, Some(folder)), [Beside, Gone]);
    // Only the file with the very name that the thesis has is worth a word when it holds something else.
    fs::write(folder.join("Answers(11).CSV"), "score,sex\n9,m\n").unwrap();
    assert_eq!(states(&files, Some(folder)), [Gone, Gone]);
}

#[test]
fn a_folder_full_of_copies_is_not_read_without_end() {
    use State::*;
    let study = Study::new();
    let folder = study.at("copies");
    fs::create_dir(&folder).unwrap();
    let copy = |n: usize| folder.join(format!("answers ({n}).csv"));
    (10..30).for_each(|n| fs::write(copy(n), format!("score,sex\n{n},m\n")).unwrap());
    fs::copy(study.at("first/answers.csv"), copy(30)).unwrap();
    let files = [sought("answers.csv", &study.sha("first/answers.csv"))];
    assert_eq!(states(&files, Some(&folder)), [Gone]);
    fs::remove_file(copy(10)).unwrap();
    assert_eq!(states(&files, Some(&folder)), [Beside]);
}

#[test]
fn a_place_that_the_page_did_not_list_leads_to_no_file_of_the_pack() {
    let study = Study::new();
    // What a newer version saved, in two folders that have a file of one name as well.
    let mut doc = study.doc();
    let [mine, other] = ["later/answers.csv", "last/answers.csv"].map(|p| study.text(p));
    doc["later"] = json!([{ "path": mine }, { "path": other }, { "path": mine }]);
    let dest = study.at("رسالتي.tsmove");
    save(&dest, "رسالتي", doc, &study.all(true), Default::default()).unwrap();
    let there = TempDir::new().unwrap();
    let arrived = open(&dest, there.path()).unwrap();
    let doc: Value = serde_json::from_slice(&fs::read(&arrived.thesis).unwrap()).unwrap();
    let names = [0, 1, 2].map(|i| doc["later"][i]["path"].as_str().unwrap().to_string());
    assert_eq!(
        names,
        ["answers (3).csv", "answers (4).csv", "answers (3).csv"]
    );
    let own = doc["data"]["all"][1]["work"]["source"]["path"].as_str();
    assert!(own.unwrap().ends_with("answers (2).csv") && Path::new(own.unwrap()).is_file());
}

#[test]
fn a_file_that_was_only_saved_again_is_still_the_same() {
    use State::*;
    let study = Study::new();
    let service = AppService::open_in_memory(None).unwrap();
    let path = study.text("first/answers.csv");
    let read = service.open_dataset(&path, None, None, None).unwrap();
    let then: Value = json!({ "path": path, "known": [read.sha256], "tables": [{ "sheet": null, "encoding": null, "contents": read.contents }] });
    let known: Sought = serde_json::from_value(then.clone()).unwrap();
    let there = study.at("there");
    fs::create_dir(&there).unwrap();
    let again = "score,sex,\r\n1,f,\r\n2,m\r\n";
    fs::write(&path, again).unwrap();
    assert_eq!(states(std::slice::from_ref(&known), None), [Here]);
    // What goes into the pack is the file as it is now.
    let now = find(std::slice::from_ref(&known), None);
    assert_eq!(
        now[0].sha256.as_deref(),
        Some(&*sha256_bytes(again.as_bytes()))
    );
    fs::rename(&path, there.join("answers.csv")).unwrap();
    assert_eq!(states(std::slice::from_ref(&known), Some(&there)), [Beside]);
    // One of two tables that were read from it is another one now.
    let mut two = then;
    let other = json!({ "sheet": null, "encoding": null, "contents": "another" });
    two["tables"].as_array_mut().unwrap().push(other);
    let two: Sought = serde_json::from_value(two).unwrap();
    assert_eq!(states(&[two], Some(&there)), [Other]);
    // Older work knows the bytes only.
    let old = sought(path, &read.sha256);
    assert_eq!(states(&[old], Some(&there)), [Other]);
}
