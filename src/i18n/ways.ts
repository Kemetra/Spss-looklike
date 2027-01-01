import type { Setting } from "../views/planRecord";
import { dataAnalysisText } from "./dataAnalysis";
import { saySetting } from "./planRecord";

type Locale = "ar" | "en";

export const waysText = {
  en: {
    /** `named`: each way in a few words, in the order in which they were calculated. */
    said: (count: number, named: string[]) =>
      `${named.length > 0 ? `Calculated in ${count === 2 ? "two" : count} ways: ${named.join(", then ")}.` : `Calculated ${count === 2 ? "twice" : `${count} times`}, each time with other choices.`} Say so in your thesis.`,
    show: "Show the earlier result",
    /** The heading over an earlier result that answered the same question with another choice. `date`: when it was calculated, where the choices have no short words. */
    beside: (then: string, now: string, date: string) => (then && now ? `The result with ${then}, beside the one with ${now}` : `The result of ${date} with other choices, beside the one now`),
    /** Above the draft that stood with the earlier numbers. */
    draft: "The draft that stood with the earlier numbers",
  },
  ar: {
    said: (count: number, named: string[]) => {
      const ways = count === 2 ? "بطريقتين" : count <= 10 ? `بعدد ${count} طرق` : `بعدد ${count} طريقة`;
      return `حُسبت هذه النتيجة ${named.length > 0 ? `${ways}: ${named.join("، ثم ")}.` : `${ways}، باختيارات مختلفة في كل مرة.`} اذكر ذلك في رسالتك.`;
    },
    show: "اعرض النتيجة السابقة",
    beside: (then: string, now: string, date: string) => (then && now ? `النتيجة السابقة (${then}) بجانب النتيجة الآن (${now})` : `نتيجة ${date} باختيارات أخرى، بجانب النتيجة الآن`),
    draft: "المسودة التي كانت مع الأرقام السابقة",
  },
} as const;

/** Choices that are codes, or too long for a name. */
const UNNAMED: readonly Setting[] = ["categories", "missingCodes", "theories", "event"];

/** One choice as it stands behind the title of a result; null when it has no short words. */
export function settingLabel(setting: Setting, value: unknown, locale: Locale): string | null {
  const L = (inEnglish: string, inArabic: string) => (locale === "ar" ? inArabic : inEnglish);
  const t = dataAnalysisText[locale];
  switch (setting) {
    case "ranks": return value ? L("ranks", t.ranks) : L("means", t.averages);
    case "method": return value === "spearman" ? L("Spearman", "سبيرمان") : value === "kendall" ? L("Kendall", "كندال") : L("Pearson", "بيرسون");
    case "robust": return value ? L("HC3 standard errors", "أخطاء معيارية متينة \u200eHC3\u200e") : L("ordinary standard errors", "أخطاء معيارية عادية");
    case "byPlace": return value ? L("CR2 standard errors", "أخطاء معيارية \u200eCR2\u200e") : L("ordinary standard errors", "أخطاء معيارية عادية");
    case "completeRows": return value ? L("complete rows only", "من أجاب عن كل الأعمدة") : L("all available answers", "كل الإجابات المتاحة");
    case "scheffe": return value ? L("with Scheffé", "مع شيفيه") : L("without Scheffé", "بدون شيفيه");
    case "details.level": return L(`${typeof value === "number" ? value : 95}% confidence`, `ثقة \u200e${typeof value === "number" ? value : 95}%\u200e`);
    default: return UNNAMED.includes(setting) ? null : saySetting(setting, value, locale);
  }
}

export const sayLabel = (parts: string[], locale: Locale) => parts.join(locale === "ar" ? "، " : ", ");
