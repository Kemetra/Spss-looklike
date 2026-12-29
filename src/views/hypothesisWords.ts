import { needsDirection, type HypothesisKind, type Linked } from "./chapter";
import type { Finding } from "./findings";
import { statesDirection } from "./statedDirection";

/**
 * What the words of a hypothesis seem to say beside what the person chose for it. It is a question to the person and never a
 * decision: nothing in `chapter.ts` reads it. A sentence counts only when it is one of the short forms below from its first word to
 * its last. A question on a right sentence is worse than none, so every other sentence stays without one: "no" can belong to a name
 * ("job insecurity", "الدعم غير الرسمي"), to half a sentence, or to "not equally", which says that there is a difference. No list of such
 * words is ever complete, so the question itself names these cases and says to leave the kind as it is there.
 */

const plain = (text: string) =>
  text
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.؟?!]+$/, "")
    .trim();

/** A name of a few words. Neither a mark that starts another part, nor a word that turns the sentence, can stand in it. */
const name = (word: string, words: number) => `${word}(?: ${word}){0,${words - 1}}`;

const TURNS_EN =
  "is|are|was|were|be|been|has|have|had|do|does|did|will|would|can|may|not|no|none|neither|nor|never|but|yet|so|however|except|unless|until|although|though|despite|while|whereas|rather|instead|only|alone|solely|also|too|even|just|equally|same|similarly|alike|identical\\w*|uniform\\w*|much|more|less|most|least|than|as|because|since|who|whom|whose|which|that|what|where|when|whether|if|without|before|after|there|it|they|them|this|these|those|always|necessarily|directly|indirectly|every\\w*|all|both|each|simply|merely|affects?|influences?|impacts?|predicts?|relates?|correlates?|differs?|varies|vary|mediates?|moderates?|increases?|decreases?|reduces?|improves?|leads?|causes?|explains?|depends?|remains?|reports?|shows?|feels?|feeling|believing|thinking|on|with|to|of|between|among|for|through|via|by|some|certain|several|many|few|partly|per|believ\\w*|think\\w*|perceiv\\w*|assum\\w*|expect\\w*|agree\\w*|claim\\w*|say|says|find|finds";
/** A word in "-ly" says how, and "not steeply" is not "not": only "family" and its like are names. */
const WORD_EN = String.raw`(?!(?:${TURNS_EN})\b)(?!(?!family\b|supply\b|assembly\b|monopoly\b)[a-z-]+ly\b)[a-z][\w'/-]*`;
const [NAME_EN, SHORT_EN] = [name(WORD_EN, 5), name(WORD_EN, 3)];
const PLACE_EN = `(?: (?:in|among|of|at|for) ${SHORT_EN})?`;
/** "in similar ways", "in isolation": how, and not whether. */
const HOW_EN = /\b(?:in|to|at|as) (?:[a-z-]+ ){0,3}(?:ways?|manners?|fashions?|measures?|isolation|extents?|degrees?|rates?|directions?|parts?|general|itself|themselves|whole|full)$/i;
const SURE_EN = "(?:(?:statistically|significant|significantly|meaningful) )*";
const LINK_EN = "(?:effects?|impacts?|influences?|relationships?|relations?|associations?|correlations?|links?)";
const GAP_EN = "differences?";
const LEVEL_EN = String.raw`(?:,? at (?:the |a )?(?:0?\.0\d|\d%|significance|level|of| )+)?`;
const FROM_EN = String.raw`^(?:h0?\d*(?:\.\d+)?\s*[:.-]\s*)?(?:at (?:the |a )?(?:0?\.0\d|\d%|significance|level|of| )+, )?`;
/** "of training on performance", "between workload and stress". */
const ENDS_EN = `(?: (?:of|for) ${NAME_EN} (?:on|with) ${NAME_EN}| between ${NAME_EN}${PLACE_EN})`;
const GAPS_EN = `(?:(?: in ${NAME_EN})?(?: between ${NAME_EN})(?: in ${NAME_EN})?)`;
const NONE_EN = [
  `there (?:is|are|was|were|will be|would be) (?:no|not an?|not any) ${SURE_EN}(?:${LINK_EN}${ENDS_EN}|${GAP_EN}${GAPS_EN})`,
  `no ${SURE_EN}(?:${LINK_EN} (?:exists?|is found)${ENDS_EN}|${GAP_EN} (?:exists?|is found)${GAPS_EN})`,
  `${SHORT_EN} (?:(?:does|do|did|will) not|doesn't|don't|didn't|won't) ${SURE_EN}(?:affect|influence|impact|predict) ${SHORT_EN}${PLACE_EN}`,
  `${SHORT_EN} (?:is|are|was|were) not ${SURE_EN}(?:related|correlated|associated|linked) (?:to|with) ${SHORT_EN}${PLACE_EN}`,
  `${SHORT_EN} (?:has|have|had|will have) no ${SURE_EN}${LINK_EN} on ${SHORT_EN}${PLACE_EN}`,
].map((form) => new RegExp(`${FROM_EN}(?:${form})${LEVEL_EN}$`, "i"));

/** Verbs, and the words that start another part of the sentence or make "لا" smaller than it. */
const VERBS_AR = "[يت](?:وثر|ؤثر|ختلف|رتبط|تنبا|توسط|تاثر|وجد|ودي|ؤدي|زيد|زداد|قل|قلل|نخفض|رتفع|كون|عد|سهم|ساهم|فسر|عتمد|بقي|ظل|شعر|عاني|حسن|تحسن|ضعف|رفع|خفض|ظهر|عمل|درس|حصل|تمتع|حدد)(?:ان|ون|ن|ه|ها|وا)?";
const TURNS_AR = `(?:[وف]?(?:لكن|بل|الا|انما|غير|سوي|فقط|وحده|وحدها|وحدهم|وحدهما|بينما|حين|حينما|عندما|الذي|التي|الذين|اللذين|اللتين|اللاتي|اللواتي|ممن|مما|من|ما|اذا|لو|ان|انه|انها|لان|لانه|لانها|دون|بدون|حتي|اما|رغم|بالرغم|برغم|باستثناء|عدا|ماعدا|بقدر|بمقدار|مثل|مثلما|كما|لا|لم|لن|ليس|ليست|قد|هو|هي|هم|هناك|ايضا|كذلك|دائما|بالضروره|كل|كلا|جميع|احيانا|مباشره?|مباشر|لوحده|لوحدها|بمفرده|بمفردها|منفرد\\S*|فحسب|وحسب|خطيا?|خطيه|سواسيه|خلا|بعض|معظم|اغلب|بعد|قبل|يعتقد\\S*|يري|يظن\\S*)|ب(?:درجه|درجات|شكل|صوره|طريقه|نحو|كيفيه|مستوي|قدر|وتيره|معدل|صفه)|و?[بل]?(?:ال)?(?:نفس|ذات)[هاهما]*|و?ب?(?:ال)?(?:تساوي|متساوي?ه?|متساو|مماثل\\S*|تماثل)|[وفس]?${VERBS_AR})`;
const WORD_AR = String.raw`(?!${TURNS_AR}(?: |$))[\u0621-\u064a]+`;
const [NAME_AR, SHORT_AR] = [name(WORD_AR, 6), name(WORD_AR, 3)];
const SURE_AR = "(?: (?:ذو|ذات|ذا) دلاله(?: احصائيه| معنويه)?| دال(?:ه)? احصائيا| معنوي(?:ه)?| جوهري(?:ه)?| احصائيه?)*";
const LEVEL_AR = String.raw`(?:،? ?عند مستوي (?:ال)?(?:دلاله|معنويه|ثقه)?(?: احصائيه)? ?\(?[≤=<α ]*[\d.٠-٩٫%٪]+\)?)?`;
const LINK_AR = "(?:علاقه(?: ارتباطيه)?|اثر|تاثير|ارتباط)";
const GAP_AR = "(?:فرق|فروق|اختلاف|اختلافات)";
const NONE_AR = [
  `(?:(?:لا|لن|لم) (?:يوجد|توجد|تكون هناك|يكون هناك)|ليس هناك|ليست هناك)(?: اي| ايه)? (?:${LINK_AR}${SURE_AR}${LEVEL_AR} (?:بين ${NAME_AR}|لل?(?!ل)${NAME_AR} (?:علي|في) ${NAME_AR})|${GAP_AR}${SURE_AR}${LEVEL_AR}(?: في ${NAME_AR})? بين ${NAME_AR})`,
  `لا [يت](?:وثر|ؤثر) ${SHORT_AR} (?:علي|في) ${SHORT_AR}`,
  `لا [يت]رتبط ${SHORT_AR} ب${SHORT_AR}`,
  `ليس ل${SHORT_AR} (?:اي )?(?:اثر|تاثير)${SURE_AR} (?:علي|في) ${SHORT_AR}`,
].map((form) => new RegExp(`^(?:${form})${LEVEL_AR}$`));
/** "الدعم غير الرسمي": there "غير" belongs to the name. */
const names = (text: string) => text.replace(/ غير (?=ال)/g, " ");

/** Whether the sentence as a whole says that there is no effect, relationship or difference. */
export function saysNothing(text: string): boolean {
  const words = names(plain(text));
  return NONE_AR.some((r) => r.test(words)) || (!HOW_EN.test(words) && NONE_EN.some((r) => r.test(words)));
}

const LEVEL = "(?:higher|lower|greater|better|worse|stronger|weaker)";
const SURELY = "(?:significantly |statistically )*";
const LEVEL_WORDS_AR = "(?:اعلي|اقل|اكبر|اكثر|افضل|اسوا|اقوي|اضعف)";
/** "is higher among women", "الرضا أعلى لدى الإناث". Before the Arabic word stands a name with "ال": "تعليم أعلى" is a name itself. */
const COMPARES = [
  new RegExp(`^(?:${WORD_EN}|of|with|on|to|between)(?: (?:${WORD_EN}|of|with|on|to|between)){0,9} (?:is|are|will be|was|were) ${SURELY}${LEVEL} (?:for|in|among) `, "i"),
  new RegExp(`^${SHORT_EN} (?:has|have|will have) an? ${SURELY}${LEVEL} ${LINK_EN} on .+ (?:for|in|among) `, "i"),
  new RegExp(`(?:^|[ ،])[وفبلك]?(?:ال|لل)[\\u0621-\\u064a]+(?: [\\u0621-\\u064a]*ه)? ${LEVEL_WORDS_AR} (?:لدي|عند|بين|في) [\\u0621-\\u064a]`),
];
/** What is stronger is a relationship and not a level: "the effect of support is stronger for women", "علاقة المناخ بالضغوط أقوى عند المديرين". */
const OF_LINK = [new RegExp(`^(?:the |a )?${LINK_EN} (?:of|between|with) |^${SHORT_EN} (?:has|have|will have) an? `, "i"), /^(?:ال)?(?:علاقه|اثر|تاثير|ارتباط) /];

/** Whether the sentence seems to say where something is stronger or higher, and `statedDirection` did not see it. */
export const seemsToCompare = (text: string) => !statesDirection(text) && COMPARES.some((r) => r.test(plain(text)));
const comparesLinks = (text: string) => OF_LINK.some((r) => r.test(plain(text)));

/** The hypothesis says that there is nothing, and stands in the chapter as one that says that there is something. */
export const asksForNull = (kind: HypothesisKind, text: string) => kind === "research" && saysNothing(text);

/** The way of this test is who is higher, and not the sign of a relationship or the size of a chance. */
const namesWhoIsHigher = (f: Finding) => f.groups !== undefined || /^“.*” is higher$|^«.*» أعلى$/.test(f.directions?.[1] ?? "");
const compares = (kind: HypothesisKind, { link, chosen }: Linked, text: string) => kind === "research" && chosen.length > 0 && link.expected === null && !link.order && seemsToCompare(text);

/** The words seem to compare, and nobody has said beside this result which way. `needsDirection` asks already where it stops the decision. */
export const asksWhichWay = (kind: HypothesisKind, linked: Linked, text: string) => compares(kind, linked, text) && !comparesLinks(text) && linked.chosen.every(namesWhoIsHigher) && !needsDirection(linked, text);

/** The words say for whom a relationship is stronger, and no test here is of that. A direction beside it would say something else. */
export const testsAnother = (kind: HypothesisKind, linked: Linked, text: string) => compares(kind, linked, text) && comparesLinks(text) && !linked.all.some((f) => f.between) && linked.chosen.every((f) => f.directions !== null);
