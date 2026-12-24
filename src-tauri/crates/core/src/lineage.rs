use crate::models::{
    Artifact, EvidenceLink, LineageNode, LineageTrace, ResearchHypothesis, ResearchPlanRevision,
    RunRecord,
};
use std::collections::HashSet;

fn label_for(
    entity_type: &str,
    entity_id: &str,
    plans: &[ResearchPlanRevision],
    hypotheses: &[ResearchHypothesis],
    runs: &[RunRecord],
    artifacts: &[Artifact],
) -> (String, String, String) {
    match entity_type {
        "hypothesis" => hypotheses
            .iter()
            .find(|h| h.id == entity_id)
            .map(|h| (h.code.clone(), h.statement.clone(), h.status_label.clone()))
            .unwrap_or_else(|| {
                (
                    entity_id.into(),
                    "Missing hypothesis record".into(),
                    "missing".into(),
                )
            }),
        "plan_revision" => plans
            .iter()
            .find(|p| p.id == entity_id)
            .map(|p| (p.version_label.clone(), p.title.clone(), "recorded".into()))
            .unwrap_or_else(|| {
                (
                    entity_id.into(),
                    "Missing plan revision".into(),
                    "missing".into(),
                )
            }),
        "analysis" => (
            entity_id.into(),
            "Approved catalog definition".into(),
            "catalog".into(),
        ),
        "run" => runs
            .iter()
            .find(|r| r.id == entity_id)
            .map(|r| {
                (
                    format!("{} ({})", r.analysis_id, &r.id[..r.id.len().min(8)]),
                    r.output_dir_rel.clone().unwrap_or_else(|| r.origin.clone()),
                    format!("{:?}", r.scientific_status).to_lowercase(),
                )
            })
            .unwrap_or_else(|| {
                (
                    entity_id.into(),
                    "Missing run record".into(),
                    "missing".into(),
                )
            }),
        "artifact" => artifacts
            .iter()
            .find(|a| a.id == entity_id)
            .map(|a| {
                (
                    a.relative_path
                        .split('/')
                        .next_back()
                        .unwrap_or(&a.relative_path)
                        .into(),
                    a.relative_path.clone(),
                    a.parser_status.clone(),
                )
            })
            .unwrap_or_else(|| {
                (
                    entity_id.into(),
                    "Missing artifact".into(),
                    "missing".into(),
                )
            }),
        _ => (entity_id.into(), entity_type.into(), "recorded".into()),
    }
}

/// Forward and reverse lineage traversal over relational EvidenceLinks (no graph DB).
pub fn trace_lineage(
    root_type: &str,
    root_id: &str,
    links: &[EvidenceLink],
    plans: &[ResearchPlanRevision],
    hypotheses: &[ResearchHypothesis],
    runs: &[RunRecord],
    artifacts: &[Artifact],
) -> LineageTrace {
    let mut downstream = Vec::new();
    let mut upstream = Vec::new();
    let mut missing_links = Vec::new();

    // BFS downstream: source -> target
    let mut visited_down = HashSet::new();
    visited_down.insert((root_type.to_string(), root_id.to_string()));
    let mut queue_down = vec![(root_type.to_string(), root_id.to_string())];
    while let Some((cur_t, cur_id)) = queue_down.pop() {
        for l in links {
            if l.source_type == cur_t && l.source_id == cur_id {
                let key = (l.target_type.clone(), l.target_id.clone());
                if visited_down.insert(key.clone()) {
                    let (label, sublabel, status) = label_for(
                        &l.target_type,
                        &l.target_id,
                        plans,
                        hypotheses,
                        runs,
                        artifacts,
                    );
                    if status == "missing"
                        || l.verification_state == "incomplete"
                        || l.verification_state == "missing"
                    {
                        missing_links.push(format!(
                            "{} -> {} ({})",
                            cur_id, l.target_id, l.verification_state
                        ));
                    }
                    downstream.push(LineageNode {
                        entity_type: l.target_type.clone(),
                        entity_id: l.target_id.clone(),
                        label,
                        sublabel,
                        status,
                        relation: l.relation.clone(),
                        verification_state: l.verification_state.clone(),
                    });
                    queue_down.push(key);
                }
            }
        }
        // Implicit run -> artifact links for complete traversal even without redundant rows
        if cur_t == "run" {
            for a in artifacts
                .iter()
                .filter(|a| a.run_id.as_deref() == Some(cur_id.as_str()))
            {
                let key = ("artifact".to_string(), a.id.clone());
                if visited_down.insert(key.clone()) {
                    let (label, sublabel, status) =
                        label_for("artifact", &a.id, plans, hypotheses, runs, artifacts);
                    downstream.push(LineageNode {
                        entity_type: "artifact".into(),
                        entity_id: a.id.clone(),
                        label,
                        sublabel,
                        status,
                        relation: "produced".into(),
                        verification_state: if a.parser_status == "malformed" {
                            "incomplete".into()
                        } else {
                            "verified".into()
                        },
                    });
                }
            }
        }
    }

    // BFS upstream: target -> source
    let mut visited_up = HashSet::new();
    visited_up.insert((root_type.to_string(), root_id.to_string()));
    let mut queue_up = vec![(root_type.to_string(), root_id.to_string())];
    while let Some((cur_t, cur_id)) = queue_up.pop() {
        // Implicit artifact -> run
        if cur_t == "artifact" {
            if let Some(art) = artifacts.iter().find(|a| a.id == cur_id) {
                if let Some(run_id) = &art.run_id {
                    let key = ("run".to_string(), run_id.clone());
                    if visited_up.insert(key.clone()) {
                        let (label, sublabel, status) =
                            label_for("run", run_id, plans, hypotheses, runs, artifacts);
                        upstream.push(LineageNode {
                            entity_type: "run".into(),
                            entity_id: run_id.clone(),
                            label,
                            sublabel,
                            status,
                            relation: "produced_by".into(),
                            verification_state: "verified".into(),
                        });
                        queue_up.push(key);
                    }
                } else {
                    missing_links.push(format!("Artifact {cur_id} has no associated parent run."));
                }
            }
        }
        for l in links {
            if l.target_type == cur_t && l.target_id == cur_id {
                let key = (l.source_type.clone(), l.source_id.clone());
                if visited_up.insert(key.clone()) {
                    let (label, sublabel, status) = label_for(
                        &l.source_type,
                        &l.source_id,
                        plans,
                        hypotheses,
                        runs,
                        artifacts,
                    );
                    upstream.push(LineageNode {
                        entity_type: l.source_type.clone(),
                        entity_id: l.source_id.clone(),
                        label,
                        sublabel,
                        status,
                        relation: format!("reverse:{}", l.relation),
                        verification_state: l.verification_state.clone(),
                    });
                    queue_up.push(key);
                }
            }
        }
    }

    LineageTrace {
        root_type: root_type.into(),
        root_id: root_id.into(),
        upstream,
        downstream,
        missing_links,
    }
}

/// Build a 5-column swimlane graph (`0:plan_revision`, `1:hypothesis`, `2:analysis`, `3:run`, `4:artifact`).
/// Never exposes contents of RestrictedConfidential artifacts.
pub fn build_lineage_graph(
    workspace_id: &str,
    catalog: &[crate::models::AnalysisCatalogItem],
    plans: &[ResearchPlanRevision],
    hypotheses: &[ResearchHypothesis],
    runs: &[RunRecord],
    artifacts: &[Artifact],
    links: &[EvidenceLink],
) -> crate::models::LineageGraph {
    use crate::models::{LineageGraph, LineageGraphEdge, LineageGraphNode};
    let mut nodes: Vec<LineageGraphNode> = Vec::new();
    let mut node_keys = HashSet::new();

    let mut push_node = |entity_type: &str,
                         entity_id: &str,
                         label: String,
                         sublabel: String,
                         status: String,
                         column: u8| {
        let key = format!("{entity_type}:{entity_id}");
        if node_keys.insert(key.clone()) {
            nodes.push(LineageGraphNode {
                key,
                entity_type: entity_type.into(),
                entity_id: entity_id.into(),
                label,
                sublabel,
                status,
                column,
            });
        }
    };

    for p in plans {
        push_node(
            "plan_revision",
            &p.id,
            p.version_label.clone(),
            p.title.clone(),
            "recorded".into(),
            0,
        );
    }
    for h in hypotheses {
        push_node(
            "hypothesis",
            &h.id,
            h.code.clone(),
            h.statement.chars().take(60).collect(),
            h.status_label.clone(),
            1,
        );
    }
    for c in catalog {
        let st = if c.definition.disabled_permanent {
            "disabled".into()
        } else {
            format!("{:?}", c.gate.overall_status).to_lowercase()
        };
        push_node(
            "analysis",
            &c.definition.id,
            c.definition.stage_code.clone(),
            c.definition.title.clone(),
            st,
            2,
        );
    }
    for r in runs {
        push_node(
            "run",
            &r.id,
            format!("{} ({})", r.analysis_id, &r.id[..r.id.len().min(8)]),
            r.output_dir_rel.clone().unwrap_or_else(|| r.origin.clone()),
            format!("{:?}", r.scientific_status).to_lowercase(),
            3,
        );
    }
    for a in artifacts {
        if a.artifact_type != "csv_table" && a.artifact_type != "rds_attachment" {
            continue;
        }
        let fname = a
            .relative_path
            .split('/')
            .next_back()
            .unwrap_or(&a.relative_path)
            .to_string();
        let label = if a.sensitivity == crate::models::ArtifactSensitivity::RestrictedConfidential {
            format!("[RESTRICTED] {fname}")
        } else {
            fname
        };
        push_node(
            "artifact",
            &a.id,
            label,
            a.relative_path.clone(),
            a.parser_status.clone(),
            4,
        );
    }

    let mut edges = Vec::new();
    let mut edge_seen = HashSet::new();
    for l in links {
        let sk = format!("{}:{}", l.source_type, l.source_id);
        let tk = format!("{}:{}", l.target_type, l.target_id);
        if node_keys.contains(&sk) && node_keys.contains(&tk) {
            let ek = (sk.clone(), tk.clone(), l.relation.clone());
            if edge_seen.insert(ek) {
                edges.push(LineageGraphEdge {
                    source_key: sk,
                    target_key: tk,
                    relation: l.relation.clone(),
                    verification_state: l.verification_state.clone(),
                });
            }
        }
    }
    for a in artifacts {
        if let Some(ref rid) = a.run_id {
            let sk = format!("run:{rid}");
            let tk = format!("artifact:{}", a.id);
            if node_keys.contains(&sk) && node_keys.contains(&tk) {
                let ek = (sk.clone(), tk.clone(), "produced".into());
                if edge_seen.insert(ek) {
                    edges.push(LineageGraphEdge {
                        source_key: sk,
                        target_key: tk,
                        relation: "produced".into(),
                        verification_state: if a.parser_status == "malformed" {
                            "incomplete".into()
                        } else {
                            "verified".into()
                        },
                    });
                }
            }
        }
    }

    LineageGraph {
        workspace_id: workspace_id.into(),
        nodes,
        edges,
    }
}
