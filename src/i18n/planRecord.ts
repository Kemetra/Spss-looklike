import type { AiWriter } from "../ai";
import type { AnalysisKind } from "../types/dataAnalysis";
import type { Changed } from "../views/decisions";
import { DEFAULT_SEED } from "../views/chosenSettings";
import type { DraftWriter } from "../views/outputs";
import type { Difference, LockedPlan, Setting } from "../views/planRecord";
import { aiText } from "./ai";
import { documentText } from "./chapter";
import { dataAnalysisText } from "./dataAnalysis";
import { detailsText } from "./details";
import { quoted, shortList } from "./mends";
import { moreText } from "./more";
import { ratersText } from "./raters";

/** A difference at the beginning of a line or a sentence. */
export const upper = (text: string) => text.replace(/^[a-z]/, (c) => c.toUpperCase());

/** Texts for the locked plan of the analyses, and for what a result is beside it. */
const en = {
  open: "Analysis plan",
  openHint: "What was approved and when, and what differs from it",
  title: "The plan and its results",
  close: "Close",
  show: "Open the plan",
  state: {
    planned: "As planned",
    late: "Planned after other tests",
    changed: "Not as planned",
    exploratory: "Exploratory",
    outside: "Not in the plan",
    before: "Before the plan",
    unknown: "Plan without a known time",
    broken: "The plan was changed outside the app",
  },
  about: {
    planned: (when: string) => `Approved ${when}, before any test of these data was in the list.`,
    late: (when: string) => `Approved ${when}, when tests of these data were in the list already. So the plan does not show that this test was chosen before a look at the results.`,
    changed: (when: string) => `What differs from the plan of ${when}:`,
    approved: (when: string) => `You approved this change ${when}.`,
    again: (when: string) => `You approved a change of the data ${when}. That did not choose this analysis.`,
    exploratory: "No plan of the thesis that was approved in the app has this analysis. That is allowed. If your research plan does not have it either, say in your thesis that it is exploratory: what it finds is an idea for a new study, not a test of a hypothesis.",
    outside: "A plan in the app cannot hold this kind of analysis yet, so this says nothing about your research plan. If your research plan does not have it, say in your thesis that it is exploratory.",
    before: "It was calculated before the plan was approved, so the plan does not show that it was chosen before a look at the results.",
    unknown: "This thesis has a plan from an older version of the app, which kept it only as a note that can be changed at any time. So the app does not know when that plan was approved, or whether this analysis was in it.",
  },
  approvedAt: (when: string) => `Approved ${when}`,
  hint: "Each plan was locked before its first analysis ran. Nothing in it can be changed here, and every result is compared with it.",
  hypothesis: (n: number) => `Hypothesis ${n}`,
  asked: "What was asked for:",
  who: {
    app: "The app proposed the analyses, and a person approved them.",
    template: "The questions and the analyses come from a ready plan of the app. A person could change them, and approved them.",
    ai: (writer: string) => `The assistant proposed the analyses (${writer}), and a person approved them.`,
    change: "A person asked for this change and approved it.",
  },
  /** `near`: tests of another file with the same questions. */
  seen: (n: number, near = 0) => `${n === 0 ? "No test of these data was in the list then." : `Tests of these data that were in the list already: ${n}.`}${near > 0 ? ` Tests of another file with the same questions: ${near}. If it holds the same people, their results were known.` : ""}`,
  sample: "This plan is for the made-up answers of the app.",
  noResult: "No result for it in the list",
  noTest: "It describes or checks the data, so it is not held against the plan.",
  again: "It was in the list already, and is calculated again because the data changed.",
  question: "It was asked of the assistant without hypotheses, so it is no plan of the thesis. Its results are compared with the plan of the hypotheses.",
  others: "Results that are in no locked plan of the thesis",
  print: "Fingerprint (SHA-256)",
  isSame: "The plan is the same as when it was locked.",
  isOther: "This plan was changed outside the app after it was locked. Its time and its analyses prove nothing any more.",
  unreadable: "This plan cannot be read here. It may come from a newer version of the app. It stays in your file.",
  exact: "The exact text of the plan",
  exactHint: "The fingerprint is the SHA-256 of this text, letter by letter.",
  copyPrint: "Copy the fingerprint",
  copyText: "Copy the text",
  limits: "The time comes from the clock of this computer. To be able to prove it later, send the fingerprint to your supervisor on the day of the plan: the date of that message is the proof.",
  oldPlan: "This file has a plan from an older version of the app, which kept it only as a note. When it was approved is not known for certain. Plans that you approve from now on are locked with their time.",
  draft: {
    by: (writer: string, when: string) => `Written by ${writer}, ${when}.`,
    edited: "The researcher changed its words afterwards.",
    unknown: "Which service and model wrote it is not known, because an older version of the app did not keep that.",
  },
  claudeApp: "the Claude app",
  assistantApp: "an assistant app on this computer",
  callsItself: (name: string) => `an assistant app that calls itself “${name}”`,
  /** For the thesis, so nothing here speaks to the person. */
  chapter: {
    locked: (when: string, near = 0) => `The analyses were fixed in a plan on ${when}, before any test of ${near > 0 ? `this data file. Tests of another file with the same questions had been run by then (${near}).` : "these data."}`,
    late: (when: string) => `This analysis was approved on ${when}, after other tests of the same data.`,
    changed: (when: string, what: string) => `This analysis differs from the plan of ${when}. ${upper(what)}.`,
    exploratory: (when: string) => `This analysis was not in the plan of ${when}, so its result is exploratory.`,
    outside: (when: string) => `This analysis is not in the plan of ${when}.`,
    before: (when: string) => `This analysis was run before the plan of ${when} was approved.`,
  },
  /** The same in a file that holds one result, or several without the chapter. */
  file: {
    planned: (when: string, near = 0) => `This analysis was approved in a plan on ${when}, before any test of ${near > 0 ? `this data file. Tests of another file with the same questions had been run by then (${near}).` : "these data."}`,
    approved: (when: string) => `The change was approved on ${when}.`,
    /** Without a plan of the hypotheses. */
    exploratory: "This analysis is in no plan that was approved in the app.",
    before: "This analysis was run before the plan was approved.",
    unknown: "The plan of this study was kept only as a note, so it is not known when it was approved, or whether it has this analysis.",
    broken: "A plan of this study was changed outside the app after it was locked, so a comparison with the plans proves nothing about this result.",
  },
  and: "; ",
};

const ar: typeof en = {
  open: "خطة التحليل",
  openHint: "ما اعتمدته ومتى، وما اختلف عنه",
  title: "الخطة ونتائجها",
  close: "إغلاق",
  show: "افتح الخطة",
  state: {
    planned: "كما في الخطة",
    late: "في خطة بعد اختبارات أخرى",
    changed: "مختلف عن الخطة",
    exploratory: "استكشافي",
    outside: "ليس في الخطة",
    before: "قبل الخطة",
    unknown: "خطة بلا وقت معروف",
    broken: "الخطة تغيّرت من خارج البرنامج",
  },
  about: {
    planned: (when) => `اعتُمد ${when}، قبل وجود أي اختبار لهذه البيانات في القائمة.`,
    late: (when) => `اعتُمد ${when}، وكانت في القائمة اختبارات لهذه البيانات. لذلك لا تثبت الخطة أن هذا الاختبار اختير قبل رؤية النتائج.`,
    changed: (when) => `ما اختلف عن الخطة المعتمدة ${when}:`,
    approved: (when) => `اعتمدت هذا التغيير ${when}.`,
    again: (when) => `اعتمدت تغييرًا في البيانات ${when}، ولم يكن في ذلك اختيار لهذا التحليل.`,
    exploratory: "هذا التحليل ليس في أي خطة للرسالة اعتمدتها في البرنامج، وهذا مسموح. وإن لم يكن في خطة بحثك أيضًا، فاذكر في رسالتك أنه استكشافي: ما يظهر فيه فكرة لدراسة جديدة، وليس اختبارًا لفرضية.",
    outside: "خطة البرنامج لا تتسع بعدُ لهذا النوع من التحليل، فلا يقول هذا شيئًا عن خطة بحثك. وإن لم يكن في خطة بحثك، فاذكر في رسالتك أنه استكشافي.",
    before: "حُسب قبل اعتماد الخطة، لذلك لا تثبت الخطة أنه اختير قبل رؤية النتائج.",
    unknown: "في هذه الرسالة خطة من نسخة أقدم من البرنامج كانت تحفظها ملاحظة فقط، ويمكن تغييرها في أي وقت. لذلك لا يعرف البرنامج متى اعتُمدت، ولا هل كان هذا التحليل فيها.",
  },
  approvedAt: (when) => `اعتُمدت ${when}`,
  hint: "كل خطة أُقفلت قبل تشغيل أول تحليل فيها. لا يمكن تغيير شيء فيها هنا، وكل نتيجة تُقارن بها.",
  hypothesis: (n) => `الفرضية ${n}`,
  asked: "المطلوب كان:",
  who: {
    app: "اقترح البرنامج التحليلات، واعتمدها شخص.",
    template: "الأسئلة والتحليلات من خطة جاهزة في البرنامج. وكان يمكن تغييرها، واعتمدها شخص.",
    ai: (writer) => `اقترح المساعد التحليلات (${writer})، واعتمدها شخص.`,
    change: "طلب شخص هذا التغيير واعتمده.",
  },
  seen: (n, near = 0) => `${n === 0 ? "لم يكن في القائمة وقتها أي اختبار لهذه البيانات." : `اختبارات لهذه البيانات كانت في القائمة وقتها: ${n}.`}${near > 0 ? ` واختبارات لملف آخر بالأسئلة نفسها: ${near}. فإن كان لنفس الأشخاص فنتائجهم كانت معروفة.` : ""}`,
  sample: "هذه الخطة لإجابات المثال المصنوعة في البرنامج.",
  noResult: "لا توجد له نتيجة في القائمة",
  noTest: "يصف البيانات أو يفحصها، لذلك لا يُقارن بالخطة.",
  again: "كان في القائمة من قبل، ويُحسب من جديد لأن البيانات تغيّرت.",
  question: "طُلب هذا من المساعد دون فرضيات، فليس خطة للرسالة. لذلك تُقارن نتائجه بخطة الفرضيات.",
  others: "نتائج ليست في أي خطة مقفلة للرسالة",
  print: "البصمة (SHA-256)",
  isSame: "الخطة كما كانت وقت إقفالها.",
  isOther: "تغيّرت هذه الخطة من خارج البرنامج بعد إقفالها، فلم يعد وقتها ولا تحليلاتها دليلًا على شيء.",
  unreadable: "لا يمكن قراءة هذه الخطة هنا. ربما جاءت من نسخة أحدث من البرنامج. وهي باقية في ملفك.",
  exact: "نص الخطة بالحرف",
  exactHint: "البصمة هي SHA-256 لهذا النص حرفًا بحرف.",
  copyPrint: "انسخ البصمة",
  copyText: "انسخ النص",
  limits: "الوقت من ساعة هذا الجهاز. لتستطيع إثباته فيما بعد، أرسل البصمة إلى مشرفك يوم اعتماد الخطة: تاريخ رسالتك هو الدليل.",
  oldPlan: "في هذا الملف خطة من نسخة أقدم من البرنامج كانت تحفظها ملاحظة فقط. لا يُعرف وقت اعتمادها على وجه اليقين. وكل خطة تعتمدها من الآن تُقفل مع وقتها.",
  draft: {
    by: (writer, when) => `كتبها ${writer}، ${when}.`,
    edited: "ثم غيّر الباحث كلماتها.",
    unknown: "لا يُعرف أي خدمة أو نموذج كتبها، لأن نسخة أقدم من البرنامج لم تكن تحفظ ذلك.",
  },
  claudeApp: "تطبيق Claude",
  assistantApp: "برنامج مساعد على هذا الجهاز",
  callsItself: (name) => `برنامج مساعد يسمي نفسه “${name}”`,
  chapter: {
    locked: (when, near = 0) => `حُددت التحليلات في خطة بتاريخ ${when}، قبل أي اختبار ${near > 0 ? `لهذا الملف. وكانت قد أُجريت قبلها اختبارات لملف آخر بالأسئلة نفسها (${near}).` : "لهذه البيانات."}`,
    late: (when) => `اعتُمد هذا التحليل بتاريخ ${when}، بعد اختبارات أخرى على البيانات نفسها.`,
    changed: (when, what) => `يختلف هذا التحليل عن الخطة المعتمدة بتاريخ ${when}. ${what}.`,
    exploratory: (when) => `لم يكن هذا التحليل في الخطة المعتمدة بتاريخ ${when}، لذلك تُعد نتيجته استكشافية.`,
    outside: (when) => `هذا التحليل ليس في الخطة المعتمدة بتاريخ ${when}.`,
    before: (when) => `أُجري هذا التحليل قبل اعتماد خطة التحليلات بتاريخ ${when}.`,
  },
  file: {
    planned: (when, near = 0) => `اعتُمد هذا التحليل في خطة بتاريخ ${when}، قبل أي اختبار ${near > 0 ? `لهذا الملف. وكانت قد أُجريت قبلها اختبارات لملف آخر بالأسئلة نفسها (${near}).` : "لهذه البيانات."}`,
    approved: (when) => `واعتُمد هذا التغيير بتاريخ ${when}.`,
    exploratory: "هذا التحليل ليس في أي خطة اعتُمدت في البرنامج.",
    before: "أُجري هذا التحليل قبل اعتماد الخطة.",
    unknown: "حُفظت خطة هذه الدراسة ملاحظة فقط، فلا يُعرف متى اعتُمدت، ولا هل فيها هذا التحليل.",
    broken: "تغيّرت إحدى خطط هذه الدراسة من خارج البرنامج بعد إقفالها، فلا تثبت المقارنة بالخطط شيئًا عن هذه النتيجة.",
  },
  and: "؛ ",
};
export const planRecordText = { en, ar };

type Locale = "ar" | "en";
const place = (locale: Locale) => (locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB");
/** The day and the hour, as they read after "Approved". */
export const sayWhen = (at: string, locale: Locale) => new Date(at).toLocaleString(place(locale), { dateStyle: "medium", timeStyle: "short" });
export const sayDay = (at: string, locale: Locale) => new Date(at).toLocaleDateString(place(locale), { dateStyle: "long" });

/** "ChatGPT (OpenAI), gpt-6.3-astra" */
export function sayWriter({ service, model }: Pick<AiWriter, "service" | "model">, locale: Locale): string {
  const words = planRecordText[locale];
  // "claude_app" stands in older work, when only Claude could come this way.
  if (service === "claude_app" || service === "assistant_app") return model ? words.callsItself(`\u2068${model}\u2069`) : service === "claude_app" ? words.claudeApp : words.assistantApp;
  const name = (aiText[locale].services[service] ?? service);
  return model ? `${name}${locale === "ar" ? "، " : ", "}\u2066${model}\u2069` : name;
}

/** Who wrote a draft, and when. */
export function sayDraft(by: DraftWriter, locale: Locale): string {
  const t = planRecordText[locale].draft;
  return `${t.by(sayWriter(by, locale), sayWhen(by.at, locale))}${by.edited ? ` ${t.edited}` : ""}`;
}

export const sayProposer = ({ by, from, template }: Pick<LockedPlan, "by" | "from" | "template">, locale: Locale): string => {
  const { who } = planRecordText[locale];
  return by ? who.ai(sayWriter(by, locale)) : from === "change" ? who.change : template ? who.template : who.app;
};

export const kindName = (kind: AnalysisKind, locale: Locale): string => (dataAnalysisText[locale].kinds as Partial<Record<AnalysisKind, readonly [string, string]>>)[kind]?.[0] ?? kind;

type SayValue = (value: unknown) => string;
/** The name of each choice, and how its values read. An absent value is the usual one. Without a way to say them, only that they differ is told. */
function settingsIn(locale: Locale): Record<Setting, readonly [name: string, say?: SayValue]> {
  const L = (inEnglish: string, inArabic: string) => (locale === "ar" ? inArabic : inEnglish);
  const [d, a, m, r] = [detailsText[locale], dataAnalysisText[locale], moreText[locale], ratersText[locale]];
  const yes: SayValue = (v) => (v ? L("yes", "نعم") : L("no", "لا"));
  const number = (usual: string): SayValue => (v) => (typeof v === "number" ? `\u200e${v.toLocaleString("en-US", { maximumFractionDigits: 6 })}\u200e` : usual);
  const texts: SayValue = (v) => (Array.isArray(v) && v.length > 0 ? shortList(v.map((x) => (typeof x === "number" ? String(x) : quoted(String(x), locale))), locale) : L("none", "لا شيء"));
  const none = L("none", "لا يوجد");
  return {
    method: [L("Kind of correlation", "نوع الارتباط"), (v) => (v === "spearman" ? a.spearman : v === "kendall" ? a.kendall : a.pearson)],
    completeRows: [L("Only people who answered every column", "من أجاب عن كل الأعمدة فقط"), yes],
    byPlace: [L("Errors that take each place as one piece (CR2)", "أخطاء معيارية تعتبر كل مكان قطعة واحدة (CR2)"), yes],
    robust: [L("Robust standard errors (HC3)", "الأخطاء المعيارية المتينة (HC3)"), yes],
    ranks: [L("What is compared", "ما يُقارن"), (v) => (v ? a.ranks : a.averages)],
    scheffe: [L("Scheffé's comparisons", "مقارنات شيفيه"), yes],
    paired: [L("The same question, asked twice", "نفس السؤال مرتين لنفس الأشخاص"), yes],
    matters: [L("Smallest difference that matters", "أصغر فرق له أهمية"), number(none)],
    event: [L("The answer whose chances are asked about", "الإجابة التي يُحسب احتمالها")],
    categories: [L("Which columns hold codes of categories", "الأعمدة التي أرقامها رموز لفئات")],
    missingCodes: [L("Which numbers mean no answer", "الأرقام التي تعني بلا إجابة")],
    theories: [L("What the theories claim", "ما تقوله النظريات")],
    "factoring.count": [L("Number of axes to find", "عدد المحاور المطلوبة"), number(L("found by the app", "يحدده البرنامج"))],
    "factoring.rule": [L("How the number of axes is found", "طريقة تحديد عدد المحاور"), (v) => (v === "eigenvalue" ? L("eigenvalue above 1", "جذر كامن أكبر من 1") : L("parallel analysis", "التحليل الموازي"))],
    "factoring.extraction": [L("Extraction", "طريقة الاستخلاص"), (v) => (v === "components" ? L("principal components", "المكونات الأساسية") : L("principal axis", "المحاور الأساسية"))],
    "factoring.rotation": [L("Rotation", "التدوير"), (v) => (v && v !== "none" ? `\u2066${String(v).replace(/^./, (c) => c.toUpperCase())}\u2069` : none)],
    "details.samples": [d.samples, number("\u200e5,000\u200e")],
    "details.levels": [d.levels, (v) => (v === 3 ? d.levels3 : v === 5 ? d.levels5 : v === 7 ? d.levels7 : v === 0 ? d.levelsNone : d.levelsAuto)],
    "details.aroundMean": [d.probe.replace(/[?؟]$/, ""), (v) => (v ? d.aroundMean : d.percentiles)],
    "details.contrasts": [L("Routes compared with each other", "مقارنة المسارات ببعضها"), yes],
    "details.shape": [L("The shape of the answers", "شكل توزيع الإجابات"), yes],
    "details.level": [d.level, (v) => `\u200e${typeof v === "number" ? v : 95}%\u200e`],
    "details.corrected": [d.kindOfInterval, (v) => (v ? d.corrected : d.percentile)],
    "details.seed": [d.seed, (v) => String(v ?? DEFAULT_SEED)],
    "details.oneSided": [d.sides, (v) => (v ? d.oneSided : d.twoSided)],
    "details.factorScheme": [d.scheme, (v) => (v ? d.factorScheme : d.pathScheme)],
    "details.fillMeans": [d.gaps, (v) => (v ? d.fillMeans : d.leaveOut)],
    "details.ordered": [d.answers, (v) => (v ? d.asOrder : d.asNumbers)],
    "details.everyone": [d.gaps, (v) => (v ? d.everyone : d.leaveOut)],
    "rating.task": [r.task.replace(/[?؟]$/, ""), (v) => (r.tasks as Record<string, readonly string[]>)[String(v)]?.[0] ?? none],
    "rating.accepted": [L("Answers that approve an item", "الإجابات التي تعني قبول الفقرة"), texts],
    "more.task": [L("Kind of question", "نوع السؤال"), (v) => m.tasks[String(v)]?.[0] ?? none],
    "more.number": [L("The number that you wrote", "الرقم الذي كتبته"), number(none)],
    "more.day": [L("The day on which late answers begin", "اليوم الذي يبدأ منه التأخر"), (v) => (typeof v === "string" ? `\u200e${v}\u200e` : none)],
    "more.steps": [L("The step of each factor", "خطوة كل عامل"), texts],
    "more.accepted": [L("The answers that count", "الإجابات المحسوبة"), texts],
    "more.order": [L("The order of the answers", "ترتيب الإجابات")],
    "more.shares": [L("The percentages of the population, or how many were asked", "نسب المجتمع، أو عدد من وصلهم الاستبيان")],
    "more.right": [L("The right answers", "الإجابات الصحيحة")],
    "more.sets": [L("Who belongs to each set", "من ينتمي إلى كل مجموعة")],
    "more.expected": [L("The factors that should help", "العوامل المتوقع أن تساعد")],
    "more.cut": [L("How often a combination must lead to the result", "النسبة المطلوبة ليؤدي التركيب إلى النتيجة"), number(L("the usual one", "المعتادة"))],
    "more.least": [L("Fewest people for a combination", "أقل عدد أشخاص للتركيب"), number(L("the usual one", "المعتاد"))],
    "further.split": [L("Factors inside and between places", "العوامل داخل الأماكن وبينها"), yes],
    "further.times": [L("When each one was measured", "وقت كل قياس"), texts],
    "further.count": [L("How many groups", "عدد المجموعات"), number(L("as many as fit best", "العدد الأنسب"))],
  };
}

/** One choice with its value: «Rotation: Varimax»; null when its value has no words. */
export function saySetting(setting: Setting, value: unknown, locale: Locale): string | null {
  const [name, say] = settingsIn(locale)[setting] ?? [];
  return name && say ? `${name}: ${say(value)}` : null;
}

/** One way in which an analysis is not the one of its plan, as a part of a sentence. `called`: what the page calls a column. `isRun`: it is held against an earlier run of the study, and not against a plan. */
export function sayDifference(d: Difference, locale: Locale, called: (name: string) => string = (name) => name, isRun = false): string {
  const L = (inEnglish: string, inArabic: string) => (locale === "ar" ? inArabic : inEnglish);
  const both = (was: string, is: string) => (isRun ? L(`${was} before, ${is} now`, `من قبل ${was}، والآن ${is}`) : L(`${was} in the plan, ${is} here`, `في الخطة ${was}، وهنا ${is}`));
  const list = (names: string[]) => shortList(names.map((n) => quoted(called(n), locale)), locale);
  switch (d.what) {
    case "analysis": {
      const [was, is] = [quoted(kindName(d.planned, locale), locale), quoted(kindName(d.done, locale), locale)];
      return `${L("another analysis", "تحليل آخر")}: ${both(was, is)}`;
    }
    case "columns":
      return [d.added.length > 0 && L(`added: ${list(d.added)}`, `أُضيف: ${list(d.added)}`), d.gone.length > 0 && L(`left out: ${list(d.gone)}`, `تُرك: ${list(d.gone)}`)].filter(Boolean).join(L("; ", "؛ "));
    case "model": return L("the places of the columns in the analysis", "أماكن الأعمدة داخل التحليل");
    case "setting": {
      const [name, say] = settingsIn(locale)[d.setting] ?? [d.setting];
      const [was, is] = say ? [say(d.planned), say(d.done)] : ["", ""];
      return was === is ? name : `${name}: ${both(was, is)}`;
    }
    case "group": return L(`only those who answered ${quoted(d.text, locale)} in ${list([d.name])}`, `فقط من أجاب ${quoted(d.text, locale)} في ${list([d.name])}`);
    case "without": return d.count > 0 ? L(`people left out of this analysis alone: ${d.count}`, `أشخاص استُبعدوا من هذا التحليل وحده: ${d.count}`) : isRun ? L("people are in it that were left out before", "فيه أشخاص كانوا مستبعدين من قبل") : L("people are in it that the plan left out", "فيه أشخاص تستبعدهم الخطة");
    case "prepared": {
      const words = documentText(locale, true);
      const names = new Map<Changed["what"], string[]>();
      for (const { what, name } of d.changed) names.set(what === "axis_gone" ? "axis" : what, [...(names.get(what === "axis_gone" ? "axis" : what) ?? []), name]);
      return [...names].map(([what, all]) => words.laterWhat(what, list(all))).join(L("; ", "؛ "));
    }
    case "answers":
      return d.planned === null || d.planned === d.done ? L("the answers in the data file", "الإجابات في ملف البيانات") : L(`the answers in the data file: ${d.planned} rows in the plan, ${d.done} here`, `الإجابات في ملف البيانات: عدد الصفوف في الخطة ${d.planned}، وهنا ${d.done}`);
  }
}
