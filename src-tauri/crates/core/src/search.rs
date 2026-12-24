use crate::models::{ArtifactSensitivity, SearchHit, WorkspaceOverview};

fn matches_query(q: &str, fields: &[&str]) -> bool {
    if q.is_empty() {
        return true;
    }
    fields.iter().any(|f| f.to_ascii_lowercase().contains(q))
}

fn matches_filter(filter: Option<&str>, value: &str) -> bool {
    match filter {
        None | Some("") | Some("all") => true,
        Some(f) => value.eq_ignore_ascii_case(f),
    }
}

/// Global read-only workspace metadata search.
/// Strictly never reads contents of RestrictedConfidential CSV files.
pub fn search_workspace_evidence(
    overview: &WorkspaceOverview,
    query: &str,
    entity_filter: Option<&str>,
    status_filter: Option<&str>,
) -> Vec<SearchHit> {
    let q = query.trim().to_ascii_lowercase();
    let mut hits = Vec::new();

    if matches_filter(entity_filter, "hypothesis") {
        for h in &overview.hypotheses {
            let constructs = h.constructs.join(", ");
            let ar = h.statement_ar.as_deref().unwrap_or("");
            if matches_query(
                &q,
                &[&h.code, &h.statement, ar, &constructs, &h.status_label],
            ) && matches_filter(status_filter, &h.status_label)
            {
                hits.push(SearchHit {
                    entity_type: "hypothesis".into(),
                    entity_id: h.id.clone(),
                    title: format!("{}: {}", h.code, h.source_ref),
                    subtitle: format!("Constructs: {constructs}"),
                    status: h.status_label.clone(),
                    snippet: h.statement.chars().take(120).collect(),
                    nav_section: "research".into(),
                    nav_tab: None,
                });
            }
        }
    }

    if matches_filter(entity_filter, "construct") {
        for c in &overview.constructs {
            let ar = c.label_ar.as_deref().unwrap_or("");
            if matches_query(&q, &[&c.code, &c.label, ar, &c.role, &c.scale_note])
                && matches_filter(status_filter, &c.role)
            {
                hits.push(SearchHit {
                    entity_type: "construct".into(),
                    entity_id: c.id.clone(),
                    title: format!("{} — {}", c.code, c.label),
                    subtitle: format!("Role: {}", c.role),
                    status: "recorded".into(),
                    snippet: c.scale_note.clone(),
                    nav_section: "research".into(),
                    nav_tab: None,
                });
            }
        }
    }

    if matches_filter(entity_filter, "analysis") {
        for item in &overview.catalog {
            let d = &item.definition;
            let blockers = item
                .gate
                .checks
                .iter()
                .map(|ch| format!("{} {}", ch.title, ch.detail))
                .collect::<Vec<_>>()
                .join(" ");
            let st = format!("{:?}", item.gate.overall_status).to_lowercase();
            if matches_query(
                &q,
                &[
                    &d.id,
                    &d.stage_code,
                    &d.title,
                    &d.title_ar,
                    &d.description,
                    &blockers,
                ],
            ) && matches_filter(status_filter, &st)
            {
                hits.push(SearchHit {
                    entity_type: "analysis".into(),
                    entity_id: d.id.clone(),
                    title: format!("{} — {}", d.stage_code, d.title),
                    subtitle: d.id.clone(),
                    status: st,
                    snippet: d.description.chars().take(120).collect(),
                    nav_section: "analysis".into(),
                    nav_tab: None,
                });
            }
        }
    }

    if matches_filter(entity_filter, "run") {
        for r in &overview.runs {
            let warns = r.warnings.join("; ");
            let markers = r.status_markers.join(" ");
            let sci = format!("{:?}", r.scientific_status).to_lowercase();
            let proc_s = format!("{:?}", r.process_status).to_lowercase();
            if matches_query(
                &q,
                &[&r.id, &r.analysis_id, &sci, &proc_s, &warns, &markers],
            ) && matches_filter(status_filter, &sci)
            {
                hits.push(SearchHit {
                    entity_type: "run".into(),
                    entity_id: r.id.clone(),
                    title: format!("{} ({})", r.analysis_id, r.id),
                    subtitle: r.output_dir_rel.clone().unwrap_or_else(|| r.origin.clone()),
                    status: sci,
                    snippet: if warns.is_empty() {
                        markers.chars().take(120).collect()
                    } else {
                        warns.chars().take(120).collect()
                    },
                    nav_section: "analysis".into(),
                    nav_tab: None,
                });
            }
        }
    }

    if matches_filter(entity_filter, "artifact") {
        for a in &overview.artifacts {
            let schema = a.schema_kind.as_deref().unwrap_or("");
            let note = if a.sensitivity == ArtifactSensitivity::RestrictedConfidential {
                "Restricted confidential metadata entry (contents excluded from search)"
            } else {
                a.parser_note.as_deref().unwrap_or("")
            };
            if matches_query(&q, &[&a.relative_path, schema, &a.parser_status, note])
                && matches_filter(status_filter, &a.parser_status)
            {
                hits.push(SearchHit {
                    entity_type: "artifact".into(),
                    entity_id: a.id.clone(),
                    title: a
                        .relative_path
                        .split('/')
                        .next_back()
                        .unwrap_or(&a.relative_path)
                        .to_string(),
                    subtitle: a.relative_path.clone(),
                    status: a.parser_status.clone(),
                    snippet: if note.is_empty() {
                        format!(
                            "Schema: {schema} · SHA256: {}",
                            &a.sha256[..a.sha256.len().min(10)]
                        )
                    } else {
                        note.chars().take(120).collect()
                    },
                    nav_section: "results".into(),
                    nav_tab: Some("explorer".into()),
                });
            }
        }
    }

    if matches_filter(entity_filter, "comparison") {
        for c in &overview.comparisons {
            let cat = format!("{:?}", c.category).to_lowercase();
            let diffs = c.metadata_differences.join(" ");
            let lims = c.limitations.join(" ");
            if matches_query(
                &q,
                &[
                    &c.id,
                    &c.purpose,
                    &c.left_source,
                    &c.right_source,
                    &diffs,
                    &lims,
                ],
            ) && matches_filter(status_filter, &cat)
            {
                hits.push(SearchHit {
                    entity_type: "comparison".into(),
                    entity_id: c.id.clone(),
                    title: c.purpose.clone(),
                    subtitle: format!("{} vs {}", c.left_source, c.right_source),
                    status: match c.category {
                        crate::models::ComparabilityCategory::DirectlyComparable => {
                            "directly_comparable".into()
                        }
                        crate::models::ComparabilityCategory::DescriptiveSideBySideDifferentEstimands => {
                            "descriptive_side_by_side_different_estimands".into()
                        }
                        crate::models::ComparabilityCategory::UnknownOrInsufficientMetadata => {
                            "unknown_or_insufficient_metadata".into()
                        }
                    },
                    snippet: lims.chars().take(120).collect(),
                    nav_section: "results".into(),
                    nav_tab: Some("compare".into()),
                });
            }
        }
    }

    if matches_filter(entity_filter, "annotation") {
        for ann in &overview.annotations {
            if matches_query(
                &q,
                &[
                    &ann.author_label,
                    &ann.body,
                    &ann.target_type,
                    &ann.target_id,
                ],
            ) && matches_filter(status_filter, "recorded")
            {
                hits.push(SearchHit {
                    entity_type: "annotation".into(),
                    entity_id: ann.id.clone(),
                    title: format!("Note by {}", ann.author_label),
                    subtitle: format!("{}:{}", ann.target_type, ann.target_id),
                    status: "recorded".into(),
                    snippet: ann.body.chars().take(120).collect(),
                    nav_section: "evidence".into(),
                    nav_tab: Some("reports".into()),
                });
            }
        }
    }

    hits.truncate(100);
    hits
}
