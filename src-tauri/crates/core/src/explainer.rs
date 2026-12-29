use crate::error::{CoreError, CoreResult};
use crate::evidence::parse_csv_evidence;
use crate::models::{
    AdvisoryExplanation, ArtifactSensitivity, ComparabilityCategory, ExplainerCitation,
    ExplainerRequest, ScientificStatus, Workspace, WorkspaceHealth, WorkspaceOverview,
};
use crate::security::sha256_bytes;
use std::io::{ErrorKind, Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::time::Duration;

const LLM_REPLY_TIMEOUT: Duration = Duration::from_secs(300);

fn scrub_root(text: &str, root: &str) -> String {
    let norm = root.replace('\\', "/");
    text.replace(root, "<WORKSPACE_ROOT>")
        .replace(&norm, "<WORKSPACE_ROOT>")
}

fn validate_loopback_url(url: &str) -> CoreResult<(String, u16, String)> {
    let trimmed = url.trim();
    let rest = trimmed.strip_prefix("http://").ok_or_else(|| {
        CoreError::GateBlocked(
            "Only local loopback http://127.0.0.1 or http://localhost LLM endpoints are allowed."
                .into(),
        )
    })?;
    let (host_port, path) = match rest.find('/') {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, "/v1/chat/completions"),
    };
    let (host, port) = match host_port.rsplit_once(':') {
        Some((h, p)) => (
            h,
            p.parse::<u16>().map_err(|_| {
                CoreError::InvalidArgument(format!("Invalid loopback port in '{trimmed}'"))
            })?,
        ),
        None => (host_port, 11434u16),
    };
    if host != "127.0.0.1" && host != "localhost" {
        return Err(CoreError::GateBlocked(format!(
            "External LLM host '{host}' rejected. Local loopback (127.0.0.1 or localhost) only."
        )));
    }
    Ok((host.to_string(), port, path.to_string()))
}

fn call_loopback_llm(url: &str, model: &str, prompt: &str) -> CoreResult<String> {
    let (host, port, path) = validate_loopback_url(url)?;
    let addr = format!("{host}:{port}");
    let sock = addr
        .parse()
        .or_else(|_| {
            std::net::ToSocketAddrs::to_socket_addrs(&addr)
                .ok()
                .and_then(|mut it| it.next())
                .ok_or_else(|| {
                    CoreError::ProcessControl(format!("Cannot resolve loopback host '{addr}'"))
                })
        })
        .map_err(|_| CoreError::ProcessControl(format!("Cannot parse loopback addr '{addr}'")))?;

    // The name "localhost" can be given to another computer in the settings of this one.
    if !sock.ip().is_loopback() {
        return Err(CoreError::GateBlocked(format!(
            "'{host}' leads to another computer. Use 127.0.0.1."
        )));
    }

    let mut stream = TcpStream::connect_timeout(&sock, Duration::from_secs(3)).map_err(|e| {
        CoreError::ProcessControl(format!(
            "No local LLM server reachable at {addr}: {e}. Switch to Offline Deterministic mode or start Ollama/LM Studio locally."
        ))
    })?;
    // Local models can take minutes to load and answer on an ordinary computer.
    let _ = stream.set_read_timeout(Some(LLM_REPLY_TIMEOUT));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let is_ollama_generate = path.contains("/api/generate");
    let body = if is_ollama_generate {
        serde_json::json!({
            "model": model,
            "prompt": prompt,
            "stream": false
        })
    } else {
        serde_json::json!({
            "model": model,
            "messages": [
                {
                    "role": "system",
                    "content": "You are a cautious academic research assistant. Explain ONLY the provided aggregate non-sensitive statistical outputs. Never fabricate numbers, never claim p-value causality, and preserve NA/inadmissible/NOT_RUN warnings."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ],
            "temperature": 0.2
        })
    }
    .to_string();

    // HTTP/1.0 keeps the reply in one piece; HTTP/1.1 servers may split long replies into chunks.
    let req = format!(
        "POST {path} HTTP/1.0\r\nHost: {host}:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(req.as_bytes())?;
    let mut raw = String::new();
    stream.read_to_string(&mut raw).map_err(|e| {
        if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) {
            CoreError::ProcessControl(format!(
                "The local LLM did not answer within {} minutes. Try a smaller model or Offline Deterministic mode.",
                LLM_REPLY_TIMEOUT.as_secs() / 60
            ))
        } else {
            e.into()
        }
    })?;
    let (_, resp_body) = raw.split_once("\r\n\r\n").ok_or_else(|| {
        CoreError::ProcessControl("Malformed HTTP response from loopback LLM.".into())
    })?;
    let val: serde_json::Value = serde_json::from_str(resp_body.trim())
        .map_err(|e| CoreError::ProcessControl(format!("Invalid JSON from loopback LLM: {e}")))?;

    let text = if is_ollama_generate {
        val.get("response").and_then(|v| v.as_str())
    } else {
        val.get("choices")
            .and_then(|c| c.as_array())
            .and_then(|arr| arr.first())
            .and_then(|f| f.get("message"))
            .and_then(|m| m.get("content"))
            .and_then(|v| v.as_str())
    };
    text.map(|s| s.trim().to_string()).ok_or_else(|| {
        CoreError::ProcessControl(
            "Loopback LLM returned empty or unexpected response payload.".into(),
        )
    })
}

/// Ollama passes these on to its own servers, although they are asked through this computer.
fn is_cloud_model(model: &str) -> bool {
    let model = model.trim().to_ascii_lowercase();
    model.ends_with(":cloud") || model.ends_with("-cloud")
}

/// True only when a cell reports an inadmissible solution, judged with its column name.
/// A plain FALSE (for example `significant = FALSE`) says nothing about admissibility.
fn reports_inadmissible(header: &str, cell: &str) -> bool {
    let header = header.to_ascii_lowercase();
    let cell = cell.trim().to_ascii_lowercase();
    let is_true = matches!(cell.as_str(), "true" | "yes")
        || cell.parse::<f64>().is_ok_and(|count| count > 0.0);
    let is_false = matches!(cell.as_str(), "false" | "no" | "0");

    if matches!(cell.as_str(), "inadmissible" | "not admissible") {
        return true;
    }
    if header.contains("heywood") || header.contains("inadmissib") {
        if is_true || is_false {
            return is_true;
        }
    } else if header.contains("admissib") && is_false {
        return true;
    }
    mentions_heywood_case(&cell)
}

/// Finds "Heywood" in lowercase free text, ignoring "no Heywood cases" and "Heywood: none".
fn mentions_heywood_case(text: &str) -> bool {
    text.split([';', '.', ',']).any(|clause| {
        let Some((before, after)) = clause.split_once("heywood") else {
            return false;
        };
        let words = |s: &str| -> Vec<String> {
            s.split(|c: char| !c.is_alphanumeric())
                .filter(|w| !w.is_empty() && !matches!(*w, "case" | "cases" | "s"))
                .map(String::from)
                .collect()
        };
        let denied_before = words(before)
            .iter()
            .any(|w| matches!(w.as_str(), "no" | "not" | "without" | "zero"));
        let after = words(after);
        let after: Vec<&str> = after.iter().map(String::as_str).collect();
        let denied_after = matches!(
            after.as_slice(),
            ["none" | "absent", ..] | ["not", "found" | "detected" | "present" | "observed", ..]
        );
        !denied_before && !denied_after
    })
}

/// Generate a strictly advisory, citation-backed explanation over PUBLIC AGGREGATE evidence only.
/// Never modifies gates, runs, hypotheses, or source files.
pub fn generate_advisory_explanation(
    ws: &Workspace,
    root: &Path,
    overview: &WorkspaceOverview,
    req: &ExplainerRequest,
) -> CoreResult<AdvisoryExplanation> {
    let ar = req.locale.eq_ignore_ascii_case("ar");
    let use_loopback = req.mode == "local_ollama_http";
    if use_loopback {
        if !req.opt_in_acknowledged {
            return Err(CoreError::GateBlocked(
                "Explicit opt-in acknowledgment is required before sending aggregate summaries to a local loopback LLM.".into(),
            ));
        }
        let url = req
            .local_llm_url
            .as_deref()
            .unwrap_or("http://127.0.0.1:11434/v1/chat/completions");
        let _ = validate_loopback_url(url)?;
        if req.local_llm_model.as_deref().is_some_and(is_cloud_model) {
            return Err(CoreError::GateBlocked(
                "This model runs on the servers of Ollama and not on this computer. Choose a model without 'cloud' in its name.".into(),
            ));
        }
    }

    let mut citations = Vec::new();
    let mut caveats = Vec::new();
    let target_label: String;
    let plain_explanation: String;
    let academic_draft_paragraph: String;
    let context_block: String;

    match req.target_type.as_str() {
        "artifact" => {
            let art_id = req.target_id.as_deref().ok_or_else(|| {
                CoreError::InvalidArgument(
                    "target_id is required when target_type='artifact'.".into(),
                )
            })?;
            let art = overview
                .artifacts
                .iter()
                .find(|a| a.id == art_id)
                .ok_or_else(|| CoreError::NotFound(format!("Artifact '{art_id}'")))?;
            if art.sensitivity == ArtifactSensitivity::RestrictedConfidential
                || art.artifact_type != "csv_table"
            {
                return Err(CoreError::GateBlocked(
                    "Advisory explainer refuses RestrictedConfidential or binary artifacts. Only public aggregate CSV outputs are permitted.".into(),
                ));
            }
            let tbl = parse_csv_evidence(root, art, false)?;
            let na_count: usize = tbl
                .rows
                .iter()
                .flat_map(|r| r.iter())
                .filter(|c| c.is_na)
                .count();
            let sha_p = art.sha256[..art.sha256.len().min(12)].to_string();
            citations.push(ExplainerCitation {
                entity_type: "artifact".into(),
                entity_id: art.id.clone(),
                relative_path: Some(art.relative_path.clone()),
                sha256_prefix: Some(sha_p.clone()),
            });
            let est = tbl.estimator_summary.as_deref().unwrap_or("unspecified");
            let n_obs = tbl.sample_n_summary.as_deref().unwrap_or("unspecified");
            let has_inadmissible = tbl.rows.iter().any(|r| {
                tbl.headers
                    .iter()
                    .zip(r)
                    .any(|(header, c)| reports_inadmissible(header, &c.raw))
            });
            let has_not_run = tbl
                .rows
                .iter()
                .any(|r| r.iter().any(|c| c.raw.eq_ignore_ascii_case("not_run")));

            let sample_lines: Vec<String> = tbl
                .rows
                .iter()
                .take(8)
                .map(|r| {
                    r.iter()
                        .map(|c| if c.is_na { "NA".into() } else { c.raw.clone() })
                        .collect::<Vec<_>>()
                        .join(" | ")
                })
                .collect();

            target_label = art.relative_path.clone();
            context_block = format!(
                "Target Artifact: {} (SHA256:{})\nSchema: {} | Estimator: {} | N: {} | Rows: {} | NA cells: {} | Warnings: {}\nHeaders: {}\nRows (sample up to 8):\n{}",
                art.relative_path,
                sha_p,
                tbl.schema_kind,
                est,
                n_obs,
                tbl.total_rows,
                na_count,
                tbl.warnings.join("; "),
                tbl.headers.join(" | "),
                sample_lines.join("\n")
            );

            if has_inadmissible {
                caveats.push(if ar {
                    "في هذا الجدول علامة على أن النموذج غير مقبول (مثل Heywood أو admissible=FALSE)، فلا تعتمد على أرقامه.".into()
                } else {
                    "Table contains inadmissibility indicators (e.g., Heywood case or admissible=FALSE); do NOT treat fit indices as confirmed evidence.".into()
                });
            }
            if na_count > 0 {
                caveats.push(if ar {
                    format!("في الجدول {na_count} خلية فارغة مكتوبة NA كما هي، وهي لا تعني صفرًا.")
                } else {
                    format!("{na_count} NA cell(s) preserved verbatim (never interpreted as zero).")
                });
            }
            if has_not_run {
                caveats.push(if ar {
                    "في الجدول خطوات لم تُنفَّذ بعد (NOT_RUN).".into()
                } else {
                    "Table records NOT_RUN step(s) that have not been executed yet.".into()
                });
            }
            for w in &tbl.warnings {
                caveats.push(w.clone());
            }

            if ar {
                plain_explanation = format!(
                    "الجدول `{}` (بصمته `{sha_p}`) فيه {} صف من نوع `{}`. طريقة التقدير `{est}` وحجم العينة `{n_obs}`. القيم المفقودة (NA): {na_count}{}.",
                    art.relative_path,
                    tbl.total_rows,
                    tbl.schema_kind,
                    if has_inadmissible {
                        "، وفيه تحذير من أن النموذج غير مقبول ويحتاج إلى مراجعتك"
                    } else {
                        "، والقيم معروضة كما هي في الملف"
                    }
                );
                academic_draft_paragraph = format!(
                    "يعرض الجدول المصدري `{}` (SHA256: {sha_p}) ملخص نتائج `{}` (المقدّر: {est}؛ حجم العينة: {n_obs}؛ عدد الصفوف: {}). {} [راجع مقابل مخرجات R].",
                    art.relative_path,
                    tbl.schema_kind,
                    tbl.total_rows,
                    if has_inadmissible {
                        "وبالرغم من إخراج مؤشرات الملاءمة، أظهر الفحص الفني تحفظات عدم قبول (Inadmissible) تستوجب الإبقاء على النتيجة كدليل سلبي وعدم الاعتماد عليها في الاستدلال اللاحق."
                    } else if na_count > 0 {
                        "تم الاحتفاظ بالقيم غير المتوفرة كـ NA دون استبدالها بصفر، وينبغي مراجعة فواصل الثقة والتحذيرات المرفقة قبل الصياغة النهائية."
                    } else {
                        "ينبغي توثيق حجم الأثر وفواصل الثقة الدقيقة ومقارنة التحليل مع الخطة المعتمدة قبل اعتماد الاستنتاج."
                    }
                );
            } else {
                plain_explanation = format!(
                    "Public aggregate table `{}` (SHA256 `{sha_p}`) contains {} row(s) of schema `{}` (estimator: `{est}`, sample N: `{n_obs}`). {} NA cell(s) are preserved verbatim{}.",
                    art.relative_path,
                    tbl.total_rows,
                    tbl.schema_kind,
                    na_count,
                    if has_inadmissible {
                        ", and inadmissibility warnings require researcher review"
                    } else {
                        ""
                    }
                );
                academic_draft_paragraph = format!(
                    "Source aggregate table `{}` (SHA256: {sha_p}) summarizes {} results (estimator = {est}, N = {n_obs}, rows = {}). {} [VERIFY AGAINST R OUTPUT].",
                    art.relative_path,
                    tbl.schema_kind,
                    tbl.total_rows,
                    if has_inadmissible {
                        "Technical admissibility checks flagged an inadmissible solution (e.g., negative residual variance or non-positive-definite covariance matrix); accordingly, these indices are retained transparently as negative diagnostic evidence rather than substantively interpreted."
                    } else if na_count > 0 {
                        "Unavailable values are reported explicitly as NA rather than zero, and confidence intervals and warnings should be verified directly against the archived R output before final reporting."
                    } else {
                        "Point estimates, standard errors, and confidence intervals should be reported verbatim alongside study caveats and without inferring causality from observational associations."
                    }
                );
            }
        }
        "comparison" => {
            let cmp_id = req.target_id.as_deref().ok_or_else(|| {
                CoreError::InvalidArgument(
                    "target_id is required when target_type='comparison'.".into(),
                )
            })?;
            let cmp = overview
                .comparisons
                .iter()
                .find(|c| c.id == cmp_id)
                .ok_or_else(|| CoreError::NotFound(format!("Comparison '{cmp_id}'")))?;
            citations.push(ExplainerCitation {
                entity_type: "comparison".into(),
                entity_id: cmp.id.clone(),
                relative_path: Some(cmp.left_source.clone()),
                sha256_prefix: Some(cmp.left_sha256[..cmp.left_sha256.len().min(12)].into()),
            });
            citations.push(ExplainerCitation {
                entity_type: "comparison".into(),
                entity_id: cmp.id.clone(),
                relative_path: Some(cmp.right_source.clone()),
                sha256_prefix: Some(cmp.right_sha256[..cmp.right_sha256.len().min(12)].into()),
            });

            let within = cmp
                .rows
                .iter()
                .filter(|r| r.match_status == "within_tolerance")
                .count();
            let drifted: Vec<String> = cmp
                .rows
                .iter()
                .filter(|r| r.match_status == "out_of_tolerance")
                .map(|r| {
                    format!(
                        "{} (|diff|={})",
                        r.term_id,
                        r.abs_diff
                            .map(|d| format!("{d:.3e}"))
                            .unwrap_or_else(|| "NA".into())
                    )
                })
                .collect();
            let missing_cnt = cmp
                .rows
                .iter()
                .filter(|r| r.match_status == "missing_left" || r.match_status == "missing_right")
                .count();
            let is_comp = cmp.category == ComparabilityCategory::DirectlyComparable;

            target_label = cmp.purpose.clone();
            context_block = format!(
                "Comparison: {} ({:?})\nLeft: {} | Right: {}\nTolerance: {:?}\nWithin tolerance: {} | Out of tolerance: {} ({}) | Missing side: {}\nMetadata diffs: {}",
                cmp.purpose,
                cmp.category,
                cmp.left_source,
                cmp.right_source,
                cmp.declared_tolerance,
                within,
                drifted.len(),
                drifted.join(", "),
                missing_cnt,
                cmp.metadata_differences.join("; ")
            );
            for lim in &cmp.limitations {
                caveats.push(lim.clone());
            }

            if ar {
                plain_explanation = if is_comp {
                    format!(
                        "المصدران في `{}` قابلان للمقارنة: تطابقت {within} قيمة ضمن الهامش، واختلفت {} ({})، وغابت {missing_cnt} عن أحد المصدرين.",
                        cmp.purpose,
                        drifted.len(),
                        if drifted.is_empty() { "لا يوجد".into() } else { drifted.join("، ") }
                    )
                } else {
                    format!(
                        "لا يصح حساب فرق رقمي في `{}` لأن المصدرين لا يقيسان الكمية نفسها أو لأن معلوماتهما لا تكفي. تُعرض النتائج جنبًا إلى جنب فقط.",
                        cmp.purpose
                    )
                };
                academic_draft_paragraph = format!(
                    "عند مطابقة `{}` مع `{}` لغرض ({})، {} [راجع مقابل مخرجات R].",
                    cmp.left_source,
                    cmp.right_source,
                    cmp.purpose,
                    if is_comp && drifted.is_empty() {
                        format!("أظهرت جميع التقديرات المشتركة ({within} بندًا) تطابقًا رقميًا ضمن الهامش المعلن، دون تفضيل آلي لأي برنامج.")
                    } else if is_comp {
                        format!("تطابقت {within} بندًا ضمن الهامش بينما سُجّل انحراف يتجاوز الهامش في: {}، ما يستوجب مراجعة سبب الاختلاف قبل الاعتماد.", drifted.join("، "))
                    } else {
                        "تبيّن اختلاف التوصيف الإحصائي أو المقدّر بين المصدرين؛ لذا اقتصرت المقارنة على العرض الوصفي جنبًا إلى جنب دون إعلان فائز.".to_string()
                    }
                );
            } else {
                plain_explanation = if is_comp {
                    format!(
                        "Reconciliation `{}` is classified as Directly Comparable: {within} aligned item(s) within tolerance, {} out-of-tolerance item(s) ({}), and {missing_cnt} missing-side item(s).",
                        cmp.purpose,
                        drifted.len(),
                        if drifted.is_empty() { "none".into() } else { drifted.join(", ") }
                    )
                } else {
                    format!(
                        "Reconciliation `{}` is NOT directly comparable (`{:?}`) due to differing estimands, sample N, or metadata. Values are reported descriptively side by side only.",
                        cmp.purpose, cmp.category
                    )
                };
                academic_draft_paragraph = format!(
                    "Cross-source reconciliation between `{}` and `{}` ({}) {} [VERIFY AGAINST R OUTPUT].",
                    cmp.left_source,
                    cmp.right_source,
                    cmp.purpose,
                    if is_comp && drifted.is_empty() {
                        format!("confirmed numerical parity across {within} aligned statistic(s) within the declared tolerance without designating an automated winner.")
                    } else if is_comp {
                        format!("found {within} aligned item(s) within tolerance and {} discrepancy(ies) exceeding tolerance ({}), warranting documented inspection of software, seed, or model specifications.", drifted.len(), drifted.join(", "))
                    } else {
                        "identified incompatible estimands or insufficient metadata; consequently, estimates are presented descriptively side by side without computing equivalence differences.".to_string()
                    }
                );
            }
        }
        _ => {
            // Workspace aggregate summary
            let verified = overview
                .runs
                .iter()
                .filter(|r| r.scientific_status == ScientificStatus::Verified)
                .count();
            let review = overview
                .runs
                .iter()
                .filter(|r| r.scientific_status == ScientificStatus::ReviewRequired)
                .count();
            let inadmissible = overview
                .runs
                .iter()
                .filter(|r| r.scientific_status == ScientificStatus::Inadmissible)
                .count();
            let blocked_gates = overview
                .catalog
                .iter()
                .filter(|c| !c.definition.disabled_permanent && !c.gate.can_launch)
                .count();
            let restricted_cnt = overview
                .artifacts
                .iter()
                .filter(|a| a.sensitivity == ArtifactSensitivity::RestrictedConfidential)
                .count();
            let sha_p = ws
                .manifest_sha256
                .as_deref()
                .map(|s| s[..s.len().min(12)].to_string());
            citations.push(ExplainerCitation {
                entity_type: "workspace".into(),
                entity_id: ws.id.clone(),
                relative_path: Some("manifest.json".into()),
                sha256_prefix: sha_p.clone(),
            });
            target_label = ws.title.clone();
            context_block = format!(
                "Study: {} ({}) | Health: {:?} | Synthetic: {}\nRuns -> Verified: {verified}, ReviewRequired: {review}, Inadmissible: {inadmissible}\nBlocked non-disabled catalog gates: {blocked_gates}\nHypotheses: {} | Public CSVs: {} | Restricted (EXCLUDED): {restricted_cnt}",
                ws.title,
                ws.study_id,
                ws.health,
                ws.synthetic_fixture,
                overview.hypotheses.len(),
                overview
                    .artifacts
                    .iter()
                    .filter(|a| a.artifact_type == "csv_table"
                        && a.sensitivity != ArtifactSensitivity::RestrictedConfidential)
                    .count()
            );
            caveats.push(if ar {
                format!("عدد الملفات السرية المستبعدة من هذا الشرح: {restricted_cnt}.")
            } else {
                format!("{restricted_cnt} restricted confidential artifact(s) were excluded automatically from this explanation and prompt.")
            });
            if blocked_gates > 0 {
                caveats.push(if ar {
                    format!("عدد المراحل المتوقفة حتى تُسجَّل الموافقة عليها أو تكتمل شروطها: {blocked_gates}.")
                } else {
                    format!("{blocked_gates} non-disabled stage(s) remain blocked by scientific/approval gates until external authorization is recorded.")
                });
            }
            if ar {
                plain_explanation = format!(
                    "الدراسة: {}. {} عدد التحليلات التي نتائجها مؤكَّدة: {verified}، والتي تنتظر المراجعة: {review}، وغير المقبولة: {inadmissible}. عدد المراحل المتوقفة حتى تكتمل شروطها: {blocked_gates}.",
                    ws.title_ar.as_deref().unwrap_or(&ws.title),
                    match ws.health {
                        WorkspaceHealth::Ready => "ملفاتها سليمة ولم تتغير.",
                        WorkspaceHealth::Hold => "بعض ملفاتها تغيّر، فتوقف التشغيل حتى تراجعها.",
                        WorkspaceHealth::Incomplete => "ملفاتها غير مكتملة.",
                    }
                );
                academic_draft_paragraph = format!(
                    "تشمل الدراسة {} (رمزها {}) عددًا من الفرضيات المسجّلة ({}) والتحليلات المنفَّذة ({}). عدد النتائج غير المقبولة المحفوظة كما هي: {inadmissible}، وعدد المراحل المتوقفة حتى تُسجَّل الموافقة عليها أو تكتمل شروطها: {blocked_gates} [راجع مقابل مخرجات R].",
                    ws.title_ar.as_deref().unwrap_or(&ws.title),
                    ws.study_id,
                    overview.hypotheses.len(),
                    overview.runs.len()
                );
            } else {
                plain_explanation = format!(
                    "Study `{}` (manifest health: `{:?}`, adapter: `{}`) tracks {verified} verified, {review} review-required, and {inadmissible} inadmissible run record(s), with {blocked_gates} non-disabled stage(s) currently gated.",
                    ws.title, ws.health, ws.adapter_id
                );
                academic_draft_paragraph = format!(
                    "The `{}` workspace (Study ID: `{}`) documents {} hypothesis record(s) and {} read-only run record(s), preserving {inadmissible} inadmissible technical outcome(s) transparently alongside {blocked_gates} externally gated stage(s) awaiting formal authorization [VERIFY AGAINST R OUTPUT].",
                    ws.title,
                    ws.study_id,
                    overview.hypotheses.len(),
                    overview.runs.len()
                );
            }
        }
    }

    caveats.push(if ar {
        "هذا الشرح للمساعدة فقط، ولا يغيّر نتائجك ولا فرضياتك. راجع كل رقم على مخرجات R الأصلية.".into()
    } else {
        "Advisory only — never alters gates, hypotheses, or runs. Verify every number verbatim against source R outputs.".into()
    });

    let sanitized_prompt = scrub_root(
        &format!(
            "[NON-SENSITIVE AGGREGATE EVIDENCE ONLY — NO RAW DATA / NO RESTRICTED ROWS]\n\
            Task: Explain the verified statistical summary below in {} and draft one cautious APA 7 paragraph preserving all NA, inadmissible, and NOT_RUN caveats. Do not invent numbers.\n\n\
            {context_block}",
            if ar { "Arabic (Modern Standard Arabic)" } else { "English" }
        ),
        &ws.root_path,
    );

    let (final_plain, final_draft, actual_mode) = if use_loopback {
        let url = req
            .local_llm_url
            .as_deref()
            .unwrap_or("http://127.0.0.1:11434/v1/chat/completions");
        let model = req.local_llm_model.as_deref().unwrap_or("llama3.2");
        let llm_text = call_loopback_llm(url, model, &sanitized_prompt)?;
        (
            scrub_root(&llm_text, &ws.root_path),
            academic_draft_paragraph,
            "local_ollama_http".into(),
        )
    } else {
        (
            scrub_root(&plain_explanation, &ws.root_path),
            scrub_root(&academic_draft_paragraph, &ws.root_path),
            "deterministic_offline".into(),
        )
    };

    let digest = sha256_bytes(format!("{actual_mode}:{final_plain}:{sanitized_prompt}").as_bytes());
    Ok(AdvisoryExplanation {
        id: format!("exp:{}", &digest[..10]),
        advisory_only: true,
        mode: actual_mode,
        locale: if ar { "ar".into() } else { "en".into() },
        target_type: req.target_type.clone(),
        target_label: scrub_root(&target_label, &ws.root_path),
        plain_explanation: final_plain,
        academic_draft_paragraph: final_draft,
        methodological_caveats: caveats,
        citations,
        privacy_guard_summary: "Aggregate-only · RestrictedConfidential & RDS blocked · Absolute workspace path scrubbed · Zero external cloud calls.".into(),
        sanitized_prompt,
        generated_at: chrono::Utc::now().to_rfc3339(),
    })
}
