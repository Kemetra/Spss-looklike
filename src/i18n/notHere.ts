import type { AbsentId } from "../views/plannedMethods";

/** Why the app has no analysis of this name, and what it has for the same question. A sentence about that stands only where there is one. */
type Pair = readonly [en: string, ar: string];
const WHY: Record<AbsentId, Pair> = {
  stepwise: [
    "The app has no such analysis, because it picks the factors by the results themselves. Ask your supervisor whether a multiple or a hierarchical regression will do.",
    "ليس في البرنامج هذا التحليل، لأنه يختار العوامل بناءً على النتائج نفسها. اسأل مشرفك هل يكفي الانحدار المتعدد أو الهرمي.",
  ],
  cochran: [
    "The app has it under another name. Write yes as 1 and no as 0, and Friedman's test for the same people gives the same number.",
    "هو في البرنامج باسم آخر. اكتب «نعم» 1 و«لا» 0، فيعطيك اختبار فريدمان لنفس الأشخاص الرقم نفسه.",
  ],
  loose_pairs: [
    "The app leaves these out, because with more than three groups they call more false differences significant than the level that you set. The comparison of groups answers the same question: it compares every pair and keeps to that level.",
    "لا يقدمها البرنامج، لأنها مع أكثر من ثلاث مجموعات تُظهر فروقًا زائفة أكثر مما يسمح به مستوى الدلالة الذي حددته. والمقارنة بين المجموعات تجيب عن السؤال نفسه: تقارن كل زوج من المجموعات وتلتزم بهذا المستوى.",
  ],
  dunnett: [
    "The app does not compare with a control group alone. The comparison of groups has the same differences among all its pairs. It is a little stricter, because it allows for all of them.",
    "لا يقارن البرنامج بالمجموعة الضابطة وحدها. والمقارنة بين المجموعات تعطي الفروق نفسها ضمن كل الأزواج، وهي أشد قليلًا لأنها تحسب حساب الأزواج كلها.",
  ],
  anova_three: [
    "The app compares by two columns at most, and no test here shows whether what one column does to an average depends on two others. Three columns also divide the people into many small groups.",
    "يقارن البرنامج بعمودين على الأكثر، ولا يوجد هنا اختبار يبين هل يتوقف أثر عمود في المتوسط على عمودين آخرين. كما أن ثلاثة أعمدة تقسم الأشخاص إلى مجموعات صغيرة كثيرة.",
  ],
  before_after: [
    "The app has it under another name, when the same people were measured before and after. It asks whether one group changed more than the other.",
    "هو في البرنامج باسم آخر، إذا قيس الأشخاص أنفسهم قبل وبعد. ويسأل هل تغيرت مجموعة أكثر من الأخرى.",
  ],
  matching: [
    "The app does not match people. Analysis of covariance answers the same question: how the groups differ with the same things held constant. Both allow only for what you measured.",
    "لا يطابق البرنامج بين الأشخاص. وتحليل التباين المصاحب يجيب عن السؤال نفسه: ما الفرق بين المجموعات بعد تثبيت الأشياء نفسها؟ وكلاهما لا يراعي إلا ما قسته.",
  ],
  item_response: [
    "The app has no such model. For questions with a right answer, the analysis of a test answers the same question: how hard each one is, and whether it tells strong from weak. Its numbers belong to the people who took the test.",
    "ليس في البرنامج هذا النموذج. وللأسئلة التي لها إجابة صحيحة، يجيب تحليل أسئلة الاختبار عن السؤال نفسه: ما صعوبة كل سؤال؟ وهل يميز القوي من الضعيف؟ وأرقامه تخص من أدوا الاختبار.",
  ],
  probit: [
    "The app uses the logistic form. It answers the same question, and its percentages come out nearly the same. The coefficients are on another scale.",
    "يستخدم البرنامج الصيغة اللوجستية. وهي تجيب عن السؤال نفسه، ونسبها قريبة جدًا، أما المعاملات فعلى مقياس آخر.",
  ],
  forecast: [
    "The app does not calculate what comes next in a series. It only asks whether a series changed after something new.",
    "لا يحسب البرنامج القيم القادمة في السلسلة. هو يسأل فقط هل تغيرت السلسلة بعد حدث جديد.",
  ],
  long_series: [
    "These are tests for long series, such as prices over many years, where each value follows from the ones before it. The app has none of them.",
    "هذه اختبارات لسلاسل طويلة، مثل الأسعار عبر سنوات كثيرة، تعتمد فيها كل قيمة على ما قبلها. وليس في البرنامج شيء منها.",
  ],
  panel: [
    "These models are for the same companies or countries over many years. The app has none that allows for one year following from the last.",
    "هذه النماذج للشركات أو الدول نفسها عبر سنوات كثيرة. وليس في البرنامج نموذج يراعي أن كل سنة تعتمد على ما قبلها.",
  ],
  instruments: [
    "The app has no such model. It rests on a column that changes the cause and reaches the result in no other way, and no analysis here takes such a column.",
    "ليس في البرنامج هذا النموذج. فهو يقوم على عمود يغير السبب ولا يصل إلى النتيجة من طريق آخر، ولا يوجد هنا تحليل يأخذ عمودًا كهذا.",
  ],
  learning: [
    "These learn to predict from many rows. The app explains and tests with models whose every number can be read, and has none of them.",
    "هذه الطرق تتعلم التنبؤ من صفوف كثيرة. أما البرنامج فيفسر ويختبر بنماذج يمكن قراءة كل رقم فيها، وليس فيه شيء منها.",
  ],
  weighing: [
    "These give weights to choices from the judgement of experts. The app has no such calculation.",
    "هذه الطرق تعطي البدائل أوزانًا من حكم الخبراء. وليس في البرنامج هذا الحساب.",
  ],
  envelopment: [
    "It compares units, such as banks or hospitals, by what they make of what they get. The app has no such calculation.",
    "يقارن هذا التحليل وحدات، مثل البنوك أو المستشفيات، بما تنتجه مما تحصل عليه. وليس في البرنامج هذا الحساب.",
  ],
  quantile: [
    "It asks about low and high results apart. The regressions of the app are about the average result, which is another question.",
    "يسأل عن النتائج المنخفضة والمرتفعة كلًّا على حدة. أما الانحدار في البرنامج فعن متوسط النتيجة، وهذا سؤال آخر.",
  ],
  canonical: [
    "It relates two whole sets of columns to each other. The app relates several columns to one result, or axes to one another, which are other questions.",
    "يربط مجموعتين كاملتين من الأعمدة ببعضهما. أما البرنامج فيربط عدة أعمدة بنتيجة واحدة، أو المحاور ببعضها، وهذه أسئلة أخرى.",
  ],
};
export const whyAbsent = (id: AbsentId, locale: "ar" | "en") => WHY[id][locale === "ar" ? 1 : 0];

const en = {
  /** Over the list, in a plan and beside a search. */
  title: "Methods that were named",
  byHand: "The app has it, but a plan of the assistant cannot hold it. Open it and choose its parts yourself.",
  inForm: "The app has it, but a step of a plan always takes the usual form of its analysis. You find this one in the form of the analysis.",
  mancova: "Multivariate analysis of covariance (MANCOVA)",
  kendall: "Kendall's tau-b",
  open: (name: string) => `Open “${name}”`,
  /** Where there is no button. */
  at: (name: string) => `It is on the page “Analysis”: “${name}”.`,
};
const ar: typeof en = {
  title: "طرق ذُكرت بالاسم",
  byHand: "هذا التحليل في البرنامج، لكن لا يمكن أن تضمه خطة المساعد. افتحه واختر أجزاءه بنفسك.",
  inForm: "هذا في البرنامج، لكن خطوة الخطة تأخذ دائمًا الصيغة المعتادة من تحليلها. وتجد هذا في نموذج التحليل نفسه.",
  mancova: "تحليل التباين المصاحب المتعدد (MANCOVA)",
  kendall: "معامل كندال (تاو-ب)",
  open: (name) => `افتح «${name}»`,
  at: (name) => `تجده في صفحة «التحليل»: «${name}».`,
};
export const notHereText = { en, ar };
