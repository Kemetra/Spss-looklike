import { chanceIn, isClear } from "./chosenSettings";
import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { OTHERS } from "./factorWords";

/** Words and sentences for two questions about a PLS-SEM model: what matters most, and whether two groups share it. */
type Pair = readonly [en: string, ar: string];

export const PLS_MORE_TABLES: Record<string, Pair> = {
  pls_importance: ["Importance and level (importance-performance map)", "الأهمية والمستوى (خريطة الأهمية والأداء)"],
  pls_group_sizes: ["The two groups", "المجموعتان"],
  pls_invariance: ["Do the axes mean the same in both groups? (measurement invariance)", "هل للمحاور نفس المعنى في المجموعتين؟ (تكافؤ القياس)"],
  pls_group_paths: ["Relationships in each group", "العلاقات في كل مجموعة"],
};

export const PLS_MORE_WORDS: Record<string, Pair> = {
  importance: ["Importance (total effect)", "الأهمية (الأثر الكلي)"],
  importance_std: ["Importance, standardised", "الأهمية بالقيم المعيارية"],
  weight_100: ["Share in the score of its axis", "نصيبها في درجة المحور"],
  performance: ["Level out of 100", "المستوى من 100"],
  same_weights: ["Agreement of the axis (1 = the same)", "تطابق المحور (1 = متطابق)"],
  limit: ["Lowest agreement expected by chance (5%)", "أقل تطابق متوقع بالصدفة (5%)"],
  same_p: ["Sig. of the agreement", "القيمة الاحتمالية للتطابق"],
  mean_gap: ["Difference in averages (standardised)", "فرق المتوسطين (معياري)"],
  mean_p: ["Sig. of the averages", "القيمة الاحتمالية للمتوسطين"],
  spread_p: ["Sig. of the spread", "القيمة الاحتمالية للتشتت"],
};

export const PLS_MORE_NOTES: Record<string, (names: string) => Pair> = {
  seen_range: (x) => [
    `The level out of 100 uses the lowest and highest answers that people gave for: ${x}. If the question allows lower or higher ones, write them beside the axis.`,
    `المستوى من 100 محسوب من أقل وأعلى إجابة ظهرت في: ${x}. إذا كان السؤال يسمح بإجابات أقل أو أعلى، فاكتبها عند المحور.`,
  ],
  negative_weight: (x) => [
    `The level and importance of ${x} are not shown, because one of its items goes against the axis.`,
    `لا يظهر مستوى ${x} ولا أهميته، لأن إحدى فقراته تسير عكس المحور.`,
  ],
  small_model_group: (x) => [
    `This group is small for the model, so a real difference may go unnoticed: ${x}.`,
    `عدد هذه المجموعة قليل بالنسبة إلى النموذج، فقد لا يظهر فرق موجود فعلًا: ${x}.`,
  ],
};

interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
}

const cell = (t: ResultTable | undefined, row: number, col: string): number | null => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === col)] ?? null;
/** More sentences than this about single relationships would bury the others. */
const MOST = 8;
const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

export function describePlsMore(result: DataAnalysisResult, { locale, label, num, pText, ltr }: Tools) {
  const paragraphs: string[] = [];
  const figures: ReportFigure[] = [];
  const footnotes: string[] = [];
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const say = (en: string, ar: string) => paragraphs.push(L([en, ar]));
  const quote = (n: string) => L([`“${n}”`, `«${n}»`]);
  const list = (names: string[]) => names.map(quote).join(L([", ", "، "]));
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const totals = find("pls_total");

  const maps = result.tables.filter((t) => t.id === "pls_importance" && t.subject);
  for (const t of maps) {
    const key = t.subject!.key;
    const target = label(t.subject!);
    const points = t.rows.flatMap((r, i) => {
      const [importance, performance] = [cell(t, i, "importance"), cell(t, i, "performance")];
      if (r.label.key === key || importance === null || performance === null) return [];
      const at = totals?.rows.findIndex((x) => x.label.key === `${r.label.key}|${key}`) ?? -1;
      const clear = isClear(result, cell(totals, at, "boot_low") ?? 0, cell(totals, at, "boot_high") ?? 0, chanceIn(result, "pls_total_boot", `${r.label.key}|${key}`));
      return [{ name: label(r.label), importance, performance, clear }];
    });
    if (points.length === 0) continue;
    const strong = points.filter((p) => p.clear && p.importance > 0).sort((a, b) => b.importance - a.importance);
    const step = (v: number) => num("performance", 10 * v);
    if (strong.length > 0) {
      const [first] = strong;
      say(
        `In this model, 10 more points out of 100 in ${quote(first.name)} go with ${step(first.importance)} more in ${quote(target)}${points.length > 1 ? ", the most of all axes" : ""}.`,
        `في هذا النموذج، كل زيادة قدرها 10 نقاط من 100 في ${quote(first.name)} تقابلها زيادة قدرها ${step(first.importance)} في ${quote(target)}${points.length > 1 ? "، وهي الأعلى بين المحاور" : ""}.`,
      );
    } else {
      say(
        `There is no sufficient evidence that raising any axis goes with more ${quote(target)}.`,
        `لا توجد أدلة كافية على أن رفع أي محور تقابله زيادة في ${quote(target)}.`,
      );
    }
    if (points.length < 2) continue;
    const middle = { importance: average(points.map((p) => p.importance)), performance: average(points.map((p) => p.performance)) };
    const room = strong.filter((p) => p.importance > middle.importance && p.performance < middle.performance);
    if (room.length > 0) {
      say(
        `If a higher ${quote(target)} is wanted, there is most room in: ${list(room.map((p) => p.name))}. Importance is above the average of the axes and the level is below it.`,
        `إذا كان المطلوب زيادة ${quote(target)}، فأكبر مجال لذلك في: ${list(room.map((p) => p.name))}. الأهمية أعلى من متوسط المحاور، والمستوى أقل من متوسطها.`,
      );
    } else if (strong.length > 0) {
      say(
        `No axis combines above-average importance for ${quote(target)} with a below-average level.`,
        `لا يوجد محور يجمع بين أهمية أعلى من المتوسط بالنسبة إلى ${quote(target)} ومستوى أقل من المتوسط.`,
      );
    }
    figures.push({
      type: "priorities",
      caption: L([
        `What matters most for ${quote(target)}. The dashed lines are the averages of the axes, and the shaded corner is where there is most room to raise it: important, and still low. A hollow point: not enough evidence of a relationship.`,
        `ما الأهم بالنسبة إلى ${quote(target)}. الخطوط المتقطعة هي متوسطات المحاور، والركن المظلل فيه أكبر مجال لزيادته: أهمية عالية ومستوى ما زال منخفضًا. النقطة المفرغة: لا توجد أدلة كافية على العلاقة.`,
      ]),
      x: L(["Importance (total effect)", "الأهمية (الأثر الكلي)"]),
      y: L(["Level out of 100", "المستوى من 100"]),
      middle,
      points,
    });
  }
  if (maps.length > 0) {
    footnotes.push(
      L([
        "Importance and level: importance-performance map analysis on scores from 0 to 100. Importance is the unstandardised total effect: how many points the result moves with one point of the axis. Each score weighs its items with their unstandardised weights.",
        "الأهمية والمستوى: تحليل خريطة الأهمية والأداء (IPMA) على درجات من 0 إلى 100. الأهمية هي الأثر الكلي غير المعياري، أي عدد النقاط التي تتغيرها النتيجة مع كل نقطة في المحور. ودرجة كل محور محسوبة من فقراته بأوزانها غير المعيارية.",
      ]),
    );
  }

  const paths = find("pls_group_paths");
  const same = find("pls_invariance");
  if (paths && same) {
    const [a, b] = paths.columns.map(label);
    const different = same.rows.filter((_, i) => (cell(same, i, "same_p") ?? 1) < 0.05).map((r) => label(r.label));
    if (different.length > 0) {
      say(
        `The items of these axes do not carry the same weight in ${quote(a)} and ${quote(b)}: ${list(different)}. The axis may mean something else in each group, so do not rely on comparing its relationships.`,
        `فقرات هذه المحاور لا تأخذ نفس الأوزان في ${quote(a)} و${quote(b)}: ${list(different)}. قد يكون للمحور معنى مختلف في كل مجموعة، فلا تعتمد على مقارنة علاقاته.`,
      );
    } else {
      say(
        `No axis shows clear evidence of being made up differently in ${quote(a)} and ${quote(b)}, so their relationships can be compared.`,
        `لا توجد أدلة كافية على أن أي محور يتكون بشكل مختلف في ${quote(a)} و${quote(b)}، لذلك يمكن مقارنة العلاقات.`,
      );
    }
    const arrow = L([" \u200e→\u200e ", " \u200f←\u200f "]);
    const found = paths.rows.flatMap((r, i) => {
      const p = cell(paths, i, "p_holm");
      return p !== null && p < 0.05 ? [{ route: L(["\u200e", "\u200f"]) + r.label.names.join(arrow), one: paths.rows[i].cells[0], two: paths.rows[i].cells[1], p }] : [];
    });
    found.slice(0, MOST).forEach((f) =>
      say(
        `This relationship differs between the groups: ${f.route}. It is ${num("b", f.one)} in ${quote(a)} and ${num("b", f.two)} in ${quote(b)} (${pText(f.p)}).`,
        `علاقة تختلف بين المجموعتين: ${f.route}. قيمتها ${num("b", f.one)} في ${quote(a)} و${num("b", f.two)} في ${quote(b)} (${pText(f.p)}).`,
      ),
    );
    if (found.length > MOST) say(...OTHERS);
    if (found.length === 0) {
      say(
        "There is no sufficient evidence that any relationship differs between the two groups. This does not prove that they are the same.",
        "لا توجد أدلة كافية على اختلاف أي علاقة بين المجموعتين. وهذا لا يثبت أنهما متساويتان.",
      );
    }
    const noted = (code: string) => result.notes.find((n) => n.code === code)?.detail.key;
    const [times, lost] = [noted("permutations"), noted("permutations_dropped")];
    footnotes.push(
      L([
        `Comparison of the groups: permutation test. People changed groups at random ${times} times, and p is the share of times that gave a difference at least this large. Sig. (Holm) allows for testing several relationships, and the sentences above use it.`,
        `مقارنة المجموعتين باختبار التباديل (Permutation test): تبادل الناس المجموعتين عشوائيًا ${ltr(times ?? "")} مرة، والقيمة الاحتمالية هي نسبة المرات التي أعطت فرقًا بهذا الحجم أو أكبر. قيمة هولم تراعي اختبار عدة علاقات معًا، وعليها تعتمد الجمل السابقة.`,
      ]),
      L([
        "Sameness of the axes: the three steps of MICOM. Here each item is first standardised inside its own group, so that a difference in averages is not mistaken for a difference in meaning. Agreement may therefore differ slightly from other programs.",
        "تطابق المحاور بخطوات MICOM الثلاث. تُحوَّل كل فقرة هنا إلى درجات معيارية داخل مجموعتها أولًا، حتى لا يُفهم فرق المتوسطات على أنه فرق في المعنى. لذلك قد تختلف قيمة التطابق قليلًا عن البرامج الأخرى.",
      ]),
    );
    if (lost) footnotes.push(L([`${lost} of these times could not be calculated and were left out.`, `تعذر حساب ${ltr(lost)} من هذه المرات فتم استبعادها.`]));
  }
  return { paragraphs, figures, footnotes };
}
