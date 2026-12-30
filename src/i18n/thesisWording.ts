import type { About, RemarkState } from "../views/thesisWording";
import type { PartKind } from "../views/thesisSentences";
import type { Doubt, Verdict } from "../views/thesisVerdicts";
import type { Claim } from "../views/numberClaims";
import type { Link } from "../views/wideClaims";
import { nameOfTest, noEvidence } from "../views/findings";
import { documentText } from "./chapter";
import { methodName } from "./plannedMethods";

/** Texts of the part of "Check the numbers in my thesis" that compares its sentences with the saved results. */

const en = {
  title: "What the text says",
  hint: "The app looks for six things that it can compare with your results: decisions about the hypotheses, the size of the sample, the names of the tests, sentences that say one thing causes another, sentences that give a result for everybody, and the numbers of your tests in a sentence, such as r, t, F, B, β, p, R², averages and Cronbach’s alpha. A number counts as fitting only when your results have it for the variables that the app recognises in the sentence. It does not understand every way of writing, so read these sentences yourself as well. While this file is open, the viva room asks about the sentences that say more than the study shows.",
  read: (parts: string) => `Parts that were read: ${parts}. Introductions, earlier studies and references are left out.`,
  parts: { abstract: "abstract", method: "method", results: "results", discussion: "discussion", conclusion: "conclusion" } as Record<PartKind, string>,
  noParts: "The text was not checked, because no heading such as Abstract, Method or Results was found. Give the headings a heading style in Word, save the file, then read it again.",
  noText: "The tables were read, but the text could not be read.",
  noHypotheses: "Your results chapter in the app has no hypotheses yet, so the decisions in the text were not checked.",
  states: { differs: "Does not fit your results", old: "Calculated before a change", wide: "Says more than the study shows", withheld: "Right number, but no evidence", missing: "No result for it", unknown: "Could not be checked", match: "Fits" } as Record<RemarkState | "match", string>,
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
  wasSo: "It was so before the data, your decisions about them or the rules of the calculation changed.",
  sample: (said: number, now: string) => `The text gives a sample of ${said}. Your results are based on ${now}.`,
  sampleOld: (said: number, now: string) => `${said} was the number before the data or your decisions about them changed. Your results are now based on ${now}.`,
  other: (name: string, instead: string) => `The text names this test: ${name}. Your saved result used another one: ${instead}.`,
  noTest: (name: string) => `The text names this: ${name}. No saved result in the app uses it.`,
  cause: (names: string) =>
    ({
      relation: `The result shows only a relationship between ${names}. It does not show that one causes the other.`,
      model: `The result shows how ${names} go together. Which of them changes the other is an assumption of the model, and not something that it finds out.`,
      groups: `The result shows a difference between groups (${names}). It shows a cause only when chance decided who came into which group, and the app did not find that in the method.`,
    }) as Record<Link, string>,
  causeTodo: "Write “is related to”, or say that it is only possible.",
  /** After what the person said of chance. `formed`: the groups that chance formed. */
  causeSaid: (names: string, formed: string | null) =>
    `The result shows a difference between groups (${names}). You said in “Prepare the questionnaire” that ${formed ? `chance formed only the groups of ${formed}` : "chance did not decide who came into which group"}, so the result does not show what causes this difference.`,
  causeSay: "If chance did decide it, say so at the top of “Prepare the questionnaire”. If you said it there already, calculate this result again.",
  causeNotFound: (names: string) =>
    ({
      relation: `The result does not give enough evidence that ${names} go together, so it cannot show that one causes the other.`,
      model: `The result does not give enough evidence that ${names} go together, so it cannot show that one causes the other.`,
      groups: `The result does not give enough evidence of a difference between the groups (${names}), so it cannot show what causes one.`,
    }) as Record<Link, string>,
  causeNotFoundTodo: "Write what the test found.",
  causeOfMany: (names: string) => `The result looks at several columns together and has no test of ${names} alone. Which of them changes the other is an assumption, and not something that it finds out.`,
  causeOfManyTodo: "Write what the result says about them, or say that it is only possible.",
  causeUnclear: (names: string) => `The method speaks of an experiment, but the app did not find in it that chance decided who came into which group. If it did, this sentence about ${names} can stay, and the method should say so. If not, the result does not show a cause.`,
  causeSayWhich: "Say which it was at the top of “Prepare the questionnaire”. If you said it there already, calculate this result again.",
  everyone: (n: number | null) => `Your results come from ${n === null ? "a sample" : `${n} people`}. They speak for others only when chance drew the sample from all those the sentence names.`,
  everyoneTodo: "Write whom your sample stands for.",
  number: (said: string, now: string) => `The text gives ${said}. The same test in your results gives: ${now}.`,
  claim: (c: Claim) => ({ significant: "this is significant", not: "this is not significant", positive: "this goes in the positive direction", negative: "this goes in the negative direction", higher: "the first average is higher", lower: "the first average is lower" })[c],
  claimed: (said: string, claim: string, now: string) => `The number is right (${said}), but the text says that ${claim}. Your results give: ${now}.`,
  numberOld: (said: string, now: string) => `${said} came from before a change. The result is now: ${now}.`,
  numberAgain: (said: string) => `${said} was calculated before the data, your decisions about them or the rules of the calculation changed. Run its analysis again.`,
  numberElsewhere: (said: string, owner: string, names: string) => `Your results have ${said} for ${owner}, and not for ${names}.`,
  numberHere: (names: string, now: string) => `For ${names} your results give: ${now}.`,
  numberOpen: (said: string, owner: string) => `Your results have ${said} for ${owner}. The sentence does not say clearly that it means this.`,
  numberWhole: (said: string, owner: string) => `Your results have ${said} for all factors of the model of ${owner} together. The sentence does not say clearly that it means this.`,
  numberUnclear: (said: string) => `The app cannot tell which of your results this belongs to: ${said}.`,
  /** `about`: columns that make a part of the result no evidence; empty when it is the whole. */
  tablesWithheld: (tables: string[], why: string, about: string[]) =>
    `These tables hold right numbers of a result that is ${about.length > 0 ? "in part " : ""}${why}: ${tables.map((x) => `“${x}”`).join(", ")}.${about.length > 0 ? ` That goes for what it says of ${about.map((x) => `“${x}”`).join(", ")}, and for every test that takes it in.` : ""} The thesis has to say so. If it says so already, there is nothing left to do.`,
  /** Right numbers of a sound result that come from an impossible solution beside it. */
  tablesOfPart: (tables: string[], part: "measures" | "errors") =>
    `These tables hold right numbers that are no evidence, because ${part === "measures" ? "the measurement model alone, the same axes without the arrows," : "the step that also holds the errors of the items equal"} came to an impossible solution: ${tables.map((x) => `“${x}”`).join(", ")}. The other numbers of the result do not come from it. The thesis has to say so of ${part === "measures" ? "the measurement model" : "this step"}. If it says so already, there is nothing left to do.`,
  /** Right numbers of a relationship that the result itself leaves open. */
  tablesUnsettled: (tables: string[]) =>
    `These tables hold right numbers of a relationship that is not settled: ${tables.map((x) => `“${x}”`).join(", ")}. The result itself names the reason, for example that one person alone decides it. So they are no evidence for a hypothesis and none against it, and the thesis has to say so. If it says so already, there is nothing left to do.`,
  admitted: (text: string, why: string) => `Your text seems to say itself that this result is ${why}: “${text}” Its numbers count as fitting. Check that the sentence is about this result, and not about an earlier model.`,
  sourceWithheld: (why: string) => `Here it is ${why}.`,
  withheld: (said: string, why: string) => `Your results have ${said}, but it is ${why}. Say so beside the number.`,
  where: (n: number) => `Where the numbers that fit come from (${n})`,
  whereHint: "For each number that fits: the saved result that has it, and its place there. When a result has the same number in more than one place, all of them are listed.",
  columns: { sentence: "Sentence", number: "Number in the text", result: "Saved result", place: "Table, row and column", saved: "In the result" },
  noCell: "The result has this number. The app cannot tell which cell of its tables is meant.",
  counted: (n: number) => `n = ${n}`,
  save: "Save this check in Word",
  saving: "Saving...",
  file: "The text of the thesis beside its results",
  reviewColumns: { sentence: "Sentence", state: "What was found", why: "Why" },
  noSource: (said: string) => `No saved result gives ${said}. It may come from another program or from a result that is not in the list.`,
  doubt: {
    number: "The app cannot tell which hypothesis this is. It knows the number of a hypothesis only when the file writes the number and the text of the hypothesis together, as in your results chapter in the app.",
    part: "This is about a part of a hypothesis, such as H1a. The app keeps no such parts.",
    words: "The words can be read in more than one way.",
  } as Record<Doubt, string>,
};

const ar: typeof en = {
  title: "ما يقوله النص",
  hint: "يبحث البرنامج عن ستة أشياء يستطيع مقارنتها بنتائجك: القرارات على الفرضيات، وحجم العينة، وأسماء الاختبارات، والجمل التي تجعل شيئًا سببًا لآخر، والجمل التي تعمم النتيجة على الجميع، وأرقام اختباراتك داخل الجمل مثل ر وت وف وB وβ وp وR² والمتوسطات ومعامل ألفا. ولا يُعد الرقم موافقًا إلا إذا كان في نتائجك للمتغيرات التي يتعرف عليها البرنامج في الجملة. ولا يفهم البرنامج كل طرق الكتابة، فاقرأ هذه الجمل بنفسك أيضًا. وما دام هذا الملف مفتوحًا، تسألك غرفة المناقشة عن الجمل التي تقول أكثر مما تُظهره الدراسة.",
  read: (parts) => `الأجزاء التي قرأناها: ${parts}. ولا نفحص المقدمات والدراسات السابقة والمراجع.`,
  parts: { abstract: "الملخص", method: "المنهج", results: "النتائج", discussion: "المناقشة", conclusion: "الخاتمة" },
  noParts: "لم نفحص النص، لأننا لم نجد عنوانًا مثل الملخص أو المنهج أو النتائج. اجعل العناوين بنمط عنوان في Word، واحفظ الملف، ثم اقرأه من جديد.",
  noText: "قرأنا الجداول، لكن تعذرت قراءة النص.",
  noHypotheses: "لا توجد فرضيات في فصل النتائج داخل البرنامج بعد، ولذلك لم نفحص القرارات المكتوبة في النص.",
  states: { differs: "لا يوافق نتائجك", old: "محسوب قبل تغيير لاحق", wide: "أكثر مما تُظهره الدراسة", withheld: "رقم صحيح لكنه ليس دليلًا", missing: "لا توجد له نتيجة", unknown: "تعذّر فحصه", match: "موافق" },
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
  wasSo: "كان هذا صحيحًا قبل أن تتغيّر البيانات أو قراراتك فيها أو قواعد الحساب.",
  sample: (said, now) => `يذكر النص عينة من ${said}. أما نتائجك فمحسوبة على ${now}.`,
  sampleOld: (said, now) => `كان العدد ${said} قبل أن تتغيّر البيانات أو قراراتك فيها. ونتائجك الآن محسوبة على ${now}.`,
  other: (name, instead) => `يذكر النص هذا الاختبار: ${name}. لكن نتيجتك المحفوظة استخدمت اختبارًا آخر: ${instead}.`,
  noTest: (name) => `يذكر النص: ${name}. ولا توجد نتيجة محفوظة في البرنامج تستخدمه.`,
  cause: (names) => ({
    relation: `النتيجة تُظهر علاقة فقط بين ${names}، ولا تُظهر أن أحدهما سبب للآخر.`,
    model: `النتيجة تُظهر أن ${names} يتغيران معًا. أما أيهما يغيّر الآخر فهو افتراض في النموذج، وليس شيئًا يكتشفه.`,
    groups: `النتيجة تُظهر فرقًا بين مجموعات (${names}). ولا تدل على السبب إلا إذا كان توزيع الأشخاص على المجموعات عشوائيًا، ولم نجد ذلك في المنهج.`,
  }),
  causeTodo: "اكتب «يرتبط بـ»، أو وضّح أن السبب احتمال فقط.",
  causeSaid: (names, formed) =>
    `النتيجة تُظهر فرقًا بين مجموعات (${names}). وذكرت في «جهّز الاستبيان» أن ${formed ? `التوزيع العشوائي كان على مجموعات ${formed} فقط` : "التوزيع على المجموعات لم يكن عشوائيًا"}، ولذلك لا تدل النتيجة على سبب هذا الفرق.`,
  causeSay: "إذا كان التوزيع عشوائيًا، فاذكر ذلك في أول «جهّز الاستبيان». وإذا كنت قد ذكرته هناك، فأعد حساب هذه النتيجة.",
  causeNotFound: (names) => ({
    relation: `لا تعطي النتيجة أدلة كافية على أن ${names} يتغيران معًا، ولذلك لا تُظهر أن أحدهما سبب للآخر.`,
    model: `لا تعطي النتيجة أدلة كافية على أن ${names} يتغيران معًا، ولذلك لا تُظهر أن أحدهما سبب للآخر.`,
    groups: `لا تعطي النتيجة أدلة كافية على فرق بين المجموعات (${names})، ولذلك لا تُظهر سببًا له.`,
  }),
  causeNotFoundTodo: "اكتب ما وجده الاختبار.",
  causeOfMany: (names) => `تنظر النتيجة إلى عدة أعمدة معًا، وليس فيها اختبار لـ ${names} وحدهما. أما أيهما يغيّر الآخر فهو افتراض، وليس شيئًا تكتشفه.`,
  causeOfManyTodo: "اكتب ما تقوله النتيجة عنهما، أو وضّح أن السبب احتمال فقط.",
  causeUnclear: (names) => `يتحدث المنهج عن تجربة، لكننا لم نجد فيه أن توزيع الأشخاص على المجموعات كان عشوائيًا. إذا كان كذلك فيمكن أن تبقى هذه الجملة عن ${names}، ويحسن ذكر ذلك في المنهج. وإلا فالنتيجة لا تدل على السبب.`,
  causeSayWhich: "حدد أيهما كان في أول «جهّز الاستبيان». وإذا كنت قد حددته هناك، فأعد حساب هذه النتيجة.",
  everyone: (n) => `نتائجك مأخوذة من عينة${n === null ? "" : ` عددها ${n}`}. ولا تنطبق على غيرهم إلا إذا اختيرت العينة عشوائيًا من كل من تذكرهم الجملة.`,
  everyoneTodo: "اكتب من الذين تمثلهم عينتك.",
  number: (said, now) => `يذكر النص ${said}. والاختبار نفسه في نتائجك يعطي: ${now}.`,
  claim: (c) => ({ significant: "النتيجة دالة إحصائيا", not: "النتيجة غير دالة إحصائيا", positive: "الاتجاه موجب", negative: "الاتجاه سالب", higher: "المتوسط الأول أعلى", lower: "المتوسط الأول أقل" })[c],
  claimed: (said, claim, now) => `الرقم صحيح (${said})، لكن النص يقول إن ${claim}. ونتائجك تعطي: ${now}.`,
  numberOld: (said, now) => `${said} محسوب قبل تغيير لاحق. والنتيجة الآن: ${now}.`,
  numberAgain: (said) => `${said} محسوب قبل أن تتغيّر البيانات أو قراراتك فيها أو قواعد الحساب. شغّل تحليله من جديد.`,
  numberElsewhere: (said, owner, names) => `${said} في نتائجك خاص بـ${owner}، وليس بـ${names}.`,
  numberHere: (names, now) => `وتعطي نتائجك لـ${names}: ${now}.`,
  numberOpen: (said, owner) => `${said} في نتائجك خاص بـ${owner}. والجملة لا توضح أنها تقصد ذلك.`,
  numberWhole: (said, owner) => `${said} في نتائجك خاص بكل العوامل معًا في نموذج ${owner}. والجملة لا توضح أنها تقصد ذلك.`,
  numberUnclear: (said) => `لا يستطيع البرنامج أن يعرف إلى أي نتيجة من نتائجك يعود: ${said}.`,
  tablesWithheld: (tables, why, about) =>
    `في هذه الجداول أرقام صحيحة، لكن نتيجتها ${about.length > 0 ? "في جزء منها " : ""}${why}: ${tables.map((x) => `«${x}»`).join("، ")}.${about.length > 0 ? ` ويخص ذلك ما تقوله عن ${about.map((x) => `«${x}»`).join(" و")}، وكل اختبار يدخل فيه.` : ""} يجب أن تذكر الرسالة ذلك. وإن كانت تذكره بالفعل فلا يلزم شيء آخر.`,
  tablesOfPart: (tables, part) =>
    `في هذه الجداول أرقام صحيحة لكنها ليست دليلًا، لأن ${part === "measures" ? "نموذج القياس وحده، أي نفس المحاور بدون الأسهم، انتهى" : "خطوة تثبيت تساوي أخطاء الفقرات انتهت"} إلى حل مستحيل: ${tables.map((x) => `«${x}»`).join("، ")}. باقي أرقام النتيجة ليس محسوبًا من هذا الحل. يجب أن تذكر الرسالة ذلك عن ${part === "measures" ? "نموذج القياس" : "هذه الخطوة"}. وإن كانت تذكره بالفعل فلا يلزم شيء آخر.`,
  tablesUnsettled: (tables) =>
    `في هذه الجداول أرقام صحيحة عن علاقة لم تُحسم: ${tables.map((x) => `«${x}»`).join("، ")}. والنتيجة نفسها تذكر السبب، مثل أن يحسمها شخص واحد وحده. فهي ليست دليلًا مع فرض ولا ضده، ويجب أن تذكر الرسالة ذلك. وإن كانت تذكره بالفعل فلا يلزم شيء آخر.`,
  admitted: (text, why) => `يبدو أن نص رسالتك يذكر بنفسه أن هذه النتيجة ${why}: «${text}» لذلك تُحسب أرقامها موافقة. تأكد أن الجملة عن هذه النتيجة، وليست عن نموذج سابق.`,
  sourceWithheld: (why) => `الأرقام هنا ${why}.`,
  withheld: (said, why) => `${said} موجود في نتائجك، لكن نتيجته ${why}. اذكر ذلك بجانب الرقم.`,
  where: (n) => `من أين جاءت الأرقام الموافقة (${n})`,
  whereHint: "لكل رقم موافق: النتيجة المحفوظة التي تحتوي عليه، ومكانه فيها. وإذا كان الرقم نفسه في أكثر من مكان في النتيجة، ذكرناها كلها.",
  columns: { sentence: "الجملة", number: "الرقم في النص", result: "النتيجة المحفوظة", place: "الجدول والصف والعمود", saved: "في النتيجة" },
  noCell: "هذا الرقم موجود في النتيجة. لكن لا يستطيع البرنامج أن يحدد أي خلية من جداولها هي المقصودة.",
  counted: (n) => `ن = ${n}`,
  save: "احفظ هذا الفحص في Word",
  saving: "جارٍ الحفظ...",
  file: "نص الرسالة ونتائجها",
  reviewColumns: { sentence: "الجملة", state: "ما وجدناه", why: "السبب" },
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
  if (about.kind === "withheld") return t.withheld(ltr(about.said), noEvidence(about.why, locale));
  if (about.kind === "cause") {
    const names = quotedNames(about.names, locale);
    if (about.clear === false) return `${t.causeNotFound(names)[about.link]} ${t.causeNotFoundTodo}`;
    if (state === "unknown") return [t.causeUnclear(names), ...(about.reached ? [t.causeSayWhich] : [])].join(" ");
    if (about.link !== "groups") return about.clear === null ? `${t.causeOfMany(names)} ${t.causeOfManyTodo}` : `${t.cause(names)[about.link]} ${t.causeTodo}`;
    const { chance } = about;
    if (chance) return `${t.causeSaid(names, chance.groups && quotedNames(chance.groups, locale))} ${t.causeTodo}`;
    return [t.cause(names).groups, ...(about.reached ? [t.causeSay] : []), t.causeTodo].join(" ");
  }
  if (about.kind === "everyone") return `${t.everyone(about.people)} ${t.everyoneTodo}`;
  if (about.kind === "number") {
    const said = ltr(about.said);
    if (about.claim && about.now) return t.claimed(said, t.claim(about.claim), ltr(about.now));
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
