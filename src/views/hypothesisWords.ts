import { needsDirection, type HypothesisKind, type Linked } from "./chapter";
import { statesDirection } from "./statedDirection";

/**
 * What the words of a hypothesis seem to say beside what the person chose for it. It is a question to the person and never a
 * decision: nothing in `chapter.ts` reads it. A sentence counts only when it has one of the forms below as a whole, because "no" can
 * belong to a name ("job insecurity", "الدعم غير الرسمي") or to half a sentence ("not only", "no effect but").
 */

const plain = (text: string) =>
  text
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/["“«][^"”»]*["”»]/g, " … ")
    .replace(/’/g, "'")
    .trim();

const END = String.raw`(?=$|[\s)»"”.,،؛;:])`;

const SURE_EN = String.raw`(?:(?:statistically|significant|significantly|meaningful|clear|real|direct|indirect|positive|negative|linear|overall)\s+)*`;
const LINK_EN = "(?:effects?|impacts?|influences?|relationships?|relations?|associations?|correlations?|links?|differences?)";
const VERB_EN = "(?:differ|affect|influence|impact|predict|relate|correlate|vary|mediate|moderate)";
const PAST_EN = "(?:related|correlated|associated|linked|different)";
/** Another half of the sentence, or a part that only names whom or when it is about. */
const MORE_EN = /\b(?:but|however|except|unless|although|though|while|whereas|rather|instead|only|who|whom|whose|which|that|where|when|if|because|without)\b/i;
const NONE_EN = [
  new RegExp(String.raw`^(?:h0\d*\s*[:.-]?\s*)?there\s+(?:is|are|was|were|will\s+be|would\s+be)\s+(?:no|not\s+an?y?)\s+${SURE_EN}${LINK_EN}\b`, "i"),
  new RegExp(String.raw`^(?:h0\d*\s*[:.-]?\s*)?no\s+${SURE_EN}${LINK_EN}\s+(?:exists?|is|are|was|were|will|between|of|in|on)\b`, "i"),
  new RegExp(String.raw`\s(?:does|do|did|will|would)\s+not\s+${SURE_EN}${VERB_EN}\b`, "i"),
  new RegExp(String.raw`\s(?:doesn't|don't|didn't|won't)\s+${SURE_EN}${VERB_EN}\b`, "i"),
  new RegExp(String.raw`\s(?:is|are|was|were)\s+not\s+${SURE_EN}${PAST_EN}\b`, "i"),
  new RegExp(String.raw`\s(?:has|have|had|will\s+have)\s+no\s+${SURE_EN}${LINK_EN}\s+(?:on|with|to|between|in)\b`, "i"),
];

const LINK_AR = "(?:علاق|اثر|اثار|تاثير|ارتباط|فرق|فروق|اختلاف)[\\u0621-\\u064a]*";
const VERB_AR = "[يت](?:وثر|ؤثر|ختلف|رتبط|تنبا|تنبأ|توسط|تاثر)(?:ان|ون)?";
/** "لكن", "بل", "إلا", "الذين" and "عندما": another half of the sentence, or a part that only names whom or when it is about. */
const MORE_AR = new RegExp(String.raw`(?:^|\s)[وف]?(?:لكن|ولكن|بل|الا|انما|غير ان|سوي|فقط|بينما|في حين|الذي|التي|الذين|اللذين|اللاتي|اللواتي|عندما|حين|حينما|اذا|لو|لان|دون|بدون)${END}`);
const NONE_AR = [
  new RegExp(String.raw`^(?:لا|ليس|ليست|لن|لم)\s+(?:يوجد|توجد|هناك|هنالك|تكون|يكون)\s+(?:اي\s+)?${LINK_AR}${END}`),
  new RegExp(String.raw`^(?:عدم وجود|انعدام)\s+(?:اي\s+)?${LINK_AR}${END}`),
  new RegExp(String.raw`(?:^|\s)لا\s+${VERB_AR}${END}`),
  new RegExp(String.raw`^ليس\s+(?:ل\S+|هناك)(?:\s+\S+){0,6}?\s+(?:اي\s+)?(?:علاقه|اثر|تاثير|ارتباط)${END}`),
];

/** Whether the sentence as a whole says that there is no effect, relationship or difference. */
export function saysNothing(text: string): boolean {
  const words = plain(text);
  if (MORE_AR.test(words) || MORE_EN.test(words)) return false;
  return NONE_AR.some((r) => r.test(words)) || NONE_EN.some((r) => r.test(words));
}

const MORE = "(?:stronger|weaker|higher|lower|greater|larger|smaller|better|worse)";
/** "is stronger for the managers", "a stronger effect among women", "أقوى لدى المديرين", "أقوى عند المديرين منها عند نوابهم". */
const COMPARES = [
  new RegExp(String.raw`\b(?:is|are|be|was|were)\s+(?:significantly\s+)?${MORE}\s+(?:for|in|among|at|with)\s`, "i"),
  new RegExp(String.raw`\ba\s+(?:significantly\s+)?${MORE}\s+${LINK_EN}\b.*\s(?:for|in|among)\s`, "i"),
  new RegExp(String.raw`(?:^|\s)[وف]?(?:اعلي|اقل|اكبر|اكثر|افضل|اسوا|اقوي|اضعف)\s+(?:لدي|عند|بين|في)\s`),
  new RegExp(String.raw`(?:^|\s)[وف]?(?:اعلي|اقل|اكبر|اكثر|افضل|اسوا|اقوي|اضعف)(?:\s+\S+){0,6}?\s+(?:منها|منه|منهم|منهن)${END}`),
];

/** Whether the sentence seems to say where something is stronger or higher, and `statedDirection` did not see it. */
export const seemsToCompare = (text: string) => !statesDirection(text) && COMPARES.some((r) => r.test(plain(text)));

/** The hypothesis says that there is nothing, and stands in the chapter as one that says that there is something. */
export const asksForNull = (kind: HypothesisKind, text: string) => kind === "research" && saysNothing(text);

/** The words seem to compare, and nobody has said beside this result which way. `needsDirection` asks already where it stops the decision. */
export const asksWhichWay = (kind: HypothesisKind, linked: Linked, text: string) =>
  kind === "research" && linked.chosen.length > 0 && linked.link.expected === null && !linked.link.order && !needsDirection(linked, text) && seemsToCompare(text);
