#!/usr/bin/env python3
"""Generate clearly fictional synthetic fixtures for Thesis Studio V1.
Never includes real thesis observations. Computes real SHA256 manifests.
"""
import hashlib
import json
import os
from pathlib import Path
from statistics import NormalDist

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


def _coefficient_rows(rows: list, n: int, unit: str, scale: str) -> str:
    """Invented estimates with their intervals and p-values (normal approximation, Holm within each kind of error)."""
    head = "model_id,term_id,term_label,se_type,estimator,estimate,std_error,ci_lower,ci_upper,p_value,p_holm,n_obs,unit,scale,ci_level,warning"
    p = [2 * (1 - NormalDist().cdf(abs(r[5] / r[6]))) if r[5] is not None else None for r in rows]
    holm = [None] * len(rows)
    for kind in {r[3] for r in rows}:
        order = sorted((i for i, r in enumerate(rows) if r[3] == kind and p[i] is not None), key=lambda i: p[i])
        worst = 0.0
        for place, i in enumerate(order):
            worst = max(worst, min(1.0, p[i] * (len(order) - place)))
            holm[i] = worst
    lines = [head]
    for i, (model, term, label, se_type, estimator, estimate, error, note) in enumerate(rows):
        if estimate is None:
            numbers = "NA,NA,NA,NA,NA,NA"
        else:
            half = 1.959964 * error
            adjusted = f"{holm[i]:.8f}" if estimator == "OLS" else "NA"
            numbers = f"{estimate:.10f},{error:.10f},{estimate - half:.10f},{estimate + half:.10f},{p[i]:.8f},{adjusted}"
        lines.append(f"{model},{term},{label},{se_type},{estimator},{numbers},{n},{unit},{scale},0.95,{note}")
    return "\n".join(lines) + "\n"


def build_garden_fictional() -> None:
    base = ROOT / "garden_fictional"
    out = base / "outputs"
    write_text(
        base / "R" / "config.R",
        """# FICTIONAL FIXTURE ONLY - an invented study of home gardening
# Never edited by Thesis Studio.
cfg <- list(
  study_id = "garden_fictional_people",
  synthetic_fixture = TRUE,
  seed = 20260601L,
  approval_age_groups = FALSE,
  approval_main_model = FALSE,
  approval_season_check = FALSE,
  approval_forecast = FALSE,
  expected_invited_people = 2400L,
  expected_eligible_people = 2150L,
  expected_participating_people = 1184L,
  expected_retest_people = 140L
)
""",
    )
    write_text(
        base / "R" / "run_garden.R",
        """# FICTIONAL FIXTURE ONLY - stub R entrypoints of the home gardening example
garden_ready <- function() {
  cat("START garden_ready synthetic_fixture=TRUE\\n")
  cat("BLOCK KNOWHOW status=OK\\n")
  cat("BLOCK SHARING status=OK\\n")
  cat("BLOCK CALM status=OK\\n")
  cat("CHECKPOINT count=1/1 label=garden_smoke\\n")
  cat("COMPLETED_STAGE garden_ready\\n")
  invisible(list(status = "COMPLETED_STAGE", synthetic = TRUE))
}

garden_ages <- function(previous, workers = 3L) {
  stop("Disabled in fictional fixture; the age group check needs a recorded approval and R runtime.")
}

garden_stage <- function(stage, workers = 4L, resume_from = NULL) {
  stop("Disabled in fictional fixture; inferential stages never run during development.")
}
""",
    )
    write_text(
        base / "docs" / "Garden_Plan_v1.md",
        """# Home Gardening and Evening Calm: Analysis Plan (SYNTHETIC v1.0)

> **SYNTHETIC FIXTURE:** All sample counts, hypotheses, and outputs in this directory are invented to try out Thesis Studio.

One online questionnaire, answered once by adults who grow plants at home. A small group answered it again two weeks later.

## Research Questions
- **RQ1:** Do weekly gardening hours and sharing the harvest go with a calmer evening?
- **RQ2:** Does growing know-how change what the hours go with?
- **RQ3:** Do people of three age groups understand the questions in the same way?

## Hypotheses
- **H1:** Weekly gardening hours (`HOURS`) are positively related to evening calm (`CALM`).
- **H2:** The relationship of weekly gardening hours with evening calm (`CALM`) is stronger with more growing know-how (`HOURS_X_KNOWHOW`).
- **H3:** Sharing the harvest (`SHARING`) is positively related to evening calm (`CALM`).
- **H4:** The evening calm scale (`CALM`) measures the same thing in people under 35, from 35 to 59, and from 60.
""",
    )
    write_text(
        base / "docs" / "Garden_Freeze_Record.md",
        """# Data Freeze Record (SYNTHETIC)

- **Freeze ID:** `FRZ-GARDEN-2026-05`
- **Fieldwork window (fictional):** 2026-04-06 to 2026-05-17
- **Invited people:** 2400
- **Eligible people:** 2150
- **People who took part:** 1184
- **People who answered twice:** 140
- **Status:** Frozen synthetic fixture (no answers of single people included in Git).
""",
    )
    write_text(
        base / "renv.lock",
        json.dumps(
            {
                "R": {"Version": "4.6.2", "Repositories": [{"Name": "CRAN", "URL": "https://cloud.r-project.org"}]},
                "Packages": {
                    name: {"Package": name, "Version": version, "Source": "Repository"}
                    for name, version in (
                        ("lavaan", "0.6-19"),
                        ("semTools", "0.5-7"),
                        ("sandwich", "3.1-1"),
                        ("lmtest", "0.9-40"),
                        ("future.apply", "1.11.3"),
                    )
                },
            },
            indent=2,
        )
        + "\n",
    )

    write_text(
        out / "20260601_090000_sample" / "sample_overview.csv",
        """metric,expected_count,observed_count,unit,source_note
invited_people,2400,2400,people,fictional metadata
eligible_people,2150,2150,people,fictional metadata
participating_people,1184,1184,people,fictional metadata
retest_people,140,140,people,fictional metadata
""",
    )
    write_text(
        out / "20260601_090000_sample" / "stage_status.csv",
        """stage,label,process_status,scientific_status,n_people,warnings
invited,Invitations,finished,verified,2400,none
eligible,Eligibility Screening,finished,verified,2150,250 fictional people without a growing space excluded
answered,Completed Questionnaires,finished,verified,1184,140 of them answered again after two weeks
""",
    )

    scales = out / "20260602_100000_scales"
    write_text(
        scales / "icc_retest.csv",
        """construct,icc_model,statistic_type,estimate,ci_lower,ci_upper,n_people,warning
KNOWHOW,"ICC(2,1)",absolute_agreement,0.83120000,0.77210000,0.87610000,140,none
SHARING,"ICC(2,1)",absolute_agreement,0.71450000,0.62240000,0.78740000,140,none
CALM,"ICC(2,1)",absolute_agreement,0.54370000,0.41540000,0.65090000,140,Evening calm moves within two fictional weeks; review before use
""",
    )
    write_text(
        scales / "reliability_omega_alpha.csv",
        """construct,statistic_type,estimate,ci_lower,ci_upper,n_people,scale,warning
KNOWHOW,McDonald_Omega_t,0.81260000,0.79540000,0.82870000,1184,score_0_10,none
KNOWHOW,Cronbach_Alpha,0.80430000,0.78640000,0.82120000,1184,score_0_10,none
SHARING,McDonald_Omega_t,0.76890000,0.74680000,0.78950000,1184,score_0_10,none
SHARING,Cronbach_Alpha,0.76120000,0.73840000,0.78250000,1184,score_0_10,none
CALM,McDonald_Omega_t,0.92340000,0.91660000,0.92980000,1184,score_0_10,Two parts of the calm scale overlap in fictional data
CALM,Cronbach_Alpha,0.91870000,0.91150000,0.92550000,1184,score_0_10,none
""",
    )
    write_text(
        scales / "htmt2_overlap.csv",
        """pair_a,pair_b,htmt2,n_people,note
CALM_BODY,CALM_MIND,0.95730000,1184,Elevated fictional overlap; diagnostic review needed
KNOWHOW,SHARING,0.41280000,1184,none
SHARING,CALM,0.33650000,1184,none
""",
    )

    fit_head = "model_id,fit_type,estimator,chisq,df,cfi,tli,rmsea,srmr,n_obs,admissible,warning\n"
    write_text(
        out / "20260603_110000_original_factors" / "cfa_fit_summary.csv",
        fit_head
        + """FOUR_SCALES,Scaled,MLR,290.20000000,84,0.96110000,0.95140000,0.04560000,0.03470000,1184,FALSE,Heywood case: negative residual variance on CALM_ITEM2 (-0.067)
FOUR_SCALES,Robust,MLR,302.70000000,84,0.95880000,0.94850000,0.04690000,0.03470000,1184,FALSE,Non-positive definite latent covariance matrix (fictional)
""",
    )
    shorter = out / "20260604_120000_short_factors"
    write_text(
        shorter / "models_fit_comparison.csv",
        fit_head
        + """THREE_SCALES,Scaled,MLR,298.40000000,87,0.96010000,0.95180000,0.04530000,0.03520000,1184,TRUE,Technical screen passed; academic review pending
THREE_SCALES,Robust,MLR,311.90000000,87,0.95780000,0.94910000,0.04670000,0.03520000,1184,TRUE,Technical screen passed; academic review pending
THREE_SHORT,Scaled,MLR,171.60000000,62,0.97640000,0.97030000,0.03870000,0.02910000,1184,TRUE,Technical screen passed; academic review pending
THREE_SHORT,Robust,MLR,180.30000000,62,0.97450000,0.96790000,0.04020000,0.02910000,1184,TRUE,Technical screen passed; academic review pending
ONE_SCALE,Scaled,MLR,1412.90000000,90,0.75040000,0.70880000,0.11150000,0.10830000,1184,TRUE,Fits poorly in fictional data
ONE_SCALE,Robust,MLR,1466.20000000,90,0.74160000,0.69850000,0.11370000,0.10830000,1184,TRUE,Fits poorly in fictional data
""",
    )
    write_text(
        shorter / "models_nested_steps.csv",
        """step_id,model_a,model_b,delta_chisq,delta_df,p_value,delta_cfi_robust,status_note
GD_S1,FOUR_SCALES,THREE_SCALES,NA,3,NA,-0.00100000,Baseline inadmissible; descriptive only
GD_S2,THREE_SCALES,ONE_SCALE,846.31000000,3,0.00000000,-0.21620000,Requires researcher review
""",
    )

    ages = out / "20260605_093000_ages_partial"
    write_text(
        ages / "ages_invariance_steps.csv",
        """model_block,step_name,fit_type,cfi,rmsea,delta_cfi,status,warning
KNOWHOW,Configural,Scaled,0.98210000,0.04110000,NA,completed,none
KNOWHOW,Equal_Loadings,Scaled,0.98050000,0.03980000,-0.00160000,completed,none
SHARING,Configural,Scaled,0.99030000,0.03540000,NA,completed,none
SHARING,Equal_Loadings,Scaled,0.98870000,0.03490000,-0.00160000,completed,none
CALM,Configural,Scaled,0.97460000,0.05230000,NA,completed,none
CALM,Equal_Loadings,Scaled,0.97120000,0.05060000,-0.00340000,completed,none
CALM,Equal_Intercepts,Robust,NA,NA,NA,NOT_RUN,Stopped before the last step in this fictional run
""",
    )
    write_text(ages / "ages_checkpoint.dat", "FICTIONAL_BINARY_CHECKPOINT_PLACEHOLDER_NOT_REAL_RDS\n")
    write_text(
        ages / "checkpoint_manifest.json",
        json.dumps(
            {
                "schema_version": "1.0",
                "analysis_id": "gd_ages",
                "synthetic_fixture": True,
                "completed_blocks": [f"{b}_{s}" for b in ("KNOWHOW", "SHARING", "CALM") for s in ("configural", "equal_loadings")],
                "pending_blocks": [f"{b}_equal_intercepts" for b in ("KNOWHOW", "SHARING", "CALM")],
                "checkpoint_file": "ages_checkpoint.dat",
                "source_config_sha256": sha256_file(base / "R" / "config.R"),
            },
            indent=2,
        )
        + "\n",
    )

    # The same model from two runs; one number of the second run is moved on purpose by 0.0057.
    names = {
        "HOURS": "Weekly gardening hours",
        "KNOWHOW": "Growing know-how",
        "SHARING": "Sharing the harvest",
        "SPACE": "Size of the growing space",
        "HOURS_X_KNOWHOW": "Hours x know-how",
    }
    plain = {
        "HOURS": (0.1763402218, 0.0284115307, "fictional_demo_only"),
        "KNOWHOW": (0.0925117403, 0.0291730264, "fictional_demo_only"),
        "SHARING": (0.1312650947, 0.0287902115, "fictional_demo_only"),
        "SPACE": (-0.0287341160, 0.0279446038, "fictional_negative_nonsig"),
        "HOURS_X_KNOWHOW": (0.0614208852, 0.0276631490, "fictional_demo_only"),
    }
    robust = {"HOURS": 0.0302740816, "KNOWHOW": 0.0306518227, "SHARING": 0.0299023641, "SPACE": 0.0291157702, "HOURS_X_KNOWHOW": 0.0318809435}
    missing = ("GD_MAIN", "RENTED_HOME", "Rented home", "conventional_OLS", "OLS", None, None, "missing_in_fictional_spec")

    def ols(move: dict, note=None):
        return [
            ("GD_MAIN", k, names[k], "conventional_OLS", "OLS", e + move.get(k, (0, ""))[0], s, move.get(k, (0, note or w))[1])
            for k, (e, s, w) in plain.items()
        ]

    hc3 = [("GD_MAIN", k, names[k], "HC3", "OLS", plain[k][0], s, "fictional_hc3") for k, s in robust.items()]
    write_text(
        out / "20260608_130000_main_seq_demo" / "main_coefficients.csv",
        _coefficient_rows([*ols({}), *hc3, missing], 1184, "std_beta", "standardized"),
    )
    write_text(
        out / "20260608_150000_main_par_demo" / "main_coefficients.csv",
        _coefficient_rows(
            [*ols({"HOURS": (2e-10, "fictional_demo_only"), "SPACE": (0.0057, "deliberate_drift_0.0057_test")}), missing],
            1184,
            "std_beta",
            "standardized",
        ),
    )
    spss = out / "20260609_100000_spss_main"
    write_text(
        spss / "spss_ols_coefficients.csv",
        _coefficient_rows(ols({"KNOWHOW": (1e-10, "external_spss_fictional")}, "external_spss_fictional"), 1184, "std_beta", "standardized"),
    )
    write_text(
        spss / "external_metadata.json",
        json.dumps(
            {
                "source_software": "SPSS Statistics (fictional export)",
                "estimand": "conventional_OLS",
                "unit_of_analysis": "person",
                "n_obs": 1184,
                "controls": ["growing_space"],
                "scale": "standardized",
                "ci_level": 0.95,
                "declared_tolerance": 1e-8,
                "synthetic_fixture": True,
            },
            indent=2,
        )
        + "\n",
    )
    pls = out / "20260609_120000_smartpls_paths"
    write_text(
        pls / "smartpls_path_coefficients.csv",
        _coefficient_rows(
            [
                ("GD_PLS", "HOURS", names["HOURS"], "bootstrap_BCA", "PLS-SEM", 0.1894, 0.0301, "external_pls_different_estimand_and_N"),
                ("GD_PLS", "SHARING", names["SHARING"], "bootstrap_BCA", "PLS-SEM", 0.1477, 0.0316, "external_pls_different_estimand_and_N"),
            ],
            1102,
            "pls_path",
            "composite",
        ),
    )
    write_text(
        pls / "external_metadata.json",
        json.dumps(
            {
                "source_software": "SmartPLS 4 (fictional external reference)",
                "estimand": "PLS-SEM composite path",
                "unit_of_analysis": "person",
                "n_obs": 1102,
                "controls": ["none"],
                "scale": "composite",
                "ci_level": 0.95,
                "synthetic_fixture": True,
            },
            indent=2,
        )
        + "\n",
    )
    write_text(
        out / "20260610_140000_sensitive_people" / "person_influence_RESTRICTED.csv",
        """fictional_person_code,cooks_d,leverage,dfbeta_hours,restricted_note
SYNTH_P0001,0.009,0.017,0.006,RESTRICTED_FICTIONAL_ROW_HIDDEN_BY_DEFAULT
SYNTH_P0002,0.002,0.008,-0.001,RESTRICTED_FICTIONAL_ROW_HIDDEN_BY_DEFAULT
""",
    )

    frozen = ("R/config.R", "R/run_garden.R", "docs/Garden_Plan_v1.md", "docs/Garden_Freeze_Record.md", "renv.lock")
    write_text(
        base / "manifest.json",
        json.dumps(
            {
                "schema_version": "1.0",
                "adapter_id": "garden_2026",
                "adapter_version": "1.0.0",
                "study_id": "garden_fictional_people",
                "title": "Home Gardening and Evening Calm (Synthetic Study)",
                "title_ar": "الزراعة المنزلية وهدوء المساء (دراسة افتراضية)",
                "synthetic_fixture": True,
                "freeze_id": "FRZ-GARDEN-2026-05",
                "frozen_files_sha256": {rel: sha256_file(base / rel) for rel in frozen},
                "expected_counts": {
                    "invited_people": 2400,
                    "eligible_people": 2150,
                    "participating_people": 1184,
                    "retest_people": 140,
                },
                "fieldwork_window": "2026-04-06 to 2026-05-17 (fictional)",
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

> **SYNTHETIC FIXTURE:** Distinct university-advising research study verifying Thesis Studio adapter generality: the application core holds no constants of any study.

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
    build_garden_fictional()
    build_eduwell_fictional()
    build_custom_study_fictional()
    print("Fixtures generated under", ROOT)
