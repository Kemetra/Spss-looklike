/** Whether a hypothesis says in which direction its result should go, and the direction where its words leave no doubt. */

/** One spelling for the letters that Arabic writers use for one another, and no vowel signs. */
const plain = (text: string) =>
  text
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");

const WORD = String.raw`[^\s.،,؛;]+`;
const START = String.raw`(?:^|[\s(«"“،,])`;
const END = String.raw`(?=$|[\s)»"”.,،؛;:])`;
/** Something that has a sign of its own: "the positive effect", but not "positive thinking". */
const LINK_AR = "(?:علاق|اثر|اثار|تاثير|ارتباط|دور|اسهام|فاعلي)[\\u0621-\\u064a]*";
const SIGN_AR = "(?:ايجابي|سلبي|طردي|عكسي|موجب|سالب)(?:ه|ا|اً|ين|ات)?";

const ARABIC = [
  // "أثر إيجابي", "علاقة ارتباطية موجبة": the noun first, and a few words may stand before the sign.
  new RegExp(`${START}[وفبلك]?(?:ال)?${LINK_AR}(?:\\s+${WORD}){0,6}?\\s+${SIGN_AR}${END}`),
  // "الأثر الإيجابي", "العلاقة الارتباطية الموجبة"; the sign in "علاقة بين التفكير الإيجابي" belongs to the thinking.
  new RegExp(`${START}[وفبك]?(?:ال|لل)${LINK_AR}(?:\\s+ال${WORD})?\\s+ال${SIGN_AR}${END}`),
  // "يؤثر إيجابيًا", "بشكل سلبي"
  new RegExp(`${START}[\\u0621-\\u064a]*(?:وثر|ؤثر|رتبط|سهم|ساهم|شكل|صوره|نحو)[\\u0621-\\u064a]*(?:\\s+${WORD}){0,8}?\\s+${SIGN_AR}${END}`),
  new RegExp(`${START}(?:ايجابا|سلبا|طرديا|عكسيا|ايجابيا|سلبيا)${END}`),
  // "أعلى من", but not "أقل من 0.05" or "أكثر من متغير".
  new RegExp(`${START}[وف]?(?:اعلي|اقل|اكبر|اكثر|افضل|احسن|اسوا|اقوي|اضعف|اسرع|ابطا)(?:\\s+${WORD}){0,6}?\\s+(?:من|مقارنه|عن)\\s+(?![\\d\\u0660-\\u0669.(٪%]|متغير|عامل|بعد${END}|مستوي)`),
  new RegExp(`${START}[ول]?لصالح${END}`),
  new RegExp(`${START}كلما${END}`),
  // "يزيد", "تنخفض", "يحسّن"
  new RegExp(`${START}[وس]?[يت](?:زيد|زداد|قلل|قل|نخفض|خفض|رفع|رتفع|حسن|تحسن|عزز|ضعف|قوي|نمي|تفوق)${END}`),
  // "في تحسين", "إلى خفض"
  new RegExp(`${START}(?:في|الي|علي)\\s+(?:تحسين|زياده|رفع|خفض|تخفيض|تقليل|تعزيز|تنميه|الحد)\\s+(?!الموارد)`),
];

const LINK_EN = "(?:effects?|impacts?|influences?|relationships?|relations?|associations?|correlations?|links?|roles?|contributions?)";
const MORE_EN = "(?:higher|lower|greater|less|more|better|worse|larger|smaller|stronger|weaker|fewer|faster|slower)";
const ENGLISH = [
  new RegExp(`\\b(?:positive|negative|inverse|beneficial|harmful|favou?rable)\\b(?:[\\s,]+(?:and|or|but|statistically|significant|strong|moderate|weak|direct|indirect|linear|causal|negative|positive))*[\\s,]+${LINK_EN}\\b`, "i"),
  new RegExp(`\\b${LINK_EN}\\b[^.;]{0,60}\\b(?:is|are|be)\\s+(?:significantly\\s+)?(?:positive|negative|inverse)\\b`, "i"),
  /\b(?:positively|negatively|inversely)\b/i,
  new RegExp(`\\b${MORE_EN}\\b[^.;]{0,80}?\\bthan\\b(?!\\s+(?:[\\d.]|one\\b|two\\b))`, "i"),
  new RegExp(`\\bthe\\s+${MORE_EN}\\b.*\\bthe\\s+${MORE_EN}\\b`, "i"),
  /\bin favou?r of\b/i,
  /\b(?:outperforms?|exceeds?|surpass(?:es)?)\b/i,
  /\b(?:increases?|decreases?|reduces?|improves?|enhances?|raises|lowers|boosts?|weakens?|strengthens?)\s+(?!in\b|of\b)/i,
];

export function statesDirection(text: string): boolean {
  const ar = plain(text);
  return ARABIC.some((r) => r.test(ar)) || ENGLISH.some((r) => r.test(text));
}

/** The words that say a sign themselves: "a positive relationship". The others only say that there is a direction. */
const SIGNED_AR = 4;
const SIGNED_EN = 3;
const UP = /(?:ايجاب[يا]|طردي|موجب)|\b(?:positive|positively)\b/i;
const DOWN = /(?:سلب[يا]|عكسي|سالب)|\b(?:negative|negatively|inverse|inversely)\b/i;
/** With these, "a positive effect" may be a good one and still go down. */
const FEWER = /خفض|تقليل|انخفاض|الحد من|\b(?:reduc|decreas|lower|less)/i;

/**
 * The sign that a hypothesis gives to its relationship. Null where the words name none, name both, or say more than a sign:
 * "a positive effect on reducing anxiety" and "the more positive thinking, the less anxiety" are for the person to read.
 */
export function statedSign(text: string): 1 | -1 | null {
  const ar = plain(text);
  const said = ARABIC.slice(0, SIGNED_AR).some((r) => r.test(ar)) || ENGLISH.slice(0, SIGNED_EN).some((r) => r.test(text));
  const more = ARABIC.slice(SIGNED_AR).some((r) => r.test(ar)) || ENGLISH.slice(SIGNED_EN).some((r) => r.test(text));
  const [up, down] = [UP.test(ar), DOWN.test(ar)];
  return !said || more || FEWER.test(ar) || up === down ? null : up ? 1 : -1;
}
