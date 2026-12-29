import type { PlannedKind } from "../views/assistantPlan";
import { analyses, arabicCount, many, people } from "./thesisMap";

/** Texts of a request that changes a study which has results already. */

const persons = (n: number) => many(n, "person", "people");

const en = {
  top: "Ask or change",
  bar: "Ask about your results, ask for a change, or paste a comment of your supervisor",
  example: "Such as: leave out people with less than one year of experience, and add the differences by degree",
  examples: "Such as: why is the third hypothesis not supported? Or: leave out people with less than one year of experience",
  show: "Continue. Nothing is sent before you agree.",
  close: "Close",
  subtitle: "One request, and all that it touches is shown before anything is done.",
  yours: "Your request",
  supervisor: "Your supervisor's comment",
  chapterNeeds: "What your results chapter still needs",
  completes: "Descriptions of the study. They test no hypothesis.",
  noData: "Open your data file first. A request changes the results that come from it.",
  openData: "My data",
  words: {
    sent: (to: string) => `Sent to ${to}`,
    sentRequest: "The text of this request",
    sentStudy: (n: number) => `Your hypotheses and the names of their analyses (${n})`,
    sentColumns: (n: number) => `The names of the columns and the text of the questions (${n})`,
    stays: "Stays on your computer",
    staysAnswers: "All answers of the participants",
    staysNumbers: "The numbers of your results",
    staysMath: "The calculation, which R does",
    readAll: "Read the whole text that will be sent",
    send: "Send, and show what will change",
    byHand: "Choose the changes yourself, without sending anything",
    offTitle: "The smart assistant is off",
    offText: "Choose the changes yourself from lists. You see all that they touch before you agree, and nothing leaves your computer.",
    offButton: "Choose the changes",
  },
  title: "What will change?",
  empty: "Nothing yet. Add a change from the buttons below.",
  byAi: "The assistant read these changes from your request. Check them before you agree.",
  note: "A note from the assistant:",
  cannot: "No change was found for this part of your request:",
  dropped: (n: number) => `Suggestions of the assistant that do not fit your file, so we left them: ${n}.`,
  leaveOut: (n: number) => (n === 0 ? "Nobody in your data fits this" : `${persons(n)} will be left out`),
  leaveOutOpen: "Leave people out",
  bringBack: (column: string) => `Those who were left out by “${column}” come back`,
  peopleLine: (before: number, after: number) => `From ${before} people to ${after}. Your own file does not change.`,
  unknown: (words: string, column: string) => `The column “${column}” has no answer “${words}”. Tick the answers that are meant.`,
  answers: "Leave out everyone who answered",
  below: "Leave out everyone below",
  above: "Leave out everyone above",
  column: "Column",
  pick: "Choose...",
  join: (column: string, texts: string, to: string) => `In ${column}, ${texts} become one group: ${to}`,
  joinWays: (column: string, texts: string, to: string) => `In ${column}, ${texts} counts as ${to}`,
  joinOpen: "Put groups together",
  joinCount: (n: number) => `${persons(n)} will be in it. Your own file does not change.`,
  scale: (name: string) => `The items of the axis “${name}” change`,
  scaleOpen: "Axis",
  scaleKeep: "Tick the items that belong to this axis",
  adds: (names: string) => `Added: ${names}`,
  removes: (names: string) => `Taken out: ${names}`,
  newHypothesis: "New hypothesis",
  newQuestion: "New question",
  newText: "Its text in the chapter",
  other: "Another analysis for",
  there: "You have this analysis already. It will run once more.",
  again: (n: number) => (n === 1 ? "One analysis is calculated again" : `${n} analyses are calculated again`),
  groups: (name: string, before: number, after: number) => `The groups of “${name}” go from ${before} to ${after}`,
  left: (n: number) => `These results of the chapter come from other data (another file, a copy, or an older version), so they stay as they are: ${n}. Run them again yourself.`,
  chapter: "The numbers of the results chapter follow",
  chapterMore: "A hypothesis whose answer changes shows its earlier answer too.",
  edit: "Edit",
  done: "Done",
  drop: "Take out",
  add: "Add a change",
  addOut: "Leave people out",
  addTest: "Add an analysis",
  addJoin: "Put groups together",
  addScale: "Change the items of an axis",
  addBack: "Bring people back",
  editor: "The analysis to add",
  honesty: "For scientific honesty",
  honestyText: "This request came after the results were seen. The chapter will say so, with the reason.",
  honestyNew: "What is added now is called exploratory in the chapter, because it was not in your plan.",
  why: "The reason, as the chapter gives it",
  whyHint: "Such as: my supervisor finds that people with less than a year of experience do not represent the study",
  whyEmpty: "If you leave it empty, the chapter gets a line for you to complete.",
  kept: "The present results are kept, and you can go back to them.",
  approve: "I agree, make the changes",
  rewrite: "Edit the request",
  nothing: "Change nothing",
  looking: "Working out what it touches...",
  finishFirst: "Complete the changes above first.",
  runningTitle: "Making the changes",
  finished: "Done, and some parts did not work",
  finishedAll: "Done",
  running: "R is calculating...",
  next: "Its turn is coming",
  worked: "Done",
  failed: "It did not work, so the earlier numbers stay:",
  failedNew: "It did not work:",
  results: "See the results",
  last: {
    title: "Last change",
    described: (n: number) => (n === 1 ? "A description of the study was added." : `${n} descriptions of the study were added.`),
    people: (before: number, after: number) => `From ${before} people to ${after}.`,
    changed: (n: number, all: number) => (n === 0 ? (all === 1 ? "The answer to your hypothesis did not change." : "No hypothesis has another answer.") : n === 1 ? "One hypothesis has another answer now." : `${n} hypotheses have another answer now.`),
    back: "Go back to before this change",
    going: "Going back...",
    locked: "The app cannot be sure that the data file and its preparation are still as this change left them, so going back with one press is no longer possible.",
    was: (answer: string) => `Before: ${answer}`,
    later: "Added after the results were seen",
  },
  record: {
    title: "A change to the study",
    time: (when: string) => `Agreed to on ${when}.`,
    request: (text: string) => `The request: ${text}`,
    why: (text: string) => `The reason: ${text}`,
    seen: "The results had been seen before this change.",
    changes: "The changes:",
    people: (before: number, after: number) => `People in the analyses: ${before} before, ${after} after.`,
    backTitle: "A change was taken back",
    back: (when: string, request: string) => `On ${when} this change was taken back${request ? `: ${request}` : "."}`,
    backMore: "The results are again what they were before it.",
  },
  sentence: (kind: PlannedKind, outcome: string, group: string, variables: string[]): string => {
    const all = variables.join(" and ");
    switch (kind) {
      case "compare_groups":
        return `There are differences in ${outcome} by ${group}`;
      case "outcomes":
        return `${group} goes with differences in ${all}`;
      case "manova":
        return `There are differences in ${all} taken together by ${group}`;
      case "mixed_design":
        return `The change from one time to another (${variables.join(", ")}) differs by ${group}`;
      case "nested":
        return `There is a relationship between ${all} and ${outcome}, also when the differences between places (${group}) are taken into account`;
      case "factorial":
        return `There are differences in ${outcome} by ${[group, ...variables].join(" and ")}`;
      case "repeated":
        return `There are differences between ${all}`;
      case "association":
        return `There is a relationship between ${outcome} and ${group}`;
      case "correlation":
        return `There is a relationship between ${all}`;
      case "mediation":
        return `The relationship between ${group} and ${outcome} goes through ${all}`;
      case "moderation":
        return `The relationship between ${group} and ${outcome} differs with ${all}`;
      case "importance":
        return `${all} differ in how much they matter for ${outcome}`;
      case "regression":
      case "logistic":
        return `There is a relationship between ${all} and ${outcome}`;
      default:
        return all;
    }
  },
};

const ar: typeof en = {
  top: "اسأل أو اطلب",
  bar: "اسأل عن نتائجك، أو اطلب تعديلًا، أو الصق تعليق المشرف",
  example: "مثل: استبعد من خبرتهم أقل من سنة، وأضف الفروق حسب المؤهل",
  examples: "مثل: لماذا لم تُدعم الفرضية الثالثة؟ أو: استبعد من خبرتهم أقل من سنة",
  show: "تابع. لا يُرسل شيء قبل موافقتك.",
  close: "أغلق",
  subtitle: "طلب واحد، وكل ما يتأثر به يظهر قبل التنفيذ.",
  yours: "طلبك",
  supervisor: "تعليق المشرف",
  chapterNeeds: "ما ينقص فصل النتائج",
  completes: "أوصاف للدراسة، لا تختبر أي فرضية.",
  noData: "افتح ملف بياناتك أولًا، لأن الطلب يغيّر النتائج التي تأتي منه.",
  openData: "بياناتي",
  words: {
    sent: (to) => `يُرسل إلى ${to}`,
    sentRequest: "نص هذا الطلب",
    sentStudy: (n) => `نص فرضياتك وأسماء تحليلاتها (${n})`,
    sentColumns: (n) => `أسماء الأعمدة ونص الأسئلة (${n})`,
    stays: "يبقى على جهازك",
    staysAnswers: "إجابات الناس كلها",
    staysNumbers: "أرقام نتائجك",
    staysMath: "الحساب، ويقوم به برنامج R",
    readAll: "اقرأ النص الذي سيُرسل كاملًا",
    send: "أرسل واعرض ما سيتغير",
    byHand: "اختر التغييرات بنفسك بدون إرسال شيء",
    offTitle: "المساعد الذكي متوقف",
    offText: "اختر التغييرات بنفسك من القوائم. سترى كل ما يتأثر بها قبل أن توافق، ولا يخرج شيء من جهازك.",
    offButton: "اختر التغييرات",
  },
  title: "ما الذي سيتغير؟",
  empty: "لا شيء حتى الآن. أضف تغييرًا من الأزرار بالأسفل.",
  byAi: "قرأ المساعد هذه التغييرات من طلبك. راجعها قبل أن توافق.",
  note: "ملاحظة من المساعد:",
  cannot: "لم نجد تغييرًا لهذا الجزء من طلبك:",
  dropped: (n) => `اقتراحات من المساعد لا تناسب ملفك، فتركناها: ${n}.`,
  leaveOut: (n) => (n === 0 ? "لا ينطبق هذا على أحد في بياناتك" : `يُستبعد ${people(n)}`),
  leaveOutOpen: "استبعاد أشخاص",
  bringBack: (column) => `يعود من استُبعدوا حسب «${column}»`,
  peopleLine: (before, after) => `العدد من ${before} إلى ${after}. ملفك الأصلي لا يتغير.`,
  unknown: (words, column) => `ليس في عمود «${column}» إجابة «${words}». ضع علامة على الإجابات المقصودة.`,
  answers: "استبعد كل من أجاب",
  below: "استبعد من هم أقل من",
  above: "استبعد من هم أكثر من",
  column: "العمود",
  pick: "اختر...",
  join: (column, texts, to) => `في ${column} تصبح ${texts} فئة واحدة: ${to}`,
  joinWays: (column, texts, to) => `في ${column} تُحسب ${texts} مع ${to}`,
  joinOpen: "جمع فئات في فئة واحدة",
  joinCount: (n) => `سيكون فيها ${people(n)}. ملفك الأصلي لا يتغير.`,
  scale: (name) => `تتغير فقرات محور «${name}»`,
  scaleOpen: "المحور",
  scaleKeep: "ضع علامة على الفقرات التي تنتمي إلى هذا المحور",
  adds: (names) => `تُضاف: ${names}`,
  removes: (names) => `تُحذف: ${names}`,
  newHypothesis: "فرضية جديدة",
  newQuestion: "سؤال جديد",
  newText: "نصها في الفصل",
  other: "تحليل آخر للفرضية",
  there: "هذا التحليل موجود عندك، وسيُحسب مرة أخرى.",
  again: (n) => `يُعاد حساب ${n === 2 ? "تحليلين" : analyses(n)}`,
  groups: (name, before, after) => `مجموعات «${name}» تصبح ${after} بدلًا من ${before}`,
  left: (n) => `في الفصل نتائج من بيانات أخرى (ملف آخر أو نسخة ثانية أو إصدار أقدم)، وستبقى كما هي: ${n}. أعد تشغيلها بنفسك.`,
  chapter: "تتحدث أرقام فصل النتائج",
  chapterMore: "وإذا تغيّرت إجابة فرضية، تظهر إجابتها السابقة بجانبها.",
  edit: "عدّل",
  done: "تم",
  drop: "احذف من القائمة",
  add: "أضف تغييرًا",
  addOut: "استبعد أشخاصًا",
  addTest: "أضف تحليلًا",
  addJoin: "اجمع فئات في فئة واحدة",
  addScale: "غيّر فقرات محور",
  addBack: "أرجع من استُبعدوا",
  editor: "التحليل المطلوب إضافته",
  honesty: "للأمانة العلمية",
  honestyText: "جاء هذا الطلب بعد رؤية النتائج، وسيُكتب ذلك في الفصل مع السبب.",
  honestyNew: "ما يُضاف الآن يوصف في الفصل بأنه استكشافي، لأنه لم يكن في خطتك.",
  why: "السبب كما يظهر في الفصل",
  whyHint: "مثل: يرى المشرف أن من خبرتهم أقل من سنة لا يمثلون الدراسة",
  whyEmpty: "إن تركته فارغًا، فسيظهر في الفصل سطر لتكمله.",
  kept: "تبقى النتائج الحالية محفوظة، ويمكنك الرجوع إليها.",
  approve: "موافق، نفّذ التغييرات",
  rewrite: "عدّل الطلب",
  nothing: "لا تغيّر شيئًا",
  looking: "جارٍ حساب ما سيتأثر...",
  finishFirst: "أكمل التغييرات التي بالأعلى أولًا.",
  runningTitle: "جارٍ تنفيذ التغييرات",
  finished: "انتهى التنفيذ، وبعض الأجزاء لم تعمل",
  finishedAll: "انتهى التنفيذ",
  running: "يحسب R الآن...",
  next: "دوره قادم",
  worked: "اكتمل",
  failed: "لم يعمل، فبقيت أرقامه السابقة كما هي:",
  failedNew: "لم يعمل:",
  results: "شاهد النتائج",
  last: {
    title: "آخر تعديل",
    described: (n) => `أُضيف وصف للدراسة: ${analyses(n)}.`,
    people: (before, after) => `العدد من ${before} إلى ${after}.`,
    changed: (n, all) =>
      n === 0 ? (all === 1 ? "لم تتغير إجابة فرضيتك." : "لم تتغير إجابة أي فرضية.") : n === 1 ? "تغيّرت إجابة فرضية واحدة." : n === 2 ? "تغيّرت إجابة فرضيتين." : `تغيّرت إجابة ${arabicCount(n, ["", "", "فرضيات", "فرضية", "فرضية"])}.`,
    back: "ارجع إلى ما قبل هذا التعديل",
    going: "جارٍ الرجوع...",
    locked: "لا يستطيع البرنامج التأكد من أن ملف البيانات وتجهيزه ما زالا كما تركهما هذا التعديل، لذلك لم يعد الرجوع بضغطة واحدة ممكنًا.",
    was: (answer) => `كانت: ${answer}`,
    later: "أُضيفت بعد رؤية النتائج",
  },
  record: {
    title: "تعديل على الدراسة",
    time: (when) => `تمت الموافقة عليه في ${when}.`,
    request: (text) => `الطلب: ${text}`,
    why: (text) => `السبب: ${text}`,
    seen: "جاء هذا التعديل بعد رؤية النتائج.",
    changes: "التغييرات:",
    people: (before, after) => `عدد الأشخاص في التحليلات: ${before} قبله، و${after} بعده.`,
    backTitle: "رجوع عن تعديل",
    back: (when, request) => `في ${when} تم الرجوع عن هذا التعديل${request ? `: ${request}` : "."}`,
    backMore: "عادت النتائج إلى ما كانت عليه قبله.",
  },
  sentence: (kind, outcome, group, variables) => {
    const all = variables.join(" و");
    switch (kind) {
      case "compare_groups":
        return `توجد فروق في ${outcome} حسب ${group}`;
      case "outcomes":
        return `توجد فروق في ${all} حسب ${group}`;
      case "manova":
        return `توجد فروق في ${all} معًا حسب ${group}`;
      case "mixed_design":
        return `يختلف التغير من مرة إلى أخرى (${variables.join("، ")}) حسب ${group}`;
      case "nested":
        return `توجد علاقة بين ${all} و${outcome} مع مراعاة الفروق بين الأماكن (${group})`;
      case "factorial":
        return `توجد فروق في ${outcome} حسب ${[group, ...variables].join(" و")}`;
      case "repeated":
        return `توجد فروق بين ${all}`;
      case "association":
        return `توجد علاقة بين ${outcome} و${group}`;
      case "correlation":
        return `توجد علاقة بين ${all}`;
      case "mediation":
        return `تمر العلاقة بين ${group} و${outcome} من خلال ${all}`;
      case "moderation":
        return `تختلف العلاقة بين ${group} و${outcome} حسب ${all}`;
      case "importance":
        return `تختلف أهمية ${all} في ${outcome}`;
      case "regression":
      case "logistic":
        return `توجد علاقة بين ${all} و${outcome}`;
      default:
        return all;
    }
  },
};

export const mapChangeText = { en, ar };
