import type { MendRecord } from "../types/dataAnalysis";
import { readNumber } from "../views/planning";

const en = {
  strayTitle: "Words among numbers",
  stray: (column: string, cells: number) => `“${column}” is mostly numbers, but ${cells === 1 ? "one cell has" : `${cells} cells have`} words. Say what each of them means, and the column becomes numbers.`,
  strayRead: (column: string, example: string, number: string) => `“${column}” has words beside its numbers, such as “${example}”. The app read a number from each cell, here ${number}. Look through them, then use the column as numbers.`,
  strayAll: (n: number) => `All the numbers (${n})`,
  strayHint: "If the words hold the answer, such as “30 years”, type its number. What you leave empty counts as no answer.",
  word: "In the file",
  cells: "Cells",
  number: "Its number",
  numberOf: (text: string) => `Number for “${text}”`,
  none: "no answer",
  notNumber: "Type numbers only, such as 30 or 2.5.",
  use: "Use the column as numbers",
  useColumn: (column: string) => `Use “${column}” as numbers`,
  codesTitle: "Codes",
  codes: (column: string, example: string) => `“${column}”, such as ${example}`,
  codesHint: "These columns stay as they are written, because as numbers they would lose something, such as zeros, the last digits or the codes behind the answers. If one of them is an amount and not a code, use it as numbers.",
  fromCodes: "Its codes became numbers.",
  same: (column: string) => `${column}: the app counts these as separate groups. Choose how the answer is written:`,
  join: "Make them one answer",
  joinColumn: (column: string, to: string) => `Make them one answer: ${column}, “${to}”`,
  way: (text: string, n: number) => `“${text}” (${n})`,
  title: "Answers you mended or put together",
  hint: "Your file stays as it is. Every result that uses these columns says what you did.",
  undo: "Undo",
  readAlready: "You already read the written answers of this column, and your ticks go with the words as they are now. To undo this, first delete its ideas in “Prepare the questionnaire”.",
  beside: (n: number, example: string) => `Only the number was read from words beside it, such as ${example}. Different words: ${n}.`,
  given: (pairs: string) => `Words with a number: ${pairs}.`,
  noAnswer: (words: string) => `Without an answer: ${words}.`,
  became: (texts: string, to: string) => `${texts} became ${to}.`,
  named: (pairs: string) => `Names of the numbers: ${pairs}.`,
  groupFirst: "A group was made of these names. Undo the group first.",
  namesTitle: "Names for the numbers",
  namesHint: "Where the file writes 1 and 2 for two groups, say here what each number stands for. Tables and drawings then show the names. The numbers stay as they are.",
  namesOf: (column: string) => `The numbers of “${column}”`,
  namesCount: (n: number) => (n === 1 ? "1 person" : `${n} people`),
  nameFor: (value: number, n: number) => `Name for ${value}, ${n === 1 ? "1 person" : `${n} people`}`,
  namesSave: "Save the names",
  namesSaved: "The names were saved. Results from before show the numbers until you calculate them again. To take the names back, go to “Check the data”.",
  namesTwice: "Two numbers have the same name here, or a name is another number of this column.",
  namesAsk: (column: string, example: string) => `The groups of ${column} are written as numbers, such as ${example}. Results show them like this.`,
  namesGo: "Give them names",
  goThere: "Say what they mean",
  groupHint: "Small groups can be put together in one group with a name.",
  group: "Put groups together",
  groupIt: (column: string) => `Put groups of “${column}” together`,
  groupColumn: "Column",
  pick: "Choose...",
  groupAnswers: "The answers that become one group",
  groupName: "The name of the group",
  groupTaken: "The column has this answer already. Tick it too, or write another name.",
  groupDone: "Make it one group",
  cancel: "Cancel",
  orderTitle: "The order of the answers",
  orderHint: "Tables and drawings show the answers in this order. In a new file the app puts answers such as ages and degrees in order by itself.",
  orderOf: (column: string) => `The answers of “${column}” in their order`,
  orderUp: (answer: string) => `Move ${answer} up`,
  orderDown: (answer: string) => `Move ${answer} down`,
  orderPlace: (answer: string, place: number, of: number) => `${answer} is now number ${place} of ${of}.`,
  orderSave: "Save the order",
  orderTurn: "Turn it round",
  orderReset: "Back to the app's order",
  orderSaved: "The order was saved. Results from before keep their old order until you calculate them again.",
};
type Texts = typeof en;
const ar: Texts = {
  strayTitle: "كلام وسط الأرقام",
  stray: (column, cells) => `عمود «${column}» أغلبه أرقام، لكن فيه خلايا بها كلام، وعددها ${cells}. حدّد معنى كل منها ليصبح العمود أرقامًا.`,
  strayRead: (column, example, number) => `في عمود «${column}» كلام بجانب الأرقام، مثل «${example}». قرأ البرنامج الرقم من كل خلية، وهو هنا ${number}. راجع الأرقام، ثم استخدم العمود كأرقام.`,
  strayAll: (n) => `كل الأرقام (${n})`,
  strayHint: "إذا كان الكلام هو الإجابة، مثل «30 سنة»، فاكتب رقمها. وما تتركه فارغًا يُعد بلا إجابة.",
  word: "المكتوب في الملف",
  cells: "عدد الخلايا",
  number: "الرقم",
  numberOf: (text) => `رقم «${text}»`,
  none: "بلا إجابة",
  notNumber: "اكتب أرقامًا فقط، مثل 30 أو 2.5.",
  use: "استخدم العمود كأرقام",
  useColumn: (column) => `استخدم عمود «${column}» كأرقام`,
  codesTitle: "أكواد",
  codes: (column, example) => `«${column}»، مثل ${example}`,
  codesHint: "هذه الأعمدة تبقى كما هي مكتوبة، لأنها لو صارت أرقامًا لفقدت شيئًا، مثل الأصفار أو آخر الأرقام أو الأكواد التي وراء الإجابات. إن كان أحدها كمية وليس كودًا، فاستخدمه كأرقام.",
  fromCodes: "أكواده أصبحت أرقامًا.",
  same: (column) => `${column}: البرنامج يعدّ هذه مجموعات مختلفة. اختر الشكل الذي تُكتب به الإجابة:`,
  join: "اجعلها إجابة واحدة",
  joinColumn: (column, to) => `اجعلها إجابة واحدة: ${column}، «${to}»`,
  way: (text, n) => `«${text}» (${n})`,
  title: "إجابات صحّحتها أو جمعتها",
  hint: "ملفك يبقى كما هو، وكل نتيجة تستخدم هذه الأعمدة تذكر ما فعلته.",
  undo: "تراجع",
  readAlready: "قرأت الإجابات المكتوبة في هذا العمود من قبل، وعلاماتك مرتبطة بالكلام كما هو الآن. للتراجع عن هذا، احذف أفكاره أولًا من «جهّز الاستبيان».",
  beside: (n, example) => `قُرئ الرقم وحده من كلام بجانبه، مثل ${example}. عدد الأشكال المختلفة: ${n}.`,
  given: (pairs) => `كلام أصبح رقمًا: ${pairs}.`,
  noAnswer: (words) => `بلا إجابة: ${words}.`,
  became: (texts, to) => `${texts} أصبحت ${to}.`,
  named: (pairs) => `أسماء الأرقام: ${pairs}.`,
  groupFirst: "جُمعت هذه الأسماء في فئة. تراجع عن الفئة أولًا.",
  namesTitle: "أسماء الأرقام",
  namesHint: "إذا كان الملف يكتب 1 و2 لمجموعتين، فحدّد هنا معنى كل رقم، فتظهر الأسماء في الجداول والرسومات. الأرقام نفسها تبقى كما هي.",
  namesOf: (column) => `أرقام «${column}»`,
  namesCount: (n) => `عدد الأشخاص: ${n}`,
  nameFor: (value, n) => `اسم الرقم ${value}، عدد الأشخاص: ${n}`,
  namesSave: "احفظ الأسماء",
  namesSaved: "حُفظت الأسماء. النتائج السابقة تعرض الأرقام حتى تعيد حسابها. للتراجع عن الأسماء اذهب إلى «راجع البيانات».",
  namesTwice: "هنا رقمان لهما الاسم نفسه، أو اسم هو رقم آخر في هذا العمود.",
  namesAsk: (column, example) => `مجموعات ${column} مكتوبة أرقامًا، مثل ${example}، وهكذا تظهر في النتائج.`,
  namesGo: "اكتب أسماءها",
  goThere: "حدّد معناها",
  groupHint: "يمكنك جمع المجموعات الصغيرة في فئة واحدة لها اسم.",
  group: "اجمعها في فئة واحدة",
  groupIt: (column) => `اجمع فئات من «${column}» في فئة واحدة`,
  groupColumn: "العمود",
  pick: "اختر...",
  groupAnswers: "الإجابات التي تصبح فئة واحدة",
  groupName: "اسم الفئة",
  groupTaken: "في العمود إجابة بهذا الاسم. ضع علامة عليها أيضًا، أو اكتب اسمًا آخر.",
  groupDone: "اجعلها فئة واحدة",
  cancel: "إلغاء",
  orderTitle: "ترتيب الإجابات",
  orderHint: "الجداول والرسومات تعرض الإجابات بهذا الترتيب. وفي أي ملف جديد يرتب البرنامج وحده إجابات مثل الأعمار والمؤهلات.",
  orderOf: (column) => `إجابات «${column}» بترتيبها`,
  orderUp: (answer) => `ارفع ${answer}`,
  orderDown: (answer) => `أنزل ${answer}`,
  orderPlace: (answer, place, of) => `ترتيب ${answer} الآن ${place} من ${of}.`,
  orderSave: "احفظ الترتيب",
  orderTurn: "اقلب الترتيب",
  orderReset: "ارجع إلى ترتيب البرنامج",
  orderSaved: "حُفظ الترتيب. النتائج السابقة تبقى بترتيبها القديم حتى تعيد حسابها.",
};
export const mendsText = { en, ar };

/** A file can have dozens of such words; the R code of the result has them all. */
const LISTED = 12;
export const shortList = (all: string[], locale: "ar" | "en"): string =>
  all.slice(0, LISTED).join(locale === "ar" ? "، " : ", ") + (all.length > LISTED ? (locale === "ar" ? `، وغيرها (${all.length - LISTED})` : `, and ${all.length - LISTED} more`) : "");

/** An answer in quotes. One of the other language keeps its own order, and does not pull its neighbours along. */
export function quoted(text: string, locale: "ar" | "en"): string {
  const isArabic = locale === "ar";
  const letter = /\p{L}/u.exec(text)?.[0];
  const other = letter !== undefined && /[\u0590-\u08ff\ufb1d-\ufefc]/.test(letter) !== isArabic;
  const [open, close] = isArabic ? "«»" : "“”";
  if (!other) return open + text + close;
  const [here, there] = isArabic ? ["\u200f", "\u200e"] : ["\u200e", "\u200f"];
  return `${here}${open}${there}${text}${there}${close}${here}`;
}

/** Whether each word only holds the number that was given for it, as "35 years" does, and there are too many to list. */
export const readBeside = (given: { text: string; value: number | null }[]): boolean => given.length > 3 && given.every(({ text, value }) => readNumber(text.match(/^[^\d٠-٩]*([\d٠-٩]+(?:[.٫][\d٠-٩]+)?)[^\d٠-٩]*$/)?.[1] ?? "") === value);

/** What was done with some answers, for the notes under a result and for the methods. */
export function sayMended(record: MendRecord, locale: "ar" | "en"): string {
  const isArabic = locale === "ar";
  const quote = (s: string) => quoted(s, locale);
  const list = (all: string[]) => shortList(all, locale);
  const name = quote(record.column);
  if (record.type === "same" && record.grouped) {
    const all = list(record.texts.map(quote));
    return isArabic ? `جُمعت في ${name} هذه الإجابات في فئة واحدة باسم ${quote(record.to)}: ${all}.` : `In ${name}, these answers were put together in one group, ${quote(record.to)}: ${all}.`;
  }
  if (record.type === "same") {
    const ways = list(record.texts.map(quote));
    return isArabic ? `إجابة واحدة كانت مكتوبة بأكثر من شكل في ${name}: ${ways} حُسبت مع ${quote(record.to)}.` : `One answer was written in several ways in ${name}: ${ways} counted as ${quote(record.to)}.`;
  }
  if (record.type === "names") {
    const all = list(record.given.map((a) => `${isArabic ? `\u200e${a.value}\u200e\u200f` : a.value} = ${quote(a.text)}`));
    return isArabic ? `أرقام ${name} لها أسماء كتبها الباحث: ${all}.` : `The researcher named the numbers of ${name}: ${all}.`;
  }
  if (record.given.length + record.none.length === 0) return isArabic ? `في ${name} أكواد استخدمها الباحث كأرقام، فلا يُحسب الصفر في أولها.` : `${name} holds codes that the researcher used as numbers, so a zero before them does not count.`;
  // After its number a word goes on from right to left, also when it begins with a digit.
  const given = readBeside(record.given) ? "" : list(record.given.map((a) => `${quote(a.text)} = ${isArabic ? `\u200e${a.value}\u200e\u200f` : a.value}`));
  const beside = !given && record.given.length > 0 && quote(record.given[0].text);
  const none = list(record.none.map(quote));
  if (isArabic) return [beside ? `في ${name} كلام بجانب الأرقام، مثل ${beside}، وقُرئ الرقم وحده.` : `في ${name} كلام وسط الأرقام.`, given && `أعطاه الباحث أرقامه: ${given}.`, none && `اعتُبر بلا إجابة: ${none} (عدد الخلايا: ${record.cells}).`].filter(Boolean).join(" ");
  return [beside ? `${name} has words beside its numbers, such as ${beside}. Only the number was read.` : `${name} has words among its numbers.`, given && `The researcher gave them their numbers: ${given}.`, none && `Counted as no answer: ${none} (cells: ${record.cells}).`].filter(Boolean).join(" ");
}
