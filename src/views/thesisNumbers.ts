/** Reads the numbers and the headings of a thesis table, in Arabic or English. */

export interface ThesisNumber {
  value: number;
  decimals: number;
  /** "< .001" gives a limit, not a value. */
  bound: "<" | ">" | null;
  percent: boolean;
  /** As written in the thesis. */
  text: string;
  /** Where its sign, limit and digits stand in the cell, as [from, to); null when that is not certain. */
  span: [number, number] | null;
}

const MARKS = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u061c]/g;
const digits = (s: string) =>
  s.replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0));

/** Western digits and signs, without the marks that only set the direction. */
export const plain = (s: string) =>
  digits(s.normalize("NFKC").replace(MARKS, ""))
    .replace(/[\u2212\u2010\u2011]/g, "-")
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, "");

/** A cleaned text that knows where each of its letters stood in the original. */
export class Mapped {
  constructor(readonly text: string, private readonly at: number[], private readonly known = true) {}

  static of(original: string): Mapped {
    let text = "";
    const at: number[] = [];
    let i = 0;
    for (const c of original) {
      const clean = plain(c);
      text += clean;
      for (let k = 0; k < clean.length; k++) at.push(i);
      i += c.length;
    }
    // Letters that join with their neighbours change the count; numbers never do.
    const whole = plain(original);
    return whole === text ? new Mapped(text, at) : new Mapped(whole, [], false);
  }

  without(pattern: RegExp): Mapped {
    const at = [...this.at];
    let removed = 0;
    const text = this.text.replace(pattern, (found: string, ...rest: unknown[]) => {
      const from = rest.find((x): x is number => typeof x === "number")!;
      if (this.known) at.splice(from - removed, found.length);
      removed += found.length;
      return "";
    });
    return new Mapped(text, at, this.known);
  }

  /** The same letters in the same places, some of them written in another way. */
  with(text: string): Mapped {
    return new Mapped(text, this.at, this.known && text.length === this.text.length);
  }

  span(from: number, to: number): [number, number] | null {
    return this.known && to > from ? [this.at[from], this.at[to - 1] + 1] : null;
  }
}

/** Whether the table writes 3,41 for 3.41. */
export const usesDecimalComma = (texts: string[]) =>
  texts.some((t) => /^[-+]?(\d{1,3}[,،](\d{1,2}|\d{4,})|0[,،]\d+)$/.test(plain(t).replace(/[\s*%()]/g, "")));

/** The numbers of a cell that holds nothing but numbers; null for words, ranges and empty cells. */
export function readNumbers(cell: string, decimalComma = false): ThesisNumber[] | null {
  const small = /^([<>]?)\s*([-+]?\d(?:\.\d+)?)\s*(?:e|[×x]\s*10\s*\^?)\s*([-+]?\d{1,3})$/i.exec(plain(cell).trim());
  if (small) {
    const power = Number(small[3]);
    return [{ value: Number(`${small[2]}e${power}`), decimals: (small[2].split(".")[1]?.length ?? 0) - power, bound: (small[1] as "<" | ">") || null, percent: false, text: cell.trim(), span: null }];
  }
  let mapped = Mapped.of(cell).without(/\^\S*/g).without(/[*†‡]/g);
  if (!/\d/.test(mapped.text) || /\p{L}/u.test(mapped.text)) return null;
  mapped = decimalComma ? mapped.with(mapped.text.replace(/(\d)[,،](?=\d)/g, "$1.")) : mapped.without(/(?<=\d),(?=\d{3}(?!\d))/g);
  const text = mapped.text;
  // 18-25 and 1.80 - 2.60 are ranges, 12/30 is a share, 1.2.3 is a section.
  if (/\d\s*[-–—/:]\s*\d/.test(text) || /\d\.\d+\.\d/.test(text)) return null;
  const found: ThesisNumber[] = [];
  const rest = text.replace(/([<>≤≥]?)\s*([-+]?)\s*(\d+(?:\.\d+)?|\.\d+)(-?)\s*(%?)\s*([<>]?)/g, (all: string, before: string, sign: string, body: string, signAfter: string, percent: string, after: string, from: number) => {
    // Typed from right to left, "< .001" can end up as ".001 >" and "-0.45" as "0.45-".
    const limit = before.replace("≤", "<").replace("≥", ">") || (after === ">" ? "<" : after === "<" ? ">" : "");
    const value = Number(body) * (sign === "-" || signAfter === "-" ? -1 : 1);
    const start = from + all.length - all.trimStart().length;
    const end = after ? from + all.trimEnd().length : from + all.lastIndexOf(body) + body.length + (signAfter ? 1 : 0);
    found.push({ value, decimals: body.split(".")[1]?.length ?? 0, bound: (limit as "<" | ">") || null, percent: percent !== "", text: all.trim(), span: percent && after ? null : mapped.span(start, end) });
    return " ";
  });
  return /^[\s()[\]±,،;=%]*$/.test(rest) && found.length > 0 ? found : null;
}

const SAME: Record<string, string> = { ذكور: "ذكر", اناث: "انثي", males: "male", females: "female" };

/** Text for comparing: one spelling for each letter, no marks, no "ال". */
export function words(text: string): string[] {
  return plain(text)
    .replace(/\^/g, "")
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/%/g, " percent ")
    .split(/[^\p{L}\p{N}.]+/u)
    .map((w) => w.replace(/^\.+|\.+$/g, ""))
    .map((w) => (w.length > 4 && w.startsWith("ال") ? w.slice(2) : w))
    .map((w) => SAME[w] ?? w)
    .filter(Boolean);
}

type Rule = readonly [keys: string[], names: string[], exact?: string[]];
/** In order: the first rule that fits decides. An empty key list means "known, but the app has no such number". */
const RULES: Rule[] = [
  [[], ["جدوليه", "critical value", "فرضي", "hypothetical", "متوسط الرتب", "مجموع الرتب", "mean rank", "sum of ranks"]],
  [["cum_percent"], ["تراكمي", "تراكميه", "cumulative"]],
  [["tolerance"], ["tolerance", "التحمل"]],
  [["scale_mean"], ["scale mean", "متوسط المجموع", "متوسط المقياس"]],
  [["scale_var"], ["scale variance", "تباين المجموع", "تباين المقياس"]],
  [["alpha_if_deleted"], ["عند حذف", "اذا حذف", "اذا حذفت", "بعد حذف", "حاله حذف", "if item deleted", "if deleted"]],
  [["item_total_r"], ["corrected item", "الارتباط المصحح", "الارتباط الكلي المصحح"]],
  [["alpha_std"], ["standardized alpha", "standardised alpha", "الفا المعياريه", "based on standardized items"]],
  [["alpha"], ["الفا", "alpha", "كرونباخ", "cronbach"]],
  [["r2_change"], ["r2 change", "r square change", "التغير في معامل التحديد"]],
  [["adj_r2"], ["adjusted", "adj r2", "معامل التحديد المعدل", "معامل التحديد المصحح", "r2 المعدل"]],
  [["r2"], ["معامل التحديد", "r square", "r squared", "r2"]],
  [["see"], ["error of the estimate", "الخطا المعياري للتقدير"]],
  [["ci_low", "boot_low"], ["ci lower", "ci low", "lower bound", "llci", "ادني لفتره", "ادني لفتره الثقه", "الثقه الادني", "الحد الادني لفتره"], ["lower", "ll"]],
  [["ci_high", "boot_high"], ["ci upper", "ci high", "upper bound", "ulci", "اعلي لفتره", "الثقه الاعلي", "الحد الاعلي لفتره"], ["upper", "ul"]],
  [["ci_low", "boot_low", "min"], ["الحد الادني"]],
  [["ci_high", "boot_high", "max"], ["الحد الاعلي"]],
  [["ci"], ["confidence interval", "فتره الثقه", "فترات الثقه", "ci"]],
  [["se", "boot_se", "se_diff"], ["std error", "standard error", "الخطا المعياري", "خطا معياري"], ["se", "s.e", "boot se"]],
  [["sd"], ["الانحراف المعياري", "انحراف معياري", "std deviation", "standard deviation", "std dev"], ["sd", "s.d", "std", "ع"]],
  [["ms"], ["mean square", "متوسط المربعات", "متوسط مجموع المربعات"]],
  [["ss"], ["sum of squares", "مجموع المربعات"], ["ss"]],
  [["diff"], ["mean difference", "الفرق بين المتوسطين", "الفرق بين المتوسطات", "فرق المتوسطات", "فرق المتوسطين", "فروق المتوسطات", "متوسط الفرق"]],
  [["mean"], ["المتوسط", "متوسط", "mean"], ["m", "م"]],
  [["median"], ["median", "الوسيط"]],
  [["min"], ["minimum", "اقل قيمه", "ادني قيمه", "اصغر قيمه"], ["min"]],
  [["max"], ["maximum", "اعلي قيمه", "اكبر قيمه"], ["max"]],
  [["weight"], ["الوزن النسبي", "الوزن المئوي", "الاهميه النسبيه", "relative weight"]],
  [["df1"], ["df1"]],
  [["df2"], ["df2"]],
  [["df"], ["درجات الحريه", "درجه الحريه", "degrees of freedom"], ["df", "د.ح", "د ح"]],
  [["p_holm"], ["holm", "هولم"]],
  [["p_bonferroni"], ["bonferroni", "بونفيروني", "adj sig"]],
  [["p", "p_holm", "p_exact", "p_approx", "p_bonferroni"], ["sig", "p value", "الدلاله", "دلاله", "الاحتماليه", "significance"], ["p", "الدلاله"]],
  [["f"], ["قيمه ف", "النسبه الفائيه", "f value", "ف المحسوبه", "levene statistic", "احصائي ليفين"], ["f", "ف", "statistic", "الاحصائي"]],
  [["t"], ["قيمه ت", "t value", "ت المحسوبه", "t test"], ["t"]],
  [["t", "n", "count"], [], ["ت"]],
  [["vif"], ["vif", "تضخم التباين"]],
  [["beta"], ["beta", "بيتا", "β", "المعامل المعياري", "standardized coefficients", "standardised coefficients"]],
  [["b"], ["unstandardized", "unstandardised", "معامل الانحدار", "غير المعياريه", "غير المعياري"], ["b", "ب"]],
  [["cohen_d"], ["cohen", "كوهين"], ["d"]],
  [["eta_squared"], ["eta", "ايتا", "η2"]],
  [["cohen_d", "eta_squared"], ["حجم الاثر", "حجم التاثير", "effect size"]],
  [["r"], ["معامل الارتباط", "معامل ارتباط", "pearson", "بيرسون", "spearman", "سبيرمان", "correlation coefficient"], ["r", "ر", "الارتباط"]],
  [["items"], ["عدد الفقرات", "عدد العبارات", "عدد البنود", "n of items", "number of items"], ["items"]],
  [["rank"], ["الترتيب", "ranking"], ["rank", "الرتبه"]],
  [["valid_percent"], ["valid percent", "النسبه الصحيحه"]],
  [["percent", "valid_percent"], ["percent", "percentage", "النسبه المئويه"], ["النسبه", "نسبه"]],
  [["n", "count"], ["حجم العينه", "التكرار", "التكرارات", "frequency", "sample size", "العدد n"], ["n", "ن", "ك", "العدد", "عدد", "count", "freq", "عدد الافراد"]],
];
const SPLIT = RULES.map(([keys, names, exact]) => ({ keys, names: names.map((n) => words(n)), exact: (exact ?? []).map((n) => words(n).join(" ")) }));
/** "HC3 SE" and "OLS SE" are both an SE; which one is asked with `namesRobustErrors`. */
const headingWords = (heading: string) => words(heading).filter((w) => !["hc3", "cr2", "robust", "ols"].includes(w));
const cache = new Map<string, string[] | null>();
/** Words that do not change what a heading means. */
const FILLERS = new Set(
  ["قيمه القيمه مستوي حسابي حسابيه احصائيه احصائي محسوبه نسبه مئويه كلي معامل درجه لعينه عينه خماسي عند في من ل بيرسون كرونباخ جنسون the of a value values score 95 percent 2 tailed asymp s cronbach pearson coefficient bound two sided type iii"].flatMap((w) => words(w)),
);
/** Words of methods with their own errors and p-values. */
const OTHER_ERRORS = new Set(["robust", "wald", "bootstrap", "bootstrapped", "bca", "hc0", "hc1", "hc2", "hc3", "hc4", "cr2", "حصين", "حصينه", "بوتستراب"]);
/** The one such method that the app has. */
export const namesRobustErrors = (heading: string) => words(heading).some((w) => ["hc3", "cr2", "robust", "حصين", "حصينه"].includes(w));
export const namesOrdinaryErrors = (heading: string) => words(heading).some((w) => ["ols", "ordinary", "conventional"].includes(w));
export const namesOtherErrors = (heading: string) => words(heading).some((w) => OTHER_ERRORS.has(w));

/**
 * Whether a heading says nothing more than the name of the statistic. "Mean absolute" and "Bootstrap SE" say more, so
 * their numbers may agree with a saved mean or SE but can never be called different from it.
 */
export function isPlainHeading(heading: string): boolean {
  const all = headingWords(heading);
  const joined = all.join(" ");
  const rule = SPLIT.find((r) => r.exact.includes(joined) || r.names.some((n) => hasWords(all, n)));
  if (!rule) return false;
  if (rule.exact.includes(joined)) return true;
  const known = new Set([...rule.names.flat(), ...rule.exact.flatMap((e) => e.split(" "))]);
  return all.every((w) => known.has(w) || FILLERS.has(w));
}

export const hasWords = (text: string[], name: string[]) =>
  name.length > 0 && text.some((_, i) => name.every((w, j) => text[i + j] === w));

/** Which statistics a heading may stand for; null when it is not the name of a statistic. */
export function statistics(heading: string): string[] | null {
  const known = cache.get(heading);
  if (known !== undefined) return known;
  const all = headingWords(heading);
  const joined = all.join(" ");
  const rule = SPLIT.find((r) => r.exact.includes(joined) || r.names.some((n) => hasWords(all, n)));
  // A long sentence that mentions a percentage is an item of the questionnaire, not a heading.
  const keys = rule && all.length <= 8 ? rule.keys : null;
  cache.set(heading, keys);
  return keys;
}

const SERIAL = new Set(["", "م", "no", "n", "رقم", "رقم فقره", "رقم عباره", "مسلسل", "تسلسل", "item", "فقره", "عباره", "رقم بند"]);
/** A column that only counts the rows: 1, 2, 3. */
export const isSerial = (heading: string, values: number[]) =>
  SERIAL.has(words(heading).join(" ")) && values.length > 1 && values.every((v) => Number.isInteger(v)) && new Set(values).size === values.length && (values.every((v, i) => v === values[0] + i) || !["م", "n"].includes(words(heading).join(" ")));

/** Whether a saved value, rounded as the thesis rounds, gives the number in the thesis. */
export function agrees(n: ThesisNumber, saved: number): boolean {
  if (n.bound) return n.bound === "<" ? saved < n.value : saved > n.value;
  // Most pairs are far apart. Rounding is slow, and a long thesis compares millions of pairs.
  if (Math.abs(n.value - saved) > 0.5 * 10 ** -n.decimals + 0.002 + Math.abs(saved) * 1e-11) return false;
  // Seen with three decimals, as SPSS and the app show it, 3.4449 may have been read as 3.445 and written as 3.45.
  const shown = Math.sign(saved) * Number(`${Math.round(Number(`${Math.abs(saved).toPrecision(12)}`) * 1000 + 1e-9)}e-3`);
  const near = (x: number) => Math.abs(n.value - x) <= 0.5 * 10 ** -n.decimals + 1e-9;
  if (n.decimals > 12) return Math.abs(n.value - saved) <= 0.5 * 10 ** -n.decimals * (1 + 1e-6);
  return near(saved) || (n.decimals < 3 && near(shown));
}

const COUNTS = new Set(["n", "count", "missing", "items", "rank", "df", "df1", "df2"]);
const figuresOf = new WeakMap<ThesisNumber, number>();
/** How much a number says about where it came from: its significant digits. */
export function weight(n: ThesisNumber, key: string): number {
  if (n.bound || n.value === 0 || n.value === 1) return 0;
  if (COUNTS.has(key)) return Math.abs(n.value) >= 10 ? 1 : 0.5;
  if (n.decimals > 12) return 4;
  const figures = figuresOf.get(n) ?? Math.abs(n.value).toFixed(n.decimals).replace(".", "").replace(/^0+/, "").length;
  figuresOf.set(n, figures);
  return Math.min(figures, key.endsWith("percent") || key === "weight" ? 3 : 4);
}
