import { arabicCount, many } from "./thesisMap";

const rows = (n: number) => arabicCount(n, ["صف واحد", "صفان", "صفوف", "صفًا", "صف"]);
const values = (n: number) => arabicCount(n, ["قيمة واحدة", "قيمتان", "قيم", "قيمة", "قيمة"]);
const mends = (n: number) => arabicCount(n, ["كلمة واحدة", "كلمتان", "كلمات", "كلمة", "كلمة"]);

const en = {
  title: "Something in your file can change the results",
  hint: "Nothing changes unless you decide it, and your own file stays as it is.",
  below: (n: number) => `Rows under the table look like a total or a note, but they count as people: ${n}.`,
  hidden: (n: number) => `Excel hides rows of this sheet, and the app counts them like the others: ${n}.`,
  leaveOut: "Leave them out",
  twice: (n: number) => `Some people seem to stand in the file more than once. Extra rows: ${n}.`,
  keepFirst: "Keep the first of each",
  copies: (n: number) => `Some rows have the same choices in every question. They may be one form that was entered twice. Groups of them: ${n}.`,
  code: (value: string, column: string | null, columns: number, cells: number) => `${value} looks like a code for “no answer”, but it counts as an answer. It stands ${cells === 1 ? "once" : `${cells} times`} in ${column ?? `${columns} columns`}.`,
  beyond: (value: string, column: string, cells: number) => `${value} is outside the answers of the other items, perhaps by a typing mistake. It stands ${cells === 1 ? "once" : `${cells} times`} in ${column}.`,
  noAnswer: "Count it as no answer",
  spelling: (texts: string, column: string) => `${texts} in ${column} count as separate groups.`,
  makeAll: (to: string) => `Make them all ${to}`,
  words: (column: string, cells: number) => `${column} has words among its numbers, and they count as empty. Cells: ${cells}.`,
  several: (column: string) => `In ${column} some people chose several things in one cell.`,
  look: "Look at it",
  all: "See everything that was found",
  more: (n: number) => `And ${n} more.`,
  decided: (out: number, none: number, mended: number) =>
    `What you decided about this file: ${[...(out > 0 ? [`${many(out, "row", "rows")} left out`] : []), ...(none > 0 ? [`${many(none, "value", "values")} counted as no answer`] : []), ...(mended > 0 ? [`${many(mended, "word", "words")} put right`] : [])].join(", ")}.`,
  change: "See or undo",
};

const ar: typeof en = {
  title: "في ملفك ما قد يغيّر النتائج",
  hint: "لا يتغير شيء إلا بقرارك، وملفك الأصلي يبقى كما هو.",
  below: (n) => `تحت الجدول صفوف تبدو مجموعًا أو ملحوظة، ومع ذلك تُحسب كأنها أشخاص. عددها: ${n}.`,
  hidden: (n) => `في الورقة صفوف مخفية في Excel، والبرنامج يحسبها مثل غيرها. عددها: ${n}.`,
  leaveOut: "اتركها خارج التحليل",
  twice: (n) => `يبدو أن بعض الأشخاص مسجلون أكثر من مرة. الصفوف الزائدة: ${n}.`,
  keepFirst: "أبقِ الأول فقط",
  copies: (n) => `في الملف صفوف اختياراتها واحدة في كل الأسئلة، وربما أُدخلت الاستمارة نفسها مرتين. عدد مجموعاتها: ${n}.`,
  code: (value, column, columns, cells) => `الرقم ${value} يبدو رمزًا لعدم الإجابة، لكنه يُحسب كأنه إجابة. مكانه: ${column ?? arabicCount(columns, ["عمود واحد", "عمودان", "أعمدة", "عمودًا", "عمود"])}. مرات ظهوره: ${cells}.`,
  beyond: (value, column, cells) => `الرقم ${value} خارج إجابات باقي الفقرات، وربما يكون خطأ في الكتابة. مكانه: ${column}. مرات ظهوره: ${cells}.`,
  noAnswer: "احسبه بلا إجابة",
  spelling: (texts, column) => `${texts} في عمود ${column} تُحسب مجموعات مختلفة.`,
  makeAll: (to) => `اجعلها كلها ${to}`,
  words: (column, cells) => `في عمود ${column} كلام وسط الأرقام، ويُحسب كأنه خانات فارغة. عدد الخانات: ${cells}.`,
  several: (column) => `في عمود ${column} اختار بعض الناس أكثر من شيء في خانة واحدة.`,
  look: "راجعه",
  all: "اعرض كل ما وجدناه",
  more: (n) => `وغيرها: ${n}.`,
  decided: (out, none, mended) =>
    `قراراتك في هذا الملف: ${[...(out > 0 ? [`${rows(out)} خارج التحليل`] : []), ...(none > 0 ? [`${values(none)} بلا إجابة`] : []), ...(mended > 0 ? [`تصحيح ${mends(mended)}`] : [])].join("، ")}.`,
  change: "راجعها أو تراجع عنها",
};

export const fileFindsText = { en, ar };
