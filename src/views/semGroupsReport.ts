/**
 * Does a relationship of the covariance model differ between groups? The model of everybody stands before it and does not change.
 * The items are tied to their axes alike in all groups (equal loadings), and then one arrow at a time is made equal. So the tests of
 * the arrows stand on the equal loadings, and the reader hears whether those hold before any of them
 * (docs/plans/2026-12-31-paths-between-groups.md).
 */
import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { groupName, stepHolds } from "./fairReport";
import { isTurned } from "./orderedAnswers";

type Pair = readonly [en: string, ar: string];

export const SEM_GROUP_TABLES: Record<string, Pair> = {
  sem_group_sizes: ["The groups that are compared", "المجموعات التي تتم مقارنتها"],
  sem_group_steps: ["How well the model fits all groups at once", "ملاءمة النموذج لكل المجموعات معًا"],
  sem_group_changes: ["What each step costs, against the one before", "ما تكلفه كل خطوة مقارنة بالسابقة لها"],
  sem_group_paths: ["Does each relationship differ between the groups?", "هل تختلف كل علاقة بين المجموعات؟"],
  sem_group_arrows: ["Relationships in one group", "العلاقات داخل المجموعة"],
};
/** Whether a table belongs to the comparison of the groups. */
export const isOfSemGroups = (id: string) => id in SEM_GROUP_TABLES;

const STEPS: Record<string, Pair> = {
  pattern: ["1. Same axes, items and arrows", "1. نفس المحاور والفقرات والأسهم"],
  loadings: ["2. And equal loadings", "2. ومعها تساوي التشبعات"],
  paths: ["3. And all relationships equal", "3. ومعها تساوي كل العلاقات"],
};
const HEADINGS: Record<string, Pair> = {
  "sem_group_changes|chi2": ["Rise in chi-square", "الزيادة في مربع كاي"],
  "sem_group_changes|df": ["Rise in df", "الزيادة في درجات الحرية"],
  "sem_group_paths|diff": ["Second group minus the first", "المجموعة الثانية ناقص الأولى"],
  "sem_group_paths|ci_low": ["95% CI of the difference, Lower", "فترة الثقة 95% للفرق: من"],
  "sem_group_paths|ci_high": ["95% CI of the difference, Upper", "فترة الثقة 95% للفرق: إلى"],
  "sem_group_paths|chi2": ["Rise in chi-square when it is made equal", "الزيادة في مربع كاي عند تساويها"],
  "sem_group_paths|df": ["df", "درجات الحرية"],
};
/** The name of a column or a row where the shared words do not fit; undefined elsewhere. */
export const semGroupLabel = (table: string, l: ResultLabel, side: "column" | "row"): Pair | undefined =>
  side === "column" ? HEADINGS[`${table}|${l.key}`] : ["sem_group_steps", "sem_group_changes"].includes(table) ? STEPS[l.key] : undefined;

/** The looser guides for the fit of one model, as in `semReport.ts`. */
const FAIR = { cfi: 0.9, rmsea: 0.08, srmr: 0.08 };
const MOST = 6;

const cell = (t: ResultTable | undefined, row: string, column: string): number | null =>
  t?.rows.find((r) => r.label.key === row)?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

const readers = (result: DataAnalysisResult) => ({
  find: (id: string) => result.tables.find((t) => t.id === id),
  noted: (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail),
});

/** Whether groups were compared, or should have been. */
export const comparesGroups = (result: DataAnalysisResult) => result.analysis === "sem" && result.tables.some((t) => t.id === "sem_group_sizes");

/** Why nothing was compared: items that run one way in one group and the other way in another (`sem_items_turned` in R). */
const TURNED = ["item_turned_in_group", "item_two_ways", "axis_two_ways"];
const isStopped = (result: DataAnalysisResult) => result.notes.some((n) => TURNED.includes(n.code));

/** Whether the tests of the relationships are there. Without them nothing may say that the groups were compared. */
export const testsGroups = (result: DataAnalysisResult) => comparesGroups(result) && result.tables.some((t) => t.id === "sem_group_paths");

/**
 * Why the tests of the arrows cannot be relied on, the gravest first; null when nothing speaks against them.
 * `unchecked`: every axis has one item, so nothing shows whether it means the same. `item`: one seems to run the other way in a
 * group that is too small to tell.
 */
export function groupsDoubt(result: DataAnalysisResult): "impossible" | "misfit" | "loadings" | "open" | "unchecked" | "item" | null {
  const { find, noted } = readers(result);
  if (!find("sem_group_paths")) return null;
  if (noted("impossible_group").length > 0) return "impossible";
  if (outsideGuides(result).length > 0) return "misfit";
  const holds = stepHolds(find("sem_group_changes"), "loadings");
  if (holds === true) return noted("item_unclear_in_group").length > 0 ? "item" : null;
  return holds === null ? "unchecked" : holds === "open" ? "open" : "loadings";
}
const outsideGuides = (result: DataAnalysisResult) =>
  (Object.keys(FAIR) as (keyof typeof FAIR)[]).filter((k) => {
    const v = cell(readers(result).find("sem_group_steps"), "pattern", k);
    return v !== null && (k === "cfi" ? v < FAIR[k] : v > FAIR[k]);
  });

/** What stands in the title of the tests itself, so that nobody reads a p without it, here or in a saved file. */
const BESIDE: Record<NonNullable<ReturnType<typeof groupsDoubt>>, Pair> = {
  impossible: ["not to be relied on: the solution is impossible", "لا يُعتمد عليها: الحل غير ممكن"],
  misfit: ["not to be relied on: the model does not fit the groups", "لا يُعتمد عليها: النموذج لا يطابق إجابات المجموعات"],
  loadings: ["not to be relied on: equal loadings are not supported", "لا يُعتمد عليها: تساوي التشبعات غير مدعوم"],
  open: ["with caution: it is not clear whether the loadings are equal", "بحذر: ليس واضحًا هل التشبعات متساوية"],
  item: ["with caution: an item may be reversed in one group", "بحذر: قد يكون اتجاه فقرة معكوسًا في إحدى المجموعات"],
  unchecked: ["with caution: equal loadings could not be checked", "بحذر: لم يمكن فحص تساوي التشبعات"],
};
export const semGroupTitle = (result: DataAnalysisResult, id: string): Pair | undefined => {
  if (id === "sem_group_sizes" && isStopped(result)) return ["The groups (not compared)", "المجموعات (لم تتم مقارنتها)"];
  const doubt = id === "sem_group_paths" || id === "sem_group_arrows" ? groupsDoubt(result) : null;
  if (!doubt) return undefined;
  const [en, ar] = SEM_GROUP_TABLES[id];
  return [`${en} (${BESIDE[doubt][0]})`, `${ar} (${BESIDE[doubt][1]})`];
};

/** The tests of the arrows: p after allowing for how many there are, or p alone when there is one arrow. */
export function arrowTests(result: DataAnalysisResult) {
  const t = readers(result).find("sem_group_paths");
  return (t?.rows ?? []).map((r) => ({
    label: r.label,
    p: cell(t, r.label.key, "p_holm") ?? cell(t, r.label.key, "p"),
    diff: cell(t, r.label.key, "diff"),
    chi2: cell(t, r.label.key, "chi2"),
    df: cell(t, r.label.key, "df"),
    low: cell(t, r.label.key, "ci_low"),
    high: cell(t, r.label.key, "ci_high"),
    sizes: t!.columns.flatMap((c, i) => (c.key.includes("=") ? [{ group: groupName(c), b: r.cells[i] }] : [])),
  }));
}

interface Tools {
  locale: "ar" | "en";
  pText: (p: number) => string;
  ltr: (s: string) => string;
  format: (key: string, v: number | null) => string;
}

export function describeSemGroups(result: DataAnalysisResult, { locale, pText, ltr, format }: Tools) {
  const paragraphs: string[] = [];
  const footnotes: string[] = [];
  const cautions: string[] = [];
  if (!comparesGroups(result)) return { paragraphs, footnotes, cautions };
  const ar = locale === "ar";
  const say = (en: string, arabic: string) => void paragraphs.push(ar ? arabic : en);
  const warn = (en: string, arabic: string) => (say(en, arabic), void cautions.push(ar ? arabic : en));
  const foot = (en: string, arabic: string) => void footnotes.push(ar ? arabic : en);
  const quote = (n: string) => (ar ? `«${n}»` : `“${n}”`);
  const and = ar ? "، " : ", ";
  const list = (names: string[]) => names.map(quote).join(and);
  const route = (l: ResultLabel) => (ar ? "\u200f" : "\u200e") + l.names.join(ar ? " \u200f←\u200f " : " \u200e→\u200e ");
  const { find, noted } = readers(result);
  const by = quote(result.group ?? "");
  const [steps, changes, sizes] = ["sem_group_steps", "sem_group_changes", "sem_group_sizes"].map(find);
  const groups = (sizes?.rows ?? []).map((r) => groupName(r.label));
  const cost = () => {
    const p = cell(changes, "loadings", "p");
    return [ltr(`ΔCFI\u00a0=\u00a0${format("cfi", cell(changes, "loadings", "cfi_change"))}`), ltr(`ΔRMSEA\u00a0=\u00a0${format("rmsea", cell(changes, "loadings", "rmsea_change"))}`), ...(p === null ? [] : [pText(p)])].join(and);
  };

  const stopped = isStopped(result);
  if (!stopped) say(
    `The groups of ${by} are compared after the model of everybody: ${list(groups)}.`,
    `بعد نموذج الجميع تتم مقارنة مجموعات ${by}: ${list(groups)}.`,
  );
  const [without] = noted("without_group");
  if (without && !stopped) {
    warn(
      `People with no answer in ${by}: ${without.key}. They count in the model of everybody and not in the comparison of the groups.`,
      `عدد من ليس لهم إجابة في ${by}: ${ltr(without.key)}. هم داخل نموذج الجميع وخارج مقارنة المجموعات.`,
    );
  }

  // An item that runs the other way in one group: nothing was compared, and the reader hears which item and where.
  const both = (names: string[]) => names.map(quote).join(ar ? " و" : " and ");
  const itemIn = ({ names: [axis, item, ...places] }: ResultLabel) => (ar ? `${quote(item)} (محور ${quote(axis)}) في ${both(places)}` : `${quote(item)} (axis ${quote(axis)}) in ${both(places)}`);
  const joined = (labels: ResultLabel[], one: (l: ResultLabel) => string) => labels.map(one).join(ar ? "؛ " : "; ");
  if (stopped) {
    const [turned, twoWays, axes] = TURNED.map(noted);
    const facts: string[] = [];
    const fact = (labels: ResultLabel[], one: (l: ResultLabel) => string, en: string, arabic: string) => {
      if (labels.length > 0) facts.push(`${ar ? arabic : en}: ${joined(labels, one)}.`);
    };
    fact(turned, itemIn, "Against the rest of its axis in this group and with it in another", "فقرة عكس باقي محورها في هذه المجموعة ومعه في مجموعة أخرى");
    fact(twoWays, itemIn, "One way in the first group and the opposite way in the second, beside the other items of its axis", "فقرة لها اتجاه في المجموعة الأولى وعكسه في الثانية بالنسبة إلى باقي فقرات محورها");
    fact(
      axes,
      ({ names: [axis, ...places] }) => (ar ? `محور ${quote(axis)} في ${both(places)}` : `axis ${quote(axis)} in ${both(places)}`),
      "The items of an axis do not go together in the same way in two groups, and the numbers cannot tell which of them changed",
      "فقرات محور لا تسير معًا بنفس الطريقة في مجموعتين، والأرقام وحدها لا تبين أيها تغير",
    );
    warn(
      `The relationships were not compared between the groups, because the items of an axis do not run in the same directions in all of them. ${facts.join(" ")} No loadings can be equal in such groups, and the tests would stand on impossible numbers. The model of everybody mixes both directions. Check the wording and the coding of the items of the axis in each group: the numbers show which items part ways, and it can also be the others that are reversed. Where an item is coded in reverse in one group alone, turn its answers round in your file for that group only, open the file again and repeat the analysis. Where it means something else in one group, leave it out of its axis. The page for preparing a questionnaire turns an item for everybody, so it does not help here. Nothing in your data was changed.`,
      `لم تتم مقارنة العلاقات بين المجموعات، لأن فقرات محور لا تسير في نفس الاتجاهات في كل المجموعات. ${facts.join(" ")} لا يمكن أن تتساوى التشبعات في هذه المجموعات، وكانت الاختبارات ستقوم على أرقام غير ممكنة. ونموذج الجميع يخلط الاتجاهين. راجع صياغة فقرات المحور وترميزها في كل مجموعة: الأرقام تبين أي الفقرات اختلف اتجاهها، وقد تكون الفقرات الأخرى هي المعكوسة. إذا كان ترميز فقرة معكوسًا في مجموعة واحدة، فاعكس إجاباتها في ملفك لهذه المجموعة فقط، ثم افتح الملف من جديد وأعد التحليل. وإذا كان لها معنى آخر في مجموعة، فاستبعدها من محورها. صفحة تجهيز الاستبيان تعكس الفقرة للجميع، فلا تفيد هنا. لم يتغير شيء في بياناتك.`,
    );
  }
  const unclear = noted("item_unclear_in_group");
  if (unclear.length > 0) {
    warn(
      `The direction beside the rest of the axis seems to differ between groups: ${joined(unclear, itemIn)}. There are too few answers, or too weak a tie to the axis, to be sure of it. Read each item named here and check its coding in the group beside it${find("sem_group_paths") ? ", and take the tests of the relationships with caution" : ""}.`,
      `يبدو أن الاتجاه بالنسبة إلى باقي المحور يختلف بين المجموعات: ${joined(unclear, itemIn)}. الإجابات قليلة أو الارتباط بالمحور ضعيف، فليس هذا مؤكدًا. راجع نص كل فقرة مذكورة هنا وترميزها في المجموعة المذكورة معها${find("sem_group_paths") ? "، وخذ اختبارات العلاقات بحذر" : ""}.`,
    );
  }

  // Before any arrow: whether the comparison can be relied on.
  const lost = noted("groups_unsolved").map((d) => d.key);
  if (lost.some((s) => s !== "paths")) {
    const alone = noted("group_alone_unsolved").map(groupName);
    warn(
      `The groups could not be compared: the calculation of the model in all groups at once did not come to one clear solution. ${alone.length > 0 ? `None was found for the model by itself in: ${list(alone)}.` : "It often comes from a small group, an axis with few items, or an item that runs the other way in one group."}`,
      `لم يمكن مقارنة المجموعات: حساب النموذج في كل المجموعات معًا لم يصل إلى حل واحد واضح. ${alone.length > 0 ? `ولم يوجد حل واضح للنموذج وحده في: ${list(alone)}.` : "السبب في العادة مجموعة صغيرة، أو محور له فقرات قليلة، أو فقرة اتجاهها معكوس في إحدى المجموعات."}`,
    );
  }
  const impossible = noted("impossible_group").map(groupName);
  if (impossible.length > 0) {
    warn(
      `The comparison of the groups cannot be relied on yet: numbers came out that cannot be true, such as a variance below zero or two axes that go together by more than 1, in: ${list(impossible)}. It often comes from a small group.`,
      `لا يمكن الاعتماد على مقارنة المجموعات بعد: خرجت أرقام لا يمكن أن تكون صحيحة، مثل تباين أقل من الصفر أو ارتباط بين محورين أكبر من 1، في: ${list(impossible)}. السبب في العادة مجموعة صغيرة.`,
    );
  }
  const outside = outsideGuides(result);
  if (outside.length > 0) {
    const values = outside.map((k) => ltr(`${k.toUpperCase()}\u00a0=\u00a0${format(k, cell(steps, "pattern", k))}`)).join(and);
    warn(
      `The model does not fit the groups well enough (${values}), so the comparison of their relationships cannot be relied on before the model itself fits.`,
      `النموذج لا يطابق إجابات المجموعات بقدر كافٍ (${values})، فلا يمكن الاعتماد على مقارنة علاقاتها قبل أن يطابق النموذج نفسه.`,
    );
  }
  const holds = stepHolds(changes, "loadings");
  if (holds === true) {
    const fair = groupsDoubt(result) === null;
    say(
      `The items are tied to their axes alike in the groups by the usual guides (${cost()})${fair ? ", so relationships can be compared" : ""}.${unclear.length > 0 ? " These guides look at all items together and can miss a single one." : ""}`,
      `ارتباط الفقرات بمحاورها متشابه في المجموعات حسب الحدود الإرشادية المعتادة (${cost()})${fair ? "، فيمكن مقارنة العلاقات" : ""}.${unclear.length > 0 ? " هذه الحدود تنظر إلى كل الفقرات معًا، وقد لا تكشف فقرة واحدة." : ""}`,
    );
  } else if (holds === "open") {
    warn(
      `It is not clear whether the items are tied to their axes alike in the groups (${cost()}): one of the two usual guides is passed and the other is not. The tests of the relationships stand on that, so take them with caution.`,
      `ليس واضحًا هل ارتباط الفقرات بمحاورها متشابه في المجموعات (${cost()}): أحد المؤشرين تجاوز حده والآخر لم يتجاوزه. واختبارات العلاقات مبنية على ذلك، فخذها بحذر.`,
    );
  } else if (holds === false) {
    warn(
      `The items are not tied to their axes alike in the groups (${cost()}). An axis may mean something else in each group, and the tests of the relationships stand on equal loadings, so they cannot be relied on.`,
      `ارتباط الفقرات بمحاورها ليس متشابهًا في المجموعات (${cost()}). قد يكون للمحور معنى مختلف في كل مجموعة، واختبارات العلاقات مبنية على تساوي التشبعات، فلا يمكن الاعتماد عليها.`,
    );
  } else if (find("sem_group_paths")) {
    warn(
      "Each axis has one item, so nothing here shows whether the axes mean the same in the groups. The comparison of the relationships takes it for granted.",
      "لكل محور فقرة واحدة، فلا يوجد هنا ما يبين هل للمحاور نفس المعنى في المجموعات. ومقارنة العلاقات تفترض ذلك.",
    );
  }

  const tests = arrowTests(result);
  const found = tests.filter((t) => t.p !== null && t.p < 0.05);
  // Where the tests cannot be relied on, nothing is said from them.
  if (tests.length > 0 && !["impossible", "misfit", "loadings"].includes(groupsDoubt(result) ?? "")) {
    found.slice(0, MOST).forEach((t) => {
      const values = t.sizes.map((s) => (ar ? `${ltr(format("b", s.b))} في ${quote(s.group)}` : `${format("b", s.b)} in ${quote(s.group)}`)).join(and);
      say(`This relationship differs between the groups: ${route(t.label)}. It is ${values} (${pText(t.p!)}).`, `علاقة تختلف بين المجموعات: ${route(t.label)}. قيمتها ${values} (${pText(t.p!)}).`);
    });
    if (found.length > MOST) say("The others are in the table.", "والباقي في الجدول.");
    if (found.length === 0 && tests.some((t) => t.p !== null)) {
      say(
        groups.length === 2 ? "There is no sufficient evidence that any relationship differs between the two groups. This does not prove that they are the same." : "There is no sufficient evidence that any relationship differs between the groups. This does not prove that they are the same.",
        groups.length === 2 ? "لا توجد أدلة كافية على اختلاف أي علاقة بين المجموعتين. وهذا لا يثبت أنهما متساويتان." : "لا توجد أدلة كافية على اختلاف أي علاقة بين المجموعات. وهذا لا يثبت أنها متساوية.",
      );
    }
  }
  const unsolved = noted("group_arrow_unsolved");
  if (unsolved.length > 0) {
    const names = unsolved.map(route).join(ar ? "؛ " : "; ");
    warn(`The test of whether the groups differ could not be calculated for: ${names}.`, `لم يمكن حساب اختبار اختلاف المجموعات في: ${names}.`);
  }
  if (lost.includes("paths")) say("The step with all relationships equal at once could not be calculated. The test of each relationship does not need it.", "لم يمكن حساب الخطوة التي تتساوى فيها كل العلاقات معًا. واختبار كل علاقة وحدها لا يحتاج إليها.");
  const small = noted("small_fair_group").map(groupName);
  if (small.length > 0 && !stopped) warn(`Fewer than 100 people in: ${list(small)}. With small groups, real differences between them are easily missed.`, `أقل من 100 شخص في: ${list(small)}. ومع المجموعات الصغيرة يسهل ألا تظهر فروق حقيقية بينها.`);

  // The footnotes explain the tests, so they stay away with them.
  if (tests.length === 0) return { paragraphs, footnotes, cautions };
  foot(
    "Comparison of the groups: the model in all groups at once (multi-group analysis), by maximum likelihood. The loadings are made equal first. Then each relationship is made equal by itself, and the rise in chi-square is its test (chi-square difference test). Chi-square uses the number of people itself here, and not that number less one as in the model of everybody.",
    `مقارنة المجموعات: النموذج في كل المجموعات معًا (${ltr("Multi-group analysis")}) بالأرجحية العظمى. تُثبَّت التشبعات متساوية أولًا، ثم تُثبَّت كل علاقة متساوية وحدها، والزيادة في مربع كاي هي اختبارها (${ltr("Chi-square difference test")}). ويستخدم مربع كاي هنا عدد الأشخاص نفسه، وليس العدد ناقص واحد كما في نموذج الجميع.`,
  );
  foot(
    "Before the comparison, the items of each axis are checked for running in the same directions in all groups. A whole axis that was coded the other way in one group cannot be seen like this: its relationships then have the opposite sign there.",
    "قبل المقارنة يُفحص هل تسير فقرات كل محور في نفس الاتجاهات في كل المجموعات. أما محور كامل ترميزه معكوس في إحدى المجموعات فلا يظهر بهذا الفحص: تكون إشارة علاقاته هناك معكوسة.",
  );
  foot(
    "The values in the groups are not standardised: they are in the units of the first item of each axis, from the step with equal loadings. The standardised values can differ between groups although the test finds nothing, because the answers of one group are more spread out than those of another.",
    "قيم العلاقات في المجموعات غير معيارية: بوحدة أول فقرة في كل محور، ومن الخطوة التي تتساوى فيها التشبعات. وقد تختلف القيم المعيارية بين المجموعات مع أن الاختبار لا يجد فرقًا، لأن تشتت الإجابات يختلف من مجموعة إلى أخرى.",
  );
  if (tests.length > 1) {
    foot("p (Holm) allows for the number of relationships that were tested.", "القيمة الاحتمالية المصححة (هولم) تراعي عدد العلاقات التي تم اختبارها.");
    if (tests.some((t) => t.low !== null)) {
      foot(
        "The confidence interval of a difference is for that relationship alone and does not allow for their number. So it can leave out zero while p (Holm) is above .05: p (Holm) decides here.",
        "فترة الثقة للفرق تخص علاقة واحدة ولا تراعي عدد العلاقات. لذلك قد لا تشمل الصفر مع أن القيمة الاحتمالية المصححة (هولم) أكبر من 0.05، والحكم هنا للقيمة المصححة.",
      );
    }
  }
  foot(
    "Guides for equal loadings (Cheung and Rensvold, 2002; Chen, 2007): CFI falls by 0.010 at most, and RMSEA rises by 0.015 at most. They are not supported when both are passed, and not clear when only one is.",
    `الحدود الإرشادية لتساوي التشبعات (${ltr("Cheung & Rensvold, 2002")}؛ ${ltr("Chen, 2007")}): ألا يقل ${ltr("CFI")} بأكثر من ${ltr("0.010")}، وألا يزيد ${ltr("RMSEA")} بأكثر من ${ltr("0.015")}. يكون غير مدعوم إذا تجاوز الحدين معًا، وغير واضح إذا تجاوز أحدهما فقط.`,
  );
  foot(
    `For whoever wants to check it, this line of lavaan gives the same numbers in R${isTurned(result) ? ", when the item that took the place of the first one is written first" : ""}: ${GROUPS_LINE}`,
    `لمن يريد المراجعة، هذا السطر من ${ltr("lavaan")} يعطي نفس الأرقام في ${ltr("R")}${isTurned(result) ? "، بشرط كتابة الفقرة التي حلت محل الأولى في أول محورها" : ""}: ${ltr(GROUPS_LINE)}`,
  );
  return { paragraphs, footnotes, cautions };
}

/** The line of lavaan that gives the model with equal loadings. By itself lavaan would join two results that no arrow connects. */
export const GROUPS_LINE = 'sem(model, data, group = "group", group.equal = "loadings", auto.cov.y = FALSE)';
