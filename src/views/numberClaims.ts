import type { Equation } from "./equations";
import type { Place } from "./numberPlaces";

/**
 * What a sentence says of a number that is right in itself: "there is no significant relationship (r = .505)", "a
 * negative effect (B = 0.476)", "95% CI [0.05, 0.20]". Only plain statements are read. A sentence that also speaks of
 * a hypothesis, an expectation or another model is left alone, because its words may belong to that.
 */

export type Claim = "significant" | "not" | "positive" | "negative" | "higher" | "lower";

/** The words of the sentence, in which each name of a column is blank: "negative affect" is no negative effect. */
type Words = string;

const SIGNIFICANT = "(?:\\b(?:statistically |highly )?significant(?:ly)?\\b|(?<!\\p{L})(?:ذات|ذا|ذو|لها|له) دلاله(?!\\p{L})|(?<!\\p{L})(?:ال)?دال(?:ه|ا|ان|تان)?(?!\\p{L}))";
const IS_SIGNIFICANT = new RegExp(SIGNIFICANT, "gu");
/** Words that end a denial: "not only strong but also significant", "no wonder that it is significant". */
const ENDS = "(?:and|but|yet|only|just|merely|doubt|wonder|surpris\\w*|that|while|although|بل|لكن|ولكن|فقط|الا|شك|ان|مجرد)";
const NOT_SIGNIFICANT = new RegExp(
  `(?:\\bnon-?\\s?significant(?:ly)?\\b|\\binsignificant(?:ly)?\\b|(?:\\b(?:not|no|never|neither|nor|without|n't)|(?<!\\p{L})[وف]?(?:غير|لا|لم|ليس|ليست|عدم|انعدام))(?!\\p{L})(?:\\s(?!${ENDS}(?!\\p{L}))\\p{L}+){0,6}?\\s${SIGNIFICANT})`,
  "gu",
);
const ANY_DENIAL = /\b(?:not|no|nor|neither|never|without|none|hardly|barely|fail\w*|lack\w*|except|unlike)\b|n['’]t\b|(?<!\p{L})[وف]?(?:غير|لا|لم|لن|ليس|ليست|عدم|انعدام|دون|بدون|باستثناء|سوي|الا)(?!\p{L})/u;
/** The words may be those of a hypothesis, of another model or of another kind of weight. */
const NOT_PLAIN =
  /\bhypothes|\bnull\b|\breject|\bexpect|\bpredicted that|\bassum|\bwhether\b|\bif\b|\bunless\b|\bcontrary|\bprevious|\bearlier\b|\bprior\b|\bliterature|\bpractical|\bclinical|\bmarginal|\bcontroll|\badjust|\bno longer\b|\bonce\b|\bbefore\b|\bafter\b|\bwithout\b|\bbecame\b|\bbecome|\bremov|\binteract|\bmoderat|\bsimple slope|one[- ](?:tailed|sided)|\bboth\b|\beach\b|\brevers|\bwhereas\b|\bwhile\b|\bbut\b|\bhowever\b|\bothers?\b|\brest\b|\bremaining\b|فرض|رفض|نرفض|توقع|افترض|اذا |لو |هل |سابق|عمليه|ضبط|بعد |قبل |تفاعل|معدل|طرف واحد|ذيل واحد|يعكس|بينما|لكن|اما |الاخر|باقي|بقيه/;
/** Another level than .05. */
const OTHER_LEVEL = /(?:\blevels?|\balpha|α|مستوي|عند)[^\d.]{0,30}0?\.(?:10?|0?25|01|001)(?!\d)|0?\.(?:10?|01|001)\s?(?:level|significance)|(?<![\d.])(?:1|10|90|99)\s?%/;

/** What the sentence says of the significance of its one test. */
export function significanceIn(words: Words): "significant" | "not" | null {
  if (NOT_PLAIN.test(words) || OTHER_LEVEL.test(words)) return null;
  const denied = [...words.matchAll(NOT_SIGNIFICANT)].length > 0;
  const rest = words.replace(NOT_SIGNIFICANT, " ");
  const isMore = rest.search(IS_SIGNIFICANT) >= 0;
  if (denied) return isMore ? null : "not";
  return isMore && !ANY_DENIAL.test(words) ? "significant" : null;
}

const TIE = "(?:effects?|relations?|relationships?|correlations?|associations?|impacts?|influences?|coefficients?|paths?|slopes?|predictors?|links?)";
const TIED = "(?:relat|correlat|associat|link|predict|affect|influenc|impact)\\w*";
const TIE_AR = "(?<!\\p{L})(?:و|ب|ف|ل)?(?:ال)?(?:علاقه|علاقات|ارتباط|ارتباطيه|ارتباطا|اثر|اثرا|تاثير|تاثيرا)(?!\\p{L})";
const directed = (en: string, ar: string) => new RegExp(`\\b(?:${en})(?:,? (?:and |but )?(?:statistically |highly )?\\p{L}+){0,2} ${TIE}\\b|\\b(?:${en})ly (?:and significantly )?${TIED}|\\b${TIE}(?: \\p{L}+){0,5} (?:was|is|were|are) (?:\\p{L}+ and )?(?:${en})\\b|${TIE_AR}(?:[ (]+\\p{L}+\\)?){0,3}?[ (]+(?:ال)?(?:${ar})(?!\\p{L})`, "u");
const NEGATIVE = directed("negative|inverse", "سالب|سالبه|سالبا|سلبي|سلبيه|سلبيا|عكسي|عكسيه|عكسيا");
const POSITIVE = directed("positive", "موجب|موجبه|موجبا|ايجابي|ايجابيه|ايجابيا|طردي|طرديه|طرديا");
/** Which way the sentence says that its one relationship goes. */
export function directionIn(words: Words): "positive" | "negative" | null {
  if (NOT_PLAIN.test(words) || ANY_DENIAL.test(words)) return null;
  const [down, up] = [NEGATIVE.test(words), POSITIVE.test(words)];
  return down === up ? null : down ? "negative" : "positive";
}

const THAN = { higher: /\b(?:higher|greater|larger|more)\b[^,،]*\bthan\b|(?<!\p{L})(?:اعلي|اكبر)(?!\p{L})[^,،]*(?<!\p{L})من(?!\p{L})/u, lower: /\b(?:lower|smaller|less)\b[^,،]*\bthan\b|(?<!\p{L})(?:ادني|اقل|اصغر)(?!\p{L})[^,،]*(?<!\p{L})من(?!\p{L})/u };
/** "Women (3.44) scored higher than men (3.48)": the average behind this one, and which of them is said to be more. */
export function orderIn(words: Words, first: Equation): { order: "higher" | "lower"; than: Equation } | null {
  if (NOT_PLAIN.test(words) || ANY_DENIAL.test(words) || first.bound) return null;
  // Its own deviation may stand between: "(M = 3.44, SD = 0.84)".
  const [, aside, between, value] = /^([^()]*\))?([^\d.;؛]*?)(\d*\.\d{2,})(?![\d%])/.exec(words.slice(first.to)) ?? [];
  if (value === undefined) return null;
  const [more, less] = [THAN.higher.test(between), THAN.lower.test(between)];
  if (more === less) return null;
  const from = first.to + (aside?.length ?? 0) + between.length;
  return { order: more ? "higher" : "lower", than: { ...first, value: Number(value), decimals: value.split(".")[1].length, text: value, from, to: from + value.length } };
}

export interface Interval {
  text: string;
  ends: [number, number];
  decimals: [number, number];
}
const END = "(?<X>[-–]?\\s?\\d*\\.\\d+)";
const INTERVAL = new RegExp(`(?:\\bci\\b|\\bconfidence interval|(?<!\\p{L})[وب]?(?:ال)?فتره (?:ال)?ثقه)(?:[^\\d.[(-]|95\\s?%){0,30}[[(]?\\s?${END.replace("X", "low")}\\s?(?:,|،|;|؛|to|and|الي|و|[-–])\\s?${END.replace("X", "high")}`, "gu");
/** The one 95% interval of a sentence. */
export function intervalIn(read: string): Interval | null {
  const all = [...read.matchAll(INTERVAL)];
  if (all.length !== 1 || /(?<![\d.])(?:80|90|99)\s?%|bootstrap|التمهيد|بوتستراب/.test(read)) return null;
  const [low, high] = [all[0].groups!.low, all[0].groups!.high].map((x) => x.replace("–", "-").replace(/\s/g, ""));
  const decimals = (x: string) => x.split(".")[1].length;
  return { text: `95% CI [${low}, ${high}]`, ends: [Number(low), Number(high)], decimals: [decimals(low), decimals(high)] };
}

/** The intervals that stand in the line of a table that a number comes from. */
export function intervalsOf({ item, row }: Pick<Place, "item" | "row">): [number, number][] {
  const [id, subject, ...key] = row.split("|");
  const table = item.result.tables.find((t) => t.id === id && (t.subject?.key ?? "") === subject);
  const cells = table?.rows.find((r) => r.label.key === key.join("|"))?.cells;
  if (!table || !cells) return [];
  const at = (column: string) => cells[table.columns.findIndex((c) => c.key === column)];
  return ["ci", "boot"].flatMap((kind): [number, number][] => {
    const [low, high] = [at(`${kind}_low`), at(`${kind}_high`)];
    return typeof low === "number" && typeof high === "number" ? [[low, high]] : [];
  });
}
const near = (said: number, decimals: number, saved: number) => Math.abs(said - saved) <= 0.5 * 10 ** -decimals + 1e-9;
/** `turned`: the difference may be taken the other way round. */
export const isInterval = ({ ends, decimals }: Interval, [low, high]: [number, number], turned: boolean) =>
  (near(ends[0], decimals[0], low) && near(ends[1], decimals[1], high)) || (turned && near(ends[0], decimals[0], -high) && near(ends[1], decimals[1], -low));
