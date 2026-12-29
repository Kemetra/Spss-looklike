import type { AnalysisReport, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { testKey, testName } from "./findings";
import { SOURCES, citeR, inOrder, inText, partsOf, sourcesOf } from "./references";

/** Which source stands behind which test, and the list of references itself. */
export function buildReferences(results: DataAnalysisResult[], locale: "ar" | "en"): AnalysisReport {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const ltr = (s: string) => (ar ? `\u200e${s}\u200e` : s);
  const blocks: ReportBlock[] = [];
  const say = (text: string) => blocks.push({ type: "text", text });
  const heading = (text: string) => blocks.push({ type: "heading", level: 2, text });
  const named = (ids: (keyof typeof SOURCES)[]) => ltr(ids.map((id) => inText(SOURCES[id])).join("; "));

  const tests = new Map<string, { name: string; ids: ReturnType<typeof sourcesOf> }>();
  const parts = new Map<string, { name: string; ids: (keyof typeof SOURCES)[] }>();
  for (const r of results) {
    const name = testName(r, locale) ?? buildReport(r, locale).title.split(": ")[0];
    const key = testKey(r) ?? r.analysis;
    if (!tests.has(key)) tests.set(key, { name: name.replace(/(?:(?:, with robust standard errors|، بأخطاء معيارية متينة) \(HC3\)|(?:, with cluster-robust standard errors|، بأخطاء معيارية حسب المكان) \(CR2\))$/, ""), ids: sourcesOf(r) });
    for (const p of partsOf(r)) parts.set(p.name[0], { name: p.name[ar ? 1 : 0], ids: p.sources });
  }
  const main = [...tests.values()];
  const needed = main.flatMap(({ ids }) => ids ?? []);
  const extra = [...parts.values()].filter(({ ids }) => ids.some((id) => !needed.includes(id)));

  const table = (title: string, first: string, rows: { name: string; ids: (keyof typeof SOURCES)[] }[]) =>
    blocks.push({ type: "table", own: true, title, headers: [first, L("In the text", "الإشارة إليه في النص")], rows: rows.map(({ name, ids }) => [name, named(ids)]) });
  const cited = main.flatMap(({ name, ids }) => (ids && ids.length > 0 ? [{ name, ids }] : []));
  if (cited.length > 0) table(L("The source of each test", "مصدر كل اختبار"), L("Test", "الاختبار"), cited);
  const plain = main.filter(({ ids }) => ids?.length === 0);
  if (plain.length > 0) say(L(`These need no source: ${plain.map((p) => p.name).join("; ")}.`, `لا تحتاج إلى مصدر: ${plain.map((p) => p.name).join("؛ ")}.`));
  const unknown = main.filter(({ ids }) => ids === null);
  if (unknown.length > 0) say(L(`[No checked source is kept here for: ${unknown.map((p) => p.name).join("; ")}]`, `[لا يوجد هنا مصدر جرى التحقق منه لـ: ${unknown.map((p) => p.name).join("؛ ")}]`));

  heading(L("References", "المراجع"));
  const versions = [...new Set(results.map((r) => r.rVersion).filter(Boolean))].map((v) => citeR(v, "[year]"));
  for (const text of inOrder([...needed.map((id) => SOURCES[id]), ...versions])) blocks.push({ type: "source", text });
  if (extra.length > 0) {
    heading(L("Only where the thesis mentions them", "فقط إذا ذُكرت في الرسالة"));
    table(L("The source of other parts of the results", "مصادر أجزاء أخرى من النتائج"), L("Part", "الجزء"), extra);
    for (const text of inOrder(extra.flatMap(({ ids }) => ids.filter((id) => !needed.includes(id)).map((id) => SOURCES[id])))) blocks.push({ type: "source", text });
  }
  return { locale, title: L("References of the statistical methods", "مصادر الأساليب الإحصائية"), paragraphs: [], tables: [], footnotes: [], blocks };
}
