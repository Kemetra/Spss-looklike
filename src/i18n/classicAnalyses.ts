/** Texts of the forms for two answers, two groupings, axes behind items, and the check-up of a regression. */
const en = {
  logistic: {
    outcome: "The result with two answers",
    none: "This file has no column with exactly two answers.",
    event: "Which answer are you asking about?",
    eventHint: "The result tells what makes this answer more or less likely.",
  },
  factorial: {
    outcome: "The number to compare",
    group: "The groups",
    second: "A second column of groups (optional)",
    noSecond: "None",
    covariates: "Hold number columns constant (optional)",
    covariatesHint: "For example the score before the programme. Only columns of amounts.",
    need: "Choose a second column of groups, or a column to hold constant.",
  },
  factors: {
    items: "The items, as people answered them",
    hint: "Choose the items of the whole questionnaire, or of the part whose axes you want to find.",
    count: "How many axes? (optional)",
    countHint: "Leave it empty and the app suggests a number. If your theory says how many, write it.",
    countWrong: "Write a whole number that is smaller than the number of items.",
    rotation: "May the axes be related to each other?",
    promax: "Yes, as most axes of a questionnaire are (Promax)",
    oblimin: "Yes, by the other common method (Direct Oblimin)",
    varimax: "No (Varimax)",
    none: "Do not rotate",
    extraction: "Method",
    axis: "Common factors (principal axis factoring)",
    components: "Principal components, SPSS's first choice",
  },
  checkup: {
    title: "Can this regression be trusted?",
    hint: "The app checks whether the regression suits your data, then takes away one person at a time to see whether anyone alone turns the answer. It removes nobody.",
    run: "Check it",
  },
};

const ar: typeof en = {
  logistic: {
    outcome: "النتيجة التي لها إجابتان",
    none: "لا يوجد في هذا الملف عمود له إجابتان فقط.",
    event: "أي الإجابتين تسأل عنها؟",
    eventHint: "النتيجة ستوضح ما الذي يزيد احتمال هذه الإجابة أو يقلله.",
  },
  factorial: {
    outcome: "الرقم الذي نقارنه",
    group: "المجموعات",
    second: "عمود مجموعات ثانٍ (اختياري)",
    noSecond: "بدون",
    covariates: "ثبّت أعمدة أرقام (اختياري)",
    covariatesHint: "مثال: الدرجة قبل البرنامج. أعمدة الكميات فقط.",
    need: "اختر عمود مجموعات ثانيًا، أو عمودًا تثبّته.",
  },
  factors: {
    items: "الفقرات كما أجاب عنها الناس",
    hint: "اختر فقرات الاستبيان كله، أو الجزء الذي تريد اكتشاف محاوره.",
    count: "كم محورًا؟ (اختياري)",
    countHint: "اتركه فارغًا ليقترح البرنامج العدد. وإذا كانت نظريتك تحدد العدد فاكتبه.",
    countWrong: "اكتب عددًا صحيحًا أقل من عدد الفقرات.",
    rotation: "هل يمكن أن ترتبط المحاور ببعضها؟",
    promax: "نعم، مثل أغلب محاور الاستبيانات (Promax)",
    oblimin: "نعم، بالطريقة الشائعة الأخرى (Direct Oblimin)",
    varimax: "لا (Varimax)",
    none: "بدون تدوير",
    extraction: "الطريقة",
    axis: "العوامل المشتركة (المحاور الأساسية Principal Axis)",
    components: "المكونات الأساسية، وهي الاختيار الأول في SPSS",
  },
  checkup: {
    title: "هل يمكن الثقة في هذا الانحدار؟",
    hint: "يتأكد البرنامج من أن الانحدار يناسب بياناتك، ثم يجرّب إبعاد كل شخص وحده ليرى هل يقلب أحدهم النتيجة. البرنامج لا يحذف أحدًا.",
    run: "اكشف عليه",
  },
};

export const classicText = { en, ar };
