import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { midSentence } from "./effectWords";

/** Axes that change the strength of an arrow in a PLS-SEM model: the test, the slopes and their lines. */
type Pair = readonly [en: string, ar: string];

export const MODERATED_TABLES: Record<string, Pair> = {
  pls_moderation: ["What changes the strength of an arrow (interaction)", "ما يغيّر قوة العلاقة (التفاعل)"],
  pls_slopes: ["The strength of the arrow at different values (simple slopes)", "قوة العلاقة عند قيم مختلفة (Simple slopes)"],
};
/** Folded on the screen. */
export const MODERATED_MORE: Record<string, Pair> = { pls_moderation_boot: ["Interaction: bootstrap in full", "التفاعل: تفاصيل إعادة المعاينة"] };
export const MODERATED_DRAWN_ONLY = ["pls_slope_lines"];
export const MODERATED_WORDS: Record<string, Pair> = { f2_product: ["f² of the interaction", "حجم أثر التفاعل f²"] };
export const MODERATED_NOTES: Record<string, () => Pair> = {
  predict_moderated: () => [
    "How well the model predicts new people is not shown, because this version does not calculate it for a model with a moderator.",
    "لا تظهر قدرة النموذج على توقع أشخاص جدد، لأن هذه النسخة لا تحسبها لنموذج فيه متغير معدِّل.",
  ],
};
/** Kenny (2018): interactions are usually small, so Cohen's guides would call nearly all of them nothing. */
export const PRODUCT_GUIDE: Pair = ["Kenny: 0.005 small, 0.01 medium, 0.025 large", "كيني: 0.005 صغير، 0.01 متوسط، 0.025 كبير"];

interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
}

/** "Support × Ease → Loyalty". The marks keep its order where the names are in the other language. */
export function productName([from, by, to]: string[], locale: "ar" | "en"): string {
  return locale === "ar" ? `\u200f${by} × ${from} \u200f←\u200f ${to}` : `\u200e${by} × ${from} \u200e→\u200e ${to}`;
}

const at = (t: ResultTable, row: number, col: string): number | null => t.rows[row]?.cells[t.columns.findIndex((c) => c.key === col)] ?? null;

export function describeModerated(result: DataAnalysisResult, { locale, label, num, pText }: Tools) {
  const L = ([en, ar]: Pair) => (locale === "ar" ? ar : en);
  const quote = (n: string) => (locale === "ar" ? `«${n}»` : `“${n}”`);
  const done = { paragraphs: [] as string[], figures: [] as ReportFigure[], footnotes: [] as string[] };
  const { paragraphs, figures, footnotes } = done;
  const tests = result.tables.find((t) => t.id === "pls_moderation");
  if (!tests) return done;
  const about = (id: string, key: string) => result.tables.find((t) => t.id === id && t.subject?.key === key);

  tests.rows.forEach((row, i) => {
    const [from, by, to] = row.label.names;
    const [b, p] = [at(tests, i, "b"), at(tests, i, "p")];
    if (b === null || p === null) return;
    const slopes = about("pls_slopes", row.label.key);
    // An arrow below zero can become weaker while its number rises, so the words follow the slopes.
    const values = slopes?.rows.map((_, n) => at(slopes, n, "b") ?? 0) ?? [];
    if (p < 0.05) {
      paragraphs.push(
        L([
          `The relationship of ${quote(from)} with ${quote(to)} changes with ${quote(by)} (${num("b", b)}, ${pText(p)}): its coefficient ${b > 0 ? "rises" : "falls"} as ${quote(by)} rises.`,
          `علاقة ${quote(from)} بـ${quote(to)} تتغير حسب ${quote(by)} (${num("b", b)}، ${pText(p)}): كلما ارتفع ${quote(by)} ${b > 0 ? "زاد" : "قلّ"} معامل العلاقة.`,
        ]),
      );
      if (slopes && values.length > 1) {
        const each = slopes.rows.map((r, n) => `${midSentence(r.label, label(r.label))}: ${num("b", values[n])}`);
        paragraphs.push(L([`Its strength by the value of ${quote(by)}: ${each.join("; ")}.`, `قوة العلاقة حسب قيمة ${quote(by)}: ${each.join("؛ ")}.`]));
      }
    } else {
      paragraphs.push(
        L([
          `There is no sufficient evidence that ${quote(by)} changes the relationship of ${quote(from)} with ${quote(to)} (${pText(p)}). This does not prove that it does not.`,
          `لا توجد أدلة كافية على أن ${quote(by)} يغيّر علاقة ${quote(from)} بـ${quote(to)} (${pText(p)}). وهذا لا يثبت أنه لا يغيّرها.`,
        ]),
      );
    }
    const lines = about("pls_slope_lines", row.label.key);
    if (lines && lines.rows.length > 1) {
      const point = (n: number, end: string): [number, number] => [at(lines, n, `x_${end}`) ?? 0, at(lines, n, `y_${end}`) ?? 0];
      figures.push({
        type: "lines",
        caption: L([
          "Both axes are in standard deviations from the average, with the other axes at their averages.",
          "المحوران بوحدة الانحراف المعياري عن المتوسط، مع بقاء المحاور الأخرى عند متوسطاتها.",
        ]),
        x: from,
        y: to,
        ordered: lines.rows.every((r) => r.label.names.length === 0),
        lines: lines.rows.map((r, n) => ({ name: `${by}: ${label(r.label)}`, from: point(n, "low"), to: point(n, "high") })),
      });
    }
  });

  footnotes.push(
    L([
      "The moderator was tested in two steps (the two-stage approach): first the model with its arrows alone, then a regression on the scores with the product of the two standardised scores. The product is not standardised again, so its coefficient is how much the relationship changes for one standard deviation of the moderator. Every sample of the intervals repeats both steps.",
      "اختُبر المتغير المعدِّل على مرحلتين (Two-stage approach): الأولى النموذج بأسهمه فقط، والثانية انحدار على الدرجات مع إضافة حاصل ضرب الدرجتين المعياريتين. ولا يُحوَّل حاصل الضرب إلى درجة معيارية مرة أخرى، فمعامله هو مقدار تغير العلاقة عند زيادة المعدِّل انحرافًا معياريًا واحدًا. وكل عينة من عينات فترات الثقة تعيد المرحلتين.",
    ]),
    L([
      "A changed arrow, and every indirect or total effect through it, is shown at the average of the moderator. In the same way, the moderator's own arrow to the result holds at the average of the other axis. The fit measures and the reliability are those of the first step.",
      "السهم الذي يتغير، وكل أثر غير مباشر أو كلي يمر به، معروض عند متوسط المتغير المعدِّل. وبالمثل، سهم المتغير المعدِّل نفسه إلى النتيجة معروض عند متوسط المحور الآخر. ومؤشرات المطابقة والثبات من المرحلة الأولى.",
    ]),
  );
  if (result.tables.some((t) => t.id === "pls_slopes" && t.rows.some((r) => r.label.names.length > 0))) {
    footnotes.push(
      L([
        "A moderator with two answers has no average person, so the strength at each answer says more than the arrow alone.",
        "المتغير المعدِّل الذي له إجابتان ليس له شخص متوسط، لذلك توضح قوة العلاقة عند كل إجابة أكثر مما يوضحه معامل السهم وحده.",
      ]),
    );
  }
  if (result.notes.some((n) => n.code === "moderator_end")) {
    footnotes.push(
      L([
        "One standard deviation from the mean lies outside the values that people have, so the lowest or highest value of a person stands there.",
        "تقع قيمة الانحراف المعياري الواحد خارج القيم الموجودة عند الناس، لذلك استُخدمت بدلًا منها أقل أو أعلى قيمة موجودة.",
      ]),
    );
  }
  return done;
}
