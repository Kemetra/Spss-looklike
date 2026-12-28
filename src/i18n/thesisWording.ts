import type { About, RemarkState } from "../views/thesisWording";
import type { PartKind } from "../views/thesisSentences";
import type { Doubt, Verdict } from "../views/thesisVerdicts";
import { nameOfTest } from "../views/findings";
import { documentText } from "./chapter";
import { methodName } from "./plannedMethods";

/** Texts of the part of "Check the numbers in my thesis" that compares its sentences with the saved results. */

const en = {
  title: "What the text says",
  hint: "The app looks for five things that it can compare with your results: decisions about the hypotheses, the size of the sample, the names of the tests, words of cause where the result is only a relationship, and the numbers of your tests in a sentence, such as r, t, F, B, β, p, R², averages and Cronbach’s alpha. A number counts as fitting only when your results have it for the variables that the app recognises in the sentence. It does not understand every way of writing, so read these sentences yourself as well.",
  read: (parts: string) => `Parts that were read: ${parts}. Introductions, earlier studies and references are left out.`,
  parts: { abstract: "abstract", method: "method", results: "results", discussion: "discussion", conclusion: "conclusion" } as Record<PartKind, string>,
  noParts: "The text was not checked, because no heading such as Abstract, Method or Results was found. Give the headings a heading style in Word, save the file, then read it again.",
  noText: "The tables were read, but the text could not be read.",
  noHypotheses: "Your results chapter in the app has no hypotheses yet, so the decisions in the text were not checked.",
  states: { differs: "Does not fit your results", old: "The data has changed since", missing: "No result for it", unknown: "Could not be checked", match: "Fits" } as Record<RemarkState | "match", string>,
  nothing: "No sentence was found that goes against a saved result. This does not mean that every sentence is right: only clear statements are checked.",
  toReview: "Sentences to review",
  unread: (n: number) => `Sentences that could not be checked (${n})`,
  result: "Result",
  and: " and ",
  comma: ", ",
  people: (n: string) => `${n} people`,
  range: (from: number, to: number) => `${from} to ${to}`,
  /** `feminine`: the Arabic word for a hypothesis is الفرضية, and not الفرض. */
  verdict: (v: Verdict, _feminine: boolean) => ({ yes: "supported", partly: "supported in part", no: "not supported" })[v],
  decision: (name: string, said: string, now: string) => `The text says that ${name} is ${said}. Your result says: ${now}.`,
  every: (said: string, those: string) => `The text says that all hypotheses are ${said}. Your results say something else about: ${those}.`,
  untested: (name: string) => `The text gives a decision, but no saved result in the app decides ${name}.`,
  wasSo: "It was so before the data changed.",
  sample: (said: number, now: string) => `The text gives a sample of ${said}. Your results are based on ${now}.`,
  sampleOld: (said: number, now: string) => `${said} was the number before the data changed. Your results are now based on ${now}.`,
  other: (name: string, instead: string) => `The text names this test: ${name}. Your saved result used another one: ${instead}.`,
  noTest: (name: string) => `The text names this: ${name}. No saved result in the app uses it.`,
  cause: (names: string) => `The result shows only a relationship between ${names}. It does not show that one causes the other.`,
  causeTodo: "Write “is related to”, or say that it is only possible.",
  number: (said: string, now: string) => `The text gives ${said}. The same test in your results gives: ${now}.`,
  numberOld: (said: string, now: string) => `${said} came from the data before it changed. The result is now: ${now}.`,
  numberAgain: (said: string) => `${said} came from data that has changed. Run its analysis again.`,
  numberElsewhere: (said: string, owner: string, names: string) => `Your results have ${said} for ${owner}, and not for ${names}.`,
  numberHere: (names: string, now: string) => `For ${names} your results give: ${now}.`,
  numberOpen: (said: string, owner: string) => `Your results have ${said} for ${owner}. The sentence does not say clearly that it means this.`,
  numberWhole: (said: string, owner: string) => `Your results have ${said} for all factors of the model of ${owner} together. The sentence does not say clearly that it means this.`,
  numberUnclear: (said: string) => `The app cannot tell which of your results this belongs to: ${said}.`,
  noSource: (said: string) => `No saved result gives ${said}. It may come from another program or from a result that is not in the list.`,
  doubt: {
    number: "The app cannot tell which hypothesis this is. It knows the number of a hypothesis only when the file writes the number and the text of the hypothesis together, as in your results chapter in the app.",
    part: "This is about a part of a hypothesis, such as H1a. The app keeps no such parts.",
    words: "The words can be read in more than one way.",
  } as Record<Doubt, string>,
};

const ar: typeof en = {
  title: "ما يقوله النص",
  hint: "يبحث البرنامج عن خمسة أشياء يستطيع مقارنتها بنتائجك: القرارات على الفرضيات، وحجم العينة، وأسماء الاختبارات، وكلمات السبب حيث النتيجة علاقة فقط، وأرقام اختباراتك داخل الجمل مثل ر وت وف وB وβ وp وR² والمتوسطات ومعامل ألفا. ولا يُعد الرقم موافقًا إلا إذا كان في نتائجك للمتغيرات التي يتعرف عليها البرنامج في الجملة. ولا يفهم البرنامج كل طرق الكتابة، فاقرأ هذه الجمل بنفسك أيضًا.",
  read: (parts) => `الأجزاء التي قرأناها: ${parts}. ولا نفحص المقدمات والدراسات السابقة والمراجع.`,
  parts: { abstract: "الملخص", method: "المنهج", results: "النتائج", discussion: "المناقشة", conclusion: "الخاتمة" },
  noParts: "لم نفحص النص، لأننا لم نجد عنوانًا مثل الملخص أو المنهج أو النتائج. اجعل العناوين بنمط عنوان في Word، واحفظ الملف، ثم اقرأه من جديد.",
  noText: "قرأنا الجداول، لكن تعذرت قراءة النص.",
  noHypotheses: "لا توجد فرضيات في فصل النتائج داخل البرنامج بعد، ولذلك لم نفحص القرارات المكتوبة في النص.",
  states: { differs: "لا يوافق نتائجك", old: "تغيّرت البيانات بعده", missing: "لا توجد له نتيجة", unknown: "تعذّر فحصه", match: "موافق" },
  nothing: "لم نجد جملة تخالف نتيجة محفوظة. وهذا لا يعني أن كل الجمل صحيحة، فنحن نفحص العبارات الواضحة فقط.",
  toReview: "جمل تحتاج مراجعة",
  unread: (n) => `جمل تعذّر فحصها (${n})`,
  result: "النتيجة",
  and: " و",
  comma: "، ",
  people: (n) => `${n} فردًا`,
  range: (from, to) => `${from} إلى ${to}`,
  verdict: (v, feminine) => ({ yes: "مدعوم", partly: "مدعوم", no: "غير مدعوم" })[v] + (feminine ? "ة" : "") + (v === "partly" ? " جزئيًا" : ""),
  decision: (name, said, now) => `يقول النص: ${name} ${said}. وتقول نتيجتك: ${now}.`,
  every: (said, those) => `يقول النص: كل الفرضيات ${said}. لكن نتائجك تقول غير ذلك عن: ${those}.`,
  untested: (name) => `يذكر النص قرارًا، لكن لا توجد نتيجة محفوظة في البرنامج تحسم ${name}.`,
  wasSo: "كان هذا صحيحًا قبل تغيّر البيانات.",
  sample: (said, now) => `يذكر النص عينة من ${said}. أما نتائجك فمحسوبة على ${now}.`,
  sampleOld: (said, now) => `كان العدد ${said} قبل تغيّر البيانات. ونتائجك الآن محسوبة على ${now}.`,
  other: (name, instead) => `يذكر النص هذا الاختبار: ${name}. لكن نتيجتك المحفوظة استخدمت اختبارًا آخر: ${instead}.`,
  noTest: (name) => `يذكر النص: ${name}. ولا توجد نتيجة محفوظة في البرنامج تستخدمه.`,
  cause: (names) => `النتيجة تُظهر علاقة فقط بين ${names}، ولا تُظهر أن أحدهما سبب للآخر.`,
  causeTodo: "اكتب «يرتبط بـ»، أو وضّح أن السبب احتمال فقط.",
  number: (said, now) => `يذكر النص ${said}. والاختبار نفسه في نتائجك يعطي: ${now}.`,
  numberOld: (said, now) => `${said} من البيانات قبل أن تتغيّر. والنتيجة الآن: ${now}.`,
  numberAgain: (said) => `${said} من بيانات تغيّرت بعد ذلك. شغّل تحليله من جديد.`,
  numberElsewhere: (said, owner, names) => `${said} في نتائجك خاص بـ${owner}، وليس بـ${names}.`,
  numberHere: (names, now) => `وتعطي نتائجك لـ${names}: ${now}.`,
  numberOpen: (said, owner) => `${said} في نتائجك خاص بـ${owner}. والجملة لا توضح أنها تقصد ذلك.`,
  numberWhole: (said, owner) => `${said} في نتائجك خاص بكل العوامل معًا في نموذج ${owner}. والجملة لا توضح أنها تقصد ذلك.`,
  numberUnclear: (said) => `لا يستطيع البرنامج أن يعرف إلى أي نتيجة من نتائجك يعود: ${said}.`,
  noSource: (said) => `لا توجد نتيجة محفوظة تعطي ${said}. قد تكون من برنامج آخر أو من نتيجة غير موجودة في القائمة.`,
  doubt: {
    number: "لا يستطيع البرنامج أن يعرف أي فرضية هذه. فهو يعرف رقم الفرضية فقط عندما يكتب الملف رقمها ونصها معًا، كما في فصل النتائج داخل البرنامج.",
    part: "هذه عن جزء من فرضية، مثل الفرضية الفرعية الأولى. والبرنامج لا يحفظ أجزاء الفرضيات.",
    words: "يمكن فهم الكلام بأكثر من معنى.",
  },
};
export const wordingText = { en, ar };

const ltr = (text: string) => `\u2066${text}\u2069`;
export const quotedNames = (names: string[], locale: "ar" | "en") => {
  const all = names.map((n) => (locale === "ar" ? `«${n}»` : `“${n}”`));
  return [...(all.length > 2 ? [all.slice(0, -1).join(locale === "ar" ? "، " : ", ")] : all.slice(0, -1)), ...all.slice(-1)].join(wordingText[locale].and);
};

/** Why a sentence is on the list, and what the results say. `feminine`: whether the thesis says فرضية. */
export function reasonOf(state: RemarkState, about: About, feminine: boolean, locale: "ar" | "en"): string {
  const t = wordingText[locale];
  if (about.kind === "unread") return t.doubt[about.why];
  if (about.kind === "cause") return `${t.cause(quotedNames(about.names, locale))} ${t.causeTodo}`;
  if (about.kind === "number") {
    const said = ltr(about.said);
    if (state === "old") return about.now ? t.numberOld(said, ltr(about.now)) : t.numberAgain(said);
    const now = about.now && ltr(about.now);
    const here = now && about.here ? ` ${t.numberHere(quotedNames(about.here, locale), now)}` : "";
    if (state === "unknown") {
      if (!about.owner) return t.noSource(said) + here;
      if (about.owner.length === 0) return t.numberUnclear(said) + here;
      return (about.whole ? t.numberWhole : t.numberOpen)(said, quotedNames(about.owner, locale));
    }
    if (about.owner && about.names) return t.numberElsewhere(said, quotedNames(about.owner, locale), quotedNames(about.names, locale)) + here;
    return now ? t.number(said, now) : t.noSource(said);
  }
  if (about.kind === "people") {
    const [least, most] = [about.now[0], about.now[about.now.length - 1]];
    return (state === "old" ? t.sampleOld : t.sample)(about.said, t.people(least === most ? String(least) : t.range(least, most)));
  }
  if (about.kind === "test") {
    const name = methodName(about.method, locale);
    return about.instead.length > 0 ? t.other(name, about.instead.map((k) => nameOfTest(k, locale)).join(t.comma)) : t.noTest(name);
  }
  if (state === "missing") return t.untested(about.names.join(t.comma));
  const now = about.now.map((d) => documentText(locale, feminine).short(d));
  const said = t.verdict(about.said, feminine || about.all);
  const text = about.all ? t.every(said, about.names.map((n, i) => `${n} (${now[i]})`).join(t.comma)) : t.decision(about.names.join(t.comma), said, [...new Set(now)].join(t.comma));
  return state === "old" ? `${text} ${t.wasSo}` : text;
}
