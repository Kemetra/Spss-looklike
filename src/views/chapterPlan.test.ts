import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { planLine } from "./chapterPlan";
import { buildChapter } from "./chapterReport";
import { resultOf, sourceOf } from "./joinedFit";
import type { AnalysisItem } from "./outputs";
import { standingOf, type PlanRecord } from "./planRecord";
import { AFTER, BEFORE, changed, GROUPS, LATER, LINE, locked, once, ran, real, request, work } from "./testData/plans";
import { TO_THE_PERSON } from "./thesisVoice";

const chapterOf = (items: AnalysisItem[], patch: Partial<Chapter["hypotheses"][number]> = {}): Chapter => ({
  ...NEW_CHAPTER,
  hypotheses: items.map((i) => ({ id: `h-${i.id}`, text: "Trust goes with the score", kind: "research", results: [{ itemId: i.id, findings: null, expected: null, skip: [] }], comment: "", ...patch })),
});
const said = (items: AnalysisItem[], plans: PlanRecord[], locale: "en" | "ar" = "en", chapter = chapterOf(items), old = false, broken: string[] = []) =>
  buildChapter(chapter, items, DEFAULT_LOOK, locale, { standing: (item) => standingOf(item, plans, old, new Set(broken)), stale: new Set(), called: (name) => name })
    .blocks!.flatMap((b) => (b.type === "text" ? [b.text.replace(/\u00a0/g, " ")] : []))
    .filter((text) => /\bplan\b|exploratory|approved on|خط[ةتط]|استكشافي|اعتُمد/.test(text));

const RELATED = request("correlation", { variables: ["V3", "V4"] });

describe("the plan in the results chapter", () => {
  it("is told with its day, and beside each result only what is not as planned", async () => {
    const plan = await locked([GROUPS, LINE]);
    const items = [real(ran(GROUPS, AFTER)), real(ran({ ...LINE, robust: true }, AFTER)), real(ran(RELATED, AFTER))];
    const en = said(items, [plan]);
    expect(en.filter((t) => t.includes("The analyses were fixed in a plan on 27 December 2026, before any test of these data."))).toHaveLength(1);
    expect(en.join(" ")).toContain("This analysis differs from the plan of 27 December 2026. Robust standard errors (HC3): no in the plan, yes here.");
    expect(en.filter((t) => t.includes("This analysis was not in the plan of 27 December 2026, so its result is exploratory."))).toHaveLength(1);
    const ar = said(items, [plan], "ar").join(" ");
    expect(ar).toContain("لم يكن هذا التحليل في الخطة المعتمدة بتاريخ 27 ديسمبر 2026، لذلك تُعد نتيجته استكشافية.");
    for (const text of [...en, ar]) expect(text).not.toMatch(TO_THE_PERSON);
    // The fingerprint is for the supervisor, in the pack of evidence.
    expect([...en, ar].join()).not.toContain(plan.fingerprint);
  });

  it("is told for each result behind one table of several, which is no analysis of its own", async () => {
    const plan = await locked([GROUPS]);
    const [planned, not] = [real(ran(GROUPS, AFTER)), { ...real(ran(RELATED, AFTER)), title: "Ease" }];
    const table = { ...planned, id: "table", made: null, result: resultOf({ sources: [planned, not].map(sourceOf), picked: { layout: "lines", table: "", columns: [], rows: [] }, digits: null, title: "", note: "" }) } as AnalysisItem;
    const all = [planned, not, table];
    const lines = (["en", "ar"] as const).map((locale) => said(all, [plan], locale, chapterOf([table])).filter((t) => /exploratory|استكشافية/.test(t)));
    // The plan of the results behind it is named, and what stands beside a result already is not said again for the table.
    expect(said(all, [plan], "en", chapterOf([table])).join()).toContain("The analyses were fixed in a plan on 27 December 2026");
    // The table keeps the numbers of its day, so an entry that changed since cannot lend it a plan.
    const since = { ...table, result: { ...table.result, joined: { ...table.result.joined!, changed: [planned.id] } } } as AnalysisItem;
    expect(said([planned, not, since], [plan], "en", chapterOf([since])).join()).not.toContain("The analyses were fixed");
    // With a result that is no longer in the list, nobody can say that all of the table was planned.
    for (const locale of ["en", "ar"] as const) for (const left of [[planned, table], [not, table]]) expect(said(left, [plan], locale, chapterOf([table])).join()).not.toMatch(/The analyses were fixed|حُددت التحليلات/);
    const second = { ...table, id: "second" } as AnalysisItem;
    for (const shown of [[not, table], [table, not], [table, second]]) {
      const chapter = chapterOf(shown);
      const together = { ...chapter, hypotheses: [{ ...chapter.hypotheses[0], results: chapter.hypotheses.flatMap((h) => h.results) }] };
      expect(said([...all, second], [plan], "en", together).filter((t) => t.includes("exploratory"))).toHaveLength(1);
    }
    expect(lines).toEqual([["Ease: This analysis was not in the plan of 27 December 2026, so its result is exploratory."], ["Ease: لم يكن هذا التحليل في الخطة المعتمدة بتاريخ 27 ديسمبر 2026، لذلك تُعد نتيجته استكشافية."]]);
  });

  it("says that tests of another file with the same questions were there", async () => {
    const plan = await locked([GROUPS], { near: 2 });
    const item = real(ran(GROUPS, AFTER));
    expect(said([item], [plan])[0]).toBe("The analyses were fixed in a plan on 27 December 2026, before any test of this data file. Tests of another file with the same questions had been run by then (2).");
    expect(said([item], [plan], "ar")[0]).toContain("لملف آخر بالأسئلة نفسها (2)");
    for (const [locale, words] of [["en", "Tests of another file"], ["ar", "لملف آخر"]] as const) expect(planLine(item, (i) => standingOf(i, [plan], false), locale)).toContain(words);
  });

  it("does not promise a look before the results where there was one", async () => {
    const plan = await locked([GROUPS], { seen: 2 });
    const [only, ...more] = said([real(ran(GROUPS, AFTER))], [plan]);
    expect(more).toEqual([]);
    expect(only).toContain("This analysis was approved on 27 December 2026, after other tests of the same data.");
    expect(said([real(ran(GROUPS, BEFORE))], [plan]).join()).toContain("This analysis was run before the plan of 27 December 2026 was approved.");
  });

  it("tells a later change of the data once: in the part about changes, and not as another plan", async () => {
    const plan = await locked([GROUPS]);
    const first = real(ran(GROUPS, AFTER));
    const again = real(ran(GROUPS, LATER, work({}, { excluded: [{ type: "rows", rows: [4] }] })));
    const item = once(first, again);
    expect(standingOf(item, [plan], false)?.state).toBe("changed");
    expect(said([item], [plan]).join()).not.toContain("differs from the plan");
    // When the people were left out before the first result, only this place can tell it.
    expect(said([again], [plan]).join()).toContain("This analysis differs from the plan of 27 December 2026. ");
  });

  it("says nothing of a plan in a thesis that has none for its hypotheses", async () => {
    const items = [real(ran(GROUPS, AFTER)), real(ran({ ...LINE, robust: true }, AFTER)), real(ran(RELATED, BEFORE))];
    expect(said(items, [])).toEqual([]);
    // One question to the assistant is no plan of the thesis, and neither is a change of something that is there.
    expect(said(items, [await locked([GROUPS, LINE], { from: "request", hypotheses: [] })])).toEqual([]);
    expect(said(items, [await locked([GROUPS, LINE], { from: "change", seen: 2 })])).toEqual([]);
  });

  it("tells it once also when the numbers stayed the same and so left no earlier ones", async () => {
    const fewer = work({}, { excluded: [{ type: "rows", rows: [4] }] });
    const [plan, change] = [await locked([GROUPS]), await changed([GROUPS], "2026-12-27T11:00:00.000Z", fewer)];
    const item = real(ran(GROUPS, LATER, fewer));
    // A second change moved the numbers, so there are earlier ones, of after the first.
    const fewest = work({}, { excluded: [{ type: "rows", rows: [4, 5] }] });
    const later = { ...once(item, real(ran(GROUPS, "2026-12-27T14:00:00Z", fewest))), id: item.id };
    const story = { id: "c", at: "2026-12-27T11:00:00.000Z", data: null, request: "", why: "", seen: true, people: null, out: [], back: [], scales: [], joined: [], added: [], replaced: [], described: [], again: [item.id], before: work().preparation!, after: fewer.preparation! };
    const changes = [story, { ...story, id: "d", at: "2026-12-27T13:00:00.000Z", before: story.after, after: fewest.preparation }] as unknown as NonNullable<Chapter["changes"]>;
    for (const locale of ["en", "ar"] as const) {
      expect(said([item], [plan, change], locale, { ...chapterOf([item]), changes: changes.slice(0, 1) }).join()).not.toMatch(/differs from the plan|يختلف هذا التحليل/);
      expect(said([later], [plan, change], locale, { ...chapterOf([later]), changes }).join()).not.toMatch(/differs from the plan|يختلف هذا التحليل/);
    }
  });

  it("does not take a question to the assistant for the plan", async () => {
    const question = (at: string) => locked([GROUPS], { at, from: "request", hypotheses: [] });
    const ranks = real(ran({ ...GROUPS, ranks: true }, LATER));
    // Asked after a map that does not have the test, and run in another way than asked.
    const after = said([ranks], [await locked([LINE]), await question("2026-12-27T11:00:00.000Z")]).join();
    expect(after).toContain("This analysis was not in the plan of 27 December 2026, so its result is exploratory.");
    expect(after).not.toContain("differs from the plan");
    // Asked and run before a map that does not have it.
    const first = await question("2026-12-27T08:00:00.000Z");
    expect(said([real(ran(GROUPS, BEFORE))], [first, await locked([LINE])]).join()).toContain("This analysis was run before the plan of 27 December 2026 was approved.");
    // The map has it with ranks. That the question had it with averages excuses nothing.
    expect(said([real(ran(GROUPS, AFTER))], [first, await locked([{ ...GROUPS, ranks: true }])]).join()).toContain("This analysis differs from the plan of 27 December 2026. ");
  });

  it("still calls a test exploratory after people were left out of it", async () => {
    const fewer = work({}, { excluded: [{ type: "rows", rows: [4] }] });
    const plans = [await locked([LINE]), await changed([GROUPS], "2026-12-27T11:00:00.000Z", fewer)];
    const text = said([once(real(ran(GROUPS, AFTER)), real(ran(GROUPS, LATER, fewer)))], plans).join();
    expect(text).toContain("This analysis was not in the plan of 27 December 2026, so its result is exploratory.");
    expect(text).not.toContain("approved on");
  });

  it("does not judge a kind of analysis that no plan of the app can hold, and says that the plan does not have it", async () => {
    const item = { ...real(ran(RELATED, AFTER)), id: "p" };
    const pls = { ...item, result: { ...item.result, analysis: "pls" as const }, made: { ...item.made!, request: { ...item.made!.request, analysis: "pls" as const } } };
    expect(standingOf(pls, [await locked([GROUPS])], false)?.state).toBe("outside");
    const items = [real(ran(GROUPS, AFTER)), pls];
    const [all, beside, ...more] = said(items, [await locked([GROUPS])]);
    expect(all).toContain("The analyses were fixed in a plan on 27 December 2026");
    expect(beside).toContain("This analysis is not in the plan of 27 December 2026.");
    expect([beside, ...more].join()).not.toMatch(/exploratory/);
    expect(more).toEqual([]);
    expect(said(items, [await locked([GROUPS])], "ar").join()).toContain("هذا التحليل ليس في الخطة المعتمدة بتاريخ 27 ديسمبر 2026.");
  });

  it("says beside a plan of today that a test is not in it, also where an older plan is only a note", async () => {
    const texts = said([real(ran(GROUPS, AFTER)), real(ran(RELATED, AFTER)), real(ran(LINE, BEFORE))], [await locked([GROUPS])], "en", undefined, true).join(" ");
    expect(texts.match(/This analysis is not in the plan of 27 December 2026\./g)).toHaveLength(1);
    expect(texts).toContain("This analysis was run before the plan of 27 December 2026 was approved.");
    expect(texts).not.toContain("exploratory");
  });
});

describe("a plan that was changed outside the app, in the results chapter", () => {
  const PROVES = { en: "A plan of this study was changed outside the app after it was locked, so a comparison with the plans proves nothing about this result.", ar: "تغيّرت إحدى خطط هذه الدراسة من خارج البرنامج بعد إقفالها، فلا تثبت المقارنة بالخطط شيئًا عن هذه النتيجة." };

  it("is never said to have fixed the analyses, whatever it says of a result", async () => {
    const plan = await locked([GROUPS, LINE]);
    // As planned, not as planned, not in the plan, and before it.
    const items = [real(ran(GROUPS, AFTER)), real(ran({ ...LINE, robust: true }, AFTER)), real(ran(RELATED, AFTER)), real(ran(GROUPS, BEFORE))];
    for (const locale of ["en", "ar"] as const) {
      expect(said(items, [plan], locale, undefined, false, [plan.id])).toEqual(items.map(() => PROVES[locale]));
      expect(said(items, [plan], locale).join()).not.toContain(PROVES[locale]);
      expect(PROVES[locale]).not.toMatch(TO_THE_PERSON);
    }
  });

  it("takes nothing from a plan beside it that is as it was locked", async () => {
    const [plan, other] = [await locked([GROUPS]), await locked([LINE], { at: "2026-12-27T10:30:00.000Z" })];
    const items = [real(ran(GROUPS, AFTER)), real(ran(LINE, LATER))];
    const texts = said(items, [plan, other], "en", undefined, false, [other.id]);
    expect(texts).toEqual([expect.stringContaining("The analyses were fixed in a plan on 27 December 2026"), PROVES.en]);
  });

  it("is named also where the text of today has no hypotheses or cannot be read, because nobody can tell what it was", async () => {
    const asked = await locked([GROUPS], { from: "request", hypotheses: [] });
    for (const plan of [asked, { ...asked, text: "{" }]) {
      expect(said([real(ran(GROUPS, AFTER))], [plan])).toEqual([]);
      expect(said([real(ran(GROUPS, AFTER))], [plan], "en", undefined, false, [plan.id])).toEqual([PROVES.en]);
    }
  });
});

describe("the plan in a file of single results", () => {
  const line = (item: AnalysisItem, plans: PlanRecord[], locale: "en" | "ar" = "en", old = false, broken: string[] = []) =>
    planLine(item, (i) => standingOf(i, plans, old, new Set(broken)), locale);

  it("is one line for each state, in both languages, in the words of a thesis", async () => {
    const plan = await locked([GROUPS, LINE]);
    const states: [AnalysisItem, PlanRecord[], string, string, boolean?][] = [
      [ran(GROUPS, AFTER), [plan], "approved in a plan on 27 December 2026, before any test", "اعتُمد هذا التحليل في خطة بتاريخ 27 ديسمبر 2026"],
      [ran({ ...LINE, robust: true }, AFTER), [plan], "differs from the plan of 27 December 2026. Robust standard errors (HC3): no in the plan, yes here.", "يختلف هذا التحليل عن الخطة"],
      [ran(RELATED, AFTER), [plan], "was not in the plan of 27 December 2026, so its result is exploratory", "نتيجته استكشافية"],
      [ran(GROUPS, BEFORE), [plan], "was run before the plan of 27 December 2026", "قبل اعتماد خطة التحليلات"],
      [ran(GROUPS, AFTER), [await locked([GROUPS], { seen: 2 })], "after other tests of the same data", "بعد اختبارات أخرى"],
      [ran(GROUPS, AFTER), [], "kept only as a note", "ملاحظة فقط", true],
      // A plan without hypotheses is all there is to compare with.
      [ran(RELATED, AFTER), [await locked([GROUPS], { hypotheses: [] })], "is in no plan that was approved in the app", "ليس في أي خطة اعتُمدت"],
    ];
    for (const [item, plans, en, ar, old] of states) {
      const texts = [line(item, plans, "en", old), line(item, plans, "ar", old)];
      expect(texts[0]).toContain(en);
      expect(texts[1]).toContain(ar);
      for (const text of texts) expect(text).not.toMatch(TO_THE_PERSON);
    }
  });

  it("names a change of the data, which the chapter tells elsewhere, and when it was approved", async () => {
    const [plan, fewer] = [await locked([GROUPS]), work({}, { excluded: [{ type: "rows", rows: [4] }] })];
    const item = once(ran(GROUPS, AFTER), ran(GROUPS, LATER, fewer));
    expect(line(item, [plan])).toContain("This analysis differs from the plan of 27 December 2026. ");
    const later = await changed([GROUPS], "2026-12-28T11:00:00.000Z", fewer);
    const again = once(ran(GROUPS, AFTER), ran(GROUPS, "2026-12-28T12:00:00Z", fewer));
    expect(line(again, [plan, later])).toContain("The change was approved on 28 December 2026.");
    // A change that was altered outside the app vouches for nothing. That nobody approved the difference cannot be said either.
    expect(line(again, [plan, later], "en", false, [later.id])).toBe("A plan of this study was changed outside the app after it was locked, so a comparison with the plans proves nothing about this result.");
  });

  it("claims nothing from a plan that was changed outside the app", async () => {
    const plan = await locked([GROUPS]);
    for (const asked of [GROUPS, RELATED]) {
      expect(line(ran(asked, AFTER), [plan], "en", false, [plan.id])).toBe("A plan of this study was changed outside the app after it was locked, so a comparison with the plans proves nothing about this result.");
      expect(line(ran(asked, AFTER), [plan], "ar", false, [plan.id])).toContain("من خارج البرنامج بعد إقفالها");
      expect(line(ran(asked, AFTER), [plan], "en", false, ["another"])).not.toContain("outside the app");
    }
    // Without hypotheses no plan is named beside a result from before it, and its time is worth nothing either.
    const bare = await locked([GROUPS], { hypotheses: [] });
    expect(line(ran(GROUPS, BEFORE), [bare])).not.toContain("outside the app");
    expect(line(ran(GROUPS, BEFORE), [bare], "en", false, [bare.id])).toContain("outside the app");
  });

  it("is nothing without a plan, and beside what tests nothing", async () => {
    expect(line(ran(GROUPS, AFTER), [])).toBe("");
    expect(line(ran(request("descriptives", { variables: ["V1"] }), AFTER), [await locked([GROUPS])])).toBe("");
  });
});
