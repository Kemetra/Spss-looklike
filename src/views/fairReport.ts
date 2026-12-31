import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";

import { hasImpossibleSolution, impossibleSteps } from "./semReport";

/** Words and sentences for "is the comparison fair?": does a questionnaire measure the same in every group (measurement invariance)? */
type Pair = readonly [en: string, ar: string];

export const FAIR_TITLE: Pair = ["Is the comparison fair?", "هل المقارنة عادلة؟"];

export const FAIR_TABLES: Record<string, Pair> = {
  fair_groups: ["The groups", "المجموعات"],
  fair_steps: ["How well the model fits at each step", "ملاءمة النموذج في كل خطوة"],
  fair_changes: ["What each step costs, against the one before it", "ما تكلفه كل خطوة مقارنة بما قبلها"],
  fair_loadings: ["Items in each group, free to differ (standardised loadings)", "الفقرات في كل مجموعة مع السماح بالاختلاف (التشبعات المعيارية)"],
  fair_items_loadings: ["Which items are linked differently to their axis?", "أي الفقرات يختلف ارتباطها بمحورها؟"],
  fair_items_intercepts: ["Which items are answered higher or lower at the same level of the axis?", "أي الفقرات تختلف إجاباتها عند نفس مستوى المحور؟"],
  fair_means: ["Averages of the axes against the first group", "متوسطات المحاور مقارنة بالمجموعة الأولى"],
};

/** The rows of the steps. These short words mean other things in the tables of other analyses. */
const STEPS: Record<string, Pair> = {
  pattern: ["1. Same axes and items", "1. نفس المحاور والفقرات (Configural)"],
  loadings: ["2. And equal loadings", "2. ومعها تساوي التشبعات (Metric)"],
  intercepts: ["3. And equal starting points", "3. ومعها تساوي نقاط البداية (Scalar)"],
  errors: ["4. And equal errors", "4. ومعها تساوي الأخطاء (Strict)"],
};
export const FAIR_WORDS: Record<string, Pair> = {
  cfi_change: ["Change in CFI", "التغير في CFI"],
  rmsea_change: ["Change in RMSEA", "التغير في RMSEA"],
  srmr_change: ["Change in SRMR", "التغير في SRMR"],
};

const HEADINGS: Record<string, Pair> = {
  "fair_changes|chi2": ["Rise in chi-square", "الزيادة في مربع كاي"],
  "fair_changes|df": ["Rise in df", "الزيادة في درجات الحرية"],
  "fair_items_loadings|change": ["Second group minus the first", "المجموعة الثانية ناقص الأولى"],
  "fair_items_intercepts|change": ["Second group minus the first", "المجموعة الثانية ناقص الأولى"],
  "fair_means|diff": ["Difference", "الفرق"],
  "fair_means|se": ["Std. Error", "الخطأ المعياري"],
  "fair_means|z": ["z", "z"],
  "fair_means|d": ["Difference in standard deviations", "الفرق بالانحراف المعياري"],
};
/** The name of a column or a row where the shared words do not fit; undefined elsewhere. */
export const fairLabel = (table: string, l: ResultLabel, side: "column" | "row"): Pair | undefined =>
  side === "column" ? HEADINGS[`${table}|${l.key}`] : ["fair_steps", "fair_changes"].includes(table) ? STEPS[l.key] : undefined;

/**
 * Usual guides for what a step may cost (Cheung & Rensvold, 2002; Chen, 2007). A step fails when CFI falls and RMSEA rises by more than this.
 * One of them alone leaves it open: with 100 people in a group that happened in 11 of 100 samples from groups that were alike, and both in 5.
 */
const MOST_CFI_FALL = 0.01;
const MOST_RMSEA_RISE = 0.015;
/** The looser guides for the fit of one model, as in `semReport.ts`. */
const FAIR = { cfi: 0.9, rmsea: 0.08, srmr: 0.08 };
const ITEMS_NAMED = 3;

type Step = "loadings" | "intercepts" | "errors";
/** `open`: the two guides disagree. */
export type Holds = boolean | "open" | null;

const cell = (t: ResultTable | undefined, row: string, column: string): number | null =>
  t?.rows.find((r) => r.label.key === row)?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

/** Whether a step holds by the usual guides, from what it costs beside the one before; null when it could not be calculated. */
export function stepHolds(changes: ResultTable | undefined, step: Step): Holds {
  const [cfi, rmsea] = ["cfi_change", "rmsea_change"].map((c) => cell(changes, step, c));
  if (cfi === null) return null;
  const near = cfi >= -MOST_CFI_FALL;
  // A pattern with nothing left to test has no RMSEA of its own to compare with.
  if (rmsea === null) return near;
  return near === rmsea <= MOST_RMSEA_RISE ? near : "open";
}

/** What the usual guides say about each step; null for a step that could not be calculated. */
export function fairSteps(result: DataAnalysisResult) {
  const [steps, changes] = ["fair_steps", "fair_changes"].map((id) => result.tables.find((t) => t.id === id));
  const outside = (Object.keys(FAIR) as (keyof typeof FAIR)[]).filter((k) => {
    const v = cell(steps, "pattern", k);
    return v !== null && (k === "cfi" ? v < FAIR[k] : v > FAIR[k]);
  });
  const [loadings, intercepts, errors] = (["loadings", "intercepts", "errors"] as const).map((step) => stepHolds(changes, step));
  const doubtful = hasImpossibleSolution(result);
  const pattern = outside.length === 0 && !doubtful;
  return { outside, pattern, loadings, intercepts, errors, relationships: pattern && loadings === true, averages: pattern && loadings === true && intercepts === true };
}

/** Reference by level: "V9=2" has the name of the group last. */
export const groupName = (l: ResultLabel) => l.names[l.names.length - 1] ?? l.key;

interface Tools {
  locale: "ar" | "en";
  pText: (p: number) => string;
  ltr: (s: string) => string;
  format: (key: string, v: number | null) => string;
}

export function describeFair(result: DataAnalysisResult, { locale, pText, ltr, format }: Tools) {
  const paragraphs: string[] = [];
  const footnotes: string[] = [];
  const cautions: string[] = [];
  if (result.analysis !== "fairness") return { paragraphs, footnotes, cautions };
  const ar = locale === "ar";
  const say = (en: string, arabic: string) => void paragraphs.push(ar ? arabic : en);
  const warn = (en: string, arabic: string) => (say(en, arabic), void cautions.push(ar ? arabic : en));
  const foot = (en: string, arabic: string) => void footnotes.push(ar ? arabic : en);
  const quote = (n: string) => (ar ? `«${n}»` : `“${n}”`);
  const list = (names: string[]) => names.map(quote).join(ar ? "، " : ", ");
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const noted = (code: string) => result.notes.find((n) => n.code === code)?.detail;
  const steps = find("fair_steps");
  const changes = find("fair_changes");
  const state = fairSteps(result);
  const released = result.structure?.released ?? [];
  const measure = (k: string, v: number | null) => ltr(`${k.toUpperCase()}\u00a0=\u00a0${format(k, v)}`);
  const cost = (step: Step) => {
    const p = cell(changes, step, "p");
    const parts = [ltr(`ΔCFI\u00a0=\u00a0${format("cfi", cell(changes, step, "cfi_change"))}`), ltr(`ΔRMSEA\u00a0=\u00a0${format("rmsea", cell(changes, step, "rmsea_change"))}`)];
    return [...parts, ...(p === null ? [] : [pText(p)])].join(ar ? "، " : ", ");
  };
  /** The items that stand out most at a step, after allowing for how many were tested. */
  const apart = (step: "loadings" | "intercepts") => {
    const t = find(`fair_items_${step}`);
    return (t?.rows ?? [])
      .filter((r) => (cell(t, r.label.key, "p_holm") ?? 1) < 0.05)
      .sort((a, b) => (cell(t, b.label.key, "chi2") ?? 0) - (cell(t, a.label.key, "chi2") ?? 0))
      .slice(0, ITEMS_NAMED)
      .map((r) => r.label.names[0] ?? r.label.key);
  };
  const unclear = (step: Step, en: string, arabic: string) =>
    say(`${en}: not clear (${cost(step)}). One of the two guides is passed and the other is not.`, `${arabic}: غير واضح (${cost(step)}). أحد المؤشرين تجاوز حده والآخر لم يتجاوزه.`);
  const standOut = (step: "loadings" | "intercepts") => {
    const names = apart(step);
    if (names.length > 0) say(`The items that differ most: ${list(names)}.`, `أكثر الفقرات اختلافًا: ${list(names)}.`);
    else say("No single item stands out; the difference is spread over them.", "لا توجد فقرة بعينها تظهر وحدها، فالاختلاف موزع على الفقرات.");
  };

  // The first step that came to such a solution; a result from before the app looked at every step has the note for the first alone.
  const failed = impossibleSteps(result);
  const [at, atAr] = failed[0] === "loadings" ? [" when the loadings are held equal", " عند تثبيت تساوي التشبعات"] : failed[0] === "intercepts" ? [" when the starting points of the items are held equal", " عند تثبيت تساوي نقاط بداية الفقرات"] : ["", ""];
  const negative = noted("negative_variance");
  if (negative) {
    const name = quote(negative.names.join(" "));
    say(
      `Do not rely on this result yet: the variance of ${name} came out below zero in one of the groups${at}, which cannot be. It often comes from a small group, or an axis with only two items.`,
      `لا تعتمد على هذه النتيجة بعد: تباين ${name} خرج أقل من الصفر في إحدى المجموعات${atAr}، وهذا غير ممكن. السبب في العادة مجموعة صغيرة، أو محور له فقرتان فقط.`,
    );
  } else if (hasImpossibleSolution(result)) {
    say(
      `Do not rely on this result yet: the relationships between the axes or the errors of the items came out in one of the groups${at} so that they cannot all be true at once. It often comes from a small group, or from axes that say nearly the same.`,
      `لا تعتمد على هذه النتيجة بعد: خرجت ارتباطات المحاور أو أخطاء الفقرات في إحدى المجموعات${atAr} بحيث لا يمكن أن تكون كلها صحيحة معًا. السبب في العادة مجموعة صغيرة، أو محاور تقول الشيء نفسه تقريبًا.`,
    );
  }

  // The answer first: what may be compared.
  if (state.averages) {
    say(
      "By the usual guides the comparison is fair: the items work alike in the groups, so their averages on these axes can be compared.",
      "حسب الحدود الإرشادية المعتادة المقارنة عادلة: الفقرات تعمل بنفس الطريقة في المجموعات، فيمكن مقارنة متوسطاتها في هذه المحاور.",
    );
  } else if (state.outside.length > 0) {
    const values = state.outside.map((k) => measure(k, cell(steps, "pattern", k))).join(ar ? "، " : ", ");
    say(
      `The axes themselves do not fit these groups well enough (${values}), so the next steps say little. Look at the model of the axes first.`,
      `المحاور نفسها لا تطابق إجابات هذه المجموعات بقدر كافٍ (${values})، لذلك فالخطوات التالية لا تقول الكثير. راجع نموذج المحاور أولًا.`,
    );
  } else if (state.relationships) {
    say(
      "Partly fair: relationships between these axes can be compared between the groups, but there is no sufficient support for comparing their averages.",
      "المقارنة عادلة جزئيًا: يمكن مقارنة علاقات هذه المحاور بين المجموعات، لكن لا يوجد سند كافٍ لمقارنة متوسطاتها.",
    );
  } else if (state.pattern && state.loadings === "open") {
    say(
      "It is not clear whether the comparison is fair: the two usual guides disagree about whether the items are linked to their axes alike in the groups. Until more people answer, take a difference between the groups with caution.",
      "ليس واضحًا هل المقارنة عادلة: المؤشران المعتادان لا يتفقان على أن ارتباط الفقرات بمحاورها واحد في المجموعات. وحتى يجيب عدد أكبر، يُؤخذ أي فرق بين المجموعات بحذر.",
    );
  } else if (state.pattern) {
    say(
      "There is no sufficient support for a fair comparison: the items are not linked to their axes alike in the groups. A difference between the groups may come from the questionnaire itself.",
      "لا يوجد سند كافٍ لمقارنة عادلة: ارتباط الفقرات بمحاورها ليس واحدًا في المجموعات. وقد يكون الفرق بين المجموعات من الاستبيان نفسه.",
    );
  }

  if (noted("pattern_not_tested")) {
    say("With so few items the first step always fits, so it was not tested.", "مع هذا العدد القليل من الفقرات تطابق الخطوة الأولى البيانات دائمًا، فلم تُختبر.");
  }
  const names: Record<Step, readonly [string, string]> = { loadings: ["Equal loadings", "تساوي التشبعات"], intercepts: ["Equal starting points of the items", "تساوي نقاط بداية الفقرات"], errors: ["Equal errors", "تساوي الأخطاء"] };
  const spare = [" Comparing the averages of the axes does not need it.", " ومقارنة متوسطات المحاور لا تحتاج إليها."];
  /** A step is judged by what it costs beside the one before, so it says nothing when either of the two is impossible. And it stands on all that come before. */
  const saysNothing = (step: Step, before: string, earlier: string[] = []): boolean => {
    const [name, arabic] = names[step];
    const [more, moreAr] = step === "errors" ? spare : ["", ""];
    if (failed.includes(step)) warn(`${name}: this step came to numbers that cannot be right together, so it says nothing.${more}`, `${arabic}: انتهت هذه الخطوة إلى أرقام لا يمكن أن تكون صحيحة معًا، فلا تدل على شيء.${moreAr}`);
    else if (failed.includes(before)) warn(`${name}: this step is compared with the one before it, whose numbers cannot be right together, so it says nothing.${more}`, `${arabic}: تُقارن هذه الخطوة بالخطوة السابقة لها، وأرقام السابقة لا يمكن أن تكون صحيحة معًا، فلا تدل على شيء.${moreAr}`);
    else if (earlier.some((s) => failed.includes(s))) warn(`${name}: this step stands on one whose numbers cannot be right together, so it says nothing by itself.${more}`, `${arabic}: هذه الخطوة مبنية على خطوة أرقامها لا يمكن أن تكون صحيحة معًا، فلا معنى لها وحدها.${moreAr}`);
    else return false;
    return true;
  };
  if (state.loadings !== null && !saysNothing("loadings", "pattern")) {
    if (state.loadings === "open") {
      unclear("loadings", "Equal loadings", "تساوي التشبعات");
      standOut("loadings");
    } else if (state.loadings) say(`Equal loadings: supported (${cost("loadings")}).`, `تساوي التشبعات: مدعوم (${cost("loadings")}).`);
    else {
      say(`Equal loadings: not supported (${cost("loadings")}).`, `تساوي التشبعات: غير مدعوم (${cost("loadings")}).`);
      standOut("loadings");
    }
  }
  if (state.intercepts !== null && !saysNothing("intercepts", "loadings", ["pattern"])) {
    if (state.intercepts === "open") {
      unclear("intercepts", "Equal starting points of the items", "تساوي نقاط بداية الفقرات");
      if (state.loadings === true) standOut("intercepts");
    } else if (state.intercepts) say(`Equal starting points of the items: supported (${cost("intercepts")}).`, `تساوي نقاط بداية الفقرات: مدعوم (${cost("intercepts")}).`);
    else {
      say(
        `Equal starting points of the items: not supported (${cost("intercepts")}). People at the same level of an axis answer some items differently, depending on their group.`,
        `تساوي نقاط بداية الفقرات: غير مدعوم (${cost("intercepts")}). فمن هم عند نفس مستوى المحور تختلف إجاباتهم عن بعض الفقرات حسب مجموعتهم.`,
      );
      if (state.loadings === true) standOut("intercepts");
    }
  }
  if (state.errors !== null && !saysNothing("errors", "intercepts", ["pattern", "loadings"])) {
    if (state.errors === "open") unclear("errors", "Equal errors", "تساوي الأخطاء");
    else if (state.errors && state.intercepts !== true) {
      say(
        `Equal errors: making them equal costs little more (${cost("errors")}), but this step stands on one that has no clear support, so it says nothing by itself.`,
        `تساوي الأخطاء: لا يضيف فرقًا يُذكر (${cost("errors")})، لكن هذه الخطوة مبنية على خطوة ليس لها دعم واضح، فلا معنى لها وحدها.`,
      );
    } else if (state.errors) say(`Equal errors: supported too (${cost("errors")}).`, `تساوي الأخطاء: مدعوم أيضًا (${cost("errors")}).`);
    else say(`Equal errors: not supported (${cost("errors")}). Comparing the averages of the axes does not need this step.`, `تساوي الأخطاء: غير مدعوم (${cost("errors")}). ومقارنة متوسطات المحاور لا تحتاج إلى هذه الخطوة.`);
  }
  const missing = noted("fair_step_missing");
  if (missing) say("The calculation did not settle on an answer for the next step, so the steps stop here.", "لم يصل الحساب إلى نتيجة ثابتة للخطوة التالية، لذلك تتوقف الخطوات هنا.");

  const holding = (h: Holds) => h === true || h === null;
  if (state.pattern && !(holding(state.loadings) && holding(state.intercepts)) && released.length === 0) {
    say(
      "If the wording or the meaning of an item explains the difference, you can let that item differ and run the analysis again. Do it for one item at a time, starting with the first one named here, and say in the thesis that you did it after seeing the data.",
      "إذا كانت صياغة فقرة أو معناها يفسر الاختلاف، يمكنك السماح لها بالاختلاف وإعادة التحليل. اسمح لفقرة واحدة في كل مرة، وابدأ بأول فقرة مذكورة هنا، واذكر في الرسالة أنك فعلته بعد رؤية البيانات.",
    );
  }
  if (released.length > 0) {
    warn(
      `These items may differ between the groups, so the comparison rests on the others: ${list(released)}. Report this, because items chosen after seeing the data make the result look better than it is.`,
      `هذه الفقرات مسموح لها بالاختلاف بين المجموعات، فالمقارنة تعتمد على باقي الفقرات: ${list(released)}. اذكر ذلك، لأن اختيار الفقرات بعد رؤية البيانات يجعل النتيجة تبدو أفضل من حقيقتها.`,
    );
  }

  const means = result.tables.filter((t) => t.id === "fair_means");
  if (means.length > 0) {
    const first = quote(noted("reference_group")?.names.slice(-1)[0] ?? "");
    if (state.averages) {
      for (const t of means) {
        const group = quote(t.subject ? groupName(t.subject) : "");
        for (const r of t.rows) {
          const [p, d] = [cell(t, r.label.key, "p_holm") ?? cell(t, r.label.key, "p"), cell(t, r.label.key, "d")];
          const axis = quote(r.label.names[0] ?? r.label.key);
          if (p === null || d === null) continue;
          if (p >= 0.05) say(`${axis}: there is no sufficient evidence that ${group} and ${first} differ (${pText(p)}).`, `${axis}: لا توجد أدلة كافية على فرق بين ${group} و${first} (${pText(p)}).`);
          else {
            const size = ltr(format("d", Math.abs(d)));
            say(`${axis}: ${group} is ${d > 0 ? "higher" : "lower"} than ${first} by ${size} standard deviations (${pText(p)}).`, `${axis}: ${group} ${d > 0 ? "أعلى" : "أقل"} من ${first} بمقدار ${size} انحراف معياري (${pText(p)}).`);
          }
        }
      }
    } else {
      warn(
        "The table of averages is shown for completeness. Do not draw a conclusion from it before the steps above are supported.",
        "جدول المتوسطات معروض للاكتمال فقط. لا تستنتج منه شيئًا قبل أن تُدعم الخطوات السابقة.",
      );
    }
  }

  const small = result.notes.filter((n) => n.code === "small_fair_group").map((n) => groupName(n.detail));
  if (small.length > 0) warn(`Fewer than 100 people in: ${list(small)}. With small groups, real differences between them are easily missed.`, `أقل من 100 شخص في: ${list(small)}. ومع المجموعات الصغيرة يسهل ألا تظهر فروق حقيقية بينها.`);

  foot(
    "Guides for a step (Cheung and Rensvold, 2002; Chen, 2007): CFI falls by 0.010 at most, and RMSEA rises by 0.015 at most. A step is not supported when both are passed, and not clear when only one is. They are guides and not laws, made for groups of about 300 and more; in smaller groups they are often passed by chance. The chi-square test of a step finds even small differences in large samples.",
    `الحدود الإرشادية لكل خطوة (Cheung & Rensvold, 2002؛ Chen, 2007): ألا يقل ${ltr("CFI")} بأكثر من ${ltr("0.010")}، وألا يزيد ${ltr("RMSEA")} بأكثر من ${ltr("0.015")}. تكون الخطوة غير مدعومة إذا تجاوزت الحدين معًا، وغير واضحة إذا تجاوزت واحدًا فقط. هذه إرشادات وليست قوانين، وُضعت لمجموعات من 300 شخص تقريبًا فأكثر، وفي المجموعات الأصغر يكثر تجاوزها بالصدفة. واختبار مربع كاي للخطوة يكشف حتى الفروق الصغيرة في العينات الكبيرة.`,
  );
  foot(
    "Method: multi-group confirmatory factor analysis with averages, by maximum likelihood. Chi-square uses the number of people, and RMSEA is multiplied by the square root of the number of groups. The groups are taken for different people: the same people at two times, or the two people of a pair, are no such groups.",
    `الطريقة: التحليل العاملي التوكيدي متعدد المجموعات مع المتوسطات، بالأرجحية العظمى (Maximum likelihood). يستخدم مربع كاي عدد الأشخاص، ويُضرب ${ltr("RMSEA")} في الجذر التربيعي لعدد المجموعات. وتُعتبر المجموعات أشخاصًا مختلفين، فالأشخاص أنفسهم في مرتين، أو شخصا الزوج الواحد، ليسوا مجموعتين بهذا المعنى.`,
  );
  if (find("fair_items_loadings") || find("fair_items_intercepts")) {
    foot(
      "Items: how much chi-square would fall if that item alone could differ (score test), with p corrected for the number of items (Holm).",
      "الفقرات: مقدار نقص مربع كاي لو سُمح لهذه الفقرة وحدها بالاختلاف (Score test)، مع تصحيح القيمة الاحتمالية حسب عدد الفقرات (هولم).",
    );
  }
  if (means.length > 0) {
    foot(
      "The averages of the axes are at zero in the first group, in the units of the first item of each axis. They come from the third step.",
      "متوسطات المحاور تساوي صفرًا في المجموعة الأولى، بوحدة أول فقرة في كل محور. وهي محسوبة من الخطوة الثالثة.",
    );
  }
  return { paragraphs, footnotes, cautions };
}
