import type { Equation } from "./equations";
import type { Place } from "./numberPlaces";

/**
 * What a sentence says of a number that is right in itself: "there is no significant relationship (r = .505)", "a
 * negative effect (B = 0.476)", "95% CI [0.05, 0.20]". A right sentence must never be called wrong, and nobody can list
 * all the words that turn a sentence round ("far from", "none but", "low trust"). So it is the other way about: only a
 * sentence whose every word is known here is read, and one strange word leaves it alone.
 */

export type Claim = "significant" | "not" | "positive" | "negative" | "higher" | "lower";

/** The words of the sentence, in which each name of a column is a row of "_": "negative affect" is no negative effect. */
type Words = string;

const listOf = (text: string) => text.trim().split(/\s+/);
const NOUNS = listOf("effect effects relation relations relationship relationships correlation correlations association associations impact impacts influence influences difference differences predictor predictors link links");
const VERBS = listOf("related correlated associated linked predict predicts predicted affect affects affected influence influenced influences differ differs differed");
const KNOWN = new Set([
  ...NOUNS, ...VERBS,
  ...listOf("there is was are were a an the of on in to for with between and by as had has have showed found did does statistically highly significant significantly positive positively negative negatively inverse inversely weak moderate strong coefficient regression results result analysis test pearson value"),
  // Signs of numbers.
  ..."abfhmnprtzsdβηχω", "sd", "se", "df", "ci", "sig", "beta",
  ...listOf("توجد يوجد وجود هناك كان كانت ظهر ظهرت علاقه العلاقه ارتباط ارتباطا ارتباطيه اثر اثرا تاثير تاثيرا يؤثر تؤثر اثرت فروق فرق بين في علي الي ذات ذو ذا ذي له لها دلاله داله دال دالا دالان دالتان احصائيا احصائيه سالب سالبه سالبا سلبي سلبيه سلبيا عكسي عكسيه عكسيا موجب موجبه موجبا ايجابي ايجابيه ايجابيا طردي طرديه طرديا قوي قويه ضعيف ضعيفه متوسط متوسطه حيث بلغ بلغت معامل قيمه مستوي الاحتماليه انحدار بيرسون تعزي لمتغير متغير نتائج اختبار"),
  ..."رتبفدزم",
]);
const DENIAL = /^(?:not|no|nor|neither|never|nt|non|nonsignificant|insignificant|insignificantly|لا|لم|ليس|ليست|غير|عدم|يكن|تكن)$/;
const bareOf = (word: string) => [word, word.replace(/^[وف]/, ""), word.replace(/^[وفبلك]?ال/, ""), word.replace(/^[وف]?[بل]/, ""), word.replace(/^لل/, "")];
/** The usual level says nothing more. Any other level stays, and its word is strange. */
const USUAL_LEVEL = /(?:\bat (?:the )?|(?<!\p{L})عند )(?:مستوي )?(?:ال)?(?:دلاله |معنويه )?(?:احصائيه )?\(?(?:p|α|a)?\s?[≤<=]?\s?0?\.05\)?(?!\d)(?: level(?: of significance)?)?/gu;
/** The words of a sentence that says one plain thing; null for any other. */
function plainly(words: Words): string | null {
  const text = words.replace(/n['’]t\b/g, " not").replace(USUAL_LEVEL, " ");
  if (/[α%]/.test(text.replace(/95\s?%/g, " "))) return null;
  const isKnown = (word: string) => DENIAL.test(word) || bareOf(word).some((w) => KNOWN.has(w));
  return (text.match(/\p{L}+/gu) ?? []).every(isKnown) ? text : null;
}

const SIGNIFICANT = "(?:\\b(?:statistically |highly )?significant(?:ly)?\\b|(?<!\\p{L})(?:ذات|ذا|ذو|ذي|لها|له) دلاله(?!\\p{L})|(?<!\\p{L})(?:ال)?دال(?:ه|ا|ان|تان)?(?!\\p{L}))";
const IS_SIGNIFICANT = new RegExp(SIGNIFICANT, "gu");
/** What may stand between a denial and "significant" without being denied itself: "not a strong, significant one" says nothing plain. */
const BETWEEN_AR = "(?:_+|(?:و|ل|ب)?(?:ال)?(?:توجد|يوجد|كان|كانت|هناك|يكن|تكن|علاقه|ارتباط|ارتباطيه|اثر|تاثير|فروق|فرق|بين|في|علي|لها|له|لمتغير)|و_+|لل_+|ل_+|ب_+)";
const NOT_SIGNIFICANT = new RegExp(
  `(?:\\bnon-?\\s?significant(?:ly)?\\b|\\binsignificant(?:ly)?\\b|\\b(?:not|no)(?: (?:a|have a|have))? ${SIGNIFICANT}|(?<!\\p{L})[وف]?غير ${SIGNIFICANT}|(?<!\\p{L})[وف]?(?:لا|لم|ليس|ليست|عدم وجود)(?: ${BETWEEN_AR}){0,6} ${SIGNIFICANT})`,
  "gu",
);
const ANY_DENIAL = /(?<!\p{L})[وف]?(?:not|no|nor|neither|never|without|none|nonsignificant|insignificant|insignificantly|non|لا|لم|لن|ليس|ليست|غير|عدم|دون|بدون)(?!\p{L})/u;

/** What the sentence says of the significance of its one test. */
export function significanceIn(words: Words): "significant" | "not" | null {
  const plain = plainly(words);
  if (plain === null) return null;
  const denied = [...plain.matchAll(NOT_SIGNIFICANT)].length;
  const rest = plain.replace(NOT_SIGNIFICANT, " ");
  if (ANY_DENIAL.test(rest)) return null;
  const said = [...rest.matchAll(IS_SIGNIFICANT)].length;
  return denied > 0 ? (said > 0 ? null : "not") : said > 0 ? "significant" : null;
}

const TIE = "(?:effects?|relations?|relationships?|correlations?|associations?|impacts?|influences?|coefficients?|predictors?|links?)";
const TIED = "(?:relat|correlat|associat|link|predict|affect|influenc)\\w*";
const TIE_AR = "(?<!\\p{L})(?:و|ب|ف|ل)?(?:ال)?(?:علاقه|ارتباط|ارتباطيه|ارتباطا|اثر|اثرا|تاثير|تاثيرا)(?!\\p{L})";
const directed = (en: string, ar: string) => new RegExp(`\\b(?:${en})(?:,? (?:and )?(?:statistically |highly )?\\p{L}+){0,2} ${TIE}\\b|\\b(?:${en})ly (?:and significantly )?${TIED}|\\b${TIE}(?: [\\p{L}_]+){0,6} (?:was|is|were|are) (?:\\p{L}+ and )?(?:${en})\\b|${TIE_AR}(?:[ (]+[\\p{L}_]+\\)?){0,3}?[ (]+(?:ال)?(?:${ar})(?!\\p{L})`, "u");
const NEGATIVE = directed("negative|inverse", "سالب|سالبه|سالبا|سلبي|سلبيه|سلبيا|عكسي|عكسيه|عكسيا");
const POSITIVE = directed("positive", "موجب|موجبه|موجبا|ايجابي|ايجابيه|ايجابيا|طردي|طرديه|طرديا");
/** Which way the sentence says that its one relationship goes. */
export function directionIn(words: Words): "positive" | "negative" | null {
  const plain = plainly(words);
  if (plain === null || ANY_DENIAL.test(plain)) return null;
  const [down, up] = [NEGATIVE.test(plain), POSITIVE.test(plain)];
  return down === up ? null : down ? "negative" : "positive";
}

/** The words that can stand before a sentence of two averages and turn it round. */
const TURNS = /\b(?:not|no|nor|neither|never|hardly|if|unless|whether|expect\w*|assum\w*|hypothes\w*|null|contrary|previous\w*|prior|would|should|might)\b|n['’]t\b|(?<!\p{L})[وف]?(?:لا|لم|لن|ليس|ليست|غير|عدم|اذا|لو|هل|توقع\p{L}*|افترض\p{L}*|فرض\p{L}*)(?!\p{L})/u;
/** "scored higher in commitment than men (M = ": nothing between the two averages but who is more, and than whom. */
const THAN = new RegExp(
  "^\\s*(?:(?:was|were|is|are|scored|had|showed|reported) )?(?:(?:a|slightly|significantly|statistically) )*(?<en>higher|lower)(?: (?:mean|average|score|scores|level|of|in|on|_+))*,? than (?:(?:the|that|those|of|for|mean|average) )*(?<whom>[\\p{L}_]+)(?: (?:participants|students|people|group))?,? ?\\(? ?(?:(?:m|mean) ?=? ?)?$" +
    "|^\\s*(?:(?:وهو|وهي|كان|كانت) )?(?<ar>اعلي|ادني|اقل) من (?:(?:متوسط|لدي|نظيره|نظيرتها) )*(?<whomAr>[\\p{L}_]+) ?\\(? ?(?:م ?=? ?)?$",
  "u",
);
/** Not another group, but a yardstick or something said before. */
const NOBODY = /^(?:average|mean|this|that|those|these|it|its|expected|before|after|all|others?|overall|the|normal|usual|ذلك|هذا|هذه|تلك|المتوسط|العام|منه|منها|قبل|بعد|كل|جميع|باقي|بقيه|المتوقع|المعتاد|الوسط|الدرجه)$/;
/** "Women (3.44) scored higher than men (3.48)": the average behind this one, and which of them is said to be more. */
export function orderIn(words: Words, first: Equation): { order: "higher" | "lower"; than: Equation } | null {
  if (TURNS.test(words) || first.bound) return null;
  // Its own deviation may stand between: "(M = 3.44, SD = 0.84)".
  const [, aside, between, value] = /^([^()]*\))?([^\d.;؛]*?)(\d*\.\d{2,})(?![\d%])/.exec(words.slice(first.to)) ?? [];
  if (value === undefined) return null;
  const { en, ar, whom, whomAr } = THAN.exec(between)?.groups ?? {};
  if ((!en && !ar) || NOBODY.test(whom ?? whomAr)) return null;
  const from = first.to + (aside?.length ?? 0) + between.length;
  return { order: en === "higher" || ar === "اعلي" ? "higher" : "lower", than: { ...first, value: Number(value), decimals: value.split(".")[1].length, text: value, from, to: from + value.length } };
}

export interface Interval {
  text: string;
  ends: [number, number];
  decimals: [number, number];
}
const END = "(?<X>[-–]?\\s?\\d*\\.\\d+)";
const INTERVAL = new RegExp(`(?:\\bci\\b|\\bconfidence interval|(?<!\\p{L})[وب]?(?:ال)?فتره (?:ال)?ثقه)[\\s:=,،]*(?:95\\s?%)?[\\s:=,،]*[[(]?\\s?${END.replace("X", "low")}\\s?(?:,|،|;|؛|to|and|الي|و|[-–])\\s?${END.replace("X", "high")}`, "gu");
/** What has the interval of a coefficient, a correlation or a difference, or stands beside one. */
const MEASURED = new Set(["b", "r", "t", "p", "se", "ب", "ر", "ت", "الدلاله", "الاحتماليه"]);
/** The one 95% interval of a sentence. */
export function intervalIn(read: string): Interval | null {
  const all = [...read.matchAll(INTERVAL)];
  if (all.length !== 1 || /(?<![\d.])(?:80|90|99)\s?%|bootstrap|التمهيد|بوتستراب/.test(read)) return null;
  // The number before it is the one that it belongs to: "d = -0.04, 95% CI" is no interval of the difference.
  const signs = [...read.slice(0, all[0].index).matchAll(/([\p{L}²]+)\s?(?:\([^)]*\))?\s?[=<>≤]/gu)].map((m) => m[1].toLowerCase());
  if (!signs.every((sign) => MEASURED.has(sign))) return null;
  const [low, high] = [all[0].groups!.low, all[0].groups!.high].map((x) => x.replace("–", "-").replace(/\s/g, ""));
  const decimals = (x: string) => x.split(".")[1].length;
  return { text: `95% CI [${low}, ${high}]`, ends: [Number(low), Number(high)], decimals: [decimals(low), decimals(high)] };
}

type Ends = [number, number];
/** The intervals that stand in the line of a table that a number comes from, and all others of its result: the text may mean one of those. */
export function intervalsOf({ item, row }: Pick<Place, "item" | "row">): { mine: Ends[]; others: Ends[] } {
  const [id, subject, ...key] = row.split("|");
  const inRow = (columns: { key: string }[], cells: unknown[], kinds: string[]) =>
    kinds.flatMap((kind): Ends[] => {
      const [low, high] = ["low", "high"].map((end) => cells[columns.findIndex((c) => c.key === `${kind}_${end}`)]);
      return typeof low === "number" && typeof high === "number" ? [[low, high]] : [];
    });
  const table = item.result.tables.find((t) => t.id === id && (t.subject?.key ?? "") === subject);
  const cells = table?.rows.find((r) => r.label.key === key.join("|"))?.cells;
  return {
    mine: table && cells ? inRow(table.columns, cells, ["ci", "boot"]) : [],
    others: item.result.tables.flatMap((t) => t.rows.flatMap((r) => inRow(t.columns, r.cells, t.columns.flatMap((c) => (c.key.endsWith("_low") ? [c.key.slice(0, -4)] : []))))),
  };
}
const near = (said: number, decimals: number, saved: number) => Math.abs(said - saved) <= 0.5 * 10 ** -decimals + 1e-9;
/** `turned`: the difference may be taken the other way round. */
export const isInterval = ({ ends, decimals }: Interval, [low, high]: [number, number], turned: boolean) =>
  (near(ends[0], decimals[0], low) && near(ends[1], decimals[1], high)) || (turned && near(ends[0], decimals[0], -high) && near(ends[1], decimals[1], -low));
