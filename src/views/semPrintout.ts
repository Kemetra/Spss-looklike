import type { DataAnalysisResult } from "../types/dataAnalysis";
import { outerModel } from "./axesOfAxes";
import { intervalPercent, seedWord } from "./chosenSettings";
import { FIML_LINE, byFormula, keepsEveryone } from "./everyoneCounts";
import { LAVAAN_LINE, isOrdered, isTurned } from "./orderedAnswers";
import { HTMT_GUIDE, LOADING_GUIDE, MEETS, RANGE, REACHED, printer, type Grid, type NamedRow, type Pair, type Printed, type Tools } from "./printer";

/** Everything that a printed report of a CFA or CB-SEM model has beside the results: matrices, scores, robust errors, answers and settings. */

/** Tables that are written as R gave them. The rest are built below. */
export const SEM_PRINTOUT_TABLES: Record<string, Pair> = {
  sem_paths_robust: ["Direct relationships with robust errors (MLR)", "العلاقات المباشرة بأخطاء معيارية متينة (MLR)"],
  sem_loadings_robust: ["Loadings with robust errors (MLR)", "تشبعات الفقرات بأخطاء معيارية متينة (MLR)"],
  sem_axes_robust: ["Variances and covariances of the axes, with robust errors (MLR)", "تباين المحاور وتغايرها بأخطاء معيارية متينة (MLR)"],
  sem_errors_robust: ["Errors of the items, with robust errors (MLR)", "تباين أخطاء الفقرات بأخطاء معيارية متينة (MLR)"],
  sem_quality_two: ["Reliability from raw and from standardised answers", "الثبات من الإجابات الأصلية ومن الإجابات المعيارية"],
  sem_all_errors: ["All modification indices: errors of two items", "كل مؤشرات التعديل: أخطاء فقرتين"],
  sem_all_loadings: ["All modification indices: an item with another axis", "كل مؤشرات التعديل: فقرة مع محور آخر"],
  sem_all_paths: ["All modification indices: arrows that are not in the model", "كل مؤشرات التعديل: أسهم غير موجودة في النموذج"],
  sem_all_rests: ["All modification indices: the unexplained parts of two axes", "كل مؤشرات التعديل: الأجزاء غير المفسَّرة في محورين"],
  sem_items_answered: ["Who answered each item", "من أجاب عن كل فقرة"],
  sem_items_seen: ["Answers to each item: descriptives", "إجابات كل فقرة: الوصف الإحصائي"],
};

export const SEM_PRINTOUT_WORDS: Record<string, Pair> = {
  change_std: ["Expected change, standardised (SEPC)", "التغير المتوقع المعياري (SEPC)"],
  rho_c_std: ["Composite reliability, standardised (rho_C)", "الثبات المركب المعياري (rho_C)"],
  step_part: ["Part of the step taken", "الجزء المأخوذ من الخطوة"],
  distance: ["Distance between model and data (F)", "المسافة بين النموذج والبيانات (F)"],
  size_numbers: ["Size of the numbers (norm)", "حجم القيم المقدَّرة (Norm)"],
  size_slope: ["Size of the slope (norm)", "حجم الميل (Norm)"],
};
const ROBUST: Record<string, Pair> = { se: ["Robust S.E.", "الخطأ المعياري المتين (S.E.)"], z: ["t", "قيمة ت (t)"] };
const CHANGES: Record<string, Pair> = { mi: ["Modification index (MI)", "مؤشر التعديل (MI)"], change: ["Expected change (EPC)", "التغير المتوقع (EPC)"] };
export const semPrintoutHeading = (table: string, column: string): Pair | undefined =>
  (table.endsWith("_robust") ? ROBUST : table.startsWith("sem_all_") ? CHANGES : {})[column];

export const SEM_PRINTOUT_ARROWS = ["sem_paths_robust", "sem_loadings_robust", "sem_all_loadings", "sem_all_paths"];
export const SEM_PRINTOUT_PAIRS = ["sem_axes_robust", "sem_errors_robust", "sem_all_errors", "sem_all_rests"];
const isPair = (table: string) => table === "htmt" || table === "htmt2" || SEM_PRINTOUT_PAIRS.includes(table);

const LEFT: Pair = [
  "The number in the answers minus the number that the model gives. SmartPLS prints it with the opposite sign.",
  "الرقم في الإجابات ناقص الرقم الذي يعطيه النموذج. ويعرضه برنامج SmartPLS بإشارة عكسية.",
];
const GRIDS: Record<string, Grid> = {
  sem_axes_covariance: { title: ["Covariances of the axes", "تغاير المحاور"] },
  sem_axes_joined: { title: ["Correlations of the axes", "ارتباطات المحاور"] },
  sem_scores_thurstone: { title: ["Scores of the axes: Thurstone (regression)", "درجات المحاور: طريقة Thurstone (الانحدار)"], people: true },
  sem_scores_bartlett: { title: ["Scores of the axes: Bartlett", "درجات المحاور: طريقة Bartlett"], people: true },
  sem_scores_berge: { title: ["Scores of the axes: ten Berge", "درجات المحاور: طريقة ten Berge"], people: true },
  sem_errors_covariance: { title: ["Covariances of the errors", "تغاير أخطاء الفقرات"], blank: true },
  sem_answers: { title: ["Answers of each person", "إجابات كل شخص"], people: true },
  sem_items_covariance: { title: ["Covariances in the answers", "التغاير في الإجابات"] },
  sem_items_joined: { title: ["Correlations in the answers", "الارتباطات في الإجابات"] },
  sem_behind: { title: ["Correlations behind the answers (polychoric)", "الارتباطات خلف الإجابات (Polychoric)"] },
  sem_items_given: { title: ["Covariances that the model gives", "التغاير الذي يعطيه النموذج"] },
  sem_items_given_joined: { title: ["Correlations that the model gives", "الارتباطات التي يعطيها النموذج"] },
  sem_left: { title: ["What is left over of each covariance", "المتبقي من كل تغاير"], legend: LEFT },
  sem_left_joined: { title: ["What is left over of each correlation", "المتبقي من كل ارتباط"], legend: LEFT },
  sem_rounds: { title: ["The rounds until the calculation stopped", "دورات الحساب حتى التوقف"], corner: ["Round", "الدورة"], counted: "round" },
};

const ROW_TO_COLUMN: Pair = ["From the axis of the row to the axis of the column.", "الاتجاه من محور الصف إلى محور العمود."];
/** The four matrices of the model, in the order that R numbers them. */
const MATRICES: { id: string; sign: string; title: Pair }[] = [
  { id: "lambda", sign: "Λ (Lambda)", title: ["Loadings", "تشبعات الفقرات"] },
  { id: "beta", sign: "Β (Beta)", title: ["Arrows between the axes", "الأسهم بين المحاور"] },
  { id: "psi", sign: "Ψ (Psi)", title: ["Variances and covariances of the axes", "تباين المحاور وتغايرها"] },
  { id: "theta", sign: "Θ (Theta)", title: ["Variances and covariances of the errors", "تباين الأخطاء وتغايرها"] },
];
/** Squares of more items than this are left out, as R does. */
const MOST_SQUARE = 60;

/** The fit measures, and the digits they are written with. */
const FIT: [key: string, as: string, name: Pair][] = [
  ["chi2", "chi2", ["Chi-square", "مربع كاي"]],
  ["chi2_n", "chi2", ["Chi-square with N instead of N − 1, as SmartPLS prints it", "مربع كاي باستخدام \u200eN\u200e بدل \u200eN − 1\u200e كما يعرضه SmartPLS"]],
  ["df", "df", ["Degrees of freedom", "درجات الحرية (df)"]],
  ["p", "p", ["p-value", "القيمة الاحتمالية (p)"]],
  ["chi2_df", "r", ["Chi-square / df", "مربع كاي ÷ درجات الحرية"]],
  ["unknowns", "n", ["Numbers estimated", "عدد القيم المقدَّرة"]],
  ["n", "n", ["People", "عدد الأشخاص"]],
  ["rmsea", "bias", ["RMSEA", "RMSEA"]],
  ["rmsea_low", "bias", ["RMSEA, 90% CI, Lower", "فترة الثقة 90% لمؤشر RMSEA: من"]],
  ["rmsea_high", "bias", ["RMSEA, 90% CI, Upper", "فترة الثقة 90% لمؤشر RMSEA: إلى"]],
  ["rmsea_robust", "bias", ["RMSEA (robust)", "مؤشر RMSEA المتين (Robust)"]],
  ["rmsea_robust_low", "bias", ["RMSEA (robust), 90% CI, Lower", "فترة الثقة 90% لمؤشر RMSEA المتين: من"]],
  ["rmsea_robust_high", "bias", ["RMSEA (robust), 90% CI, Upper", "فترة الثقة 90% لمؤشر RMSEA المتين: إلى"]],
  ["gfi", "bias", ["GFI", "GFI"]],
  ["agfi", "bias", ["AGFI", "AGFI"]],
  ["pgfi", "bias", ["PGFI", "PGFI"]],
  ["srmr", "bias", ["SRMR", "SRMR"]],
  ["nfi", "bias", ["NFI", "NFI"]],
  ["tli", "bias", ["TLI", "TLI"]],
  ["tli_robust", "bias", ["TLI (robust)", "مؤشر TLI المتين (Robust)"]],
  ["cfi", "bias", ["CFI", "CFI"]],
  ["cfi_robust", "bias", ["CFI (robust)", "مؤشر CFI المتين (Robust)"]],
  ["aic", "bias", ["AIC", "AIC"]],
  ["bic", "bias", ["BIC", "BIC"]],
  ["scaling", "bias", ["Scaling factor", "معامل التعديل (Scaling factor)"]],
  ["shift", "bias", ["Shift", "مقدار الإزاحة (Shift)"]],
];
const FIT_COLUMNS: [key: string, name: Pair][] = [
  ["model", ["This model", "هذا النموذج"]],
  ["model_scaled", ["This model, scaled (MLR)", "هذا النموذج بعد التعديل (MLR)"]],
  ["none", ["No relationships (null model)", "نموذج بلا علاقات (Null)"]],
  ["none_scaled", ["Null model, scaled", "نموذج بلا علاقات بعد التعديل"]],
];
/** The chi-square of answers taken as an order means nothing before it is scaled and shifted. */
const ORDERED_COLUMNS: Record<string, Pair> = {
  model: ["This model, before scaling", "هذا النموذج قبل التعديل"],
  model_scaled: ["This model, scaled and shifted (WLSMV)", "هذا النموذج بعد التعديل والإزاحة (WLSMV)"],
  none_scaled: ["Null model, scaled and shifted", "نموذج بلا علاقات بعد التعديل والإزاحة"],
};

export function describeSemPrintout(result: DataAnalysisResult, tools: Tools): Printed {
  const { format, whole } = tools;
  const { made, L, of, column, route, axes, matrix, grids, set, value, settings, dataSettings, forest, bars, note, leftOut } = printer(result, tools, isPair);
  const { tables, figures } = made;
  const { structure } = result;
  const [ordered, everyone] = [isOrdered(result), keepsEveryone(result)];
  // Nobody was drawn again: the errors and the intervals of these two come from the formula.
  const formula = byFormula(result);
  if (result.analysis !== "sem" || !structure || !result.printout?.length) return made;

  /** Every item with the key of its column, in the order of the axes. */
  const loaded = formula
    ? of("sem_loadings").flatMap((t) => t.rows.map((r) => ({ key: r.label.key, name: r.label.names[0] ?? "", axis: t.subject?.key ?? "" })))
    : of("sem_loadings_robust").flatMap((t) => t.rows.map((r) => ({ key: r.label.key.split("|")[1], name: r.label.names[1] ?? "", axis: r.label.key.split("|")[0] })));
  // Under the items stand the axes that are inside another one.
  const [items, parts] = [loaded.filter((r) => !axes.some((a) => a.key === r.key)), loaded.filter((r) => axes.some((a) => a.key === r.key))];
  const owner = new Map(loaded.map((r) => [r.key, r.axis]));

  const arrows = (id: string, title: Pair, values: Map<string, number | null>) => matrix(id, title, "b", axes, (r, c) => values.get(`${r}|${c}`), "bias", ROW_TO_COLUMN);
  arrows("paths_raw_square", ["Direct relationships", "العلاقات المباشرة"], column("sem_paths", "b"));
  arrows("paths_square", ["Direct relationships, standardised", "العلاقات المباشرة المعيارية"], column("sem_paths", "beta"));
  arrows("indirect_square", ["Total indirect effects, standardised", "مجموع العلاقات غير المباشرة المعيارية"], column("sem_total_indirect", "beta"));
  // Without an indirect route the total is the direct relationship itself.
  const total = of("sem_total").length > 0 ? "sem_total" : "sem_paths";
  arrows("total_raw_square", ["Total effects", "العلاقات الكلية"], column(total, "b"));
  arrows("total_square", ["Total effects, standardised", "العلاقات الكلية المعيارية"], column(total, "beta"));
  const totals = total === "sem_total" ? undefined : of("sem_paths")[0];
  if (totals) {
    const [raw, standard] = [column(total, "b"), column(total, "beta")];
    tables.push({
      id: "total_list",
      title: L(["Total effects", "العلاقات الكلية"]),
      headers: ["", L(["Estimate", "التقدير"]), L(["Standardised", "القيمة المعيارية"])],
      rows: totals.rows.map(({ label }) => [route(label.names), format("b", raw.get(label.key) ?? null), format("b", standard.get(label.key) ?? null)]),
      numbers: totals.rows.map(({ label }) => [raw.get(label.key) ?? null, standard.get(label.key) ?? null]),
      legend: L(["This model has no indirect route, so each total is the direct relationship.", "لا يوجد في هذا النموذج مسار غير مباشر، لذلك العلاقة الكلية هي العلاقة المباشرة نفسها."]),
    });
  }

  const raw = column(formula ? "sem_loadings" : "sem_loadings_robust", "b");
  matrix("sem_loadings_raw_square", ["Loadings", "تشبعات الفقرات"], "b", loaded, (r, c) => (formula ? (owner.get(r) === c ? raw.get(r) : null) : raw.get(`${c}|${r}`)));
  const loadings = new Map([...column("sem_loadings", "beta"), ...column("sem_parts", "beta")]);
  // An axis with a single item is that item.
  matrix("sem_loadings_square", ["Loadings, standardised", "تشبعات الفقرات المعيارية"], "loading", loaded, (r, c) => (owner.get(r) === c ? (loadings.get(r) ?? 1) : null), "loading");

  grids(GRIDS);
  const errors = of("sem_errors_covariance")[0];
  if (errors) {
    const size = errors.rows.map((r, i) => Math.sqrt(Math.max(r.cells[i] ?? 0, 0)));
    const numbers = errors.rows.map((r, i) => r.cells.map((v, c) => (v === null || v === 0 || size[i] === 0 || size[c] === 0 ? null : v / size[i] / size[c])));
    tables.push({ id: "errors_joined", title: L(["Correlations of the errors", "ارتباطات أخطاء الفقرات"]), grid: true, headers: ["", ...errors.columns.map(tools.label)], rows: errors.rows.map((r, i) => [tools.label(r.label), ...numbers[i].map((v) => format("bias", v))]) });
  }

  const cuts = of("sem_cuts").flatMap((t) => t.rows.map((r) => ({ name: `${t.subject ? tools.label(t.subject) : ""}: ${tools.label(r.label)}`, cells: ["share", "cut", "se"].map((key) => r.cells[t.columns.findIndex((c) => c.key === key)] ?? null) })));
  if (cuts.length > 0) {
    tables.push({
      id: "sem_cuts",
      title: L(["Cut points between the answers", "النقاط الفاصلة بين الإجابات"]),
      headers: ["", L(["This answer or a lower one, %", "هذه الإجابة أو أقل منها %"]), L(["Cut point", "النقطة الفاصلة"]), L(["S.E.", "الخطأ المعياري (S.E.)"])],
      rows: cuts.map(({ name, cells: [share, cut, se] }) => [name, format("percent", share), format("b", cut), format("se", se)]),
      numbers: cuts.map((r) => r.cells),
      legend: L(["Where the opinion behind an item crosses from this answer to the next one, in standard deviations from its middle.", "الموضع الذي ينتقل عنده الرأي الذي خلف الفقرة من هذه الإجابة إلى التي تليها، بالانحرافات المعيارية عن وسطه."]),
    });
  }

  const mardia = of("sem_mardia")[0];
  if (mardia) {
    const at = (row: string, col: string) => column("sem_mardia", col).get(row) ?? null;
    const rows = ([["skewness", ["Skewness", "الالتواء"]], ["kurtosis", ["Kurtosis (excess)", "التفرطح الزائد"]]] satisfies [string, Pair][]).filter(([key]) => mardia.rows.some((r) => r.label.key === key));
    tables.push({
      id: "sem_mardia",
      title: L(["Are all items together normally distributed? (Mardia)", "هل تتبع كل الفقرات معًا التوزيع الطبيعي؟ (مارديا)"]),
      headers: ["", L(["Size", "القيمة"]), L(["Test statistic", "إحصائي الاختبار"]), L(["df", "درجات الحرية (df)"]), L(["p-value", "القيمة الاحتمالية (p)"])],
      rows: rows.map(([key, name]) => [L(name), format("bias", at(key, "size")), format("bias", at(key, "test")), format("df", at(key, "df")), format("p", at(key, "p"))]),
      legend: L([
        "A p-value above 0.05 means that the answers are close enough to the normal curve. Skewness is tested with chi-square, and kurtosis with z. The expected kurtosis allows for the number of people, as in SmartPLS. AMOS does not allow for it, so the ratio in the table of AMOS is a little different.",
        "القيمة الاحتمالية فوق 0.05 تعني أن الإجابات قريبة من التوزيع الطبيعي بقدر كافٍ. اختبار الالتواء بمربع كاي، واختبار التفرطح بقيمة z. والتفرطح المتوقع هنا يراعي عدد الأشخاص كما في SmartPLS، ولا يراعيه AMOS، لذلك تختلف النسبة قليلًا في جدول AMOS.",
      ]),
    });
  }

  const fit = of("sem_fit_all")[0];
  if (fit) {
    const columns = FIT_COLUMNS.map(([key, name]) => ({ key, name: (ordered && ORDERED_COLUMNS[key]) || name, values: column("sem_fit_all", key) })).filter((c) => !everyone || c.values.size > 0);
    // Each way to estimate has measures that the other one does not have.
    const measures = FIT.filter(([key]) => fit.rows.some((r) => r.label.key === key) || (!formula && key !== "shift"));
    const numbers = measures.map(([key]) => columns.map((c) => c.values.get(key) ?? null));
    tables.push({
      id: "sem_fit_all",
      title: L(["Fit of the model: all measures", "مطابقة النموذج: كل المؤشرات"]),
      headers: ["", ...columns.map((c) => L(c.name))],
      rows: measures.map(([, as, name], r) => [L(name), ...numbers[r].map((v) => format(as, v))]),
      numbers,
      // The null model is only there to be compared with.
      kind: measures.map(([key]) => columns.map((c) => (c.key.startsWith("model") ? key : ""))),
    });
  }

  // The four matrices of the model: what was found, which numbers were looked for, and where the search began.
  const unknowns = of("sem_unknowns")[0];
  if (unknowns) {
    const col = (key: string) => unknowns.columns.findIndex((c) => c.key === key);
    const all = unknowns.rows.map((r, i) => {
      const keys = r.label.key.split("|");
      return { number: i + 1, label: r.label, matrix: (r.cells[col("matrix")] ?? 1) - 1, from: keys[0], to: keys[1] ?? keys[0], start: r.cells[col("start")] ?? null, found: r.cells[col("b")] ?? null };
    });
    const last = Math.max(...axes.map(({ key }) => items.findIndex((i) => i.axis === key)));
    const fixed = new Set(axes.map(({ key }) => items.find((i) => i.axis === key)?.key));
    MATRICES.forEach(({ id, sign, title }, m) => {
      const cells = new Map<string, (typeof all)[number]>();
      for (const u of all.filter((x) => x.matrix === m)) {
        // Loadings are kept as axis and item, and stand with the items in the rows.
        cells.set(m === 0 ? `${u.to}|${u.from}` : `${u.from}|${u.to}`, u);
        if (m > 1) cells.set(`${u.to}|${u.from}`, u);
      }
      const down: NamedRow[] = m === 0 || m === 3 ? items : axes;
      const across = m === 3 ? items : axes;
      if (last < 0 || cells.size === 0 || down.length > MOST_SQUARE) return;
      // The arrow from an axis to the first of its axes gives it its unit too.
      const one = (r: string, c: string) => (m === 0 && owner.get(r) === c && fixed.has(r)) || (m === 1 && parts.find((p) => p.axis === r)?.key === c);
      const unit = m === 0 || (m === 1 && parts.length > 0);
      const name = (part: Pair): Pair => [`${sign}, ${title[0].toLowerCase()}: ${part[0]}`, `${title[1]} \u200e${sign}\u200e: ${part[1]}`];
      const legend = m === 1 ? ROW_TO_COLUMN : undefined;
      matrix(`${id}_found`, name(["estimated", "القيم المقدَّرة"]), "b", down, (r, c) => (one(r, c) ? 1 : cells.get(`${r}|${c}`)?.found), "bias", legend, across);
      const written = down.map((r) => across.map((c) => (one(r.key, c.key) ? "= 1" : String(cells.get(`${r.key}|${c.key}`)?.number ?? ""))));
      tables.push({
        id: `${id}_numbers`,
        title: L(name(["design", "التصميم"])),
        grid: true,
        headers: ["", ...across.map((a) => a.name)],
        rows: down.map((r, i) => [r.name, ...written[i]]),
        legend: L([
          `Each number is the place of this value in the list of free parameters. An empty cell is not in the model.${unit ? " “= 1” is fixed, to give the axis its unit." : ""}`,
          `كل رقم هو ترتيب هذه القيمة في قائمة القيم التي يقدّرها النموذج. الخلية الفارغة غير موجودة في النموذج.${unit ? " و«\u200e= 1\u200e» قيمة ثابتة تعطي المحور وحدة قياسه." : ""}`,
        ]),
      });
      matrix(`${id}_start`, name(["starting values", "قيم البداية"]), "b", down, (r, c) => (one(r, c) ? 1 : cells.get(`${r}|${c}`)?.start), "bias", legend, across);
    });
    tables.push({
      id: "free_list",
      title: L(["Free parameters", "القيم التي يقدّرها النموذج"]),
      headers: [L(["Number", "الرقم"]), L(["Matrix", "المصفوفة"]), L(["Which", "ما هي"]), L(["Starting value", "قيمة البداية"]), L(["Estimate", "التقدير"])],
      rows: all.map((u) => {
        const { names } = u.label;
        return [String(u.number), MATRICES[u.matrix]?.sign ?? "", names.length < 2 ? names.join("") : u.matrix < 2 ? route(names) : names.join(" ↔ "), format("bias", u.start), format("bias", u.found)];
      }),
    });
  }

  // Where the first item could not give the unit another one does, and lavaan has to be told so.
  const turned = isTurned(result);
  const unit: [Pair, string] = [
    ["Unit of each axis", "وحدة قياس كل محور"],
    L(turned ? ["The loading of its first item is 1, or of the item that took its place", "تشبع أول فقرة فيه يساوي 1، أو تشبع الفقرة التي حلت محلها"] : ["The loading of its first item is 1", "تشبع أول فقرة فيه يساوي 1"]),
  ];
  const sameLine = (line: string) => (turned ? `${line} ${L(["(the item that took the place of the first one is written first)", "(مع كتابة الفقرة التي حلت محل الأولى في أول محورها)"])}` : line);
  if (ordered) {
    dataSettings();
    settings("run_settings", ["Settings of the calculation", "إعدادات الحساب"], [
      [["Method", "الطريقة"], structure.paths.length > 0 ? "CB-SEM" : "CFA"],
      [["The answers are taken", "تُؤخذ الإجابات"], L(["As an order", "كترتيب"])],
      [["Estimator", "طريقة التقدير"], L(["Diagonally weighted least squares (DWLS), as WLSMV", "المربعات الصغرى الموزونة قطريًا (DWLS)، بطريقة WLSMV"])],
      [["Correlations behind the answers", "الارتباطات خلف الإجابات"], L(["Polychoric, in two steps", "Polychoric على خطوتين"])],
      [["Standard errors", "الأخطاء المعيارية"], L(["Robust, as in lavaan since 0.7-3", "متينة، كما في lavaan منذ الإصدار \u200e0.7-3\u200e"])],
      [["Chi-square", "مربع كاي"], L(["Scaled and shifted, multiplied by N − 1", "مصحح بالقياس والإزاحة، ومضروب في \u200eN − 1\u200e"])],
      [["Confidence intervals", "فترات الثقة"], L(["From the formula (delta method), no repeated samples", "من المعادلة (Delta method)، بدون إعادة معاينة"])],
      [["Confidence level of the intervals", "مستوى فترات الثقة"], `${intervalPercent(result)}%`],
      unit,
      [["Axes that nothing leads to are correlated", "ارتباط المحاور التي لا يصل إليها سهم"], L(["Yes", "نعم"])],
      [["The same in lavaan (R)", "نفس الحساب في lavaan (R)"], sameLine(LAVAAN_LINE)],
    ]);
  } else if (everyone) {
    dataSettings();
    settings("run_settings", ["Settings of the calculation", "إعدادات الحساب"], [
      [["Method", "الطريقة"], structure.paths.length > 0 ? "CB-SEM" : "CFA"],
      [["Estimator", "طريقة التقدير"], L(["Full information maximum likelihood (FIML)", "الأرجحية العظمى من كل المعلومات (FIML)"])],
      [["Standard errors", "الأخطاء المعيارية"], L(["Usual, from the observed information", "المعتادة، من المعلومات المشاهدة (Observed information)"])],
      [["Means in the model", "المتوسطات داخل النموذج"], L(["Yes, one for each item", "نعم، متوسط لكل فقرة"])],
      [["Chi-square is multiplied by", "مربع كاي مضروب في"], "N"],
      [["Confidence intervals", "فترات الثقة"], L(["From the formula (delta method), no repeated samples", "من المعادلة (Delta method)، بدون إعادة معاينة"])],
      [["Confidence level of the intervals", "مستوى فترات الثقة"], `${intervalPercent(result)}%`],
      unit,
      [["Axes that nothing leads to are correlated", "ارتباط المحاور التي لا يصل إليها سهم"], L(["Yes", "نعم"])],
      [["The same in lavaan (R)", "نفس الحساب في lavaan (R)"], sameLine(FIML_LINE)],
    ]);
  } else if (set.size > 0) {
    dataSettings();
    // Where the usual search did not come to rest, another one found the solution.
    const slowly = value("slowly") !== "";
    settings("run_settings", ["Settings of the calculation", "إعدادات الحساب"], [
      [["Method", "الطريقة"], structure.paths.length > 0 ? "CB-SEM" : "CFA"],
      [["Estimator", "طريقة التقدير"], L(["Maximum likelihood (ML)", "الأرجحية العظمى (ML)"])],
      [["Standard errors", "الأخطاء المعيارية"], L(["Usual (ML), and robust (MLR)", "المعتادة (ML)، والمتينة (MLR)"])],
      unit,
      [["Axes that nothing leads to are correlated", "ارتباط المحاور التي لا يصل إليها سهم"], L(["Yes", "نعم"])],
      [["Means in the model", "المتوسطات داخل النموذج"], L(["No", "لا"])],
      [["Chi-square is multiplied by", "مربع كاي مضروب في"], "N − 1"],
      [["Search", "طريقة البحث عن الحل"], slowly ? "Quasi-Newton" : "Fisher scoring"],
      [["Starting values", "قيم البداية"], L(["From the correlations of the items", "من ارتباطات الفقرات"])],
      [["Most rounds allowed", "أقصى عدد للدورات"], value("most_rounds")],
      [["Stop criterion", "شرط التوقف"], slowly ? L(["10⁻¹⁵; the solution is accepted below 10⁻¹⁰", "10⁻¹⁵، ويُقبل الحل إذا كان أقل من 10⁻¹⁰"]) : "10⁻¹⁵"],
      [["Rounds needed", "عدد الدورات حتى التوقف"], value("rounds")],
    ]);
    const [samples, seed, dropped] = ["boot_samples", "boot_seed", "boot_dropped"].map((code) => result.notes.find((n) => n.code === code)?.detail.key);
    if (samples) {
      settings("boot_settings", ["Settings of the bootstrap", "إعدادات إعادة المعاينة"], [
        [["Samples", "عدد العينات"], samples],
        [["Samples that could be calculated", "العينات التي أمكن حسابها"], String(Number(samples) - Number(dropped ?? 0))],
        [["Confidence interval method", "طريقة فترات الثقة"], L(result.details?.corrected ? ["Bias-corrected bootstrap", "المصححة من التحيز (Bias-corrected bootstrap)"] : ["Percentile bootstrap", "المئينات (Percentile bootstrap)"])],
        [["Confidence level of the intervals", "مستوى فترات الثقة"], `${intervalPercent(result)}%`],
        [["Seed", "البداية"], `${L(seedWord(result))} (${seed ?? ""})`],
      ]);
    }
  }

  // The same model with its t values.
  const t = formula ? { paths: column("sem_paths", "z"), items: column("sem_loadings", "z"), rests: column("sem_rests", "z") } : { paths: column("sem_paths_robust", "z"), items: column("sem_loadings_robust", "z"), rests: column("sem_axes_robust", "z") };
  if (whole?.items && [...t.paths.values()].some((v) => v !== null)) {
    const outer = outerModel(structure).keys;
    const keyOf = new Map(loaded.map((r) => [`${r.axis}/${r.name}`, formula ? r.key : `${r.axis}|${r.key}`]));
    figures.push({
      id: formula ? "whole_model_z" : "whole_model_t",
      figure: {
        ...whole,
        title: L(formula ? ["The whole model with its z values", "النموذج كله بقيم \u200ez\u200e"] : ["The whole model with its t values", "النموذج كله بقيم ت"]),
        caption: [L([
          `All numbers are ${formula ? "z values" : "t values with robust errors"}. From 1.96 up, a relationship is clear at the 5% level. The first item of each axis has none, because its loading is fixed at 1.`,
          `كل الأرقام هي قيم ${formula ? "\u200ez\u200e" : "ت بأخطاء معيارية متينة"}. من \u200e1.96\u200e فأكثر تكون العلاقة واضحة عند مستوى 5%. وأول فقرة في كل محور ليس لها قيمة ${formula ? "\u200ez\u200e" : "ت"}، لأن تشبعها ثابت ويساوي 1.`,
        ]), ...(whole.rests?.length ? [L(["The number on a curve with two heads is about the link between what is left unexplained in two axes.", "والرقم على المنحنى ذي الرأسين يخص ارتباط الجزأين غير المفسَّرين في محورين."])] : [])].join(" "),
        paths: whole.paths.map((p) => {
          const v = t.paths.get(`${outer[p.from]}|${outer[p.to]}`) ?? null;
          return { ...p, text: format("t", v), clear: v !== null && Math.abs(v) >= 1.96 };
        }),
        ...(whole.rests && {
          rests: whole.rests.map((r) => {
            const [a, b] = [outer[r.from], outer[r.to]];
            const v = t.rests.get(`${a}|${b}`) ?? t.rests.get(`${b}|${a}`) ?? null;
            return { ...r, text: format("t", v), clear: v !== null && Math.abs(v) >= 1.96 };
          }),
        }),
        items: whole.items.map((group, i) => ({ ...group, list: group.list.map((item) => ({ ...item, text: format("t", t.items.get(keyOf.get(`${outer[i]}/${item.name}`) ?? "") ?? null) })) })),
      },
    });
  }

  forest("paths_forest", of("sem_paths"), "beta", ["Direct relationships, standardised", "العلاقات المباشرة المعيارية"], 0, RANGE);
  if (of("sem_total").length > 0) forest("total_forest", of("sem_total"), "beta", ["Total effects, standardised", "العلاقات الكلية المعيارية"], 0, RANGE);
  forest("sem_loadings_forest", of("sem_loadings"), "beta", ["Loadings, standardised", "تشبعات الفقرات المعيارية"], 0.7, REACHED, LOADING_GUIDE);
  // The formula gives these two no interval to draw.
  if (!formula) {
    forest("htmt_forest", of("htmt"), "htmt", ["HTMT", "مؤشر HTMT"], 0.9, REACHED, HTMT_GUIDE);
    forest("htmt2_forest", of("htmt2"), "htmt2", ["HTMT2", "مؤشر HTMT2"], 0.9, REACHED, HTMT_GUIDE);
  }
  bars("r2_bars", "sem_r2", "r2", ["R²: share explained", "معامل التحديد R²"], ["The longer the bar, the more the model explains of that axis.", "كلما طال العمود، زاد ما يفسره النموذج من هذا المحور."]);
  bars("alpha_bars", "sem_quality", "alpha", ["Cronbach's alpha", "ألفا كرونباخ"], MEETS, 0.7);
  bars("rho_c_bars", "sem_quality", "rho_c", ["Composite reliability (rho_C)", "الثبات المركب (rho_C)"], MEETS, 0.7);
  bars("ave_bars", "sem_quality", "ave", ["AVE", "متوسط التباين المستخلص (AVE)"], MEETS, 0.5);

  if (everyone) {
    note(
      "The covariances and correlations in the answers are here the ones that fit all the answers best, also of people who skipped an item. The mean and the standard deviation in the table of who answered each item are of those who answered it.",
      "التغايرات والارتباطات في الإجابات هنا هي الأنسب لكل الإجابات، ومنها إجابات من ترك فقرة. أما المتوسط والانحراف المعياري في جدول من أجاب عن كل فقرة فهما لمن أجاب عنها فقط.",
    );
  }
  if (formula) return (leftOut(), made);
  note(
    "Robust errors (MLR) hold even when the answers are not normally distributed (Huber, 1967; White, 1980). The scaled chi-square and its measures allow for the same (Yuan & Bentler, 2000). The estimates themselves do not change.",
    "الأخطاء المعيارية المتينة (MLR) تصلح حتى لو لم تتبع الإجابات التوزيع الطبيعي (Huber, 1967; White, 1980)، ومربع كاي المعدل ومؤشراته تراعي ذلك أيضًا (Yuan & Bentler, 2000). والتقديرات نفسها لا تتغير.",
  );
  if (fit) {
    note(
      "Chi-square is multiplied by the number of people minus one, as AMOS does. SmartPLS multiplies by the number of people, so its chi-square, AIC and BIC are a little higher. Its chi-square stands in the second row of the table.",
      "مربع كاي هنا مضروب في عدد الأشخاص ناقص واحد كما في AMOS. وبرنامج SmartPLS يضربه في عدد الأشخاص نفسه، فتزيد عنده قيم مربع كاي وAIC وBIC قليلًا. وقيمته موجودة في الصف الثاني من الجدول.",
    );
  }
  if (of("sem_scores_thurstone").length > 0) {
    note(
      "Three ways to give each person a score: Thurstone comes closest to the true score, Bartlett is not pulled to the middle, and ten Berge keeps the correlations between the axes as the model found them.",
      "ثلاث طرق لحساب درجة كل شخص: طريقة Thurstone أقربها إلى الدرجة الحقيقية، وطريقة Bartlett لا تجذب الدرجات إلى الوسط، وطريقة ten Berge تحافظ على ارتباطات المحاور كما وجدها النموذج.",
    );
  }
  leftOut();
  return made;
}
