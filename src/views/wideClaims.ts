import type { AnalysisKind, Chance, DataAnalysisResult, PlanLine } from "../types/dataAnalysis";
import type { Chapter } from "./chapter";
import { findingsOf, mentioned, mentions, type Finding } from "./findings";
import { levelsOf, placesOf } from "./numberPlaces";
import type { AnalysisItem } from "./outputs";
import { numberOf } from "./repeat";
import { NEEDS } from "./studyDesign";
import { isCited, readSentences, spelled, type Said } from "./thesisSentences";
import { hypothesisOf, numberingOf } from "./thesisVerdicts";

/**
 * Sentences that say more than a study can show: that one thing causes the other, or that a result holds for everybody.
 * Which wordings are caught, and which are left as limits, is written in docs/plans/2026-12-28-claims-wider-than-the-study.md.
 * A sentence that may be right is left alone.
 */

/** What kind of result stands behind a sentence about a cause. */
export type Link = "relation" | "model" | "groups";
interface Claim {
  said: Said;
  /** Where the claim stands in the sentence, from 0 to 1. */
  at: number;
  /** The result that the sentence goes beyond. */
  item: AnalysisItem;
}
export interface CauseClaim extends Claim {
  kind: "cause";
  /** The finding of the result, and its two columns. */
  key: string;
  names: string[];
  link: Link;
  /** Whether the test found enough evidence that the two go together; null when the result has no test of these two alone. */
  clear: boolean | null;
  /** The method speaks of an experiment, and does not say how people came into its groups. */
  unclear: boolean;
  /** What the person said of chance and the groups of these data. Then the method is not asked. */
  chance?: Chance;
}
export interface EveryoneClaim extends Claim {
  kind: "everyone";
  /** The finding that the sentence names; null when it speaks of the results as a whole. */
  key: string | null;
  /** How many people the result comes from; null when its rows are not people, such as months or repeated answers. */
  people: number | null;
}
export type WideClaim = CauseClaim | EveryoneClaim;

/** Arabic words, also with the letters that are joined to their start. */
const word = (forms: string, joined = "وف") => `(?<!\\p{L})[${joined}]?(?:${forms})(?!\\p{L})`;
const any = (...forms: string[]) => new RegExp(forms.join("|"), "u");

/* The columns of a result that a sentence can join */

/** The other analyses join no two columns, or, as the map of causes, speak of causes by their own method. */
const LINKS: Partial<Record<AnalysisKind, Link>> = {
  correlation: "relation",
  partial: "relation",
  association: "relation",
  answer_map: "relation",
  outcomes: "relation",
  regression: "model",
  blocks: "model",
  mediation: "model",
  moderation: "model",
  pls: "model",
  sem: "model",
  nested: "model",
  missing_answers: "model",
  importance: "model",
  agreement: "model",
  turning: "model",
  logistic: "model",
  many_answers: "model",
  counts: "model",
  waiting: "model",
  ask: "model",
  published: "model",
  compare_groups: "groups",
  factorial: "groups",
  manova: "groups",
  mixed_design: "groups",
  weighted: "groups",
  many_choices: "groups",
};
/** Only these get a remark for "effect" and "influences" too: beside a model, that is what its numbers are called. */
const RELATIONS = new Set<AnalysisKind>(["correlation", "partial"]);
/** The person drew the causes, or the method itself speaks of what leads to a result. */
const SPEAK_OF_CAUSES = new Set<AnalysisKind>(["cause_map", "recipes", "must_have"]);

interface Pair {
  item: AnalysisItem;
  key: string;
  names: string[];
  link: Link;
  clear: boolean | null;
  /** From a finding about more columns than these two. */
  whole: boolean;
}

/** The names of answers, such as "First" and "Male". They stand in sentences about many things. */
function answersOf(r: DataAnalysisResult): Set<string> {
  const labels = r.tables.flatMap((t) => t.rows.map((row) => row.label));
  const ofAnswers = labels.flatMap(({ key, names }) => names.slice(names.length - key.split("|").filter((part) => part.includes("=")).length));
  const columns = new Set(labels.flatMap(({ key, names }) => (key.includes("=") ? [] : names)));
  return new Set([...levelsOf(r), ...ofAnswers.filter((n) => !columns.has(n))]);
}

const ROUTE = /^(?:indirect|change):/;

/** Whether the tables of a result about more columns find enough evidence for these two: a route that is clear says nothing about each of its steps. */
function clearInTables(item: AnalysisItem, pair: string[]): boolean | null {
  const same = (names: string[]) => new Set(names).size === 2 && pair.every((n) => names.includes(n));
  // The test of a whole model stands under the name of its outcome.
  const tests = placesOf(item, item.result).filter((at) => at.statistic === "p" && !at.key.startsWith("model_fit") && at.names.some((names) => same([...names, ...at.implied])));
  return tests.length > 0 ? tests.some((at) => at.value < 0.05) : null;
}

/**
 * The columns that chance filled and that a finding names only by an answer: in a regression, "Usual" for the way of teaching.
 * The result does not keep the name of such a column, but its request does.
 */
function formedIn({ made, result }: AnalysisItem, key: string): string[] {
  const here = result.preparation.chance?.here ?? [];
  const names = made && here.length > 0 ? [...key.matchAll(/(?<![^:|])([A-Z]\d+)=/g)].map(([, column]) => made.work.columns[Number(numberOf(column)) - 1]) : [];
  return names.filter((n) => here.includes(n));
}

function pairsOf(item: AnalysisItem, findings: Finding[]): Pair[] {
  const r = item.result;
  const usual = LINKS[r.analysis];
  if (!usual) return [];
  const answers = answersOf(r);
  const groups = r.tables.some((t) => t.id === "outcome_relations") ? [] : [r.group, r.second].filter((n): n is string => Boolean(n));
  /** "Gender - Male" speaks of the column "Gender". */
  const column = (name: string) => {
    const parts = name.split(" - ");
    return answers.has(name) ? [] : answers.has(parts.at(-1)!) ? [parts.slice(0, -1).join(" - ")] : [name];
  };
  const linkOf = (key: string, names: string[]): Link => {
    if (usual === "relation" && r.analysis !== "outcomes") return usual;
    if (key.startsWith("joined:")) return "relation";
    if (names.some((n) => groups.includes(n)) || /=|^whole:/.test(key)) return "groups";
    return usual === "groups" ? "model" : usual;
  };
  return findings.flatMap(({ key, names, clear, withheld }) => {
    // That everybody changed says nothing about the groups.
    if (r.analysis === "mixed_design" && (!key.startsWith("effect:") || key === "effect:times")) return [];
    const columns = [...new Set((ROUTE.test(key) ? names.slice(0, key.split("|").length) : names).flatMap(column).concat(formedIn(item, key)))];
    const all = columns.flatMap((a, i) => columns.slice(i + 1).map((b) => [a, b]));
    // The columns of a route follow one another. Elsewhere the others are joined to the outcome, or to the column of the groups.
    const joined = columns.length <= 2 || ROUTE.test(key) ? all : all.filter((p) => p.some((n) => (r.analysis === "mixed_design" ? groups.includes(n) : n === r.outcome)));
    return joined.map((names) => ({ item, key, names, link: linkOf(key, names), clear: columns.length > 2 && r.analysis !== "mixed_design" ? clearInTables(item, names) : clear && !withheld, whole: columns.length > 2 }));
  });
}

/** What the person said of chance, for the data of this result. */
const saidOf = (p: Pair) => p.item.result.preparation.chance;
const nameOfPair = ({ names }: Pair) => JSON.stringify([...names].sort());

/**
 * What follows when the person said that chance formed groups. `effects`: something is found between these groups and the
 * other column, so a sentence may call it an effect. `nothing`: no result finds anything there, so there is no effect to speak of.
 */
function besidesChance(pairs: Pair[]): { others: Pair[]; nothing: Pair[]; effects: Pair[] } {
  const isOfChance = (p: Pair) => p.names.some((n) => saidOf(p)?.here.includes(n));
  const ofChance = pairs.filter(isOfChance);
  const found = ofChance.filter((p) => p.clear !== false);
  const shown = new Set(found.map(nameOfPair));
  const unnamed = pairs.filter((p) => saidOf(p)?.decided && saidOf(p)?.groups === null && p.link === "groups" && p.clear !== false);
  return { others: pairs.filter((p) => !isOfChance(p)), nothing: ofChance.filter((p) => p.clear === false && !shown.has(nameOfPair(p))), effects: [...found, ...unnamed] };
}

/** The columns that chance filled, as the person said, and for which this result finds something. */
export function effectsIn(item: AnalysisItem): string[] {
  const findings = findingsOf(item.result, "en");
  const pairs = pairsOf(item, findings);
  return (item.result.preparation.chance?.here ?? []).filter((name) => {
    const own = pairs.filter((p) => p.names.includes(name));
    if (own.length > 0) return own.some((p) => p.clear !== false);
    return findings.some((f) => f.clear && !f.withheld && [...f.names, ...formedIn(item, f.key)].includes(name));
  });
}

/* Words of cause */

const CAUSE = /(?<!\p{L})[وف]?(?:(?:[يت]ؤدي|ادي|ادت)(?!\p{L})[^.؛;]{0,60}?(?<!\p{L})الي|[يت]سبب|سببت|[يت]ؤثر|اثرت?|(?:ال)?(?:اثر|تاثير))(?!\p{L})|\b(?:causes?|caused|leads? to|led to|results? in (?:an? |higher|lower|more|less|better|greater|increas|improv|reduc)|brings? about|affects?|affected|influences?|influenced|(?:effect|impact|influence) (?:of|on))\b/u;
/**
 * Words that say "cause" and nothing milder. `between` stands between the two halves of "يؤدي ... إلى". `first`: the verb comes
 * first, and both columns behind it. `of`: "the main cause of satisfaction is ease". `back`: the cause stands behind the word.
 */
const PLAINLY = new RegExp(
  [
    `${word("[يت]ؤدي|ادي|ادت|[يت]قود")}(?<between>[^.؛;]{0,60}?)(?<!\\p{L})الي(?!\\p{L})`,
    `(?<back1>${word("[يت]عود|[يت]رجع")})(?<between2>[^.؛;،]{0,60}?)(?<!\\p{L})الي(?!\\p{L})`,
    `(?<first>${word("[يت]سبب|سببت|[يت]تسبب|تسببت?|[يت]نتج عن")})`,
    `(?<of>${word("(?:ال)?سبب(?: (?:ال)?(?:رئيس|رئيسي|اساسي|مباشر|اول|حقيقي)){0,2} (?:في|وراء)")}(?=[^.؛]{0,80}(?<!\\p{L})(?:هو|هي)(?!\\p{L}))|\\b(?:cause of|reason (?:for|behind))(?!\\p{L})(?=[^.;]{0,80}\\b(?:is|was)\\b))`,
    `${word("(?:ال)?سببا?(?: (?:رئيس|رئيسي|اساسي|مباشر|مهم|قوي|وحيد)ا?){0,2}")}(?= (?:في(?!\\p{L})|ل))`,
    `(?<back2>${word("نتيجه(?: (?:مباشره|طبيعيه|حتميه))?")}(?= ل)|${word("بسبب|بفضل|(?:ناتج|ناجم)ه? عن")}|\\b(?:because of|due to|thanks to|as a result of)(?!\\p{L}))`,
    "\\b(?:causes?|caused|causing|(?:leads?|led|leading) to|(?<!\\b(?:the|our|these|those|this|main|other|their|its|all|both) )(?:results?|resulted) in(?= (?:an? |higher|lower|more|less|better|greater|stronger|weaker|increas|improv|reduc))|brings? about|brought about|the reason (?:for|behind)|responsible for)(?!\\p{L})",
  ].join("|"),
  "gu",
);
/** "Differences in satisfaction due to gender" is how many theses name a difference between groups. */
const DIFFERENCE_DUE = any(
  "\\bdiffer\\p{L}*\\b[^.;]{0,100}\\b(?:due to|because of)\\b",
  "(?:فروق|فرق|اختلاف)[^.؛]{0,100}(?<!\\p{L})(?:بسبب|[يت]عود|[يت]رجع)(?!\\p{L})",
  "(?<!\\p{L})[وف]?(?:[يت]عود|[يت]رجع) (?:هذه |هذا )?(?:ال)?(?:فروق|فرق|اختلاف\\p{L}*)(?!\\p{L})",
);
/** "This led to the conclusion that", "what causes satisfaction": the words are there, and no cause is named. */
const NO_CAUSE = /\b(?:leads?|led|leading) to (?:(?:the|a) (?:conclusion|question|decision)|the (?:assumption|idea|suggestion|belief|view|need) (?:that|to)|(?:the )?(?:acceptance|rejection) of (?:the (?:\p{L}+ )?)?h)|(?<!\b(?:is|was|are) )\bwhat (?:causes|leads to|influences|affects)\b|(?<!\p{L})[وف]?(?:[يت]ؤدي|ادي|ادت)(?!\p{L})[^.؛;]{0,60}?(?<!\p{L})الي (?:(?:ال)?(?:استنتاج|قول|اعتقاد|سؤال|تساؤل)(?!\p{L})|(?:قبول|رفض) (?:ال)?فرض)/gu;
/** Not said of this result as a fact: aims, questions, doubts and denials. */
const NOT_CLAIMED = /(?<!\p{L})[وف]?(?:لا|لم|ليس|ليست|لن|قد|ربما|يحتمل|يمكن|هدفت|هدف|يهدف|تهدف|التعرف|معرفه|سؤال|اختبار|فرضيه|الفرضيه|الفرض|اذا|هل)(?!\p{L})|\b(?:not|no|cannot|may|might|could|can|whether|aim(?:s|ed)?|purpose|investigat\w*|examin\w*|explor\w*|question|hypothes[ei]s|if|suggests?)\b|[؟?]\s*$/u;
/** "قد" before a verb of the past says that it is so: "فقد أدت" means "it has led to". */
const HAS_BEEN = /(?<!\p{L})[وف]?قد(?= [^يت\s])/gu;
/** The claim itself is taken back: "It would be wrong to say that ease causes satisfaction". What stands before the word of cause. */
const TAKEN_BACK = any(
  "\\b(?:wrong|incorrect|mistaken|a mistake|premature|misleading|too far) to (?:say|claim|state|conclude|infer|assume|believe|think|argue|write)\\b(?!.*\\b(?:when|while|because|since|although)\\b)[^.;:,]{0,80}$|\\bneither [^.;:,]{0,80}$",
  "(?:خطا|غير (?:ال)?صحيح) (?:ان نقول |(?:ال)?(?:قول|ادعاء|زعم|استنتاج|اعتقاد) )?ب?ان (?!.*(?:تجاهل|نسي|همل|نكر))[^.؛،]{0,80}$|(?<!\\p{L}|حتي )لو [^.؛،]{0,80}$",
);
/** The same for a sentence that begins with it and ends by taking it back: "To claim that ... goes beyond these data". */
const TAKEN_BACK_LATER = any(
  "^(?:to (?:say|claim|conclude|state)|saying|claiming|(?:any|the|a) claim) that\\b[^.;,]*\\b(?:beyond|too far|wrong|incorrect|premature|(?:would|will) (?:need|require|take)|needs|requires)\\b",
  "^[وف]?(?:ان )?(?:ال)?(?:قول|ادعاء|زعم|استنتاج|اثبات) ب?ان [^.؛،]*(?<!\\p{L})(?:[يت]تجاوز|[يت]حتاج|[يت]تطلب|[يت]ستلزم|خطا|غير)(?!\\p{L})",
);
/** Beside a model or groups, any word of denial or doubt is enough. */
const DENIED = any(
  word("من غير|غير (?:صحيح|ممكن|مؤكد|واضح|ثابت|كاف\\p{L}*)|عدم (?:وجود|ثبوت|صحه)|(?:من )?(?:ال)?خطا|[يت]تجاوز|اثبات ان|القول ب?ان"),
  // "حتى لو" and "ولو" are "even if".
  "(?<!\\p{L}|حتي )لو(?!\\p{L})",
  "\\b(?:nor|neither|never|unless|would (?:need|have)|(?:be|is|was) (?:wrong|incorrect)|(?:mistaken|premature|a mistake) to|too far|goes? beyond|going beyond|(?:any|the|a|to) claim that|(?:saying|to say) that)\\b|n't\\b",
);
/** A change of the model and not of the people: "Adding ease to the model led to a better fit". */
const OF_THE_MODEL = any(
  "\\b(?:adding|entering|including|leaving out|removing|dropping|excluding|omitting|deleting)\\b[^.;]{0,60}\\b(?:model|regression|equation|analysis)\\b",
  "\\b(?:leads? to|led to|leading to|results? in|resulted in|caus(?:es?|ed)|brings? about)(?: [\\p{L}-]+){0,4}? (?:fit|prediction|coefficients?|estimates?|share|variance)\\b",
  "(?:اضافه(?! الي)|ادخال|حذف|استبعاد|ازاله)[^.؛]{0,40}(?:نموذج|تحليل|شخص|حاله|حالات|افراد|فقره|قيم)",
  "(?<!\\p{L})الي (?:\\p{L}+ ){0,3}?ب?(?:ال)?(?:تنبؤ|تباين|معامل)(?!\\p{L})",
);
/** Beside a model or groups, also these: a step of the calculation, or the share of the variance that is "due to" something. */
const OF_THE_CALCULATION = any("\\b(?:adding|entering|including|removing|dropping|excluding|omitting|missing (?:answers?|values?|data)|models? with(?:out)?|variance|variation|variability)\\b", "(?<!\\p{L})(?:ال)?تباين(?!\\p{L})");
/** What stands behind "because of" when a step of the study is explained: "Ease was included because of its link with satisfaction." */
const OF_THE_WORK = any(
  "^ (?:(?:its|their|the|this|a|an|strong|close|known|high|great) ){0,3}(?:links?|relation\\p{L}*|roles?|importance|relevance|associations?|correlations?|connections?|overlap|collinearity|entry|inclusion|order|wording|missing|items?)(?!\\p{L})",
  "^ (?:(?:the|our) )?(?:asking|choosing|including|studying|measuring|adding|entering|introducing|testing|examining|selecting|using|excluding|removing|controlling|choice|selection|study|measurement)(?!\\p{L})",
  "^ (?:في )?(?:ل|ب)?(?:ال)?(?:علاق[هت]|صل[هت]|ارتباط|اهمي[هت]|دور|تداخل|اختيار|ادخال|اضاف[هت]|ادراج|قياس|دراس[هت]|سؤال|ترتيب|صياغ[هت]|فقدان|استبعاد)(?:ها|ه|هما)?(?!\\p{L})",
);
/** What stands before it: "The test was used because of ...", "Three students missed the posttest because of ...". */
const WORK_DONE = any(
  "\\b(?:was|were|is|are|been|be) (?:\\p{L}+ )?(?:used|chosen|selected|applied|preferred|calculated|run|reported|left out|excluded|omitted|repeated|transformed|delayed|postponed|missed|measured|entered|included|tested|asked)\\b|\\b(?:missed|dropped out|left the study|we (?:used|chose|applied|left|asked))\\b",
  "(?<!\\p{L})[وف]?(?:تم |جري )?(?:ال)?(?:استخد[ا]?م|اختي[ا]?ر|طبق|تطبيق|استبع[ا]?د|حذف|اجري|اجراء|تاجل|تاجيل|تغيب|انسحب)\\p{L}*",
);
/** Said by others, expected or advised: a theory, earlier studies, the people who were asked. "As expected, it leads to" is a claim. */
const NOT_OWN = any(
  word("دون|بدون|لعل|يبدو|احتمال|احتمالا|محتمل|محتمله|(?:ال)?ممكنه?|(?:ال)?تفسيرات|يرجح|[ين]فترض|افتراض|[ين]توقع|(?:ال)?نظري(?:ه|ات)|(?:ال)?ادبيات|[يت]عتقد|يعتقدون|من وجهه نظر|[يت]ري(?! الباحث)|يرون|[يت]زعم|[يت]قول|ينبغي|يجب|[يت]وصي|نوصي|مستقبلا|(?:ال)?مستقبليه|[يت]تفق|اتفقت?|[يت]تماشي|[يت]نسجم|خلافا|(?:ال)?فرض(?:يه|يات)?"),
  "سابق(?:ه|ين)[^.؛]{0,30}(?:[يت]ري|وجد|توصل|اظهر|تظهر|ذكر|اشار|[يت]شير|بين)",
  "(?:اكد|اشار|ذكر|وجد|اوضح|بين|اثبت)(?:ت|وا)? (?!الدراس|النتائج|نتائج|هذه)[^.؛]{0,40}(?<!\\p{L})(?:في|ب)?(?: )?(?:دراسته|دراستها|دراستهم|بحثه|بحثها|كتابه|كتابها)(?!\\p{L})",
  "(?<!\\p{L})[وف]?دراس(?:ه|ات) (?!حالي|هذه)[^.؛]{0,40}(?:وجد|توصل|اظهر|بين|ذكر|اشار|اكد|كشف|اثبت)\\p{L}*",
  "\\b(?:without|rather than|instead of|would|should|must|seems?|appears?|(?<!as )expect(?:ed|s)?|assum(?:e|es|ed|ption|ptions|ing)|believ(?:e|es|ed)|thinks?|thought|possib(?:le|ly)|perhaps|probabl[ey]|likely|theor(?:y|ies|etical|etically)|literature|in the (?:view|opinion|eyes) of|(?:we|study) recommends?|recommended|future (?:stud\\p{L}+|research|work))\\b",
  "\\b(?:previous|earlier|prior|other) (?:\\p{L}+ )?(?:stud(?:y|ies)|research|work|authors)\\b[^.;,]{0,20}\\b(?:show|found|find|report|conclud|claim|argu|say)",
  "\\b(?:who|some|many|most|several|others|certain)\\b(?: \\p{L}+){0,2} (?:found|find|show|showed|report|reported|conclude|concluded|claim|claimed|argue|argued|say|said|state|stated|hold|believe|think)\\b",
  "\\b(?:explanation|told us|in their (?:own )?words|in the interviews?)\\b",
  "\\b(?:agrees?|agreed|in line|consistent|in accordance|compatible|similar|contrary|in contrast|according|unlike) (?:with|to)\\b|\\bh ?\\d+[a-z]?\\b",
);
/** Where a new clause begins, whose columns belong to another statement. In Arabic, "و" behind a comma begins one. */
const CLAUSE = /[;؛:]|[,،]\s*(?:and|but|while|whereas|although|which|so|therefore|و?بينما|و?لكن|في حين|كما|اما)(?!\p{L})|[,،]\s*(?=و(?!ذلك )\p{L})/u;

/** "الرضا عن الموقع" is often called "الرضا", and "satisfaction with the site" is called "satisfaction". */
const HEAD = /^(.{4,}?) (?:with|towards?|about|at|عن|في|نحو|تجاه) /u;
/** "Sleep quality" is called "sleep", and "Reading score" is called "reading". */
const MEASURE = /(?<!\p{L})(?:(?:quality|levels?|scores?|degree|rate|type|status)(?: of)?|(?:جوده|مستوي|درجه|معدل|نوع|حاله))(?!\p{L})/gu;
/** Words that stand in every thesis name no column by themselves: "الدراسة عن بعد" is not called "الدراسة". */
const IN_EVERY_THESIS = /^(?:(?:the )?(?:study|studies|tests?|exams?|work|results?|research|samples?|groups?|class|course|school|models?|questions?|answers?|data|time|age|items?|scale|first|second|total|final|mean|average)|(?:ال)?(?:دراسه|اختبار|عمل|نتيجه|نتائج|بحث|عينه|مجموعه|نموذج|سؤال|اجابه|بيانات|وقت|عمر|فقره|مقياس|تحليل|علاقه|فرق|اثر|متوسط))$/u;
/** The first letters of the words of a name, as far as "cities" and "city" have them in common. */
const startsOf = (name: string) => spelled(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).map((w) => w.replace(/^ال(?=\p{L}{2})/u, "")).map((w) => w.slice(0, /(?:ies|y)$/.test(w) ? 2 : 4));

/**
 * Which columns a text names: in full, in a short form that no other column has, or by an answer of the column of the
 * groups together with half of its name. "The new method" speaks of the column "Teaching method" with the answers New and Usual.
 */
function namesIn(all: string[], answers: Map<string, readonly string[]>): (text: string) => (name: string) => boolean {
  const short = new Map(all.map((name) => {
    const forms = [HEAD.exec(spelled(name))?.[1], spelled(name).replace(MEASURE, " ").trim()];
    return [name, forms.filter((form): form is string => form !== undefined && form.length > 3 && !IN_EVERY_THESIS.test(form) && !all.some((other) => other !== name && mentions(other, form) === 1))] as const;
  }));
  const starts = all.map((name) => [name, startsOf(name)] as const);
  const kept = new Map<string, (name: string) => boolean>();
  return (text) => {
    const before = kept.get(text);
    if (before) return before;
    // Matching names takes long, so only those are matched whose words can be there. Most sentences have none.
    const read = spelled(text);
    const near = starts.flatMap(([name, own]) => (own.some((start) => read.includes(start)) ? [name] : []));
    const share = mentioned(text, near);
    const has = (form: string) => mentions(text, form) === 1;
    const named = new Set(near.filter((name) => share(name) === 1 || short.get(name)?.some(has) || (share(name) >= 0.5 && answers.get(name)?.some(has))));
    const is = (name: string) => named.has(name);
    kept.set(text, is);
    return is;
  };
}
const IS = /(?<!\p{L})(?:هو|هي|is|was)(?!\p{L})/u;
/** "... leads to better results than the usual method": the other group stands behind it. */
const THAN = / than | compared (?:to|with) | (?:ب?ال)?مقارنه |(?<=(?:اعلي|افضل|اكبر|اكثر|اقل|ادني)[^.؛]{0,25}) من /u;
/** The cause follows at once: "because of the skewed distribution of satisfaction" does not name satisfaction as one. */
const AT_ONCE = 6;
const firstWords = (text: string, n: number) => new RegExp(`^ ?(?:[^\\s,،]+ ?){1,${n}}`, "u").exec(text)?.[0] ?? "";

interface Around {
  /** Where the word of cause stands in the sentence. */
  at: number;
  /** What stands on its two sides. With the verb first, there is more than one way to part it. */
  sides: [string, string][];
}
/** "تسببت سهولة الاستخدام في رفع الرضا": the cause ends at "في", or after some words when there is none. */
function partedBehind(behind: string): [string, string][] {
  const cuts = [...behind.matchAll(/(?<!\p{L})في(?!\p{L})/gu)].map((m) => m.index);
  const words = [...behind.matchAll(/ (?=\S)/g)].map((m) => m.index).slice(1, 4);
  return (cuts.length > 0 ? cuts : words).map((at) => [behind.slice(0, at), behind.slice(at)]);
}
/** The words around each word of cause that nothing takes back. */
function causesIn(read: string): Around[] {
  return [...read.matchAll(PLAINLY)].flatMap((m): Around[] => {
    const { between = "", between2 = "", first, of, back1, back2 } = m.groups ?? {};
    // "..., ويعود ذلك إلى": the comma and the "و" of the verb itself begin a new clause.
    const start = back1 && /[,،] $/.test(read.slice(0, m.index)) && m[0].startsWith("و") ? "" : read.slice(0, m.index).split(CLAUSE).at(-1)!;
    const before = `${start} ${between || between2}`;
    const behind = read.slice(m.index + m[0].length).split(CLAUSE)[0].split(THAN)[0];
    if (OF_THE_WORK.test(behind) || NOT_OWN.test(read.slice(0, m.index + m[0].length) + behind)) return [];
    if (of) {
      // "The cause of the lower score is an item that also belongs to satisfaction" names none.
      const at = behind.search(IS);
      return [{ at: m.index, sides: [[behind.slice(0, at), firstWords(behind.slice(at), AT_ONCE)]] }];
    }
    if (back1 || back2) return WORK_DONE.test(before) ? [] : [{ at: m.index, sides: [[before, firstWords(behind, AT_ONCE)]] }];
    return [{ at: m.index, sides: first ? [[before, behind], ...partedBehind(behind)] : [[before, behind]] }];
  });
}

/** Whether one of two columns stands on one side of a word of cause, and the other on the other. */
function joins({ sides }: Around, names: string[], namedIn: ReturnType<typeof namesIn>): boolean {
  return sides.some((texts) => {
    const [first, second] = texts.map(namedIn);
    // "Reading at home" also names "Reading score", whose second word says nothing of its own.
    const only = (here: typeof first, there: typeof first, name: string, other: string) => here(name) && (!there(name) || mentions(other, name) === 1);
    return names.some((n, i) => only(first, second, n, names[1 - i]) && only(second, first, names[1 - i], n));
  });
}

/** Letters. A text without a full stop for longer than this is a list or a pasted table, and takes long to read. */
const LONGEST = 3000;

/* Whom a text speaks of */


/** Kinds of people and of places where people are: [English, Arabic]. */
const KINDS = {
  person: ["people|persons?|individuals?|humans?|adults?|men|women|citizens?|residents?|society|societies|communities|cultures?|ages", "شخص|اشخاص|ناس|افراد|فرد|انسان|بشر|مواطن(?:ين|ون|ات)?|سكان|رجال|نساء|مجتمعات|ثقافات|اعمار|شرائح"],
  student: ["students?|pupils?|learners?|undergraduates?", "طالبا?|طالبه|طلاب|طلبه|طالبات|متعلم(?:ين|ون|ات|ي)?|تلميذ|تلاميذ|دارسين"],
  teacher: ["teachers?|instructors?|lecturers?|professors?", "معلم(?:ه|ين|ون|ات|ي)?|مدرس(?:ين|ون|ات|ي)?|استاذ|اساتذه"],
  carer: ["nurses?|doctors?|physicians?|clinicians?", "ممرض(?:ه|ين|ون|ات|ي)?|طبيب|طبيبات|اطباء"],
  patient: ["patients?", "مريض|مرضي"],
  employee: ["employees?|workers?|staff|personnel", "موظف(?:ه|ين|ون|ات|ي)?|عامل|عاملين|عاملون|عاملات|عمال"],
  manager: ["managers?|leaders?|principals?", "مدير(?:ين|ون|ات|ي)?|مدراء|قائد|قاده"],
  customer: ["customers?|clients?|consumers?|users?", "عميل|عملاء|زبون|زبائن|مستهلك(?:ين|ون|ات|ي)?|مستخدم(?:ين|ون|ات|ي)?"],
  parent: ["parents?|mothers?|fathers?|famil(?:y|ies)|households?", "اباء|امهات|اولياء|اسره|اسر|عائله|عائلات"],
  child: ["child|children|teenagers?|adolescents?", "طفل|اطفال|مراهق(?:ين|ون|ات)?"],
  school: ["schools?", "مدرسه|مدارس"],
  university: ["universit(?:y|ies)|colleges?", "جامعه|جامعات|كليه|كليات"],
  hospital: ["hospitals?|clinics?", "مستشفي|مستشفيات|عيادات"],
  company: ["compan(?:y|ies)|firms?|organi[sz]ations?|institutions?|banks?|sectors|industries", "شركه|شركات|منظمه|منظمات|مؤسسه|مؤسسات|بنك|بنوك|مصارف|قطاعات|منشات"],
  place: ["countr(?:y|ies)|nations|settings|contexts", "دوله|دول|بلد|بلدان|بيئات|سياقات"],
} satisfies Record<string, readonly [string, string]>;
type Kind = keyof typeof KINDS;
/** A study in five hospitals may say that something holds in all of them. */
const MANY_SITES: Kind[] = ["school", "university", "hospital", "company", "place"];
const NAMES_OF = Object.entries(KINDS).map(([kind, [en, ar]]) => [kind as Kind, new RegExp(`^(?:${en}|(?:ال|ل)?(?:${ar}))$`, "u")] as const);
const PERSON = Object.values(KINDS).slice(0, 10).map(([en]) => en).join("|");
const PERSON_AR = Object.values(KINDS).slice(0, 10).map(([, ar]) => ar).join("|");

/* How people came into the groups */

/** To put people into groups, and what stands right before or behind it when chance did it. "قسم" is also a department. */
const PUT = new RegExp(
  "\\b(?:assigned|allocated|allotted|divided|split|placed|distributed|sorted|put|separated|formed|created|made|grouped|determined|decided|randomi[sz]ed)\\b" +
    "|(?<!\\p{L})(?:[وفبل]?ت?(?:وزع|عين(?!ه|ات|تين)|خصص|حدد)\\p{L}{0,4}|(?<!(?:كل|في|من|الي|اي) )[وف]?ت?قسم(?:ت|وا|نا|هم|ناهم)?|[وفبل]?(?:ال|لل)?(?:توزيع|تقسيم|تعيين|تخصيص|تحديد)(?:هم|هن|ها|نا)?)(?!\\p{L})",
  "gu",
);
const LOT_BEFORE = /\brandomly(?: and \p{L}+ly)?(?: then| re-?)? $|^(?:using|with|by|through) [^.;,]{0,40}\b(?:random|lottery|lots|coins?|dice)\b[^.;,]{0,30}, [^.;,]*$|(?<!\p{L})(?:عشوائي(?:ا|ه)?|(?:ال)?قرعه) (?:في |تم |جري )?$/u;
const LOT_BEHIND = any(
  "\\b(?:at random|randomly|by (?:lots?|chance|(?:a |the )?lottery|(?:a )?(?:coins?|dice|draw)|the toss|drawing|tossing|flipping|(?:simple )?random)|(?:using|with|through|by means of) (?:a |an |the )?(?:tables? of |lists? of )?(?:lottery|coins?|dice|cards|draw|random (?!sampl|select)\\p{L}+|computer[\\p{L}-]* \\p{L}+)|in (?:a )?random (?:way|manner|fashion))\\b",
  // "عينة عشوائية" is a sample.
  "عشوائيا|(?<!(?:عين[هت]|مجموعه) (?:(?!ب|عن)\\p{L}+ )?(?:ال)?)عشوائي(?!ا)\\p{L}*|(?<!\\p{L})(?:ب|عبر )?(?:ال)?قرعه",
);
/** Another statement begins between the two: "They were divided by age, and the papers were randomly ordered". */
const GOES_ON = /\b(?:was|were|we|they)\b|(?<!\p{L})(?:و|ف|ثم )?(?:تم|جري|كانت?|طبقت?)(?!\p{L})/u;
/** Chance does it by itself: "A coin decided". */
const LOT_DECIDED = any(
  "\\brandomly (?:chosen|selected|picked|drawn)\\b[^.;,]{0,20} (?:as|to be|to form|to serve as) (?:the |an? )?(?:experimental|control|treatment|training|intervention)\\b",
  "(?<!\\p{L})(?:و|ف)?(?:تم )?اختي\\p{L}*[^.؛]{0,40}(?:عشوائي|قرعه)\\p{L}*[^.؛]{0,12} (?:لتكون|لتمثل|لتصبح|ك)? ?(?:ال)?مجموعه (?:ال)?(?:تجريبي|ضابط)",
  "\\b(?:coins?|lots|lottery|chance|luck|dice|draw|computer)\\b[^.;]{0,30}\\b(?:decided|determined|assigned|placed)\\b|\\b(?:drew|picked|pulled)\\b[^.;]{0,30}\\b(?:cards?|lots?|numbers?|slips?|papers?)\\b|\\b(?:tossed|flipped|rolled) (?:a |the )?(?:coins?|dice)\\b|\\bcoins? (?:was|were) (?:tossed|flipped)\\b|\\blots were drawn\\b",
  "(?:حدد|قرر)\\p{L}*(?: ال)?قرعه|(?:اجري|اجرينا|تم اجراء|جري)(?:ت)? (?:ال)?قرعه",
);
/** The name of it. It has to be said of this study: "Random assignment was used", "a design with random assignment". */
const NAMED = "random(?:i[sz]ed)? (?:assignment|allocation)|randomi[sz]ation";
const NAMED_AR = "(?:ال|لل|بال|ب|ل)?(?:تعيين|تخصيص|توزيع|تقسيم) (?:ال)?عشوائي(?!\\p{L})";
const LOT_NAMED = any(
  "\\b(?:assignment|allocation|division)\\b[^.;,]{0,50}\\b(?:was|were) (?:\\p{L}+ )?(?:random(?:ly|i[sz]ed)?|at random|by (?:lot|chance))\\b",
  `\\b(?:${NAMED})\\b[^.;,]{0,60}\\b(?:(?:was|were|has been) (?:\\p{L}+ )?(?:used|done|made|carried out|applied|performed|conducted|employed|achieved|implemented)|ensured|guaranteed|made sure)\\b`,
  `\\b(?:we|this study|this research|this experiment|the study|the experiment|the researchers?|the authors?|design|trial|(?:this|it) was an?)\\b[^.;,]{0,60}\\b(?:used|uses|applied|employed|made|did|relied on|had|has|with|by|through|included)\\b[^.;,]{0,30}\\b(?:${NAMED})\\b`,
  `\\b(?:thanks to|because of|due to|after|given|by|through) (?:the )?(?:simple |block |stratified )?(?:${NAMED})\\b`,
  "\\b(?:this|our|the present|the current|we|was conducted|was carried out|was used|is|was an?)\\b[^.;,]{0,40}\\brandomi[sz]ed (?:controlled )?(?:trial|experiment|study|design)\\b|\\brandomi[sz]ed (?:controlled )?(?:trial|experiment|study|design) (?:was|with)\\b",
  `(?:استخدم|استخدام|اعتمد|اعتماد|اتبع|طبق|تم|جري|لجا|من خلال|عن طريق|بواسطه|بفضل|نظرا|بعد|حرص|راعي|ضمن|اسهم|ساعد)\\p{L}*[^.؛،]{0,40}?(?<!\\p{L})${NAMED_AR}`,
  `(?<!\\p{L})${NAMED_AR} (?:ل|لل|علي )?(?:ال)?(?:${PERSON_AR}|عين[هت]|افراد|مشارك|مجموع)`,
  "(?:هذه|الحاليه|اجري|صمم|استخدم|تم|اعتمد|تعد)\\p{L}*[^.؛،]{0,40}(?:تجربه|دراسه) (?:ال)?(?:عشوائيه|معشاه)",
);
/** People, or the groups they make. */
const PEOPLE = any(`\\b(?:${PERSON}|participants?|respondents?|subjects|volunteers?|samples?|groups?|class(?:es)?|sections?|schools?|half|they|them|everyone|each)\\b`, `(?<!\\p{L})[وفبل]?(?:ال|ل)?(?:(?:${PERSON_AR})ا?|مدرسه|مدارس|عين[هت]|مشارك\\p{L}*|مبحوث\\p{L}*|مجموع\\p{L}*|شعب\\p{L}*|فصل\\p{L}*|فصول|صفوف|صفين)(?!\\p{L})`);
const GROUPS = any("\\b(?:groups?|conditions?|classes|(?:a|one|either) class|methods?|training|teaching|treatments?|control|arms?|courses?)\\b", "مجموعتين|مجموعتان|مجموعتي|مجموعات|مجموعه تجريبي|مجموعه ضابط|شعبتين|شعبتان|شعب|فصلين|صفين|تجريبي|ضابطه|احداهما|(?:طريقت|برنامج|معالجت|حالت|ظرف)ين?(?!\\p{L})");
/** What can be handed out or split by chance and is nobody: papers, numbers, a half of the answers for a second analysis. */
const PAPERS = "questionnaires?|surveys?|instruments?|tools?|forms?|items?|questions?|tasks?|texts?|versions?|residuals?|errors?|values?|answers?|data|points?|scores?|folds?";
const NOBODY = any(
  `\\b(?:${PAPERS})(?: (?!and\\b|who\\b)\\p{L}+){0,4}? (?:was|were|is|are|been)(?: \\p{L}+){0,2} $`,
  "(?<!\\p{L})(?:ال)?(?:استبان\\p{L}*|استمار\\p{L}*|بواقي|بيانات|اخطاء|قيم) (?:تم |جري )?$",
);
const NOBODY_BEHIND = any(`^ (?:(?:the|these|our|all|\\d+) ){0,2}(?:\\p{L}+ )?(?:${PAPERS})\\b`, "^(?: (?:(?:ال)?باحث\\p{L}*|فريق (?:ال)?بحث|هذه|كل|جميع|نسخ|رابط|\\d+)){0,3} (?:ال|لل)?(?:استبان|استمار|ادا[هت]|ادوات|مقياس|مقاييس|اسئله|فقرات|بيانات|قيم|بواقي|اخطاء|اوراق|نسخ|نماذج|درجات)");
/** "وزع الطلاب عشوائيا" and "توزيعهم عليهما" need no word for the groups. */
const PEOPLE_PUT = new RegExp(`^(?: (?:ال)?باحث\\p{L}*)?(?: \\d+| جميع| كل| عدد من)? (?:(?:ال|لل)?(?:${PERSON_AR}|مشارك\\p{L}*|مبحوث\\p{L}*|شعب|شعبتين|صفوف|صفين|فصول|فصلين)ا?|عليهما|عشوائي\\p{L}*)(?!\\p{L})`, "u");
const PAPERS_AR = /استبان|استمار|بواقي|بيانات|اسئله|فقرات|مقياس|ادا[هت] (?:ال)?دراسه|ادوات/;
/** "حددت العينة" and "تحديد حجم العينة" are about the sample. */
const SETS_SAMPLE = /^(?: (?:ال)?باحث\p{L}*)?(?: (?:حجم|افراد|عدد))? (?:ال)?عين[هت]/u;
const SPLIT_DATA = any("\\b(?:training|test|validation|calibration) (?:sets?|samples?|parts?|data)\\b|\\bhalves\\b|\\bfactor anal\\p{L}+|\\bcross-?validat\\p{L}+|\\bfolds?\\b|\\bsubsamples?\\b", "تحليل عاملي|التحليل العاملي|نصفين");
const SELECTED = any("\\b(?:sampl|select|chos|drawn)\\p{L}*", "(?<!\\p{L})(?:و|ف|ثم )?(?:تم )?(?:اختي|سحب|انتق)\\p{L}*");
/** "توزيع أفراد العينة المختارة عشوائيًا حسب الجنس": chance chose these people, and a table counts them by something. */
const CHOSEN_BY_LOT = /(?<!\p{L})(?:ال|ل)?(?:مختار|منتقا|منتقي|مسحوب)\p{L}* (?:ب(?:شكل|طريقه|صوره) )?عشوائي\p{L}* (?:ب?حسب|[وت]فقا?|تبعا|من حيث)(?!\p{L})/u;
/** Denied, wished for or only thought of, right before it: "Students could not be randomly assigned". */
const NOT_BEFORE = any("(?:\\b(?:not|no|no one|nobody|never|neither|nor|none|cannot|without|impossible|unable|instead of|rather than)\\b|n't\\b)(?: \\p{L}+){0,4} ?$", "(?<!\\p{L})[وف]?(?:لا|لم|لن|ليس|دون|بدون|من غير|عدم|تعذر|[يت]تعذر|صعوبه|صعب|بدلا من|بدل)(?: (?!تم(?!\\p{L}))\\p{L}+){0,3} ?$");
const ONLY_THOUGHT = any(
  "\\b(?:if|unless|whether|should|would|could|might|future|next|later|recommend\\p{L}*|ideal(?:ly)?|only (?:when|if|where)|when(?:ever)? (?:people|participants|students|subjects) are|in (?:a true|true|real|an ideal) experiments?|quasi)\\b",
  word("لو|اذا|عندما [يت]\\p{L}+|[يت]تطلب|[يت]حتاج|[يت]ستلزم|[يت]شترط|ينبغي|يجب|[ينت]وصي|توصيه|(?:ال)?مستقبلي?\\p{L}*|قادمه|لاحقه", "وف"),
);
/** Beside the name of it, these count in the whole clause: "Experiments with random assignment are needed". */
const NOT_THERE = any(
  "\\b(?:not|no|never|without|cannot|impossible|unable|need(?:s|ed)?|requir\\p{L}*|lack\\p{L}*|absence|absent|missing|only|instead of|rather than|quasi|difficult|if|unless|whether|should|would|could|might|may|future|later|recommend\\p{L}*|ideal(?:ly)?|studies|experiments|trials|usually|gives?|causality|evidence|(?:is|are) the)\\b|n't\\b",
  word("لا|لم|لن|ليس|ليست|غير|عدم|دون|بدون|[يت]عد (?:ال)?(?:توزيع|تعيين|تقسيم|تخصيص)|اساس|شرط|(?:ال)?تجارب|مزايا|تعذر|[يت]تعذر|صعوبه|صعب|(?:ال)?غياب|نقص|[يت]فتقر|افتقار|[يت]حتاج|[يت]تطلب|[يت]لزم|[يت]ستلزم|ينبغي|يجب|[ينت]وصي|(?:ال)?مستقبلي?\\p{L}*|لو|اذا|الا|شبه|بدلا?|(?:ال)?(?:بواقي|قيم|بيانات|اخطاء|استبان\\p{L}*|فقرات|درجات)|لل(?:بواقي|قيم|بيانات|اخطاء|استبان\\p{L}*|فقرات|درجات)", "وفبل"),
);
/** Another study: "In an earlier experiment", "Smith (2019) assigned". */
const OF_OTHERS = any(
  "\\b(?:previous|earlier|prior|past|another|other|pilot) (?:\\p{L}+ )?(?:stud(?:y|ies)|research|experiments?|trials?|work|authors?|researchers?)\\b|\\bin (?:his|her) (?:study|experiment)\\b|\\b(?:two|three|several|many|some|most|few|both|those) (?:\\p{L}+ )?(?:studies|experiments|trials)\\b",
  "(?:دراس(?:ه|ات)|تجربه|تجارب|بحوث|ابحاث) (?:ال)?(?:سابقه|اخري|استطلاعيه)|(?<!\\p{L})في (?:دراسته|دراستها|دراستهم|بحثه|بحثها)(?!\\p{L})",
);
/** How it is done in general: "In a true experiment, people are randomly assigned". */
const IN_GENERAL = /\bin (?:an? |true |real )?(?:(?:true|real|ideal|good) )?experiments?\b.*\b(?:are|is) (?:\p{L}+ly )?$|(?<!\p{L})(?:مزايا|شروط|اساس) [^.؛]*$|(?<!\p{L})[يت]عد $|(?<!\p{L})في (?:ال)?(?:تجربه|تجارب) (?:ال)?حقيقيه/u;
const NAME_AND_YEAR = /(?<!(?:year|term|semester|عام|العام|سنه|الدراسي|الجامعي) )(?<=\p{L}\.? ?)\((?:19|20)\d\d[a-z]?\)/u;
const AS_OTHERS_DID = /\b(?:following|according to|based on|as in|as suggested by)\b|(?<!\p{L})(?:وفقا|تبعا|استنادا|كما|حسب)(?!\p{L})/u;
const AN_EXPERIMENT = any("(?<!\\bpilot )\\bexperiment(?:al|s)?\\b|\\b(?:control|treatment|intervention) groups?\\b", word("(?:ال)?تجريبي(?:ه|تين)?|(?:ال)?ضابطه", "وفبل"));
const BY_LOT = any("\\brandom", "عشوائي|قرعه");
const NOT_BY_LOT = any("\\bquasi|\\b(?:non|pre)-?(?:random|experiment)|\\b(?:not|no|never|without|impossible|cannot|unable|instead of|rather than)\\b|n't\\b", word("شبه (?:ال)?تجريبي\\p{L}*|لم|لا|تعذر|يتعذر|دون|بدون|غير|عدم|صعوبه", "وفبل"));
const PLANNED = any("\\b(?:should|future|recommend\\w*|would|could|next|other)\\b", word("(?:ال)?مستقبلي?\\p{L}*|[ينت]وصي|ينبغي|يجب|قادمه|لو"));
/** Behind the name of it: "Random assignment was not possible". */
const NOT_DONE = /^(?:[^.;,،؛]{0,60}(?:\b(?:not|never|impossible|difficult)\b|n't\b|(?<!\p{L})(?:لم|غير|تعذر|لا)(?!\p{L}))| (?:would|should|could)\b)/u;

/** Whether a sentence tells of a study by others. The method may name a book for what was done here: "... to two groups (Name, 2014)". */
const ofOthers = ({ read, role }: Said) => OF_OTHERS.test(read) || (isCited(read) && !["abstract", "method"].includes(role)) || (NAME_AND_YEAR.test(read) && !AS_OTHERS_DID.test(read));

/** Whether a sentence says that chance decided who of this study came into which group. */
function assignedByLot(said: Said): boolean {
  const { read } = said;
  if (ofOthers(said) || SPLIT_DATA.test(read)) return false;
  const inClause = (at: number) => read.slice(0, at).split(/[;؛:,،]/).at(-1)!;
  const denied = (at: number) => NOT_BEFORE.test(inClause(at)) || ONLY_THOUGHT.test(inClause(at)) || IN_GENERAL.test(read.slice(0, at));
  for (const m of PEOPLE.test(read) ? read.matchAll(PUT) : []) {
    const before = read.slice(0, m.index);
    const behind = read.slice(m.index + m[0].length).split(/[.;؛]/)[0].slice(0, 120);
    // "Chosen at random and divided by age": there the word belongs to the choice.
    const atOnce = (LOT_BEFORE.test(before) && !/^[وف](?!زع)/.test(m[0])) || (m[0].startsWith("random") && /^(?: \d+:\d+)? (?:in|into|to) /.test(behind));
    if (!atOnce) {
      const between = behind.slice(0, LOT_BEHIND.exec(behind)?.index ?? behind.length);
      // "Divided by their class, and then 20 were selected at random" is about a sample.
      const chosen = SELECTED.exec(between);
      if (between === behind || GOES_ON.test(between) || (chosen && !GROUPS.test(between.slice(chosen.index))) || (CHOSEN_BY_LOT.test(behind) && !GROUPS.test(behind))) continue;
    }
    // Of "students who filled in the questionnaire", the students are meant.
    const subject = before.replace(/\bwho (?:\p{L}+ ){1,8}?(?=(?:was|were|had) )/gu, "");
    if (!NOBODY.test(subject) && !NOBODY_BEHIND.test(behind) && !(/حد/.test(m[0]) && SETS_SAMPLE.test(behind)) && !denied(m.index) && (GROUPS.test(read) || /assigned|allocated|^random/.test(m[0]) || (/وزع|توزيع|قسم|تقسيم|عين|تعيين/.test(m[0]) && PEOPLE_PUT.test(behind) && !PAPERS_AR.test(before)))) return true;
  }
  const decided = LOT_DECIDED.exec(read);
  if (decided && GROUPS.test(read) && !denied(decided.index)) return true;
  return read.split(/[;؛:,،]| (?:who|which|that) /).some((clause) => LOT_NAMED.test(clause) && !NOT_THERE.test(clause));
}

/** What the abstract, the method and the results say: that chance decided the groups, that there was an experiment without saying how, or neither. */
export function trialIn(sentences: Said[]): "random" | "unclear" | null {
  const own = sentences.filter((s) => ["abstract", "method", "results"].includes(s.role));
  if (own.some((s) => s.read.length <= LONGEST && assignedByLot(s))) return "random";
  const method = own.filter((s) => !isCited(s.read) && !PLANNED.test(s.read));
  if (method.some((s) => NOT_BY_LOT.test(s.read) && (AN_EXPERIMENT.test(s.read) || (BY_LOT.test(s.read) && GROUPS.test(s.read))))) return null;
  return method.some((s) => AN_EXPERIMENT.test(s.read)) ? "unclear" : null;
}

/* Everybody */

const ALL_EN = "(?:all|every|any|each|(?:the )?(?:whole|entire))";
const ALL_AR = "(?<!\\p{L})[وفبل]?(?:كل|جميع|كافه|سائر|اي)";
const NOUN = `(?:${Object.values(KINDS).map(([en]) => en).join("|")})`;
const NOUN_AR = `(?:ال|ل)?(?:${Object.values(KINDS).map(([, ar]) => ar).join("|")})`;
/** A country or the world. */
const WIDE_PLACE = any("\\b(?:country|nation|kingdom|republic|world|globe)\\b|\\b(?:nationwide|countrywide|worldwide|everywhere|anywhere)\\b", word("(?:ال|ل)(?:دوله|بلاد|بلد|وطن|مملكه|جمهوريه|عالم)|بلادنا|وطننا|دولتنا|مملكتنا|العالمين?|كل (?:زمان و)?مكان|اي مكان|(?:ال|ل)بشر", "وفبل"));
/** As wide as the world, unless the study was made in several countries. */
const EVERY_LAND = any("\\b(?:all|every|any) (?:[\\p{L}-]+ )?(?:countries|country|societ(?:y|ies)|cultures?|nations?|continents?)\\b", word("(?:كل|جميع|كافه|سائر|اي) (?:ال)?(?:دول|بلدان|بلد|مجتمعات|ثقافات|شعوب)", "وفبل"));
/** From the word for "all" on: whom the sentence speaks of. */
const WHOM = new RegExp(
  [
    `\\b${ALL_EN}(?: of (?:the|our))?(?: [\\p{L}'-]+){0,3}? (?<en>${NOUN})\\b`,
    `${ALL_AR} (?:\\p{L}+ ){0,2}?(?<ar>${NOUN_AR})(?!\\p{L})`,
    `\\b(?:${ALL_EN}|people|everyone|everybody)\\b[^.;:,]{0,60}?(?:\\b(?:in|of|across|throughout|around|over) (?:the|our|this|that|any) (?:whole |entire )?(?:country|nation|kingdom|republic|world|globe)\\b|\\b(?:nationwide|countrywide|worldwide|everywhere)\\b)`,
    `\\b(?:the (?:whole|entire)|all of the|all over the|throughout the|across the) (?:whole |entire )?(?:country|nation|kingdom|republic|world|globe)\\b`,
    `${ALL_AR} (?:\\p{L}+ ){1,6}?[بل]?(?:ال|ل)(?:دوله|بلاد|بلد|وطن|مملكه|جمهوريه|عالم)(?!\\p{L})`,
    word("(?:ال|ل)(?:دوله|بلاد|بلد|وطن|مملكه|جمهوريه|عالم)(?: (?:ال)?عربي)? (?:كله|كلها|باكمله|باكملها|باسره|باسرها|جميعها|ككل)", "وفب"),
    "\\b(?:everyone|everybody|anyone|anybody|(?:the )?general (?:population|public)|society (?:as a whole|at large|in general)|people (?:in general|everywhere)|humanity|worldwide|everywhere)\\b",
    word("(?:ال|ل)جميع|عموم (?:ال)?ناس|عامه (?:ال)?ناس|(?:ال|ل)بشريه|كل (?:زمان و)?مكان|(?:ال)?بشر (?:كافه|جميعا)", "وفبل"),
    // "جميع أفراد المجتمع" can be the population of the study. "المجتمع السعودي بأكمله" can not.
    word("(?:ال|ل)مجتمع (?!الاصلي|الكلي|المحلي)ال\\p{L}+ي (?:كله|باكمله|ككل|باسره)|(?:ال|ل)(?:طلاب|طلبه|متعلمين|معلمين|موظفين|عاملين|مرضي|ممرضين|عملاء|مستخدمين|مدارس|جامعات|شركات|مستشفيات|ناس) (?:جميعا|كافه|كلهم|جميعهم|كلها|جميعها)", "وفب"),
  ].join("|"),
  "gu",
);
const APPLIES = "(?:appl(?:y|ies)|extends?|holds?|(?:is|are|can be|be) (?:\\p{L}+ ){0,2}(?:true|valid|applicable|applied|extended|transferred|representative)|generali[sz](?:e|es|ed|able))";
const GENERALISE = "(?:generali[sz](?:e|es|ed|ing|ation)|extend|apply|transfer)";
/** Results that apply. The words of the past ("held in all schools") tell of a check that was made. */
const APPLY = any(
  `\\b(?:results?|findings?|conclusions?)\\b[^.;:]{0,80}?\\b${APPLIES}\\b`,
  // "They represent a useful step for all teachers" says something else.
  `\\b(?:results?|findings?|conclusions?)\\b[^.;:]{0,80}?\\b(?:represents?|reflects?|speaks? for) (?:the (?:views?|opinions?|situation|state|reality) of )?(?:${ALL_EN}|everyone|everybody|(?:the )?general|people|society)\\b`,
  "^(?:so |thus |therefore |hence )?,? ?(?:this|these|they)\\b[^.;:]{0,30}?\\bgenerali[sz](?:e|es|ed|able)\\b",
  `\\b${GENERALISE} (?:\\p{L}+ )?(?:these|the|our|this|its) (?:\\p{L}+ )?(?:results?|findings?|conclusions?)\\b`,
);
const APPLY_AR = any(word("[يت]نطبق|[يت]سري|[يت]صلح|صالحه|صادقه|صحيحه|(?:ال)?تعميم|تعميمها|[يت]عمم|نعمم|[يت]متد|[يت]صدق", "وفبل"), "(?<!\\p{L})للتعميم(?!\\p{L})", `(?<!\\p{L})[وف]?(?:[يت]مثل|[يت]عبر)(?: (?:هذه|تلك))?(?: (?:ال)?نتائج(?: (?:ال)?(?:دراسه|بحث))?)?(?: عن)? (?:(?:اراء|راي|حال|واقع|وضع) )?(?:(?:كل|جميع|كافه|سائر|عموم)(?!\\p{L})|${NOUN_AR}(?!\\p{L})|(?:ال)?مجتمع(?!\\p{L}))`, word("قابله للتطبيق"));
const RESULTS_AR = any(word("(?:ال)?(?:نتائج|نتيجه|استنتاجات)|نتائجنا|نتائجها|نتائجه", "وفبل"));
/** One relationship or model that applies. It can hold "for all students" of a table, so the sentence has to go further than that. */
const ONE_APPLIES = any(
  `\\b(?:relation(?:ship)?|association|correlation|link|difference|effect|pattern|model)\\b[^.;:]{0,80}?\\b${APPLIES}\\b`,
  "(?:علاقه|ارتباط|فرق|فروق|اثر|نموذج)[^.؛:]{0,80}(?<!\\p{L})(?:[يت]نطبق|[يت]سري|[يت]صدق|[يت]عمم)(?!\\p{L})|(?<!\\p{L})(?:تعميم|[يت]نطبق|[يت]سري|[يت]صدق) (?:هذه |هذا )?(?:ال)?(?:علاقه|ارتباط|فرق|فروق|اثر|نموذج)(?!\\p{L})",
);
/** These two verbs are said of results, also when the word stands in the clause before. */
const APPLY_THEMSELVES = any(word("[يت]نطبق|[يت]سري"));
const HOLDS = /\bholds?\b/;
const CAN = /\bcan\b|(?<!\p{L})[وف]?يمكن(?!\p{L})/u;
/** One thing goes with another. "Every school in the country uses the site" says nothing about a result. */
const GOES_WITH = any(
  "\\b(?:relat\\w+|associat\\w+|correlat\\w+|differ\\w*|effects?|affects?|influences?|leads? to|causes?|increas\\w+|improv\\w+|rais\\w+|rises?|higher|lower|better|predicts?|explains?|depends?|determines?|enhanc\\w+|boosts?|the more|makes?|goes? with)\\b",
  word("(?:ال)?علاقه|[يت]رتبط|(?:ال)?ارتباط|مرتبطه?|[يت]ؤثر|(?:ال)?(?:اثر|تاثير)|[يت]ؤدي|[يت]سبب|[يت]زيد|[يت]زداد|زياده|[يت]رفع|[يت]حسن|[يت]عزز|[يت]ختلف|فروق|[يت]نبا|[يت]فسر|[يت]عتمد|اعلي|اكثر|كلما"),
);
/** Doubt, denial, advice and questions about how far a result reaches. "Can be generalised" is a claim. */
const NOT_SAID_OF_ALL = any(
  word("لا|لم|لن|ليس|ليست|غير|عدم|دون|بدون|يصعب|صعوبه|(?:ال)?صعب|قد|ربما|لعل|يحتمل|احتمال|محتمل|[ينت]وصي|توصيه|ينبغي|يجب|ضروره|(?:ال)?حذر|بحذر|فقط|اذا|هل|هدفت|هدف|[يت]هدف|سؤال|(?:ال)?فرض(?:يه)?|[يت]قتصر|حدود|محدود\\p{L}*|(?:ال)?مستقبلي?\\p{L}*|لو|الا|نامل|نرجو|[يت]حتاج|[يت]تطلب|مزيد|[ينت]توقع|[ينت]فترض|(?:ال)?سابقه|يبدو|درس(?:وا|ت)?|(?:ال)?باحث(?:ون|ين)|(?:ال)?دراسات|(?:ال)?(?:ابحاث|بحوث)"),
  "\\b(?:not|no|nor|never|neither|cannot|may|might|could|would|should|must|need(?:s|ed)?|recommend\\w*|suggests?|caution\\w*|careful\\w*|only|whether|if|unless|until|before|future|further|aim(?:s|ed)?|purpose|question|hypothes[ei]s|hard|difficult|limit\\w*|unclear|unknown|possib(?:le(?! to)|ly)|perhaps|probabl[ey]|likely|doubt\\w*|without|hopes?|wish\\w*|want\\w*|expect(?:ed|s)?|assum(?:e|es|ed|ing|ption|ptions)|seems?|appears?|previous|earlier|prior|studied|studies|researchers|literature)\\b|n't\\b",
);
/** Such words count anywhere in the sentence. The others count beside the claim: "the sample was not large, but the results apply to all". */
const ON_CONDITION = any("\\b(?:if|unless|whether|provided)\\b|[؟?]\\s*$", word("اذا|هل|بشرط|شريطه"));
/** A clause that comes first: "Although the sample was small, ...". */
const OPENING = /^(?:(?:al)?though|even though|while|since|as|because|given|despite|in spite of|(?:و|ف)?(?:علي الرغم من|رغم|مع ان|بما ان|لما كان(?:ت)?|نظرا))(?!\p{L})[^,،]*[,،]\s*(?=\S)/u;
/** Nor does "without exception". */
const NO_EXCEPTION = /\bwithout (?:any )?exceptions?\b|(?<!\p{L})(?:من |ب)?دون (?:اي )?استثناء(?!\p{L})/gu;
/** "Not only to our sample but to all students" denies nothing. */
const NOT_ONLY = /\bnot (?:only|just|merely|limited|confined|restricted)\b[^.;]{0,60}?\bbut\b(?: also)?|(?<!\p{L})[وف]?(?:لا|ليست?)(?!\p{L})[^.؛]{0,60}?(?<!\p{L})بل(?!\p{L})/gu;
/** Behind the word for "all": the people of the study, or one place. */
const OF_THE_STUDY = any(
  "\\b(?:participa\\w*|took part|respon(?:ded|dents?|ding)|sampled?|surveyed|answered|completed|filled|returned|asked|interviewed|questionnaire|(?:study|studied|target|accessible) population|(?:this|the|our|under) study|(?:both|two|three|four|five|six|seven|eight|nine|ten|\\d+|these|our) (?:\\p{L}+ )?(?:groups|classes|schools|universities|colleges|faculties|departments|hospitals|wards|units|clinics|offices|companies|banks|branches|cities|towns))\\b",
  "(?:مدارس|جامعات|كليات|مستشفيات|شركات|اقسام|مؤسسات) (?:ال)?(?:ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر)\\p{L}*",
  word("(?:ال)?(?:مدرست|جامعت|كليت|شركت|شعبت|مستشفي|قسم)ين|(?:ال)?مجموعتين|(?:ال)?مجموعات|اجابوا|اجابت|اكملوا|اكملن|عباوا|شملتهم|شملتها|(?:ال)?مشارك\\p{L}*|شارك\\p{L}*|(?:ال)?مبحوث\\p{L}*|(?:ال)?مستجيب\\p{L}*|(?:ال)?عين[هت]\\p{L}*|(?:ال)?(?:دراسه|استبان\\p{L}*|بحث)|مجتمعها|مجتمعه|(?:ال)?مجتمع (?:ال)?(?:دراسه|بحث|اصلي|مستهدف|احصائي|محلي)|المجتمع(?! ال\\p{L}+ي(?!\\p{L}))", "وفبل"),
);
const ONE_PLACE = any(
  "\\b(?:this|the|our|that|one|same) (?:[\\p{L}-]+ ){0,2}(?:university|school|college|faculty|department|hospital|company|bank|organi[sz]ation|institution|city|town|village|district|governorate|province|region|state|course|class|programme?|platform|site|website|app|system|service)\\b",
  "\\b(?:university|college|city|school|faculty) of \\p{L}+|\\b(?:at|in|of|from) (?:\\p{L}+ ){1,3}(?:university|college|hospital|school|city)\\b",
  "(?<!(?:كل|اي|جميع|كافه) )" + word("(?:ال|ل)?(?:جامعه|مدرسه|كليه|مستشفي|شركه|بنك|مؤسسه|وزاره|اداره|قسم|مدينه|محافظه|منطقه|قريه|ولايه|اماره|منصه|موقع|تطبيق|نظام|خدمه|برنامج|مقرر|تخصص)|(?:جامعت|مدرست|كليت|شركت|مؤسست|منطقت|مدينت|مستشفا)(?:نا|ها|ه)", "وفبل"),
);
/** The result is held against a number for everybody: "higher than the average of all students in the country". */
const THAN_ALL = any("\\b(?:than|with|to|from|as) (?:that |those )?(?:the )?(?:\\p{L}+ )?(?:averages?|means?|norms?|figures?|scores?|rates?) (?:of|for|in|among)\\b", "(?<!\\p{L})(?:من|مع|عن|ب)(?: |ال)?(?:ال)?(?:متوسط|معدل|نسبه|درجات)(?!\\p{L})");

/** "..., because the sample is large" says why, and not whom. */
const WHY = /[,،;؛]| (?:because|since|as the|given that|due to) | (?:لان|لانها|نظرا|حيث|بسبب) /u;

interface Everyone {
  kind: Kind | null;
  /** A country or the world is named. */
  wide: boolean;
  /** "All countries" or "every society" is named. */
  lands: boolean;
  /** Where the words for it end. */
  end: number;
}
/** Whom a text speaks of, when that goes beyond the people of the study; null when it stays with them. */
function everyoneIn(read: string): Everyone | null {
  for (const m of read.matchAll(WHOM)) {
    const rest = read.slice(m.index + m[0].length).split(WHY)[0];
    const noun = (m.groups?.en ?? m.groups?.ar)?.replace(/^(?:ال|لل)/, "");
    const wide = WIDE_PLACE.test(m[0] + rest);
    if (OF_THE_STUDY.test(m[0] + rest) || (!wide && ONE_PLACE.test(rest))) continue;
    return { kind: (noun && NAMES_OF.find(([, form]) => form.test(noun))?.[0]) || null, wide, lands: EVERY_LAND.test(m[0] + rest), end: m.index + m[0].length + rest.length };
  }
  return null;
}

/** Whom the sample was drawn from: "the population was ...", "drawn from all nurses in the country". */
const POPULATION = any("\\bpopulation\\b|\\b(?:from|of|among) (?:all|every|(?:the|a) (?:[\\p{L}-]+ )?(?:lists?|register|registry|names?|directory) of)\\b", word("(?:ال)?مجتمع(?:ها)?|(?:من )(?:بين )?(?:جميع|كل|كافه|سجلات|قوائم)", "وفبل"));
const BY_CHANCE = any(
  "\\b(?:random|probability|stratified|cluster|systematic) (?:\\p{L}+ ){0,2}(?:sampl\\w*|selection)|\\brandom numbers?\\b|\\brandomly (?:select|chos|draw|sampl|pick)\\w*|\\b(?:selected|chosen|drawn|picked|sampled)\\b[^.;]{0,40}\\b(?:at random|randomly|by lot)\\b|\\bcensus\\b",
  "عين[هت][^.؛]{0,40}(?:عشوائي|طبقيه|عنقوديه|احتماليه)|عشوائي[^.؛]{0,40}(?:عين[هت]|اختيار)|اختي[^.؛]{0,60}(?:عشوائي|قرعه)|(?:ارقام|اعداد) (?:ال)?عشوائيه|(?:حصر|مسح) (?:ال)?شامل",
);
const ALL_TOOK_PART = any("\\b(?:whole|entire) population\\b", "كامل (?:ال)?مجتمع");
/** Many places of one kind, or a place that is no single house or town: "public universities", "in the country". */
const MANY_PLACES = any("\\b(?:universities|schools|hospitals|companies|colleges|banks|organi[sz]ations)\\b", word("(?:ال|ل)?(?:جامعات|مدارس|مستشفيات|شركات|كليات|بنوك|مؤسسات)", "وفبل"));

/** Whether a sentence says that chance drew the sample, and does not take it back. */
function drawnIn(read: string): boolean {
  const m = BY_CHANCE.exec(read);
  return m !== null && !NOT_BY_LOT.test(read.slice(0, m.index).split(/[;؛,،]/).at(-1)!) && !NOT_DONE.test(read.slice(m.index + m[0].length));
}
/** A sample that chance drew in one school or town speaks for that place. */
const drawnInOnePlace = (method: Said[]) => method.some((s) => BY_CHANCE.test(s.read) && ONE_PLACE.test(s.read));

/** Whether chance drew the sample from the same people, or all of them took part. The app takes the word of the method for it. */
function standsFor({ kind, wide }: Everyone, method: Said[]): boolean {
  if (!method.some((s) => !ofOthers(s) && (drawnIn(s.read) || ALL_TOOK_PART.test(s.read)))) return false;
  const names = kind && NAMES_OF.find(([k]) => k === kind)![1];
  return method.some((s) => {
    if (!POPULATION.test(s.read)) return false;
    if (names && !s.read.split(/[^\p{L}'-]+/u).some((w) => names.test(w.replace(/^[وفب](?=ال)/, "")))) return false;
    return !wide || WIDE_PLACE.test(s.read) || (!ONE_PLACE.test(s.read) && (MANY_PLACES.test(s.read) || /\bin (?:the )?\p{Lu}\p{L}+/u.test(s.text) || /(?<!\p{L})في (?!عام|سنه|العام)\p{L}{3,}/u.test(s.read)));
  });
}

/* Both */

/** Whether the rows of a result are the people of the study, so that their number can be told. */
function countsPeople({ analysis, preparation: { design, joined } }: DataAnalysisResult): boolean {
  const { rows } = NEEDS[analysis];
  if (rows === "shared") return design?.rows === "places";
  return rows !== "own" && (design === undefined || Boolean(joined) || !["pairs", "times"].includes(design.rows));
}

/** `sentences`: those of the file, whose lines say which hypothesis has which number. */
export function wideClaims(sentences: Said[], lines: PlanLine[], chapter: Chapter | null, items: AnalysisItem[]): WideClaim[] {
  const read = sentences.filter((s) => s.role !== "elsewhere" && s.role !== "method");
  if (items.length === 0 || read.length === 0) return [];
  const known = items.map((item) => ({ item, findings: findingsOf(item.result, "en") }));
  const every = known.flatMap(({ item, findings }) => pairsOf(item, findings));
  const all = [...new Set(known.flatMap(({ findings }) => findings.flatMap((f) => f.names)).concat(every.flatMap((p) => p.names)))];
  const { others: pairs, nothing, effects } = besidesChance(every);
  const covers = (names: string[], of: (kind: AnalysisKind) => boolean) => known.some(({ item, findings }) => of(item.result.analysis) && findings.some((f) => names.every((n) => f.names.includes(n))));
  const only = pairs.filter((p) => RELATIONS.has(p.item.result.analysis) && !covers(p.names, (kind) => !RELATIONS.has(kind))).sort((a, b) => Number(b.clear) - Number(a.clear));
  const others = [...pairs.filter((p) => !only.includes(p)), ...nothing].filter((p) => !covers(p.names, (kind) => SPEAK_OF_CAUSES.has(kind)));
  // A comparison or a model says more about two columns than their correlation, and one factor more than the whole model.
  // What found nothing comes last: a clear correlation says more than a model in which the same factor counts for little.
  const rank = (p: Pair) => (p.link === "relation" ? 1 : 0) + (p.whole ? 2 : 0) + (p.clear === false ? 4 : 0);
  const ranked = [...others].sort((a, b) => rank(a) - rank(b));
  const answers = known.flatMap(({ item: { result: r } }) => (r.group && !r.second ? [[r.group, [...answersOf(r)]] as const] : []));
  const namedIn = namesIn(all, new Map(answers));
  const texts = chapter?.hypotheses.map((h) => h.text) ?? [];
  const stated = texts.map((t) => spelled(t).replace(/[.،]+$/, "")).filter(Boolean);
  const trial = trialIn(sentences);
  const method = sentences.filter((s) => s.role === "method" || s.role === "abstract");
  /** The result with the most people, for a sentence that speaks of the results as a whole. */
  const [largest] = items.filter((i) => NEEDS[i.result.analysis].rows !== "own" && i.result.rowsTotal > 0).sort((a, b) => Number(countsPeople(b.result)) - Number(countsPeople(a.result)) || b.result.rowsUsed - a.result.rowsUsed);

  const numbering = numberingOf(lines, texts);
  /** The result of the hypothesis that a sentence stands under. */
  const itemUnder = ({ heading }: Said) => {
    const at = texts.includes(heading) ? texts.indexOf(heading) : (hypothesisOf(heading, numbering) ?? -1);
    return chapter?.hypotheses[at]?.results.flatMap((l) => items.find((i) => i.id === l.itemId) ?? [])[0];
  };

  const causeIn = (said: Said): WideClaim | null => {
    const claim = (p: Pair, at: number, unclear: boolean): WideClaim => {
      const { item, key, names, link, clear } = p;
      const chance = saidOf(p);
      return { kind: "cause", said, at, item, key, names, link, clear, unclear, ...(chance && { chance: { decided: chance.decided, groups: chance.groups } }) };
    };
    // Where only a correlation joins the two, any word of cause or effect counts, unless the claim itself is taken back.
    const word = CAUSE.exec(said.read);
    if (word && !NOT_CLAIMED.test(said.read) && !TAKEN_BACK.test(said.read.slice(0, word.index)) && !TAKEN_BACK_LATER.test(said.read)) {
      const isNamed = (p: Pair) => p.names.every(namedIn(said.text));
      // "Whatever their ease, the new teaching had an effect on satisfaction" speaks of the teaching.
      const about = only.find((p) => isNamed(p) && !effects.some((e) => isNamed(e) && e.names.some((n) => p.names.includes(n))));
      if (about) return claim(about, word.index / said.read.length, false);
    }
    if (said.read.length > LONGEST) return null;
    const text = said.read.replace(NO_CAUSE, " ");
    // "After controlling for ease, the new teaching led to more satisfaction": the word of cause belongs to the teaching.
    const causes = causesIn(text).filter((c) => !effects.some((p) => joins(c, p.names, namedIn)));
    if (causes.length === 0 || [NOT_CLAIMED, DENIED, OF_THE_MODEL, OF_THE_CALCULATION].some((words) => words.test(text.replace(HAS_BEEN, " ")))) return null;
    const ofGroups = !DIFFERENCE_DUE.test(text);
    // "Because they were randomly assigned, the new teaching led to higher scores" says it in the claim itself.
    const isTrial = trial === "random" || assignedByLot(said);
    // What the person said of chance counts before what the text says.
    const mayBeEffect = (p: Pair) => {
      const chance = saidOf(p);
      return chance ? chance.decided && chance.groups === null : isTrial;
    };
    for (const pair of [...ranked.filter((p) => !mayBeEffect(p)), ...only]) {
      const cause = pair.link === "groups" && !ofGroups ? undefined : causes.find((c) => joins(c, pair.names, namedIn));
      if (cause) return claim(pair, cause.at / text.length, trial === "unclear" && !saidOf(pair) && pair.link === "groups" && pair.clear !== false);
    }
    return null;
  };

  const everyoneOf = (said: Said): WideClaim | null => {
    if (said.read.length > LONGEST || ON_CONDITION.test(said.read)) return null;
    const byChance = drawnIn(said.read) && !drawnInOnePlace(method);
    const text = said.read.replace(OPENING, "").replace(HAS_BEEN, " ").replace(NO_EXCEPTION, " ").replace(NOT_ONLY, " ");
    // Doubt in another clause does not touch this one: "The sample was not large, but the results apply to all students."
    for (const clause of text.split(CLAUSE)) {
      const whom = everyoneIn(clause);
      if (!whom || byChance || THAN_ALL.test(clause) || NOT_SAID_OF_ALL.test(clause.slice(0, whom.end))) continue;
      const named = [...ranked, ...only].find((p) => p.names.every(namedIn(clause)));
      const applies = APPLY.test(clause) || (APPLY_AR.test(clause) && RESULTS_AR.test(APPLY_THEMSELVES.test(clause) ? text : clause));
      const heldInAll = !whom.wide && whom.kind !== null && MANY_SITES.includes(whom.kind) && HOLDS.test(clause);
      const beyond = whom.wide || whom.lands || !whom.kind;
      const told = applies || (beyond && ONE_APPLIES.test(clause)) ? !heldInAll : (named !== undefined && whom.wide && GOES_WITH.test(clause) && !CAN.test(clause));
      if (!told || standsFor(whom, method)) continue;
      const item = named?.item ?? itemUnder(said) ?? largest;
      if (item && NEEDS[item.result.analysis].rows !== "own") return { kind: "everyone", said, at: text.indexOf(clause) / text.length, item, key: named?.key ?? null, people: countsPeople(item.result) ? item.result.rowsUsed : null };
    }
    return null;
  };

  return read.flatMap((said) => (isCited(said.read) || stated.some((t) => said.read.includes(t)) ? [] : [causeIn(said), everyoneOf(said)].flatMap((c) => c ?? [])));
}

const paragraph = (text: string): PlanLine => ({ text, level: null, bold: false, table: false });

/** The same for the file, if one is open, together with what the person wrote below the results of the chapter. */
export function wideClaimsIn(lines: PlanLine[] | null, chapter: Chapter | null, items: AnalysisItem[]): WideClaim[] {
  const file = readSentences(lines ?? []);
  const known = new Set(file.map((s) => s.read));
  const own = (chapter?.hypotheses ?? []).flatMap((h) => readSentences([{ ...paragraph("Results"), level: 1 }, ...h.comment.split("\n").map(paragraph)]).map((s) => ({ ...s, heading: h.text })));
  return wideClaims([...file, ...own.filter((s) => !known.has(s.read))], lines ?? [], chapter, items);
}
