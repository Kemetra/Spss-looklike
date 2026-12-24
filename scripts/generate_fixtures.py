#!/usr/bin/env python3
"""Generate clearly fictional synthetic fixtures for Thesis Studio V1.
Never includes real thesis observations. Computes real SHA256 manifests.
"""
import hashlib
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "fixtures"


def write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8", newline="\n")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def build_v38_fictional() -> None:
    base = ROOT / "v38_fictional"
    write_text(
        base / "R" / "config.R",
        """# FICTIONAL FIXTURE ONLY — NOT REAL THESIS V38 CONFIG
# Never edited by Thesis Studio.
cfg <- list(
  study_id = "v38_fictional_logistics",
  synthetic_fixture = TRUE,
  seed = 20261201L,
  approval_measurement_review = FALSE,
  approval_stage06 = FALSE,
  approval_stage07 = FALSE,
  approval_stage08_exploratory = FALSE,
  approval_stage08_cv = FALSE,
  allow_independent_errors = FALSE,
  expected_branches_total = 410L,
  expected_branches_eligible = 380L,
  expected_branches_participating = 362L,
  expected_individual_responses = 610L,
  expected_matched_pairs = 248L
)
""",
    )
    write_text(
        base / "R" / "run_parallel.R",
        """# FICTIONAL FIXTURE ONLY — Stub R entrypoints matching V38 adapter contract
parallel_preflight <- function() {
  cat("START parallel_preflight synthetic_fixture=TRUE\\n")
  cat("BLOCK JOINT6 status=OK\\n")
  cat("BLOCK LSQ5 status=OK\\n")
  cat("BLOCK OP1 status=OK\\n")
  cat("CHECKPOINT count=1/1 label=preflight_smoke\\n")
  cat("COMPLETED_STAGE parallel_preflight\\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

run_parallel_mi01 <- function(previous, workers = 3L) {
  stop("Disabled in fictional fixture; real MI01 runs require owner approval and R runtime.")
}

run_parallel_stage <- function(stage, workers = 4L, resume_from = NULL) {
  stop("Disabled in fictional fixture; inferential stages never run during development.")
}
""",
    )
    write_text(
        base / "docs" / "Fictional_SAP_v1.md",
        """# Fictional Statistical Analysis Plan — Logistics Service Quality (SYNTHETIC v1.0)

> **SYNTHETIC FIXTURE:** All sample counts, hypotheses, and outputs in this directory are fictional demonstration artifacts created solely for Thesis Studio software verification.

## Research Questions
- **RQ1:** How strongly do dimensions of fictional logistics service quality (LSQ) associate with operational performance (OP) across paired branch respondents?
- **RQ2:** Do manager and deputy assessments show acceptable inter-rater agreement and ordinal measurement invariance prior to aggregation?

## Hypotheses
- **H1:** Perceived timeliness (`LSQ_TIME`) positively associates with operational reliability (`OP_REL`).
- **H2:** Information accuracy (`LSQ_INFO`) positively associates with operational reliability (`OP_REL`).
- **H3:** Order discrepancy handling (`LSQ_DISC`) positively associates with operational reliability (`OP_REL`).
- **H4:** Personnel contact quality (`LSQ_CONT`) relates to operational reliability (`OP_REL`) under robust HC3 inference.
""",
    )
    write_text(
        base / "docs" / "Fictional_Freeze_Record.md",
        """# Fictional Data Freeze Record (SYNTHETIC)

- **Freeze ID:** `FRZ-SYNTH-2026-12-01`
- **Fieldwork window (fictional):** 2026-10-01 to 2026-11-10
- **Total fictional branches:** 410
- **Eligible fictional branches:** 380
- **Participating fictional branches:** 362
- **Individual responses:** 610
- **Matched manager/deputy pairs:** 248
- **Status:** Frozen synthetic fixture (no individual-level observations included in Git).
""",
    )

    # Outputs: Stage 00-02 completed
    s00 = base / "outputs" / "20261201_090000_stage00_02_completed"
    write_text(
        s00 / "stage_status.csv",
        "stage,label,process_status,scientific_status,n_branches,n_responses,warnings\n"
        "stage_00,Data Freeze Audit,finished,verified,410,610,none\n"
        "stage_01,Exclusion Screening,finished,verified,380,610,30 fictional ineligible branches excluded\n"
        "stage_02,Participation & Pairing,finished,verified,362,610,248 matched pairs identified\n",
    )
    write_text(
        s00 / "sample_overview.csv",
        "metric,expected_count,observed_count,unit,source_note\n"
        "total_branches,410,410,branches,fictional metadata\n"
        "eligible_branches,380,380,branches,fictional metadata\n"
        "participating_branches,362,362,branches,fictional metadata\n"
        "individual_responses,610,610,responses,fictional metadata\n"
        "matched_pairs,248,248,pairs,fictional metadata\n",
    )
    write_text(
        s00 / "run.log",
        "2026-12-01T09:00:00Z START stage=00_02 synthetic=TRUE\n"
        "2026-12-01T09:00:03Z CHECKPOINT count=3/3\n"
        "2026-12-01T09:00:04Z COMPLETED_STAGE stage_00_02\n",
    )

    # Stage 03 weak inter-rater agreement
    s03 = base / "outputs" / "20261202_101500_stage03_agreement"
    write_text(
        s03 / "icc_agreement.csv",
        "construct,icc_model,statistic_type,estimate,ci_lower,ci_upper,n_pairs,warning\n"
        'LSQ_TIME,"ICC(2,1)",absolute_agreement,0.41250000,0.31200000,0.50480000,248,Weak inter-rater agreement observed in fictional pair fixture\n'
        'LSQ_INFO,"ICC(2,1)",absolute_agreement,0.38810000,0.28520000,0.48340000,248,Weak inter-rater agreement observed in fictional pair fixture\n'
        'LSQ_DISC,"ICC(2,1)",absolute_agreement,0.45190000,0.35410000,0.54010000,248,Review aggregation assumption before Stage 06\n'
        'LSQ_CONT,"ICC(2,1)",absolute_agreement,0.36940000,0.26400000,0.46710000,248,Weak inter-rater agreement observed\n'
        'OP_REL,"ICC(2,1)",absolute_agreement,0.49320000,0.39900000,0.57740000,248,Moderate-low agreement; review required\n',
    )
    write_text(
        s03 / "run.log",
        "2026-12-02T10:15:00Z START stage=03 synthetic=TRUE\n"
        "2026-12-02T10:15:05Z WARNING: Weak manager/deputy ICC(2,1) agreement on multiple fictional constructs.\n"
        "2026-12-02T10:15:06Z ADMISSIBLE_REVIEW_REQUIRED stage_03\n",
    )

    # Stage 04 reliability & facet overlap
    s04 = base / "outputs" / "20261203_110000_stage04_reliability"
    write_text(
        s04 / "reliability_omega_alpha.csv",
        "construct,statistic_type,estimate,ci_lower,ci_upper,n_responses,scale,warning\n"
        "LSQ_TIME,McDonald_Omega_t,0.88410000,0.86120000,0.90450000,610,ordinal_1_5,none\n"
        "LSQ_TIME,Cronbach_Alpha,0.87120000,0.84810000,0.89200000,610,ordinal_1_5,none\n"
        "LSQ_INFO,McDonald_Omega_t,0.85900000,0.83420000,0.88100000,610,ordinal_1_5,none\n"
        "LSQ_DISC,McDonald_Omega_t,0.84220000,0.81510000,0.86690000,610,ordinal_1_5,none\n"
        "LSQ_CONT,McDonald_Omega_t,0.83150000,0.80280000,0.85780000,610,ordinal_1_5,none\n"
        "OP_REL,McDonald_Omega_t,0.90120000,0.88200000,0.91810000,610,ordinal_1_5,High overlap reported among fictional OP facets\n",
    )
    write_text(
        s04 / "htmt2_overlap.csv",
        "pair_a,pair_b,htmt2,n_responses,note\n"
        "OP_FACET1,OP_FACET2,0.93410000,610,Elevated fictional overlap; diagnostic review needed\n"
        "LSQ_TIME,LSQ_INFO,0.68450000,610,none\n"
        "LSQ_DISC,LSQ_CONT,0.64120000,610,none\n",
    )
    write_text(
        s04 / "run.log",
        "2026-12-03T11:00:00Z START stage=04 synthetic=TRUE\n"
        "2026-12-03T11:00:09Z WARNING: OP_FACET1 / OP_FACET2 HTMT2=0.9341 in fictional fixture.\n"
        "2026-12-03T11:00:10Z ADMISSIBLE_REVIEW_REQUIRED stage_04\n",
    )

    # Stage 05 CFA inadmissible
    s05 = base / "outputs" / "20261204_140000_stage05_cfa_inadmissible"
    write_text(
        s05 / "cfa_fit_summary.csv",
        "model_id,fit_type,estimator,chisq,df,cfi,tli,rmsea,srmr,n_obs,admissible,warning\n"
        "CFA_8F_ORIG,Scaled,WLSMV,642.18400000,247,0.91840000,0.90210000,0.06840000,0.06120000,610,FALSE,Heywood case: negative residual variance on OP_ITEM4 (-0.041)\n"
        "CFA_8F_ORIG,Robust,WLSMV,589.41200000,247,0.89230000,0.87440000,0.07910000,0.06120000,610,FALSE,Non-positive definite latent covariance matrix (fictional)\n",
    )
    write_text(
        s05 / "run.log",
        "2026-12-04T14:00:00Z START stage=05 model=CFA_8F_ORIG synthetic=TRUE\n"
        "2026-12-04T14:00:18Z WARNING: Heywood case negative residual variance OP_ITEM4 = -0.0412\n"
        "2026-12-04T14:00:19Z WARNING: Covariance matrix of latent variables is not positive definite\n"
        "2026-12-04T14:00:20Z FAILED_OR_TECHNICAL_REVIEW stage_05\n",
    )

    # MD01 diagnostics
    md01 = base / "outputs" / "20261205_160000_md01_diagnostics"
    write_text(
        md01 / "md01_fit_comparison.csv",
        "model_id,fit_type,estimator,chisq,df,cfi,tli,rmsea,srmr,n_obs,admissible,warning\n"
        "MD01_JOINT6,Scaled,WLSMV,418.91200000,231,0.95820000,0.95010000,0.04890000,0.04620000,610,TRUE,Technical screen passed; academic review pending\n"
        "MD01_JOINT6,Robust,WLSMV,382.10400000,231,0.94120000,0.93140000,0.05640000,0.04620000,610,TRUE,Technical screen passed; academic review pending\n"
        "MD01_LSQ5,Scaled,WLSMV,296.44000000,160,0.96140000,0.95420000,0.04610000,0.04280000,610,TRUE,Technical screen passed; academic review pending\n"
        "MD01_LSQ5,Robust,WLSMV,274.82100000,160,0.94880000,0.94010000,0.05230000,0.04280000,610,TRUE,Technical screen passed; academic review pending\n"
        "MD01_OP1,Scaled,WLSMV,41.22000000,14,0.97100000,0.95650000,0.05620000,0.03190000,610,TRUE,Technical screen passed; academic review pending\n"
        "MD01_OP1,Robust,WLSMV,38.90500000,14,0.96240000,0.94420000,0.06180000,0.03190000,610,TRUE,Technical screen passed; academic review pending\n",
    )
    write_text(
        md01 / "md01_nested_steps.csv",
        "step_id,model_a,model_b,delta_chisq,delta_df,p_value,delta_cfi_robust,status_note\n"
        "MD01_S1,CFA_8F_ORIG,MD01_JOINT6,NA,16,NA,0.04890000,Non-comparable baseline inadmissible; descriptive only\n"
        "MD01_S2,MD01_JOINT6,MD01_LSQ5,107.28300000,71,0.00360000,0.00760000,Requires researcher review\n",
    )
    write_text(
        md01 / "run.log",
        "2026-12-05T16:00:00Z START md01 synthetic=TRUE\n"
        "2026-12-05T16:00:05Z BLOCK JOINT6 status=SCREEN_OK\n"
        "2026-12-05T16:00:10Z BLOCK LSQ5 status=SCREEN_OK\n"
        "2026-12-05T16:00:14Z BLOCK OP1 status=SCREEN_OK\n"
        "2026-12-05T16:00:15Z CHECKPOINT count=3/3\n"
        "2026-12-05T16:00:16Z ADMISSIBLE_REVIEW_REQUIRED md01\n",
    )

    # MI01 partial with checkpoint and blocked constrained robust indices
    mi01 = base / "outputs" / "20261206_093000_mi01_partial"
    write_text(
        mi01 / "mi01_invariance_steps.csv",
        "model_block,step_name,fit_type,cfi,rmsea,delta_cfi,status,warning\n"
        "JOINT6,Configural,Scaled,0.95410000,0.04920000,NA,completed,none\n"
        "JOINT6,Threshold,Scaled,0.95180000,0.04980000,-0.00230000,completed,none\n"
        "JOINT6,Loading_Constrained,Robust,NA,NA,NA,NOT_RUN,Constrained robust indices unavailable in first MI01 attempt\n"
        "LSQ5,Configural,Scaled,0.95920000,0.04710000,NA,completed,none\n"
        "LSQ5,Threshold,Scaled,0.95700000,0.04760000,-0.00220000,completed,none\n"
        "OP1,Configural,Scaled,0.96880000,0.05810000,NA,completed,none\n",
    )
    write_text(
        mi01 / "checkpoint_manifest.json",
        json.dumps(
            {
                "schema_version": "1.0",
                "analysis_id": "mi01_resume",
                "synthetic_fixture": True,
                "completed_blocks": ["JOINT6_configural", "JOINT6_threshold", "LSQ5_configural", "LSQ5_threshold", "OP1_configural"],
                "pending_blocks": ["JOINT6_loading_constrained", "LSQ5_loading_constrained", "OP1_loading_constrained"],
                "checkpoint_file": "mi01_checkpoint.dat",
                "source_config_sha256": sha256_file(base / "R" / "config.R"),
            },
            indent=2,
        )
        + "\n",
    )
    # Note: .dat placeholder instead of .rds so .gitignore never drops fixture checkpoint,
    # plus test suite creates temp .rds to prove metadata-only attachment handling.
    write_text(
        mi01 / "mi01_checkpoint.dat",
        "FICTIONAL_BINARY_CHECKPOINT_PLACEHOLDER_NOT_REAL_RDS\n",
    )
    write_text(
        mi01 / "run.log",
        "2026-12-06T09:30:00Z START mi01 synthetic=TRUE\n"
        "2026-12-06T09:31:00Z BLOCK JOINT6 step=configural_threshold status=OK\n"
        "2026-12-06T09:31:40Z CHECKPOINT count=2/6\n"
        "2026-12-06T09:32:10Z BLOCK LSQ5 step=configural_threshold status=OK\n"
        "2026-12-06T09:32:50Z CHECKPOINT count=4/6\n"
        "2026-12-06T09:33:15Z BLOCK OP1 step=configural status=OK\n"
        "2026-12-06T09:33:20Z CHECKPOINT count=5/6\n"
        "2026-12-06T09:33:25Z WARNING: Constrained robust indices unavailable; manual R2 continuation required.\n"
        "2026-12-06T09:33:26Z NOT_RUN mi01_constrained_comparison\n",
    )

    # Stage 06 historical fictional comparison fixtures (seq vs par + HC3 + SPSS + SmartPLS)
    s06_seq = base / "outputs" / "20261207_130000_stage06_seq_demo"
    write_text(
        s06_seq / "primary_coefficients.csv",
        "model_id,term_id,term_label,se_type,estimator,estimate,std_error,ci_lower,ci_upper,p_value,p_holm,n_obs,unit,scale,ci_level,warning\n"
        "M_PRIMARY,LSQ_TIME,Timeliness,conventional_OLS,OLS,0.2841920144,0.0512041180,0.1834821011,0.3849019277,0.00000006,0.00000024,362,std_beta,standardized,0.95,fictional_demo_only\n"
        "M_PRIMARY,LSQ_INFO,Information Accuracy,conventional_OLS,OLS,0.1934018821,0.0488119203,0.0973961024,0.2894076618,0.00008910,0.00026730,362,std_beta,standardized,0.95,fictional_demo_only\n"
        "M_PRIMARY,LSQ_DISC,Discrepancy Handling,conventional_OLS,OLS,-0.0418203315,0.0531048822,-0.1462679910,0.0626273280,0.43150000,0.86300000,362,std_beta,standardized,0.95,fictional_negative_nonsig\n"
        "M_PRIMARY,LSQ_CONT,Contact Quality,conventional_OLS,OLS,0.0681140029,0.0499182041,-0.0300661144,0.1662941202,0.17320000,0.34640000,362,std_beta,standardized,0.95,fictional_nonsig\n"
        "M_PRIMARY,LSQ_TIME,Timeliness,HC3,OLS,0.2841920144,0.0618442290,0.1625551281,0.4058289007,0.00000610,0.00002440,362,std_beta,standardized,0.95,fictional_hc3\n"
        "M_PRIMARY,LSQ_INFO,Information Accuracy,HC3,OLS,0.1934018821,0.0574011022,0.0805031102,0.3063006540,0.00084000,0.00252000,362,std_beta,standardized,0.95,fictional_hc3\n"
        "M_PRIMARY,LSQ_DISC,Discrepancy Handling,HC3,OLS,-0.0418203315,0.0629124401,-0.1655589012,0.0819182382,0.50670000,1.00000000,362,std_beta,standardized,0.95,fictional_hc3_nonsig\n"
        "M_PRIMARY,LSQ_CONT,Contact Quality,HC3,OLS,0.0681140029,0.0558201134,-0.0416740120,0.1779020178,0.22310000,0.44620000,362,std_beta,standardized,0.95,fictional_hc3_nonsig\n"
        "M_PRIMARY,CONTROL_AGE,Branch Tenure,conventional_OLS,OLS,NA,NA,NA,NA,NA,NA,362,std_beta,standardized,0.95,missing_in_fictional_spec\n",
    )
    write_text(
        s06_seq / "run.log",
        "2026-12-07T13:00:00Z START stage=06_seq_demo synthetic=TRUE\n"
        "2026-12-07T13:00:04Z ADMISSIBLE_REVIEW_REQUIRED stage_06_seq_demo\n",
    )

    s06_par = base / "outputs" / "20261207_150000_stage06_par_demo"
    write_text(
        s06_par / "primary_coefficients.csv",
        "model_id,term_id,term_label,se_type,estimator,estimate,std_error,ci_lower,ci_upper,p_value,p_holm,n_obs,unit,scale,ci_level,warning\n"
        "M_PRIMARY,LSQ_TIME,Timeliness,conventional_OLS,OLS,0.2841920146,0.0512041181,0.1834821012,0.3849019280,0.00000006,0.00000024,362,std_beta,standardized,0.95,fictional_demo_only\n"
        "M_PRIMARY,LSQ_INFO,Information Accuracy,conventional_OLS,OLS,0.1934018820,0.0488119203,0.0973961023,0.2894076617,0.00008910,0.00026730,362,std_beta,standardized,0.95,fictional_demo_only\n"
        "M_PRIMARY,LSQ_DISC,Discrepancy Handling,conventional_OLS,OLS,-0.0418203314,0.0531048822,-0.1462679910,0.0626273281,0.43150000,0.86300000,362,std_beta,standardized,0.95,fictional_negative_nonsig\n"
        "M_PRIMARY,LSQ_CONT,Contact Quality,conventional_OLS,OLS,0.0723140029,0.0499182041,-0.0258661144,0.1704941202,0.14810000,0.29620000,362,std_beta,standardized,0.95,deliberate_drift_0.0042_test\n"
        "M_PRIMARY,CONTROL_AGE,Branch Tenure,conventional_OLS,OLS,NA,NA,NA,NA,NA,NA,362,std_beta,standardized,0.95,missing_in_fictional_spec\n",
    )
    write_text(
        s06_par / "run.log",
        "2026-12-07T15:00:00Z START stage=06_par_demo synthetic=TRUE\n"
        "2026-12-07T15:00:03Z ADMISSIBLE_REVIEW_REQUIRED stage_06_par_demo\n",
    )

    spss = base / "outputs" / "20261208_100000_spss_ols_external"
    write_text(
        spss / "spss20_ols_coefficients.csv",
        "model_id,term_id,term_label,se_type,estimator,estimate,std_error,ci_lower,ci_upper,p_value,p_holm,n_obs,unit,scale,ci_level,warning\n"
        "M_PRIMARY,LSQ_TIME,Timeliness,conventional_OLS,OLS,0.2841920145,0.0512041180,0.1834821011,0.3849019279,0.00000006,0.00000024,362,std_beta,standardized,0.95,external_spss20_fictional\n"
        "M_PRIMARY,LSQ_INFO,Information Accuracy,conventional_OLS,OLS,0.1934018822,0.0488119203,0.0973961025,0.2894076619,0.00008910,0.00026730,362,std_beta,standardized,0.95,external_spss20_fictional\n"
        "M_PRIMARY,LSQ_DISC,Discrepancy Handling,conventional_OLS,OLS,-0.0418203315,0.0531048822,-0.1462679910,0.0626273280,0.43150000,0.86300000,362,std_beta,standardized,0.95,external_spss20_fictional\n"
        "M_PRIMARY,LSQ_CONT,Contact Quality,conventional_OLS,OLS,0.0681140028,0.0499182041,-0.0300661145,0.1662941201,0.17320000,0.34640000,362,std_beta,standardized,0.95,external_spss20_fictional\n",
    )
    write_text(
        spss / "external_metadata.json",
        json.dumps(
            {
                "source_software": "SPSS Statistics 20 (fictional export)",
                "estimand": "conventional_OLS",
                "unit_of_analysis": "branch",
                "n_obs": 362,
                "controls": ["region", "size_band"],
                "scale": "standardized",
                "ci_level": 0.95,
                "declared_tolerance": 1e-8,
                "synthetic_fixture": True,
            },
            indent=2,
        )
        + "\n",
    )

    pls = base / "outputs" / "20261208_120000_smartpls_external"
    write_text(
        pls / "smartpls_path_coefficients.csv",
        "model_id,term_id,term_label,se_type,estimator,estimate,std_error,ci_lower,ci_upper,p_value,p_holm,n_obs,unit,scale,ci_level,warning\n"
        "M_PLS_EXT,LSQ_TIME,Timeliness,bootstrap_BCA,PLS-SEM,0.3012000000,0.0490000000,0.2051000000,0.3972000000,0.00010000,NA,610,pls_path,composite,0.95,external_pls_different_estimand_and_N\n"
        "M_PLS_EXT,LSQ_INFO,Information Accuracy,bootstrap_BCA,PLS-SEM,0.2144000000,0.0520000000,0.1124000000,0.3163000000,0.00040000,NA,610,pls_path,composite,0.95,external_pls_different_estimand_and_N\n",
    )
    write_text(
        pls / "external_metadata.json",
        json.dumps(
            {
                "source_software": "SmartPLS 4 (fictional external reference)",
                "estimand": "PLS-SEM composite path",
                "unit_of_analysis": "individual_response",
                "n_obs": 610,
                "controls": ["none"],
                "scale": "composite",
                "ci_level": 0.95,
                "synthetic_fixture": True,
            },
            indent=2,
        )
        + "\n",
    )

    # Restricted confidential artifact (hidden by default!)
    sens = base / "outputs" / "20261208_140000_sensitive_branch_cv"
    write_text(
        sens / "branch_influence_cv_RESTRICTED.csv",
        "fictional_branch_code,cooks_d,leverage,dfbeta_time,restricted_note\n"
        "SYNTH_B001,0.012,0.041,0.008,RESTRICTED_FICTIONAL_ROW_HIDDEN_BY_DEFAULT\n"
        "SYNTH_B002,0.004,0.022,-0.003,RESTRICTED_FICTIONAL_ROW_HIDDEN_BY_DEFAULT\n",
    )

    # Synthetic renv.lock (read-only environment audit fixture; never alters R)
    write_text(
        base / "renv.lock",
        json.dumps(
            {
                "R": {"Version": "4.6.2", "Repositories": [{"Name": "CRAN", "URL": "https://cloud.r-project.org"}]},
                "Packages": {
                    "lavaan": {"Package": "lavaan", "Version": "0.6-19", "Source": "Repository"},
                    "semTools": {"Package": "semTools", "Version": "0.5-7", "Source": "Repository"},
                    "psych": {"Package": "psych", "Version": "2.4.6", "Source": "Repository"},
                    "sandwich": {"Package": "sandwich", "Version": "3.1-1", "Source": "Repository"},
                    "lmtest": {"Package": "lmtest", "Version": "0.9-40", "Source": "Repository"},
                    "mice": {"Package": "mice", "Version": "3.16.0", "Source": "Repository"},
                    "future.apply": {"Package": "future.apply", "Version": "1.11.3", "Source": "Repository"},
                },
            },
            indent=2,
        )
        + "\n",
    )

    # Build SHA256 manifest of R/, docs/, and renv.lock
    manifest_files = {}
    for rel in [
        "R/config.R",
        "R/run_parallel.R",
        "docs/Fictional_SAP_v1.md",
        "docs/Fictional_Freeze_Record.md",
        "renv.lock",
    ]:
        manifest_files[rel] = sha256_file(base / rel)

    write_text(
        base / "manifest.json",
        json.dumps(
            {
                "schema_version": "1.0",
                "adapter_id": "thesis_v38",
                "adapter_version": "1.0.0",
                "study_id": "v38_fictional_logistics",
                "title": "Synthetic Logistics Service Quality Study (Fictional Fixture)",
                "title_ar": "دراسة جودة الخدمات اللوجستية الافتراضية (بيانات محاكاة)",
                "synthetic_fixture": True,
                "freeze_id": "FRZ-SYNTH-2026-12-01",
                "frozen_files_sha256": manifest_files,
                "expected_counts": {
                    "total_branches": 410,
                    "eligible_branches": 380,
                    "participating_branches": 362,
                    "individual_responses": 610,
                    "matched_pairs": 248,
                },
                "fieldwork_window": "2026-10-01 to 2026-11-10 (fictional)",
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
    )


def build_eduwell_fictional() -> None:
    base = ROOT / "eduwell_fictional"
    write_text(
        base / "R" / "run_eduwell.R",
        """# FICTIONAL SECOND ADAPTER — EduWell-2026 (University Advising & Retention)
ew00_smoke <- function() {
  cat("START ew00_smoke synthetic_fixture=TRUE\\n")
  cat("BLOCK COHORT_CHECK status=OK\\n")
  cat("CHECKPOINT count=1/1 label=ew_smoke\\n")
  cat("COMPLETED_STAGE ew00_smoke\\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

ew01_descriptives <- function() {
  stop("Disabled in fictional fixture; requires installed R runtime.")
}

ew02_regression <- function(workers = 2L) {
  stop("Disabled in fictional fixture; requires explicit authorization and R runtime.")
}
""",
    )
    write_text(
        base / "docs" / "EduWell_SAP_v1.md",
        """# EduWell-2026 Analysis Plan (FICTIONAL SECOND STUDY)

> **SYNTHETIC FIXTURE:** Distinct university-advising research study verifying Thesis Studio adapter generality with zero V38 constants in the application core.

- **EW-H1:** Academic advising frequency (`ADV_FREQ`) positively relates to sense of belonging (`BELONG`).
- **EW-H2:** Sense of belonging (`BELONG`) positively relates to second-year retention intention (`RETENTION`).
""",
    )
    d1 = base / "outputs" / "20261210_090000_ew01_descriptives"
    write_text(
        d1 / "cohort_descriptives.csv",
        "construct,n_students,mean,sd,missing_n,scale\n"
        "ADV_FREQ,1240,3.42000000,0.98000000,14,1_to_5_visits\n"
        "BELONG,1240,3.78000000,0.76000000,8,likert_1_5\n"
        "RETENTION,1240,4.11000000,0.82000000,0,likert_1_5\n",
    )
    write_text(
        d1 / "run.log",
        "2026-12-10T09:00:00Z START ew01_descriptives synthetic=TRUE\n"
        "2026-12-10T09:00:02Z COMPLETED_STAGE ew01_descriptives\n",
    )

    d2 = base / "outputs" / "20261211_110000_ew02_regression"
    write_text(
        d2 / "advising_regression_ci.csv",
        "model_id,term_id,term_label,se_type,estimator,estimate,std_error,ci_lower,ci_upper,p_value,p_holm,n_obs,unit,scale,ci_level,warning\n"
        "EW_M1,ADV_FREQ,Advising Frequency,HC3,OLS,0.2215000000,0.0312000000,0.1603000000,0.2827000000,0.00000100,0.00000200,1240,std_beta,standardized,0.95,fictional_eduwell\n"
        "EW_M1,BELONG,Sense of Belonging,HC3,OLS,0.3489000000,0.0289000000,0.2922000000,0.4056000000,0.00000010,0.00000030,1240,std_beta,standardized,0.95,fictional_eduwell\n"
        "EW_M1,COMMUTER,Commuter Status,HC3,OLS,-0.0214000000,0.0355000000,-0.0910000000,0.0482000000,0.54680000,0.54680000,1240,std_beta,standardized,0.95,fictional_nonsig\n",
    )
    write_text(
        d2 / "run.log",
        "2026-12-11T11:00:00Z START ew02_regression synthetic=TRUE\n"
        "2026-12-11T11:00:05Z ADMISSIBLE_REVIEW_REQUIRED ew02_regression\n",
    )

    manifest_files = {
        "R/run_eduwell.R": sha256_file(base / "R" / "run_eduwell.R"),
        "docs/EduWell_SAP_v1.md": sha256_file(base / "docs" / "EduWell_SAP_v1.md"),
    }
    write_text(
        base / "manifest.json",
        json.dumps(
            {
                "schema_version": "1.0",
                "adapter_id": "eduwell_2026",
                "adapter_version": "1.0.0",
                "study_id": "eduwell_fictional_cohort",
                "title": "EduWell-2026: Advising & Student Retention (Synthetic Study)",
                "title_ar": "إيديوويل-2026: الإرشاد الأكاديمي واستبقاء الطلاب (دراسة افتراضية)",
                "synthetic_fixture": True,
                "freeze_id": "FRZ-EDUWELL-2026-12",
                "frozen_files_sha256": manifest_files,
                "expected_counts": {
                    "total_cohorts": 6,
                    "eligible_students": 1280,
                    "participating_students": 1240,
                },
                "fieldwork_window": "2026-09-01 to 2026-11-30 (fictional)",
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
    )


def build_custom_study_fictional() -> None:
    base = ROOT / "custom_study_fictional"
    write_text(
        base / "R" / "config.R",
        """# FICTIONAL CUSTOM R STUDY CONFIG (Read-Only)
approval_multilevel <- FALSE
""",
    )
    write_text(
        base / "R" / "run_custom.R",
        """# FICTIONAL GENERIC ADAPTER R SCRIPT — Custom Health Survey
custom_smoke <- function() {
  cat("START custom_smoke synthetic_fixture=TRUE\\n")
  cat("BLOCK STG-00 status=OK\\n")
  cat("CHECKPOINT count=1/1 label=custom_smoke\\n")
  cat("COMPLETED_STAGE custom_smoke\\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

custom_multilevel <- function(workers = 2L) {
  stop("Disabled in fictional fixture; requires approval_multilevel=TRUE and R runtime.")
}
""",
    )
    write_text(
        base / "docs" / "Custom_Study_Plan.md",
        """# Custom Health Study Plan (FICTIONAL GENERIC ADAPTER DEMO)

- **CH1:** Sleep quality (`SLEEP_Q`) negatively relates to burnout (`BURNOUT`).
- **CH2:** Shift length (`SHIFT_HRS`) positively relates to burnout (`BURNOUT`).
""",
    )
    write_text(
        base / "renv.lock",
        json.dumps(
            {
                "R": {"Version": "4.6.2", "Repositories": [{"Name": "CRAN", "URL": "https://cloud.r-project.org"}]},
                "Packages": {
                    "lme4": {"Package": "lme4", "Version": "1.1-35.5", "Source": "Repository"},
                    "sandwich": {"Package": "sandwich", "Version": "3.1-1", "Source": "Repository"},
                },
            },
            indent=2,
        )
        + "\n",
    )
    write_text(
        base / "study_config.json",
        json.dumps(
            {
                "schema_version": "1.0",
                "approval_config_rel": "R/config.R",
                "plan_title": "Custom Health Survey Analysis Plan (Synthetic)",
                "plan_source_ref": "docs/Custom_Study_Plan.md",
                "required_packages": ["lme4", "sandwich"],
                "analyses": [
                    {
                        "id": "custom_smoke",
                        "stage_code": "CH-00",
                        "category": "operational_smoke",
                        "title": "Custom Adapter Preflight Smoke",
                        "title_ar": "فحص جاهزية المحوّل العام",
                        "scientific_reference": "R/run_custom.R",
                        "r_script_rel": "R/run_custom.R",
                        "function_name": "custom_smoke",
                        "is_smoke_test": True,
                        "default_workers": 1,
                        "max_workers": 2,
                        "description": "Zero-code generic study adapter smoke check.",
                        "hypothesis_codes": [],
                    },
                    {
                        "id": "custom_diag",
                        "stage_code": "CH-01",
                        "category": "diagnostics",
                        "title": "Missingness & Variable Diagnostics",
                        "title_ar": "تشخيص القيم المفقودة والمتغيرات",
                        "scientific_reference": "docs/Custom_Study_Plan.md",
                        "r_script_rel": "R/run_custom.R",
                        "function_name": "custom_smoke",
                        "disabled_permanent": True,
                        "disabled_reason": "Historical diagnostic output imported read-only.",
                        "default_workers": 1,
                        "max_workers": 1,
                        "description": "Missingness profile and descriptive screening.",
                    },
                    {
                        "id": "custom_multilevel",
                        "stage_code": "CH-02",
                        "category": "multilevel",
                        "title": "Hospital-Nested Multilevel Burnout Model",
                        "title_ar": "نموذج الإرهاق متعدد المستويات",
                        "scientific_reference": "docs/Custom_Study_Plan.md#CH1",
                        "r_script_rel": "R/run_custom.R",
                        "function_name": "custom_multilevel",
                        "required_packages": ["lme4"],
                        "default_workers": 2,
                        "max_workers": 2,
                        "approval_flag": "approval_multilevel",
                        "description": "Gated multilevel model configured declaratively via study_config.json.",
                        "hypothesis_codes": ["CH1", "CH2"],
                    },
                ],
                "hypotheses": [
                    {
                        "code": "CH1",
                        "question_code": "CRQ1",
                        "statement": "Higher sleep quality (SLEEP_Q) associates with lower burnout (BURNOUT).",
                        "statement_ar": "يرتبط تحسن جودة النوم (SLEEP_Q) بانخفاض الإرهاق (BURNOUT).",
                        "source_ref": "docs/Custom_Study_Plan.md#CH1",
                        "constructs": ["SLEEP_Q", "BURNOUT"],
                        "analysis_ids": ["custom_diag", "custom_multilevel"],
                    },
                    {
                        "code": "CH2",
                        "question_code": "CRQ1",
                        "statement": "Longer shift duration (SHIFT_HRS) associates with higher burnout (BURNOUT).",
                        "statement_ar": "يرتبط طول ساعات المناوبة (SHIFT_HRS) بارتفاع الإرهاق (BURNOUT).",
                        "source_ref": "docs/Custom_Study_Plan.md#CH2",
                        "constructs": ["SHIFT_HRS", "BURNOUT"],
                        "analysis_ids": ["custom_multilevel"],
                    },
                ],
                "constructs": [
                    {
                        "code": "SLEEP_Q",
                        "label": "Sleep Quality Index",
                        "label_ar": "مؤشر جودة النوم",
                        "role": "predictor",
                        "scale_note": "1-7 self-report index",
                        "scoring_ref": "docs/Custom_Study_Plan.md",
                        "item_count": 4,
                    },
                    {
                        "code": "BURNOUT",
                        "label": "Staff Burnout Score",
                        "label_ar": "درجة الإرهاق الوظيفي",
                        "role": "outcome",
                        "scale_note": "0-100 composite",
                        "scoring_ref": "docs/Custom_Study_Plan.md",
                        "item_count": 8,
                    },
                ],
                "historical_dir_rules": [
                    {
                        "contains": "diag",
                        "analysis_id": "custom_diag",
                        "scientific_status": "review_required",
                        "warnings": ["Missingness on SHIFT_HRS exceeds 5% in fictional fixture."],
                    },
                    {
                        "contains": "models",
                        "analysis_id": "custom_multilevel",
                        "scientific_status": "review_required",
                        "warnings": ["Synthetic generic adapter output; review required."],
                    },
                ],
                "observed_counts": {
                    "hospitals": 12,
                    "respondents": 480,
                },
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
    )

    d_diag = base / "outputs" / "20261210_090000_diag"
    write_text(
        d_diag / "missingness_diagnostics.csv",
        "variable,missing_pct,mean_val,sd_val,note\n"
        "SLEEP_Q,1.8,4.92,1.14,low_missingness\n"
        "BURNOUT,2.5,51.40,14.80,low_missingness\n"
        "SHIFT_HRS,6.4,10.80,2.35,review_missingness_above_5pct\n"
        "SUPERVISOR_ID,NA,NA,NA,identifier_excluded_from_numeric_stats\n",
    )
    write_text(
        d_diag / "run.log",
        "2026-12-10T09:00:00Z START custom_diag synthetic_fixture=TRUE\n"
        "2026-12-10T09:00:03Z ADMISSIBLE_REVIEW_REQUIRED custom_diag\n",
    )

    d_mod = base / "outputs" / "20261210_091500_models"
    write_text(
        d_mod / "custom_coefficients.csv",
        "model_id,term_id,term_label,se_type,estimator,estimate,std_error,ci_lower,ci_upper,p_value,n_obs,warning\n"
        "CH_M1,SLEEP_Q,Sleep Quality,cluster_robust,REML,-0.34120000,0.04850000,-0.43626000,-0.24614000,0.00000100,480,fictional_custom_adapter\n"
        "CH_M1,SHIFT_HRS,Shift Duration,cluster_robust,REML,0.21940000,0.05210000,0.11728400,0.32151600,0.00003200,480,fictional_custom_adapter\n",
    )

    manifest_files = {
        rel: sha256_file(base / rel)
        for rel in [
            "R/config.R",
            "R/run_custom.R",
            "docs/Custom_Study_Plan.md",
            "renv.lock",
            "study_config.json",
        ]
    }
    write_text(
        base / "manifest.json",
        json.dumps(
            {
                "schema_version": "1.0",
                "adapter_id": "custom_r_study",
                "adapter_version": "2.0.0",
                "study_id": "CUSTOM_HEALTH_2026",
                "title": "Synthetic Custom R Study (Generic Adapter Demo)",
                "title_ar": "دراسة R مخصصة افتراضية (تجربة المحوّل العام)",
                "synthetic_fixture": True,
                "freeze_id": "FRZ-CUSTOM-2026-12",
                "frozen_files_sha256": manifest_files,
                "expected_counts": {
                    "hospitals": 12,
                    "respondents": 480,
                },
                "fieldwork_window": "2026-11-01 to 2026-12-01 (fictional)",
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
    )


if __name__ == "__main__":
    build_v38_fictional()
    build_eduwell_fictional()
    build_custom_study_fictional()
    print("Fixtures generated under", ROOT)
