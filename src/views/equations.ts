import { agrees, type ThesisNumber } from "./thesisNumbers";

/** Reads the statistics in a sentence: "r(118) = .505", "بلغ المتوسط الحسابي 3.44", "27% of the variance". The text has one spelling already (`spelled`). */

/** "added": what a step adds to R². */
export type Statistic = "r" | "t" | "f" | "b" | "beta" | "d" | "eta" | "p" | "r2" | "added" | "mean" | "sd" | "alpha";
export const SIGNS: Record<Statistic, string> = { r: "r", t: "t", f: "F", b: "B", beta: "β", d: "d", eta: "η²", p: "p", r2: "R²", added: "ΔR²", mean: "M", sd: "SD", alpha: "α" };

export interface Equation {
  statistic: Statistic;
  df: string[];
  value: number;
  decimals: number;
  /** "p < .001" gives a limit and no value. */
  bound: "<" | ">" | null;
  /** Written with the letter of the statistic, and not only told in words. */
  lettered: boolean;
  /** A correlation of ranks: "ρ", "rs", "τ". */
  ranks: boolean;
  /** Its minus may as well be a dash. */
  dashed: boolean;
  text: string;
  /** Where the letter or, for one told in words, the number stands. */
  from: number;
  to: number;
}

const LETTERS: Record<string, Statistic> = {
  r: "r", "ρ": "r", rs: "r", "τ": "r", "τb": "r", ر: "r", t: "t", ت: "t", f: "f", ف: "f", b: "b", ب: "b", "β": "beta", d: "d", "η2": "eta", "ηp2": "eta", "η²": "eta", "ηp²": "eta",
  p: "p", r2: "r2", "r²": "r2", "r^2": "r2", "δr2": "added", "δr²": "added", "∆r2": "added", m: "mean", م: "mean", sd: "sd", ع: "sd", "α": "alpha", beta: "beta", بيتا: "beta", alpha: "alpha", الفا: "alpha", mean: "mean", sig: "p", "sig.": "p",
};
const DIGITS = "\\d*\\.\\d{2,}(?!\\.?\\d)";
const VALUE = `[-+]?\\s?${DIGITS}`;
const LETTER = "beta|alpha|mean|sig\\.?|بيتا|الفا|δr[2²]|∆r[2²]|r\\^2|r[2²]|ηp?[2²]|sd|rs|τb?|[rρtfbdpmβα]|[رتفبمع]";
const WRITTEN = new RegExp(
  `(?:(?<![\\p{L}\\d_])|(?<=(?<!\\p{L})و)(?=[a-zα-ω]|[رتفبمع]\\s?=))(?<letter>${LETTER})\\)?(?:[- ]values?)?(?:\\s?\\((?:[12]|one|two)[- ](?:tailed|sided)\\))?\\s?(?:\\(\\s?(?<one>\\d+(?:\\.\\d+)?)\\s?(?:[,،]\\s?(?<two>\\d+(?:\\.\\d+)?)\\s?)?\\))?\\s?(?<sign>[=<>≤≥]|(?<=[- ]values?\\s?):?(?=\\s?\\d*\\.)|(?<=[a-zα-ω2²]\\s)(?:is|was|of))\\s{0,6}(?<value>${VALUE})`,
  "gu",
);
/** Between the words for a statistic and its number: names, but no other number and no other statistic, such as the ρ of "ρ = .45". "(4 items)" may stand there. A minus belongs to the number after it. */
const gap = (longest: number, not: string) => `(?:\\(\\s?(?:\\d+ [^()\\d]{1,20}|[^()\\d]{1,20} \\d+)\\)|(?!(?:${not})|[-+]\\s?\\d*\\.\\d)[^\\d.=،,؛;]){0,${longest}}(?:(?<!(?<!\\p{L})\\p{L}{1,3}\\s?)=)?\\s?\\(?\\s?`;
/** Said of a limit or a range, and not of the number of a result. */
const LIMIT = "\\bby\\b|above|below|over|under|at least|at most|between|rang|exceed|higher|lower|greater|less|more|guideline|اعلي|اقل|اكبر|اصغر|بين |تتراوح|تراوح|يزيد|تزيد|تجاوز|يتجاوز|حد |الحد|بمقدار";
const TOLD: [Statistic, string][] = [
  ["r", `(?:معامل (?:ال)?ارتباط(?: بيرسون| سبيرمان)?|قيمه \\(?ر\\)?(?!\\p{L})|(?<!intraclass )\\bcorrelation(?: coefficient)?\\b)(?! داخل)${gap(120, "عند|مستوي|دلال|level|signific")}`],
  ["t", `قيمه \\(?ت\\)?(?: المحسوبه)?${gap(120, "عند|مستوي|دلال")}`],
  ["f", `قيمه \\(?ف\\)?(?: المحسوبه)?${gap(120, "عند|مستوي|دلال")}`],
  ["beta", `(?<!\\p{L})(?:قيمه )?بيتا(?!\\p{L})${gap(60, "عند|مستوي|دلال")}`],
  ["p", `(?:القيمه الاحتماليه|قيمه (?:ال)?احتماليه|قيمه (?:ال)?دلاله|مستوي (?:ال)?دلاله|(?:ال)?دلاله الاحصائيه|\\bsig\\b\\.?)${gap(30, "عند|level")}`],
  // "ذات دلالة إحصائية بين" goes on with other words, so only these may stand between.
  ["p", "(?<!\\p{L}|(?:روح|قوه) )و?(?:(?:مستوي|قيمه) )?(?:ب?(?:ال)?(?:دلاله|معنويه|احتماليه)|(?:ال)?احتمال)(?: (?:ال)?(?:احصائيه|معنويه|احتماليه|محسوبه|بلغت|بلغ|كانت|هي|تساوي|قيمتها|قدرها))*\\s?[:=(]{0,2}\\s?"],
  ["r2", `(?:معامل التحديد(?: المعدل| المصحح)?|\\br[- ]squared?\\b|\\bcoefficient of determination\\b)${gap(90, `${LIMIT}|تغير|change`)}`],
  ["mean", `(?:(?<!\\p{L}|في )[وبف]?(?:ال)?متوسط(?:ات|ي|ا|ان|ين)?(?!\\p{L})(?! (?:الفرق|الفروق|فرق|القوه|الشده|الحجم|الرتب|رتب|المربعات|مربعات|التباين|المتوقع|المقياس))|(?<!on |expected )\\b(?:mean|average)s?\\b(?! (?:that|the) )(?! (?:diff|rank|square|absolute|variance|expected|gap|increase|decrease|change|rise|gain|drop|effect|improve|reduc)))${gap(90, `${LIMIT}|diff|فرق|فروق|انحراف|deviation`)}`],
  ["sd", `(?:(?<!\\p{L})[وب]?(?:ال)?انحراف (?:ال)?معياري|\\bstandard deviation\\b|\\bsd\\b)${gap(60, LIMIT)}`],
  ["alpha", `(?:(?<!\\p{L})(?:ال)?الفا(?: (?:ل)?كرونباخ)?(?!\\p{L})|\\balpha\\b|معامل (?:ال)?ثبات)${gap(90, LIMIT)}`],
];
const IN_WORDS = TOLD.map(([statistic, words]) => ({ statistic, form: new RegExp(`${words}(?<value>[-+]?${DIGITS})`, "gu") }));
const PERCENT = "(?<value>\\d{1,2}(?:\\.\\d+)?)\\s?(?:%|percent\\b|per cent\\b|في المائه|في المئه|بالمائه|بالمئه)";
const SHARE = new RegExp(`(?:\\b(?:explain|account)\\w*\\b[^\\d.;]{0,60}${PERCENT.replace("<value>", "<en>")}\\s(?:of )(?:the )?(?:total )?(?:varia|differences|change))|(?:(?<!\\p{L})[وف]?(?:[يت]?فسر|فسرت|تفسير)(?!\\p{L})[^\\d.؛;]{0,90}${PERCENT.replace("<value>", "<ar>")}\\sمن (?:ال)?(?:تباين|تغير|اختلاف))`, "gu");
/** Levels that are chosen before the study, unless the text gives them as the p of a test. */
const LEVELS = new Set([0.1, 0.05, 0.01, 0.001]);

const decimalsOf = (value: string) => value.split(".")[1]?.length ?? 0;
const bounds: Record<string, Equation["bound"]> = { "<": "<", "≤": "<", ">": ">", "≥": ">" };

/** A name between quotes, such as “Mean trust”, is no word for a statistic. */
export const QUOTED = /[“«"][^“”«»"]{1,120}[”»"]/g;
/** "The means were 3.43 and 3.46, respectively", "3.44 (SD = 0.84) and 3.48 (SD = 0.87)". */
const EACH = /respectively|(?:علي (?:ال)?|بال)(?:توالي|ترتيب)/;
const AND = "\\s?(?:[,،]\\s?(?:and |و\\s?)?|and |و\\s?)";
const NEXT = new RegExp(`^(?:\\)${AND}\\(|(?:\\s?\\([^()]{1,30}\\))?${AND}\\(?)(?<value>${VALUE})`, "u");
function followers(read: string, e: Equation): Equation[] {
  const m = e.df.length === 0 ? NEXT.exec(read.slice(e.to)) : null;
  if (!m) return [];
  const clean = m.groups!.value.replace(/\s/g, "");
  const to = e.to + m[0].length;
  const next: Equation = { ...e, value: Number(clean), decimals: decimalsOf(clean), bound: null, lettered: false, text: `${SIGNS[e.statistic]} = ${clean}`, from: to - m.groups!.value.length, to };
  return [next, ...followers(read, next)];
}

/** "minus .07"; every letter keeps its place, here and below. */
const withWords = (text: string) => text.replace(/(?<!\p{L})(?:minus|سالب|ناقص) (?=\d*\.\d)/gu, (word) => `${" ".repeat(word.length - 1)}-`);
/** Dashes that stand for a minus: "–.07", and "(0.07-)" in Arabic files. In "0.45- وهي" it may be a pause. */
const withDashes = (text: string) =>
  text
    .replace(/(?<=[\s=(<>])(?<!\d\s?)–(?=\d*\.\d)/g, "-")
    .replace(/(?<![\d.+-])(\d*\.\d+)(\s?)[-–](?=\s?[)\]،,؛;]|\.?\s*$)/g, "-$1$2");

export function equationsIn(text: string): Equation[] {
  const bare = withWords(text.replace(QUOTED, (name) => name.replace(/[^\s“”«»"]/g, "_")));
  const read = withDashes(bare);
  const isDashed = (from: number, to: number) => bare.slice(from, to) !== read.slice(from, to) || /^\s?[-–]/.test(bare.slice(to));
  const written = [...read.matchAll(WRITTEN)].flatMap((m): Equation[] => {
    const { letter, one, two, sign, value } = m.groups!;
    const statistic = LETTERS[letter];
    const clean = value.replace(/\s/g, "");
    // "α = .05" is the level of the tests.
    if (statistic === "alpha" && Number(clean) <= 0.1) return [];
    const df = [one, two].filter((x) => x !== undefined);
    const shown = /^(?:[\u0600-\u06ffρτ]|rs|τb)$/.test(letter) ? letter : SIGNS[statistic];
    return [{ statistic, df, value: Number(clean), decimals: decimalsOf(clean), bound: bounds[sign] ?? null, lettered: true, ranks: /^(?:ρ|rs|τb?)$/.test(letter), text: `${shown}${df.length > 0 ? `(${df.join(", ")})` : ""} ${bounds[sign] ? sign : "="} ${clean}`, dashed: isDashed(m.index, m.index + m[0].length), from: m.index, to: m.index + m[0].length }];
  });
  const told = IN_WORDS.flatMap(({ statistic, form }) =>
    [...read.matchAll(form)].flatMap((m): Equation[] => {
      const clean = m.groups!.value.replace(/\s/g, "");
      const value = Number(clean);
      // "عند مستوى دلالة 0.05" is a level, and "الدلالة = 0.001" the p of a test.
      const isLevel = LEVELS.has(value) && (!/^ب?(?:ال)?(?:دلاله|معنويه|احتمال)/.test(m[0]) || /(?<!\p{L})(?:عند|ذات|ذو) $/u.test(read.slice(0, m.index)));
      if ((statistic === "p" && (isLevel || value > 1)) || (statistic === "alpha" && value <= 0.1)) return [];
      const to = m.index + m[0].length;
      const from = to - m.groups!.value.length;
      return [{ statistic, df: [], value, decimals: decimalsOf(clean), bound: null, lettered: false, ranks: false, text: `${SIGNS[statistic]} = ${clean}`, dashed: isDashed(from, to), from, to }];
    }),
  );
  const shares = [...read.matchAll(SHARE)].map((m): Equation => {
    const percent = m.groups!.en ?? m.groups!.ar;
    const from = m.index + m[0].indexOf(percent);
    return { statistic: "r2", df: [], value: Number(percent) / 100, decimals: decimalsOf(percent) + 2, bound: null, lettered: false, ranks: false, dashed: false, text: `${percent}%`, from, to: from + /^[\d.]+\s?(?:%|\p{L}+(?: \p{L}+)?)/u.exec(m[0].slice(m[0].indexOf(percent)))![0].length };
  });
  // A number is read once: "SD 0.84" by its letters, and not again by its words.
  const found = [...written, ...told, ...shares];
  const all = [...found, ...(EACH.test(read) ? found.flatMap((e) => followers(read, e)) : [])].sort((a, b) => a.from - b.from || Number(b.lettered) - Number(a.lettered));
  return all.filter((e, i) => !all.slice(0, i).some((o) => o.to > e.from));
}

/** "Not significant at p = .05": a level, and no p of its own. */
export const isLevel = (e: Equation) => e.statistic === "p" && LEVELS.has(e.value);
/** Which group is taken from which decides the sign of these. */
const EITHER_SIGN = new Set<Statistic>(["t", "d"]);
/** Whether a number of the text is this saved one, rounded as the text rounds. `size`: without its sign. */
export function isNumber(e: Equation, saved: number, size = false): boolean {
  const any = size || EITHER_SIGN.has(e.statistic);
  // "p = .001" is often written for everything below it.
  if (e.statistic === "p" && !e.bound && LEVELS.has(e.value) && saved <= e.value) return true;
  const said: ThesisNumber = { value: any ? Math.abs(e.value) : e.value, decimals: e.decimals, bound: e.bound, percent: false, text: e.text, span: null };
  return agrees(said, any ? Math.abs(saved) : saved);
}
const TOLERANCE = 1e-9;
export const sameDf = ({ df }: Equation, saved: number[]) => df.length > 0 && df.length === saved.length && df.every((x, i) => Math.abs(Number(x) - saved[i]) <= 0.5 * 10 ** -decimalsOf(x) + TOLERANCE);
