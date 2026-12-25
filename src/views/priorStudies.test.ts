import { describe, expect, it } from "vitest";
import { priorText } from "../i18n/priorStudies";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER } from "./chapter";
import { findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { agreementSentence, buildPrior, sizeSentences } from "./priorReport";
import {
  FOUND, NO_BOARD, choicesFor, currentComparison, fromChapter, judge, mineOf, newEntry, newQuestion, readBoard, readComparison, sizeOf, sizeRequest,
  type Found, type PriorBoard, type PriorEntry, type PriorStudy, type Verdict,
} from "./priorStudies";
import sample from "./testData/sampleResults.json";

const all = sample as unknown as Record<string, DataAnalysisResult>;
const item = (name: string, id = name): AnalysisItem => ({ kind: "analysis", id, title: null, addedAt: "2026-01-01T00:00:00Z", result: all[name], aiDraft: null, made: null });
const finding = (name: string) => findingsOf(all[name], "en")[0];
const study = (id: string, patch: Partial<PriorStudy> = {}): PriorStudy => ({ id, name: id, year: "2020", people: "150", sample: "", tool: "", ...patch });
const LOCALES = ["ar", "en"] as const;

const verdicts = (f: Parameters<typeof judge>[0]) => Object.fromEntries(FOUND.map((x) => [x, judge(f, x)]));
describe("the verdict", () => {
  const f = finding("correlation");
  it("follows the direction and the evidence", () => {
    expect(f).toMatchObject({ clear: true, sign: 1 });
    expect(verdicts(f)).toEqual({ up: "agrees", down: "opposite", some: null, none: "only_here", mixed: "partly" });
    expect(verdicts({ ...f, sign: -1 })).toMatchObject({ up: "opposite", down: "agrees" });
    expect(verdicts({ ...f, clear: false })).toEqual({ up: "only_there", down: "only_there", some: null, none: "neither", mixed: "partly" });
    expect(judge(f, null)).toBeNull();
  });
  it("asks for no direction where the finding has none", () => {
    const many = finding("anova");
    expect(choicesFor(many)).toEqual(["some", "none", "mixed"]);
    expect(verdicts({ ...many, clear: true })).toEqual({ up: null, down: null, some: "agrees", none: "only_here", mixed: "partly" });
  });
});

describe("the sizes", () => {
  const entry = (patch: Partial<PriorEntry>): PriorEntry => ({ ...newEntry("s"), ...patch });
  it("takes them from a Pearson correlation and from two groups only", () => {
    expect(sizeOf(item("correlation"), finding("correlation"))).toEqual({ kind: "r", value: 0.5050552, people: 120 });
    expect(sizeOf(item("welch"), finding("welch"))).toEqual({ kind: "d", value: -0.03929551, groups: [[3.443182, 0.8432942, 66], [3.476852, 0.8731699, 54]] });
    expect(sizeOf({ ...item("correlation"), result: { ...all.correlation, method: "spearman" } }, finding("correlation"))).toBeNull();
    for (const name of ["anova", "mann_whitney", "regression", "paired", "outcomes_two"]) expect(sizeOf(item(name), finding(name)), name).toBeNull();
  });
  it("asks R about the two studies, in Arabic digits too", () => {
    const r = sizeOf(item("correlation"), finding("correlation"))!;
    expect(sizeRequest(r, entry({ size: "٠٫٢" }), study("s"))).toMatchObject({ request: { numbers: { kind: "correlations", studies: [{ numbers: [0.5050552, 120] }, { numbers: [0.2, 150] }] } } });
    expect(sizeRequest(r, entry({ size: "0.2", people: ["90", ""] }), study("s"))).toMatchObject({ request: { numbers: { studies: [{}, { numbers: [0.2, 90] }] } } });
    const d = sizeOf(item("welch"), finding("welch"))!;
    expect(sizeRequest(d, entry({ size: "0.4", people: ["30", "40"] }), study("s"))).toMatchObject({
      request: { numbers: { kind: "means", studies: [{ numbers: [3.443182, 0.8432942, 66, 3.476852, 0.8731699, 54] }, { numbers: [0.4, 1, 30, 0, 1, 40] }] } },
    });
  });
  it("says what is wrong before asking", () => {
    const r = sizeOf(item("correlation"), finding("correlation"))!;
    const problem = (patch: Partial<PriorEntry>, s = study("s")) => sizeRequest(r, entry(patch), s);
    expect(problem({})).toBeNull();
    for (const size of ["1", "-1.2", "x"]) expect(problem({ size })).toEqual({ problem: "size" });
    expect(problem({ size: "-0.2", found: "up" })).toEqual({ problem: "sign" });
    expect(problem({ size: "0.2", found: "down" })).toEqual({ problem: "sign" });
    expect(problem({ size: "0.2" }, study("s", { people: "3" }))).toEqual({ problem: "people" });
    expect(problem({ size: "0.2" }, study("s", { people: "about 100" }))).toEqual({ problem: "people" });
  });
  it("shows a comparison only for the numbers that it was made from", () => {
    const r = sizeOf(item("correlation"), finding("correlation"))!;
    const e = entry({ size: "0.2" });
    const asked = sizeRequest(r, e, study("s"));
    if (!asked || !("key" in asked)) throw new Error("no request");
    const table = (id: string, keys: string[], rows: number[][]) => ({ id, subject: null, columns: keys.map((key) => ({ key, names: [] })), rows: rows.map((cells, i) => ({ label: { key: `study${i + 1}`, names: [] }, cells })) });
    const answer = { ...all.correlation, tables: [table("meta_studies", ["effect", "ci_low", "ci_high"], [[0.505, 0.36, 0.63], [0.2, 0.04, 0.35]]), table("meta_spread", ["q", "p"], [[8.2, 0.004]])] };
    const compared = readComparison(answer, asked.key);
    expect(compared).toMatchObject({ mine: [0.505, 0.36, 0.63], theirs: [0.2, 0.04, 0.35], q: 8.2, p: 0.004 });
    expect(currentComparison(r, { ...e, compared }, study("s"))).toEqual(compared);
    expect(currentComparison(r, { ...e, compared }, study("s", { people: "151" }))).toBeNull();
    expect(currentComparison({ ...r, value: 0.4 }, { ...e, compared }, study("s"))).toBeNull();
    expect(readComparison(all.correlation, "")).toBeNull();
    for (const locale of LOCALES) {
      const t = priorText[locale];
      expect(sizeSentences(compared!, r, "only_here", locale).join()).toContain("Q(1) = 8.200, p = .004");
      expect(sizeSentences(compared!, r, "only_here", locale)).not.toContain(t.sameAlthough);
      expect(sizeSentences({ ...compared!, p: 0.3 }, r, "only_here", locale)).toContain(t.sameAlthough);
      expect(sizeSentences({ ...compared!, p: 0.3 }, r, "agrees", locale)).not.toContain(t.sameAlthough);
    }
  });
});

const boardOf = (name: string, found: (Found | null)[], patch: Partial<PriorEntry> = {}): PriorBoard => ({
  studies: found.map((_, i) => study(`s${i + 1}`, { name: `Name${i + 1}` })),
  questions: [{ ...newQuestion(item(name), finding(name), "q"), entries: found.map((x, i) => ({ ...newEntry(`s${i + 1}`), found: x, ...patch })) }],
});

describe("the question", () => {
  it("waits for a confirmation when the result is about something else", () => {
    const board = boardOf("welch", ["up"]);
    expect(mineOf(board.questions[0], [item("welch")], "ar")).toMatchObject({ changed: false });
    const turned = structuredClone(item("welch"));
    turned.result.tables.find((t) => t.id === "group_stats")!.rows.reverse();
    expect(mineOf(board.questions[0], [turned], "ar")).toMatchObject({ changed: true });
    expect(mineOf(board.questions[0], [], "ar")).toBeNull();
    for (const items of [[], [turned]]) expect(buildPrior(board, items, "en").blocks).toEqual([]);
  });
  it("comes from the hypotheses of the chapter, once", () => {
    const link = { itemId: "correlation", findings: null, expected: null, skip: [] };
    const h = { id: "h", text: "Ease and satisfaction are related", kind: "research" as const, results: [link], comment: "" };
    const offered = fromChapter({ ...NEW_CHAPTER, hypotheses: [h, { ...h, id: "h2" }] }, [item("correlation")], NO_BOARD);
    expect(offered.map((x) => x.finding.key)).toEqual(["V17|V19"]);
    expect(fromChapter({ ...NEW_CHAPTER, hypotheses: [h] }, [item("correlation")], boardOf("correlation", []))).toEqual([]);
    expect(fromChapter(null, [item("correlation")], NO_BOARD)).toEqual([]);
  });
  it("is read back as it was saved, without what cannot be read", () => {
    const board = boardOf("correlation", ["up", null], { size: "0.2", people: ["1", ""], note: "n", compared: { key: "k", mine: [1, 2, 3], theirs: [1, 2, 3], q: 1, p: 0.5 } });
    expect(readBoard(JSON.parse(JSON.stringify(board)))).toEqual(board);
    const [q] = board.questions;
    const broken = { studies: [...board.studies, 4, board.studies[0]], questions: [{ ...q, entries: [q.entries[0], q.entries[0], { studyId: "nobody" }, { studyId: "s2", found: "maybe", people: 4, compared: { key: "k" } }] }, "x"] };
    expect(readBoard(broken)).toEqual({ studies: board.studies, questions: [{ ...q, entries: [q.entries[0], newEntry("s2")] }] });
    for (const raw of [undefined, null, 4, []]) expect(readBoard(raw)).toEqual(NO_BOARD);
  });
});

describe("the words", () => {
  const entries = (...list: Verdict[]) => list.map((verdict, i) => ({ study: study(`s${i}`, { name: `N${i + 1}` }), verdict }));
  it("names who agrees and who differs in one sentence", () => {
    expect(agreementSentence(entries("agrees", "agrees", "opposite", "partly"), "en")).toBe("This result agrees with N1 (2020) and N2 (2020), agrees in part with N4 (2020), and differs from N3 (2020).");
    expect(agreementSentence(entries("agrees", "only_here"), "ar")).toBe("تتفق هذه النتيجة مع دراسة N1 (2020)، وتختلف عن دراسة N2 (2020).");
    expect(agreementSentence(entries("only_there"), "en")).toBe("This result differs from N1 (2020).");
    expect(agreementSentence(entries("neither"), "en")).toContain("does not show that there is nothing to find");
    expect(agreementSentence([], "ar")).toBeNull();
    expect(agreementSentence([{ study: study("s", { name: "دراسة أحمد", year: "" }), verdict: "agrees" }], "ar")).toBe("تتفق هذه النتيجة مع دراسة أحمد.");
  });
  it("never claims too much, and leaves the reason to the person", () => {
    for (const locale of LOCALES)
      for (const name of Object.keys(all)) {
        const f = findingsOf(all[name], locale)[0];
        if (!f) continue;
        const { blocks } = buildPrior(boardOf(name, [...choicesFor(f), null]), [item(name)], locale);
        const text = JSON.stringify(blocks);
        expect(text, name).toContain(priorText[locale].reason);
        expect(text, name).toContain(priorText[locale].undecided);
        expect(text, name).not.toMatch(/prove[sn]?\b|accept the null|undefined|NaN|نقبل|قبول الفرض|(^|\s)ثبت أن/i);
      }
  });
  it("shows the columns of tool and note only when they hold something", () => {
    const board = boardOf("correlation", ["up"]);
    const table = (b: PriorBoard) => buildPrior(b, [item("correlation")], "en").blocks!.flatMap((x) => (x.type === "table" ? [x] : []))[0];
    expect(table(board).headers).toHaveLength(4);
    const full = table({ ...board, studies: [study("s1", { tool: "A scale", sample: "Nurses" })], questions: [{ ...board.questions[0], entries: [{ ...board.questions[0].entries[0], note: "Older" }] }] });
    expect(full.headers).toHaveLength(6);
    expect(full.rows[1]).toEqual(["s1 (2020)", "Nurses, n = 150", "A scale", full.rows[0][3], "Agrees with your result", "Older"]);
  });
});
