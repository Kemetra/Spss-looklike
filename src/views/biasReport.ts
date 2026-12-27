import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for common-method bias: could one way of answering, and not the axes, stand behind the answers? */
type Pair = readonly [en: string, ar: string];

export const BIAS_TITLE: Pair = ["One way of answering? (common-method bias)", "هل أثرت طريقة القياس الواحدة؟ (تحيز الطريقة المشتركة)"];

export const BIAS_TABLES: Record<string, Pair> = {
  one_factor: ["One factor behind all the items (Harman's test)", "عامل واحد وراء كل الفقرات (اختبار هارمان)"],
  axis_overlap: ["Overlap of each axis with all the others (full collinearity)", "تداخل كل محور مع كل المحاور الأخرى (Full collinearity)"],
  axis_bias: ["How strong would the bias have to be?", "ما قوة التحيز التي تكفي لتفسير العلاقة؟"],
};
export const BIAS_WORDS: Record<string, Pair> = {
  one_component: ["As a principal component", "كمكوّن رئيسي (Principal component)"],
  one_axis: ["As a common factor", "كعامل مشترك (Principal axis)"],
  needed: ["Shared correlation that would be enough", "الارتباط المشترك الذي يكفي"],
};
const HEADINGS: Record<string, Pair> = {
  "one_factor|percent": ["% of the variance of the items", "% من تباين الفقرات"],
  "one_factor|eigenvalue": ["Eigenvalue", "الجذر الكامن"],
  "axis_overlap|items": ["Items", "عدد الفقرات"],
  "axis_overlap|r2": ["R² from the other axes", "R² من باقي المحاور"],
};
export const biasHeading = (table: string, column: string): Pair | undefined => HEADINGS[`${table}|${column}`];
/** Their rows are pairs of axes without a direction. */
export const BIAS_PAIRS = ["axis_bias"];

/** The usual limits: half of the variance for Harman's test, and 3.3 for the overlap (Kock, 2015). */
export const HALF = 50;
export const MOST_OVERLAP = 3.3;

const values = (t: ResultTable | undefined, column: string) => {
  const at = t?.columns.findIndex((c) => c.key === column) ?? -1;
  return (t?.rows ?? []).flatMap((r) => (at < 0 || r.cells[at] === null ? [] : [{ label: r.label, value: r.cells[at] as number }]));
};
type Found = { label: ResultLabel; value: number };
const most = (all: Found[]) => all.reduce<Found | null>((best, x) => (best && best.value >= x.value ? best : x), null);
const least = (all: Found[]) => all.reduce<Found | null>((best, x) => (best && best.value <= x.value ? best : x), null);

/** What the usual limits say; null for a number that is not there. */
export function biasChecks(result: DataAnalysisResult) {
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const share = values(find("one_factor"), "percent").find((x) => x.label.key === "one_component")?.value ?? null;
  const overlap = most(values(find("axis_overlap"), "vif"));
  // Read as it is shown: 49.97 is printed as 50.0.
  const half = share !== null && Math.round(share * 10) / 10 >= HALF;
  const bias = find("axis_bias");
  const p = values(bias, "p");
  const below = values(bias, "r").filter((x) => x.value < 0 && p.some((y) => y.label === x.label && y.value < 0.05)).map((x) => x.label);
  return { share, half, below, overlap, first: least(values(find("axis_bias"), "needed")), passed: share !== null && overlap !== null && !half && overlap.value <= MOST_OVERLAP };
}

interface Tools {
  locale: "ar" | "en";
  ltr: (s: string) => string;
  format: (key: string, v: number | null) => string;
}

export function describeBias(result: DataAnalysisResult, { locale, ltr, format }: Tools) {
  const paragraphs: string[] = [];
  const footnotes: string[] = [];
  const cautions: string[] = [];
  if (result.analysis !== "method_bias") return { paragraphs, footnotes, cautions };
  const ar = locale === "ar";
  const say = (en: string, arabic: string) => void paragraphs.push(ar ? arabic : en);
  const warn = (en: string, arabic: string) => (say(en, arabic), void cautions.push(ar ? arabic : en));
  const foot = (en: string, arabic: string) => void footnotes.push(ar ? arabic : en);
  const quote = (n: string) => (ar ? `«${n}»` : `“${n}”`);
  const pair = (l: ResultLabel) => l.names.map(quote).join(ar ? " و" : " and ");
  const { share, half, below, overlap, first, passed } = biasChecks(result);

  // The answer first, with its limit in the same sentence: read alone, a passed check sounds like a proof.
  if (passed) say("The usual checks show no sign of common-method bias, but they often miss it.", "الفحوص المعتادة لا تظهر علامة على تحيز الطريقة المشتركة، لكنها كثيرًا ما لا تكشفه.");
  else say("The usual checks show a sign of common-method bias.", "الفحوص المعتادة تظهر علامة على تحيز الطريقة المشتركة.");
  if (share !== null) {
    const v = ltr(`${format("percent", share)}%`);
    if (!half) say(`One factor alone holds ${v} of the variance of the items, which is below the usual limit of 50% (Harman's test).`, `عامل واحد يفسر ${v} من تباين الفقرات، وهذا أقل من الحد المعتاد ${ltr("50%")} (اختبار هارمان).`);
    else say(`One factor alone holds ${v} of the variance of the items, which reaches the usual limit of 50% (Harman's test).`, `عامل واحد يفسر ${v} من تباين الفقرات، وهذا يصل إلى الحد المعتاد ${ltr("50%")} (اختبار هارمان).`);
  }
  if (overlap) {
    const v = ltr(`VIF\u00a0=\u00a0${format("vif", overlap.value)}`);
    const name = quote(overlap.label.names.join(" "));
    if (overlap.value <= MOST_OVERLAP) say(`No axis overlaps with the others beyond the usual limit of 3.3; the largest overlap is that of ${name} (${v}).`, `لا يوجد محور يتجاوز تداخله مع باقي المحاور الحد المعتاد ${ltr("3.3")}، وأكبر تداخل للمحور ${name} (${v}).`);
    else say(`${name} overlaps with the other axes beyond the usual limit of 3.3 (${v}).`, `تداخل المحور ${name} مع باقي المحاور يتجاوز الحد المعتاد ${ltr("3.3")} (${v}).`);
  }
  if (passed) {
    warn(
      "Passing these checks does not show that the answers are free of common-method bias. Both can pass while the bias is strong.",
      "اجتياز الفحصين لا يثبت أن الإجابات خالية من تحيز الطريقة المشتركة، فقد تجتازهما النتيجة مع أن التحيز قوي.",
    );
  } else {
    warn(
      "This is a sign and not a proof. One way of answering can cause it, and so can axes that really are close to each other.",
      "هذه علامة وليست إثباتًا. فقد يكون السبب طريقة إجابة واحدة، وقد يكون أن المحاور متقاربة فعلًا.",
    );
  }
  if (first) {
    const v = ltr(format("r", first.value));
    say(
      `The relationship that bias could explain most easily is the one between ${pair(first.label)}: it would no longer be clear if the way of answering alone made the axes correlate at ${v}.`,
      `أسهل علاقة يمكن أن يفسرها التحيز هي العلاقة بين ${pair(first.label)}: لن تبقى واضحة إذا كانت طريقة الإجابة وحدها تصنع ارتباطًا بين المحاور قدره ${v}.`,
    );
  }

  if (below.length > 0) {
    const [named, more] = [below.slice(0, 5).map(pair), below.length - 5];
    say(
      `How strong the bias would have to be was not worked out for relationships below zero: ${named.join("; ")}${more > 0 ? `; and ${more} more` : ""}. One way of answering can make such a relationship too, for example where a high answer is the pleasing one on one axis and the unpleasing one on the other.`,
      `لم تُحسب قوة التحيز الكافية للعلاقات السالبة: ${named.join("؛ ")}${more > 0 ? `؛ و${ltr(String(more))} غيرها` : ""}. وقد تصنع طريقة الإجابة الواحدة علاقة سالبة أيضًا، مثلًا إذا كانت الإجابة العالية مستحبة في محور وغير مستحبة في الآخر.`,
    );
  }

  const noted = (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail);
  const against = noted("against_axis").map((l) => quote(l.names.join(" ")));
  if (against.length > 0) {
    warn(
      `These items go against the rest of their axis: ${against.join(", ")}. They may be worded in reverse. Until they are turned round, the last two tables do not describe their axes.`,
      `هذه الفقرات تسير عكس باقي فقرات محورها: ${against.join("، ")}. قد تكون صياغتها عكسية. وحتى تُعكس درجاتها لا يصف الجدولان الأخيران محاورها.`,
    );
  }
  const split = noted("split_axis").map((l) => quote(l.names.join(" ")));
  if (split.length > 0) {
    warn(
      `Half of the items of these axes go against the other half: ${split.join(", ")}. Some may be worded in reverse. Until they are turned round, the last two tables do not describe these axes.`,
      `نصف فقرات هذه المحاور يسير عكس النصف الآخر: ${split.join("، ")}. قد تكون صياغة بعضها عكسية. وحتى تُعكس درجاتها لا يصف الجدولان الأخيران هذه المحاور.`,
    );
  }
  const [enough] = noted("few_for_factors");
  if (enough) {
    warn(
      `The number of people is small for these items; about ${enough.key} or more would be better.`,
      `عدد الأشخاص قليل بالنسبة إلى هذه الفقرات، والأفضل نحو ${ltr(enough.key)} أو أكثر.`,
    );
  }

  foot(
    "Harman's test: all the items enter one factor analysis without rotation, and the share of the first component is compared with 50%. The limit is arbitrary, and Podsakoff et al. (2024) advise against the test in any situation. It is given because readers still ask for it.",
    `اختبار هارمان: تدخل كل الفقرات في تحليل عاملي واحد بدون تدوير، ويُقارن نصيب المكوّن الأول بنسبة ${ltr("50%")}. وهذا الحد متعارف عليه فقط وليس له أساس إحصائي، وينصح ${ltr("Podsakoff et al. (2024)")} بعدم استخدام الاختبار في أي حالة. وهو معروض هنا لأن القراء ما زالوا يسألون عنه.`,
  );
  foot(
    "Overlap: each axis is the average of its items, and is explained by all the others. The limit of 3.3 was proposed for the axis scores of PLS-SEM (Kock, 2015). In made-up answers on three to six axes where the way of answering made up a quarter of every item, the overlap never passed that limit.",
    `التداخل: كل محور هو متوسط فقراته، وتفسره كل المحاور الأخرى معًا. والحد ${ltr("3.3")} مقترح لدرجات المحاور في ${ltr("PLS-SEM")} (Kock, 2015). وفي إجابات مصنوعة على ثلاثة إلى ستة محاور تمثل فيها طريقة الإجابة ربع تباين كل فقرة، لم يتجاوز التداخل هذا الحد في أي مرة.`,
  );
  if (values(result.tables.find((t) => t.id === "axis_bias"), "needed").length > 0) {
    foot(
      "Shared correlation that would be enough: the correction of Lindell and Whitney (2001), turned round. It is the correlation that the way of answering alone would have to make between any two axes, so that the corrected relationship is no longer clear at .05. It is empty where the relationship is negative, and where it is not clear once this correction is allowed for.",
      `الارتباط المشترك الذي يكفي: تصحيح ${ltr("Lindell & Whitney (2001)")} محسوبًا بالعكس. هو الارتباط الذي يجب أن تصنعه طريقة الإجابة وحدها بين أي محورين حتى لا تبقى العلاقة المصححة واضحة عند مستوى ${ltr("0.05")}. والخانة فارغة إذا كانت العلاقة سالبة، أو غير واضحة بعد حساب هذا التصحيح.`,
    );
  }
  foot(
    "No calculation after the data are collected removes this bias with certainty. What limits it is the design: another source for the result, time between the parts of the questionnaire, and different forms of answer.",
    "لا يوجد حساب بعد جمع البيانات يزيل هذا التحيز بشكل مؤكد. وما يقلله هو التصميم: مصدر آخر للنتيجة، ووقت يفصل بين أجزاء الاستبيان، وأشكال مختلفة للإجابة.",
  );
  return { paragraphs, footnotes, cautions };
}
