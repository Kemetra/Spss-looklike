import type { AnalysisReport, DataColumn, DatasetSummary, Preparation, ReportBlock } from "../types/dataAnalysis";

/** Answers are listed only when they are few and each is shared by several people. */
const MOST_ANSWERS = 12;
/** From this share of different values on, a number tells people apart: a code, a phone, an identity number. */
const NEARLY_ALL = 0.9;

/** Whether the values could point at a person, so that not even their range is told. */
const isPersonal = (c: DataColumn) => c.valid > 0 && c.distinct >= 20 && c.distinct >= NEARLY_ALL * c.valid && (c.kind === "text" || Math.max(Math.abs(c.low ?? 0), Math.abs(c.high ?? 0)) >= 10_000 || c.distinct === c.valid);

const listable = (c: DataColumn) => c.answers.length > 0 && c.distinct <= MOST_ANSWERS && (c.kind === "text" ? c.distinct * 2 <= c.valid : true);

/** What each column of the file means and how its answers became numbers: the table of definitions for the appendix. */
export function buildDefinitions(data: DatasetSummary, preparation: Preparation, locale: "ar" | "en"): AnalysisReport {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const comma = L(", ", "، ");
  const ltr = (s: string | number) => (ar ? `\u200e${s}\u200e` : String(s));
  const range = (low: number, high: number) => L(`${low} to ${high}`, `من ${ltr(low)} إلى ${ltr(high)}`);
  const columns = data.columns;
  const byKey = new Map(columns.map((c) => [c.key, c]));
  /** The column of the file behind a coded or reversed one. */
  const root = (key: string): string => {
    const origin = byKey.get(key)?.origin;
    return origin && (origin.type === "coded" || origin.type === "reversed") ? root(origin.from) : key;
  };
  const blocks: ReportBlock[] = [];
  const missing = (c: DataColumn) => preparation.missing.filter((m) => root(m.column) === c.key).map((m) => m.value);

  const values = (c: DataColumn, scale: [number, number] | null): string => {
    const coded = columns.find((x) => x.origin?.type === "coded" && x.origin.from === c.key)?.origin;
    if (coded?.type === "coded") return coded.answers.map((a) => `${a.text} = ${a.value === null ? L("no answer", "بلا إجابة") : ltr(a.value)}`).join(comma);
    if (isPersonal(c)) return c.kind === "text" && !c.codes ? L("Written answer", "إجابة مكتوبة") : L("A number that differs from person to person", "رقم يختلف من شخص إلى آخر");
    if (c.kind === "text") return listable(c) ? c.answers.map((a) => a.text).join(comma) : c.codes ? L("A code", "كود") : L("Written answer", "إجابة مكتوبة");
    const answers = c.answers.filter((a) => !missing(c).includes(a.value));
    if (listable(c) && c.labelled) return answers.map((a) => (a.text === String(a.value) ? ltr(a.value) : `${ltr(a.value)} = ${a.text}`)).join(comma);
    if (scale) return range(...scale);
    // The ends of the column include the codes for no answer, so they are told only without such codes.
    if (answers.length > 0) return range(Math.min(...answers.map((a) => a.value)), Math.max(...answers.map((a) => a.value)));
    return c.low != null && c.high != null && missing(c).length === 0 ? `${L("A number,", "رقم،")} ${range(c.low, c.high)}` : L("A number", "رقم");
  };

  const axes = preparation.axes.filter((a) => byKey.get(a.key)?.origin?.type !== "score" || !(byKey.get(a.key)!.origin as { total: boolean }).total);
  const totals = preparation.axes.filter((a) => !axes.includes(a));
  const placed = new Set<string>();
  /** A short name such as Q7 or AGE says nothing to a reader. */
  const meaning = (c: DataColumn) => c.description?.trim() || (c.code || /\s/.test(c.name.trim()) ? c.name : L("[Meaning]", "[المعنى]"));
  const shortName = (c: DataColumn) => c.code ?? (/\s/.test(c.name.trim()) && !c.description?.trim() ? "" : c.name);

  /** Gives back the answers when all rows share them, so that they are told once and not in each row. */
  const put = (title: string, rows: DataColumn[], extra?: (c: DataColumn) => string, scale: [number, number] | null = null): string | null => {
    if (rows.length === 0) return null;
    const answers = rows.map((c) => values(c, scale));
    const shared = scale !== null && rows.length > 1 && new Set(answers).size === 1;
    const named = rows.some((c) => shortName(c));
    const noted = rows.some((c) => missing(c).length > 0);
    blocks.push({
      type: "table",
      own: true,
      title,
      headers: [L("No.", "م"), ...(named ? [L("Name in the file", "الاسم في الملف")] : []), L("Meaning", "المعنى"), ...(shared ? [] : [L("Answers and their numbers", "الإجابات وأرقامها")]), ...(extra ? [L("Direction", "اتجاه الفقرة")] : []), ...(noted ? [L("No answer", "بلا إجابة")] : [])],
      rows: rows.map((c, i) => [String(i + 1), ...(named ? [shortName(c) || L("The same as the meaning", "المعنى نفسه")] : []), meaning(c), ...(shared ? [] : [answers[i]]), ...(extra ? [extra(c)] : []), ...(noted ? [missing(c).map(ltr).join(comma)] : [])]),
    });
    return shared ? answers[0] : null;
  };

  for (const axis of axes) {
    const items = axis.items.flatMap((key) => byKey.get(root(key)) ?? []);
    items.forEach((c) => placed.add(c.key));
    const turned = axis.reversed.map(root);
    const shared = put(`${L("Axis", "محور")}: ${axis.name}`, items, turned.length > 0 ? (c) => (turned.includes(c.key) ? L("Reversed", "معكوسة") : L("As it is", "كما هي")) : undefined, [axis.min, axis.max]);
    if (shared) blocks.push({ type: "text", tone: "note", text: L(`Answers to every item: ${shared}.`, `الإجابات عن كل فقرة: ${shared}.`) });
    const share = ltr(`${Math.round(100 * axis.minAnswered)}%`);
    blocks.push({
      type: "text",
      tone: "note",
      text: L(
        `Score of the axis: the mean of its ${axis.items.length} items, ${range(axis.min, axis.max)}, for people who answered at least ${share} of them.${turned.length > 0 ? ` A reversed item counts as ${axis.min + axis.max} minus the answer.` : ""}`,
        `درجة المحور: متوسط فقراته وعددها ${axis.items.length}، ${range(axis.min, axis.max)}، لمن أجاب عن ${share} منها على الأقل.${turned.length > 0 ? ` والفقرة المعكوسة تُحسب ${ltr(axis.min + axis.max)} ناقص الإجابة.` : ""}`,
      ),
    });
  }
  for (const total of totals) {
    const names = total.items.flatMap((key) => preparation.axes.find((a) => a.key === key)?.name ?? []);
    blocks.push({ type: "text", tone: "note", text: L(`“${total.name}”: the mean of the scores of these axes, each with the same weight: ${names.join(comma)}.`, `«${total.name}»: متوسط درجات المحاور التالية، ولكل محور الوزن نفسه: ${names.join(comma)}.`) });
  }
  const others = columns.filter((c) => c.origin === null && !placed.has(c.key));
  const at = blocks.length;
  put(axes.length > 0 ? L("Columns outside the axes", "أعمدة خارج المحاور") : L("The columns of the file", "أعمدة الملف"), others);
  // The person's own details usually stand first in a questionnaire.
  if (at > 0) blocks.unshift(...blocks.splice(at));
  return { locale, title: L("Definitions of the variables", "تعريف متغيرات الدراسة"), paragraphs: [], tables: [], footnotes: [], blocks };
}
