/** Texts of the "How we checked the numbers" page. The numbers themselves are in `checks.json`. */
const en = {
  title: "How we checked the numbers",
  subtitle: "Every calculation is done by R, a statistics program used in universities worldwide. We gave the app examples with known answers and compared the numbers. You can repeat the comparison here, on your own computer.",
  run: "Repeat the check on this computer",
  progress: (n: number, of: number) => `Checking example ${n} of ${of}...`,
  allAgree: (n: number, r: string, app: string, when: string) =>
    `All ${n} numbers agree. Calculated on this computer with R ${r} and app version ${app}, ${when}.`,
  someDiffer: (bad: number, n: number) =>
    `${bad} of ${n} numbers do not agree on this computer. Do not rely on the matching analyses until this is solved. The table shows which ones.`,
  save: "Save to Word",
  headers: { what: "Number", expected: "Known answer", got: "This computer", verdict: "Result" },
  agrees: "Agrees",
  differs: "Differs",
  noValue: "none",
  source: "Source",
  groups: {
    nist: {
      title: "Certified answers from NIST",
      text: "NIST is the United States standards institute. It publishes difficult examples with certified answers, so that anyone can test a statistics program. We accept a difference of at most 1 in 100 million.",
    },
    spss: {
      title: "Answers printed by SPSS",
      text: "Most examples come from a statistics textbook (Hays, 1974), for which the JASP team published the output of SPSS 26. The others come from two universities (UCLA and Portland State) and a statistics help site that published the output of their own copy of SPSS. Our numbers must agree in every digit they printed. For the t-test between two groups the JASP team published only the averages, spreads and group sizes, so we built two groups with exactly those values.",
    },
    amos: {
      title: "Answers printed by AMOS",
      text: "The user's guide of IBM SPSS Amos prints the results of a study of 932 people (Wheaton and others, 1977), but only the covariances of the answers. We built 932 made-up people with those covariances. Our numbers must agree in every digit the guide prints.",
    },
    stata: {
      title: "Answers printed by Stata",
      text: "The code companion of the textbook “Causal Inference: What If” (Hernán and Robins) prints what Stata says about 1,629 smokers of a United States health survey, and who of them could not be weighed again in 1982. We use three columns of the same public data. Our numbers must agree in every digit it prints.",
    },
    python: {
      title: "A second calculation in Python",
      text: "For analyses without a published example, we calculated the answers a second time with another program, Python, on the app's sample questionnaire, on published measurements, or on made-up answers with gaps. They must agree in every decimal shown.",
    },
  },
  limitsTitle: "What this does not show",
  limits: [
    "It shows agreement for the numbers in these tables. It does not show that every number in the app equals SPSS.",
    "Not yet compared with another program: p-values adjusted for several correlations (Holm), the variance inflation factor (VIF), standardised alpha, and frequency tables.",
    "SPSS and the app do not always choose the same method. After Kruskal-Wallis, Friedman or repeated measures, and in the sign test and McNemar, the app shows SPSS's number beside its own, marked “as in SPSS”. Those extra numbers follow the formulas IBM published; they are not in the tables above.",
    "Tables follow SPSS's order and names. For more than two groups the app shows Tukey's comparisons, which assume equal spread, and then Games-Howell, which do not. The written sentence uses Games-Howell.",
    "Correct arithmetic does not mean the right analysis was chosen. That remains a decision for you and your supervisor.",
  ],
};

const ar: typeof en = {
  title: "كيف تأكدنا من الأرقام",
  subtitle: "كل الحسابات يقوم بها R، وهو برنامج إحصاء تستخدمه الجامعات حول العالم. أعطينا البرنامج أمثلة إجاباتها معروفة وقارنّا الأرقام. يمكنك إعادة المقارنة هنا على جهازك.",
  run: "أعد المقارنة على هذا الجهاز",
  progress: (n, of) => `جارٍ فحص المثال ${n} من ${of}...`,
  allAgree: (n, r, app, when) => `كل الأرقام متطابقة، وعددها ${n}. تم الحساب على هذا الجهاز ببرنامج R إصدار ${r} وإصدار البرنامج ${app}، ${when}.`,
  someDiffer: (bad, n) =>
    `عدد الأرقام غير المتطابقة على هذا الجهاز: ${bad} من ${n}. لا تعتمد على هذه التحليلات حتى تُحل المشكلة. الجدول يوضح أيها.`,
  save: "احفظ في Word",
  headers: { what: "الرقم", expected: "الإجابة المعروفة", got: "على هذا الجهاز", verdict: "النتيجة" },
  agrees: "متطابق",
  differs: "مختلف",
  noValue: "لا يوجد",
  source: "المصدر",
  groups: {
    nist: {
      title: "إجابات معتمدة من معهد NIST",
      text: "معهد NIST هو معهد المعايير الأمريكي. ينشر أمثلة صعبة بإجابات معتمدة ليختبر بها أي شخص برامج الإحصاء. أقصى فرق نقبله هو 1 من 100 مليون.",
    },
    spss: {
      title: "إجابات أخرجها برنامج SPSS",
      text: "معظم الأمثلة من كتاب إحصاء (Hays, 1974) نشر فريق برنامج JASP نتائجها من SPSS 26. وباقي الأمثلة من جامعتي UCLA وبورتلاند ستيت ومن موقع يشرح الإحصاء، وكلهم نشروا نتائج نسخة SPSS لديهم. يجب أن تتطابق أرقامنا في كل رقم عشري نشروه. في اختبار ت بين مجموعتين نشر فريق JASP المتوسطات والانحرافات وأعداد المجموعتين فقط، فكوّنّا مجموعتين لهما هذه القيم نفسها بالضبط.",
    },
    amos: {
      title: "إجابات مطبوعة في دليل برنامج AMOS",
      text: "يطبع دليل برنامج IBM SPSS Amos نتائج دراسة على 932 شخصًا (Wheaton وآخرون، 1977)، لكنه يذكر تغاير الإجابات فقط. لذلك كوّنّا 932 شخصًا افتراضيًا لهم هذا التغاير نفسه. يجب أن تتطابق أرقامنا في كل رقم عشري مطبوع في الدليل.",
    },
    stata: {
      title: "إجابات أخرجها برنامج Stata",
      text: "تعرض الصفحات المرافقة لكتاب «Causal Inference: What If» (Hernán وRobins) نتائج برنامج Stata عن 1,629 مدخنًا في مسح صحي أمريكي، ومن منهم لم يُقس وزنهم مرة أخرى عام 1982. نستخدم ثلاثة أعمدة من هذه البيانات المنشورة نفسها. يجب أن تتطابق أرقامنا في كل رقم عشري منشور.",
    },
    python: {
      title: "حساب ثانٍ ببرنامج Python",
      text: "التحليلات التي لم نجد لها مثالًا منشورًا حسبنا إجاباتها مرة ثانية ببرنامج آخر هو Python، على الاستبيان التجريبي الموجود في البرنامج، أو على قياسات منشورة، أو على إجابات خيالية فيها نقص. يجب أن تتطابق في كل الأرقام العشرية المعروضة.",
    },
  },
  limitsTitle: "ما لا تثبته هذه الصفحة",
  limits: [
    "تثبت الصفحة تطابق الأرقام الموجودة في هذه الجداول، ولا تثبت أن كل رقم في البرنامج يساوي رقم SPSS.",
    "أرقام لم نقارنها ببرنامج آخر بعد: القيمة الاحتمالية المعدلة عند حساب عدة ارتباطات (هولم)، ومعامل تضخم التباين، وألفا المعيارية، وجداول التكرارات.",
    "لا يختار SPSS والبرنامج الطريقة نفسها دائمًا. بعد كروسكال واليس وفريدمان والقياسات المتكررة، وفي اختبار الإشارة وماكنيمار، يعرض البرنامج رقم SPSS بجانب رقمه ومكتوب عليه «كما في SPSS». هذه الأرقام الإضافية محسوبة بالمعادلات التي نشرتها IBM، وليست ضمن الجداول أعلاه.",
    "ترتيب الجداول وأسماؤها كما في SPSS. مع أكثر من مجموعتين يعرض البرنامج مقارنات توكي، وهي تفترض تساوي التباين، ثم جيمس-هاول، وهي لا تفترضه. الجملة المكتوبة تعتمد على جيمس-هاول.",
    "صحة الحساب لا تعني أن التحليل المختار مناسب. هذا القرار لك ولمشرفك.",
  ],
};
export const numberChecksText = { en, ar };
