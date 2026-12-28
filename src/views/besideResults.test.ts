import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK } from "../look";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { NEW_CHAPTER, newLink } from "./chapter";
import { NOT_BESIDE, besideLine, type Beside } from "./chapterPlan";
import { buildChapter } from "./chapterReport";
import { packFiles } from "./evidencePack";
import { resultOf, sourceOf } from "./joinedFit";
import type { AnalysisItem } from "./outputs";
import { NO_PAPERS } from "./papers";
import { buildPlain } from "./plainReport";
import { standingOf } from "./planRecord";
import { buildDeck } from "./slides";
import { RESULTS, itemOf } from "./testData/sentences";
import { AFTER, GROUPS, locked, ran, real, request } from "./testData/plans";

const RELATED = request("correlation", { variables: ["V3", "V4"] });
const LOCALES = ["en", "ar"] as const;
const textsOf = (blocks: { type: string; text?: string }[] = []) => blocks.flatMap((b) => (b.type === "text" ? [b.text!.replace(/\u00a0/g, " ")] : [])).join("\n");

/** One result that was planned, one that was not, and what every text of the thesis says about them. */
async function study(stale: string[] = []) {
  const plan = await locked([GROUPS]);
  const [planned, not] = [real(ran(GROUPS, AFTER)), real(ran(RELATED, AFTER))];
  const beside: Beside = { ...NOT_BESIDE, standing: (item) => standingOf(item, [plan], false), stale: new Set(stale.map((x) => (x === "planned" ? planned.id : not.id))) };
  const chapter = { ...NEW_CHAPTER, hypotheses: [planned, not].map((i) => ({ id: `h-${i.id}`, text: "Trust goes with the score", kind: "research" as const, results: [newLink(i.id)], comment: "" })) };
  return { planned, not, items: [planned, not], beside, chapter };
}

describe("what every text says of a result beside its numbers", () => {
  it("says on the slides and in plain words that a result was not planned", async () => {
    const { items, beside, chapter } = await study();
    for (const locale of LOCALES) {
      const { slides } = buildDeck(items, NO_PAPERS, locale, { chapter, items }, beside);
      const marked = slides.filter((s) => (locale === "ar" ? /استكشافي/ : /Exploratory/).test(s.note));
      expect(marked.length).toBeGreaterThan(0);
      const limits = slides.filter((s) => /What limits|ما يحد/.test(s.title)).flatMap((s) => s.lines).join("\n");
      expect(limits).toMatch(locale === "ar" ? /نتيجته استكشافية/ : /its result is exploratory/);
      const plain = textsOf(buildPlain(items, "", locale, beside).blocks);
      expect(plain.match(locale === "ar" ? /فكرة أولى/g : /a first idea/g)).toHaveLength(1);
      // Without a plan nothing of it is said.
      expect(JSON.stringify([buildDeck(items, NO_PAPERS, locale, { chapter, items }).slides, buildPlain(items, "", locale).blocks])).not.toMatch(/xploratory|استكشافي|first idea|فكرة أولى/);
    }
  });

  it("says in every file that numbers are old, and only of the result that has them", async () => {
    const { items, planned, beside, chapter } = await study(["planned"]);
    for (const locale of LOCALES) {
      const old = locale === "ar" ? /من قبل أن تتغير البيانات/g : /from before the data, the decisions/g;
      const inChapter = (b: Beside) => textsOf(buildChapter({ ...chapter, before: [newLink(planned.id)] }, items, DEFAULT_LOOK, locale, b).blocks);
      expect(inChapter(beside).match(old)).toHaveLength(2);
      expect(inChapter({ ...beside, stale: new Set() })).not.toMatch(old);
      expect(items.map((i) => old.test(besideLine(i, beside, locale, items)))).toEqual([true, false]);
      old.lastIndex = 0;
      expect(JSON.stringify(buildDeck(items, NO_PAPERS, locale, { chapter, items }, beside).slides)).toMatch(old);
      expect(textsOf(buildPlain(items, "", locale, beside).blocks).match(old)).toHaveLength(1);
      const files = packFiles({ items, chapter, codes: new Map(), answers: false, stale: beside.stale, locale });
      expect(files.find((f) => f.name === "README.html")!.text.match(old)).toHaveLength(1);
      expect(files.find((f) => f.name === "results.csv")!.text.trim().split("\r\n").map((l) => l.split(",").at(-1))).toEqual(["old", "yes", ""]);
    }
  });

  it("names the result behind a table that was not planned, also in a file with the table alone", async () => {
    const { planned, not, items, beside } = await study();
    const table = { ...planned, id: "table", made: null, result: resultOf({ sources: [planned, { ...not, title: "Ease" }].map(sourceOf), picked: { layout: "lines", table: "", columns: [], rows: [] }, digits: null, title: "", note: "" }) } as AnalysisItem;
    const line = besideLine(table, beside, "en", [...items.map((i) => (i === not ? { ...i, title: "Ease" } : i)), table]);
    expect(line).toContain("Ease: This analysis was not in the plan");
    expect(line).toContain("This analysis was approved in a plan");
  });

  it("keeps an ending in brackets that is part of a name", () => {
    const titles = (names: Record<string, string>, locale: "ar" | "en") => {
      const result = JSON.parse(Object.entries(names).reduce((t, [a, b]) => t.replaceAll(JSON.stringify(a), JSON.stringify(b)), JSON.stringify(RESULTS.descriptives))) as DataAnalysisResult;
      return buildChapter({ ...NEW_CHAPTER, before: [newLink("a")] }, [itemOf("a", result)], DEFAULT_LOOK, locale).blocks!.flatMap((b) => (b.type === "table" ? [b.title] : [])).join("\n");
    };
    const english = titles({ Gender: "Smoking (before)" }, "en");
    expect(english).toContain("Smoking (before)");
    expect(titles({ Gender: "التدخين (T1)" }, "ar")).toContain("التكرارات: التدخين (T1)");
  });
});
