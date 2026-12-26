/** Texts for the same analysis in each group of a column, one after another. */
const en = {
  title: "For each group apart",
  example: "such as men alone, then women alone",
  hint: "The same analysis with the same choices runs once for the people of each group. Every group gets a result of its own in the list of results, with its name in the title.",
  caution: "A clear result in one group and none in another does not show that the groups differ. The more groups, the more easily one looks clear by chance. Each result names the analysis that compares them.",
  column: "Which column has the groups?",
  none: "No other column has two to twenty groups.",
  pairs: "The rows of this file are pairs of people, so they cannot be divided by the answer of one person.",
  first: "Finish the choices of the analysis first.",
  head: { group: "Group", people: "People", answered: "Complete answers" },
  tooSmall: (names: string) => `Left out, because fewer than two people are in it: ${names}.`,
  run: (n: number) => `Run it for ${n} groups`,
  running: (text: string) => `Calculating “${text}”...`,
  done: (n: number, of: number) => `Results made: ${n} of ${of} groups. They are in the list of results.`,
  refused: "No result for:",
  open: "Show the results",
};

const ar: typeof en = {
  title: "لكل مجموعة على حدة",
  example: "مثل الذكور وحدهم ثم الإناث وحدهن",
  hint: "يُجرى التحليل نفسه بالاختيارات نفسها مرة لأشخاص كل مجموعة. ولكل مجموعة نتيجة مستقلة في قائمة النتائج، واسمها في العنوان.",
  caution: "وضوح النتيجة في مجموعة وعدم وضوحها في أخرى لا يعني أن المجموعتين مختلفتان. وكلما زاد عدد المجموعات سهُل أن تبدو إحداها واضحة بالمصادفة. وكل نتيجة تذكر التحليل الذي يقارن بينها.",
  column: "أي عمود فيه المجموعات؟",
  none: "لا يوجد عمود آخر فيه من مجموعتين إلى عشرين مجموعة.",
  pairs: "كل صف في هذا الملف فيه شخصان، فلا يمكن تقسيم الصفوف حسب إجابة شخص واحد.",
  first: "أكمل اختيارات التحليل أولًا.",
  head: { group: "المجموعة", people: "عدد الأشخاص", answered: "إجابات كاملة" },
  tooSmall: (names) => `لن تُحسب، لأن فيها أقل من شخصين: ${names}.`,
  run: (n) => `شغّل التحليل لكل مجموعة (العدد ${n})`,
  running: (text) => `جارٍ حساب «${text}»...`,
  done: (n, of) => `النتائج التي حُسبت: ${n} من ${of}. وهي في قائمة النتائج.`,
  refused: "لا توجد نتيجة للمجموعات الآتية:",
  open: "اعرض النتائج",
};

export const apartText = { en, ar };
