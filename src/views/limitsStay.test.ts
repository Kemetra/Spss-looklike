import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { newChoice, publication } from "./publication";
import sample from "./testData/sampleResults.json";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const noted = (name: string, ...codes: string[]): DataAnalysisResult => ({
  ...results[name],
  notes: [...results[name].notes.filter((n) => !codes.includes(n.code)), ...codes.map((code) => ({ code, detail: { key: "87", names: ["Trust"] } }))],
});
const plain = (texts: string[]) => texts.join("\n").replace(/[\u200e\u200f]/g, "");
/** What is left of the words when the person hands in the tables alone. */
const without = (r: DataAnalysisResult, locale: "ar" | "en") => plain(publication(buildReport(r, locale), { ...newChoice("publication"), sentences: false, notes: false }).paragraphs);

/** Notes that limit what a result may be used for, with a few words of what they say. */
const LIMITS: [name: string, code: string, en: string, ar: string][] = [
  ["counts_wide", "few_people", "The sample is small for this many factors", "العينة صغيرة بالنسبة إلى عدد العوامل"],
  ["counts_wide", "many_zeros", "There are more zeros", "عدد الأصفار"],
  ["ordered", "few_in_answer", "the numbers may be unstable", "قد تكون الأرقام غير مستقرة"],
  ["ordered", "no_brant", "could not be checked", "تعذر فحص هل العلاقة واحدة"],
  ["known_mean", "small_known", "Fewer than 30 people answered", "عدد من أجابوا أقل من 30"],
  ["steady_once", "omega_stuck", "Omega is uncertain here", "معامل أوميغا هنا غير مؤكد"],
  ["robust", "uneven_spread", "the p-values are not safe", "لا يُعتمد على القيم الاحتمالية"],
  ["correlation", "bent_pair", "One coefficient does not describe it", "معامل واحد لا يصفها"],
  ["robust", "bent_relation", "One slope does not describe it", "ميل واحد لا يصفها"],
  ["logistic", "bent_relation", "One ratio does not describe it", "نسبة واحدة لا تصفها"],
  ["mediation", "bent_arrow", "One number does not describe it, nor an indirect relationship", "ولا يصف علاقة غير مباشرة تمر به"],
  ["mediation", "uneven_arrow", "the usual errors are too small here", "لا يُعتمد على القيم الاحتمالية"],
  ["logistic", "one_person_turns", "One person alone decides the answer about", "شخص واحد وحده يحسم الإجابة"],
  ["counts_wide", "one_person_pulls", "One person weighs far more than anyone else", "شخص واحد وزنه أكبر بكثير من أي شخص آخر"],
  ["regression", "one_person_group", "A group has only one person in it", "توجد مجموعة ليس فيها إلا شخص واحد"],
  ["logistic", "one_person_holds", "Leaving out one person is enough to lose this number", "يكفي استبعاد شخص واحد حتى يضيع هذا الرقم"],
  ["moderation", "curve_or_interaction", "This interaction may be only a curve", "قد يكون هذا التفاعل مجرد علاقة منحنية"],
  ["moderation", "end_of_scale", "This interaction may come only from the end of the scale", "قد يكون سبب هذا التفاعل طرف المقياس وحده"],
  ["welch", "uneven_by_group", "it finds a difference too often", "ويُظهر فرقًا أكثر من اللازم"],
  ["mann_whitney", "uneven_by_group", "The test of ranks can then find a difference too often", "قد يُظهر اختبار الرتب فرقًا أكثر من اللازم"],
  ["welch", "leaning_small_group", "even Welch's test finds a difference too often", "يُظهر حتى اختبار ولش فرقًا أكثر من اللازم"],
  ["correlation", "uneven_pair", "The interval is then too narrow", "تكون فترة الثقة أضيق من اللازم"],
  ["correlation", "pair_left_out", "the number does not describe everyone", "فهذا الرقم لا يصف الجميع"],
  ["nested", "changes_by_place", "The model gives all places the same line", "والنموذج يعطي كل الأماكن خطًا واحدًا"],
  ["ancova", "groups_apart", "hardly share any values", "لا تكادان تشتركان في أي قيم"],
  ["pls", "arrow_from_weights", "it finds arrows that are not there too often", "تُظهر أسهمًا غير موجودة أكثر من اللازم"],
  ["pls", "arrow_size_unsure", "often comes out too large instead, and can be significant although nothing is there", "فكثيرًا ما يظهر سهم السبب الأضعف أكبر من حقيقته"],
  ["pls", "loading_unclear", "its weights are mostly chance", "فتكون أوزانه صدفة في معظمها"],
  ["pls", "item_against", "a clear relationship is not significant", "فلا تظهر علاقة واضحة دالة"],
  ["sem", "few_people_for_model", "The sample is small for this model", "العينة صغيرة بالنسبة إلى هذا النموذج"],
  ["sem", "not_normal", "chi-square may come out too high and the errors too small", "فقد يزيد مربع كاي عن حقيقته"],
  ["sem", "no_intervals", "This model is not stable on these data", "هذا النموذج غير مستقر"],
  ["unfair", "small_fair_group", "real differences between them are easily missed", "يسهل ألا تظهر فروق حقيقية"],
  ["correlation", "rows_not_apart", "is no evidence for or against a hypothesis", "ليست دليلًا مع أي فرضية أو ضدها"],
  ["correlation", "rows_repeat", "Rows that repeat an earlier row", "عدد الصفوف التي تكرر صفًا سابقًا"],
  ["regression", "same_for_place", "is no evidence for or against a hypothesis", "ليس دليلًا مع أي فرضية أو ضدها"],
  ["correlation", "places_ignored", "People of one place are often alike", "وأفراد المكان الواحد يتشابهون غالبًا"],
  ["descriptives", "rows_counted", "The numbers here count rows", "والأرقام هنا تعد الصفوف"],
  ["correlation", "rows_may_share", "this result looks surer than it is", "تبدو مؤكدة أكثر من حقيقتها"],
];

describe("a limit of a result", () => {
  it.each(LIMITS)("%s: %s stays when the sentences are left out", (name, code, en, ar) => {
    expect(without(noted(name, code), "en")).toContain(en);
    expect(without(noted(name, code), "ar")).toContain(ar);
    // It is said once among the sentences as well.
    expect(plain(buildReport(noted(name, code), "en").paragraphs).split(en)).toHaveLength(2);
  });

  it("stays where a check spoke against the model", () => {
    const unequal = structuredClone(results.ordered);
    const same = unequal.tables.find((t) => t.id === "same_slopes")!;
    same.rows[0].cells[same.columns.findIndex((c) => c.key === "p")] = 0.004;
    expect(without(unequal, "en")).toContain("the relationship is not the same at every limit");
    expect(without(results.unfair, "en")).toContain("Do not draw a conclusion from it");
  });

  it("stays where a check could not be made", () => {
    const unknown = structuredClone(results.checkup);
    const checks = unknown.tables.find((t) => t.id === "assumption_checks")!;
    checks.rows.find((r) => r.label.key === "even_spread")!.cells[checks.columns.findIndex((c) => c.key === "p")] = null;
    expect(without(unknown, "en")).toContain("Whether the errors are spread evenly could not be checked");
    expect(plain(buildReport(unknown, "en").paragraphs)).not.toContain("The checks found no clear sign");
  });

  it("does not point to intervals that are not there", () => {
    const text = plain(buildReport(noted("sem", "not_normal", "no_intervals"), "en").paragraphs);
    expect(text).not.toContain("follows the 95% intervals");
    expect(text).toContain("The 95% intervals are missing");
  });
});
