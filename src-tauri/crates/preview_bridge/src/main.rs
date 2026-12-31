//! DEV / E2E ONLY local JSON bridge bound strictly to 127.0.0.1.
//! Dispatches to the exact same `thesis_studio_core::AppService` used by Tauri commands
//! so Playwright Chromium verification tests the real React UI + real Rust core + real SQLite.
//! Never compiled into or started by the main desktop Tauri executable.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use thesis_studio_ai::{Assistant, Connection, Provider, Task};
use thesis_studio_core::data_analysis::DataAnalysisRequest;
use thesis_studio_core::export_docs::SimpleDoc;
use thesis_studio_core::file_now::KnownFile;
use thesis_studio_core::look::Look;
use thesis_studio_core::models::{
    ComparisonSpec, ExplainerRequest, ManifestGenerationRequest, RunRequest,
};
use thesis_studio_core::prepare::Preparation;
use thesis_studio_core::AppService;
use thesis_studio_link::Link;

fn env_or(key: &str, default: &str) -> String {
    std::env::var(key).unwrap_or_else(|_| default.to_string())
}

fn demo_fixtures() -> Vec<Value> {
    let raw = env_or("THESIS_STUDIO_DEMO_FIXTURES", "");
    if raw.trim().is_empty() {
        return vec![];
    }
    raw.split(';')
        .filter_map(|entry| {
            let (label, path) = entry.split_once('=')?;
            Some(json!({ "label": label.trim(), "path": path.trim() }))
        })
        .collect()
}

/// The optional AI assistant's commands, or `None` when `cmd` is not one of them.
fn dispatch_ai(ai: &Assistant, cmd: &str, args: &Value) -> Option<Result<Value, String>> {
    fn arg<T: serde::de::DeserializeOwned>(args: &Value, name: &str) -> Result<T, String> {
        serde_json::from_value(args[name].clone()).map_err(|e| format!("{name}: {e}"))
    }
    let provider = || arg::<Provider>(args, "provider");
    let connection = || arg::<Connection>(args, "connection");
    let task = || arg::<Task>(args, "task");
    let run = || -> Result<Value, String> {
        Ok(match cmd {
            "ai_has_key" => json!(ai.keys.exists(provider()?)?),
            "ai_save_key" => json!(ai.keys.save(provider()?, &arg::<String>(args, "key")?)?),
            "ai_delete_key" => json!(ai.keys.delete(provider()?)?),
            "ai_models" => json!(ai.models(&connection()?)?),
            "ai_preview" => json!(task()?.preview()?),
            _ => json!(ai.ask(&connection()?, &task()?)?),
        })
    };
    matches!(
        cmd,
        "ai_has_key" | "ai_save_key" | "ai_delete_key" | "ai_models" | "ai_preview" | "ai_ask"
    )
    .then(run)
}

/// The way for an assistant app, or `None` when `cmd` is not one of its commands.
fn dispatch_link(link: &Link, cmd: &str, args: &Value) -> Option<Result<Value, String>> {
    let run = || -> Result<Value, String> {
        Ok(match cmd {
            "link_start" => json!(link.start()?),
            "link_stop" => json!(link.stop()),
            "link_server" => json!(link.server()?),
            "link_take" => json!(link.take()),
            "link_answer" => json!(link.answer(
                args["id"].as_u64().ok_or("id")?,
                serde_json::from_value(args["answer"].clone()).map_err(|e| e.to_string())?,
            )),
            _ => {
                let dest = Path::new(args["dest"].as_str().ok_or("dest")?);
                link.save_extension(dest)?;
                thesis_studio_core::output_file::remember(dest);
                Value::Null
            }
        })
    };
    matches!(
        cmd,
        "link_start" | "link_stop" | "link_take" | "link_answer" | "link_extension" | "link_server"
    )
    .then(run)
}

/// Scripts and R libraries, or `None` when `cmd` is not one of their commands.
fn dispatch_scripts(svc: &AppService, cmd: &str, args: &Value) -> Option<Result<Value, String>> {
    let text = |k: &str| args[k].as_str().unwrap_or_default();
    let run = || -> Result<Value, String> {
        Ok(match cmd {
            "start_script" => {
                json!(svc.start_script(text("code").into(), args["token"].as_str())?)
            }
            "start_library_job" => {
                let action =
                    serde_json::from_value(args["action"].clone()).map_err(|e| e.to_string())?;
                let names =
                    serde_json::from_value(args["names"].clone()).map_err(|e| e.to_string())?;
                json!(svc.start_library_job(action, names)?)
            }
            "get_r_job" => json!(svc.r_job()),
            "stop_r_job" => json!(svc.stop_r_job()),
            "save_script_file" => json!(svc.save_script_file(text("name"), text("destPath"))?),
            "list_libraries" => json!(svc.list_libraries()?),
            "list_commands" => json!(svc.list_commands()?),
            "command_forms" => json!(svc.command_forms(text("library"), text("name"))?),
            "read_script_file" => json!(svc.read_script_file(text("path"))?),
            _ => json!(svc.write_script_file(text("path"), text("code"))?),
        })
    };
    matches!(
        cmd,
        "start_script"
            | "start_library_job"
            | "get_r_job"
            | "stop_r_job"
            | "save_script_file"
            | "list_libraries"
            | "list_commands"
            | "command_forms"
            | "read_script_file"
            | "write_script_file"
    )
    .then(run)
}

fn dispatch(svc: &AppService, cmd: &str, args: &Value) -> Result<Value, String> {
    let s = |k: &str| args.get(k).and_then(|v| v.as_str()).map(|x| x.to_string());
    let req_s = |k: &str| s(k).ok_or_else(|| format!("Missing arg '{k}'"));
    let reading = || -> Result<Option<thesis_studio_core::table_file::Reading>, String> {
        let given = args.get("reading").cloned().unwrap_or_default();
        serde_json::from_value(given).map_err(|e| e.to_string())
    };
    let run = args["run"].as_str();
    let out: Result<Value, String> = match cmd {
        "list_workspaces" => {
            serde_json::to_value(svc.list_workspaces().map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())
        }
        "list_demo_fixtures" => Ok(Value::Array(demo_fixtures())),
        "register_workspace" => serde_json::to_value(
            svc.register_workspace(&req_s("rootPath")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "get_workspace_overview" => serde_json::to_value(
            svc.get_workspace_overview(&req_s("workspaceId")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "get_runtime_snapshot" => {
            serde_json::to_value(svc.get_runtime_snapshot(s("adapterId").as_deref()))
                .map_err(|e| e.to_string())
        }
        "set_rscript_path" => {
            serde_json::to_value(svc.set_rscript_path(s("path")).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())
        }
        "list_adapters" => Ok(Value::Array(svc.list_adapters())),
        "get_active_run" => serde_json::to_value(svc.active_run().map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string()),
        "preview_command" => {
            let workers = args.get("workers").and_then(|v| v.as_u64()).unwrap_or(1) as u32;
            serde_json::to_value(
                svc.preview_command(
                    &req_s("workspaceId")?,
                    &req_s("analysisId")?,
                    workers,
                    s("resumeFrom").as_deref(),
                )
                .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "launch_run" => {
            let req: RunRequest =
                serde_json::from_value(args.get("request").cloned().ok_or("Missing request")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(svc.launch_run(req).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())
        }
        "get_run_logs" => serde_json::to_value(
            svc.get_run_logs(&req_s("runId")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "cancel_run" => {
            let confirmed = args
                .get("confirmed")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            serde_json::to_value(
                svc.cancel_run(&req_s("runId")?, confirmed)
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "read_artifact_table" => {
            let inc = args
                .get("includeRestricted")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            serde_json::to_value(
                svc.read_artifact_table(&req_s("artifactId")?, inc)
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "get_lineage" => serde_json::to_value(
            svc.get_lineage(
                &req_s("workspaceId")?,
                &req_s("rootType")?,
                &req_s("rootId")?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "add_plan_revision" => serde_json::to_value(
            svc.add_plan_revision(
                &req_s("workspaceId")?,
                &req_s("versionLabel")?,
                &req_s("title")?,
                &req_s("notes")?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "add_manual_evidence_link" => serde_json::to_value(
            svc.add_manual_evidence_link(
                &req_s("workspaceId")?,
                &req_s("sourceType")?,
                &req_s("sourceId")?,
                &req_s("targetType")?,
                &req_s("targetId")?,
                &req_s("rationale")?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "diff_passports" => serde_json::to_value(
            svc.diff_passports(
                &req_s("workspaceId")?,
                &req_s("leftId")?,
                &req_s("rightId")?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "run_comparison" => {
            let spec: ComparisonSpec =
                serde_json::from_value(args.get("spec").cloned().ok_or("Missing spec")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(svc.run_comparison(spec).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())
        }
        "add_annotation" => serde_json::to_value(
            svc.add_annotation(
                &req_s("workspaceId")?,
                &req_s("targetType")?,
                &req_s("targetId")?,
                &req_s("authorLabel")?,
                &req_s("body")?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "generate_report" => serde_json::to_value(
            svc.generate_report(&req_s("workspaceId")?, &req_s("reportState")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "export_report_to_path" => svc
            .export_report_to_path(&req_s("workspaceId")?, &req_s("destDir")?)
            .map_err(|e| e.to_string()),
        "export_archive" => {
            let inc = args
                .get("includeSensitivePrivate")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let ack = args
                .get("warningAcknowledged")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            serde_json::to_value(
                svc.export_archive(&req_s("workspaceId")?, &req_s("destZip")?, inc, ack)
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "import_archive" => serde_json::to_value(
            svc.import_archive(&req_s("zipPath")?, &req_s("targetDir")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "get_host_telemetry" => {
            serde_json::to_value(svc.get_host_telemetry()).map_err(|e| e.to_string())
        }
        "export_academic_bundle" => serde_json::to_value(
            svc.export_academic_bundle(
                &req_s("workspaceId")?,
                &req_s("destDir")?,
                &s("locale").unwrap_or_else(|| "en".into()),
                &s("reportState").unwrap_or_else(|| "draft".into()),
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "preview_printable_html" => svc
            .preview_printable_html(
                &req_s("workspaceId")?,
                &s("locale").unwrap_or_else(|| "en".into()),
                &s("reportState").unwrap_or_else(|| "draft".into()),
            )
            .map(Value::String)
            .map_err(|e| e.to_string()),
        "scan_directory_for_onboarding" => serde_json::to_value(
            svc.scan_directory_for_onboarding(&req_s("rootPath")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "generate_study_manifest" => {
            let req: ManifestGenerationRequest =
                serde_json::from_value(args.get("request").cloned().ok_or("Missing request")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(
                svc.generate_study_manifest(req)
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "audit_workspace_environment" => serde_json::to_value(
            svc.audit_workspace_environment(&req_s("workspaceId")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "get_lineage_graph" => serde_json::to_value(
            svc.get_lineage_graph(&req_s("workspaceId")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "search_workspace_evidence" => serde_json::to_value(
            svc.search_workspace_evidence(
                &req_s("workspaceId")?,
                &s("query").unwrap_or_default(),
                s("entityFilter").as_deref(),
                s("statusFilter").as_deref(),
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "generate_advisory_explanation" => {
            let req: ExplainerRequest =
                serde_json::from_value(args.get("request").cloned().ok_or("Missing request")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(
                svc.generate_advisory_explanation(req)
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "open_dataset" => serde_json::to_value(
            svc.open_dataset(
                &req_s("path")?,
                s("sheet").as_deref(),
                s("encoding").as_deref(),
                reading()?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "preview_dataset" => serde_json::to_value(
            svc.preview_dataset(
                &req_s("path")?,
                s("sheet").as_deref(),
                s("encoding").as_deref(),
                reading()?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "open_previewed_dataset" => serde_json::to_value(
            svc.open_previewed_dataset(&req_s("token")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "open_repeat_dataset" => serde_json::to_value(
            svc.open_repeat_dataset(
                s("path").as_deref(),
                s("sheet").as_deref(),
                s("encoding").as_deref(),
                reading()?,
                &req_s("locale")?,
            )
            .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "files_now" => {
            let files: Vec<KnownFile> =
                serde_json::from_value(args.get("files").cloned().ok_or("Missing files")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(svc.files_now(&files)).map_err(|e| e.to_string())
        }
        "r_code" | "save_r_code" => {
            let ask = serde_json::from_value(args.get("ask").cloned().ok_or("Missing ask")?)
                .map_err(|e| e.to_string())?;
            if cmd == "r_code" {
                serde_json::to_value(svc.r_code(&ask).map_err(|e| e.to_string())?)
                    .map_err(|e| e.to_string())
            } else {
                svc.save_r_code(&ask, &req_s("destPath")?)
                    .map(Value::from)
                    .map_err(|e| e.to_string())
            }
        }
        "save_evidence_pack" => {
            let files = serde_json::from_value(args.get("files").cloned().ok_or("Missing files")?)
                .map_err(|e| e.to_string())?;
            let dest = req_s("destPath")?;
            let files: Vec<thesis_studio_core::evidence_pack::PackFile> = files;
            thesis_studio_core::evidence_pack::save(Path::new(&dest), &files, &req_s("locale")?)
                .map(|()| Value::Null)
                .map_err(|e| e.to_string())
        }
        "find_study_files" => {
            let files: Vec<thesis_studio_core::study_pack::Sought> =
                serde_json::from_value(args.get("files").cloned().ok_or("Missing files")?)
                    .map_err(|e| e.to_string())?;
            let beside = args.get("beside").and_then(Value::as_str).map(Path::new);
            serde_json::to_value(svc.find_study_files(&files, beside)).map_err(|e| e.to_string())
        }
        "save_study_pack" => {
            let given = |name: &str| args.get(name).cloned().ok_or(format!("Missing {name}"));
            let files: Vec<thesis_studio_core::study_pack::DataFile> =
                serde_json::from_value(given("files")?).map_err(|e| e.to_string())?;
            let about = serde_json::from_value(given("about")?).map_err(|e| e.to_string())?;
            let (dest, name) = (req_s("destPath")?, req_s("name")?);
            let doc = given("doc")?;
            thesis_studio_core::study_pack::save(Path::new(&dest), &name, doc, &files, about)
                .map(|()| Value::Null)
                .map_err(|e| e.to_string())
        }
        "open_study_pack" => {
            let (path, into) = (req_s("path")?, req_s("into")?);
            let unpacked = thesis_studio_core::study_pack::open(Path::new(&path), Path::new(&into));
            serde_json::to_value(unpacked.map_err(|e| e.to_string())?).map_err(|e| e.to_string())
        }
        "open_sample_dataset" => serde_json::to_value(
            svc.open_sample_dataset(reading()?, &req_s("locale")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "prepare_dataset" | "try_preparation" | "item_directions" => {
            let preparation: Preparation = serde_json::from_value(
                args.get("preparation")
                    .cloned()
                    .ok_or("Missing preparation")?,
            )
            .map_err(|e| e.to_string())?;
            let token = req_s("token")?;
            if cmd == "item_directions" {
                let found = svc.item_directions(&token, &preparation);
                return serde_json::to_value(found.map_err(|e| e.to_string())?)
                    .map_err(|e| e.to_string());
            }
            let summary = if cmd == "try_preparation" {
                svc.try_preparation(&token, &preparation)
            } else {
                svc.prepare_dataset(&token, &preparation)
            };
            serde_json::to_value(summary.map_err(|e| e.to_string())?).map_err(|e| e.to_string())
        }
        "written_answers" => serde_json::to_value(
            svc.written_answers(&req_s("token")?, &req_s("column")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "look_at_columns" => {
            let columns = args.get("columns").cloned().unwrap_or_default();
            let columns: Vec<String> =
                serde_json::from_value(columns).map_err(|e| e.to_string())?;
            let look = svc.look_at_columns(&req_s("token")?, &columns);
            serde_json::to_value(look.map_err(|e| e.to_string())?).map_err(|e| e.to_string())
        }
        "check_dataset" => serde_json::to_value(
            svc.check_dataset(&req_s("token")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "save_analysis_session" => svc
            .save_analysis_session(args.get("session").filter(|v| !v.is_null()))
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "load_analysis_session" => svc
            .load_analysis_session()
            .map(|v| v.unwrap_or(Value::Null))
            .map_err(|e| e.to_string()),
        "save_outputs_draft" => svc
            .save_outputs_draft(args.get("draft").ok_or("Missing draft")?)
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "load_outputs_draft" => svc
            .load_outputs_draft()
            .map(|v| v.unwrap_or(Value::Null))
            .map_err(|e| e.to_string()),
        "save_analysis_history" => svc
            .save_analysis_history(args.get("steps").ok_or("Missing steps")?)
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "load_analysis_history" => svc
            .load_analysis_history()
            .map(|v| v.unwrap_or(Value::Null))
            .map_err(|e| e.to_string()),
        "save_output_file" => svc
            .save_output_file(
                &req_s("path")?,
                args.get("doc").ok_or("Missing doc")?,
                args.get("replaces").and_then(Value::as_str),
            )
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "free_path" => svc
            .free_path(&req_s("path")?, &req_s("ending")?)
            .map(Value::String)
            .map_err(|e| e.to_string()),
        // The trial has no programs to open a file with, so it answers as if one did.
        "open_saved" => svc
            .may_open_saved(&req_s("path")?)
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "show_saved" => svc
            .may_show_saved(&req_s("path")?)
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "open_output_file" => svc
            .open_output_file(&req_s("path")?)
            .map_err(|e| e.to_string()),
        "read_thesis" => serde_json::to_value(
            svc.read_thesis(&req_s("path")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "read_plan" => {
            serde_json::to_value(svc.read_plan(&req_s("path")?).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())
        }
        "read_comments" => serde_json::to_value(
            svc.read_comments(&req_s("path")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "write_thesis_copy" => {
            let edits: Vec<thesis_studio_core::thesis_file::ThesisEdit> =
                serde_json::from_value(args.get("edits").cloned().ok_or("Missing edits")?)
                    .map_err(|e| e.to_string())?;
            svc.write_thesis_copy(&req_s("path")?, &req_s("dest")?, &req_s("sha256")?, &edits)
                .map(|()| Value::Null)
                .map_err(|e| e.to_string())
        }
        "run_number_check" => serde_json::to_value(
            svc.run_number_check(&req_s("id")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "save_trial_commands" => svc
            .save_trial_commands(&req_s("dest")?)
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "open_trial_output" => serde_json::to_value(
            svc.open_trial_output(&req_s("path")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "compare_with_spss" => serde_json::to_value(
            svc.compare_with_spss(&req_s("path")?, &req_s("id")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "read_spss_output" => serde_json::to_value(
            svc.read_spss_output(&req_s("path")?)
                .map_err(|e| e.to_string())?,
        )
        .map_err(|e| e.to_string()),
        "save_plan" => svc
            .save_plan(
                serde_json::from_value(args["kind"].clone()).map_err(|e| e.to_string())?,
                args.get("plan").ok_or("Missing plan")?,
            )
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "load_plan" => svc
            .load_plan(serde_json::from_value(args["kind"].clone()).map_err(|e| e.to_string())?)
            .map(|v| v.unwrap_or(Value::Null))
            .map_err(|e| e.to_string()),
        "stop_analysis" => {
            svc.stop_analysis(&req_s("run")?);
            Ok(Value::Null)
        }
        "analysis_progress" => {
            serde_json::to_value(svc.analysis_progress(&req_s("run")?)).map_err(|e| e.to_string())
        }
        "plan_sample_size" => {
            let plan = serde_json::from_value(args["plan"].clone()).map_err(|e| e.to_string())?;
            let result = svc
                .stoppable(run, |s| s.plan_sample_size(&plan))
                .map_err(|e| e.to_string())?;
            serde_json::to_value(result).map_err(|e| e.to_string())
        }
        "rehearse_study" => {
            let plan = serde_json::from_value(args["plan"].clone()).map_err(|e| e.to_string())?;
            let result = svc
                .stoppable(run, |s| s.rehearse_study(&plan))
                .map_err(|e| e.to_string())?;
            serde_json::to_value(result).map_err(|e| e.to_string())
        }
        "run_data_analysis" => {
            let req: DataAnalysisRequest =
                serde_json::from_value(args.get("request").cloned().ok_or("Missing request")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(
                svc.stoppable(run, |s| s.run_data_analysis(&req))
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "groups_apart" => {
            let req: DataAnalysisRequest =
                serde_json::from_value(args.get("request").cloned().ok_or("Missing request")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(
                svc.groups_apart(&req, &req_s("column")?)
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "analyse_published" => {
            let req =
                serde_json::from_value(args.get("request").cloned().ok_or("Missing request")?)
                    .map_err(|e| e.to_string())?;
            serde_json::to_value(
                svc.stoppable(run, |s| s.analyse_published(&req))
                    .map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())
        }
        "save_dataset" => {
            let saved = svc
                .save_dataset(&req_s("token")?, &req_s("destPath")?)
                .map_err(|e| e.to_string())?;
            serde_json::to_value(saved).map_err(|e| e.to_string())
        }
        "count_pages" => {
            let docs: Vec<SimpleDoc> =
                serde_json::from_value(args.get("docs").cloned().ok_or("Missing docs")?)
                    .map_err(|e| e.to_string())?;
            let look: Look =
                serde_json::from_value(args.get("look").cloned().ok_or("Missing look")?)
                    .map_err(|e| e.to_string())?;
            svc.count_pages(&docs, &look)
                .map(Value::from)
                .map_err(|e| e.to_string())
        }
        "export_reports" => {
            let docs: Vec<SimpleDoc> =
                serde_json::from_value(args.get("docs").cloned().ok_or("Missing docs")?)
                    .map_err(|e| e.to_string())?;
            let look: Look =
                serde_json::from_value(args.get("look").cloned().ok_or("Missing look")?)
                    .map_err(|e| e.to_string())?;
            svc.export_reports(&req_s("destPath")?, &docs, &look)
                .map(|()| Value::Null)
                .map_err(|e| e.to_string())
        }
        "save_picture" => svc
            .save_picture(&req_s("destPath")?, &req_s("data")?)
            .map(|()| Value::Null)
            .map_err(|e| e.to_string()),
        "export_slides" => {
            let deck = serde_json::from_value(args.get("deck").cloned().ok_or("Missing deck")?)
                .map_err(|e| e.to_string())?;
            svc.export_slides(&req_s("destPath")?, &deck)
                .map(|()| Value::Null)
                .map_err(|e| e.to_string())
        }
        "compare_versions" => {
            let file = |name: &str| {
                serde_json::from_value(args.get(name).cloned().unwrap_or(Value::Null))
                    .map_err(|e| e.to_string())
            };
            svc.compare_versions(
                &file("old")?,
                &file("new")?,
                args.get("by").and_then(Value::as_str),
                &req_s("locale")?,
            )
            .map(|v| json!(v))
            .map_err(|e| e.to_string())
        }
        "responses_progress" => svc
            .responses_progress(&req_s("path")?, args.get("group").and_then(Value::as_str))
            .map(|v| json!(v))
            .map_err(|e| e.to_string()),
        "responses_coverage" => {
            let frame = serde_json::from_value(args["frame"].clone()).map_err(|e| e.to_string())?;
            svc.responses_coverage(&req_s("path")?, &frame)
                .map(|v| json!(v))
                .map_err(|e| e.to_string())
        }
        "save_answer_sheet" => {
            let sheet = serde_json::from_value(args["sheet"].clone()).map_err(|e| e.to_string())?;
            svc.save_answer_sheet(&req_s("destPath")?, &sheet)
                .map(|()| Value::Null)
                .map_err(|e| e.to_string())
        }
        "open_dictionary" => svc
            .open_dictionary(&req_s("path")?)
            .map_err(|e| e.to_string()),
        "check_answer_sheet" => svc
            .check_answer_sheet(&req_s("path")?, s("sheet").as_deref(), &args["dictionary"])
            .map(|v| json!(v))
            .map_err(|e| e.to_string()),
        "preview_responses" => {
            let addition =
                serde_json::from_value(args["addition"].clone()).map_err(|e| e.to_string())?;
            svc.preview_responses(&addition)
                .map(|v| json!(v))
                .map_err(|e| e.to_string())
        }
        "add_responses" => {
            let addition =
                serde_json::from_value(args["addition"].clone()).map_err(|e| e.to_string())?;
            let seen = serde_json::from_value(args["seen"].clone()).map_err(|e| e.to_string())?;
            svc.add_responses(&addition, &seen)
                .map(|v| json!(v))
                .map_err(|e| e.to_string())
        }
        "preview_measurements" => {
            let how = serde_json::from_value(args["how"].clone()).map_err(|e| e.to_string())?;
            svc.preview_measurements(&how)
                .map(|v| json!(v))
                .map_err(|e| e.to_string())
        }
        "combine_measurements" => {
            let how = serde_json::from_value(args["how"].clone()).map_err(|e| e.to_string())?;
            let seen: Vec<String> =
                serde_json::from_value(args["seen"].clone()).map_err(|e| e.to_string())?;
            svc.combine_measurements(&how, &req_s("dest")?, &seen)
                .map(|v| json!(v))
                .map_err(|e| e.to_string())
        }
        other => Err(format!("Unknown bridge command: {other}")),
    };
    out
}

fn send_response(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let header = format!(
        "HTTP/1.1 {status}\r\n\
Content-Type: {content_type}\r\n\
Access-Control-Allow-Origin: *\r\n\
Access-Control-Allow-Methods: POST, GET, OPTIONS\r\n\
Access-Control-Allow-Headers: Content-Type\r\n\
Content-Length: {}\r\n\
Connection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
    let _ = stream.flush();
}

fn handle_client(mut stream: TcpStream, svc: Arc<AppService>, ai: Arc<Assistant>, link: Arc<Link>) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
        return;
    }
    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        send_response(&mut stream, "400 Bad Request", "text/plain", b"Bad request");
        return;
    }
    let method = parts[0];
    let path = parts[1];

    let mut content_len = 0usize;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        let lower = line.to_ascii_lowercase();
        if let Some(val) = lower.strip_prefix("content-length:") {
            content_len = val.trim().parse().unwrap_or(0);
        }
    }

    if method == "OPTIONS" {
        send_response(&mut stream, "204 No Content", "text/plain", b"");
        return;
    }

    if path == "/health" {
        send_response(&mut stream, "200 OK", "application/json", br#"{"ok":true}"#);
        return;
    }

    if method == "POST" && path == "/rpc" {
        if content_len > 32 * 1024 * 1024 {
            send_response(
                &mut stream,
                "413 Payload Too Large",
                "application/json",
                br#"{"ok":false,"error":"payload too large"}"#,
            );
            return;
        }
        let mut body = vec![0u8; content_len];
        if reader.read_exact(&mut body).is_err() {
            send_response(
                &mut stream,
                "400 Bad Request",
                "application/json",
                br#"{"ok":false,"error":"truncated body"}"#,
            );
            return;
        }
        let req: Value = match serde_json::from_slice(&body) {
            Ok(v) => v,
            Err(e) => {
                let err = json!({"ok": false, "error": e.to_string()}).to_string();
                send_response(
                    &mut stream,
                    "400 Bad Request",
                    "application/json",
                    err.as_bytes(),
                );
                return;
            }
        };
        let cmd = req.get("cmd").and_then(|v| v.as_str()).unwrap_or("");
        let args = req.get("args").cloned().unwrap_or_else(|| json!({}));
        let result = dispatch_ai(&ai, cmd, &args)
            .or_else(|| dispatch_link(&link, cmd, &args))
            .or_else(|| dispatch_scripts(&svc, cmd, &args))
            .unwrap_or_else(|| dispatch(&svc, cmd, &args));
        let reply = match result {
            Ok(data) => json!({ "ok": true, "data": data }),
            Err(err) => json!({ "ok": false, "error": err }),
        };
        let bytes = serde_json::to_vec(&reply).unwrap_or_default();
        send_response(&mut stream, "200 OK", "application/json", &bytes);
        return;
    }

    send_response(&mut stream, "404 Not Found", "text/plain", b"Not found");
}

fn main() {
    let port = env_or("THESIS_STUDIO_BRIDGE_PORT", "1421");
    let db_path = PathBuf::from(env_or(
        "THESIS_STUDIO_DB_PATH",
        "/tmp/thesis-studio-preview.sqlite",
    ));
    let bridge_script = std::env::var("THESIS_STUDIO_R_BRIDGE")
        .ok()
        .map(PathBuf::from);
    let mut service = AppService::open(&db_path, bridge_script)
        .expect("Failed to initialize AppService for preview_bridge");
    service.set_smoke_step_delay(Duration::from_millis(320));
    if let Ok(home) = std::env::var("THESIS_STUDIO_OWN_R") {
        service.set_own_r(PathBuf::from(home));
    }
    if let Ok(source) = std::env::var("THESIS_STUDIO_CRAN") {
        service.set_library_sources(vec![source]);
    }
    let svc = Arc::new(service);
    let ai = Arc::new(Assistant::default());
    let link = Arc::new(Link::new(db_path.parent().unwrap_or(Path::new("."))));

    let addr = format!("127.0.0.1:{port}");
    let listener = TcpListener::bind(&addr).expect("Failed to bind preview_bridge to 127.0.0.1");
    eprintln!("preview_bridge listening on http://{addr} (dev/E2E only, bound to loopback)");
    for stream in listener.incoming().flatten() {
        let s = Arc::clone(&svc);
        let ai = Arc::clone(&ai);
        let link = Arc::clone(&link);
        std::thread::spawn(move || handle_client(stream, s, ai, link));
    }
}
