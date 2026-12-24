import type { AnalysisReport, DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";

type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

/** Guidance limits agreed by the statistics council; conventions, not laws. */
const SMALL_D = 0.2;
const SMALL_R = 0.1;
const LOW_ALPHA = 0.7;
const HIGH_ALPHA = 0.95;
const MANY_EXCLUDED = 0.05;

const TITLES: Record<string, Pair> = {
  descriptives: ["Means and percentages", "المتوسطات والنسب"],
  compare_groups: ["Comparison between groups", "المقارنة بين المجموعات"],
  correlation: ["Relationship between columns", "العلاقة بين الأعمدة"],
  regression: ["Linear regression", "الانحدار الخطي"],
  reliability: ["Questionnaire reliability", "ثبات الاستبيان"],
};

const TABLES: Record<string, Pair> = {
  descriptives: ["Descriptive statistics", "الإحصاء الوصفي"],
  frequencies: ["Frequencies", "التكرارات"],
  group_stats: ["Groups", "المجموعات"],
  t_test: ["Independent samples t-test", "اختبار ت لعينتين مستقلتين"],
  welch_anova: ["Welch's test", "اختبار ولش"],
  games_howell: ["Post hoc comparisons: Games-Howell", "المقارنات البعدية: جيمس-هاول"],
  anova: ["Analysis of variance", "تحليل التباين"],
  tukey: ["Post hoc comparisons: Tukey (equal variances assumed)", "المقارنات البعدية: توكي (بافتراض تساوي التباين)"],
  effect_size: ["Effect size", "حجم الأثر"],
  levene: ["Levene's test, centred on the mean (for information)", "اختبار ليفين لتجانس التباين حول المتوسط (للعلم)"],
  correlation_matrix: ["Correlations", "مصفوفة الارتباط"],
  correlation_pairs: ["Correlation details", "تفاصيل الارتباط"],
  model: ["Model summary", "ملخص النموذج"],
  coefficients: ["Coefficients", "معاملات الانحدار"],
  robust_test: ["Test of the whole model, robust (HC3)", "اختبار النموذج كله بأخطاء متينة (HC3)"],
  reliability: ["Cronbach's alpha", "معامل ألفا كرونباخ"],
  items: ["Items", "الفقرات"],
};

const WORDS: Record<string, Pair> = {
  n: ["N", "العدد"],
  missing: ["Missing", "القيم المفقودة"],
  mean: ["Mean", "المتوسط الحسابي"],
  sd: ["SD", "الانحراف المعياري"],
  se: ["SE", "الخطأ المعياري"],
  min: ["Min", "أقل قيمة"],
  max: ["Max", "أعلى قيمة"],
  q1: ["First quartile", "الربيع الأول"],
  q3: ["Third quartile", "الربيع الثالث"],
  median: ["Median", "الوسيط"],
  percent: ["%", "النسبة %"],
  valid_percent: ["Valid %", "النسبة من المجيبين %"],
  total: ["Total", "المجموع"],
  t: ["t", "قيمة ت"],
  f: ["F", "قيمة ف"],
  df: ["df", "درجات الحرية"],
  df1: ["df1", "درجات الحرية 1"],
  df2: ["df2", "درجات الحرية 2"],
  p: ["p", "القيمة الاحتمالية"],
  p_holm: ["p (Holm)", "القيمة الاحتمالية (هولم)"],
  diff: ["Mean difference", "الفرق بين المتوسطين"],
  ci_low: ["95% CI, low", "فترة الثقة 95%: من"],
  ci_high: ["95% CI, high", "فترة الثقة 95%: إلى"],
  welch: ["Welch (variances may differ)", "ولش (دون افتراض تساوي التباين)"],
  equal: ["Student (equal variances assumed)", "ستيودنت (بافتراض تساوي التباين)"],
  between: ["Between groups", "بين المجموعات"],
  within: ["Within groups", "داخل المجموعات"],
  ss: ["Sum of squares", "مجموع المربعات"],
  ms: ["Mean square", "متوسط المربعات"],
  cohen_d: ["Cohen's d", "كوهين د (d)"],
  eta_squared: ["Eta squared (classic ANOVA)", "مربع إيتا (تحليل التباين التقليدي)"],
  value: ["Value", "القيمة"],
  levene: ["Levene", "ليفين"],
  r: ["r", "معامل الارتباط"],
  model: ["Model", "النموذج"],
  r2: ["R²", "معامل التحديد"],
  adj_r2: ["Adjusted R²", "معامل التحديد المعدل"],
  see: ["SE of the estimate", "الخطأ المعياري للتقدير"],
  regression: ["Regression", "الانحدار"],
  residual: ["Residual", "البواقي"],
  constant: ["Constant", "الثابت"],
  b: ["B", "معامل الانحدار B"],
  beta: ["Beta", "بيتا المعيارية"],
  vif: ["VIF", "معامل تضخم التباين"],
  scale: ["Axis", "المحور"],
  alpha: ["Alpha", "ألفا"],
  alpha_std: ["Standardised alpha", "ألفا المعيارية"],
  items: ["Items", "عدد الفقرات"],
  item_total_r: ["Corrected item-total correlation", "الارتباط المصحح بين الفقرة والدرجة الكلية"],
  alpha_if_deleted: ["Alpha if deleted", "ألفا عند حذف الفقرة"],
};

const COUNTS = new Set(["n", "missing", "items", "df", "df1", "df2"]);
const PROBABILITIES = new Set(["p", "p_holm"]);

/** Plain text fragment that keeps "-0.5" and "< .001" readable inside Arabic. */
const ltr = (s: string, locale: Locale) => (locale === "ar" ? `\u200e${s}\u200e` : s);

export function formatP(p: number): string {
  if (p < 0.001) return "< .001";
  // Never round a value above .05 down to .050 or up to 1.000.
  const text = p > 0.999 ? "> .999" : p.toFixed(3);
  const shown = text === "0.050" && p !== 0.05 ? p.toFixed(4) : text;
  return shown.replace(/^0/, "");
}

export function formatNumber(key: string, value: number | null): string {
  if (value === null) return "";
  if (PROBABILITIES.has(key)) return formatP(value);
  if (COUNTS.has(key) && Number.isInteger(value)) return String(value);
  if (key === "percent" || key === "valid_percent") return value.toFixed(1);
  const size = Math.abs(value);
  if (size > 0 && size < 0.001) return Number(value.toPrecision(2)).toLocaleString("en-US", { maximumSignificantDigits: 2, useGrouping: false });
  const text = value.toFixed(size >= 100 ? 2 : 3);
  return Number(text) === 0 ? text.replace("-", "") : text;
}

export function buildReport(result: DataAnalysisResult, locale: Locale): AnalysisReport {
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const label = (l: ResultLabel) =>
    l.names.length > 0 ? l.names.join(" - ") : WORDS[l.key] ? L(WORDS[l.key]) : l.key;
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const at = (t: ResultTable | undefined, row: number, col: string): number | null => {
    const c = t?.columns.findIndex((x) => x.key === col) ?? -1;
    return c < 0 ? null : (t?.rows[row]?.cells[c] ?? null);
  };
  const num = (key: string, v: number | null) => ltr(formatNumber(key, v), locale);
  const pText = (p: number) => {
    const s = formatP(p);
    return ltr(/^[<>]/.test(s) ? `p ${s}` : `p = ${s}`, locale);
  };
  const say = (enText: string, arText: string) => paragraphs.push(locale === "ar" ? arText : enText);
  const paragraphs: string[] = [];
  const outcome = result.outcome ?? "";

  const notEnough = (enWhat: string, arWhat: string) =>
    [
      `There is no sufficient evidence of ${enWhat}. This does not prove that there is none.`,
      `لا توجد أدلة كافية على وجود ${arWhat}. وهذا لا يثبت عدم وجوده.`,
    ] as const;

  if (result.analysis === "descriptives") {
    const t = find("descriptives");
    t?.rows.slice(0, 5).forEach((row, i) => {
      const [m, s] = [num("mean", at(t, i, "mean")), num("sd", at(t, i, "sd"))];
      say(
        `The average of “${label(row.label)}” is ${m} (SD ${s || "not available"}).`,
        `متوسط «${label(row.label)}» هو ${m} بانحراف معياري ${s || "غير متاح"}.`,
      );
    });
  }

  if (result.analysis === "compare_groups") {
    const groups = find("group_stats");
    const tTest = find("t_test");
    const p = tTest ? at(tTest, 0, "p") : at(find("welch_anova"), 0, "p");
    if (tTest && groups && p !== null) {
      const [a, b] = groups.rows.map((r) => label(r.label));
      const diff = at(tTest, 0, "diff") ?? 0;
      const d = at(find("effect_size"), 0, "value");
      if (p < 0.05) {
        say(
          `The average of “${outcome}” is ${diff > 0 ? "higher" : "lower"} in “${a}” than in “${b}”, and the difference is statistically significant (${pText(p)}).`,
          `متوسط «${outcome}» في مجموعة «${a}» ${diff > 0 ? "أعلى" : "أقل"} منه في مجموعة «${b}»، والفرق دال إحصائيًا (${pText(p)}).`,
        );
        if (d !== null && Math.abs(d) < SMALL_D) {
          say("The difference is small. Judge whether it matters in practice.", "لكن الفرق صغير، فاحكم على أهميته العملية.");
        }
      } else {
        const [e, r] = notEnough("a difference between the two groups", "فرق بين المجموعتين");
        say(`${e} (${pText(p)})`, `${r} (${pText(p)})`);
      }
    } else if (p !== null) {
      if (p < 0.05) {
        say(
          `The average of “${outcome}” is not the same in all groups (${pText(p)}).`,
          `متوسط «${outcome}» ليس متساويًا في كل المجموعات (${pText(p)}).`,
        );
        const post = find("games_howell");
        const pairs = post?.rows.filter((_, i) => (at(post, i, "p") ?? 1) < 0.05).map((r) => label(r.label)) ?? [];
        if (pairs.length > 0) {
          say(`The pairs that differ: ${pairs.join("; ")}.`, `الأزواج التي بينها فرق: ${pairs.join("، ")}.`);
        } else {
          say("No single pair of groups differs clearly on its own.", "لكن لا يوجد زوج بعينه بينه فرق واضح.");
        }
      } else {
        const [e, r] = notEnough("a difference between the groups", "فرق بين المجموعات");
        say(`${e} (${pText(p)})`, `${r} (${pText(p)})`);
      }
    }
  }

  if (result.analysis === "correlation") {
    const t = find("correlation_pairs");
    const col = t?.columns.some((c) => c.key === "p_holm") ? "p_holm" : "p";
    const strong = t?.rows.map((row, i) => ({ row, r: at(t, i, "r") ?? 0, p: at(t, i, col) ?? 1 })) ?? [];
    const found = strong.filter((x) => x.p < 0.05);
    found.slice(0, 8).forEach(({ row, r, p }) => {
      const [a, b] = row.label.names;
      const small = Math.abs(r) < SMALL_R;
      say(
        `“${a}” and “${b}” ${r > 0 ? "tend to go up together" : "move in opposite directions"} (r = ${num("r", r)}, ${pText(p)}).${small ? " The relationship is very weak." : ""}`,
        `«${a}» و«${b}» ${r > 0 ? "يزيدان معًا في الغالب" : "يتحركان في اتجاهين متعاكسين في الغالب"} (${ltr(`r = ${formatNumber("r", r)}`, locale)}، ${pText(p)}).${small ? " لكن العلاقة ضعيفة جدًا." : ""}`,
      );
    });
    if (found.length > 8) say("The rest are in the table.", "والباقي في الجدول.");
    if (found.length === 0) say(...notEnough("a relationship", "علاقة"));
    else say("A relationship does not mean that one causes the other.", "وجود علاقة لا يعني أن أحدهما سبب للآخر.");
    if (col === "p_holm") {
      say(
        `${strong.length} relationships were tested together, so these p-values are adjusted (Holm).`,
        `تم اختبار ${strong.length} علاقات معًا، ولذلك تم تعديل القيم الاحتمالية بطريقة هولم.`,
      );
    }
  }

  if (result.analysis === "regression") {
    const r2 = at(find("model"), 0, "r2");
    const p = at(find(result.robust ? "robust_test" : "anova"), 0, "p");
    if (r2 !== null && p !== null) {
      const share = ltr(`${(100 * r2).toFixed(1)}%`, locale);
      if (p < 0.05) {
        say(
          `Together, these factors account for ${share} of the differences in “${outcome}” (${pText(p)}).`,
          `ترتبط هذه العوامل معًا بنسبة ${share} من التباين في «${outcome}» (${pText(p)}).`,
        );
        const t = find("coefficients");
        const names = t?.rows
          .filter((r, i) => r.label.key !== "constant" && (at(t, i, "p") ?? 1) < 0.05)
          .map((r) => label(r.label));
        if (names && names.length > 0) {
          say(
            `Factors related to it when the others are held constant: ${names.join("; ")}.`,
            `العوامل المرتبطة بها مع تثبيت باقي العوامل: ${names.join("، ")}.`,
          );
        }
        say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
      } else {
        const [e, r] = notEnough("a relationship between these factors and the result", "علاقة بين هذه العوامل والنتيجة");
        say(`${e} (${pText(p)})`, `${r} (${pText(p)})`);
      }
    }
  }

  if (result.analysis === "reliability") {
    const alpha = at(find("reliability"), 0, "alpha");
    if (alpha !== null) {
      const a = num("alpha", alpha);
      if (alpha > HIGH_ALPHA) {
        say(`Alpha is ${a}, which is very high. Some items may repeat each other.`, `قيمة ألفا ${a}، وهي مرتفعة جدًا. قد تكون بعض الفقرات مكررة المعنى.`);
      } else if (alpha >= LOW_ALPHA) {
        say(`Alpha is ${a}, above the usual guideline of 0.70.`, `قيمة ألفا ${a}، وهي أعلى من الحد الإرشادي المعتاد ${ltr("0.70", locale)}.`);
      } else {
        say(
          `Alpha is ${a}, below the usual guideline of 0.70. Axes with few items usually score lower.`,
          `قيمة ألفا ${a}، وهي أقل من الحد الإرشادي المعتاد ${ltr("0.70", locale)}. المحاور قليلة الفقرات تكون قيمتها أقل في العادة.`,
        );
      }
      if (result.rowsUsed < 30) say("With fewer than 30 people, this value is not stable.", "عدد الأشخاص أقل من 30، لذلك هذه القيمة غير مستقرة.");
    }
  }

  const noteNames = (code: string) =>
    result.notes.filter((n) => n.code === code).map((n) => n.detail.names[0] ?? n.detail.key);
  const NOTES: Record<string, (names: string) => Pair> = {
    tiny_groups: () => ["A group has fewer than 5 people. Use this result as a description only.", "توجد مجموعة فيها أقل من 5 أشخاص. استخدم النتيجة للوصف فقط."],
    small_groups: () => ["A group has fewer than 10 people. The confidence interval matters more than the p-value.", "توجد مجموعة فيها أقل من 10 أشخاص. فترة الثقة هنا أهم من القيمة الاحتمالية."],
    group_without_spread: (x) => [`Everyone in “${x}” has the same value, so Welch's test is not available.`, `كل القيم في مجموعة «${x}» متساوية، لذلك لا يتوفر اختبار ولش.`],
    reversed_item: (x) => [`These items go against the rest: ${x}. They may be worded in reverse, so check their text.`, `هذه الفقرات تسير عكس باقي الفقرات: ${x}. قد تكون صياغتها عكسية، فراجع نصها.`],
    weak_item: (x) => [`These items are only weakly linked to the rest: ${x}. Review their meaning.`, `هذه الفقرات ارتباطها بالباقي ضعيف: ${x}. راجع معناها.`],
    reference_group: (x) => [`Text groups are compared with: ${x}.`, `تتم مقارنة الفئات بالفئة المرجعية: ${x}.`],
    raised_vif: (x) => [`“${x}” overlaps with the other factors.`, `عامل «${x}» يتداخل مع العوامل الأخرى.`],
    high_vif: (x) => [`“${x}” overlaps strongly with the other factors, so their separate values are not dependable.`, `عامل «${x}» يتداخل بشدة مع العوامل الأخرى، لذلك لا يُعتمد على قيمة كل عامل وحده.`],
    few_rows_per_predictor: (x) => [`The sample is small for this many factors. About ${x} people are advised.`, `العينة صغيرة بالنسبة إلى عدد العوامل. العدد المقترح ${x} شخصًا تقريبًا.`],
  };
  for (const [code, text] of Object.entries(NOTES)) {
    const names = noteNames(code);
    if (names.length > 0) paragraphs.push(L(text(names.join(locale === "ar" ? "، " : ", "))));
  }

  const tables = result.tables.map((t) => {
    const subject = t.subject ? `: ${label(t.subject)}` : "";
    return {
      title: `${TABLES[t.id] ? L(TABLES[t.id]) : t.id}${subject}`,
      headers: ["", ...t.columns.map(label)],
      rows: t.rows.map((row) => [label(row.label), ...row.cells.map((v, i) => formatNumber(t.columns[i].key, v))]),
    };
  });

  const excluded = result.rowsTotal - result.rowsUsed;
  const footnotes = [
    locale === "ar"
      ? `عدد الصفوف في الملف: ${result.rowsTotal}. المستخدم: ${result.rowsUsed}. المستبعد لنقص الإجابات: ${excluded}.`
      : `Rows in the file: ${result.rowsTotal}. Used: ${result.rowsUsed}. Left out for missing answers: ${excluded}.`,
  ];
  if (excluded > MANY_EXCLUDED * result.rowsTotal) {
    footnotes.push(
      L(["More than 5% of the rows were left out. Check that these people are not different from the rest.", "تم استبعاد أكثر من 5% من الصفوف. تأكد أن أصحابها لا يختلفون عن الباقين."]),
    );
  }
  if (find("effect_size")?.rows.some((r) => r.label.key === "cohen_d")) {
    footnotes.push(L(["Cohen's d: first group minus second, divided by the pooled standard deviation.", "كوهين د: المجموعة الأولى ناقص الثانية، مقسومًا على الانحراف المعياري المشترك."]));
  }
  if (result.analysis === "correlation") {
    const name = result.method === "pearson" ? L(["Pearson correlation.", "معامل ارتباط بيرسون."]) : L(["Spearman correlation.", "معامل ارتباط سبيرمان."]);
    const rows = result.completeRows
      ? L(["Only people who answered every chosen column are included.", "الحساب لمن أجاب عن كل الأعمدة المختارة فقط."])
      : L(["Each pair uses everyone who answered both.", "كل زوج محسوب لكل من أجاب عن العمودين."]);
    footnotes.push(`${name} ${rows}`);
  }
  if (result.robust) {
    footnotes.push(
      L([
        "The standard errors, t, p and intervals of the coefficients are robust (HC3), and allow the spread to differ between people. The analysis of variance table is the usual one.",
        "الأخطاء المعيارية وقيم ت والقيم الاحتمالية وفترات الثقة في جدول المعاملات متينة (HC3)، ولا تفترض تساوي التشتت بين الأشخاص. أما جدول تحليل التباين فهو الجدول المعتاد.",
      ]),
    );
  }
  if (result.analysis === "descriptives" && find("descriptives")) {
    footnotes.push(L(["Quartiles use definition 6, the one SPSS documents.", "الربيعات محسوبة بالتعريف السادس، وهو المذكور في وثائق SPSS."]));
  }
  if (result.missingCodes.length > 0) {
    const codes = result.missingCodes.map((m) => `${m.column} (${ltr(String(m.value), locale)})`).join(locale === "ar" ? "، " : ", ");
    footnotes.push(locale === "ar" ? `قيم اعتُبرت بلا إجابة: ${codes}.` : `Values treated as no answer: ${codes}.`);
  }
  const sheet = result.sheet ? ` (${result.sheet})` : "";
  const day = result.ranAt.slice(0, 10);
  const hash = result.fileSha256.slice(0, 12);
  footnotes.push(
    locale === "ar"
      ? `الملف: ${result.fileName}${sheet}، بصمته ${ltr(hash, locale)}. الحساب ببرنامج R إصدار ${ltr(result.rVersion, locale)} وThesis Studio إصدار ${ltr(result.appVersion, locale)} بتاريخ ${ltr(day, locale)}.`
      : `File: ${result.fileName}${sheet}, fingerprint ${hash}. Calculated with R ${result.rVersion} and Thesis Studio ${result.appVersion} on ${day}.`,
  );

  const about = [result.outcome, result.group].filter(Boolean).join(locale === "ar" ? " حسب " : " by ");
  return { locale, title: about ? `${L(TITLES[result.analysis])}: ${about}` : L(TITLES[result.analysis]), paragraphs, tables, footnotes };
}
