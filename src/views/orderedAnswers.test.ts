import { describe, expect, it } from "vitest";
import { explainError } from "../i18n/dataAnalysis";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { limitsOf } from "./chapterCautions";
import { effectForests } from "./effectForest";
import { findingsOf, testName } from "./findings";
import { modelView } from "./modelView";
import type { OutputItem } from "./outputs";
import { keyNumbers } from "./presentation";
import { asHandedIn } from "./publication";
import { SOURCES, partsOf, sourcesOf } from "./references";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const withNote = (name: string, code: string, key: string, names: string[] = []): DataAnalysisResult => {
  const copy = structuredClone(results[name]);
  copy.notes = [...copy.notes.filter((n) => n.code !== code), { code, detail: { key, names } }];
  return copy;
};

describe("ordered answers in a model of axes", () => {
  it("says that the answers are taken as numbers, and warns below five of them", () => {
    for (const name of ["cfa", "unfair"]) {
      const five = buildReport(withNote(name, "answers_as_numbers", "5"), "en");
      expect(five.footnotes.join("\n"), name).toContain("taken as numbers with equal steps between them");
      expect(five.paragraphs.join("\n"), name).not.toContain("With fewer than five");
      const three = buildReport(withNote(name, "answers_as_numbers", "3"), "en");
      for (const place of [three.paragraphs, three.cautions ?? []]) expect(place.join("\n"), name).toContain("only 3 different answers");
      expect(buildReport(withNote(name, "answers_as_numbers", "3"), "ar").paragraphs.join("\n"), name).toContain("ومع أقل من خمس إجابات");
      // Which program to use instead is advice for the person, and not a sentence of the thesis.
      const [handed, handedAr] = [three, buildReport(withNote(name, "answers_as_numbers", "3"), "ar")].map((r) => asHandedIn(r).paragraphs.join("\n"));
      expect(handed).toContain("the test of fit is less sure.");
      expect(handedAr).toContain("ويقلل الثقة في اختبار المطابقة.");
      for (const text of [handed, handedAr]) expect(text).not.toMatch(/“As an order”|«كترتيب»|can take the answers|أن يأخذ الإجابات/);
    }
  });

  it("offers the order in the model of one group, and does not promise it for a comparison of groups", () => {
    const one = buildReport(withNote("cfa", "answers_as_numbers", "3"), "en").paragraphs.join("\n");
    expect(one).toContain("choose “As an order” in the settings of this analysis. It needs at least 200 people.");
    expect(buildReport(withNote("cfa", "answers_as_numbers", "3"), "ar").paragraphs.join("\n")).toContain("اختر «كترتيب» من إعدادات هذا التحليل");
    const lonely = withNote("cfa", "answers_as_numbers", "3");
    lonely.structure!.constructs[0].items = lonely.structure!.constructs[0].items.slice(0, 1);
    expect(buildReport(lonely, "en").paragraphs.join("\n")).toContain("at least 200 people and two items for every axis.");
    const groups = buildReport(withNote("unfair", "answers_as_numbers", "3"), "en").paragraphs.join("\n");
    expect(groups).toContain("this comparison cannot");
    expect(groups).not.toContain("choose “As an order”");
  });

  it("warns with five answers too where they lean strongly to one side", () => {
    const leaning = (skewness: (number | null)[]): DataAnalysisResult => ({
      ...withNote("cfa", "answers_as_numbers", "5"),
      printout: [{ id: "sem_items_seen", subject: null, columns: [{ key: "mean", names: [] }, { key: "skewness", names: [] }], rows: skewness.map((v, i) => ({ label: { key: `V${i}`, names: [`Q${i}`] }, cells: [3, v] })) }],
    });
    const said = (skewness: (number | null)[]) => buildReport(leaning(skewness), "en").paragraphs.join("\n").includes("the answers lean strongly to one side of the scale");
    expect([said([-1.9, -1.5, -0.2]), said([1.9, 1.5, 0.2]), said([-1.9, -0.5, 0.2]), said([-1.2, -0.9]), said([-1.1, -0.8]), said([null])]).toEqual([true, true, false, true, false, false]);
  });

  it("judges a model of ordered answers by the unbiased SRMR alone, and says why", () => {
    for (const name of ["cfa_ordered", "sem_ordered"]) {
      const [en, ar] = (["en", "ar"] as const).map((l) => buildReport(results[name], l));
      const [verdict, others] = en.paragraphs.map((p) => p.replace(/\u00a0/g, " "));
      expect(verdict, name).toBe("The model fits the data by the usual guide for SRMR, at most 0.08: the unbiased SRMR is 0.000.");
      expect(others).toMatch(/^CFI = .*, TLI = .*, RMSEA = .*: these stand here without a verdict/);
      expect(ar.paragraphs[1]).toContain("بدون حكم");
      expect(en.footnotes.join("\n")).toContain("The usual limits for CFI, TLI and RMSEA come from maximum likelihood and do not carry over");
      expect(ar.footnotes.join("\n")).toContain("وُضعت لطريقة الأرجحية العظمى، ولا تنتقل إلى الإجابات المأخوذة كترتيب");
      for (const report of [en, ar]) {
        const fit = report.tables.find((t) => t.of?.id === "sem_fit")!;
        // Only the row of the unbiased SRMR has a colour, and the line under the table names no other limit.
        expect(fit.marks!.map((row) => row.some(Boolean))).toEqual([false, false, false, false, false, true]);
        expect(fit.legend).not.toMatch(/CFI|RMSEA|TLI/);
        const text = JSON.stringify([report, buildReport(results[name], report === en ? "en" : "ar", true)]);
        expect(text).toContain("auto.cov.lv.x = TRUE, auto.cov.y = FALSE");
        expect(text.match(/.{60}(?:[Bb]ootstrap|Huber|undefined|NaN|Method: maximum likelihood).{20}/g)).toBeNull();
        expect(asHandedIn(report).footnotes.join("\n")).not.toContain("auto.cov");
      }
      expect(testName(results[name], "en")).toContain("for ordered answers, by WLSMV");
      const cited = [...(sourcesOf(results[name]) ?? []), ...partsOf(results[name]).flatMap((p) => p.sources)].map((id) => SOURCES[id]).join("\n");
      for (const author of ["Maydeu-Olivares", "Muthén", "Shi", "Xia", "Green"]) expect(cited).toContain(`${author}, `);
    }
  });

  it("calls a model of ordered answers wrong only when it is more than chance", () => {
    const with_ = ({ usrmr = 0.03, high = 0.06 as number | null, srmr = 0.05, p = 0.4 }) => {
      const copy = structuredClone(results.cfa_ordered);
      const fit = copy.tables.find((t) => t.id === "sem_fit")!;
      const row = (key: string) => fit.rows.find((r) => r.label.key === key)!;
      row("usrmr").cells = [usrmr, high === null ? null : 0, high];
      row("srmr").cells[0] = srmr;
      const test = copy.tables.find((t) => t.id === "sem_test")!;
      test.rows[0].cells[test.columns.findIndex((c) => c.key === "p")] = p;
      const [en, ar] = (["en", "ar"] as const).map((l) => buildReport(copy, l));
      const shown = en.tables.find((t) => t.of?.id === "sem_fit")!;
      return { limits: [limitsOf(copy, "en"), limitsOf(copy, "ar")].map((l) => l.join("\n")), en: en.paragraphs.join("\n"), ar: ar.paragraphs.join("\n"), cautions: en.cautions?.join("\n") ?? "", marks: shown.marks?.map((r) => r[0] ?? null) ?? [] };
    };
    // Two answers and 200 people: SRMR stands above its limit for nearly every right model.
    const lifted = with_({ srmr: 0.13 });
    expect(lifted.en).toContain("the unbiased SRMR is 0.030.\nSRMR as it is usually counted is 0.130. With few answers or few people, chance alone lifts it");
    expect(lifted.ar).toContain("ترفعها الصدفة وحدها");
    expect(lifted.marks.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(lifted.marks[5]).not.toBeNull();
    expect(with_({}).en).not.toMatch(/chance alone|not ruled out|very large sample/);
    // A model of one axis with four items has no interval that means anything.
    expect(with_({ high: null }).en).toContain("It has no dependable interval here");
    expect(with_({ high: null }).ar).toContain("ولا توجد له هنا فترة ثقة يُعتمد عليها");
    // Only the exact test finds a single wrong item, so nothing talks it down.
    const small = with_({ p: 0.01 });
    expect(small.en).toMatch(/^The model fits the data.*\n[\s\S]*So something in the model does not match them, even though SRMR calls the difference small\./);
    expect(small.ar).toContain("فهناك جزء من النموذج لا يطابقها، مع أن الفرق صغير");
    expect(with_({ high: 0.09 }).en).toContain("Its 90% interval goes up to 0.090, so a poorer fit is not ruled out.");

    const open = with_({ usrmr: 0.1, high: 0.14, srmr: 0.15 });
    expect(open.en).toMatch(/^Whether the model fits stays open\. The unbiased SRMR is 0\.100/);
    expect(open.ar).toContain("لا يمكن الحكم على مطابقة النموذج من هذه البيانات");
    expect(open.marks.filter(Boolean)).toEqual([]);
    // The sentence goes wherever the answer goes, into the chapter too.
    expect(open.cautions).toContain("Whether the model fits stays open");
    expect(open.limits[0]).toContain("Whether the model fits stays open");
    expect(open.limits[1]).toContain("لا يمكن الحكم على مطابقة النموذج");
    expect(lifted.cautions + lifted.limits.join("\n")).not.toMatch(/model fits|مطابقة النموذج/);
    expect(with_({ usrmr: 0.0803, high: 0.1 }).en).toContain("The unbiased SRMR is 0.0803, above the usual guide of at most 0.08");

    const wrong = with_({ usrmr: 0.1, high: 0.14, srmr: 0.15, p: 0.001 });
    expect(wrong.en).toMatch(/^The model does not fit well enough\. The unbiased SRMR is 0\.100/);
    expect(wrong.cautions).toContain("The model does not fit well enough");
    expect(wrong.ar).toContain("النموذج لا يطابق البيانات بقدر كافٍ");
    expect(wrong.marks[5]).not.toEqual(lifted.marks[5]);
    expect(wrong.en).toMatch(/So something in the model does not match them\. In a very large sample/);
    for (const text of [lifted.en, open.en, wrong.en]) expect(text).toContain("without a verdict");
    for (const text of [lifted.en, open.en]) expect(text).not.toMatch(/does not fit|until the model fits/);
    // Only a model that fits needs to hear that a wrong one often fits as well.
    for (const text of [open.en, wrong.en]) expect(text).not.toContain("A good fit does not show");
    expect(lifted.en).toContain("A good fit does not show that the model is right. SRMR often stays good");
  });

  it("shows the unbiased SRMR over the result, and leaves room for what the model explains", () => {
    const over = (name: string) => keyNumbers(results[name], buildReport(results[name], "en")).map((k) => `${k.name}: ${k.term}`);
    expect(over("sem_ordered").slice(0, 5)).toEqual(["Comparative fit: CFI", "Tucker-Lewis index: TLI", "Misfit per degree of freedom: RMSEA", "Average misfit, unbiased: SRMR", "Explained of Satisfaction: R²"]);
    expect(over("cfa")).toContain("Average misfit: SRMR");
  });

  it("says which item to write first in lavaan when another one gives the axis its unit", () => {
    const turned = structuredClone(results.cfa_ordered);
    turned.notes.push({ code: "other_first_item", detail: { key: "Ease", names: ["Ease", "Ease 1", "Ease 2"] } });
    const line = (r: DataAnalysisResult) => buildReport(r, "en").footnotes.find((f) => f.includes("auto.cov.y = FALSE"));
    expect(line(turned)).toContain("when the item that took the place of the first one is written first");
    expect(line(results.cfa_ordered)).not.toContain("written first");
  });

  it("goes by p for the arrows and the routes of ordered answers, in the report, the drawing and the thesis", () => {
    const clear = structuredClone(results.sem_ordered);
    const routes = clear.tables.find((t) => t.id === "sem_indirect")!;
    const at = (key: string) => routes.columns.findIndex((c) => c.key === key);
    // Near the limit the interval of the standardised value and p can point two ways. The p is the one that is read.
    routes.rows[0].cells[at("p")] = 0.04;
    routes.rows[0].cells[at("ci_low")] = -0.001;
    const seen = (r: DataAnalysisResult) => {
      const report = buildReport(r, "en");
      return [report.paragraphs.some((p) => p.startsWith("There is no sufficient evidence of an indirect relationship")), findingsOf(r, "en").find((f) => f.key.startsWith("indirect:"))?.clear, modelView(r, report)?.routes[0].clear];
    };
    expect(seen(results.sem_ordered)).toEqual([true, false, false]);
    expect(seen(clear)).toEqual([false, true, true]);
    const view = modelView(results.sem_ordered, buildReport(results.sem_ordered, "en"))!;
    expect(view.byP).toBe(true);
    expect(view.fit.filter((f) => f.guide).map((f) => f.label)).toEqual(["SRMR (unbiased)"]);
    const item = { id: "a", kind: "analysis", title: null, addedAt: "", result: clear } as unknown as OutputItem;
    expect(effectForests([item], "en").figures.flatMap((g) => g.rows.map((r) => [r.low !== null, r.clear]))).toEqual([[true, true], [true, true], [true, false]]);
    expect(findingsOf(results.sem_ordered, "en")[0]).toMatchObject({ stat: "β = 0.332, C.R. = 2.894, p = .004", interval: "95% CI [0.128, 0.535]" });
  });

  it("names what limits the numbers of ordered answers", () => {
    const limited = structuredClone(results.sem_ordered);
    limited.notes.push(
      { code: "narrow_links", detail: { key: "400", names: [] } },
      { code: "loading_unknown", detail: { key: "V2", names: ["Ease 2"] } },
      { code: "axes_impossible_together", detail: { key: "", names: [] } },
    );
    for (const [locale, ...said] of [["en", "fewer than 400 people", "The loading of “Ease 2” is so uncertain", "At least 200 people are advised"], ["ar", "أقل من 400", "تشبع الفقرة «Ease 2» غير مؤكد", "200 شخص على الأقل"]] as const) {
      const report = buildReport(limited, locale);
      for (const text of said) expect(report.cautions?.join("\n")).toContain(text);
    }
  });

  it("keeps a version number and two counts readable in Arabic", () => {
    const settings = JSON.stringify(buildReport(results.cfa_ordered, "ar", true));
    expect(settings).toContain("منذ الإصدار \u200e0.7-3\u200e");
    expect(settings).toContain("مأخوذة كترتيب (WLSMV)");
    // Asked first, then available, both read from the right.
    expect(explainError("data_error|too_many_unknowns|4/3", "ar")).toMatch(/المطلوب \/ المتاح: 4 \/ 3$/);
  });

  it("says nothing about answers where no item has steps, or in a result from before", () => {
    const before = structuredClone(results.cfa);
    before.notes = before.notes.filter((n) => n.code !== "answers_as_numbers");
    const all = buildReport(before, "en");
    expect([...all.paragraphs, ...all.footnotes].join("\n")).not.toContain("equal steps");
  });

  it("does not let a fair comparison pass for one of the same people twice", () => {
    const plain = buildReport(results.unfair, "en");
    expect(plain.footnotes.join("\n")).toContain("The groups are taken for different people");
    const pairs = buildReport(withNote("unfair", "matched_rows", "V1", ["Branch"]), "en");
    expect(pairs.paragraphs[0]).toMatch(/“Branch”.*its tests and its measures of fit are not right for them/);
    expect(pairs.cautions).toContain(pairs.paragraphs[0]);
    expect(buildReport(withNote("unfair", "matched_rows", "V1", ["Branch"]), "ar").paragraphs[0]).toContain("يعتبر المجموعات أشخاصًا مختلفين");
  });
});
