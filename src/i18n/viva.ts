import type { Doubt } from "../views/textEvidence";
import { KINDS, type Topic, type VivaEye, type VivaKind, type VivaQuestion } from "../views/viva";

/** Texts of the page that prepares the person for a committee. */
const en = {
  open: "Prepare for the viva",
  title: "Viva room",
  subtitle: "Questions that a committee may ask about your own results. Answer in your own words first, then look at the numbers behind it.",
  back: "Back to Thesis",
  empty: "Your output list has no analysis yet. The questions are made from saved results only.",
  fromAll: "The questions are about all your saved results. When you link results to hypotheses in the results chapter, the questions follow your hypotheses.",
  fromChapter: "The questions follow the results in your results chapter.",
  topics: { study: "The study", questionnaire: "The questionnaire", method: "The methods", hypothesis: "The hypotheses", limits: "The limits" } satisfies Record<Topic, string>,
  kinds: {
    defect: ["Critical defect", "The saved result itself says that it is no evidence. Settle this before the defence."],
    unsupported: ["Unsupported statement", "Your thesis says more here than the saved result shows."],
    limitation: ["Limitation", "The saved result shows this limit. Name it, and say how far it reaches."],
    unassessed: ["Not assessed", "The saved results do not settle this, so the app does not judge it."],
    question: ["Question", "Something to be ready for. It does not say that anything is wrong."],
  } satisfies Record<VivaKind, [name: string, means: string]>,
  again: "A question on one of your hypotheses is about the same fault, and it is counted there.",
  doubts: {
    rows: "These numbers are no evidence for or against a hypothesis, because the test does not suit the way the answers were collected.",
    impossible: "These numbers are no evidence for or against a hypothesis, because the model came to an impossible solution.",
    both: "These numbers are no evidence for or against a hypothesis, because the test does not suit the way the answers were collected, and because the model came to an impossible solution.",
    part: "Some of what this result says is no evidence: it compares places, and the test counts people. The result marks which.",
    unsettled: "These numbers settle nothing: they are no evidence for a hypothesis and none against it. The result itself names the reason.",
    unsettled_part: "Some of what this result says is not settled: it is no evidence for a hypothesis and none against it. The result itself names which part, and the reason.",
  },
  asks: "Asked about",
  eyes: { statistics: "the statistics", method: "the method", reviewer: "the claims, as a reviewer reads them", repeat: "whether the work can be repeated" } satisfies Record<VivaEye, string>,
  rules: "The kinds come from fixed rules on your saved results. They do not judge the whole thesis, and a committee may see more.",
  place: (n: number, all: number) => `Question ${n} of ${all}`,
  readyCount: (n: number, all: number) => `Ready: ${n} of ${all}`,
  answer: "Your answer",
  answerHint: "Write it as you would say it to the committee.",
  show: "Show the numbers and what to cover",
  hide: "Hide them",
  evidence: "The numbers behind it",
  numbers: "The numbers in the result",
  noEvidence: "No saved number answers this one.",
  cover: "What a good answer covers",
  see: "See the result",
  ready: "I am ready for this question",
  previous: "Previous",
  next: "Next",
  random: "A random question",
  time: "Time for each answer",
  times: ["No limit", "1 minute", "2 minutes", "3 minutes"],
  start: "Start the time",
  stop: "Stop",
  left: "Time left",
  over: "The time is over. Finish your sentence.",
  all: "All questions",
  isReady: "ready",
  outline: "the questions",
  only: "Question only",
  save: "Save in Word",
  saving: "Saving...",
  sheet: "Preparation for the viva",
  toWrite: "[Your answer goes here]",
};

const ar: typeof en = {
  open: "استعد للمناقشة",
  title: "غرفة المناقشة",
  subtitle: "أسئلة قد تسألها اللجنة عن نتائجك أنت. أجب بكلامك أولًا، ثم انظر إلى الأرقام التي تدعم إجابتك.",
  back: "ارجع إلى الرسالة",
  empty: "ليس في قائمة المخرجات تحليل بعد. الأسئلة تُبنى من النتائج المحفوظة فقط.",
  fromAll: "الأسئلة عن كل نتائجك المحفوظة. وعندما تربط النتائج بفروضك في فصل النتائج، تصبح الأسئلة عن فروضك.",
  fromChapter: "الأسئلة عن النتائج الموجودة في فصل النتائج.",
  topics: { study: "الدراسة", questionnaire: "الاستبيان", method: "الأساليب", hypothesis: "الفروض", limits: "الحدود" },
  kinds: {
    defect: ["خلل جوهري", "النتيجة المحفوظة نفسها تقول إنها ليست دليلًا. عالج هذا قبل المناقشة."],
    unsupported: ["عبارة بلا سند كافٍ", "رسالتك تقول هنا أكثر مما تُظهره النتيجة المحفوظة."],
    limitation: ["قيد", "النتيجة المحفوظة تُظهر هذا القيد. اذكره، واذكر إلى أي مدى يؤثر."],
    unassessed: ["لم يُقيَّم", "النتائج المحفوظة لا تحسم هذا، لذلك لا يحكم البرنامج عليه."],
    question: ["سؤال", "للاستعداد فقط، ولا يعني أن هناك خطأ."],
  },
  again: "سؤال عن أحد فروضك يتناول الخلل نفسه، وهو محسوب هناك.",
  doubts: {
    rows: "هذه الأرقام ليست دليلًا مع فرض أو ضده، لأن الاختبار لا يناسب طريقة جمع الإجابات.",
    impossible: "هذه الأرقام ليست دليلًا مع فرض أو ضده، لأن النموذج انتهى إلى حل مستحيل.",
    both: "هذه الأرقام ليست دليلًا مع فرض أو ضده، لأن الاختبار لا يناسب طريقة جمع الإجابات، ولأن النموذج انتهى إلى حل مستحيل.",
    part: "بعض ما تقوله هذه النتيجة ليس دليلًا، لأنه يقارن أماكن بينما يحسب الاختبار الأشخاص. والنتيجة توضح أي جزء.",
    unsettled: "هذه الأرقام لا تحسم شيئًا، فهي ليست دليلًا مع فرض ولا ضده. والنتيجة نفسها تذكر السبب.",
    unsettled_part: "بعض ما تقوله هذه النتيجة لم يُحسم، فهو ليس دليلًا مع فرض ولا ضده. والنتيجة نفسها تذكر أي جزء، والسبب.",
  },
  asks: "السؤال عن",
  eyes: { statistics: "الإحصاء", method: "المنهج", reviewer: "ما تقوله الرسالة، كما يقرؤه المحكّم", repeat: "إمكانية تكرار العمل" },
  rules: "هذه الأنواع تأتي من قواعد ثابتة تُطبق على نتائجك المحفوظة. وهي لا تحكم على الرسالة كلها، وقد ترى اللجنة غير ذلك.",
  place: (n, all) => `السؤال ${n} من ${all}`,
  readyCount: (n, all) => `جاهز: ${n} من ${all}`,
  answer: "إجابتك",
  answerHint: "اكتبها كما ستقولها أمام اللجنة.",
  show: "اعرض الأرقام وما ينبغي ذكره",
  hide: "أخفها",
  evidence: "الأرقام التي تدعم الإجابة",
  numbers: "الأرقام في النتيجة",
  noEvidence: "لا يوجد رقم محفوظ يجيب عن هذا السؤال.",
  cover: "ما تشمله الإجابة الجيدة",
  see: "شاهد النتيجة",
  ready: "أنا جاهز لهذا السؤال",
  previous: "السابق",
  next: "التالي",
  random: "سؤال عشوائي",
  time: "وقت كل إجابة",
  times: ["بلا وقت محدد", "دقيقة", "دقيقتان", "3 دقائق"],
  start: "ابدأ الوقت",
  stop: "أوقفه",
  left: "الوقت الباقي",
  over: "انتهى الوقت. أكمل جملتك.",
  all: "كل الأسئلة",
  isReady: "جاهز",
  outline: "الأسئلة",
  only: "السؤال فقط",
  save: "احفظها في Word",
  saving: "جارٍ الحفظ...",
  sheet: "الاستعداد للمناقشة",
  toWrite: "[اكتب إجابتك هنا]",
};

export const vivaText = { en, ar };

/** How many questions there are of each kind that points to something, the gravest first. Empty when none does. */
export const kindsIn = (questions: VivaQuestion[], locale: "ar" | "en"): string =>
  KINDS.filter((k) => k !== "question")
    .flatMap((k) => {
      const n = questions.filter((q) => q.kind === k && !q.again).length;
      return n > 0 ? [`${vivaText[locale].kinds[k][0]}: ${n}`] : [];
    })
    .join(locale === "ar" ? "، " : ", ");

/** Said above numbers that are no evidence. */
export const doubtText = (doubt: Doubt, locale: "ar" | "en"): string => vivaText[locale].doubts[doubt];
