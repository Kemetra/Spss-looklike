import type { DataAnalysisResult, ReportFigure, ReportTable, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Everything that a printed report of a PLS-SEM model has beside the results: matrices, scores, residuals, answers and settings. */
type Pair = readonly [en: string, ar: string];

/** Tables that are written as R gave them. The rest are built below. */
export const PRINTOUT_TABLES: Record<string, Pair> = {
  pls_total_boot: ["Total effects: bootstrap", "العلاقات الكلية: إعادة المعاينة"],
  pls_total_indirect_boot: ["Total indirect effects: bootstrap", "مجموع العلاقات غير المباشرة: إعادة المعاينة"],
  pls_loadings_boot: ["Outer loadings: bootstrap", "تشبعات الفقرات: إعادة المعاينة"],
  pls_weights_boot: ["Outer weights: bootstrap", "أوزان الفقرات: إعادة المعاينة"],
  pls_item_vif_boot: ["VIF of the items: bootstrap", "تضخم التباين للفقرات: إعادة المعاينة"],
  pls_vif_boot: ["VIF of the axes: bootstrap", "تضخم التباين للمحاور: إعادة المعاينة"],
  pls_htmt_boot: ["HTMT: bootstrap", "مؤشر HTMT: إعادة المعاينة"],
  pls_joined_boot: ["Correlations between the axes: bootstrap", "ارتباطات المحاور: إعادة المعاينة"],
  pls_fit_boot: ["Model fit in samples where the model is true", "المطابقة في عينات يصدق فيها النموذج"],
  pls_scores_seen: ["Scores of the axes: descriptives", "درجات المحاور: الوصف الإحصائي"],
  pls_item_left_seen: ["Residuals of the items: descriptives", "بواقي الفقرات: الوصف الإحصائي"],
  pls_result_left_seen: ["Residuals of the axes: descriptives", "بواقي المحاور: الوصف الإحصائي"],
};
const PAIRS = ["pls_htmt_boot", "pls_joined_boot"];
/** Whether two names of a row are only a pair, and no arrow goes from one to the other. */
export const isPrintedPair = (id: string) => PAIRS.includes(id);

/** Whole matrices of numbers, with a word above their first column. */
const GRIDS: Record<string, { title: Pair; corner?: Pair; people?: true }> = {
  pls_scores: { title: ["Scores of the axes for each person", "درجات المحاور لكل شخص"], people: true },
  pls_joined: { title: ["Correlations between the axes", "ارتباطات المحاور"] },
  pls_item_left: { title: ["What the axis leaves over of each answer", "ما لا يفسره المحور من كل إجابة"], people: true },
  pls_item_left_joined: { title: ["Correlations between the residuals of the items", "ارتباطات بواقي الفقرات"] },
  pls_result_left: { title: ["What the arrows leave over of each result", "ما لا تفسره الأسهم من كل نتيجة"], people: true },
  pls_result_left_joined: { title: ["Correlations between the residuals of the axes", "ارتباطات بواقي المحاور"] },
  pls_answers: { title: ["Answers of each person", "إجابات كل شخص"], people: true },
  pls_answers_standard: { title: ["Standardised answers of each person", "إجابات كل شخص بعد المعايرة"], people: true },
  pls_items_joined: { title: ["Correlations between the items", "ارتباطات الفقرات"] },
  pls_items_saturated: { title: ["Correlations that the saturated model gives", "الارتباطات التي يعطيها النموذج المشبع"] },
  pls_items_estimated: { title: ["Correlations that the estimated model gives", "الارتباطات التي يعطيها النموذج المقدَّر"] },
  pls_items_covariance: { title: ["Covariances between the answers", "التغاير بين الإجابات"] },
  pls_rounds: { title: ["Outer weights in each round", "أوزان الفقرات في كل دورة"], corner: ["Round", "الدورة"] },
};

interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  format: (key: string, v: number | null) => string;
  /** The drawing of the whole model with the loadings, when the model is small enough to be drawn. */
  whole: Extract<ReportFigure, { type: "structure" }> | undefined;
}
type Made = Pick<ReportTable, "title" | "headers" | "rows" | "numbers" | "grid" | "onePerRow" | "legend"> & {
  id: string;
  /** The kind of number in its cells, for the marks. */
  kind?: string;
};

/** More rows than this make a drawing of points too long. */
const MOST_POINTS = 45;

export function describePrintout(result: DataAnalysisResult, { locale, label, format, whole }: Tools) {
  const L = ([en, ar]: Pair) => (locale === "ar" ? ar : en);
  const tables: Made[] = [];
  const figures: { id: string; about?: string; figure: ReportFigure }[] = [];
  const notes: string[] = [];
  const { structure } = result;
  if (result.analysis !== "pls" || !structure) return { tables, figures, notes };
  const printed = result.printout ?? [];
  const of = (id: string) => [...result.tables, ...printed].filter((t) => t.id === id);
  /** The numbers of one column by the key of their row, also where each axis has a table of its own. */
  const column = (id: string, col: string) =>
    new Map(of(id).flatMap((t) => ((c) => (c < 0 ? [] : t.rows.map((r): [string, number | null] => [r.label.key, r.cells[c] ?? null])))(t.columns.findIndex((x) => x.key === col))));
  const route = (names: string[]) => L(["\u200e", "\u200f"]) + names.join(L([" \u200e→\u200e ", " \u200f←\u200f "]));

  const axes = structure.constructs.map((c, i) => ({ key: `L${i + 1}`, name: c.name }));
  /** Every item with the key of its column, in the order of the axes. */
  const itemRows = axes.flatMap(({ key: axis }) => [...of("pls_loadings"), ...of("pls_weights")].filter((t) => t.subject?.key === axis).flatMap((t) => t.rows.map((r) => ({ key: r.label.key, name: label(r.label), axis }))));

  const matrix = (id: string, title: Pair, kind: string, down: { key: string; name: string }[], value: (row: string, col: string) => number | null | undefined, look = "bias", legend?: Pair) => {
    const numbers = down.map((r) => axes.map((c) => value(r.key, c.key) ?? null));
    if (numbers.every((row) => row.every((v) => v === null))) return;
    tables.push({ id, kind, title: L(title), headers: ["", ...axes.map((a) => a.name)], rows: down.map((r, i) => [r.name, ...numbers[i].map((v) => format(look, v))]), numbers, ...(legend ? { legend: L(legend) } : {}) });
  };
  const arrows = (id: string, title: Pair, from: string, col: string) => {
    const values = column(from, col);
    matrix(id, title, col, axes, (r, c) => values.get(`${r}|${c}`), col, ["From the axis of the row to the axis of the column.", "الاتجاه من محور الصف إلى محور العمود."]);
  };
  arrows("paths_square", ["Path coefficients", "معاملات المسار"], "pls_paths", "b");
  arrows("indirect_square", ["Total indirect effects", "مجموع العلاقات غير المباشرة"], "pls_total_indirect", "b");
  arrows("total_square", ["Total effects", "العلاقات الكلية"], "pls_total", "b");
  arrows("f2_square", ["Effect size f²", "حجم الأثر f²"], "pls_paths", "f2");
  arrows("vif_square", ["VIF", "تضخم التباين (VIF)"], "pls_paths", "vif");

  const owner = new Map(itemRows.map((r) => [r.key, r.axis]));
  const ofItems = (id: string, title: Pair, kind: string, values: Map<string, number | null>) => matrix(id, title, kind, itemRows, (r, c) => (owner.get(r) === c ? values.get(r) : null), kind);
  ofItems("loadings_square", ["Outer loadings", "تشبعات الفقرات"], "loading", new Map([...column("pls_weights", "loading"), ...column("pls_loadings", "loading")]));
  ofItems("weights_square", ["Outer weights", "أوزان الفقرات"], "weight_b", new Map([...column("pls_weights", "weight_b"), ...column("pls_item_weights", "weight_b")]));
  matrix("inner_model", ["Inner model", "النموذج الداخلي"], "n", axes, (r, c) => (structure.paths.some(([a, b]) => axes[a].key === r && axes[b].key === c) ? 1 : null), "n", ["1: an arrow goes from the axis of the row to the axis of the column.", "الرقم 1 يعني وجود سهم من محور الصف إلى محور العمود."]);
  matrix("outer_model", ["Outer model", "النموذج الخارجي"], "n", itemRows, (r, c) => (owner.get(r) === c ? 1 : null), "n", ["1: the item belongs to this axis.", "الرقم 1 يعني أن الفقرة تنتمي إلى هذا المحور."]);

  /** One column of a table as a list of its own. */
  const list = (id: string, title: Pair, kind: string, from: ResultTable[], col: string, heading: Pair) => {
    const rows = from.flatMap((t) => {
      const c = t.columns.findIndex((x) => x.key === col);
      return c < 0 ? [] : t.rows.map((r) => ({ name: r.label.names.length > 1 ? route(r.label.names) : label(r.label), value: r.cells[c] ?? null }));
    });
    if (rows.some((r) => r.value !== null)) tables.push({ id, kind, title: L(title), headers: ["", L(heading)], rows: rows.map((r) => [r.name, format(kind, r.value)]), numbers: rows.map((r) => [r.value]) });
  };
  list("f2_list", ["Effect size f²", "حجم الأثر f²"], "f2", of("pls_paths"), "f2", ["f²", "حجم الأثر f²"]);
  list("vif_list", ["VIF of the axes", "تضخم التباين للمحاور"], "vif", of("pls_paths"), "vif", ["VIF", "معامل تضخم التباين (VIF)"]);
  list("item_vif_list", ["VIF of the items", "تضخم التباين للفقرات"], "vif", [...of("pls_loadings"), ...of("pls_weights")], "vif", ["VIF", "معامل تضخم التباين (VIF)"]);
  list("bic_list", ["BIC of each result", "معيار BIC لكل نتيجة"], "bic", of("pls_r2"), "bic", ["BIC", "معيار بيز (BIC)"]);

  for (const t of printed) {
    const grid = GRIDS[t.id];
    if (!grid) continue;
    const name = (l: ResultLabel) => (grid.people ? l.key.replace("row", "") : t.id === "pls_rounds" ? l.key.replace("round", "") : label(l));
    // Whole answers are written as they are in the file.
    const whole = t.id === "pls_answers" ? t.columns.map((_, c) => t.rows.every((r) => r.cells[c] === null || Number.isInteger(r.cells[c]))) : [];
    tables.push({
      id: t.id,
      title: L(grid.title),
      grid: true,
      headers: [L(grid.corner ?? (grid.people ? ["Row", "الصف"] : ["", ""])), ...t.columns.map(label)],
      rows: t.rows.map((r) => [name(r.label), ...r.cells.map((v, c) => (whole[c] && v !== null ? String(v) : format("bias", v)))]),
      ...(grid.people ? { onePerRow: true, legend: L(["Each row is one person, with the number of the row in the data file.", "كل صف هو شخص واحد، ورقمه هو رقم صفه في ملف البيانات."]) } : {}),
    });
  }

  const set = new Map((printed.find((t) => t.id === "pls_settings")?.rows ?? []).map((r) => [r.label.key, r.cells[0] ?? null]));
  if (set.size > 0) {
    const value = (key: string) => format("n", set.get(key) ?? null);
    const settings = (id: string, title: Pair, rows: [Pair, string][]) => tables.push({ id, title: L(title), headers: [L(["Setting", "الإعداد"]), L(["Value", "القيمة"])], rows: rows.map(([name, text]) => [L(name), text]) });
    settings("data_settings", ["Settings of the data", "إعدادات البيانات"], [
      [["Data file", "ملف البيانات"], result.fileName],
      [["Rows in the file", "عدد الصفوف في الملف"], String(result.rowsTotal)],
      [["People used", "عدد الأشخاص المستخدم"], String(result.rowsUsed)],
      [["Missing answers", "الإجابات الناقصة"], L(["People without a missing answer (casewise deletion)", "من أجاب عن كل الفقرات فقط (Casewise deletion)"])],
    ]);
    settings("run_settings", ["Settings of the calculation", "إعدادات الحساب"], [
      [["Method", "الطريقة"], "PLS-SEM"],
      [["Weighting scheme", "مخطط الأوزان"], L(["Path", "أوزان المسار (Path)"])],
      [["Type of results", "نوع النتائج"], L(["Standardised", "معيارية (Standardized)"])],
      [["Initial weights", "الأوزان في البداية"], "1.0"],
      [["Most rounds allowed", "أقصى عدد للدورات"], value("most_rounds")],
      [["Stop criterion", "شرط التوقف"], `10⁻${"⁰¹²³⁴⁵⁶⁷⁸⁹"[Math.round(-Math.log10(set.get("tolerance") ?? 1))] ?? ""}`],
      [["Rounds needed", "عدد الدورات حتى التوقف"], value("rounds")],
    ]);
    if (set.has("boot_samples")) {
      settings("boot_settings", ["Settings of the bootstrap", "إعدادات إعادة المعاينة"], [
        [["Samples", "عدد العينات"], value("boot_samples")],
        [["Samples that could be calculated", "العينات التي أمكن حسابها"], value("boot_used")],
        [["Confidence interval method", "طريقة فترات الثقة"], L(["Percentile bootstrap", "المئينات (Percentile bootstrap)"])],
        [["Test type", "نوع الاختبار"], L(["Two-tailed", "ذو طرفين (Two-tailed)"])],
        [["Significance level", "مستوى الدلالة"], "0.05"],
        [["Seed", "البداية"], `${L(["Fixed", "ثابتة"])} (${value("boot_seed")})`],
      ]);
    }
  }

  // The drawing of the bootstrap: the same model with its t values.
  const t = { paths: column("pls_paths", "t"), items: new Map([...column("pls_loadings", "t"), ...column("pls_weights", "t")]) };
  if (whole?.items && [...t.paths.values()].some((v) => v !== null)) {
    const keyOf = new Map(itemRows.map((r) => [`${r.axis}/${r.name}`, r.key]));
    figures.push({
      id: "whole_model_t",
      figure: {
        ...whole,
        title: L(["The whole model with its t values", "النموذج كله بقيم ت"]),
        caption: L([
          "All numbers are t values from the bootstrap. From 1.96 up, a relationship is clear at the 5% level. A dashed arrow is below that.",
          "كل الأرقام هي قيم ت من إعادة المعاينة. من \u200e1.96\u200e فأكثر تكون العلاقة واضحة عند مستوى 5%، والسهم المتقطع أقل من ذلك.",
        ]),
        paths: whole.paths.map((p) => ({ ...p, text: format("t", t.paths.get(`${axes[p.from].key}|${axes[p.to].key}`) ?? null) })),
        items: whole.items.map((group, i) => ({ ...group, list: group.list.map((item) => ({ ...item, text: format("t", t.items.get(keyOf.get(`${axes[i].key}/${item.name}`) ?? "") ?? null) })) })),
      },
    });
  }

  const forest = (id: string, from: ResultTable[], col: string, title: Pair, none: number, caption: Pair, guide?: Pair) => {
    const rows = from.flatMap((table) => {
      const at = ["low", "high"].map((end) => table.columns.findIndex((c) => c.key === `boot_${end}`));
      const [v, p] = [col, "p"].map((k) => table.columns.findIndex((c) => c.key === k));
      return table.rows.flatMap((r) => {
        const [value, low, high] = [v, ...at].map((i) => r.cells[i] ?? null);
        if (value === null) return [];
        const { names } = r.label;
        const clear = guide ? (none === 0.9 ? value <= none : value >= none) : (r.cells[p] ?? 1) < 0.05;
        const range = low === null || high === null ? "" : ` [${format("bias", low)}, ${format("bias", high)}]`;
        return [{ name: names.length < 2 ? label(r.label) : isPrintedPair(table.id) ? names.join(" ↔ ") : route(names), value, low, high, text: format("bias", value) + range, clear }];
      });
    });
    if (rows.length > 1 && rows.length <= MOST_POINTS) figures.push({ id, figure: { type: "forest", title: L(title), caption: L(caption), x: L(title), none, ...(guide ? { guide: L(guide) } : {}), rows } });
  };
  const RANGE: Pair = ["The circle is the value, and the line around it is its 95% interval. Filled circles are clear results.", "الدائرة هي القيمة، والخط حولها هو فترة الثقة 95%. والدائرة الممتلئة نتيجة واضحة."];
  const REACHED: Pair = ["The circle is the value, and the line around it is its 95% interval. Filled circles meet the usual guide.", "الدائرة هي القيمة، والخط حولها هو فترة الثقة 95%. والدائرة الممتلئة تحقق الحد المعتاد."];
  if (of("pls_total_indirect").length > 0) forest("total_forest", of("pls_total_boot"), "b", ["Total effects", "العلاقات الكلية"], 0, RANGE);
  forest("loadings_forest", of("pls_loadings"), "loading", ["Outer loadings", "تشبعات الفقرات"], 0.7, REACHED, ["The dashed line at 0.70 is the usual guide.", "الخط المتقطع عند 0.70 هو الحد المعتاد."]);
  forest("weights_forest", [...of("pls_item_weights"), ...of("pls_weights")], "weight_b", ["Outer weights", "أوزان الفقرات"], 0, RANGE);
  forest("htmt_forest", of("pls_htmt_boot"), "b", ["HTMT", "مؤشر HTMT"], 0.9, REACHED, ["The dashed line at 0.90 is the usual guide: a pair to the right of it may be one axis, not two.", "الخط المتقطع عند 0.90 هو الحد المعتاد: الزوج الذي يقع على يمينه قد يكون محورًا واحدًا لا محورين."]);

  const bars = (id: string, from: string, col: string, title: Pair, caption: Pair, guide?: number) => {
    const rows = of(from).flatMap((table) => {
      const c = table.columns.findIndex((x) => x.key === col);
      return table.rows.flatMap((r) => ((v) => (v === null ? [] : [{ name: label(r.label), value: v, text: format(col, v), low: guide !== undefined && v < guide }]))(r.cells[c] ?? null));
    });
    const guides = guide === undefined ? [] : [{ value: guide, name: L([`usual guide ${guide.toFixed(2)}`, `الحد المعتاد ${guide.toFixed(2)}`]) }];
    if (rows.length > 1) figures.push({ id, figure: { type: "levels", caption: L(caption), x: L(title), guides, rows } });
  };
  const MEETS: Pair = ["Bars that reach the dashed line meet the usual guide.", "الأعمدة التي تصل إلى الخط المتقطع تحقق الحد المعتاد."];
  bars("alpha_bars", "pls_quality", "alpha_std", ["Cronbach's alpha", "ألفا كرونباخ"], MEETS, 0.7);
  bars("rho_a_bars", "pls_quality", "rho_a", ["Composite reliability (rho_A)", "الثبات المركب (rho_A)"], MEETS, 0.7);
  bars("adj_r2_bars", "pls_r2", "adj_r2", ["Adjusted R²", "معامل التحديد المعدل R²"], ["R² that allows for the number of arrows.", "معامل التحديد بعد مراعاة عدد الأسهم."]);

  const samples = (id: string, points: ResultTable, values: Map<string, number | null>, title: Pair, about?: string) => {
    const at = (key: string) => points.columns.findIndex((c) => c.key === key);
    const steps = points.columns.flatMap((c, i) => (c.key.startsWith("bar") ? [{ i, n: Number(c.key.slice(3)) }] : [])).sort((a, b) => a.n - b.n);
    const drawn = points.rows.flatMap((r) => {
      const [start, step, value] = [r.cells[at("start")] ?? null, r.cells[at("step")] ?? null, values.get(r.label.key) ?? null];
      if (start === null || step === null || value === null) return [];
      return [{ name: r.label.names.length > 1 ? route(r.label.names) : label(r.label), value, text: format("bias", value), start, step, bars: steps.map((s) => r.cells[s.i] ?? 0) }];
    });
    if (drawn.length > 0)
      figures.push({
        id,
        about,
        figure: { type: "spread", title: L(title), caption: L(["Each small drawing shows one number in all the bootstrap samples. The dashed line is zero.", "كل رسم صغير يبين رقمًا واحدًا في كل عينات إعادة المعاينة. الخط المتقطع هو الصفر."]), of: drawn },
      });
  };
  for (const points of of("pls_total_spread")) samples("total_spread", points, column("pls_total", "b"), ["Total effects in the samples", "العلاقات الكلية في العينات"]);
  const weights = new Map([...column("pls_weights", "weight_b"), ...column("pls_item_weights", "weight_b")]);
  for (const points of of("pls_weights_spread")) {
    const axis = points.subject ? label(points.subject) : "";
    samples("weights_spread", points, weights, [`Outer weights of ${axis} in the samples`, `أوزان فقرات ${axis} في العينات`], axis);
  }
  const note = (en: string, ar: string) => notes.push(L([en, ar]));
  if (of("pls_scores_seen").length > 0) {
    note(
      "Scores of the axes, standardised answers and residuals are standardised over the number of people itself, so the standard deviation of each score is exactly 1. The same holds for the covariances.",
      "درجات المحاور والإجابات المعايرة والبواقي محسوبة بالقسمة على عدد الأشخاص نفسه، فيكون الانحراف المعياري لكل درجة 1 بالضبط. والتغاير محسوب بنفس الطريقة.",
    );
    note(
      "Cramér-von Mises: a test of whether the values follow the normal curve. A low p-value means that they do not. PLS-SEM does not need them to.",
      "اختبار Cramér-von Mises يفحص هل القيم تتبع التوزيع الطبيعي. القيمة الاحتمالية الصغيرة تعني أنها لا تتبعه، وطريقة PLS-SEM لا تشترط ذلك.",
    );
  }
  if (of("pls_fit_boot").length > 0) {
    note(
      "Fit against samples: the answers are first turned so that the model is exactly true in them, then samples are drawn from those (Bollen & Stine, 1992). A value of this data above the 95% limit is worse than chance alone would give.",
      "المطابقة مع إعادة المعاينة: تُحوَّل الإجابات أولًا حتى يصدق فيها النموذج تمامًا، ثم تُسحب منها العينات (Bollen & Stine, 1992). إذا زادت قيمة بياناتك عن حد 95% فهي أسوأ مما تعطيه الصدفة وحدها.",
    );
  }
  if (set.has("people_left_out")) {
    const n = format("n", set.get("people_left_out") ?? null);
    note(
      `The tables with a row for each person are left out, because the file has many people (${n}).`,
      `الجداول التي فيها صف لكل شخص غير موجودة هنا، لأن عدد الأشخاص كبير (${n}).`,
    );
  }
  return { tables, figures, notes };
}
