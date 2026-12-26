//! A person called «منى علي» has a temporary folder with a space and Arabic letters in its path.
#![cfg(unix)]

use std::fs;
use thesis_studio_core::data_analysis::DataAnalysisRequest;
use thesis_studio_core::runtime::find_rscript_executable;
use thesis_studio_core::AppService;

fn has_r() -> bool {
    let found = find_rscript_executable(None).is_some();
    if !found {
        assert!(std::env::var_os("THESIS_STUDIO_REQUIRE_R").is_none());
        eprintln!("SKIPPED: R is not installed");
    }
    found
}

/// The only test of this file: the folder is one for the whole program.
#[test]
fn r_works_in_a_temporary_folder_with_a_space_and_arabic_letters() {
    if !has_r() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let temporary = dir.path().join("منى علي").join("Temp");
    fs::create_dir_all(&temporary).unwrap();
    std::env::set_var("TMPDIR", &temporary);

    let data = dir.path().join("ردود.csv");
    fs::write(&data, "أ,ب\n1,2\n2,3\n3,5\n4,4\n5,7\n6,5\n").unwrap();
    let app = AppService::open_in_memory(None).unwrap();
    let open = app
        .open_dataset(data.to_str().unwrap(), None, None, None)
        .unwrap();
    let request: DataAnalysisRequest = serde_json::from_value(serde_json::json!({
        "token": open.token, "analysis": "correlation", "variables": ["V1", "V2"],
    }))
    .unwrap();
    let result = app
        .run_data_analysis(&request)
        .map_err(|e| e.to_string())
        .unwrap();
    assert_eq!(result.rows_total, 6);
    assert_eq!(fs::read_dir(&temporary).unwrap().count(), 0);
}
