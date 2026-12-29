import type { Choices } from "./analysisChoices";
import { KINDS } from "./analysisChoices";

/** Plain questions that lead to an analysis. Fixed rules: the same answers always lead to the same place. */
type Pair = readonly [en: string, ar: string];
type Kind = (typeof KINDS)[number];

export interface Advice {
  kind: Kind;
  /** Choices that the answers already settled. The person still picks the columns. */
  set?: Partial<Omit<Choices, "kind">>;
  why: Pair;
  /** What to look out for, or another analysis that may fit better. */
  also?: Pair;
}
export interface Question {
  ask: Pair;
  options: { text: Pair; example?: Pair; next: Question | Advice }[];
}

/** A number that was typed for another analysis is no number of people. */
const AFRESH = { known: "", shares: {} };

export const isAdvice = (x: Question | Advice): x is Advice => "kind" in x;

const describe: Question = {
  ask: ["What do you want to describe?", "ماذا تريد أن تصف؟"],
  options: [
    {
      text: ["My sample, or the answers to some questions", "العينة، أو الإجابات على بعض الأسئلة"],
      example: ["How many men and women, and the average age", "عدد الذكور والإناث، ومتوسط العمر"],
      next: { kind: "descriptives", why: ["It counts the answers and gives averages. No test is needed to describe the people you asked.", "يعد الإجابات ويحسب المتوسطات. ولا تحتاج إلى اختبار كي تصف من سألتهم."] },
    },
    {
      text: ["The items of an axis, one by one", "فقرات محور، واحدة واحدة"],
      example: ["Which item has the highest average?", "أي فقرة لها أعلى متوسط؟"],
      next: { kind: "item_table", why: ["It gives each item its mean, relative weight, rank and level, and the same for the axis.", "يعطي كل فقرة متوسطها ووزنها النسبي وترتيبها ومستواها، وكذلك المحور كله."], also: ["Make the axes first under “Prepare the questionnaire”.", "كوّن المحاور أولًا من «تجهيز الاستبيان»."] },
    },
    {
      text: ["A question where people chose several answers", "سؤال اختار فيه الشخص أكثر من إجابة"],
      example: ["Which of these apps do you use?", "أي هذه التطبيقات تستخدم؟"],
      next: {
        ask: ["How are the choices written in the file?", "كيف كُتبت الاختيارات في الملف؟"],
        options: [
          { text: ["Each choice in a column of its own", "كل اختيار في عمود"], next: { kind: "many_choices", set: { task: "ticks" }, why: ["It counts each choice, as a share of the people and as a share of all choices.", "يعد كل اختيار، كنسبة من الأشخاص وكنسبة من كل الاختيارات."] } },
          { text: ["All choices of a person in one cell", "كل اختيارات الشخص في خلية واحدة"], example: ["As Google Forms does", "كما تفعل نماذج Google"], next: { kind: "many_choices", set: { task: "list" }, why: ["It takes the cell apart, and then counts each choice.", "يفصل الاختيارات المكتوبة في الخلية، ثم يعد كل اختيار."] } },
        ],
      },
    },
    {
      text: ["What people prefer", "ما يفضله الناس"],
      next: {
        ask: ["How did people answer?", "كيف أجاب الأشخاص؟"],
        options: [
          { text: ["They put options in order", "رتبوا الخيارات"], next: { kind: "preferences", set: { task: "rank" }, why: ["It shows which option leads, by how much, and whether the order could be chance.", "يوضح أي خيار يتقدم وبأي قدر، وهل يمكن أن يكون الترتيب صدفة."] } },
          { text: ["They chose one of a few offers, each with several features", "اختاروا عرضًا من عدة عروض، لكل عرض مواصفات"], example: ["Two courses that differ in price, time and teacher", "دورتان تختلفان في السعر والوقت والمدرب"], next: { kind: "choices", why: ["A choice experiment shows which feature moves the choice most, and by how much.", "تجربة الاختيار توضح أي مواصفة تؤثر في الاختيار أكثر، وبأي قدر."], also: ["Make its questions first under “Before you collect”.", "صمّم أسئلتها أولًا من «قبل التوزيع»."] } },
          { text: ["They chose one of two, several times", "اختاروا واحدًا من اثنين، عدة مرات"], next: { kind: "preferences", set: { task: "pairs" }, why: ["Paired comparisons turn many small choices into one order (Bradley-Terry).", "المقارنات الزوجية تحول الاختيارات الصغيرة الكثيرة إلى ترتيب واحد (برادلي-تيري)."] } },
        ],
      },
    },
    {
      text: ["The population, from a sample that does not look like it", "المجتمع، من عينة لا تشبهه"],
      example: ["Too many women, or too few older people", "عدد الإناث أكبر من الحقيقة، أو كبار السن أقل"],
      next: { kind: "weighted", why: ["Weights give each group its real share, so averages and percentages speak of the population. They cannot correct what the known shares do not show.", "الأوزان تعطي كل مجموعة نسبتها الحقيقية، فتعبر المتوسطات والنسب عن المجتمع. لكنها لا تصحح ما لا تظهره النسب المعروفة."] },
    },
    {
      text: ["Whether the people who are missing differ from the others", "هل يختلف الغائبون عن غيرهم؟"],
      example: ["People who did not answer, or who left before the end", "من لم يجيبوا، أو من تركوا الدراسة قبل نهايتها"],
      next: {
        ask: ["What do you know about them?", "ماذا تعرف عنهم؟"],
        options: [
          { text: ["They answered something, and left the rest empty", "أجابوا عن شيء وتركوا الباقي فارغًا"], example: ["The test before, but not the one after", "الاختبار القبلي دون البعدي"], next: { kind: "who_missing", set: { ...AFRESH, task: "left" }, why: ["It compares those who left with those who stayed on what both have answered. What the others would have answered later stays unknown.", "يقارن من تركوا الدراسة بمن بقوا فيما أجاب عنه الطرفان. أما ما كانوا سيجيبون به بعد ذلك فيبقى غير معروف."] } },
          { text: ["How many people were asked", "عدد من وصلهم الاستبيان"], example: ["600 forms, 200 for each branch", "600 استمارة، 200 لكل فرع"], next: { kind: "who_missing", set: { ...AFRESH, task: "asked" }, why: ["It gives the response rate, and shows whether some groups answered less than others.", "يعطي نسبة الاستجابة، ويبيّن هل أجابت بعض المجموعات أقل من غيرها."] } },
          { text: ["The real percentages of the population", "نسب المجتمع الحقيقية"], next: { kind: "who_missing", set: { ...AFRESH, task: "population" }, why: ["It shows where the sample does not look like the population.", "يبيّن أين لا تشبه العينة المجتمع."] } },
          { text: ["Only when each person answered", "وقت إجابة كل شخص فقط"], next: { kind: "who_missing", set: { ...AFRESH, task: "late" }, why: ["People who answered late, or only after a reminder, give a hint about those who never did. It is no proof.", "من أجابوا متأخرين أو بعد تذكير يعطون إشارة إلى من لم يجيبوا، وليست دليلًا."] } },
        ],
      },
    },
    {
      text: ["Kinds of people whose answers are alike", "أنواع من الأشخاص تتشابه إجاباتهم"],
      example: ["Eager students, worried students, students who do not care", "طلاب متحمسون، وطلاب قلقون، وطلاب غير مهتمين"],
      next: { kind: "profiles", why: ["It looks for groups that no column names, from the answers alone.", "يبحث من الإجابات وحدها عن أنواع لا يسميها أي عمود في الملف."], also: ["It needs many people, a few hundred if possible. With fewer, the kinds change from sample to sample.", "يحتاج إلى عدد كبير، بضع مئات إن أمكن. ومع عدد أقل تتغير الأنواع من عينة إلى أخرى."] },
    },
    {
      text: ["Groups of people who are close in several numbers", "مجموعات من الأشخاص المتقاربين في عدة أرقام"],
      example: ["Hours of study, marks and age", "ساعات المذاكرة، والدرجات، والعمر"],
      next: { kind: "clusters", why: ["Cluster analysis puts people who are close together in one group, and first checks whether separate groups exist at all.", "التحليل العنقودي يجمع المتقاربين في مجموعة واحدة، ويفحص أولًا هل توجد مجموعات منفصلة أصلًا."] },
    },
  ],
};

const tool: Question = {
  ask: ["What do you want to know about your questionnaire?", "ماذا تريد أن تعرف عن الاستبيان؟"],
  options: [
    {
      text: ["Whether the items of an axis go together", "هل تتفق فقرات المحور مع بعضها؟"],
      example: ["Reliability, Cronbach's alpha", "الثبات، ألفا كرونباخ"],
      next: { kind: "reliability", why: ["It shows how well the items of one axis agree, and what happens without each of them.", "يعرض مدى اتفاق فقرات المحور الواحد، وما يحدث عند حذف كل فقرة."], also: ["Do one axis at a time.", "حلل كل محور وحده."] },
    },
    {
      text: ["The same, by halves of the axis or by omega", "نفس السؤال، بالتجزئة النصفية أو بمعامل أوميغا"],
      example: ["When the committee asks for more than alpha", "عندما تطلب اللجنة أكثر من معامل ألفا"],
      next: { kind: "steadiness", set: { task: "once" }, why: ["Omega does not ask that every item counts the same, as alpha does. Halves and Guttman's coefficients stand beside it.", "معامل أوميغا لا يشترط أن يكون لكل الفقرات نفس الوزن كما يشترط ألفا. وبجانبه التجزئة النصفية ومعاملات جتمان."] },
    },
    {
      text: ["Whether people answer the same way a second time", "هل يجيب الأشخاص بنفس الطريقة في المرة الثانية؟"],
      example: ["The questionnaire was given twice, two weeks apart", "طُبّق الاستبيان مرتين بينهما أسبوعان"],
      next: { kind: "steadiness", set: { task: "twice" }, why: ["Test-retest reliability compares the two scores of each person.", "الثبات بإعادة التطبيق يقارن بين درجتي كل شخص في المرتين."] },
    },
    {
      text: ["Which axes lie behind the items: I do not know them yet", "ما المحاور التي وراء الفقرات؟ لا أعرفها بعد"],
      example: ["A new questionnaire", "استبيان جديد"],
      next: { kind: "find_factors", why: ["It finds which items belong together, without you saying so first.", "يكتشف أي الفقرات تنتمي إلى بعضها، من غير أن تحدد ذلك مسبقًا."] },
    },
    {
      text: ["Whether the axes I planned fit the answers", "هل تناسب المحاور التي حددتها إجابات الناس؟"],
      example: ["A known scale, or axes from earlier studies", "مقياس معروف، أو محاور من دراسات سابقة"],
      next: { kind: "sem", set: { paths: [] }, why: ["Without arrows it is a confirmatory factor analysis: it tests the axes that you name.", "بدون أسهم يكون تحليلًا عامليًا توكيديًا: يختبر المحاور التي تحددها أنت."] },
    },
    {
      text: ["Whether the items mean the same to two groups", "هل تعني الفقرات نفس الشيء لمجموعتين؟"],
      example: ["Before comparing men and women, or two countries", "قبل المقارنة بين الذكور والإناث، أو بين بلدين"],
      next: { kind: "fairness", why: ["If a question means something else to one group, a difference in averages says little. This checks it first.", "إذا فهمت إحدى المجموعتين سؤالًا بمعنى آخر، فالفرق بين المتوسطات لا يدل على الكثير. هذا التحليل يفحص ذلك أولًا."] },
    },
    {
      text: ["Whether one way of answering stands behind everything", "هل طريقة الإجابة الواحدة وراء كل النتائج؟"],
      example: ["The same people answered all the axes at one time", "نفس الأشخاص أجابوا عن كل المحاور في وقت واحد"],
      next: { kind: "method_bias", why: ["It does Harman's test and looks at the overlap of the axes (common-method bias), and says how much these checks can miss.", "يحسب اختبار هارمان وتداخل المحاور (تحيز الطريقة المشتركة)، ويوضح ما قد لا تكشفه هذه الفحوص."] },
    },
    {
      text: ["What experts think of the items", "رأي الخبراء في الفقرات"],
      example: ["Eight professors marked each item as suitable or not", "ثمانية أساتذة حكموا على كل فقرة: مناسبة أم لا"],
      next: { kind: "raters", set: { rating: "experts" }, why: ["It counts how many experts found each item suitable, and compares that with guessing (content validity).", "يعد من وجد كل فقرة مناسبة من الخبراء، ويقارن ذلك بالتخمين (صدق المحتوى)."] },
    },
    {
      text: ["Who answered without reading", "من أجاب من غير قراءة؟"],
      next: { kind: "answer_signs", why: ["It points at answers that look careless, such as one answer all the way down. It removes nobody.", "يشير إلى الإجابات التي تبدو بلا اهتمام، مثل نفس الإجابة من أول الاستبيان إلى آخره. ولا يحذف أحدًا."] },
    },
    {
      text: ["Whether the questions of a test are good", "هل أسئلة الاختبار جيدة؟"],
      example: ["Questions with a right answer, such as an exam", "أسئلة لها إجابة صحيحة، مثل الامتحان"],
      next: { kind: "test_items", why: ["It shows how hard each question is, and whether it tells strong from weak students.", "يوضح صعوبة كل سؤال، وهل يميز بين الطالب القوي والضعيف."] },
    },
  ],
};

/** Said wherever an average and a rank could both be defended. */
const EITHER: Pair = [
  "Averages and ranks can both be defended here. Choose before you see the results, and say why in the thesis.",
  "يمكن الدفاع هنا عن المقارنة بالمتوسطات وعن المقارنة بالرتب. اختر قبل أن ترى النتائج، واذكر السبب في الرسالة.",
];
const ORDER_NEEDS_NUMBERS: Pair = [
  "If the answers are words, give them numbers in their order first, in step 1 of “Prepare the questionnaire”. The score of an axis with several items is usually compared by its average instead.",
  "إذا كانت الإجابات كلمات، فأعطها أولًا أرقامًا حسب ترتيبها من الخطوة 1 في «جهّز الاستبيان». أما درجة محور من عدة فقرات فالمعتاد أن تُقارن بمتوسطها.",
];

const howGrouped: Question = {
  ask: ["What divides the people into groups?", "ما الذي يقسم الأشخاص إلى مجموعات؟"],
  options: [
    {
      text: ["One column", "عمود واحد"],
      example: ["Men and women, or three faculties", "ذكور وإناث، أو ثلاث كليات"],
      next: { kind: "compare_groups", set: { paired: false, ranks: false }, why: ["It compares averages, with a method that does not need the groups to be equally spread or equally large.", "يقارن المتوسطات بطريقة لا تشترط تساوي التشتت ولا تساوي الأعداد في المجموعات."], also: EITHER },
    },
    {
      text: ["One column, but the groups are small and a few values are extreme", "عمود واحد، لكن المجموعات صغيرة وفيها قيم متطرفة"],
      next: { kind: "compare_groups", set: { paired: false, ranks: true }, why: ["It compares ranks, so one extreme value cannot pull the answer (Mann-Whitney, Kruskal-Wallis).", "يقارن الرتب، فلا تستطيع قيمة متطرفة واحدة أن تغير النتيجة (مان ويتني، وكروسكال واليس)."], also: ["Choose by the shape of the data and before you see the results, not by which test gives the smaller p.", "اختر حسب شكل البيانات وقبل أن ترى النتائج، وليس حسب الاختبار الذي يعطي قيمة احتمالية أصغر."] },
    },
    {
      text: ["Two columns together", "عمودان معًا"],
      example: ["Gender and faculty, and whether one changes the other", "النوع والكلية، وهل يغير أحدهما أثر الآخر"],
      next: { kind: "factorial", set: { covariates: [] }, why: ["Two-way analysis of variance shows each column, and whether the difference for one depends on the other.", "تحليل التباين الثنائي يعرض أثر كل عمود، وهل يتوقف الفرق في أحدهما على الآخر."] },
    },
    {
      text: ["One column, with something to hold constant", "عمود واحد، مع شيء يجب تثبيته"],
      example: ["Compare two classes, allowing for their marks before the course", "المقارنة بين فصلين مع مراعاة درجاتهم قبل البرنامج"],
      next: { kind: "factorial", set: { second: "" }, why: ["Analysis of covariance compares the groups as if they had started from the same place.", "تحليل التباين المصاحب يقارن المجموعات كأنها بدأت من نفس النقطة."] },
    },
  ],
};

const PAIRS_IN_ONE_ROW: Pair = [
  "Each person or pair needs one row, with the measurements side by side. If two people who belong together stand in two rows, step 3 of “Prepare the questionnaire” joins them. To compare them as two separate groups would lose the link between them.",
  "يجب أن يكون لكل شخص أو زوج صف واحد فيه القياسات متجاورة. وإذا كان الشخصان المرتبطان في صفين، فالخطوة 3 في «جهّز الاستبيان» تجمعهما. ومقارنتهما كمجموعتين منفصلتين تُضيع الصلة بينهما.",
];

const difference: Question = {
  ask: ["Who do you compare?", "بين من تقارن؟"],
  options: [
    {
      text: ["Different people in each group", "أشخاص مختلفون في كل مجموعة"],
      next: {
        ask: ["What do you compare between them?", "ما الذي تقارنه بينهم؟"],
        options: [
          { text: ["One number for each person", "رقم واحد لكل شخص"], example: ["Satisfaction, or a mark", "الرضا، أو درجة"], next: howGrouped },
          {
            text: ["Several numbers for each person", "عدة أرقام لكل شخص"],
            example: ["Marks in four subjects", "درجات أربع مواد"],
            next: {
              ask: ["What does your hypothesis ask about them?", "عن ماذا تسأل فرضيتك؟"],
              options: [
                {
                  text: ["Each number on its own", "كل رقم وحده"],
                  example: ["Do the groups differ in reading? And in writing?", "هل تختلف المجموعات في القراءة؟ وفي الكتابة؟"],
                  next: { kind: "outcomes", why: ["It repeats one comparison for every number in one table, and allows for how many were tried.", "يكرر نفس المقارنة لكل رقم في جدول واحد، ويراعي عدد المقارنات."] },
                },
                {
                  text: ["All of them together, as sides of one thing", "الأرقام كلها معًا، كجوانب لشيء واحد"],
                  example: ["Do the groups differ in language skills as a whole?", "هل تختلف المجموعات في مهارات اللغة ككل؟"],
                  next: { kind: "manova", why: ["Multivariate analysis of variance (MANOVA) tests all the numbers at once, then each of them with a correction.", "تحليل التباين المتعدد (MANOVA) يختبر كل الأرقام معًا، ثم كل رقم وحده مع التصحيح."] },
                },
              ],
            },
          },
          {
            text: ["An answer in words", "إجابة بالكلمات"],
            example: ["Do more women than men say yes?", "هل تقول «نعم» نسبة أكبر من الإناث؟"],
            next: { kind: "association", set: { askedTwice: false }, why: ["Words have no average. It compares percentages instead (chi-square, or Fisher when counts are small).", "الكلمات ليس لها متوسط، لذلك يقارن النسب (مربع كاي، أو فيشر عندما تكون الأعداد صغيرة)."] },
          },
          {
            text: ["One answer with an order, from low to high", "إجابة واحدة لها ترتيب، من الأقل إلى الأعلى"],
            example: ["Never, sometimes, always", "أبدًا، أحيانًا، دائمًا"],
            next: { kind: "compare_groups", set: { paired: false, ranks: true }, why: ["Nobody knows whether the steps between the answers are equal, so it compares their order (Mann-Whitney, Kruskal-Wallis).", "لا نعرف هل المسافات بين الإجابات متساوية، لذلك يقارن ترتيبها (مان ويتني، وكروسكال واليس)."], also: ORDER_NEEDS_NUMBERS },
          },
        ],
      },
    },
    {
      text: ["Groups, each measured more than once", "مجموعات قيست كل منها أكثر من مرة"],
      example: ["A taught group and a control group, before and after", "مجموعة تجريبية وأخرى ضابطة، قبل وبعد"],
      next: { kind: "mixed_design", why: ["It asks whether one group changed more than the other. The change of one group alone cannot answer that.", "يسأل هل تغيرت مجموعة أكثر من الأخرى. وتغير مجموعة واحدة وحدها لا يجيب عن ذلك."] },
    },
    {
      text: ["The same people more than once, or pairs", "نفس الأشخاص أكثر من مرة، أو أزواج"],
      example: ["Before and after a course, or a manager and the deputy", "قبل البرنامج وبعده، أو المدير ونائبه"],
      next: {
        ask: ["What was measured each time?", "ما الذي قيس في كل مرة؟"],
        options: [
          { text: ["A number: did it change?", "رقم: هل تغير؟"], next: { kind: "repeated", set: { ranks: false }, why: ["Each person is compared with themselves, so differences between people do not get in the way.", "يقارن كل شخص بنفسه، فلا تؤثر الاختلافات بين الأشخاص."], also: PAIRS_IN_ONE_ROW } },
          { text: ["A number, with few people or extreme values", "رقم، مع عدد قليل أو قيم متطرفة"], next: { kind: "repeated", set: { ranks: true }, why: ["It compares ranks for the same people (Wilcoxon, Friedman), so one extreme value cannot pull the answer.", "يقارن الرتب عند نفس الأشخاص (ويلكوكسون، وفريدمان)، فلا تغير قيمة متطرفة واحدة النتيجة."] } },
          { text: ["A number, three times or more: who went up, and why?", "رقم، ثلاث مرات أو أكثر: من ارتفع؟ ولماذا؟"], next: { kind: "growth", why: ["It gives every person a line of their own, and shows what goes with a steeper one.", "يعطي كل شخص خطًا خاصًا به، ويعرض ما يرتبط بالارتفاع الأسرع."] } },
          { text: ["Yes or no, two times", "نعم أو لا، مرتين"], next: { kind: "association", set: { askedTwice: true }, why: ["It counts who changed their answer, in each direction (McNemar).", "يعد من غيّر إجابته في كل اتجاه (ماكنيمار)."] } },
          { text: ["One answer with an order, from low to high", "إجابة واحدة لها ترتيب، من الأقل إلى الأعلى"], example: ["Never, sometimes, always", "أبدًا، أحيانًا، دائمًا"], next: { kind: "repeated", set: { ranks: true }, why: ["It compares the order of the answers of the same people (Wilcoxon, Friedman), because the steps between answers may not be equal.", "يقارن ترتيب إجابات نفس الأشخاص (ويلكوكسون، وفريدمان)، لأن المسافات بين الإجابات قد لا تكون متساوية."], also: ORDER_NEEDS_NUMBERS } },
          { text: ["Yes or no, three times or more", "نعم أو لا، ثلاث مرات أو أكثر"], next: { kind: "repeated", set: { ranks: true }, why: ["It asks whether the share of yes changed. With 1 for yes and 0 for no, Friedman's test is Cochran's Q test.", "يسأل هل تغيرت نسبة «نعم». فإذا كتبت «نعم» 1 و«لا» 0، كان اختبار فريدمان هو اختبار كوكران Q."], also: ["If the answers are words, give them the numbers 1 and 0 first, in step 1 of “Prepare the questionnaire”.", "إذا كانت الإجابات كلمات، فأعطها أولًا الرقمين 1 و0 من الخطوة 1 في «جهّز الاستبيان»."] } },
          { text: ["A relationship: is it stronger for one of the two people of a pair?", "علاقة: هل هي أقوى عند أحد طرفي الزوج؟"], example: ["Does trust go with satisfaction more for the manager than for the deputy?", "هل ترتبط الثقة بالرضا عند المدير أكثر من نائبه؟"], next: { kind: "pair_links", why: ["Both people of a pair stand in one model, so the difference between their relationships gets a test of its own.", "يوجد طرفا الزوج في نموذج واحد، لذلك يكون للفرق بين علاقتيهما اختبار خاص به."] } },
        ],
      },
    },
    {
      text: ["My sample, with a number known from elsewhere", "عينتي مع رقم معروف من مصدر آخر"],
      example: ["The national average, or the middle of the scale", "المتوسط العام، أو منتصف المقياس"],
      next: {
        ask: ["What is the known number?", "ما هو الرقم المعروف؟"],
        options: [
          { text: ["An average", "متوسط"], next: { kind: "known_number", set: { task: "mean" }, why: ["A one-sample t-test says whether the average of the sample is clearly different from the known one.", "اختبار ت لعينة واحدة يوضح هل يختلف متوسط العينة بوضوح عن المتوسط المعروف."] } },
          { text: ["A percentage", "نسبة مئوية"], next: { kind: "known_number", set: { task: "share" }, why: ["The binomial test compares the share of one answer with the known share.", "اختبار ذات الحدين يقارن نسبة إجابة واحدة بالنسبة المعروفة."] } },
        ],
      },
    },
    {
      text: ["A series of numbers before and after something new", "سلسلة أرقام قبل شيء جديد وبعده"],
      example: ["Accidents each month, before and after a law", "عدد الحوادث كل شهر، قبل صدور قانون وبعده"],
      next: { kind: "trend_change", why: ["It carries on the line from before the change, and asks whether the numbers left it.", "يمد الخط الذي كان قبل التغيير، ويسأل هل ابتعدت الأرقام عنه."] },
    },
  ],
};

const TOGETHER: Pair = [
  "One analysis with all factors, and one analysis for each factor alone, answer two different questions. Alone, a factor also carries what belongs to the others. Decide which one your hypothesis asks before you see the results.",
  "تحليل واحد يجمع كل العوامل، وتحليل منفصل لكل عامل، يجيبان عن سؤالين مختلفين. فالعامل وحده يحمل معه ما يعود إلى غيره. حدد أيهما تسأل عنه فرضيتك قبل أن ترى النتائج.",
];

const severalFactors: Question = {
  ask: ["What is the result like?", "ما شكل النتيجة؟"],
  options: [
    {
      text: ["A number", "رقم"],
      example: ["Satisfaction, or a mark", "الرضا، أو درجة"],
      next: {
        ask: ["Which of these describes your question best?", "أي وصف أقرب إلى سؤالك؟"],
        options: [
          { text: ["How each factor goes with the result, the others held constant", "ما علاقة كل عامل بالنتيجة مع تثبيت الباقي؟"], next: { kind: "regression", why: ["Multiple regression looks at all factors at once, so that each one is not credited with the work of another.", "الانحدار المتعدد ينظر إلى العوامل معًا، فلا يُنسب إلى عامل ما يعود إلى عامل آخر."], also: TOGETHER } },
          { text: ["What my factors add to what is known already", "ماذا تضيف عواملي إلى ما هو معروف من قبل؟"], example: ["Age and gender first, then my factors", "العمر والنوع أولًا، ثم عواملي"], next: { kind: "blocks", why: ["Hierarchical regression lets the factors in by steps and shows what each step adds.", "الانحدار الهرمي يُدخل العوامل على خطوات، ويعرض ما تضيفه كل خطوة."] } },
          { text: ["Which factor matters most", "أي العوامل أهم؟"], next: { kind: "importance", why: ["It shares what the factors explain together among them, and says how sure the order is.", "يوزع ما تفسره العوامل معًا عليها، ويوضح مدى الثقة في الترتيب."] } },
          { text: ["What a high result cannot do without", "ما الذي لا تظهر النتيجة العالية من دونه؟"], example: ["Is enough training a must for high performance?", "هل التدريب الكافي شرط للأداء العالي؟"], next: { kind: "must_have", why: ["It looks for an empty corner: high results that nobody reached without enough of a factor.", "يبحث عن ركن خالٍ: نتيجة عالية لم يصل إليها أحد من دون قدر كافٍ من العامل."] } },
          { text: ["Which combinations lead to a high result", "أي خلطات تؤدي إلى نتيجة عالية؟"], example: ["Training with support, or experience alone", "تدريب مع دعم، أو خبرة وحدها"], next: { kind: "recipes", why: ["It allows several ways to the same result, where a factor may only help next to another.", "يسمح بعدة طرق إلى نفس النتيجة، وقد يفيد العامل مع غيره فقط."], also: ["You decide from which value a person counts as high, so have a reason for it.", "أنت من يحدد القيمة التي يُعد الشخص عندها مرتفعًا، فليكن لها سبب."] } },
          { text: ["The same, but many people left answers empty", "نفس السؤال، لكن كثيرين تركوا إجابات فارغة"], next: { kind: "missing_answers", why: ["It keeps the people with gaps and allows for the doubt that the gaps bring.", "يحتفظ بمن تركوا إجابات فارغة، ويراعي الشك الذي تسببه."] } },
          { text: ["The people come from classes, schools or companies", "الأشخاص موزعون على فصول أو مدارس أو شركات"], next: { kind: "nested", why: ["People of one place are alike. Ignoring that makes results look surer than they are.", "أشخاص المكان الواحد يتشابهون، وتجاهل ذلك يجعل النتائج تبدو مؤكدة أكثر من حقيقتها."] } },
        ],
      },
    },
    {
      text: ["One of two answers", "واحدة من إجابتين"],
      example: ["Passed or failed", "نجح أو رسب"],
      next: { kind: "logistic", why: ["Logistic regression is made for a result with two answers. It says how the chances change with each factor.", "الانحدار اللوجستي مصمم لنتيجة لها إجابتان، ويوضح كيف يتغير الاحتمال مع كل عامل."] },
    },
    {
      text: ["One of three answers or more", "واحدة من ثلاث إجابات أو أكثر"],
      next: {
        ask: ["Do the answers have an order?", "هل للإجابات ترتيب؟"],
        options: [
          { text: ["Yes, from low to high", "نعم، من الأقل إلى الأعلى"], example: ["Low, middle, high", "منخفض، متوسط، مرتفع"], next: { kind: "many_answers", set: { task: "ordered" }, why: ["Ordinal regression uses the order of the answers without treating them as amounts.", "الانحدار الترتيبي يستفيد من ترتيب الإجابات دون أن يعاملها ككميات."] } },
          { text: ["No, they are only names", "لا، هي أسماء فقط"], example: ["Which faculty, or which way of travel", "أي كلية، أو أي وسيلة مواصلات"], next: { kind: "many_answers", set: { task: "unordered" }, why: ["Multinomial regression compares each answer with one that you choose.", "الانحدار المتعدد الحدود يقارن كل إجابة بإجابة تختارها."] } },
        ],
      },
    },
    {
      text: ["How many times something happened", "عدد مرات حدوث شيء"],
      example: ["Days absent, visits, mistakes", "أيام الغياب، أو الزيارات، أو الأخطاء"],
      next: { kind: "counts", why: ["Counts cannot go below zero and are often small. Poisson regression and its wider relative are made for them.", "الأعداد لا تقل عن الصفر وغالبًا ما تكون صغيرة، وانحدار بواسون وانحدار ذي الحدين السالب مصممان لها."] },
    },
    {
      text: ["How long until something happened", "الوقت الذي مر حتى حدث شيء"],
      example: ["Months until people left their work", "عدد الشهور حتى ترك الأشخاص العمل"],
      next: { kind: "waiting", why: ["Survival analysis also uses the people to whom it has not happened yet, instead of leaving them out.", "تحليل البقاء يستفيد أيضًا ممن لم يحدث لهم ذلك بعد، بدلًا من استبعادهم."] },
    },
  ],
};

const special: Question = {
  ask: ["What do you want to know about the relationship?", "ماذا تريد أن تعرف عن العلاقة؟"],
  options: [
    { text: ["Whether it passes through something in between", "هل تمر من خلال شيء بينهما؟"], example: ["Ease → satisfaction → staying", "السهولة ← الرضا ← الاستمرار"], next: { kind: "mediation", why: ["It separates the part that goes through the middle column from the rest.", "يفصل الجزء الذي يمر بالعمود الأوسط عن الباقي."], also: ["The order of the columns is your claim. Data from one point in time cannot settle it.", "ترتيب الأعمدة افتراض منك، ولا تكفي بيانات جُمعت مرة واحدة لحسمه."] } },
    { text: ["Whether it is stronger for some people", "هل تكون أقوى عند بعض الناس؟"], example: ["Stronger for men than for women", "أقوى عند الذكور منها عند الإناث"], next: { kind: "moderation", why: ["It tests whether the relationship changes with a third column.", "يختبر هل تتغير العلاقة حسب عمود ثالث."] } },
    { text: ["Whether it changes after some point", "هل تتغير بعد نقطة معينة؟"], example: ["More hours help, up to a limit", "زيادة الساعات تفيد حتى حد معين"], next: { kind: "turning", why: ["It looks for the point where the line bends, and tests whether there is one.", "يبحث عن النقطة التي ينحني عندها الخط، ويختبر هل توجد فعلًا."] } },
    { text: ["Whether two people, or two measurements, have to agree", "هل يجب أن يتفق شخصان أو قياسان؟"], example: ["A manager's and a worker's view of the same work", "رأي المدير ورأي الموظف في نفس العمل"], next: { kind: "agreement", why: ["It asks whether the result is better when the two agree, without subtracting one from the other.", "يسأل هل تكون النتيجة أفضل عندما يتفق الاثنان، من غير طرح أحدهما من الآخر."] } },
  ],
};

const wholeModel: Question = {
  ask: ["What is the model for?", "ما الغرض من النموذج؟"],
  options: [
    { text: ["To test a theory: does the whole model fit the data?", "اختبار نظرية: هل يطابق النموذج كله البيانات؟"], example: ["As in AMOS", "كما في AMOS"], next: { kind: "sem", why: ["It tests the axes and the arrows together, and says how well the whole model fits.", "يختبر المحاور والأسهم معًا، ويوضح مدى مطابقة النموذج كله."], also: ["It needs a larger sample, usually 200 people or more.", "يحتاج إلى عينة أكبر، والمعتاد 200 شخص أو أكثر."] } },
    { text: ["To explain and predict a result", "تفسير نتيجة والتنبؤ بها"], example: ["As in SmartPLS", "كما في SmartPLS"], next: { kind: "pls", why: ["It aims at explaining as much of the result as possible.", "هدفه أن يفسر أكبر قدر ممكن من النتيجة."] } },
    { text: ["To find out what I should hold constant", "معرفة ما يجب تثبيته"], example: ["You draw what affects what", "ترسم أنت ما يؤثر في ماذا"], next: { kind: "cause_map", why: ["From your drawing, the app says which columns to hold constant and which to leave alone.", "من رسمك يحدد البرنامج الأعمدة التي يجب تثبيتها والتي يجب تركها."] } },
  ],
};

const relationship: Question = {
  ask: ["What goes together with what?", "ما الذي يرتبط بماذا؟"],
  options: [
    {
      text: ["Two or more numbers, none of them a result of the others", "رقمان أو أكثر، ولا يوجد بينها نتيجة للباقي"],
      example: ["Hours of study and marks", "ساعات المذاكرة والدرجات"],
      next: {
        ask: ["What do the numbers look like?", "ما شكل الأرقام؟"],
        options: [
          { text: ["Ordinary amounts or scores", "كميات أو درجات عادية"], next: { kind: "correlation", set: { method: "pearson" }, why: ["Pearson's correlation shows how closely two amounts follow a straight line.", "ارتباط بيرسون يوضح مدى اقتراب العلاقة بين كميتين من خط مستقيم."] } },
          { text: ["Ranks, answers from low to high, or a few extreme values", "رتب، أو إجابات من الأقل إلى الأعلى، أو فيها قيم متطرفة"], next: { kind: "correlation", set: { method: "spearman" }, why: ["Spearman's correlation uses the order only, so extreme values cannot pull it.", "ارتباط سبيرمان يعتمد على الترتيب فقط، فلا تؤثر فيه القيم المتطرفة."], also: ORDER_NEEDS_NUMBERS } },
          { text: ["A third thing may be behind both", "قد يكون وراءهما شيء ثالث"], example: ["Do the two go together among people of the same age?", "هل يرتبطان عند من لهم نفس العمر؟"], next: { kind: "partial", why: ["Partial correlation shows the relationship that is left among people who are alike in the third thing.", "الارتباط الجزئي يعرض العلاقة الباقية بين أشخاص متشابهين في الشيء الثالث."] } },
        ],
      },
    },
    {
      text: ["Two questions answered in words", "سؤالان إجاباتهما بالكلمات"],
      example: ["Gender and opinion", "النوع والرأي"],
      next: {
        ask: ["What do you want to see?", "ماذا تريد أن ترى؟"],
        options: [
          { text: ["Whether they go together, and how strongly", "هل يرتبطان؟ وبأي قوة؟"], next: { kind: "association", set: { askedTwice: false }, why: ["It compares percentages, and says how strong the link is (chi-square and Cramér's V).", "يقارن النسب ويوضح قوة العلاقة (مربع كاي ومعامل كرامر)."] } },
          { text: ["Which answers go together, on one drawing", "أي الإجابات تجتمع معًا، في رسم واحد"], example: ["Two questions with many answers", "سؤالان لهما إجابات كثيرة"], next: { kind: "answer_map", why: ["Correspondence analysis draws the answers, and a table says which pairs are surer than chance.", "تحليل المراسلات يرسم الإجابات، ويوضح جدول معه أي الأزواج أوضح من الصدفة."] } },
        ],
      },
    },
    { text: ["Several factors and one result", "عدة عوامل ونتيجة واحدة"], next: severalFactors },
    { text: ["Two things, and a question about their relationship", "شيئان، وسؤال عن العلاقة بينهما"], example: ["Through what, for whom, until when", "من خلال ماذا، وعند من، وإلى أي حد"], next: special },
    { text: ["Many things with arrows between them", "أشياء كثيرة بينها أسهم"], example: ["The model of the study", "نموذج الدراسة"], next: wholeModel },
  ],
};

const judges: Question = {
  ask: ["What did they give to each thing they judged?", "ماذا أعطى كل منهم لكل شيء حكم عليه؟"],
  options: [
    { text: ["A name without an order", "اسمًا بلا ترتيب"], example: ["The kind of a mistake", "نوع الخطأ"], next: { kind: "raters", set: { rating: "names" }, why: ["Kappa counts the agreement that is left after what guessing would give.", "معامل كابا يحسب الاتفاق بعد خصم ما قد ينتج عن الصدفة."] } },
    { text: ["A level, from low to high", "مستوى من الأقل إلى الأعلى"], example: ["Weak, good, excellent", "ضعيف، جيد، ممتاز"], next: { kind: "raters", set: { rating: "ordered" }, why: ["It counts a near miss as less serious than a wide one.", "يعد الاختلاف القريب أقل خطورة من الاختلاف البعيد."] } },
    { text: ["A mark or an amount", "درجة أو كمية"], next: { kind: "raters", set: { rating: "amounts" }, why: ["The intraclass correlation says how much of the marks comes from the thing itself and not from who judged it.", "معامل الارتباط داخل الفئات يوضح كم من الدرجة يعود إلى الشيء نفسه وليس إلى من حكم عليه."] } },
    { text: ["Codes for written answers, by two readers", "رموزًا لإجابات مكتوبة، من قارئين"], example: ["Which ideas does each answer mention?", "أي الأفكار تذكرها كل إجابة؟"], next: { kind: "readers", why: ["It compares two readers idea by idea, several columns at once.", "يقارن بين القارئين فكرة فكرة، في عدة أعمدة مرة واحدة."] } },
  ],
};

export const CHOOSER: Question = {
  ask: ["What do you want to know?", "ماذا تريد أن تعرف؟"],
  options: [
    { text: ["What my data look like", "شكل بياناتي"], example: ["Counts, percentages, averages", "أعداد ونسب ومتوسطات"], next: describe },
    { text: ["Whether there is a difference", "هل يوجد فرق؟"], example: ["Between groups, or before and after", "بين مجموعات، أو قبل وبعد"], next: difference },
    { text: ["Whether things go together", "هل ترتبط الأشياء ببعضها؟"], example: ["Relationships, factors, a model", "علاقات، وعوامل، ونموذج"], next: relationship },
    { text: ["Whether my questionnaire is good", "هل الاستبيان جيد؟"], example: ["Reliability, axes, opinion of experts", "الثبات، والمحاور، ورأي الخبراء"], next: tool },
    { text: ["Whether people who judged the same things agree", "هل يتفق من حكموا على نفس الأشياء؟"], next: judges },
    { text: ["Which of two theories fits better", "أي النظريتين أنسب للبيانات؟"], next: { kind: "theories", why: ["You write what each theory expects, and the app says which one the data support more, and by how much.", "تكتب ما تتوقعه كل نظرية، ويوضح البرنامج أيهما تؤيدها البيانات أكثر، وبأي قدر."] } },
  ],
};

/** Where a list of answers leads, by their places. */
export const follow = (answers: number[]): Question | Advice =>
  answers.reduce<Question | Advice>((at, i) => (isAdvice(at) ? at : at.options[i].next), CHOOSER);
