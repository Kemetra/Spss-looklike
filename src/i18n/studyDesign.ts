import type { Rows } from "../types/dataAnalysis";

/** Texts of the question how the answers were collected, and of what the answer means for an analysis. */
const en = {
  title: "How were these answers collected?",
  hint: "The right analysis depends on this. Only you know it: the app can see a sign in the file, but it takes nothing for granted.",
  rows: {
    apart: ["Every row is another person, and they have nothing to do with each other", "Such as a form that many people filled in, each on their own."],
    pairs: ["Some rows are pairs", "Such as the manager and the deputy of one branch, or the mother and the father of one family."],
    times: ["The same people stand in several rows, once for each time", "Such as before and after a programme."],
    places: ["The people come from places that were chosen", "Such as 20 schools, and then the students of each."],
  } satisfies Record<Rows, [string, string]>,
  unit: {
    pairs: "The column that names the pair, such as the branch",
    times: "The column that names the person",
    places: "The column that names the place",
  } satisfies Record<Exclude<Rows, "apart">, string>,
  noUnit: "No column says it",
  noUnitHint: "Then the app cannot see which rows go together. It says so beside every result that this can change.",
  choose: "Choose...",
  save: "Save the answer",
  change: "Change the answer",
  keep: "Leave it as it was",
  forget: "Take the answer back",
  sign: (unit: string) => `Several rows have the same “${unit}”. Do they go together, such as two people of one “${unit}” or one person at two times?`,
  shared: (shared: number, rows: number, units: number) => `${shared} of ${rows} rows share theirs with another row. Different ones: ${units}.`,
  nobody: (unit: string) => `No two rows have the same “${unit}”, so nothing in this file goes together by it. Look at the column again.`,
  toJoin: "Put them in one row (step 3)",
  unsaid: "not said yet",
  noEvidence: "no evidence, because the test does not suit the way the answers were collected",
  unfit: "You said that these rows go together. This analysis takes every row for somebody who has nothing to do with the others, so its result will not count for or against a hypothesis. You can still run it to look at the data.",
  places: "You said that these people come from places. This analysis does not allow for people of one place being alike, so its intervals and p-values can look surer than they are. What is the same for a whole place, such as the type of a school, will not count for or against a hypothesis.",
  useNested: "Use “People inside places”",
};

const ar: typeof en = {
  title: "كيف جُمعت هذه الإجابات؟",
  hint: "التحليل المناسب يعتمد على ذلك. وأنت وحدك تعرف الإجابة: قد يرى البرنامج علامة في الملف، لكنه لا يفترض شيئًا.",
  rows: {
    apart: ["كل صف لشخص مختلف، ولا علاقة بين الأشخاص", "مثل نموذج ملأه عدد كبير من الناس، كل واحد وحده."],
    pairs: ["بعض الصفوف أزواج", "مثل مدير الفرع ونائبه، أو الأم والأب في الأسرة الواحدة."],
    times: ["نفس الأشخاص في عدة صفوف، صف عن كل مرة", "مثل قبل البرنامج وبعده."],
    places: ["الأشخاص من أماكن تم اختيارها", "مثل اختيار 20 مدرسة، ثم سؤال طلاب كل مدرسة."],
  },
  unit: {
    pairs: "العمود الذي يحدد الزوج، مثل الفرع",
    times: "العمود الذي يحدد الشخص",
    places: "العمود الذي يحدد المكان",
  },
  noUnit: "لا يوجد عمود يوضح ذلك",
  noUnitHint: "عندها لا يعرف البرنامج أي الصفوف مرتبطة ببعضها، ويذكر ذلك بجانب كل نتيجة يمكن أن تتأثر.",
  choose: "اختر...",
  save: "احفظ الإجابة",
  change: "غيّر الإجابة",
  keep: "اتركها كما كانت",
  forget: "تراجع عن الإجابة",
  sign: (unit) => `عدة صفوف لها نفس «${unit}». هل هي مرتبطة ببعضها، مثل شخصين من «${unit}» الواحد أو الشخص نفسه في وقتين؟`,
  shared: (shared, rows, units) => `عدد الصفوف التي تشترك فيه مع صف آخر: ${shared} من ${rows}. وعدد القيم المختلفة: ${units}.`,
  nobody: (unit) => `لا يوجد صفان لهما نفس «${unit}»، فلا شيء في هذا الملف مرتبط به. راجع العمود الذي اخترته.`,
  toJoin: "اجعلهم في صف واحد (الخطوة 3)",
  unsaid: "لم تُحدد بعد",
  noEvidence: "ليست دليلًا، لأن الاختبار لا يناسب طريقة جمع الإجابات",
  unfit: "ذكرت أن هذه الصفوف مرتبطة ببعضها. وهذا التحليل يعتبر كل صف شخصًا لا علاقة له بالباقين، لذلك لن تُحسب نتيجته مع أي فرضية أو ضدها. ويمكنك تشغيله لتستكشف البيانات فقط.",
  places: "ذكرت أن هؤلاء الأشخاص من أماكن تم اختيارها. وهذا التحليل لا يراعي أن أفراد المكان الواحد يتشابهون، فقد تبدو فترات الثقة والقيم الاحتمالية مؤكدة أكثر من حقيقتها. وما هو نفسه لكل أفراد المكان الواحد، مثل نوع المدرسة، لن يُحسب مع أي فرضية أو ضدها.",
  useNested: "استخدم «أشخاص داخل أماكن»",
};

export const studyDesignText = { en, ar };
