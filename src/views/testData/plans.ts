import type { DataAnalysisRequest, DataAnalysisResult, Preparation } from "../../types/dataAnalysis";
import { NO_CHOICES, NO_PREPARATION, type SavedSession } from "../analysisChoices";
import { ENGINE } from "../engineRules";
import type { AnalysisItem } from "../outputs";
import { lock, withoutToken, type LockedPlan, type PlanRecord } from "../planRecord";
import sample from "./sampleResults.json";

/** A made-up file, analyses of it, and plans that have them. */
export const COLUMNS = ["age", "gender", "trust", "score", "stress"];
export const work = (patch: Partial<SavedSession> = {}, preparation: Partial<Preparation> = {}): SavedSession => ({
  v: 1, source: { type: "file", path: "/secret/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "one", contents: "answers", columns: COLUMNS, rows: 40,
  choices: NO_CHOICES, preparation: { ...NO_PREPARATION, ...preparation }, showResult: true, autoUpdate: true, savedAt: "", ...patch,
});
export const request = (analysis: string, patch: Partial<DataAnalysisRequest> = {}): DataAnalysisRequest =>
  ({
    token: "t", analysis, outcome: null, group: null, variables: [], method: "pearson", completeRows: false, robust: false, ranks: false, scheffe: false, paired: false, categories: [], missingCodes: [],
    model: null, structure: null, theories: [], map: null, further: { split: false, times: [], others: [], count: null }, matters: null, ...patch,
  }) as DataAnalysisRequest;
export const GROUPS = request("compare_groups", { outcome: "V4", group: "V2" });
export const LINE = request("regression", { outcome: "V4", variables: ["V1", "V3"] });

let n = 0;
export const ran = (asked: DataAnalysisRequest, at: string, from = work(), patch: Partial<AnalysisItem> = {}): AnalysisItem => ({
  id: `r${(n += 1)}`, kind: "analysis", title: null, addedAt: at, aiDraft: null, made: { work: from, request: { ...asked, token: "" }, followUp: null },
  result: { analysis: asked.analysis, ranAt: at, fileSha256: from.sha256, fileName: from.fileName, sheet: null, rowsTotal: from.rows, tables: [], notes: [] } as unknown as DataAnalysisResult, ...patch,
});
/** With the numbers of a real result of the app's own sample questionnaire, which holds invented answers. */
export const real = ({ result, ...item }: AnalysisItem): AnalysisItem => {
  const { analysis, ranAt, fileSha256, rowsTotal } = result;
  const numbers = (sample as unknown as Record<string, DataAnalysisResult>)[analysis === "compare_groups" ? "welch" : analysis];
  return { ...item, result: { ...numbers, engine: ENGINE, ranAt, fileSha256, rowsTotal } };
};
export const locked = (requests: DataAnalysisRequest[], patch: Partial<LockedPlan> = {}, from = work()): Promise<PlanRecord> =>
  lock({
    at: "2026-12-27T10:00:00.000Z", from: "map", by: null, request: "", hypotheses: [{ text: "H", kind: "research" }], analyses: requests.map((r) => ({ hypotheses: [0], request: withoutToken(r) })),
    columns: from.columns, preparation: from.preparation!, data: { sha256: from.sha256, contents: from.contents!, rows: from.rows!, sample: from.source.type === "sample" }, seen: 0, ...patch,
  });
/** A change of the data, with what it calculates again. */
export const changed = (requests: DataAnalysisRequest[], at: string, from: SavedSession, patch: Partial<LockedPlan> = {}): Promise<PlanRecord> =>
  locked([], { at, from: "change", hypotheses: [], seen: 1, analyses: requests.map((r) => ({ hypotheses: [], request: withoutToken(r), again: true })), ...patch }, from);
/** The same result after it was calculated again. */
export const once = ({ result, made }: AnalysisItem, now: AnalysisItem): AnalysisItem => ({ ...now, earlier: [{ result, made, aiDraft: null, replacedAt: now.result.ranAt }] });
export const BEFORE = "2026-12-27T09:00:00.000000001+00:00";
export const AFTER = "2026-12-27T10:00:00.900000001+00:00";
export const LATER = "2026-12-27T12:00:00Z";
