import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { api } from "../api/client";
import { I18nProvider } from "../i18n";
import type { ParsedTable, WorkspaceOverview } from "../types/domain";
import { ResearchView } from "./ResearchView";
import { ResultsCompareView } from "./ResultsCompareView";

/** A folder without a list of analyses, such as one prepared with an earlier version. */
const overview = {
  workspace: { id: "w", title: "Older study", syntheticFixture: false, expectedCounts: {}, observedCounts: {} },
  integrity: { health: "ready", files: [], notes: [] },
  artifacts: [{ id: "a", runId: null, relativePath: "outputs/one/cfa_fit_summary.csv", artifactType: "csv_table", schemaKind: "cfa_fit", sensitivity: "aggregate_non_sensitive", sizeBytes: 40, sha256: "0" }],
  catalog: [], runs: [], approvals: [], planRevisions: [], hypotheses: [], constructs: [], evidenceLinks: [], passports: [], comparisons: [], annotations: [],
} as unknown as WorkspaceOverview;
const table = (admissible: string) =>
  ({
    artifactId: "a", relativePath: "outputs/one/cfa_fit_summary.csv", sha256: "0", schemaKind: "cfa_fit", sensitivity: "aggregate_non_sensitive", headers: ["model_id", "cfi", "admissible"],
    rows: [["M", "0.96", admissible]].map((r) => r.map((raw) => ({ raw, numeric: Number.isNaN(Number(raw)) ? null : Number(raw), isNa: false }))), totalRows: 1, truncated: false, warnings: [], malformedRows: 0,
  }) as ParsedTable;

it("never calls a study without a list of analyses confirmed", () => {
  localStorage.setItem("thesis_studio_locale", "en");
  render(<I18nProvider><ResearchView overview={overview} demoFixtures={[]} onRegisterPath={vi.fn()} onRefresh={vi.fn()} onNavigate={vi.fn()} /></I18nProvider>);
  expect(screen.getByText("This study has no list of analyses yet.")).toBeTruthy();
  expect(screen.getByRole("note").textContent).toContain("study_config.json");
  expect(document.body.textContent).not.toMatch(/is confirmed|Open the report/);
});

it.each([["FALSE", true], ["TRUE", false]])("reads from a table without a run whether its model can be used: %s", async (value, refused) => {
  localStorage.setItem("thesis_studio_locale", "en");
  vi.spyOn(api, "readArtifactTable").mockResolvedValue(table(value));
  render(<I18nProvider><ResultsCompareView overview={overview} focusTarget={null} onRefresh={vi.fn()} onNavigate={vi.fn()} /></I18nProvider>);
  await screen.findAllByText("0.96");
  expect(/do not build on these numbers/i.test(document.body.textContent!)).toBe(refused);
});
