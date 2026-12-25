//! Reading R's own commands into forms. Skipped where R is not installed.

use std::fs;
use std::path::PathBuf;
use tempfile::tempdir;
use thesis_studio_core::r_commands::{forms, list, CommandForm, OptionKind};
use thesis_studio_core::runtime::find_rscript_executable;

fn r() -> Option<PathBuf> {
    let found = find_rscript_executable(None);
    assert!(
        found.is_some() || std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none(),
        "R was not found"
    );
    found
}

fn names(form: &CommandForm) -> Vec<&str> {
    form.options.iter().map(|o| o.name.as_str()).collect()
}

#[test]
fn lists_the_commands_a_person_would_type() {
    let Some(r) = r() else { return };
    let dir = tempdir().unwrap();
    let all = list(&r, &dir.path().join("مكتبات")).unwrap();
    let find = |library: &str, name: &str| {
        all.iter()
            .find(|c| c.library == library && c.name == name)
            .map(|c| c.title.as_str())
    };
    assert!(find("stats", "t.test").unwrap().contains("t-Test"));
    assert!(find("base", "mean").is_some());
    // A hidden version of a command, a data set and an operator are not commands to pick.
    assert_eq!(find("stats", "t.test.default"), None);
    assert_eq!(find("datasets", "iris"), None);
    assert_eq!(find("base", "+"), None);
}

#[test]
fn a_command_with_two_uses_gets_two_forms() {
    let Some(r) = r() else { return };
    let dir = tempdir().unwrap();
    let found = forms("stats", "t.test", &r, dir.path()).unwrap();
    let [columns, formula] = &found[..] else {
        panic!("{found:?}")
    };
    assert_eq!((&*columns.id, &*formula.id), ("columns", "formula"));
    let option = |form: &CommandForm, name: &str| {
        form.options
            .iter()
            .find(|o| o.name == name)
            .unwrap()
            .clone()
    };
    let x = option(columns, "x");
    assert_eq!(x.kind, OptionKind::None);
    assert!(x.about.contains("numeric vector"), "{}", x.about);
    let side = option(columns, "alternative");
    assert_eq!(side.kind, OptionKind::Choice);
    assert_eq!(side.choices, ["two.sided", "less", "greater"]);
    assert_eq!(option(columns, "paired").kind, OptionKind::YesNo);
    // The formula version accepts these although its own list does not say so.
    let level = option(formula, "conf.level");
    assert_eq!((level.kind, &*level.usual), (OptionKind::Number, "0.95"));
    let shown = names(formula);
    assert!(!shown.contains(&"paired") && !shown.contains(&"y"));
    assert_eq!(shown.last(), Some(&"..."));
}

#[test]
fn plain_commands_built_in_commands_and_commands_without_options() {
    let Some(r) = r() else { return };
    let dir = tempdir().unwrap();
    let one = |library: &str, name: &str| {
        let found = forms(library, name, &r, dir.path()).unwrap();
        assert_eq!(found.len(), 1, "{found:?}");
        found.into_iter().next().unwrap()
    };
    let lm = one("stats", "lm");
    assert_eq!(names(&lm)[..2], ["formula", "data"]);
    assert_eq!(names(&one("base", "sum")), ["...", "na.rm"]);
    assert!(one("base", "Sys.time").options.is_empty());
}

#[test]
fn unknown_commands_are_refused_and_names_are_never_run() {
    let Some(r) = r() else { return };
    let dir = tempdir().unwrap();
    let trap = dir.path().join("trap").display().to_string();
    let code = format!("t.test; file.create('{}')", trap.replace('\\', "/"));
    for (library, name) in [
        ("stats", "no.such.command"),
        ("nosuchlibrary", "t.test"),
        ("stats", code.as_str()),
        ("stats; quit()", "t.test"),
        ("stats", ""),
    ] {
        let error = forms(library, name, &r, dir.path())
            .unwrap_err()
            .to_string();
        assert!(error.contains("command_not_found"), "{error}");
    }
    assert!(fs::metadata(trap).is_err());
}
