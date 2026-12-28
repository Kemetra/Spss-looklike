import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { intervalPercent, seedWord } from "./chosenSettings";
import { PREDICT_GRIDS, PREDICT_PRINTOUT } from "./plsPredictReport";
import { HTMT_GUIDE, LOADING_GUIDE, MEETS, RANGE, REACHED, printer, type Grid, type Pair, type Printed, type Tools } from "./printer";

/** Everything that a printed report of a PLS-SEM model has beside the results: matrices, scores, residuals, answers and settings. */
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
  pls_item_importance: ["Importance and level of the items", "أهمية الفقرات ومستواها"],
  pls_axis_levels: ["Level of the axes out of 100", "مستوى المحاور من 100"],
  pls_item_levels: ["Level of the items out of 100", "مستوى الفقرات من 100"],
  ...PREDICT_PRINTOUT,
};
const PAIRS = ["pls_htmt_boot", "pls_joined_boot"];
/** Whether two names of a row are only a pair, and no arrow goes from one to the other. */
export const isPrintedPair = (id: string) => PAIRS.includes(id);

/** Whole matrices of numbers, with a word above their first column. */
const GRIDS: Record<string, Grid> = {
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
  pls_scores_100: { title: ["Scores of the axes from 0 to 100", "درجات المحاور من 0 إلى 100"], people: true },
  pls_answers_100: { title: ["Answers of each person from 0 to 100", "إجابات كل شخص من 0 إلى 100"], people: true },
  ...PREDICT_GRIDS,
  pls_rounds: { title: ["Outer weights in each round", "أوزان الفقرات في كل دورة"], corner: ["Round", "الدورة"], counted: "round" },
};

/** More points than this cannot be told apart on a map. */
const MOST_MAPPED = 40;

export function describePrintout(result: DataAnalysisResult, tools: Tools): Printed {
  const { label, format, whole } = tools;
  const { made, L, of, column, route, axes, matrix, list, grids, set, value, settings, dataSettings, forest, bars, note, leftOut } = printer(result, tools, (table) => table === "htmt2" || isPrintedPair(table));
  const { figures } = made;
  const { structure } = result;
  if (result.analysis !== "pls" || !structure) return made;

  /** Every item with the key of its column, in the order of the axes. */
  const itemRows = axes.flatMap(({ key: axis }) => [...of("pls_loadings"), ...of("pls_weights")].filter((t) => t.subject?.key === axis).flatMap((t) => t.rows.map((r) => ({ key: r.label.key, name: label(r.label), axis }))));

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
  // The same model with every answer and score from 0 to 100.
  const FROM_0: Pair = ["Points of the axis in the column for one point more, out of 100, in the axis of the row.", "عدد النقاط من 100 في محور العمود مقابل نقطة واحدة زيادة في محور الصف."];
  const [paths100, total100, share] = [column("pls_paths_100", "b"), column("pls_total_100", "b"), column("pls_item_levels", "weight_100")];
  matrix("paths_100_square", ["Path coefficients on scores from 0 to 100", "معاملات المسار على درجات من 0 إلى 100"], "b", axes, (r, c) => paths100.get(`${r}|${c}`), "bias", FROM_0);
  matrix("total_100_square", ["Total effects on scores from 0 to 100", "العلاقات الكلية على درجات من 0 إلى 100"], "b", axes, (r, c) => total100.get(`${r}|${c}`), "bias", FROM_0);
  const weightOf = new Map([...column("pls_weights", "weight_b"), ...column("pls_item_weights", "weight_b")]);
  const totalOf = column("pls_total", "b");
  /** What an item adds to its own axis, and through it to the axes that the arrows reach. */
  const through = (own: Map<string, number | null>, total: Map<string, number | null>) => (r: string, c: string) => {
    const [w, axis] = [own.get(r) ?? null, owner.get(r)];
    const t = axis === c ? 1 : total.get(`${axis}|${c}`) ?? null;
    return w === null || t === null ? null : w * t;
  };
  if (share.size > 0) {
    const adds: Pair = ["Under its own axis: the weight of the item. Under another axis: that weight times the total effect of its axis.", "تحت محور الفقرة نفسه: وزنها. وتحت أي محور آخر: هذا الوزن مضروبًا في الأثر الكلي لمحورها."];
    matrix("items_total_square", ["Total effects of the items, standardised", "الأثر الكلي للفقرات بالقيم المعيارية"], "b", itemRows, through(weightOf, totalOf), "bias", adds);
    matrix("items_total_100_square", ["Total effects of the items on scores from 0 to 100", "الأثر الكلي للفقرات على درجات من 0 إلى 100"], "b", itemRows, through(share, total100), "bias", adds);
    const levels = column("pls_axis_levels", "performance");
    for (const t of of("pls_importance")) {
      const target = t.subject?.key;
      const rows = axes.filter((a) => a.key !== target && t.rows.some((r) => r.label.key === a.key)).map((a) => ({ name: a.name, numbers: [totalOf.get(`${a.key}|${target}`) ?? null, levels.get(a.key) ?? null] }));
      const subject = t.subject ? `: ${label(t.subject)}` : "";
      made.tables.push({
        id: "importance_std",
        title: `${L(["Importance by the standardised effects, and level", "الأهمية بالقيم المعيارية، والمستوى"])}${subject}`,
        headers: ["", L(["Importance, standardised", "الأهمية بالقيم المعيارية"]), L(["Level out of 100", "المستوى من 100"])],
        rows: rows.map((r) => [r.name, format("bias", r.numbers[0]), format("performance", r.numbers[1])]),
        numbers: rows.map((r) => r.numbers),
      });
    }
  }

  matrix("inner_model", ["Inner model", "النموذج الداخلي"], "n", axes, (r, c) => (structure.paths.some(([a, b]) => axes[a].key === r && axes[b].key === c) ? 1 : null), "n", ["1: an arrow goes from the axis of the row to the axis of the column.", "الرقم 1 يعني وجود سهم من محور الصف إلى محور العمود."]);
  matrix("outer_model", ["Outer model", "النموذج الخارجي"], "n", itemRows, (r, c) => (owner.get(r) === c ? 1 : null), "n", ["1: the item belongs to this axis.", "الرقم 1 يعني أن الفقرة تنتمي إلى هذا المحور."]);

  list("f2_list", ["Effect size f²", "حجم الأثر f²"], "f2", of("pls_paths"), "f2", ["f²", "حجم الأثر f²"]);
  list("vif_list", ["VIF of the axes", "تضخم التباين للمحاور"], "vif", of("pls_paths"), "vif", ["VIF", "معامل تضخم التباين (VIF)"]);
  list("item_vif_list", ["VIF of the items", "تضخم التباين للفقرات"], "vif", [...of("pls_loadings"), ...of("pls_weights")], "vif", ["VIF", "معامل تضخم التباين (VIF)"]);
  list("bic_list", ["BIC of each result", "معيار BIC لكل نتيجة"], "bic", of("pls_r2"), "bic", ["BIC", "معيار بيز (BIC)"]);
  if (column("pls_r2", "bic").size > 0) {
    note(
      "BIC helps to choose between models that explain the same axis, with the same items for it and the same people: there, the lower number is better. It does not compare two axes with each other, and it says nothing about one model alone.",
      "يفيد BIC في الاختيار بين نماذج تفسر المحور نفسه، بنفس فقراته ونفس الأشخاص، والأقل هو الأفضل. وهو لا يقارن محورًا بمحور آخر، ولا يدل على شيء عند النظر إلى نموذج واحد.",
    );
  }

  grids(GRIDS);

  if (set.size > 0) {
    dataSettings();
    settings("run_settings", ["Settings of the calculation", "إعدادات الحساب"], [
      [["Method", "الطريقة"], "PLS-SEM"],
      [["Weighting scheme", "مخطط الأوزان"], L(result.details?.factorScheme ? ["Factor", "العوامل (Factor)"] : ["Path", "أوزان المسار (Path)"])],
      [["Type of results", "نوع النتائج"], L(["Standardised", "معيارية (Standardized)"])],
      [["Initial weights", "الأوزان في البداية"], "1.0"],
      [["Most rounds allowed", "أقصى عدد للدورات"], value("most_rounds")],
      [["Stop criterion", "شرط التوقف"], `10⁻${"⁰¹²³⁴⁵⁶⁷⁸⁹"[Math.round(-Math.log10(set.get("tolerance") ?? 1))] ?? ""}`],
      [["Rounds needed", "عدد الدورات حتى التوقف"], value("rounds")],
    ]);
    if (set.has("predict_parts")) {
      settings("predict_settings", ["Settings of the prediction", "إعدادات التوقع"], [
        [["Parts of the data (folds)", "عدد الأجزاء (Folds)"], value("predict_parts")],
        [["Times (repetitions)", "عدد المرات (Repetitions)"], value("predict_times")],
        [["Predicted from", "التوقع من"], L(["The axes that no arrow leads to (earliest antecedents)", "المحاور التي لا يصل إليها سهم (Earliest antecedents)"])],
        [["Seed", "البداية"], `${L(seedWord(result))} (${value("boot_seed")})`],
      ]);
    }
    if (set.has("boot_samples")) {
      settings("boot_settings", ["Settings of the bootstrap", "إعدادات إعادة المعاينة"], [
        [["Samples", "عدد العينات"], value("boot_samples")],
        [["Samples that could be calculated", "العينات التي أمكن حسابها"], value("boot_used")],
        [["Confidence interval method", "طريقة فترات الثقة"], L(result.details?.corrected ? ["Bias-corrected bootstrap", "المصححة من التحيز (Bias-corrected bootstrap)"] : ["Percentile bootstrap", "المئينات (Percentile bootstrap)"])],
        [["Confidence level of the intervals", "مستوى فترات الثقة"], `${intervalPercent(result)}%`],
        [["Test type", "نوع الاختبار"], L(result.details?.oneSided ? ["One-tailed", "ذو طرف واحد (One-tailed)"] : ["Two-tailed", "ذو طرفين (Two-tailed)"])],
        [["Significance level", "مستوى الدلالة"], "0.05"],
        [["Seed", "البداية"], `${L(seedWord(result))} (${value("boot_seed")})`],
      ]);
    }
  }

  // The drawing of the bootstrap: the same model with its t values.
  const limit = result.details?.oneSided ? "1.645" : "1.96";
  const t = { paths: column("pls_paths", "t"), changes: column("pls_moderation", "t"), items: new Map([...column("pls_loadings", "t"), ...column("pls_weights", "t")]) };
  if (whole?.items && [...t.paths.values()].some((v) => v !== null)) {
    const keyOf = new Map(itemRows.map((r) => [`${r.axis}/${r.name}`, r.key]));
    figures.push({
      id: "whole_model_t",
      figure: {
        ...whole,
        title: L(["The whole model with its t values", "النموذج كله بقيم ت"]),
        caption: L([
          `All numbers are t values from the bootstrap. From ${limit} up, a relationship is clear at the 5% level. A dashed arrow is below that.`,
          `كل الأرقام هي قيم ت من إعادة المعاينة. من \u200e${limit}\u200e فأكثر تكون العلاقة واضحة عند مستوى 5%، والسهم المتقطع أقل من ذلك.`,
        ]),
        paths: whole.paths.map((p) => ({ ...p, text: format("t", t.paths.get(`${axes[p.from].key}|${axes[p.to].key}`) ?? null) })),
        ...(whole.moderations && { moderations: whole.moderations.map((c) => ({ ...c, text: format("t", t.changes.get([c.from, c.by, c.to].map((n) => axes[n].key).join("|")) ?? null) })) }),
        items: whole.items.map((group, i) => ({ ...group, list: group.list.map((item) => ({ ...item, text: format("t", t.items.get(keyOf.get(`${axes[i].key}/${item.name}`) ?? "") ?? null) })) })),
      },
    });
  }

  // The map of the items: which question matters most for each final result.
  const maps = of("pls_item_importance");
  for (const t of maps) {
    const [x, y] = ["importance", "performance"].map((k) => t.columns.findIndex((c) => c.key === k));
    const points = t.rows.flatMap((r) => ((i, p) => (i === null || p === null ? [] : [{ name: label(r.label), importance: i, performance: p, clear: true }]))(r.cells[x] ?? null, r.cells[y] ?? null));
    if (points.length < 2 || points.length > MOST_MAPPED) continue;
    const target = t.subject ? label(t.subject) : "";
    const average = (of: "importance" | "performance") => points.reduce((sum, p) => sum + p[of], 0) / points.length;
    figures.push({
      id: "item_priorities",
      ...(maps.length > 1 ? { about: target } : {}),
      figure: {
        type: "priorities",
        caption: L([
          `Which items matter most for “${target}”. The dashed lines are the averages of the items, and the shaded corner is where there is most room to raise it: important, and still low.`,
          `أي الفقرات أهم بالنسبة إلى «${target}». الخطوط المتقطعة هي متوسطات الفقرات، والركن المظلل فيه أكبر مجال لزيادته: أهمية عالية ومستوى ما زال منخفضًا.`,
        ]),
        x: L(["Importance (total effect)", "الأهمية (الأثر الكلي)"]),
        y: L(["Level out of 100", "المستوى من 100"]),
        middle: { importance: average("importance"), performance: average("performance") },
        points,
      },
    });
  }
  bars("axis_level_bars", "pls_axis_levels", "performance", ["Level out of 100", "المستوى من 100"], ["The average score of each axis, from 0 to 100.", "متوسط درجة كل محور من 0 إلى 100."]);

  if (of("pls_total_indirect").length > 0) forest("total_forest", of("pls_total_boot"), "b", ["Total effects", "العلاقات الكلية"], 0, RANGE);
  forest("loadings_forest", of("pls_loadings"), "loading", ["Outer loadings", "تشبعات الفقرات"], 0.7, REACHED, LOADING_GUIDE);
  forest("weights_forest", [...of("pls_item_weights"), ...of("pls_weights")], "weight_b", ["Outer weights", "أوزان الفقرات"], 0, RANGE);
  forest("htmt_forest", of("pls_htmt_boot"), "b", ["HTMT", "مؤشر HTMT"], 0.9, REACHED, HTMT_GUIDE);
  forest("htmt2_forest", of("htmt2"), "htmt2", ["HTMT2", "مؤشر HTMT2"], 0.9, REACHED, HTMT_GUIDE);

  bars("alpha_bars", "pls_quality", "alpha_std", ["Cronbach's alpha", "ألفا كرونباخ"], MEETS, 0.7);
  bars("rho_a_bars", "pls_quality", "rho_a", ["Composite reliability (rho_A)", "الثبات المركب (rho_A)"], MEETS, 0.7);
  bars("adj_r2_bars", "pls_r2", "adj_r2", ["Adjusted R²", "معامل التحديد المعدل R²"], ["R² that allows for the number of arrows.", "معامل التحديد بعد مراعاة عدد الأسهم."]);

  const IN_SAMPLES: Pair = ["Each small drawing shows one number in all the bootstrap samples. The dashed line is zero.", "كل رسم صغير يبين رقمًا واحدًا في كل عينات إعادة المعاينة. الخط المتقطع هو الصفر."];
  const samples = (id: string, points: ResultTable, values: Map<string, number | null>, title: Pair, about?: string, caption = IN_SAMPLES) => {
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
        figure: { type: "spread", title: L(title), caption: L(caption), of: drawn },
      });
  };
  for (const points of of("pls_total_spread")) samples("total_spread", points, column("pls_total", "b"), ["Total effects in the samples", "العلاقات الكلية في العينات"]);
  const weights = new Map([...column("pls_weights", "weight_b"), ...column("pls_item_weights", "weight_b")]);
  for (const points of of("pls_weights_spread")) {
    const axis = points.subject ? label(points.subject) : "";
    samples("weights_spread", points, weights, [`Outer weights of ${axis} in the samples`, `أوزان فقرات ${axis} في العينات`], axis);
  }
  // How far the predictions fall from the answers.
  const ERRORS: Pair = ["Each small drawing shows the errors of all the predictions, and the number is their mean. The dashed line is zero: no error.", "كل رسم صغير يبين أخطاء كل التوقعات، والرقم هو متوسطها. الخط المتقطع هو الصفر، أي لا يوجد خطأ."];
  for (const points of of("pls_predict_items_spread")) samples("predict_items_spread", points, column("pls_predict_items_left_seen", "mean"), ["Errors of the predicted items", "أخطاء توقع الفقرات"], undefined, ERRORS);
  for (const points of of("pls_predict_axes_spread")) samples("predict_axes_spread", points, column("pls_predict_axes_left_seen", "mean"), ["Errors of the predicted axes", "أخطاء توقع المحاور"], undefined, ERRORS);
  if (of("pls_predict_items_left").length > 0) {
    note(
      "The tables of predictions with a row for each person show the average of that person's predictions over all the times. The descriptives and drawings use every prediction.",
      "جداول التوقع التي فيها صف لكل شخص تعرض متوسط توقعاته في كل المرات. أما الوصف الإحصائي والرسوم فتستخدم كل التوقعات.",
    );
  }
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
    if (of("pls_fit_boot").some((table) => table.rows.some((row) => row.cells.some((cell) => cell === null)))) {
      note(
        "With few people, some samples hold fewer different people than items. d_G has no end in such a sample, so an average or a limit that rests on these samples is left out.",
        "مع عدد قليل من الأشخاص تضم بعض العينات أشخاصًا مختلفين أقل من عدد الفقرات. في هذه العينات لا نهاية لقيمة d_G، ولذلك لا يظهر المتوسط أو الحد الذي يقوم عليها.",
      );
    }
  }
  if (share.size > 0) {
    note(
      "Importance: two numbers. The one of the map says how many points out of 100 the result moves with one point of the axis or item. The standardised one is the usual total effect, times the weight of the item. Programs that are set to standardised results print the second.",
      "للأهمية رقمان. رقم الخريطة هو عدد النقاط من 100 التي تتغيرها النتيجة مع كل نقطة في المحور أو الفقرة. والرقم المعياري هو الأثر الكلي المعتاد مضروبًا في وزن الفقرة، وهو ما تطبعه البرامج المضبوطة على النتائج المعيارية.",
    );
  }
  leftOut();
  return made;
}
