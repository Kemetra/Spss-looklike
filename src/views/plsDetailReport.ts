import type { DataAnalysisResult, ReportFigure, ReportTable, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { outerModel } from "./axesOfAxes";
import { MODERATED_DRAWN_ONLY, MODERATED_MORE } from "./plsModeratedReport";
import { byNewRules } from "./engineRules";
import { PREDICT_MORE, PREDICT_WORDS, predictHeading } from "./plsPredictReport";
import { REST_CURVE } from "./semReport";
import { PRINTOUT_TABLES, isPrintedPair } from "./plsPrintout";

/** What stands behind a PLS-SEM model: fit, power, the bootstrap in full, squares of the lists, and their drawings. */
type Pair = readonly [en: string, ar: string];

const FIT: Record<string, Pair> = { pls_fit: ["How well the model fits (SRMR and others)", "مطابقة النموذج للبيانات (SRMR وغيره)"] };
/** For the reader who asks for more: folded on the screen, left out of Word, PDF and the chapter. */
const MORE: Record<string, Pair> = {
  pls_paths_boot: ["Direct relationships: bootstrap in full", "العلاقات المباشرة: تفاصيل إعادة المعاينة"],
  pls_indirect_boot: ["Indirect relationships: bootstrap in full", "العلاقات غير المباشرة: تفاصيل إعادة المعاينة"],
  pls_item_weights: ["Weights of the items (outer weights)", "أوزان الفقرات (Outer weights)"],
  pls_quality_boot: ["Reliability and AVE: bootstrap", "الثبات والصدق التقاربي: إعادة المعاينة"],
  pls_r2_boot: ["R²: bootstrap", "معامل التحديد R²: إعادة المعاينة"],
  pls_f2_boot: ["Effect size f²: bootstrap", "حجم الأثر f²: إعادة المعاينة"],
  pls_fit_factors: ["Fit, if the axes were common factors", "المطابقة لو كانت المحاور عوامل مشتركة"],
  pls_power: ["Was the sample enough? (inverse square root method)", "هل كانت العينة كافية؟ (طريقة الجذر التربيعي العكسي)"],
  pls_least: ["The smallest relationship that this sample can show", "أصغر علاقة تستطيع هذه العينة إظهارها"],
  pls_items_seen: ["Answers to each item", "وصف إجابات كل فقرة"],
  ...PREDICT_MORE,
  ...MODERATED_MORE,
};
export const PLS_DETAIL_TABLES: Record<string, Pair> = { ...FIT, ...MORE, ...PRINTOUT_TABLES };
export const isDetail = (id: string) => id in MORE;
/** Points of a drawing, never shown as a table. */
export const PLS_DRAWN_ONLY = ["pls_spread", ...MODERATED_DRAWN_ONLY];

export const PLS_DETAIL_WORDS: Record<string, Pair> = {
  saturated: ["Saturated model", "النموذج المشبع (Saturated)"],
  estimated: ["Estimated model", "النموذج المقدَّر (Estimated)"],
  saturated_factors: ["Saturated model, axes as common factors", "النموذج المشبع، والمحاور عوامل مشتركة"],
  estimated_factors: ["Estimated model, axes as common factors", "النموذج المقدَّر، والمحاور عوامل مشتركة"],
  d_uls: ["d_ULS", "d_ULS"],
  d_g: ["d_G", "d_G"],
  high_95: ["95% of the samples are below", "95% من العينات أقل من"],
  high_99: ["99% of the samples are below", "99% من العينات أقل من"],
  sd_n: ["Standard deviation", "الانحراف المعياري"],
  cvm: ["Cramér-von Mises", "اختبار Cramér-von Mises"],
  cvm_p: ["p of that test", "القيمة الاحتمالية للاختبار"],
  boot_mean: ["Mean of the samples", "متوسط العينات"],
  bias: ["Bias", "التحيز (Bias)"],
  bc_low: ["95% bias-corrected CI, Lower", "فترة الثقة المصححة 95%: من"],
  bc_high: ["95% bias-corrected CI, Upper", "فترة الثقة المصححة 95%: إلى"],
  power_05: ["Power %: 5% level", "القوة الإحصائية %: مستوى 5%"],
  power_01: ["Power %: 1% level", "القوة الإحصائية %: مستوى 1%"],
  need_05_80: ["People needed: 5% level, power 80%", "العدد المطلوب: مستوى 5% وقوة 80%"],
  need_01_80: ["People needed: 1% level, power 80%", "العدد المطلوب: مستوى 1% وقوة 80%"],
  need_05_90: ["People needed: 5% level, power 90%", "العدد المطلوب: مستوى 5% وقوة 90%"],
  need_01_90: ["People needed: 1% level, power 90%", "العدد المطلوب: مستوى 1% وقوة 90%"],
  least_05_80: ["5% level, power 80%", "مستوى 5% وقوة 80%"],
  least_01_80: ["1% level, power 80%", "مستوى 1% وقوة 80%"],
  least_05_90: ["5% level, power 90%", "مستوى 5% وقوة 90%"],
  least_01_90: ["1% level, power 90%", "مستوى 1% وقوة 90%"],
  smallest_path: ["Path coefficient", "معامل المسار"],
  ...PREDICT_WORDS,
};
export const PLS_DETAIL_ONE_DECIMAL = ["power_05", "power_01"];
export const PLS_DETAIL_COUNTS = ["need_05_80", "need_01_80", "need_05_90", "need_01_90"];

/** Numbers of the bootstrap keep three decimals, so that an interval from 0.00012 to 0.114 does not look like two kinds of number. */
export const plsDetailFormat = (table: string, column: string) =>
  (/^pls_.+_boot$/.test(table) && /^(b|boot_.+|bc_.+|high_.+)$/.test(column)) || (/_seen$/.test(table) && column !== "cvm_p") || (/^pls_(predict|cvpat)/.test(table) && !["t", "p", "cvm_p"].includes(column)) ? "bias" : /^pls_(item_)?importance$/.test(table) && column.startsWith("importance") ? "b" : column;

/** The same column key means something else in these tables. */
export function plsDetailHeading(table: string, column: string): Pair | undefined {
  if (column === "kurtosis" && /^(pls|sem)_.+_seen$/.test(table)) return ["Kurtosis", "التفرطح"];
  const predicted = predictHeading(table, column);
  if (predicted) return predicted;
  if (column !== "b") return undefined;
  if (table === "pls_loadings_boot") return ["Loading", "التشبع"];
  if (table === "pls_weights_boot") return ["Weight", "الوزن"];
  if (table === "pls_fit_boot") return ["The data", "البيانات"];
  if (/^pls_(item_)?vif_boot$/.test(table)) return ["VIF", "VIF"];
  if (table === "pls_joined_boot") return ["Correlation", "الارتباط"];
  if (isPrintedPair(table)) return ["HTMT", "HTMT"];
  if (table === "pls_paths_boot" || table === "pls_power") return ["Path coefficient", "معامل المسار"];
  if (table === "pls_r2_boot") return ["R²", "معامل التحديد R²"];
  if (table === "pls_f2_boot") return ["f²", "حجم الأثر f²"];
  if (table === "pls_quality_boot") return ["Value", "القيمة"];
  return undefined;
}

interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  format: (key: string, v: number | null) => string;
  ltr: (s: string) => string;
  /** The drawing of the model without its items, which the whole model is built on. */
  model: Extract<ReportFigure, { type: "structure" }> | undefined;
}

/** More items than this cannot be read in one drawing. */
const MOST_ITEMS = 45;
/** And more arrows than this give too many small drawings. */
const MOST_SPREADS = 12;

const reader = (t: ResultTable | undefined) => {
  const places = new Map(t?.columns.map((c, i) => [c.key, i]));
  return (row: number, col: string): number | null => t?.rows[row]?.cells[places.get(col) ?? -1] ?? null;
};

/** Pairs as a square: a row and a column for each axis. */
function square(t: ResultTable, col: string, both: boolean, { label, format }: Tools): Pick<ReportTable, "headers" | "rows" | "numbers"> | null {
  const at = reader(t);
  const names = new Map<string, string>();
  const [first, second] = [new Set<string>(), new Set<string>()];
  const values = new Map<string, number | null>();
  for (const [i, { label: l }] of t.rows.entries()) {
    const keys = l.key.split("|");
    if (keys.length !== 2 || l.names.length !== 2) return null;
    keys.forEach((k, j) => names.set(k, label({ key: k, names: [l.names[j]] })));
    first.add(keys[0]);
    second.add(keys[1]);
    values.set(keys.join("|"), at(i, col));
    if (both) values.set([...keys].reverse().join("|"), at(i, col));
  }
  const all = [...new Set([...first, ...second])].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  // Each pair once, below the diagonal, as theses print it.
  const [down, across] = both ? [all.slice(1), all.slice(0, -1)] : [all.filter((k) => first.has(k)), all.filter((k) => second.has(k))];
  const numbers = down.map((r) => across.map((c) => (both && all.indexOf(c) >= all.indexOf(r) ? null : (values.get(`${r}|${c}`) ?? null))));
  return { headers: ["", ...across.map((k) => names.get(k)!)], rows: down.map((k, i) => [names.get(k)!, ...numbers[i].map((v) => format(col, v))]), numbers };
}

/** Squares and drawings beside the tables that R made. `id` finds the place of each in the report. */
export function describePlsDetail(result: DataAnalysisResult, tools: Tools) {
  const { locale, label, format, ltr, model } = tools;
  const L = ([en, ar]: Pair) => (locale === "ar" ? ar : en);
  const find = (id: string) => result.tables.find((t) => t.id === id);
  /** From one name to the next, also where the names are in the other language. */
  const route = (names: string[]) => L(["\u200e", "\u200f"]) + names.join(L([" \u200e→\u200e ", " \u200f←\u200f "]));
  const tables: ({ id: string } & ReportTable)[] = [];
  const figures: { id: string; figure: ReportFigure }[] = [];
  const footnotes: string[] = [];
  const notes: string[] = [];
  const done = { tables, figures, footnotes, notes };
  const { structure } = result;
  if ((result.analysis !== "pls" && result.analysis !== "sem") || !structure) return done;
  const note = (en: string, ar: string) => notes.push(L([en, ar]));

  const paths = find("pls_paths");
  const of = reader(paths);
  if (paths && new Set(paths.rows.map((r) => r.label.key.split("|")[1])).size > 1) {
    const shape = square(paths, "b", false, tools);
    if (shape) tables.push({ id: "paths_square", title: L(["Direct relationships: from the row to the column", "العلاقات المباشرة: من الصف إلى العمود"]), ...shape });
  }
  const htmt = find("htmt");
  const shape = htmt && htmt.rows.length > 1 ? square(htmt, "htmt", true, tools) : null;
  if (shape) tables.push({ id: "htmt_square", title: L(["HTMT: every pair of axes", "مؤشر HTMT لكل محورين"]), ...shape });
  const htmt2 = find("htmt2");
  const second = htmt2 && htmt2.rows.length > 1 ? square(htmt2, "htmt2", true, tools) : null;
  if (second) tables.push({ id: "htmt2_square", title: L(["HTMT2: every pair of axes", "مؤشر HTMT2 لكل محورين"]), ...second });

  const strength = new Map<string, number | null>();
  for (const t of result.tables) {
    const column = { pls_loadings: "loading", pls_weights: "weight_b", sem_loadings: "beta", sem_parts: "beta" }[t.id];
    if (!column) continue;
    const at = reader(t);
    t.rows.forEach((r, i) => strength.set(`${t.subject?.key}/${r.label.names[0]}`, at(i, column)));
  }
  const outer = outerModel(structure);
  const count = outer.constructs.reduce((n, c) => n + c.items.length, 0);
  if (model && count <= MOST_ITEMS && strength.size > 0) {
    figures.push({
      id: "whole_model",
      figure: {
        ...model,
        caption: [L([
          "Beside each item is its loading on its axis (its weight, where the items make up the axis). Numbers on the arrows between the axes are path coefficients, and R² is the share explained. A dashed arrow: not enough evidence of a relationship.",
          "بجانب كل فقرة تشبعها على محورها (أو وزنها إذا كانت الفقرات تكوّن المحور). الأرقام على الأسهم بين المحاور هي معاملات المسار، و‎R²‎ هو معامل التحديد. السهم المتقطع: لا توجد أدلة كافية على العلاقة.",
        ]), ...(model.rests?.length ? [L(REST_CURVE)] : [])].join(" "),
        items: outer.constructs.map((c, i) => ({
          makes: c.formative,
          list: c.items.map((name) => ({ name, text: format("loading", strength.get(`${outer.keys[i]}/${name}`) ?? null) })),
        })),
      },
    });
  }

  // The rest reads tables that only PLS-SEM has.
  if (paths && paths.rows.length > 1 && paths.columns.some((c) => c.key === "boot_low")) {
    figures.push({
      id: "paths_forest",
      figure: {
        type: "forest",
        caption: L(["Path coefficients with their 95% intervals.", "معاملات المسار مع فترات الثقة 95%."]),
        x: L(["Path coefficient", "معامل المسار"]),
        none: 0,
        rows: paths.rows.flatMap((r, i) => {
          const [value, low, high, p] = ["b", "boot_low", "boot_high", "p"].map((c) => of(i, c));
          return value === null ? [] : [{ name: route(r.label.names), value, low, high, text: `${format("b", value)}${low === null || high === null ? "" : ` [${format("b", low)}, ${format("b", high)}]`}`, clear: p !== null && p < 0.05 }];
        }),
      },
    });
  }

  const bars = (id: string, t: ResultTable | undefined, col: string, x: Pair, guides: { value: number; name: Pair }[], low: number, caption: Pair) => {
    const at = reader(t);
    const rows = t?.rows.flatMap((r, i) => {
      const value = at(i, col);
      return value === null ? [] : [{ name: r.label.names.length > 1 ? route(r.label.names) : label(r.label), value, text: format(col, value), low: value < low }];
    });
    if (rows && rows.length > 1) figures.push({ id, figure: { type: "levels", caption: L(caption), x: L(x), guides: guides.map((g) => ({ value: g.value, name: L(g.name) })), rows } });
  };
  const guide = (v: string): { value: number; name: Pair } => ({ value: Number(v), name: [`usual guide ${v}`, `الحد المعتاد ${v}`] });
  bars("rho_c_bars", find("pls_quality"), "rho_c", ["Composite reliability (rho_C)", "الثبات المركب (rho_C)"], [guide("0.70")], 0.7, [
    "Bars that reach the dashed line meet the usual guide.",
    "الأعمدة التي تصل إلى الخط المتقطع تحقق الحد المعتاد.",
  ]);
  bars("ave_bars", find("pls_quality"), "ave", ["AVE", "متوسط التباين المستخلص (AVE)"], [guide("0.50")], 0.5, [
    "Bars that reach the dashed line meet the usual guide: the axis shares at least half of what its items measure.",
    "الأعمدة التي تصل إلى الخط المتقطع تحقق الحد المعتاد: يشترك المحور في نصف ما تقيسه فقراته على الأقل.",
  ]);
  bars("r2_bars", find("pls_r2"), "r2", ["R²: share explained", "معامل التحديد R²"], [], 0, [
    "The longer the bar, the more the model explains of that axis.",
    "كلما طال العمود، زاد ما يفسره النموذج من هذا المحور.",
  ]);
  bars(
    "f2_bars",
    paths,
    "f2",
    ["Effect size f²", "حجم الأثر f²"],
    [
      { value: 0.02, name: ["0.02 small", "0.02 صغير"] },
      { value: 0.15, name: ["0.15 medium", "0.15 متوسط"] },
      { value: 0.35, name: ["0.35 large", "0.35 كبير"] },
    ],
    0.02,
    ["How much of the result is lost when the arrow is taken out. The dashed lines are Cohen's guides.", "مقدار ما ينقص من تفسير النتيجة عند حذف السهم. الخطوط المتقطعة هي حدود كوهين الإرشادية."],
  );

  const spread = find("pls_spread");
  if (spread && spread.rows.length > 0) {
    const at = reader(spread);
    const steps = spread.columns.filter((c) => c.key.startsWith("bar")).map((c) => c.key);
    const arrows = spread.rows.slice(0, MOST_SPREADS).flatMap((r, i) => {
      const [start, step] = [at(i, "start"), at(i, "step")];
      const value = of(paths?.rows.findIndex((p) => p.label.key === r.label.key) ?? -1, "b");
      if (start === null || step === null || value === null) return [];
      return [{ name: route(r.label.names), value, text: format("b", value), start, step, bars: steps.map((s) => at(i, s) ?? 0) }];
    });
    if (arrows.length > 0) {
      figures.push({
        id: "spread",
        figure: {
          type: "spread",
          caption: L([
            "Each small drawing shows one path coefficient in all the bootstrap samples. The dashed line is zero: the more of the samples lie on one side of it, the clearer the relationship.",
            "كل رسم صغير يبين معامل مسار واحد في كل عينات إعادة المعاينة. الخط المتقطع هو الصفر: كلما وقعت العينات في جهة واحدة منه، كانت العلاقة أوضح.",
          ]),
          of: arrows,
        },
      });
    }
  }

  const fit = find("pls_fit");
  if (fit) {
    footnotes.push(
      L([
        "Fit: an SRMR of at most 0.08 is the usual guide. The saturated model lets all axes be related, and the estimated one keeps only the arrows that were drawn.",
        `المطابقة: الحد الإرشادي المعتاد لمؤشر SRMR هو ${ltr("0.08")} أو أقل. النموذج المشبع يسمح بارتباط كل المحاور، والنموذج المقدَّر يكتفي بالأسهم المرسومة.`,
      ]),
    );
  }
  if (find("pls_paths_boot")) {
    note(
      "Bias is the mean of the samples minus the value. The bias-corrected interval allows for samples that lie more to one side of the value (Efron, 1987).",
      "التحيز هو متوسط العينات ناقص القيمة. وفترة الثقة المصححة تراعي ميل العينات إلى جهة واحدة من القيمة (Efron, 1987).",
    );
  }
  if (find("pls_power")) {
    const sides = result.details?.oneSided
      ? [", for a test to one side, as chosen for this result", "، لاختبار من اتجاه واحد كما اختير لهذه النتيجة"]
      : byNewRules(result)
      ? [", for tests to both sides like all the tests here. SmartPLS prints the numbers for one side, which are smaller: its 5% level is the 10% level of a test to both sides", "، لاختبار من الاتجاهين مثل كل الاختبارات هنا. برنامج SmartPLS يعرض أرقام الاتجاه الواحد، وهي أقل: مستوى 5% فيه يساوي مستوى 10% في اختبار الاتجاهين"]
      : [", for a test to one side", "، لاختبار من اتجاه واحد"];
    note(
      `Power and the number needed use the inverse square root method (Kock & Hadaya, 2018)${sides[0]}. Power that is calculated from the same result says little more than its p-value. For a new study, use the number needed.`,
      `القوة الإحصائية والعدد المطلوب بطريقة الجذر التربيعي العكسي (Kock & Hadaya, 2018)${sides[1]}. القوة المحسوبة من نفس النتيجة لا تضيف كثيرًا إلى قيمتها الاحتمالية، والعدد المطلوب يفيد في التخطيط لدراسة جديدة.`,
    );
  }
  if (find("pls_items_seen")) {
    note(
      "The standard deviation divides by the number of people minus one, as SPSS does. SmartPLS divides by the number of people, so its value can be a little lower.",
      "الانحراف المعياري محسوب بالقسمة على عدد الأشخاص ناقص واحد كما في SPSS. برنامج SmartPLS يقسم على عدد الأشخاص، فقد تكون قيمته أقل قليلًا.",
    );
  }
  if (find("pls_quality_boot")) {
    note(
      "rho_A has no bootstrap interval: its formula breaks down in some samples, and the interval would mislead.",
      "لا تظهر فترة ثقة لمعامل rho_A، لأن معادلته لا تستقر في بعض العينات فتكون الفترة مضللة.",
    );
  }
  return done;
}
