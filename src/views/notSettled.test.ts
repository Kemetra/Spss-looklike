import { describe, expect, it } from "vitest";
import { documentText } from "../i18n/chapter";
import { sayCause, sayHypothesis } from "../i18n/twoRuns";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import { NEW_CHAPTER, decide, resolve, type Chapter, type HypothesisKind, type LinkedResult } from "./chapter";
import { isYes, entriesOf } from "./chapterEntries";
import { yoursIn } from "./chapterNeeds";
import { decisionWithReasons, reasonsOf } from "./chapterReasons";
import { buildChapter } from "./chapterReport";
import { claimInterval } from "./claim";
import { buildReport } from "./analysisReport";
import { ENGINE, OPEN_NOTES, canDiffer, canLeaveOpen, numbersCanDiffer } from "./engineRules";
import { findingsOf, noEvidence } from "./findings";
import { nextSteps } from "./nextSteps";
import type { AnalysisItem } from "./outputs";
import { NO_PAPERS } from "./papers";
import { explain } from "./plainReport";
import { sharesUnsaid } from "./sharedUnsaid";
import { buildDeck } from "./slides";
import { request } from "./testData/plans";
import sample from "./testData/sampleResults.json";
import { doubtOf, evidenceIn, saysSo } from "./textEvidence";
import { spelled } from "./thesisSentences";
import { TO_THE_PERSON } from "./thesisVoice";
import { compareRuns } from "./twoRuns";
import { LEAVES_OPEN } from "./unsettled";
import { vivaQuestions } from "./viva";

/** Real results of the app's own sample questionnaire, which holds invented answers, with notes put in. */
const results = sample as unknown as Record<string, DataAnalysisResult>;
type Note = DataAnalysisResult["notes"][number];
const note = (code: string, key: string, ...names: string[]): Note => ({ code, detail: { key, names } });
const having = (name: string, engine: number, ...notes: Note[]): DataAnalysisResult => ({ ...structuredClone(results[name]), engine, notes: [...results[name].notes, ...notes] });
const item = (result: DataAnalysisResult, id = "a"): AnalysisItem => ({ id, kind: "analysis", title: null, addedAt: "x", aiDraft: null, made: null, result });
const link = (findings: string[] | null, itemId = "a"): LinkedResult => ({ itemId, findings, expected: null, skip: [] });
const LOCALES = ["en", "ar"] as const;

const judge = (items: AnalysisItem[], links: LinkedResult[], locale: "en" | "ar" = "en", kind: HypothesisKind = "research") => {
  const linked = resolve(links, items, "x", locale, kind);
  const decision = decide(kind, linked, "x");
  const d = documentText(locale, false);
  const reasons = reasonsOf(decision, linked, locale, d);
  return { decision, d, reasons, text: decisionWithReasons(decision, reasons, d) };
};
const of = (r: DataAnalysisResult, key: string, locale: "en" | "ar" = "en", kind: HypothesisKind = "research") => judge([item(r)], [link([key])], locale, kind);

/** Each note, on a relationship that it names, beside another one of the same result that it does not name. */
const CASES: { name: string; made: Note; about: string; other: string }[] = [
  { name: "correlations", made: note("part_of_whole", "V17|V19", "Mean ease", "Mean satisfaction"), about: "V17|V19", other: "V18|V19" },
  { name: "correlations", made: note("same_answers", "V19|V17", "Mean satisfaction", "Mean ease"), about: "V17|V19", other: "V17|V18" },
  { name: "regression", made: note("same_answers", "V19|V17", "Mean satisfaction", "Mean ease"), about: "factor:V17", other: "factor:V18" },
  { name: "regression", made: note("one_person_holds", "V17", "Mean ease"), about: "factor:V17", other: "factor:V18" },
  { name: "regression", made: note("one_person_turns", "V18", "Mean interaction"), about: "factor:V18", other: "factor:V17" },
  { name: "moderation", made: note("curve_or_interaction", "V17|V18", "Mean ease", "Mean interaction"), about: "V17|V18", other: "" },
  { name: "moderation", made: note("end_of_scale", "V17|V18", "Mean ease", "Mean interaction"), about: "V17|V18", other: "" },
  { name: "pls", made: note("arrow_from_weights", "L1|L2", "Ease", "Interaction"), about: "L1|L2", other: "L2|L3" },
];
/** The key of the finding for these columns, however the analysis calls it. */
const keyFor = (name: string, columns: string) => {
  const found = findingsOf(results[name], "en");
  const key = (found.find((f) => f.key === columns) ?? found.find((f) => f.key.endsWith(columns)) ?? found.find((f) => columns === "V17|V18" && f.main))?.key;
  if (!key) throw new Error(`${name}: ${columns} is none of ${found.map((f) => f.key).join(", ")}`);
  return key;
};

describe("a relationship that is not settled", () => {
  it("is what exactly seven notes leave, in one list for the rules and the reasons", () => {
    expect([...LEAVES_OPEN].sort()).toEqual([...OPEN_NOTES].sort());
    expect(new Set(CASES.map((c) => c.made.code))).toEqual(new Set(OPEN_NOTES));
  });

  it("is neither supported nor not supported, and says why in both languages", () => {
    for (const { name, made, about } of CASES) for (const locale of LOCALES) for (const kind of ["research", "null"] as const) {
      const key = keyFor(name, about);
      const { decision, reasons, text, d } = of(having(name, 15, made), key, locale, kind);
      expect(decision, `${made.code} ${name}`).toEqual({ kind: "unsettled", good: 0, total: 1 });
      expect(reasons.said, made.code).toHaveLength(1);
      expect(text).toContain(reasons.said[0]);
      expect(text).toMatch(locale === "en" ? /^Not settled: .*neither supported nor not supported/ : /لم يُحسم.*ولا إنه غير مدعوم/);
      expect(text).not.toMatch(TO_THE_PERSON);
      expect(d.short(decision)).toBe(locale === "en" ? "Not settled" : "لم يُحسم");
    }
    expect(documentText("ar", true).short({ kind: "unsettled", good: 0, total: 1 })).toBe("لم تُحسم");
  });

  it("does not reach a hypothesis about another relationship", () => {
    for (const { name, made, other } of CASES.filter((c) => c.other)) {
      const key = keyFor(name, other);
      const [now, plain] = [of(having(name, 15, made), key), of(having(name, 15), key)];
      expect(now.decision, `${made.code} ${name}`).toEqual(plain.decision);
      expect(now.decision.kind).not.toBe("unsettled");
    }
  });

  it("stays decided where a softer note stands alone", () => {
    const soft = [note("one_person_pulls", "V17", "Mean ease"), note("bent_relation", "V17", "Mean ease"), note("uneven_spread", "V17", "Mean ease"), note("high_vif", "V17", "Mean ease")];
    for (const n of soft) {
      const [now, plain] = [of(having("regression", 15, n), keyFor("regression", "factor:V17")), of(having("regression", 15), keyFor("regression", "factor:V17"))];
      expect(now.decision, n.code).toEqual(plain.decision);
    }
    // Beside one that leaves it open, only that one is the reason.
    const both = of(having("regression", 15, ...soft, note("one_person_turns", "V17", "Mean ease")), keyFor("regression", "factor:V17"));
    expect(both.decision.kind).toBe("unsettled");
    expect(both.reasons.said.join()).toContain("one person");
    expect(both.reasons.said.join()).not.toContain("size of this number");
  });

  it("does not take the route through an arrow, nor what differs between groups, for the arrow", () => {
    const route = findingsOf(results.pls, "en").find((f) => f.key.includes("L1|L2|L3"))!;
    expect(of(having("pls", 15, note("arrow_from_weights", "L1|L2", "Ease", "Interaction")), route.key).decision.kind).not.toBe("unsettled");
  });

  it("keeps the verdict of a result by older rules, and says what the newer ones would give", () => {
    for (const { name, made, about } of CASES) for (const engine of [undefined, 14]) for (const [i, locale] of LOCALES.entries()) {
      const key = keyFor(name, about);
      const old = { ...having(name, 14, made), engine } as DataAnalysisResult;
      const { decision, text, d } = of(old, key, locale);
      const { today, ...own } = decision;
      expect(own, name).toEqual(of({ ...having(name, 14), engine } as DataAnalysisResult, key, locale).decision);
      expect(today).toEqual({ kind: "unsettled", good: 0, total: 1 });
      expect(text).toContain(["By the newer rules the decision would be: Not settled", "وحسب القواعد الأحدث يكون القرار: لم يُحسم"][i]);
      expect(d.shortToday(decision)).toContain(["[by the newer rules: Not settled]", "[حسب القواعد الأحدث: لم يُحسم]"][i]);
      expect(findingsOf(old, locale).some((f) => f.withheld === "unsettled")).toBe(false);
      expect(evidenceIn(old)).toBe("");
    }
  });

  it("leaves the decision to the other results, which then say how many are not settled", () => {
    const open = having("regression", 15, note("one_person_turns", "V17", "Mean ease"));
    const clear = findingsOf(results.correlations, "en").find((f) => f.clear)!;
    const links = [link([keyFor("regression", "factor:V17")]), link([clear.key], "b")];
    const [en, ar] = LOCALES.map((l) => judge([item(open), item(having("correlations", 15), "b")], links, l));
    expect(en.decision).toEqual({ kind: "supported", good: 1, total: 1, unsettled: 1 });
    expect(en.text).toContain("One more result behind it is not settled and does not count here.");
    expect(en.d.short(en.decision)).toBe("Supported (1 not settled)");
    expect(ar.text).toContain("لم تُحسم ولا تدخل في هذا القرار، وعددها 1");
    // None of them is evidence: not settled, although another is no evidence for another reason.
    const rows = having("correlations", 15, note("rows_not_apart", "", ""));
    expect(judge([item(open), item(rows, "b")], links).decision).toEqual({ kind: "unsettled", good: 0, total: 2 });
  });

  it("gives way to a reason that makes the whole result no evidence", () => {
    const r = having("regression", 15, note("rows_not_apart", "", ""), note("one_person_turns", "V17", "Mean ease"));
    expect(of(r, keyFor("regression", "factor:V17")).decision).toMatchObject({ kind: "withheld", why: "rows" });
    expect(evidenceIn(r)).toBe("rows");
  });

  it("is in no sample result, so no decision about one changes", () => {
    let decided = 0;
    for (const [name, r] of Object.entries(results)) for (const f of findingsOf({ ...r, engine: 15 }, "en")) {
      decided += 1;
      expect(f.withheld, name).not.toBe("unsettled");
    }
    expect(decided).toBeGreaterThan(250);
  });
});

describe("every place that speaks of a decision", () => {
  const key = keyFor("regression", "factor:V17");
  const r = having("regression", 15, note("one_person_turns", "V17", "Mean ease"));
  const chapter: Chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "Mean ease matters", kind: "research", results: [link([key])], comment: "" }] };
  const items = [item(r)];

  it("says that it is not settled, and nowhere that it is supported or not", () => {
    for (const [i, locale] of LOCALES.entries()) {
      const words = ["Not settled", "لم يُحسم"][i];
      const [entry] = entriesOf(chapter, items, locale);
      expect(isYes(entry.decision)).toBe(false);
      const blocks = buildChapter(chapter, items, DEFAULT_LOOK, locale).blocks!;
      const row = blocks.flatMap((b) => (b.type === "table" ? b.rows : [])).find((x) => x.at(-1)?.startsWith(words));
      expect(row, locale).toBeDefined();
      const deck = JSON.stringify(buildDeck(items, NO_PAPERS, locale, { chapter, items }).slides);
      expect(deck).toContain(words);
      const asked = vivaQuestions(items, chapter, locale).filter((q) => q.id.startsWith("hypothesis:h"));
      expect(asked.map((q) => [q.id, q.kind])).toEqual([["hypothesis:h:unsettled", "defect"]]);
      expect(asked[0].evidence[0].doubt).toBe("unsettled");
      expect(asked[0].evidence[0].texts.join()).not.toContain(noEvidence("unsettled", locale));
    }
    const yours = yoursIn(chapter, items, "en");
    expect([yours.unsettled, yours.unfit, yours.impossible, yours.untested].map((x) => x.length)).toEqual([1, 0, 0, 0]);
  });

  it("knows the numbers of that relationship, and leaves the others alone", () => {
    expect(evidenceIn(r)).toBe("unsettled_part");
    const t = r.tables.find((x) => x.id === "coefficients")!;
    const p = t.columns.findIndex((c) => c.key === "b");
    const at = (row: string) => doubtOf(r, "coefficients", "b", t.rows.find((x) => x.label.key === row)!.cells[p] as number);
    expect([at("V17"), at("V18")]).toEqual([["unsettled_part"], []]);
    expect(doubtOf({ ...r, engine: 14 }, "coefficients", "b", t.rows.find((x) => x.label.key === "V17")!.cells[p] as number)).toEqual([]);
  });

  it("takes a sentence of a thesis that gives the reason, in both languages", () => {
    for (const said of [noEvidence("unsettled", "en"), noEvidence("unsettled", "ar"), "This relationship is not settled.", "One person alone decides this answer.", "The result rests on a single participant.", "لم تُحسم هذه العلاقة.", "يحسم هذه الإجابة شخص واحد وحده."]) expect(saysSo("unsettled", spelled(said)), said).toBe(true);
    for (const said of ["Ease raises satisfaction.", "One person was left out.", "No one person alone decides this.", "يرتبط الرضا بالسهولة."]) expect(saysSo("unsettled", spelled(said)), said).toBe(false);
  });

  it("speaks plainly, without yes or no", () => {
    for (const [i, locale] of LOCALES.entries()) {
      expect(explain(r, locale).say.join(" ")).toContain(["Not settled, which means neither a yes nor a no", "لم يُحسم، أي لا نعم ولا لا"][i]);
      expect(explain(r, locale).say.join(" ")).not.toMatch(/higher in “Mean ease”|الأعلى في «Mean ease»/);
      const moderated = having("moderation", 15, note("end_of_scale", "V17|V18", "Mean ease", "Mean interaction"));
      expect(explain(moderated, locale)).toMatchObject({ clear: null, bars: null });
      expect(nextSteps(moderated, { inChapter: false, done: new Set(), tabs: null })).toEqual([{ id: "unsettled" }]);
      expect(claimInterval(moderated, buildReport(moderated, locale))).toBeNull();
    }
  });
});

describe("a result by older rules", () => {
  it("is called old only where it can carry such a note, or was never looked through for one person", () => {
    const bare = (name: string) => having(name, 14);
    for (const name of ["regression", "moderation", "pls", "correlations", "kendall"]) expect(canDiffer(bare(name)), name).toBe(false);
    for (const { name, made } of CASES) {
      const old = having(name, 14, made);
      expect([canDiffer(old), numbersCanDiffer(old), canLeaveOpen(old)], made.code).toEqual([true, false, true]);
      expect(canDiffer({ ...old, engine: ENGINE })).toBe(false);
    }
    // Pearson's correlation looks for one person who decides it since the last version of rules 14.
    expect(canDiffer(bare("correlation"))).toBe(true);
    for (const code of ["looked_at", "not_looked_at"]) expect(canDiffer(having("correlation", 14, note(code, "person")))).toBe(false);
    expect(Object.keys(results).filter((k) => canDiffer(bare(k)))).toEqual(["correlation"]);
  });

  it("is told from its file when a score that came with it is held against its own answers", () => {
    const data = { fileName: "f.sav", sheet: null, sha256: "s", columns: ["V1", "V2", "V3", "V4"].map((k) => ({ key: k, origin: null })), found: { scores: [{ column: "V4", items: ["V1", "V2"] }], copies: [] } } as unknown as DatasetSummary;
    const asked = (patch: Parameters<typeof request>[1], analysis: DataAnalysisResult["analysis"] = "correlation", engine = 14, notes: Note[] = []) =>
      ({ ...item({ ...having("correlation", engine, ...notes), analysis, fileName: "f.sav", sheet: null, fileSha256: "s" }), made: { request: request(analysis, patch) } }) as unknown as AnalysisItem;
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }), data)).toBe(true);
    expect(sharesUnsaid(asked({ variables: ["V4", "V3"] }), data)).toBe(false);
    expect(sharesUnsaid(asked({ outcome: "V4", variables: ["V2", "V3"] }, "regression"), data)).toBe(true);
    // Two factors of one model are not held against each other.
    expect(sharesUnsaid(asked({ outcome: "V3", variables: ["V4", "V1"] }, "regression"), data)).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }, "correlation", 15), data)).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }, "correlation", 14, [note("part_of_whole", "V1|V4", "a", "b")]), data)).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }), { ...data, sha256: "other" })).toBe(false);
    expect(sharesUnsaid(asked({ variables: ["V4", "V1"] }), null)).toBe(false);
  });

  it("differs from a newer run only by the rule, and the comparison says so", () => {
    const made = note("one_person_turns", "V17", "Mean ease");
    const key = keyFor("regression", "factor:V17");
    const chapter = { ...NEW_CHAPTER, hypotheses: [{ id: "h", text: "x", kind: "research", results: [link([key])], comment: "" }] } as Chapter;
    const compared = (b: DataAnalysisResult, a: DataAnalysisResult) => compareRuns({ items: [item(b)], chapter }, { items: [item(a)], chapter }, [], "en");
    const [old, now] = [having("regression", 14, made), having("regression", 15, made)];
    // The note itself can be new too.
    for (const [b, a] of [[old, now], [now, old]]) {
      const { pairs, hypotheses, form } = compared(b, a);
      expect([pairs[0].causes.map((c) => c.what), pairs[0].numbers, form]).toEqual([["open"], "same", []]);
      expect(hypotheses).toMatchObject([{ what: "decision", byRule: "same" }]);
      expect(hypotheses[0].byCheck).toBeUndefined();
      expect(sayHypothesis(hypotheses[0], "en", false)).toMatch(/Not settled.*Only the rule for the decision is a newer one\./);
      expect(sayHypothesis(hypotheses[0], "ar", false)).toContain("وقاعدة القرار وحدها هي الأحدث");
      for (const l of LOCALES) expect(sayCause(pairs[0].causes[0], l)).toBeTruthy();
    }
    expect(compared(having("regression", 14), having("regression", 15))).toMatchObject({ hypotheses: [], form: ["rules"] });
    expect(compared(old, structuredClone(old)).hypotheses).toEqual([]);
  });
});
