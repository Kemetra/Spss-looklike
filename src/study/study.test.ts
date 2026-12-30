import { describe, expect, it } from "vitest";
import type { AnalysisCatalogItem, ParsedTable, WorkspaceOverview } from "../types/domain";
import { plainEnglish, translateBackendText } from "../i18n/backend";
import { intervalHeadline, readHypotheses } from "../components/HypothesisFigure";
import { studyState } from "./outline";

const item = (over: Record<string, unknown>) =>
  ({
    definition: { id: "gd_scales", disabledPermanent: false },
    gate: { canLaunch: true, checks: [] },
    scientificStatus: "not_run",
    latestRunId: null,
    ...over,
  }) as unknown as AnalysisCatalogItem;

describe("studyState", () => {
  it("never shows a finished run as confirmed", () => {
    expect(studyState(item({ latestRunId: "r1", scientificStatus: "review_required" }))).toBe("review");
    expect(studyState(item({ latestRunId: "r1", scientificStatus: "unknown" }))).toBe("review");
    expect(studyState(item({ latestRunId: "r1", scientificStatus: "verified" }))).toBe("verified");
  });

  it("keeps a closed gate visible even when old results exist", () => {
    expect(studyState(item({ latestRunId: "r1", gate: { canLaunch: false, checks: [] } }))).toBe("locked");
  });
});

const cell = (raw: string) => {
  const n = Number(raw);
  return { raw, numeric: raw === "NA" || Number.isNaN(n) ? null : n, isNa: raw === "NA" };
};
const table = {
  headers: ["term_id", "term_label", "se_type", "estimate", "std_error", "ci_lower", "ci_upper", "ci_level", "p_value", "p_holm"],
  rows: [
    ["A", "Alpha", "conventional_OLS", "0.3", "0.05", "0.2", "0.4", "0.95", "0.001", "0.002"],
    ["A", "Alpha", "HC3", "0.3", "0.06", "0.18", "0.42", "0.95", "0.001", "0.002"],
    ["B", "Beta", "HC3", "-0.1", "0.08", "-0.26", "0.06", "0.95", "0.2", "0.4"],
    ["C", "Gamma", "HC3", "NA", "NA", "NA", "NA", "0.95", "NA", "NA"],
  ].map((r) => r.map(cell)),
} as unknown as ParsedTable;
const overview = {
  constructs: [{ code: "A", label: "Alpha", labelAr: "ألفا" }],
  hypotheses: [{ code: "H1", statement: "Alpha (A) positively associates with the outcome (Y)." }],
} as unknown as WorkspaceOverview;

describe("readHypotheses", () => {
  const data = readHypotheses(table, overview, "ar");

  it("keeps file order, pairs both standard errors and names missing terms", () => {
    expect(data.rows.map((r) => r.termId)).toEqual(["A", "B"]);
    expect(data.rows[0]).toMatchObject({ label: "ألفا", hypothesis: "H1", expected: "positive" });
    expect(data.rows[0].robust?.lo).toBe(0.18);
    expect(data.rows[0].conventional?.lo).toBe(0.2);
    expect(data.rows[1].hypothesis).toBeNull();
    expect(data.missing).toEqual(["Gamma"]);
    expect(data.level).toBe("95%");
  });

  it("describes intervals without claiming support", () => {
    expect(intervalHeadline(data, "en")).toBe("1 interval above zero, 1 interval includes zero");
    expect(intervalHeadline(data, "ar")).toBe("فترة فوق الصفر، وفترة تشمل الصفر");
  });
});

describe("backend text", () => {
  const flag = "Flag 'approval_main_model' is 'false' in R/config.R. Absence, FALSE, or unknown values strictly block launch.";

  it("keeps the exact flag name in both languages", () => {
    expect(plainEnglish(flag)).toContain("approval_main_model");
    expect(translateBackendText(flag)).toContain("approval_main_model");
  });

  it("shows unknown sentences as written, isolated left-to-right in Arabic", () => {
    expect(plainEnglish("New core message")).toBe("New core message");
    expect(translateBackendText("New core message")).toBe("\u2066New core message\u2069");
  });
});
