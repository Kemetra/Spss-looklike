import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for a relationship that may be stronger for one of the two people of a pair. */
type Pair = readonly [en: string, ar: string];

export const PAIR_LINKS_TITLE: Pair = ["Is a relationship stronger for one of the two people of a pair?", "هل العلاقة أقوى عند أحد طرفي الزوج؟"];

export const PAIR_LINKS_TABLES: Record<string, Pair> = {
  pair_differences: ["The difference between the two people in each relationship", "الفرق بين الطرفين في كل علاقة"],
  pair_links: ["Each relationship on its own", "كل علاقة وحدها"],
  pair_rest: ["What the factors leave unexplained in the two results", "ما لا تفسره العوامل في النتيجتين"],
};

export const PAIR_LINKS_WORDS: Record<string, Pair> = {
  b_first: ["B, first person", "B للطرف الأول"],
  b_second: ["B, second person", "B للطرف الثاني"],
  diff: ["First minus second", "الأول ناقص الثاني"],
  sd_first: ["Standard deviation, first person", "الانحراف المعياري للطرف الأول"],
  sd_second: ["Standard deviation, second person", "الانحراف المعياري للطرف الثاني"],
  r: ["Correlation between the two", "الارتباط بين الاثنين"],
};

type Locale = "ar" | "en";
/** own: the answer of the person whose result it is. other: the answer of the other person of the pair. */
type Whose = "own" | "other";
const WHOSE: Record<Whose, Pair> = { own: ["Own answer", "إجابة الشخص نفسه"], other: ["Answer of the other person", "إجابة الطرف الآخر"] };
const whoseOf = (key: string): Whose => (key.startsWith("own|") ? "own" : "other");

export function pairLinksRow(id: string, l: ResultLabel, locale: Locale): string | null {
  const ar = locale === "ar";
  if (id === "pair_rest") return l.names.join(ar ? " و" : " and ");
  if (id !== "pair_links" && id !== "pair_differences") return null;
  const [a = "", b = ""] = l.names;
  const how = WHOSE[whoseOf(l.key)][ar ? 1 : 0];
  // The key of a link starts with the result, and its name with the factor.
  if (id === "pair_links") return ar ? `${how}: ${b} مع ${a}` : `${how}: ${b} with ${a}`;
  return ar ? `${how}: ${a} ناقص ${b}` : `${how}: ${a} minus ${b}`;
}

const at = (t: ResultTable | undefined, row: number, column: string): number | null => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

/** "trust (mother)" and "trust (father)" are "trust" of "mother" and of "father". Names without a role stand as they are. */
export function rolesIn(first: string, second: string): { name: string | null; roles: [string, string] } {
  const [a, b] = [first, second].map((x) => /^(.+) \(([^()]+)\)$/.exec(x));
  return a && b && a[1] === b[1] && a[2] !== b[2] ? { name: a[1], roles: [a[2], b[2]] } : { name: null, roles: [first, second] };
}

/** The result by its name alone where both people have it under one name, and otherwise both. */
export function resultOfPair({ outcome, further }: DataAnalysisResult, locale: Locale): string {
  const [first, second] = [outcome ?? "", further?.others[0] ?? ""];
  return rolesIn(first, second).name ?? [first, second].filter(Boolean).join(locale === "ar" ? " و" : " and ");
}

export interface PairDifference {
  row: number;
  key: string;
  whose: Whose;
  /** The factor that belongs to the result of the first person, and the one that belongs to that of the second. */
  factors: [string, string];
  /** The results of the two people. */
  results: [string, string];
  b: [number, number];
  diff: number;
  df: number | null;
  t: number | null;
  p: number;
  /** After the correction for the number of differences. */
  clear: boolean;
  /** The person for whom the relationship is stronger. null: it goes the one way for one of them and the other way for the other. */
  stronger: 0 | 1 | null;
  /** Whether each of the two relationships is clear on its own. */
  alone: [boolean, boolean];
}

export function pairDifferences(result: DataAnalysisResult): PairDifference[] {
  const of = (id: string) => result.tables.find((t) => t.id === id);
  const [t, links, rest] = ["pair_differences", "pair_links", "pair_rest"].map(of);
  const results = (rest?.rows[0]?.label.names ?? []) as [string, string];
  // A file without the names of the two results cannot say who the two people are.
  if (results.length !== 2) return [];
  return (t?.rows ?? []).flatMap(({ label }, row) => {
    const [first, second, diff, p] = ["b_first", "b_second", "diff", "p_holm"].map((c) => at(t, row, c));
    if (first === null || second === null || diff === null || p === null) return [];
    const whose = whoseOf(label.key);
    const factors = label.names as [string, string];
    const alone = factors.map((name, i) => {
      const k = links?.rows.findIndex((r) => whoseOf(r.label.key) === whose && r.label.names[0] === results[i] && r.label.names[1] === name) ?? -1;
      return (at(links, k, "p") ?? 1) < 0.05;
    }) as [boolean, boolean];
    return [{
      row, key: label.key, whose, factors, results, b: [first, second], diff, df: at(t, row, "df"), t: at(t, row, "t"), p, clear: p < 0.05,
      stronger: first * second < 0 ? null : Math.abs(first) >= Math.abs(second) ? 0 : 1,
      alone,
    }];
  });
}

/** What is compared, for a sentence or a list: "“trust” with the person's own “amount”". */
export function sayPairLink({ whose, factors, results }: PairDifference, quote: (s: string) => string): Pair {
  const [factor, outcome] = [rolesIn(...factors), rolesIn(...results)];
  const [x, y] = [factor.name ?? factors.join(" / "), outcome.name ?? results.join(" / ")].map(quote);
  return whose === "own"
    ? [`each person's own ${x} with their ${y}`, `${x} لكل طرف مع ${y} للطرف نفسه`]
    : [`the other person's ${x} with ${y}`, `${x} للطرف الآخر مع ${y}`];
}

interface Tools {
  ar: boolean;
  plain: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
  say: (en: string, arabic: string) => void;
  foot: (en: string, arabic: string) => void;
  warn: (en: string, arabic: string) => void;
  quote: (s: string) => string;
  range: (t: ResultTable | undefined, i: number, low?: string, high?: string, key?: string) => string | null;
  find: (id: string) => ResultTable | undefined;
}

export function describePairLinks(result: DataAnalysisResult, { ar, plain, pText, ltr, say, foot, warn, quote, range, find }: Tools) {
  const t = find("pair_differences");
  const all = pairDifferences(result);
  const comma = ar ? "، " : ", ";
  for (const d of all) {
    const { roles } = rolesIn(...d.results);
    const [one, two] = roles.map(quote);
    const [en, arabic] = sayPairLink(d, quote);
    const each = [ltr(`B = ${plain("b", d.b[0])}`), ltr(`B = ${plain("b", d.b[1])}`)];
    const interval = range(t, d.row, "ci_low", "ci_high", "diff");
    const test = [ltr(`t(${plain("df", d.df)}) = ${plain("t", d.t)}`), `${pText(d.p)}${ar ? " بعد تصحيح هولم" : " after Holm"}`].join(comma);
    const numbers: Pair = [
      `${one}: ${each[0]}, ${two}: ${each[1]}, difference ${plain("diff", d.diff)}, 95% interval ${interval}, ${test}`,
      `${one}: ${each[0]}، ${two}: ${each[1]}، الفرق ${ltr(plain("diff", d.diff))}، فترة الثقة 95% ${interval}، ${test}`,
    ];
    if (!d.clear) {
      say(
        `There is no sufficient evidence that the relationship of ${en} differs between ${one} and ${two} (${numbers[0]}). This does not prove that it is the same for both.`,
        `لا توجد أدلة كافية على أن علاقة ${arabic} تختلف بين ${one} و${two} (${numbers[1]}). وهذا لا يثبت أنها متساوية عند الطرفين.`,
      );
    } else if (d.stronger === null && !(d.alone[0] && d.alone[1])) {
      // The sign of an estimate that is not clear is no direction.
      say(
        `The relationship of ${en} differs between ${one} and ${two} (${numbers[0]}).`,
        `علاقة ${arabic} تختلف بين ${one} و${two} (${numbers[1]}).`,
      );
    } else if (d.stronger === null) {
      say(
        `The relationship of ${en} differs between ${one} and ${two}: it goes one way for the first and the other way for the second (${numbers[0]}).`,
        `علاقة ${arabic} تختلف بين ${one} و${two}: اتجاهها عند الأول عكس اتجاهها عند الثاني (${numbers[1]}).`,
      );
    } else {
      const [strong, weak] = d.stronger === 0 ? [one, two] : [two, one];
      say(
        `The relationship of ${en} is stronger for ${strong} than for ${weak} (${numbers[0]}).`,
        `علاقة ${arabic} أقوى عند ${strong} منها عند ${weak} (${numbers[1]}).`,
      );
    }
  }
  const misleading = all.filter((d) => !d.clear && d.alone[0] !== d.alone[1]).map((d) => sayPairLink(d, quote));
  if (misleading.length > 0) {
    warn(
      `On its own, this relationship is clear for one of the two people and not for the other: ${misleading.map((m) => m[0]).join("; ")}. That is no evidence of a difference between them. The test of the difference compares them directly, and it finds none that is clear.`,
      `عند النظر إلى كل طرف وحده تظهر هذه العلاقة واضحة عند أحدهما وغير واضحة عند الآخر: ${misleading.map((m) => m[1]).join("؛ ")}. وهذا ليس دليلًا على فرق بينهما. فاختبار الفرق يقارنهما مباشرة، ولم يجد فرقًا واضحًا.`,
    );
  }
  const r = at(find("pair_rest"), 0, "r");
  foot(
    `Both people of a pair stand in one model (the actor-partner model), so each pair counts once. What the factors leave unexplained in the two results goes together with ${ltr(`r = ${plain("r", r)}`)}, and the test of a difference allows for it.`,
    `يوجد طرفا كل زوج في نموذج واحد (Actor-partner model)، لذلك يُحسب كل زوج مرة واحدة. وما لا تفسره العوامل في النتيجتين مرتبط بمقدار ${ltr(`r = ${plain("r", r)}`)}، واختبار الفرق يراعي ذلك.`,
  );
  foot(
    "The degrees of freedom of a difference follow Satterthwaite, because each person has a spread of their own. The p of a difference in the text has the Holm correction, which counts every row of the table of differences. The intervals are not corrected.",
    "درجات الحرية لكل فرق محسوبة بطريقة Satterthwaite، لأن لكل طرف انتشارًا خاصًا به. وقيمة p لكل فرق في النص بعد تصحيح هولم، الذي يحسب كل صفوف جدول الفروق. أما فترات الثقة فبدون تصحيح.",
  );
  foot(
    "The comparison is in the units of the answers, so both people must have answered the same questions on the same scale. Whether these questions mean the same to both is not checked here. Standardised coefficients (beta) are left out: they can differ only because one person's answers are more spread.",
    "المقارنة بوحدات الإجابات نفسها، لذلك يجب أن يكون الطرفان أجابا عن الأسئلة نفسها بالمقياس نفسه. ولا يفحص هذا التحليل هل تعني الأسئلة الشيء نفسه لهما. والمعاملات المعيارية (بيتا) غير معروضة، لأنها قد تختلف لمجرد أن إجابات أحد الطرفين أوسع انتشارًا.",
  );
  foot(
    "Only pairs in which both people answered all of these columns are used. Pairs that belong to the same place, such as families of one street, are taken as independent of each other.",
    "تُستخدم فقط الأزواج التي أجاب فيها الطرفان عن كل هذه الأعمدة. والأزواج التي تتبع مكانًا واحدًا، مثل أسر من شارع واحد، تُعامل كأنها مستقلة عن بعضها.",
  );
}
