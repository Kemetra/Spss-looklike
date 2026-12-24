//! Every number shown on the "How we checked the numbers" page, recalculated with R.

use thesis_studio_core::number_checks::{agrees, all, run, CheckSource};
use thesis_studio_core::runtime::find_rscript_executable;

#[test]
fn every_published_number_is_reproduced() {
    let Some(r) = find_rscript_executable(None) else {
        assert!(
            std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none(),
            "R is required here but was not found"
        );
        eprintln!("SKIPPED: R is not installed");
        return;
    };
    for check in all().unwrap() {
        let result = run(&check.id, &r).unwrap();
        assert_eq!(result.values.len(), check.values.len());
        for (value, got) in check.values.iter().zip(&result.values) {
            assert!(
                got.ok,
                "{} {}[{}].{}: got {:?}, published {}",
                check.id, value.table, value.row, value.col, got.got, value.expected
            );
        }
    }
}

#[test]
fn a_different_number_is_never_called_equal() {
    assert!(agrees(CheckSource::Spss, "2.072", 2.0717));
    assert!(!agrees(CheckSource::Spss, "2.072", 2.0726));
    assert!(!agrees(CheckSource::Spss, "2.072", -2.0717));
    assert!(agrees(CheckSource::Nist, "21.0", 21.0 + 1e-8));
    assert!(!agrees(CheckSource::Nist, "21.0", 21.0 + 1e-6));
    assert!(!agrees(CheckSource::Python, "", 0.0));
}
