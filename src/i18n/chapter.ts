import type { Decision } from "../views/chapter";
import type { Changed } from "../views/decisions";
import { arabicCount } from "./thesisMap";

/** Texts of the page that builds the results chapter, and of the chapter itself. */
const en = {
  open: "Write the results chapter",
  title: "Results chapter",
  subtitle: "Write your hypotheses and link each one to its results. You get a Word file with the tables, the interpretation and the decision for each hypothesis.",
  back: "Back to Thesis",
  noResults: "Your output list is empty. Run your analyses first, then come back: the chapter is built from saved results only.",
  outline: "Parts of the chapter",
  asSaved: "As it will be saved",
  only: "Chapter only",
  progress: (done: number, all: number) => `${done} of ${all} have a result`,
  results: (n: number) => (n === 1 ? "1 result" : `${n} results`),
  noAnswer: "No result yet",
  edit: (name: string) => `Edit: ${name}`,
  next: (name: string) => `Next: ${name}`,
  addMore: "Add hypotheses",
  ready: "Saved results that fit your hypotheses",
  readyHint: "Each of them has the columns that the hypothesis names. Look at them, then link them together.",
  linkAll: (n: number) => `Link the chosen ones (${n})`,
  setup: "Title, number and tables",
  chapterTitle: "Title",
  chapterNumber: "Chapter number",
  numberHint: "Tables are numbered from it, such as Table 4-1.",
  word: "Your university says",
  words: { masculine: "الفرض", feminine: "الفرضية" },
  details: "Detailed tables",
  detailsHint: "Such as the statistics of each item and the steps of a calculation.",
  detailsPlaces: { end: "At the end of the chapter", beside: "Each with its result" },
  atEnd: "at the end of the chapter",
  before: "Before the hypotheses",
  beforeHint: "Results that describe the sample or the questionnaire, such as counts and reliability.",
  addTitle: "Add your hypotheses",
  addHint: "Copy them from your proposal, one to a line. Research questions work too.",
  addPlaceholder: "There is a relationship between ease of use and satisfaction\nMale and female students differ in satisfaction",
  add: "Add",
  hypothesisText: "Text",
  kind: "It says that",
  kinds: { research: "there is a difference or a relationship", null: "there is none (null hypothesis)", question: "it is a question, with no decision" },
  noLink: "Link at least one result, so that a decision can be reached.",
  whichAnalysis: "Which analysis do I need?",
  whichHint: "If you have not run its analysis yet, run it first. Then come back and link its result here.",
  asksFor: "What this hypothesis asks for:",
  asksMore: "What this hypothesis asks for, and no linked result tests:",
  without: (names: string) => `What is linked leaves out ${names}.`,
  stray: "These linked results answer another question, and the decision may rest on them:",
  runIt: "Run it",
  runHint: "You see it first, and nothing runs before you approve.",
  runInstead: "You see it first, and nothing runs before you approve. The new results then take the place of the linked ones, which stay in Output.",
  keepIt: "Keep the linked results",
  checkIt: "Check its result",
  suggested: "These saved results mention the same columns:",
  link: "Link",
  linkOther: "Link another saved result",
  choose: "Choose a result...",
  unlink: "Remove the link",
  decidedBy: "The decision rests on",
  noFinding: "This result has no test, so it stands in the chapter without a decision.",
  direction: "Direction in the hypothesis",
  noDirection: "Not stated",
  chooseTest: "This result has several tests, such as one for each factor, or one for each person of a pair and one for the difference between them. Tick above the one that this hypothesis is about. In a pair, that a relationship is clear for one person is no proof that it is stronger there: only the difference tests that.",
  chooseStronger: "Say here for whom the hypothesis expects the stronger relationship, or that it does not say. Where the difference is clear, there is no decision without it.",
  chooseDirection: "This hypothesis names a direction. Say which one it is here, so that the decision can be written.",
  whichWay: "This sentence seems to say where something is stronger or higher. If it does, say here which way. The decision does not take that into account until you do.",
  testsAnother: "This sentence seems to say for whom a relationship is stronger. The test that counts here does not test that, and the choice below does not say it either. If this result has a test of the difference between the two, choose it. If not, link a result that has one.",
  isItNull: "There is a “no” in this sentence. If it expects no effect, relationship or difference at all, it is a null hypothesis. If it only means “not equally”, “not directly”, “not alone” or “only for some”, leave it as it is.",
  makeNull: "It expects none at all: null hypothesis",
  pickDirection: "Choose…",
  sameWay: "The numbers go the way the hypothesis says",
  otherWay: "The numbers go the opposite way",
  highest: "The group expected to be higher",
  higherThan: "Higher than",
  allOthers: "All the others",
  tables: "Tables in the chapter",
  comment: "Your interpretation",
  commentHint: "Why do you think the result came out this way? Compare it with earlier studies in your own words.",
  reread: "The numbers of this hypothesis were calculated again since you wrote your interpretation. Read it beside the new numbers.",
  rereadDecision: "The numbers were calculated again, and the decision is not the one that you saw before.",
  looked: "I have looked at it",
  limits: "What limits the result behind this decision. The chapter and the slides say it too:",
  linkedDisagree: "The decision counts all of them. Say in your interpretation which one was planned, or which one fits your data, and why. The reason is never that its answer is the better one.",
  planned: (names: string) => `Your plan names this method: ${names}. Another one was used here, and the chapter says so. Write the reason beside the result in Output.`,
  lacks: (what: string) => `The data have no measure of this: ${what}. Without one, the hypothesis cannot be tested with this file.`,
  oldOnes: (n: number) => (n === 1 ? "One result in this chapter is from before the data, your decisions about them, or the rules of the calculation changed." : `${n} results in this chapter are from before the data, your decisions about them, or the rules of the calculation changed.`),
  up: "Move up",
  down: "Move down",
  remove: "Delete",
  undo: "Undo",
  removed: "The hypothesis was deleted.",
  gone: "A linked result was deleted from the list.",
  forget: "Remove the link",
  disagree: "Another saved result answers the same question the other way. Choose the test that fits your data, not the answer you prefer, and say why in the thesis:",
  mixed: "The chapter has results from different versions of the data file. Run the older ones again.",
  save: "Save it in Word",
  saving: "Saving...",
  inWord: "In Word, References can make a table of contents and a list of tables from this file by itself.",
  untested: (n: number) => `Hypotheses without a result yet: ${n}. They stand in the chapter with a line to complete.`,
  why: "Why did you choose this analysis? (optional)",
  whyHint: "For example: my supervisor asked for it, or the scores have extreme values. It is kept with the result and goes into the results chapter.",
};

const ar: typeof en = {
  open: "اكتب فصل النتائج",
  title: "فصل النتائج",
  subtitle: "اكتب فروضك واربط كل فرض بنتائجه، وستحصل على ملف Word فيه جداول كل فرض وتفسيرها والقرار.",
  back: "ارجع إلى الرسالة",
  noResults: "قائمة المخرجات فارغة. شغّل تحليلاتك أولًا ثم ارجع، فالفصل يُبنى من النتائج المحفوظة فقط.",
  outline: "أجزاء الفصل",
  asSaved: "كما سيُحفظ",
  only: "الفصل فقط",
  progress: (done, all) => `${done} من ${all} لها نتيجة`,
  results: (n) => arabicCount(n, ["نتيجة واحدة", "نتيجتان", "نتائج", "نتيجة", "نتيجة"]),
  noAnswer: "بلا نتيجة حتى الآن",
  edit: (name) => `عدّل: ${name}`,
  next: (name) => `التالي: ${name}`,
  addMore: "أضف فروضًا أخرى",
  ready: "نتائج محفوظة تناسب فروضك",
  readyHint: "في كل نتيجة منها الأعمدة التي يذكرها الفرض. راجعها، ثم اربطها مرة واحدة.",
  linkAll: (n) => `اربط ما اخترته (${n})`,
  setup: "العنوان والرقم والجداول",
  chapterTitle: "العنوان",
  chapterNumber: "رقم الفصل",
  numberHint: "تُرقَّم الجداول به، مثل جدول (4-1).",
  word: "جامعتك تكتب",
  words: { masculine: "الفرض", feminine: "الفرضية" },
  details: "الجداول التفصيلية",
  detailsHint: "مثل إحصاءات كل فقرة وخطوات الحساب.",
  detailsPlaces: { end: "في آخر الفصل", beside: "كل جدول مع نتيجته" },
  atEnd: "في آخر الفصل",
  before: "قبل الفروض",
  beforeHint: "نتائج تصف العينة أو الاستبيان، مثل الأعداد والثبات.",
  addTitle: "أضف فروضك",
  addHint: "انسخها من خطة البحث، كل فرض في سطر. وأسئلة البحث تصلح أيضًا.",
  addPlaceholder: "توجد علاقة بين سهولة الاستخدام والرضا\nتوجد فروق في الرضا بين الذكور والإناث",
  add: "أضف",
  hypothesisText: "النص",
  kind: "ماذا يقول؟",
  kinds: { research: "يوجد فرق أو علاقة", null: "لا يوجد فرق أو علاقة (فرض صفري)", question: "هو سؤال، ولا قرار له" },
  noLink: "اربطه بنتيجة واحدة على الأقل ليظهر القرار.",
  whichAnalysis: "أي تحليل أحتاج؟",
  whichHint: "إذا لم تشغّل تحليله بعد، فشغّله أولًا، ثم ارجع واربط نتيجته هنا.",
  asksFor: "ما يطلبه هذا الفرض:",
  asksMore: "ما يطلبه هذا الفرض ولا تختبره أي نتيجة مرتبطة:",
  without: (names: string) => `المرتبط بهذا الفرض لا يشمل ${names}.`,
  stray: "هذه النتائج المرتبطة تجيب عن سؤال آخر، وقد يكون القرار مبنيًا عليها:",
  runIt: "شغّله",
  runHint: "ستراه أولًا، ولن يعمل شيء قبل موافقتك.",
  runInstead: "ستراه أولًا، ولن يعمل شيء قبل موافقتك. بعدها تحل النتائج الجديدة محل المرتبطة، وتبقى القديمة في المخرجات.",
  keepIt: "أبقِ النتائج المرتبطة",
  checkIt: "راجع نتيجته",
  suggested: "نتائج محفوظة فيها نفس الأعمدة:",
  link: "اربط",
  linkOther: "اربط نتيجة محفوظة أخرى",
  choose: "اختر نتيجة...",
  unlink: "ألغِ الربط",
  decidedBy: "القرار مبني على",
  noFinding: "ليس في هذه النتيجة اختبار، فستظهر في الفصل بدون قرار.",
  direction: "الاتجاه المذكور في الفرض",
  noDirection: "غير مذكور",
  chooseTest: "في هذه النتيجة عدة اختبارات، مثل اختبار لكل عامل، أو لكل طرف من طرفي الزوج وللفرق بينهما. حدد أعلاه الاختبار الذي يخص هذا الفرض. ووضوح العلاقة عند أحد الطرفين لا يثبت أنها أقوى عنده، فالفرق وحده يختبر ذلك.",
  chooseStronger: "حدد هنا عند من يتوقع الفرض أن تكون العلاقة أقوى، أو أنه لا يذكر ذلك. وإذا كان الفرق واضحًا، فلا قرار بدون هذا التحديد.",
  chooseDirection: "هذا الفرض يذكر اتجاهًا. حدده هنا حتى يُكتب القرار.",
  whichWay: "يبدو أن هذه الجملة تحدد أين يكون الشيء أقوى أو أعلى. إن كان كذلك فحدد الاتجاه هنا، فالقرار لا يأخذه في الحسبان قبل أن تحدده.",
  testsAnother: "يبدو أن هذه الجملة تحدد عند من تكون العلاقة أقوى. الاختبار المحدد هنا لا يفحص ذلك، والاختيار التالي لا يقوله أيضًا. إن كان في هذه النتيجة اختبار للفرق بين الطرفين فحدده، وإلا فاربط نتيجة فيها هذا الاختبار.",
  isItNull: "في هذه الجملة نفي. إن كانت تتوقع ألا يوجد أي أثر أو علاقة أو فرق، فهي فرض صفري. وإن كانت تعني فقط «ليس بالتساوي» أو «ليس مباشرة» أو «ليس وحده» أو «لبعضهم فقط»، فاتركها كما هي.",
  makeNull: "لا تتوقع شيئًا من ذلك: فرض صفري",
  pickDirection: "اختر…",
  sameWay: "الأرقام في الاتجاه الذي يذكره الفرض",
  otherWay: "الأرقام في عكس الاتجاه الذي يذكره الفرض",
  highest: "المجموعة المتوقع أن تكون أعلى",
  higherThan: "أعلى من",
  allOthers: "كل المجموعات الأخرى",
  tables: "الجداول التي تظهر في الفصل",
  comment: "تفسيرك",
  commentHint: "لماذا خرجت النتيجة هكذا في رأيك؟ قارنها بالدراسات السابقة بكلامك.",
  reread: "أُعيد حساب أرقام هذا الجزء بعد أن كتبت تفسيرك. اقرأه من جديد مع الأرقام الجديدة.",
  rereadDecision: "أُعيد حساب الأرقام، والقرار الآن ليس القرار الذي رأيته من قبل.",
  looked: "راجعته",
  limits: "ما يحد من النتيجة وراء هذا القرار، ويظهر أيضًا في الفصل والشرائح:",
  linkedDisagree: "القرار يحسبها كلها. اذكر في تفسيرك أيها كان في خطتك أو أيها يناسب بياناتك، ولماذا. ولا يكون السبب أبدًا أن إجابته أفضل.",
  planned: (names) => `تذكر خطتك هذا الأسلوب: ${names}. واستُخدم هنا أسلوب آخر، ويذكر الفصل ذلك. اكتب السبب مع النتيجة في صفحة المخرجات.`,
  lacks: (what) => `ليس في البيانات ما يقيس هذا: ${what}. وبدونه لا يمكن اختبار الفرض بهذا الملف.`,
  oldOnes: (n) => `نتائج في هذا الفصل من قبل أن تتغير البيانات أو قراراتك فيها أو قواعد الحساب، وعددها ${n}.`,
  up: "انقل لأعلى",
  down: "انقل لأسفل",
  remove: "احذف",
  undo: "تراجع",
  removed: "تم حذف الفرض.",
  gone: "نتيجة مرتبطة حُذفت من القائمة.",
  forget: "ألغِ الربط",
  disagree: "نتيجة محفوظة أخرى تجيب عن نفس السؤال بالعكس. حدد الاختبار المناسب لبياناتك وليس للنتيجة التي تفضلها، واذكر السبب في الرسالة:",
  mixed: "في الفصل نتائج من نسخ مختلفة من ملف البيانات. شغّل القديم منها مرة أخرى.",
  save: "احفظه في Word",
  saving: "جارٍ الحفظ...",
  inWord: "يستطيع Word أن يصنع من هذا الملف فهرس المحتويات وقائمة الجداول وحده، من تبويب «مراجع».",
  untested: (n) => `فروض بلا نتيجة حتى الآن: ${n}. تظهر في الفصل بسطر تكمله أنت.`,
  why: "لماذا اخترت هذا التحليل؟ (اختياري)",
  whyHint: "مثلًا: طلبه المشرف، أو في الدرجات قيم متطرفة. يُحفظ السبب مع النتيجة ويظهر في فصل النتائج.",
};

export const chapterText = { en, ar };

const ORDINALS = {
  masculine: ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر", "الحادي عشر", "الثاني عشر", "الثالث عشر", "الرابع عشر", "الخامس عشر", "السادس عشر", "السابع عشر", "الثامن عشر", "التاسع عشر", "العشرون"],
  feminine: ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة", "الحادية عشرة", "الثانية عشرة", "الثالثة عشرة", "الرابعة عشرة", "الخامسة عشرة", "السادسة عشرة", "السابعة عشرة", "الثامنة عشرة", "التاسعة عشرة", "العشرون"],
};

export type ChapterWords = ReturnType<typeof documentText>;

/** The words inside the Word file. `f`: whether Arabic says الفرضية. */
export function documentText(locale: "ar" | "en", f: boolean) {
  const ar = locale === "ar";
  const L = (english: string, arabic: string) => (ar ? arabic : english);
  const it = f ? "الفرضية" : "الفرض";
  const level = L("at the 0.05 level", "عند مستوى دلالة \u200e0.05\u200e");
  // A line never ends inside it.
  const outOf = (n: number, total: number) => L(`${n} of ${total}`, `${n} من ${total}`).replaceAll(" ", "\u00a0");
  const share = ({ good, total }: Decision) => outOf(good, total);
  const opposed = ({ against = 0, total }: Decision) => outOf(against, total);
  const open = L("Not settled", f ? "لم تُحسم" : "لم يُحسم");
  const decided = (d: Decision): string => {
    switch (d.kind) {
      case "supported":
        return L(`The results support the hypothesis ${level}.`, `تدعم النتائج ${it} ${level}.`);
      case "partly":
        if (d.against) return L(`The results do not agree with one another ${level}: ${share(d)} support the hypothesis, and ${opposed(d)} are statistically significant in the opposite direction.`, `نتائج ${it} غير متفقة ${level}: النتائج التي تدعم${f ? "ها" : "ه"} ${share(d)}، والنتائج الدالة في عكس الاتجاه المتوقع ${opposed(d)}.`);
        return L(`The results support the hypothesis in part ${level}: ${share(d)} results agree with it.`, `تدعم النتائج ${it} جزئيًا ${level}: النتائج التي تتفق ${f ? "معها" : "معه"} ${share(d)}.`);
      case "unsupported":
        return L(`There is no sufficient evidence for the hypothesis ${level}. This does not prove that it is false.`, `لا توجد أدلة كافية تدعم ${it} ${level}. وهذا لا يثبت عدم ${f ? "صحتها" : "صحته"}.`);
      case "opposite":
        if (d.against) return L(`No result supports the hypothesis ${level}, and ${opposed(d)} are statistically significant in the opposite direction.`, `لا توجد نتيجة تدعم ${it} ${level}، والنتائج الدالة في عكس الاتجاه المتوقع ${opposed(d)}.`);
        return L(`The result is statistically significant ${level}, but in the direction opposite to the hypothesis, so it does not support it.`, `النتيجة دالة إحصائيًا ${level}، لكن في عكس الاتجاه المتوقع، فلا تدعم ${it}.`);
      case "undecided":
        if (d.stronger) return L("[Say beside the result for whom the hypothesis expects the stronger relationship, or that it does not say, and the decision is written here]", `[حدد بجانب النتيجة عند من ${f ? "تتوقع الفرضية" : "يتوقع الفرض"} أن تكون العلاقة أقوى، أو أن النص لا يذكر ذلك، ليُكتب القرار هنا]`);
        return L("[The hypothesis names a direction. Choose it beside the result, and the decision is written here]", `[${f ? "تذكر الفرضية" : "يذكر الفرض"} اتجاهًا. حدده بجانب النتيجة ليُكتب القرار هنا]`);
      case "rejected":
        return L(`The null hypothesis is rejected ${level}.`, `${f ? "تُرفض الفرضية الصفرية" : "يُرفض الفرض الصفري"} ${level}.`);
      case "partly_rejected":
        return L(`The null hypothesis is rejected ${level} in ${share(d)} results.`, `${f ? "تُرفض الفرضية الصفرية" : "يُرفض الفرض الصفري"} ${level} في ${share(d)} من النتائج.`);
      case "not_rejected":
        return L(`The null hypothesis cannot be rejected ${level}. This does not prove that it is true.`, `لا يمكن رفض ${f ? "الفرضية الصفرية" : "الفرض الصفري"} ${level}. وهذا لا يثبت ${f ? "صحتها" : "صحته"}.`);
      case "untested":
        if (d.open) return L("[Choose beside the result which of its tests decides, and the decision is written here]", "[حدد بجانب النتيجة أي اختبار فيها يحسم ليُكتب القرار هنا]");
        return L("No decision yet: no test is linked.", "لا يوجد قرار بعد، لأنه لم يُربط باختبار.");
      case "withheld":
        if (d.why === "mixed")
          return L(
            "No decision: none of these results is evidence for or against the hypothesis. Some take rows that go together for people who have nothing to do with each other, and some come from a model that came to an impossible solution.",
            `لا يوجد قرار: لا نتيجة من هذه النتائج دليل مع ${it} أو ${f ? "ضدها" : "ضده"}. فبعضها يعتبر الصفوف المرتبطة ببعضها أشخاصًا لا علاقة بينهم، وبعضها من نموذج انتهى إلى حل مستحيل.`,
          );
        if (d.why === "both")
          return L(
            `No decision: the test takes rows that go together for people who have nothing to do with each other, and the model came to an impossible solution. For both reasons, ${d.total > 1 ? "these results are" : "its result is"} no evidence for or against the hypothesis.`,
            `لا يوجد قرار: الاختبار يعتبر الصفوف المرتبطة ببعضها أشخاصًا لا علاقة بينهم، والنموذج انتهى إلى حل مستحيل. ولهذين السببين ${d.total > 1 ? "ليست هذه النتائج" : "ليست نتيجته"} دليلًا مع ${it} أو ${f ? "ضدها" : "ضده"}.`,
          );
        if (d.why === "impossible")
          return L(
            "No decision: the model came to an impossible solution, so its result is no evidence for or against the hypothesis.",
            `لا يوجد قرار: انتهى النموذج إلى حل مستحيل، لذلك فنتيجته ليست دليلًا مع ${it} أو ${f ? "ضدها" : "ضده"}.`,
          );
        return L(
          "No decision: the test takes rows that go together for people who have nothing to do with each other, so its result is no evidence for or against the hypothesis.",
          `لا يوجد قرار: الاختبار يعتبر الصفوف المرتبطة ببعضها أشخاصًا لا علاقة بينهم، لذلك فنتيجته ليست دليلًا مع ${it} أو ${f ? "ضدها" : "ضده"}.`,
        );
      case "unsettled": {
        const none = d.total > 1 ? L("these results are", "هذه النتائج") : L("this result is", "هذه النتيجة");
        return L(`Not settled: ${none} no evidence for the hypothesis and none against it, so it is neither supported nor not supported.`, `${it} ${open}: ${none} ليست دليلًا ${f ? "معها ولا ضدها، فلا يصح القول إنها مدعومة ولا إنها غير مدعومة" : "معه ولا ضده، فلا يصح القول إنه مدعوم ولا إنه غير مدعوم"}.`);
      }
      case "question":
        return "";
    }
  };
  const inShort = (d: Decision): string =>
    ({
      supported: L("Supported", f ? "مدعومة" : "مدعوم"),
      partly: d.against ? L(`Results disagree (for: ${share(d)}, against: ${opposed(d)})`, `النتائج غير متفقة (تدعم: ${share(d)}، بعكس الاتجاه: ${opposed(d)})`) : L(`Supported in part (${share(d)})`, `${f ? "مدعومة" : "مدعوم"} جزئيًا (${share(d)})`),
      unsupported: L("No sufficient evidence", "لا توجد أدلة كافية"),
      opposite: L("Opposite direction", "عكس الاتجاه المتوقع"),
      undecided: L("Choose the direction first", "حدد الاتجاه أولًا"),
      rejected: L("Null hypothesis rejected", f ? "رُفضت الفرضية الصفرية" : "رُفض الفرض الصفري"),
      partly_rejected: L(`Null hypothesis rejected in part (${share(d)})`, `${f ? "رُفضت الفرضية الصفرية" : "رُفض الفرض الصفري"} جزئيًا (${share(d)})`),
      not_rejected: L("Null hypothesis not rejected", f ? "لم تُرفض الفرضية الصفرية" : "لم يُرفض الفرض الصفري"),
      untested: d.open ? L("Choose the test first", "حدد الاختبار أولًا") : L("Not tested yet", f ? "لم تُختبر بعد" : "لم يُختبر بعد"),
      withheld: d.why === "mixed" ? L("Cannot be judged from these results", "لا يمكن الحكم من هذه النتائج") : d.why === "impossible" || d.why === "both" ? L("Cannot be judged from this result", "لا يمكن الحكم من هذه النتيجة") : L("No decision: the test does not suit the data", "لا قرار: الاختبار لا يناسب البيانات"),
      unsettled: open,
      question: "",
    })[d.kind];
  const counted = (text: string, d: Decision): string => `${text}${d.unsettled ? L(` (${d.unsettled} not settled)`, ` (نتائج لم تُحسم: ${d.unsettled})`) : ""}`;
  const short = (d: Decision): string => counted(inShort(d), d);
  /** Other words for the decision, with what stands beside it. */
  const withBeside = (text: string, d: Decision): string => `${counted(text, d)}${d.today ? L(` [by the newer rules: ${short(d.today)}]`, ` [حسب القواعد الأحدث: ${short(d.today)}]`) : ""}`;
  const besideOpen = (n: number) => L(n === 1 ? "One more result behind it is not settled and does not count here." : `${n} more results behind it are not settled and do not count here.`, `وهناك نتائج أخرى لم تُحسم ولا تدخل في هذا القرار، وعددها ${n}.`);
  const byToday = (now: string) => L(`[An older version of the app calculated a result behind this. By the newer rules the decision would be: ${now}. Calculate it again]`, `[حسبت نسخة أقدم من البرنامج نتيجة يستند إليها هذا القرار. وحسب القواعد الأحدث يكون القرار: ${now}. أعد حسابها]`);
  /** Results that do not count in the decision because they are not settled, and what the rules of today would say. */
  const beside = (d: Decision): string => [d.unsettled ? besideOpen(d.unsettled) : "", d.today ? byToday(short(d.today)) : ""].filter(Boolean).join(" ");

  return {
    title: L("Results", "نتائج الدراسة"),
    methods: L("Statistical methods", "الأساليب الإحصائية"),
    methodsIntro: L("The following statistical methods were used:", "استُخدمت الأساليب الإحصائية التالية:"),
    level: L("The significance level is 0.05.", "مستوى الدلالة المعتمد هو \u200e0.05\u200e."),
    before: L("Description of the study data", "وصف بيانات الدراسة"),
    tests: L("Results of the hypotheses", `نتائج اختبار ${f ? "الفرضيات" : "الفروض"}`),
    questions: L("Results of the study questions", "الإجابة عن أسئلة الدراسة"),
    both: L("Results of the hypotheses and questions", `نتائج ${f ? "الفرضيات" : "الفروض"} وأسئلة الدراسة`),
    hypothesis: (n: number) => L(`Hypothesis ${n}`, `${it} ${ORDINALS[f ? "feminine" : "masculine"][n - 1] ?? `رقم ${n}`}`),
    question: (n: number) => L(`Question ${n}`, `السؤال ${ORDINALS.masculine[n - 1] ?? `رقم ${n}`}`),
    says: (kind: "hypothesis" | "question", text: string) =>
      kind === "question" ? L(`The question: ${text}`, `نص السؤال: ${text}`) : L(`The hypothesis: ${text}`, `${f ? "تنص الفرضية" : "ينص الفرض"} على: ${text}`),
    usedFor: (tests: string, tables: string) =>
      tables ? L(`Test used: ${tests}. The results are shown in ${tables}.`, `الاختبار المستخدم: ${tests}. وتظهر النتائج في ${tables}.`) : L(`Test used: ${tests}.`, `الاختبار المستخدم: ${tests}.`),
    shownIn: (tables: string) => L(`The results are shown in ${tables}.`, `تظهر النتائج في ${tables}.`),
    detailsIn: (tables: string) => L(`The details are in ${tables}, at the end of the chapter.`, `وترد التفاصيل في ${tables} في آخر الفصل.`),
    withDrawings: (tables: string, drawings: string) => (tables && drawings ? L(`${tables}, and in ${drawings}`, `${tables}، وفي ${drawings}`) : tables || drawings),
    /** Before the last of several. */
    and: L(" and ", " و"),
    /** Headings of the results that describe the data. */
    sample: L("Characteristics of the sample", "خصائص العينة"),
    answers: L("Distribution of the answers", "توزيع الإجابات"),
    variables: L("The study variables", "متغيرات الدراسة"),
    figures: L("Descriptive statistics", "الوصف الإحصائي"),
    items: L("Answers to the items of the questionnaire", "الإجابات عن فقرات الاستبيان"),
    reliability: L("Reliability of the questionnaire", "ثبات الاستبيان"),
    details: L("Detailed tables", "الجداول التفصيلية"),
    sampleTable: L("Distribution of the sample", "توزيع العينة حسب خصائصها"),
    answersTable: L("Distribution of the answers", "توزيع الإجابات"),
    reliabilityTable: L("Reliability of the axes", "ثبات محاور الاستبيان"),
    column: L("Variable", "المتغير"),
    answer: L("Answer", "الإجابة"),
    axis: L("Axis", "المحور"),
    why: (reason: string) => L(`Reason for choosing it: ${reason}`, `سبب اختياره: ${reason}`),
    changes: L("Changes after the first results", "تعديلات بعد الاطلاع على النتائج الأولى"),
    changedPeople: (before: number, after: number, who: string) =>
      L(`After the first results were seen, people were left out of the analyses: ${who}. The number of people went from ${before} to ${after}.`, `بعد الاطلاع على النتائج الأولى، استُبعد من التحليلات من ينطبق عليه ما يلي، والعدد بين القوسين: ${who}. وتغير عدد الأشخاص من ${before} إلى ${after}.`),
    changedBack: (before: number, after: number, columns: string) =>
      L(`After the first results were seen, people who had been left out by ${columns} came back into the analyses. The number of people went from ${before} to ${after}.`, `بعد الاطلاع على النتائج الأولى، عاد إلى التحليلات أشخاص كانوا مستبعدين حسب: ${columns}. وتغير عدد الأشخاص من ${before} إلى ${after}.`),
    changedJoin: (column: string, texts: string, to: string) =>
      L(`After the first results were seen, these answers of ${column} were put together and count as one answer, ${to}: ${texts}.`, `بعد الاطلاع على النتائج الأولى، جُمعت في ${column} هذه الإجابات وتُحسب إجابة واحدة باسم ${to}: ${texts}.`),
    changedScale: (name: string, removed: string, added: string) =>
      [
        removed && L(`After the first results were seen, these items were taken out of the scale “${name}”: ${removed}.`, `بعد الاطلاع على النتائج الأولى، حُذفت من محور «${name}» هذه الفقرات: ${removed}.`),
        added && L(`After the first results were seen, these items were added to the scale “${name}”: ${added}.`, `بعد الاطلاع على النتائج الأولى، أُضيفت إلى محور «${name}» هذه الفقرات: ${added}.`),
      ]
        .filter(Boolean)
        .join(" "),
    changedWhy: (reason: string) => (reason ? L(`The reason: ${reason}`, `وسبب ذلك: ${reason}`) : L("[Write the reason for this change here]", "[اكتب هنا سبب هذا التعديل]")),
    /** The person changed the data by hand, and calculated a result again that was there already. */
    laterAgain: (parts: string, what: string) => L(`After the first results were seen, the numbers of these parts were calculated again: ${parts}. What had changed in the data: ${what}.`, `بعد الاطلاع على النتائج الأولى، أُعيد حساب أرقام هذه الأجزاء: ${parts}. وما تغيّر في البيانات: ${what}.`),
    laterFile: (before: number, now: number) => L(`the data file itself (rows before: ${before}, now: ${now})`, `ملف البيانات نفسه (عدد الصفوف من قبل: ${before}، والآن: ${now})`),
    laterWhat: (what: Changed["what"], names: string): string =>
      ({
        people: L("who is left out", "من استُبعدوا"),
        axis: L(`how these axes are calculated: ${names}`, `طريقة حساب هذه المحاور: ${names}`),
        axis_gone: L(`how these axes are calculated: ${names}`, `طريقة حساب هذه المحاور: ${names}`),
        words: L(`corrected answers in ${names}`, `إجابات صُححت في ${names}`),
        names: L(`the names of the numbers in ${names}`, `أسماء الأرقام في ${names}`),
        groups: L(`answers put together in ${names}`, `إجابات جُمعت معًا في ${names}`),
        order: L(`the order of the answers in ${names}`, `ترتيب الإجابات في ${names}`),
        numbers: L(`the numbers of the answers in ${names}`, `أرقام الإجابات في ${names}`),
        missing: L(`which values mean no answer in ${names}`, `القيم التي تعني «بلا إجابة» في ${names}`),
        written: L(`the ideas in the written answers of ${names}`, `الأفكار في الإجابات المكتوبة في ${names}`),
        pairs: L("two people in one row", "جمع كل شخصين في صف واحد"),
        design: L("which rows belong together", "الصفوف المرتبطة ببعضها"),
      })[what],
    addedLater: (kind: "hypothesis" | "question") =>
      kind === "question"
        ? L("This question was added after the first results were seen, so its answer is exploratory.", "أُضيف هذا السؤال بعد الاطلاع على النتائج الأولى، لذلك تُعد إجابته استكشافية.")
        : L("This hypothesis was added after the first results were seen, so its result is exploratory.", f ? "أُضيفت هذه الفرضية بعد الاطلاع على النتائج الأولى، لذلك تُعد نتيجتها استكشافية." : "أُضيف هذا الفرض بعد الاطلاع على النتائج الأولى، لذلك تُعد نتيجته استكشافية."),
    otherAnalysis: L("The analysis for it was changed after the first results were seen.", "تغيّر التحليل المستخدم هنا بعد الاطلاع على النتائج الأولى."),
    result: L("Test result", "نتيجة الاختبار"),
    clear: L("statistically significant", "دالة إحصائيًا"),
    unclear: L("not statistically significant", "غير دالة إحصائيًا"),
    interpretation: L("Interpretation", "التفسير"),
    decisionLabel: L("Decision", "القرار"),
    /** Several results about the same columns that do not say the same. Each is a test with its numbers. */
    disagree: (clear: string, unclear: string) => L(`These results concern the same variables and do not agree. Statistically significant: ${clear}. Not statistically significant: ${unclear}.`, `تتناول هذه النتائج المتغيرات نفسها ولا تتفق فيما بينها. الدالة إحصائيًا: ${clear}. وغير الدالة إحصائيًا: ${unclear}.`),
    opposed: (one: string, other: string) => L(`These results concern the same variables and point in opposite directions: ${one}, against ${other}.`, `تتناول هذه النتائج المتغيرات نفسها وتشير إلى اتجاهين متعاكسين: ${one}، مقابل ${other}.`),
    /** `more`: how many further ones are not named. */
    leftOut: (tests: string, more: number) =>
      L(`The decision below does not count every test that the hypothesis names. These were left out of it: ${tests}${more > 0 ? `; and ${more} more` : ""}.`, `القرار التالي لا يشمل كل الاختبارات التي ${f ? "تذكرها الفرضية" : "يذكرها الفرض"}. والمستبعد منه: ${tests}${more > 0 ? `؛ وغيرها، وعددها ${more}` : ""}.`),
    leftOutPair: (tests: string, more: number) =>
      L(`The decision below takes a relationship as it is for each person alone. That does not say whether it is stronger for one of the two. The difference between them is a test of its own: ${tests}${more > 0 ? `; and ${more} more` : ""}.`, `يأخذ القرار التالي العلاقة عند كل شخص وحده، وهذا لا يوضح هل هي أقوى عند أحد الطرفين. والفرق بينهما له اختبار خاص به: ${tests}${more > 0 ? `؛ وغيره، وعدده ${more}` : ""}.`),
    eachAlone: L("the difference between the two people is another test, not counted here", "الفرق بين الطرفين اختبار آخر لم يُحتسب هنا"),
    chosenOnly: (n: number, all: number) => L(`counting ${n} of the ${all} ${all === 1 ? "test" : "tests"} it names`, `باحتساب ${n} من ${all} من اختبارات${f ? "ها" : "ه"}`),
    planned: (names: string) => L(`The research plan names this method: ${names}. Another one was used here.`, `تذكر خطة البحث هذا الأسلوب: ${names}. واستُخدم هنا أسلوب آخر.`),
    many: (n: number) =>
      L(
        `${n} hypotheses were tested, each at this level. The level was not adjusted for their number. The more hypotheses are tested, the more likely it is that one is significant by chance alone.`,
        f
          ? `اختُبرت كل فرضية وحدها عند هذا المستوى، وعدد الفرضيات ${n}، ولم يُعدَّل المستوى حسب عددها. وكلما زاد العدد زاد احتمال أن تكون إحداها دالة بالصدفة وحدها.`
          : `اختُبر كل فرض وحده عند هذا المستوى، وعدد الفروض ${n}، ولم يُعدَّل المستوى حسب عددها. وكلما زاد العدد زاد احتمال أن يكون أحدها دالًا بالصدفة وحدها.`,
      ),
    lacks: (what: string) => L(`[The data have no measure of this: ${what}]`, `[ليس في البيانات ما يقيس هذا: ${what}]`),
    oldNumbers: L("[These numbers are from before the data, the decisions about them or the rules of the calculation changed. Calculate this result again]", "[هذه الأرقام من قبل أن تتغير البيانات أو القرارات فيها أو قواعد الحساب. أعد حساب هذه النتيجة]"),
    /** The numbers stay, and only what is said about them can become another. */
    oldOnly: {
      check: L("[The check of this model is old, and its numbers are not. Calculate this result again]", "[فحص هذا النموذج قديم، أما أرقامه فلا تتغيّر. أعد حساب هذه النتيجة]"),
      rule: L("[The rule for what may be concluded from this result is newer than the result, and its numbers stay. Calculate it again]", "[القاعدة التي تحدد ما يمكن استنتاجه من هذه النتيجة أحدث منها، أما أرقامها فلا تتغيّر. أعد حسابها]"),
    },
    olderWords: L("[The words below were written before the numbers above changed. Read them again]", "[كُتب التفسير التالي قبل أن تتغير الأرقام أعلاه. راجعه]"),
    toWrite: L("[Your interpretation and comparison with earlier studies go here]", "[اكتب هنا تفسيرك ومقارنة النتيجة بالدراسات السابقة]"),
    toTest: L("[No result is linked to this hypothesis yet]", "[لم تُربط نتيجة بهذا الجزء بعد]"),
    summary: L("Summary of the decisions", "ملخص القرارات"),
    /** The heading over the texts themselves, on a slide. */
    stated: (questions: Set<boolean>) =>
      questions.size > 1 ? L("The hypotheses and questions", f ? "الفرضيات والأسئلة" : "الفروض والأسئلة") : questions.has(true) ? L("The study questions", "أسئلة الدراسة") : L("The hypotheses", f ? "الفرضيات" : "الفروض"),
    summaryTable: L("Decisions on the hypotheses", f ? "القرارات الخاصة بالفرضيات" : "القرارات الخاصة بالفروض"),
    range: (from: string, to: string, drawings = false) => L(`${drawings ? "Figures" : "Tables"} ${from} to ${to}`, `${drawings ? "الأشكال" : "الجداول"} من \u200e(${from})\u200e إلى \u200e(${to})\u200e`),
    summaryHeads: [L("Hypothesis", it), L("Test", "الاختبار"), L("Result", "النتيجة"), L("Decision", "القرار")],
    limited: L("* This decision rests on a result whose limits are named beside it above.", "* يستند هذا القرار إلى نتيجة ذُكرت حدودها معها أعلاه."),
    /** A reason that holds for some of the results behind a decision. */
    inSome: (n: number, all: number) => L(`${outOf(n, all)} results`, `في ${outOf(n, all)} من النتائج`),
    /** Reasons beside a decision, in one sentence with it. */
    butLong: (decision: string, reasons: string[]) => L(`${decision.replace(/\.$/, "")}, but ${reasons.join("; ")}.`, `${decision.replace(/\.$/, "")}، لكن ${reasons.join("؛ ")}.`),
    butShort: (decision: string, reasons: string[]) => L(`${decision}, but ${reasons.join("; ")}`, `${decision}، لكن ${reasons.join("؛ ")}`),
    /** Why nothing is settled. */
    openBecause: (reasons: string[]) => L(`The reason: ${reasons.join("; ")}.`, `السبب: ${reasons.join("؛ ")}.`),
    openShort: (decision: string, reasons: string[]) => L(`${decision}: ${reasons.join("; ")}`, `${decision}: ${reasons.join("؛ ")}`),
    besideIt: (words: string[]) => L(`Beside this, ${words.join("; ")}.`, `وإلى جانب ذلك، ${words.join("؛ ")}.`),
    limitedBy: (reasons: string[]) => L(`What limits this answer: ${reasons.join("; ")}.`, `ما يحد من هذه الإجابة: ${reasons.join("؛ ")}.`),
    otherLimits: L("Its other limits are named above.", "وحدودها الأخرى مذكورة أعلاه."),
    limitsAbove: L("The limits of the result behind it are named above.", "وحدود النتيجة التي يستند إليها مذكورة أعلاه."),
    notes: L("Notes on the calculations", "ملاحظات على الحسابات"),
    /** Without what stands beside it, so that reasons can follow the decision itself. */
    decided,
    beside,
    withBeside,
    decision: (d: Decision): string => [decided(d), beside(d)].filter(Boolean).join(" "),
    /** With what the newer rules would say behind the decision that an older result keeps. */
    short: (d: Decision): string => withBeside(inShort(d), d),
  };
}
