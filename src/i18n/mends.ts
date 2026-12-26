import type { MendRecord } from "../types/dataAnalysis";

const en = {
  strayTitle: "Words among numbers",
  stray: (column: string, cells: number) => `“${column}” is mostly numbers, but ${cells === 1 ? "one cell has" : `${cells} cells have`} words. Say what each of them means, and the column becomes numbers.`,
  strayHint: "If the words hold the answer, such as “30 years”, type its number. What you leave empty counts as no answer.",
  word: "In the file",
  cells: "Cells",
  number: "Its number",
  numberOf: (text: string) => `Number for “${text}”`,
  none: "no answer",
  notNumber: "Type numbers only, such as 30 or 2.5.",
  use: "Use the column as numbers",
  useColumn: (column: string) => `Use “${column}” as numbers`,
  same: (column: string) => `${column}: the app counts these as separate groups. Choose how the answer is written:`,
  join: "Make them one answer",
  joinColumn: (column: string, to: string) => `Make them one answer: ${column}, “${to}”`,
  way: (text: string, n: number) => `“${text}” (${n})`,
  title: "Answers you mended or put together",
  hint: "Your file stays as it is. Every result that uses these columns says what you did.",
  undo: "Undo",
  readAlready: "You already read the written answers of this column, and your ticks go with the words as they are now. To undo this, first delete its ideas in “Prepare the questionnaire”.",
  given: (pairs: string) => `Words with a number: ${pairs}.`,
  noAnswer: (words: string) => `Without an answer: ${words}.`,
  became: (texts: string, to: string) => `${texts} became ${to}.`,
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
};
type Texts = typeof en;
const ar: Texts = {
  strayTitle: "كلام وسط الأرقام",
  stray: (column, cells) => `عمود «${column}» أغلبه أرقام، لكن فيه خلايا بها كلام، وعددها ${cells}. حدّد معنى كل منها ليصبح العمود أرقامًا.`,
  strayHint: "إذا كان الكلام هو الإجابة، مثل «30 سنة»، فاكتب رقمها. وما تتركه فارغًا يُعد بلا إجابة.",
  word: "المكتوب في الملف",
  cells: "عدد الخلايا",
  number: "الرقم",
  numberOf: (text) => `رقم «${text}»`,
  none: "بلا إجابة",
  notNumber: "اكتب أرقامًا فقط، مثل 30 أو 2.5.",
  use: "استخدم العمود كأرقام",
  useColumn: (column) => `استخدم عمود «${column}» كأرقام`,
  same: (column) => `${column}: البرنامج يعدّ هذه مجموعات مختلفة. اختر الشكل الذي تُكتب به الإجابة:`,
  join: "اجعلها إجابة واحدة",
  joinColumn: (column, to) => `اجعلها إجابة واحدة: ${column}، «${to}»`,
  way: (text, n) => `«${text}» (${n})`,
  title: "إجابات صحّحتها أو جمعتها",
  hint: "ملفك يبقى كما هو، وكل نتيجة تستخدم هذه الأعمدة تذكر ما فعلته.",
  undo: "تراجع",
  readAlready: "قرأت الإجابات المكتوبة في هذا العمود من قبل، وعلاماتك مرتبطة بالكلام كما هو الآن. للتراجع عن هذا، احذف أفكاره أولًا من «جهّز الاستبيان».",
  given: (pairs) => `كلام أصبح رقمًا: ${pairs}.`,
  noAnswer: (words) => `بلا إجابة: ${words}.`,
  became: (texts, to) => `${texts} أصبحت ${to}.`,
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
};
export const mendsText = { en, ar };

/** A file can have dozens of such words; the R code of the result has them all. */
const LISTED = 12;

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

/** What was done with some answers, for the notes under a result and for the methods. */
export function sayMended(record: MendRecord, locale: "ar" | "en"): string {
  const isArabic = locale === "ar";
  const quote = (s: string) => quoted(s, locale);
  const comma = isArabic ? "، " : ", ";
  const list = (all: string[]) => all.slice(0, LISTED).join(comma) + (all.length > LISTED ? (isArabic ? `، وغيرها (${all.length - LISTED})` : `, and ${all.length - LISTED} more`) : "");
  const name = quote(record.column);
  if (record.type === "same" && record.grouped) {
    const all = list(record.texts.map(quote));
    return isArabic ? `جُمعت في ${name} هذه الإجابات في فئة واحدة باسم ${quote(record.to)}: ${all}.` : `In ${name}, these answers were put together in one group, ${quote(record.to)}: ${all}.`;
  }
  if (record.type === "same") {
    const ways = list(record.texts.map(quote));
    return isArabic ? `إجابة واحدة كانت مكتوبة بأكثر من شكل في ${name}: ${ways} حُسبت مع ${quote(record.to)}.` : `One answer was written in several ways in ${name}: ${ways} counted as ${quote(record.to)}.`;
  }
  const given = list(record.given.map((a) => `${quote(a.text)} = ${isArabic ? `\u200e${a.value}\u200e` : a.value}`));
  const none = list(record.none.map(quote));
  if (isArabic) return [`في ${name} كلام وسط الأرقام.`, given && `أعطاه الباحث أرقامه: ${given}.`, none && `اعتُبر بلا إجابة: ${none} (عدد الخلايا: ${record.cells}).`].filter(Boolean).join(" ");
  return [`${name} has words among its numbers.`, given && `The researcher gave them their numbers: ${given}.`, none && `Counted as no answer: ${none} (cells: ${record.cells}).`].filter(Boolean).join(" ");
}
