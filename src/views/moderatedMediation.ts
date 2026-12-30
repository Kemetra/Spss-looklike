import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { midSentence } from "./effectWords";

/** Mediation whose strength changes with a moderator (conditional process analysis). */
type Pair = readonly [en: string, ar: string];

export const ROUTE_TABLES: Record<string, Pair> = {
  mediation_index: ["Does the indirect relationship change? (index of moderated mediation)", "هل تتغير العلاقة غير المباشرة؟ (مؤشر الوساطة المشروطة)"],
  indirect_change: ["Does the indirect relationship change? (at the highest value shown of the moderator minus at the lowest)", "هل تتغير العلاقة غير المباشرة؟ (عند أعلى قيمة معروضة للمتغير المعدِّل ناقص عند أقل قيمة معروضة)"],
  conditional_indirect: ["The indirect relationship at different values (conditional indirect effects)", "العلاقة غير المباشرة عند قيم مختلفة (الأثر غير المباشر المشروط)"],
};
/** Their rows are routes: from the factor through a mediator to the result. */
export const ROUTE_ROWS = ["mediation_index", "indirect_change"];

interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
}

const at = (t: ResultTable | undefined, row: number, col: string): number | null => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === col)] ?? null;
const clearOf = (low: number | null, high: number | null) => low !== null && high !== null && (low > 0 || high < 0);

export const isModeratedMediation = (result: DataAnalysisResult) => result.analysis === "mediation" && Boolean(result.model?.moderator);

/** The table that says whether each indirect relationship changes: its index, or its highest place against its lowest. */
export const changeTable = (result: DataAnalysisResult) => result.tables.find((t) => ROUTE_ROWS.includes(t.id));

export function describeRoutes(result: DataAnalysisResult, { locale, label, num, pText, ltr }: Tools) {
  const L = ([en, ar]: Pair) => (locale === "ar" ? ar : en);
  const quote = (n: string) => (locale === "ar" ? `«${n}»` : `“${n}”`);
  const done = { paragraphs: [] as string[], figures: [] as ReportFigure[], footnotes: [] as string[] };
  const { model } = result;
  if (!isModeratedMediation(result) || !model?.moderator) return done;
  const { paragraphs, figures, footnotes } = done;
  const say = (en: string, ar: string) => paragraphs.push(L([en, ar]));
  const w = model.moderator;
  const outcome = result.outcome ?? "";
  const arrows = model.moderates ?? [];
  const range = (t: ResultTable | undefined, i: number, low: string, high: string) => ltr(`[${num("b", at(t, i, low))},\u00a0${num("b", at(t, i, high))}]`);
  const changes = changeTable(result);
  const places = result.tables.filter((t) => t.id === "conditional_indirect");
  const grouped = places.some((t) => t.rows.some((r) => r.label.names.length > 0));
  const place = (t: ResultTable, i: number) => {
    const value = at(t, i, "w_value");
    return `${midSentence(t.rows[i].label, label(t.rows[i].label))}${value === null ? "" : ` (${num("b", value)})`}`;
  };

  if (result.notes.some((n) => n.code === "one_place")) {
    say(
      `Most people have the same value of ${quote(w)}, so its usual places in the table fall together. Both arrows of a route change here, and that can only be tested between two places, so these numbers do not say whether the indirect relationship changes.`,
      `معظم الأشخاص لهم نفس قيمة ${quote(w)}، لذلك تطابقت قيمه المعتادة في الجدول. وسهما المسار يتغيران هنا، ولا يُختبر ذلك إلا بين قيمتين، فهذه الأرقام لا تبين هل تتغير العلاقة غير المباشرة.`,
    );
  }
  let mixed = false;
  model.mediators.forEach((m, i) => {
    const [b, low, high] = ["b", "boot_low", "boot_high"].map((c) => at(changes, i, c));
    const changed = clearOf(low, high);
    if (b !== null) {
      const interval = range(changes, i, "boot_low", "boot_high");
      if (changed) {
        say(
          `The indirect relationship of ${quote(model.focal)} with ${quote(outcome)} through ${quote(m)} changes with ${quote(w)}: ${num("b", b)}, and its 95% interval ${interval} does not include zero.`,
          `العلاقة غير المباشرة بين ${quote(model.focal)} و${quote(outcome)} من خلال ${quote(m)} تتغير حسب ${quote(w)}: ${ltr(num("b", b))}، وفترة الثقة 95% ${interval} لا تشمل الصفر.`,
        );
      } else {
        say(
          `There is no sufficient evidence that the indirect relationship through ${quote(m)} changes with ${quote(w)}: ${num("b", b)}, and its 95% interval ${interval} includes zero. This does not prove that it stays the same.`,
          `لا توجد أدلة كافية على أن العلاقة غير المباشرة من خلال ${quote(m)} تتغير حسب ${quote(w)}: ${ltr(num("b", b))}، وفترة الثقة 95% ${interval} تشمل الصفر. وهذا لا يثبت أنها ثابتة.`,
        );
      }
    }
    const t = places[i];
    if (!t) return;
    const clear = t.rows.map((_, r) => clearOf(at(t, r, "boot_low"), at(t, r, "boot_high")));
    if (!changed && new Set(clear).size > 1) mixed = true;
    const each = t.rows.map((_, r) => `${place(t, r)}: ${ltr(num("b", at(t, r, "b")))} ${range(t, r, "boot_low", "boot_high")}`);
    say(`Through ${quote(m)}, by the value of ${quote(w)}: ${each.join("; ")}.`, `من خلال ${quote(m)} حسب قيمة ${quote(w)}: ${each.join("؛ ")}.`);
  });
  if (mixed) {
    say(
      "An interval without zero at one value and with zero at another does not show a change. Only the test of the change does.",
      "أن تكون فترة الثقة خالية من الصفر عند قيمة وشاملة له عند قيمة أخرى لا يعني أن العلاقة تتغير. اختبار التغير نفسه هو الذي يبين ذلك.",
    );
  }

  const direct = result.tables.find((t) => t.id === "effects");
  const conditional = result.tables.find((t) => t.id === "conditional");
  const [b, p] = [at(direct, 0, "b"), at(direct, 0, "p")];
  if (b !== null && p !== null) {
    say(
      p < 0.05 ? `Apart from this, ${quote(model.focal)} is related to ${quote(outcome)} directly (B = ${num("b", b)}, ${pText(p)}).` : `There is no sufficient evidence of a direct relationship (${pText(p)}).`,
      p < 0.05 ? `وبعيدًا عن ذلك، يرتبط ${quote(model.focal)} بـ${quote(outcome)} مباشرة (${ltr(`B = ${num("b", b)}`)}، ${pText(p)}).` : `لا توجد أدلة كافية على علاقة مباشرة (${pText(p)}).`,
    );
  }
  if (conditional) {
    const each = conditional.rows.map((_, r) => `${place(conditional, r)}: ${ltr(`B = ${num("b", at(conditional, r, "b"))}`)} (${pText(at(conditional, r, "p") ?? 1)})`);
    say(`The direct relationship by the value of ${quote(w)}: ${each.join("; ")}.`, `العلاقة المباشرة حسب قيمة ${quote(w)}: ${each.join("؛ ")}.`);
  }
  say(
    "The order of the columns is your assumption. Answers collected at one time cannot show which came first or what causes what.",
    "ترتيب الأعمدة افتراض منك. والإجابات التي جُمعت في وقت واحد لا تبين أيها حدث أولًا، ولا أيها السبب.",
  );

  // The rows of an equation: the constant, the factor, the mediators in the last one, and then the moderator and the products.
  const equations = result.tables.filter((t) => t.id === "coefficients");
  const last = model.mediators.length + 1;
  const kindOf = (from: number, to: number) => (from > 0 ? "last" : to === last ? "direct" : "first");
  const all = [...model.mediators.map((_, i) => [0, i + 1]), ...Array.from({ length: last }, (_, from) => [from, last])];
  // The place of the product inside its equation: the factor's before those of the mediators.
  const products = result.tables.find((t) => t.id === "interaction");
  const productAt = (from: number, to: number) => {
    const k = model.mediators.length;
    if (to !== last) return 3;
    return 1 + 1 + k + 1 + (from === 0 ? 0 : (arrows.includes("direct") ? 1 : 0) + from - 1);
  };
  const changing = all.filter(([from, to]) => arrows.includes(kindOf(from, to)));
  figures.push({
    type: "paths",
    caption: L([
      `Numbers on the arrows are B values. A dashed arrow: not enough evidence of a relationship. The thin arrows from ${quote(w)} show how much an arrow changes with one more point${grouped ? ", or between the two groups, and an arrow that changes has no single number" : ", and an arrow that changes is shown at its average"}.`,
      `الأرقام على الأسهم هي معاملات B. السهم المتقطع: لا توجد أدلة كافية على العلاقة. والأسهم الرفيعة من ${quote(w)} تبين مقدار تغير السهم ${grouped ? "مع كل نقطة إضافية أو بين المجموعتين، والسهم الذي يتغير ليس له رقم واحد" : "مع كل نقطة إضافية، والسهم الذي يتغير معروض عند المتوسط"}.`,
    ]),
    model: { focal: model.focal, mediators: model.mediators, outcome, serial: false, moderator: { name: w, arrows } },
    paths: all.map(([from, to]) => {
      const hidden = grouped && arrows.includes(kindOf(from, to));
      const t = equations[to - 1];
      return { from, to, text: hidden ? "" : num("b", at(t, from + 1, "b")), clear: hidden || (at(t, from + 1, "p") ?? 1) < 0.05 };
    }),
    changes: products ? changing.map(([from, to]) => ({ from, to, text: num("b", at(equations[to - 1], productAt(from, to), "b")), clear: (at(equations[to - 1], productAt(from, to), "p") ?? 1) < 0.05 })) : [],
  });

  if (!changes) return done;
  footnotes.push(
    changes.id === "indirect_change"
      ? L([
          `Both arrows of a route change with ${quote(w)}, so its indirect relationship does not rise in a straight line and has no single index. Its value at the highest place of ${quote(w)} in the table is compared with the one at the lowest instead.`,
          `سهما المسار يتغيران حسب ${quote(w)}، لذلك لا تتغير العلاقة غير المباشرة في خط مستقيم وليس لها مؤشر واحد. وبدلًا منه قورنت قيمتها عند أعلى قيمة لـ${quote(w)} في الجدول بقيمتها عند أقل قيمة له.`,
        ])
      : grouped
        ? L(["The index is the indirect relationship in the second group minus the one in the first.", "المؤشر هو العلاقة غير المباشرة في المجموعة الثانية ناقص العلاقة في المجموعة الأولى."])
        : L([`The index is how much the indirect relationship changes with one more point of ${quote(w)}.`, `المؤشر هو مقدار تغير العلاقة غير المباشرة مع كل نقطة إضافية في ${quote(w)}.`]),
  );
  return done;
}
