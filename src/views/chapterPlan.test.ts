import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import { NEW_CHAPTER, type Chapter } from "./chapter";
import { buildChapter } from "./chapterReport";
import type { AnalysisItem } from "./outputs";
import { standingOf, type PlanRecord } from "./planRecord";
import { AFTER, BEFORE, changed, GROUPS, LATER, LINE, locked, once, ran, real, request, work } from "./testData/plans";
import { TO_THE_PERSON } from "./thesisVoice";

const chapterOf = (items: AnalysisItem[], patch: Partial<Chapter["hypotheses"][number]> = {}): Chapter => ({
  ...NEW_CHAPTER,
  hypotheses: items.map((i) => ({ id: `h-${i.id}`, text: "Trust goes with the score", kind: "research", results: [{ itemId: i.id, findings: null, expected: null, skip: [] }], comment: "", ...patch })),
});
const said = (items: AnalysisItem[], plans: PlanRecord[], locale: "en" | "ar" = "en", chapter = chapterOf(items), old = false) =>
  buildChapter(chapter, items, DEFAULT_LOOK, locale, { standing: (item) => standingOf(item, plans, old), called: (name) => name })
    .blocks!.flatMap((b) => (b.type === "text" ? [b.text.replace(/\u00a0/g, " ")] : []))
    .filter((text) => /\bplan\b|exploratory|approved on|خطة|استكشافي|اعتُمد/.test(text));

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
    const story = { id: "c", at: "2026-12-27T11:00:00.000Z", data: null, request: "", why: "", seen: true, people: null, out: [], back: [], scales: [], joined: [], added: [], replaced: [], described: [], again: [item.id], before: work().preparation!, after: fewer.preparation! };
    for (const locale of ["en", "ar"] as const) expect(said([item], [plan, change], locale, { ...chapterOf([item]), changes: [story as unknown as NonNullable<Chapter["changes"]>[number]] }).join()).not.toMatch(/differs from the plan|يختلف هذا التحليل/);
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
