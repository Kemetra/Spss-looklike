import type { Equation } from "./equations";
import type { Place } from "./numberPlaces";

/**
 * What a sentence says of a number that is right in itself: "there is no significant relationship (r = .505)", "a
 * negative effect (B = 0.476)", "95% CI [0.05, 0.20]". A right sentence must never be called wrong, and words turn a
 * sentence round in more ways than anybody can list ("far from", "none but", "low trust", "no significant negative
 * effect"). So a sentence is read only when the whole of it, from its first word to its last number, is one of the few
 * plain forms below. Every other sentence is left alone.
 */

export type Claim = "significant" | "not" | "positive" | "negative" | "higher" | "lower";

/** The sentence, in which each name of a column is a row of "_". */
type Words = string;
/** What the sentence speaks of. Its number has to be one of that: B for an effect, r for a relationship, t or F for a difference. */
export type Tie = "effect" | "relationship" | "difference";
export interface Said {
  tie: Tie;
  /** null: nothing is said of it. */
  significance: "significant" | "not" | null;
  direction: "positive" | "negative" | null;
}

const X = "(?:the )?_+(?: _+)*";
const BE = "(?:was|is|were|are)";
const DIR = "(?<way>positive|negative|inverse)";
const SIG = "(?<sig>(?:statistically )?significant)";
const SIGLY = "(?<sig>(?:statistically )?significantly)";
const EFFECT = "(?:effect|impact|influence)";
const TOGETHER = "(?:relationship|correlation|association)";
const TIED = "(?:related to|correlated with|associated with)";
/** An adjective or two: "a significant negative effect", "a negative, significant effect". */
const KIND = `(?:(?:${SIG} )?(?:${DIR} )?|${DIR},? (?:and )?${SIG} )`.replace("(?<sig>", "(?<sig2>").replace("(?<way>", "(?<way2>");
const EN: [Tie, string][] = [
  ["effect", `there ${BE} (?:(?<no>no|not an?) |an? )${KIND}${EFFECT} of ${X} on ${X}`],
  ["relationship", `there ${BE} (?:(?<no>no|not an?) |an? )${KIND}${TOGETHER} between ${X} and ${X}`],
  ["difference", `there ${BE} (?:(?<no>no|not an?) |an? )?${SIG} differences? in ${X} (?:by|between) ${X}`],
  ["effect", `${X} (?:(?:had|has|showed) (?:(?<no>no) |an? )|(?<no2>did not have) an? )${KIND}${EFFECT} on ${X}`],
  ["effect", `${X} (?<no>did not )?${SIGLY} (?:predict|affect|influence)(?:ed|d|s)? ${X}`],
  ["effect", `${X} (?<way>positive|negative)ly (?:and ${SIGLY} )?(?:predicted|affected|influenced) ${X}`],
  ["effect", `${X} ${BE} (?<no>not )?an? ${KIND}predictor of ${X}`],
  ["effect", `the ${EFFECT} of ${X} on ${X} ${BE} (?<no>not )?${SIG}`],
  ["effect", `the ${EFFECT} of ${X} on ${X} ${BE} (?:${SIG} and )?${DIR}`],
  ["relationship", `the ${TOGETHER} between ${X} and ${X} ${BE} (?<no>not )?${SIG}`],
  ["relationship", `the ${TOGETHER} between ${X} and ${X} ${BE} (?:${SIG} and )?${DIR}`],
  ["relationship", `${X} ${BE} (?<no>not )?${SIGLY} ${TIED} ${X}`],
  ["relationship", `${X} ${BE} (?:${SIGLY} (?:and )?)?(?<way>positive|negative|inverse)ly ${TIED} ${X}`],
  ["relationship", `${X} and ${X} ${BE} (?<no>not )?${SIGLY} (?:related|correlated|associated)`],
  ["difference", `${X} (?:(?<no>did not) differ|differed) ${SIGLY} (?:by|between) ${X}`],
];

const XA = "(?:و|ل|لل|ب)? ?(?:ال)?_+(?: _+)*";
const WAY_AR = "(?<way>سالبه|سالب|سالبا|سلبيه|سلبي|سلبيا|عكسيه|عكسي|عكسيا|موجبه|موجب|موجبا|ايجابيه|ايجابي|ايجابيا|طرديه|طردي|طرديا)(?: ?\\((?:عكسيه|عكسي|طرديه|طردي)\\))?";
const SIG_AR = "(?<sig>(?:ذات|ذو|لها|له) دلاله(?: احصائيه)?|(?:داله|دالا|دال)(?: احصائيا)?)";
const KIND_AR = `(?: ${WAY_AR})?(?: ${SIG_AR})?`;
const THERE = "(?:(?<no>لا) )?(?:توجد|يوجد|هناك)";
const AR: [Tie, string][] = [
  ["relationship", `${THERE} (?:علاقه|ارتباط)${KIND_AR} بين ${XA} (?:و ?)?${XA}`],
  ["effect", `${THERE} (?:اثر|تاثير)${KIND_AR} ${XA} (?:في|علي) ${XA}`],
  ["difference", `${THERE} (?:فروق|فرق|اختلافات) ${SIG_AR} في ${XA} (?:تعزي|ترجع|وفق|حسب) ?(?:الي |لمتغير )?${XA}`],
  ["effect", `(?:(?<no>لا|لم) )?(?:يؤثر|تؤثر|اثرت|اثر) ${XA} (?:في|علي) ${XA} تاثيرا(?: ${WAY_AR})?(?: ${SIG_AR})?`],
  ["effect", `(?:(?<no>لا|لم) )?(?:يؤثر|تؤثر|اثرت|اثر) ${XA} تاثيرا(?: ${WAY_AR})?(?: ${SIG_AR})? (?:في|علي) ${XA}`],
  ["effect", `(?:(?:(?<no>لم يكن)|كان) )?(?:اثر|تاثير) ${XA} (?:في|علي) ${XA} (?:(?<no2>غير) )?${SIG_AR}`],
  ["relationship", `(?:(?:(?<no>لم تكن)|كانت) )?العلاقه بين ${XA} (?:و ?)?${XA} (?:(?<no2>غير) )?${SIG_AR}`],
];
/** The usual level says nothing more. Any other makes the sentence a strange one. */
const LEVEL_EN = "(?: at (?:the )?\\(?(?:p|α)?\\s?[≤<=]?\\s?0?\\.05\\)?(?: level(?: of significance)?)?)?";
const LEVEL_AR = "(?: عند مستوي (?:ال)?(?:دلاله|معنويه)(?: احصائيه)? ?\\(?α?\\s?[≤<=]?\\s?0?\\.05\\)?)?";
/** From here to the end of the sentence there are only signs and numbers. */
const NUMBER = "[-–<>=≤]?\\s?[-–]?\\d*\\.?\\d+\\s?%?";
const TAIL_EN = `(?:[\\s,;:=()[\\]]|\\b(?:b|r|t|f|p|se|ci|to)\\b|${NUMBER})*\\.?`;
const TAIL_AR = `(?:[\\s,،;؛:=()[\\]]|(?<!\\p{L})(?:و|حيث|بلغ|بلغت|ومستوي الدلاله|مستوي الدلاله|الدلاله|القيمه الاحتماليه|والقيمه الاحتماليه|معامل الارتباط|قيمه|فتره الثقه|ب|ر|ت|ف|b|r|t|f|p)(?!\\p{L})|${NUMBER})*\\.?`;
const FORMS = [
  ...EN.map(([tie, form]) => ({ tie, form: new RegExp(`^\\s*${form}${LEVEL_EN}(?=[\\s,;(])${TAIL_EN}\\s*$`, "u") })),
  ...AR.map(([tie, form]) => ({ tie, form: new RegExp(`^\\s*و?${form}${LEVEL_AR}(?=[\\s,،;؛(])${TAIL_AR}\\s*$`, "u") })),
];
const isDown = (way: string) => /^(?:neg|inv|سال|سلب|عكس)/.test(way);

/** What a plain sentence says of its one number; null for any other sentence. */
export function saidIn(words: Words): Said | null {
  for (const { tie, form } of FORMS) {
    const found = form.exec(words)?.groups;
    if (!found) continue;
    const { sig = found.sig2, way = found.way2 } = found;
    // "It was not insignificant", in Arabic two words of denial.
    if (found.no && found.no2) return null;
    const isDenied = (found.no ?? found.no2) !== undefined;
    // "No significant negative effect" does not say which of the two is missing.
    if (isDenied) return sig && !way ? { tie, significance: "not", direction: null } : null;
    return sig || way ? { tie, significance: sig ? "significant" : null, direction: way ? (isDown(way) ? "negative" : "positive") : null } : null;
  }
  return null;
}

/** Between the claim and its p stand only the test and signs. A level, as in "significant at the .15 level", is no p. */
const TEST_ONLY = "(?:[^\\p{L}]|(?<!\\p{L})(?:χ2?|x2|f|t|r|b|β|z|h|u|w|d|v|q|η|ηp|se|df|n|with|an?|ف|ت|ر|ب|ز|و|كا2?|حيث|بلغت?|كانت?|قيمه|بقيمه)(?!\\p{L}))*(?:(?<!\\p{L})(?:و?(?:(?:مستوي|قيمه) )?(?:ال)?(?:دلاله|معنويه|احتمال)|p-?value|significance)[^\\p{L}]*)?";
const OF_ONE = "(?:ل|لل|ب)? ?(?:ال)?_+(?: _+)*";
/** One thing in the singular, and nothing about it but the names of its columns: "the interaction", "the effect of trust on commitment". */
const ONE_THING = `(?:the |this )?(?:(?:overall|whole|omnibus|logistic|regression|main|interaction|levene['’]s|hosmer[-–]lemeshow|_+) )*(?:model|regression|test|effect|difference|correlation|relationship|association|interaction)(?: between ${X} and ${X}| (?:of|in|on|for|by|with) ${X})*`;
const ONE_THING_AR = `و?(?:كانت? )?(?:ال)?(?:نموذج|اختبار|اثر|تاثير|فرق|علاقه|ارتباط|تفاعل)(?: (?:اللوجستي|الكلي|الرئيسي|العام|ككل))*(?: بين ${OF_ONE} و ?${OF_ONE}| (?:(?:في|علي) )?${OF_ONE})*`;
const IS_EN = "(?:was|is) (?:(?<not>not (?:statistically )?|(?:statistically )?(?:in|non-?))|(?:statistically |highly )?)significant";
const IS_AR = "(?<notAr>غير )?(?:داله|دالا|دال)(?: احصائيا)?";
const TO_P = [`^\\s*${ONE_THING} ${IS_EN}(?!\\p{L})${TEST_ONLY}$`, `^\\s*${ONE_THING_AR} ${IS_AR}(?!\\p{L})${TEST_ONLY}$`].map((form) => new RegExp(form, "u"));
const FROM_P = new RegExp(`^[\\s)\\],،]*(?:(?:which|and this|and) ${IS_EN}|(?:و?هي|و?هو)(?: قيمه)? ${IS_AR})[\\s.]*$`, "u");
const ONLY_TEST = new RegExp(`^${TEST_ONLY}$`, "u");
/**
 * "The model was significant, χ²(2) = 0.155, p = .925": what a sentence says of its only p. As above, the whole sentence has to be one plain form: "all but workload were
 * significant (p = .126)", "trust was significant; p = .126 for workload" and "at the .25 level workload was significant (p = .126)" are right.
 */
export function besideP(words: Words, p: Equation): "significant" | "not" | null {
  const [before, after] = [words.slice(0, p.from), words.slice(p.to)];
  const found = /^[\s)\].]*$/.test(after) ? TO_P.map((form) => form.exec(before)).find(Boolean) : ONLY_TEST.test(before) ? FROM_P.exec(after) : null;
  if (!found) return null;
  return (found.groups!.not ?? found.groups!.notAr) ? "not" : "significant";
}

/** The words that can stand before a sentence of two averages and turn it round. */
const TURNS = /\b(?:not|no|nor|neither|never|hardly|if|unless|whether|expect\w*|assum\w*|hypothes\w*|null|contrary|previous\w*|prior|would|should|might)\b|n['’]t\b|(?<!\p{L})[وف]?(?:لا|لم|لن|ليس|ليست|غير|عدم|اذا|لو|هل|توقع\p{L}*|افترض\p{L}*|فرض\p{L}*)(?!\p{L})/u;
/** "scored higher in commitment than men (M = ": nothing between the two averages but who is more, and than whom. */
const MEAN_OF = new RegExp(
  "^\\s*(?:the )?(?:(?:mean|average)(?: _+)*(?: scores?)? (?:of|for|in) (?:the )?)?[\\p{L}_]+(?: (?:participants|students|people|group|_+))? \\(? ?(?:(?:m|mean) ?=? ?)?$" +
    "|^\\s*و?(?:(?:كان|بلغ) )?متوسط(?: (?:ال)?_+)*(?: (?:لدي|عند))? [\\p{L}_]+ ?\\(? ?(?:م ?=? ?)?$",
  "u",
);
const THAN = new RegExp(
  "^\\s*(?:(?:was|were|is|are|scored|had|showed|reported) )?(?:(?:a|slightly|significantly|statistically) )*(?<en>higher|lower)(?: (?:mean|average|score|scores|level|of|in|on|_+))*,? than (?:(?:the|that|those|of|for|mean|average) )*(?<whom>[\\p{L}_]+)(?: (?:participants|students|people|group))?,? ?\\(? ?(?:(?:m|mean) ?=? ?)?$" +
    "|^\\s*(?:(?:وهو|وهي|كان|كانت) )?(?<ar>اعلي|ادني|اقل) من (?:(?:متوسط|لدي|نظيره|نظيرتها) )*(?<whomAr>[\\p{L}_]+) ?\\(? ?(?:م ?=? ?)?$",
  "u",
);
/** Not another group, but a yardstick or something said before. */
const NOBODY = /^(?:average|mean|this|that|those|these|it|its|expected|before|after|all|others?|overall|the|normal|usual|ذلك|هذا|هذه|تلك|المتوسط|العام|منه|منها|قبل|بعد|كل|جميع|باقي|بقيه|المتوقع|المعتاد|الوسط|الدرجه)$/;
/** "Women (3.44) scored higher than men (3.48)": the average behind this one, and which of them is said to be more. */
export function orderIn(words: Words, first: Equation): { order: "higher" | "lower"; than: Equation } | null {
  if (TURNS.test(words) || /[?؟]/.test(words) || first.bound || !MEAN_OF.test(words.slice(0, first.from))) return null;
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
/** Only the test of the number itself may stand between the number and its interval. */
const BESIDE = /^(?:[\s,،;؛()]|(?<!\p{L})(?:t|p|se|ت|الدلاله|القيمه الاحتماليه)\s?(?:\(\d*\.?\d+\))?\s?[=<>≤]\s?[-–]?\d*\.?\d+|95\s?%)*$/u;
/** The one 95% interval of a sentence, when it stands right behind the number that ends at `to`. */
export function intervalIn(read: string, to: number): Interval | null {
  const all = [...read.matchAll(INTERVAL)];
  if (all.length !== 1 || /(?<![\d.])(?:80|90|99)\s?%|bootstrap|التمهيد|بوتستراب/.test(read)) return null;
  if (all[0].index < to || !BESIDE.test(read.slice(to, all[0].index))) return null;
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
/** The ends of an interval are rounded, or cut. */
const near = (said: number, decimals: number, saved: number) => Math.abs(said - saved) < 10 ** -decimals;
/** `turned`: the difference may be taken the other way round. */
export const isInterval = ({ ends, decimals }: Interval, [low, high]: [number, number], turned: boolean) =>
  (near(ends[0], decimals[0], low) && near(ends[1], decimals[1], high)) || (turned && near(ends[0], decimals[0], -high) && near(ends[1], decimals[1], -low));
