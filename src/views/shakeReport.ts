import type { DataAnalysisResult, ReportFigure, ResultLabel, ShakeRecord } from "../types/dataAnalysis";
import { UNSURE, unsureFrom } from "./lostSamples";
import type { ShownTable } from "./spssOrder";

/** "Shake the result": the main analysis beside every other defensible choice, always in the same order. */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const SHAKE_TITLE: Pair = ["The result under other choices", "النتيجة مع اختيارات أخرى"];

export const SHAKE_TABLES: Record<string, Pair> = {
  shake: ["Every way that was tried", "كل الطرق التي جُرّبت"],
  shake_choices: ["The result by each choice", "النتيجة مع كل اختيار"],
  shake_effects: ["Other questions, which are not among the ways: the total and the direct relationship", "سؤالان آخران ليسا من هذه الطرق: العلاقة الكلية والعلاقة المباشرة"],
  shake_beside: ["Another question, which is not one of the ways: how many went each way", "سؤال آخر ليس من هذه الطرق: كم شخصًا تغيّر في كل اتجاه"],
};

export const SHAKE_WORDS: Record<string, Pair> = {
  ways: ["Ways", "عدد الطرق"],
  same: ["Beside the main analysis", "مقارنة بالأساسي"],
  same_result: ["Same result", "نفس النتيجة"],
  other_result: ["Another result", "نتيجة أخرى"],
  not_calculated: ["Not calculated", "تعذر حسابها"],
};

const TESTS: Record<"two" | "many" | "twice" | "route" | "other", Record<string, Pair>> = {
  two: { welch: ["Welch's t-test", "اختبار ولش"], equal: ["Ordinary t-test", "اختبار ت المعتاد"], ranks: ["Mann-Whitney, by ranks", "مان ويتني بالرتب"] },
  many: { welch: ["Welch's ANOVA", "تحليل التباين بطريقة ولش"], equal: ["Ordinary ANOVA", "تحليل التباين المعتاد"], ranks: ["Kruskal-Wallis, by ranks", "كروسكال واليس بالرتب"] },
  twice: { paired: ["Paired t-test", "اختبار ت للعينات المترابطة"], signed: ["Wilcoxon, by ranks", "ويلكوكسون بالرتب"] },
  route: {
    percentile: ["Percentile bootstrap", "إعادة المعاينة بالمئينات"],
    corrected: ["Bias-corrected bootstrap", "إعادة المعاينة المصححة من التحيز"],
    monte_carlo: ["Monte Carlo", "مونت كارلو"],
  },
  other: {
    pearson: ["Pearson", "ارتباط بيرسون"],
    spearman: ["Spearman, by ranks", "ارتباط سبيرمان بالرتب"],
    kendall: ["Kendall, by the order of each two people", "ارتباط كندال بترتيب كل شخصين"],
    usual: ["Usual errors", "أخطاء معيارية معتادة"],
    hc3: ["Robust errors (HC3)", "أخطاء معيارية متينة (HC3)"],
  },
};

const PEOPLE: Record<string, Pair> = {
  all: ["everyone", "كل الأشخاص"],
  no_extreme: ["without extreme values", "بدون القيم المتطرفة"],
  no_far: ["without far values", "بدون القيم البعيدة"],
  with_gaps: ["also those with one of the two measurements", "ومعهم من له قياس واحد من الاثنين"],
  no_residual: ["without people far from the model", "بدون البعيدين عن النموذج"],
  no_pull: ["without influential people", "بدون الأكثر تأثيرًا على النتيجة"],
};

export const testsOf = (base: ShakeRecord["base"], groups: number) =>
  Object.entries(base === "compare_groups" ? TESTS[groups === 2 ? "two" : "many"] : base === "repeated" ? TESTS.twice : base === "mediation" ? TESTS.route : TESTS.other)
    .filter(([key]) => ["compare_groups", "repeated", "mediation"].includes(base) || ["pearson", "spearman", "kendall"].includes(key) === (base === "correlation"));
export const peopleOf = (base: ShakeRecord["base"]) =>
  Object.entries(PEOPLE).filter(([key]) => key === "with_gaps" ? base === "repeated" : key === "all" || ["no_residual", "no_pull"].includes(key) === (base === "regression" || base === "mediation"));

/** Two groups are named in a note, because the number is the first minus the second. */
const pairOf = (result: DataAnalysisResult) => result.notes.find((n) => n.code === "compared")?.detail.names ?? null;

function wordsOf(result: DataAnalysisResult, locale: Locale) {
  const at = locale === "ar" ? 1 : 0;
  const base = result.shake!.base;
  const kinds = base === "compare_groups" ? TESTS[pairOf(result) ? "two" : "many"] : base === "repeated" ? TESTS.twice : base === "mediation" ? TESTS.route : TESTS.other;
  const without = (names: string[]) => (locale === "ar" ? `بدون ${names.join(" و")}` : `without ${names.join(" and ")}`);
  /** A way ("hc3|all|without|V2"), one choice ("hc3") or a set of factors ("without|V2"). */
  const parts = ({ key, names }: ResultLabel) => {
    const [first, second] = key.split("|");
    if (first === "without") return { test: "", people: "", factors: without(names) };
    return { test: kinds[first]?.[at] ?? "", people: (PEOPLE[second] ?? PEOPLE[first])?.[at] ?? "", factors: names.length > 0 ? without(names) : "" };
  };
  const name = (l: ResultLabel) => {
    if (l.key === "all_ways") return ["All the ways", "كل الطرق"][at];
    if (l.key === "sign") return [`Higher in “${pairOf(result)?.[0] ?? ""}”, of those who changed`, `الأعلى في «${pairOf(result)?.[0] ?? ""}» ممن تغيّروا`][at];
    if (l.key === "total_effect") return ["Total", "الكلية"][at];
    if (l.key === "direct_effect") return ["Direct", "المباشرة"][at];
    if (l.key === "all_factors") return ["With all the factors", "مع كل العوامل"][at];
    const { test, people, factors } = parts(l);
    const text = [test, people, factors].filter(Boolean).join(locale === "ar" ? "، " : ", ");
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const number: Pair =
    base === "correlation" ? ["Correlation (r)", "الارتباط (r)"]
      : base === "regression" ? ["Coefficient B", "معامل الانحدار B"]
      : base === "mediation" ? ["Indirect relationship", "العلاقة غير المباشرة"]
        : pairOf(result) ? ["Difference", "الفرق"] : ["Effect size", "حجم الأثر"];
  return { at, parts, name, number: number[at] };
}

const word = (text: string): ResultLabel[] => [{ key: text, names: [text] }];

interface Lost {
  /** The first of the ways that stand on these samples. */
  row: number;
  lost: number;
  asked: number;
  unsure: boolean;
}
/** Bootstrap samples without an answer, for each group of people and set of factors. The rule is that of every other page (`lostSamples.ts`). */
const lostIn = (result: DataAnalysisResult): Lost[] => {
  const asked = Number(result.notes.find((n) => n.code === "boot_samples")?.detail.key ?? 0);
  return result.notes.flatMap((n) => {
    const [, row] = /^lost_in_(\d+)$/.exec(n.code) ?? [];
    const lost = Number(n.detail.key);
    return row ? [{ row: Number(row) - 1, lost, asked, unsure: lost / asked > unsureFrom(result) }] : [];
  });
};
/** What a way stands on, apart from the kind of its interval. */
const peopleAndFactors = (key: string) => key.split("|").slice(1).join("|");

/** Whether the interval of a way stands on too few samples. Monte Carlo uses none of them. */
export function unsureWays(result: DataAnalysisResult): (key: string) => boolean {
  const rows = result.tables.find((t) => t.id === "shake")?.rows ?? [];
  const doubtful = new Set(lostIn(result).flatMap((l) => (l.unsure && rows[l.row] ? [peopleAndFactors(rows[l.row].label.key)] : [])));
  return (key) => !key.startsWith("monte_carlo") && doubtful.has(peopleAndFactors(key));
}

/** The tables with the choices in words. How many people each rule leaves out goes to the notes below. */
export function shapeShake(result: DataAnalysisResult, t: ShownTable, locale: Locale): ShownTable {
  if (!result.shake || !(t.id in SHAKE_TABLES)) return t;
  const { at, name, number } = wordsOf(result, locale);
  const same = t.columns.findIndex((c) => c.format === "same");
  const isDoubtful = unsureWays(result);
  const verdict = (v: unknown, key: string) => word((isDoubtful(key) && (v === 1 || v === 0) ? UNSURE[at] : "") + SHAKE_WORDS[v === 1 ? "same_result" : v === 0 ? "other_result" : "not_calculated"][at]);
  return {
    ...t,
    columns: t.columns.map((c) => (c.format === "estimate" ? { ...c, label: { ...c.label, names: [t.id === "shake_effects" ? ["Coefficient B", "معامل الانحدار B"][at] : number] } } : c)),
    rows: t.rows.map((r, i) => ({
      label: { ...r.label, names: [t.id === "shake" && i === 0 ? `${name(r.label)} (${["main analysis", "التحليل الأساسي"][at]})` : name(r.label)] },
      cells: r.cells.map((v, c) => (c !== same ? v : i === 0 ? word((isDoubtful(r.label.key) ? UNSURE[at] : "") + ["Main", "الأساسي"][at]) : verdict(v, r.label.key))),
    })),
  };
}

interface Tools {
  locale: Locale;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
}

type Way = { estimate: number | null; low: number | null; high: number | null; p: number | null };
/** An indirect relationship has no p, so its interval decides. */
const isClear = (w: Way, tested: boolean) => (tested ? w.p !== null && w.p < 0.05 : w.low !== null && w.high !== null && (w.low > 0 || w.high < 0));

export function describeShake(result: DataAnalysisResult, { locale, num, pText }: Tools) {
  const paragraphs: string[] = [];
  const footnotes: string[] = [];
  const figures: ReportFigure[] = [];
  const shake = result.shake;
  const table = (id: string) => result.tables.find((t) => t.id === id);
  const [ways, choices] = [table("shake"), table("shake_choices")];
  if (result.analysis !== "shake" || !shake || !ways?.rows.length || !choices?.rows.length) return { paragraphs, footnotes, figures };

  const { at, parts, name, number } = wordsOf(result, locale);
  const rules = result.notes.filter((n) => n.code.startsWith("far_")).map((n) => ({ rule: n.code.slice(4), people: n.detail.key }));
  const left = (rule: string) => rules.find((r) => r.rule === rule)?.people ?? "0";
  const say = (en: string, ar: string) => void paragraphs.push(locale === "ar" ? ar : en);
  const foot = (en: string, ar: string) => void footnotes.push(locale === "ar" ? ar : en);
  const cell = (t: typeof ways, row: number, col: string) => t.rows[row].cells[t.columns.findIndex((c) => c.key === col)] ?? null;
  const all = ways.rows.map((r, i) => {
    const [estimate, low, high, p, n] = ["estimate", "ci_low", "ci_high", "p", "n"].map((c) => cell(ways, i, c));
    return { label: r.label, estimate, low, high, p, n };
  });
  const main = all[0];
  const tested = ways.columns.some((c) => c.key === "p");
  const clear = (w: Way) => isClear(w, tested);
  const [b, p] = [main.estimate ?? 0, main.p ?? 1];
  const y = result.outcome ?? "";
  const pair = pairOf(result);
  const list = (names: string[]) => names.join(locale === "ar" ? "، " : ", ");

  const interval = main.low === null || main.high === null ? "" : locale === "ar" ? `، فترة الثقة 95% من ${num("b", main.low)} إلى ${num("b", main.high)}\u200f` : `, 95% interval ${num("b", main.low)} to ${num("b", main.high)}`;
  const stats = `${number} = ${num("b", b)}${interval}${tested ? `${locale === "ar" ? "، " : ", "}${pText(p)}` : ""}`;
  // A route from the factor to the result, or all of them together.
  const start = shake.focal[0] ?? result.model?.focal ?? "";
  const through = shake.focal.slice(1, -1);
  const [byWay, byWayAr] = through.length > 0 ? [through.map((m) => `“${m}”`).join(" and then "), through.map((m) => `«${m}»`).join(" ثم ")] : ["all the routes together", "كل المسارات معًا"];
  const [first, second] = shake.base === "correlation" ? shake.focal : (pair ?? []);
  const factor = shake.focal[0];
  const found: Pair =
    shake.base === "correlation"
      ? b > 0 ? [`“${first}” and “${second}” go up together`, `العلاقة بين «${first}» و«${second}» طردية`] : [`“${first}” and “${second}” move in opposite directions`, `العلاقة بين «${first}» و«${second}» عكسية`]
      : shake.base === "mediation"
        ? [`“${start}” has a ${b > 0 ? "positive" : "negative"} indirect relationship with “${y}” through ${byWay}`, `العلاقة غير المباشرة بين «${start}» و«${y}» من خلال ${byWayAr} ${b > 0 ? "موجبة" : "سالبة"}`]
      : pair && shake.base === "repeated"
        ? b === 0
          ? [`“${first}” and “${second}” differ`, `يختلف «${first}» عن «${second}»`]
          : [`“${first}” is ${b > 0 ? "higher" : "lower"} than “${second}” for the same people`, `«${first}» ${b > 0 ? "أعلى" : "أقل"} من «${second}» عند الأشخاص أنفسهم`]
      : pair
        ? b === 0
          ? [`“${y}” differs between “${first}” and “${second}”`, `يختلف «${y}» بين «${first}» و«${second}»`]
          : [`“${y}” is ${b > 0 ? "higher" : "lower"} in “${first}” than in “${second}”`, `«${y}» ${b > 0 ? "أعلى" : "أقل"} في «${first}» من «${second}»`]
        : shake.base === "compare_groups"
          ? [`“${y}” differs between the groups of “${result.group}”`, `يختلف «${y}» بين مجموعات «${result.group}»`]
          : [`“${factor}” has a ${b > 0 ? "positive" : "negative"} relationship with “${y}”`, `العلاقة بين «${factor}» و«${y}» ${b > 0 ? "موجبة" : "سالبة"}`];
  const sought: Pair = shake.base === "compare_groups" || shake.base === "repeated" ? ["a difference", "فرق"] : shake.base === "mediation" ? [`an indirect relationship between “${start}” and “${y}” through ${byWay}`, `علاقة غير مباشرة بين «${start}» و«${y}» من خلال ${byWayAr}`] : ["a relationship", "علاقة"];
  const unclear: Pair = [`There is no sufficient evidence of ${sought[0]}`, `لا توجد أدلة كافية على وجود ${sought[1]}`];
  const finding = (clear(main) ? found : unclear)[at];
  say(`Main analysis (${name(main.label)}): ${finding} (${stats}).`, `التحليل الأساسي (${name(main.label)}): ${finding} (${stats}).`);
  say(`The reason for this analysis, written before the other ways were calculated: “${shake.reason}”`, `سبب اختيار هذا التحليل، وهو مكتوب قبل حساب الطرق الأخرى: «${shake.reason}»`);

  const [total, same, other, lost] = ["ways", "same_result", "other_result", "not_calculated"].map((c) => cell(choices, 0, c) ?? 0);
  if (other === 0 && lost === 0) {
    say(`Number of ways: ${total}, the main one included. All of them lead to the same result.`, `عدد الطرق: ${total}، منها التحليل الأساسي. كلها تصل إلى نفس النتيجة.`);
  } else {
    say(
      `Number of ways: ${total}, the main one included. The same result: ${same}. Another result: ${other}.${lost > 0 ? ` Not calculated: ${lost}.` : ""}`,
      `عدد الطرق: ${total}، منها التحليل الأساسي. نفس النتيجة: ${same}. نتيجة أخرى: ${other}.${lost > 0 ? ` تعذر حسابها: ${lost}.` : ""}`,
    );
  }
  if (other > 0) {
    // The choices where another result is more common than among all the ways.
    const where = choices.rows.flatMap((r, i) => {
      const [of, differ] = [cell(choices, i, "ways") ?? 0, cell(choices, i, "other_result") ?? 0];
      return i > 0 && differ / of > other / total ? [locale === "ar" ? `${name(r.label)} (${differ} من ${of})` : `${name(r.label)} (${differ} of ${of})`] : [];
    });
    if (where.length > 0) say(`Another result appears most with: ${where.join("; ")}.`, `تظهر النتيجة الأخرى أكثر مع: ${where.join("؛ ")}.`);
    const against = Number(result.notes.find((n) => n.code === "opposite_ways")?.detail.key ?? 0);
    if (against > 0) say(`Ways with a clear result in the opposite direction: ${against}.`, `طرق نتيجتها واضحة لكن في الاتجاه المعاكس: ${against}.`);
    if (clear(main)) {
      say("So the result depends on these choices, and any report of it has to name them.", "إذن النتيجة تتأثر بهذه الاختيارات، ويجب ذكر ذلك معها.");
    } else {
      say(
        `${tested ? "Some ways give p below .05." : "Some ways have an interval without zero."} This can happen by chance when many ways are tried, so they do not replace the main result.`,
        `${tested ? "بعض الطرق أعطت قيمة احتمالية أقل من .05." : "في بعض الطرق لا تشمل فترة الثقة الصفر."} قد يحدث هذا بالصدفة عند تجربة طرق كثيرة، فهي لا تحل محل النتيجة الأساسية.`,
      );
    }
  }
  const lostSamples = lostIn(result).flatMap((l) => (ways.rows[l.row] ? [{ ...l, label: { ...ways.rows[l.row].label, key: `|${peopleAndFactors(ways.rows[l.row].label.key)}` } }] : []));
  const counted = (some: typeof lostSamples) => some.map((l) => `${name(l.label)} (${l.lost})`).join(locale === "ar" ? "؛ " : "; ");
  const unsure = lostSamples.filter((l) => l.unsure);
  if (unsure.length > 0) {
    say(
      `Many of the ${unsure[0].asked} repeated samples could not be calculated here: ${counted(unsure)}. The samples that are lost are often the unusual ones, and nobody can know where they would have moved the ends. So the percentile and the bias-corrected intervals of these ways are approximate, and the table marks them “unsure”. The Monte Carlo interval does not use these samples.`,
      `تعذر حساب عدد كبير من العينات المعادة (عددها ${unsure[0].asked}) هنا: ${counted(unsure)}. والعينات التي تعذر حسابها تكون في الغالب غير معتادة، ولا يمكن معرفة إلى أين كانت ستحرك طرفي الفترة. لذلك فإن فترة المئينات والفترة المصححة من التحيز في هذه الطرق تقريبيتان، ومكتوب معهما في الجدول «غير مؤكدة». أما فترة مونت كارلو فلا تستخدم هذه العينات.`,
    );
  }
  const estimates = all.flatMap((w) => (w.estimate === null ? [] : [w.estimate]));
  // Effect sizes of the three tests for many groups are not one measure.
  if (main.low !== null) {
    const [from, to] = [Math.min(...estimates), Math.max(...estimates)].map((v) => num("b", v));
    say(`Across all the ways, the number is between ${from} and ${to}.`, `في كل الطرق، يقع الرقم بين ${from} و${to}.`);
  }
  const effects = table("shake_effects");
  if (effects && effects.rows.length === 2) {
    const [whole, direct] = [0, 1].map((i) => {
      const [value, low, high, q] = ["estimate", "ci_low", "ci_high", "p"].map((c) => cell(effects, i, c));
      return [`B = ${num("b", value)}, 95% interval ${num("b", low)} to ${num("b", high)}, ${pText(q ?? 1)}`, `B = ${num("b", value)}، فترة الثقة 95% من ${num("b", low)} إلى ${num("b", high)}\u200f، ${pText(q ?? 1)}`];
    });
    say(
      `Two other questions, which are not among the ways: the total relationship of “${start}” with “${y}” (${whole[0]}), and the direct one beside the mediators (${direct[0]}). An indirect relationship can be there without a clear total one, and a direct one can stand beside it, so neither of the two confirms or refutes it.`,
      `سؤالان آخران ليسا من هذه الطرق: العلاقة الكلية بين «${start}» و«${y}» (${whole[1]})، والعلاقة المباشرة مع وجود المتغيرات الوسيطة (${direct[1]}). قد توجد علاقة غير مباشرة دون علاقة كلية واضحة، وقد تبقى معها علاقة مباشرة، لذلك لا يؤكدها أي منهما ولا ينفيها.`,
    );
  }
  const beside = table("shake_beside");
  if (beside?.rows.length && pair) {
    const [share, low, high, q, moved] = ["percent", "low_percent", "high_percent", "p", "n"].map((c) => cell(beside, 0, c));
    say(
      `Another question, which is not one of the ways: of the ${moved} people who changed, ${num("percent", share)}% are higher in “${pair[0]}” (95% interval ${num("percent", low)}% to ${num("percent", high)}%, ${pText(q ?? 1)}). This counts people, however far each one moved, so it can differ from the average change without either being wrong.`,
      `سؤال آخر ليس من هذه الطرق: من بين ${moved} شخصًا تغيّروا، ${num("percent", share)}% أعلى في «${pair[0]}» (فترة الثقة 95% من ${num("percent", low)}% إلى ${num("percent", high)}%، ${pText(q ?? 1)}). هذا عدّ للأشخاص مهما كان مقدار تغير كل منهم، فقد يختلف عن متوسط التغير دون أن يكون أحدهما خطأ.`,
    );
  }
  say(
    shake.base === "repeated" && Number(left("with_gaps")) > 0
      ? "The ways share most of their people, so their count is not a probability and adds no new evidence. The main analysis stays the one that was chosen first."
      : "All the ways use the same people, so their count is not a probability and adds no new evidence. The main analysis stays the one that was chosen first.",
    shake.base === "repeated" && Number(left("with_gaps")) > 0
      ? "معظم الأشخاص مشتركون بين كل الطرق، فعددها ليس احتمالًا ولا يضيف دليلًا جديدًا. ويبقى التحليل الأساسي هو الذي اختير أولًا."
      : "كل الطرق تستخدم الأشخاص أنفسهم، فعددها ليس احتمالًا ولا يضيف دليلًا جديدًا. ويبقى التحليل الأساسي هو الذي اختير أولًا.",
  );

  if (pair) foot(`The number is “${pair[0]}” minus “${pair[1]}”.`, `الرقم هو «${pair[0]}» ناقص «${pair[1]}».`);
  foot(
    `The ways and their order are fixed before anything is calculated, and all of them are shown. The same result means: ${tested ? "p on the same side of .05, and when it is below, the same direction." : "the interval leaves zero out in both, on the same side, or includes it in both."}`,
    `الطرق وترتيبها ثابتة قبل أي حساب، وكلها معروضة. نفس النتيجة تعني أن ${tested ? "القيمة الاحتمالية على نفس الجانب من .05، وإن كانت أقل منه فالاتجاه واحد أيضًا." : "فترة الثقة في الطريقتين لا تشمل الصفر وتقع على الجانب نفسه منه، أو تشمله في الاثنتين."}`,
  );
  if (shake.base === "mediation") {
    const [samples, seed, draws] = ["boot_samples", "boot_seed", "coefficient_draws"].map((code) => result.notes.find((n) => n.code === code)?.detail.key ?? "");
    foot(
      `Percentile and bias-corrected intervals stand on the same samples of the people: ${samples} are drawn for each group of people and factors (start number ${seed}). Monte Carlo draws the coefficients ${draws} times from their estimates and errors instead. With the same people and factors, the three are about one number, and only the interval differs. The bias-corrected one gives more false alarms than the percentile one.`,
      `فترة المئينات والفترة المصححة من التحيز مبنيتان على العينات نفسها المسحوبة من الأشخاص: ${samples} عينة لكل مجموعة من الأشخاص والعوامل (رقم البداية ${seed}). أما مونت كارلو فيسحب المعاملات ${draws} مرة من تقديراتها وأخطائها المعيارية. ومع نفس الأشخاص والعوامل يكون الرقم واحدًا في الثلاثة، والاختلاف في فترة الثقة فقط. والمصححة تعطي إنذارات كاذبة أكثر من المئينات.`,
    );
    const few = lostSamples.filter((l) => !l.unsure);
    if (few.length > 0) foot(`Samples that could not be calculated and were left out: ${counted(few)}.`, `عينات تعذر حسابها فتم استبعادها: ${counted(few)}.`);
    if (result.robust) foot("The Monte Carlo intervals and those of the total and the direct relationship stand on robust errors (HC3), as in the main analysis.", "فترات مونت كارلو وفترتا العلاقة الكلية والمباشرة مبنية على أخطاء معيارية متينة (HC3)، كما في التحليل الأساسي.");
  }
  if (shake.base === "regression" || shake.base === "mediation") {
    const inAll = shake.base === "mediation";
    foot(
      `People far from the model: a deleted studentized residual beyond 3 (${left("no_residual")}). Influential people: Cook's distance above 4/n (${left("no_pull")}). Both are judged once, in the main model${inAll ? ", and in any of its equations" : ""}.`,
      `البعيدون عن النموذج: من تتجاوز بواقيهم المعيارية المحذوفة 3 (عددهم ${left("no_residual")}). الأكثر تأثيرًا: من تزيد مسافة كوك لديهم عن 4 مقسومة على عدد الأشخاص (عددهم ${left("no_pull")}). ويُحسب الاثنان مرة واحدة في النموذج الأساسي${inAll ? "، وفي أي من معادلاته" : ""}.`,
    );
    if (shake.debated.length > 0) {
      foot(
        `Factors that could be in the model or not, as named before the calculation: ${list(shake.debated)}. Every way uses ${result.details?.fillMeans ? "the same people" : "the people who answered all the factors"}.`,
        `عوامل يمكن أن تكون في النموذج أو خارجه، كما حُددت قبل الحساب: ${list(shake.debated)}. وكل الطرق تشمل ${result.details?.fillMeans ? "الأشخاص أنفسهم" : "من أجابوا عن كل العوامل"}.`,
      );
    }
  } else {
    const inside: Pair = shake.base === "compare_groups" ? [" of their group", " في مجموعتها"] : shake.base === "repeated" ? [" of the changes", " للتغير"] : [" of either column", " في أي من العمودين"];
    foot(
      `Extreme values: more than 3 times the interquartile range beyond the quartiles${inside[0]} (${left("no_extreme")} people). Far values: more than 1.5 times, as in a box plot (${left("no_far")} people).`,
      `القيم المتطرفة: تبعد عن الربيعين${inside[1]} أكثر من 3 أمثال المدى الربيعي (عدد أصحابها ${left("no_extreme")}). القيم البعيدة: أكثر من 1.5 مثل، كما في رسم الصندوق (عدد أصحابها ${left("no_far")}).`,
    );
  }
  const used = new Set(ways.rows.map((r) => r.label.key.split("|")[1]));
  if (shake.base === "repeated") {
    foot(
      "By ranks, the difference is the typical change of a person (Hodges-Lehmann), with its own interval. It is the average change where the changes spread evenly to both sides.",
      "في الطريقة بالرتب، الفرق هو التغير المعتاد للشخص (هودجز-ليمان)، وله فترة ثقة خاصة به. ويساوي متوسط التغير عندما تتوزع التغيرات بالتساوي على الجانبين.",
    );
    if (used.has("with_gaps")) {
      foot(
        `People with one of the two measurements: ${left("with_gaps")}. A model with a level for each person (REML) lets them count, with errors that take each person as one piece (CR2). With nobody missing it gives the paired t-test. It is fair when the measurement that is there explains why the other one is missing.`,
        `عدد من لهم قياس واحد من الاثنين: ${left("with_gaps")}. يدخلون في الحساب بنموذج له مستوى خاص بكل شخص (REML)، وأخطاء معيارية تعتبر كل شخص قطعة واحدة (CR2). وإذا لم ينقص أحد فهو اختبار ت للعينات المترابطة نفسه. وهذا سليم إذا كان القياس الموجود يفسر غياب الآخر.`,
      );
    }
    if (result.details?.oneSided) foot("Every way asks about the same side as the main analysis, so a way whose number points to the other side has a p of .5 or more. The count of people who are higher asks about that side too.", "كل الطرق تختبر الاتجاه نفسه الذي في التحليل الأساسي، لذلك إذا أشار رقم إحدى الطرق إلى الاتجاه الآخر كانت قيمتها الاحتمالية .5 أو أكثر. وكذلك عدد الأشخاص الأعلى.");
  }
  const skipped = rules.filter((r) => r.rule !== "with_gaps" && !used.has(r.rule)).map((r) => name({ key: r.rule, names: [] }));
  if (skipped.length > 0) {
    foot(
      `Not a separate way here, because it leaves out nobody or the same people as another rule: ${list(skipped)}.`,
      `لم تُحسب كطريقة منفصلة، لأنها لا تنطبق على أحد أو تنطبق على نفس أشخاص قاعدة أخرى: ${list(skipped)}.`,
    );
  }
  if (shake.base === "compare_groups") {
    if (result.details?.oneSided) {
    foot("Every way asks about the same side as the main analysis, so a way whose number points to the other side has a p of .5 or more.", "كل الطرق تختبر الاتجاه نفسه الذي في التحليل الأساسي، لذلك إذا أشار رقم إحدى الطرق إلى الاتجاه الآخر كانت قيمته الاحتمالية .5 أو أكثر.");
  }
  if (pair) foot("By ranks, the difference is the typical one between a person of each group (Hodges-Lehmann), with its own interval.", "في الطريقة بالرتب، الفرق هو الفرق المعتاد بين شخص من كل مجموعة (هودجز-ليمان)، وله فترة ثقة خاصة به.");
    else foot("Effect size: eta squared, and epsilon squared by ranks. The two are not the same measure.", "حجم الأثر: مربع إيتا، ومربع إبسلون في الطريقة بالرتب. وهما مقياسان مختلفان.");
  }
  foot(
    "People who were left out while preparing the data are not in any of these ways. The idea is known as multiverse analysis (Steegen et al., 2016).",
    "من استُبعدوا عند تجهيز البيانات ليسوا في أي من هذه الطرق. وتُعرف الفكرة باسم Multiverse analysis (Steegen et al., 2016).",
  );

  const headed = shake.debated.length > 0;
  const isUnsure = unsureWays(result);
  figures.push({
    type: "ways",
    caption: [
      `Each row is one way, in a fixed order. The line is the 95% interval. A filled dot means ${tested ? "p below .05" : "that the interval leaves zero out"}. The dashed line is the main analysis.`,
      `كل صف طريقة واحدة، بترتيب ثابت. الخط الأفقي هو فترة الثقة 95%. الدائرة الممتلئة تعني ${tested ? "قيمة احتمالية أقل من .05" : "أن فترة الثقة لا تشمل الصفر"}. والخط المتقطع هو التحليل الأساسي.`,
    ][at],
    x: shake.base === "regression" && pair ? `${number}: ${pair.join(locale === "ar" ? " ناقص " : " minus ")}` : number,
    main: ["Main", "الأساسي"][at],
    lost: SHAKE_WORDS.not_calculated[at],
    ways: all.map((w, i) => {
      const { test, people, factors } = parts(w.label);
      const before = i > 0 ? parts(all[i - 1].label).factors : null;
      const group = factors ? factors.charAt(0).toUpperCase() + factors.slice(1) : name({ key: "all_factors", names: [] });
      return { name: `${isUnsure(w.label.key) ? UNSURE[at] : ""}${test}${locale === "ar" ? "، " : ", "}${people}`, group: headed && before !== factors ? group : null, estimate: w.estimate, low: w.low, high: w.high, clear: clear(w) };
    }),
  });
  return { paragraphs, footnotes, figures };
}

/** What a saved result says it was about. */
export const shakeAbout = (result: DataAnalysisResult): string[] => {
  const { base, focal } = result.shake!;
  if (base === "repeated") return pairOf(result) ?? [];
  if (base === "mediation") return focal.length > 0 ? focal : [result.model?.focal, result.outcome].filter((x): x is string => Boolean(x));
  return base === "correlation" ? focal : [result.outcome, base === "regression" ? focal.join(": ") : result.group].filter((x): x is string => Boolean(x));
};
