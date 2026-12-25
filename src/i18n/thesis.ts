import { outputsText } from "./outputs";

/** Texts of the page that compares the tables of a thesis with the saved results. */
const en = {
  open: "Check the numbers in my thesis",
  title: "Check the numbers in my thesis",
  subtitle: "The app reads the tables in your Word file and compares every number with the results in your output list. It never changes your file.",
  choose: "Open the Word file",
  chooseOther: "Open another file",
  again: "Read the file again",
  againHint: "Corrected something in Word? Save it there, then read the file again.",
  reading: "Reading the tables...",
  back: "Back to Output",
  fileKind: "Word file",
  noResults: "Your output list is empty, so there is nothing to compare with. Run your analyses, or open an output file, first.",
  noTables: "No tables were found in this file.",
  limits: "Only tables are checked, not the numbers in the text. “No source found” does not mean wrong: the number may come from another program or from an analysis that is not in the list.",
  states: { match: "Matches", differs: "Differs", old: "The data has changed since", unknown: "No source found" },
  toReview: "Tables to review",
  nothingToReview: "No number was found to differ from a saved result.",
  fine: "Tables that match",
  noSource: "Tables without a saved result",
  tableNumber: (n: number) => `Table no. ${n} in the file`,
  allDiffer: "The names in this table fit a saved result, but not one number matches. It may come from another analysis, or from data that has changed.",
  inThesis: "In the thesis",
  inResult: "In the saved result",
  place: "Place",
  state: "What was found",
  source: "Result",
  or: " or ",
  runAgain: "Run the analysis again",
  sameDigits: "The same number stands in",
  showTable: "Show the table",
  errors: {
    ...outputsText.en.errors,
    thesis_old_word: "This is an old Word file (.doc). Open it in Word, save it as .docx, and open that one.",
    thesis_not_word: "Only Word files (.docx) can be checked.",
    thesis_unreadable: "The file could not be read. If it has a password, save a copy without one.",
    thesis_too_large: "The tables in this file are too large to read.",
    file_unreadable: "The file could not be read. Close it in Word, then try again.",
  } as Record<string, string>,
};

const ar: typeof en = {
  open: "راجع أرقام رسالتي",
  title: "راجع أرقام رسالتي",
  subtitle: "يقرأ البرنامج الجداول في ملف الوورد، ويقارن كل رقم بالنتائج الموجودة في المخرجات. ولا يغيّر ملفك أبدًا.",
  choose: "افتح ملف الوورد",
  chooseOther: "افتح ملفًا آخر",
  again: "اقرأ الملف من جديد",
  againHint: "صحّحت شيئًا في الوورد؟ احفظه هناك، ثم اقرأ الملف من جديد.",
  reading: "جارٍ قراءة الجداول...",
  back: "ارجع إلى المخرجات",
  fileKind: "ملف وورد",
  noResults: "قائمة المخرجات فارغة، فلا يوجد ما نقارن به. شغّل تحليلاتك أولًا، أو افتح ملف مخرجات.",
  noTables: "لم نجد جداول في هذا الملف.",
  limits: "نراجع الجداول فقط، وليس الأرقام داخل الكلام. و«لم نجد مصدره» لا تعني أن الرقم خطأ، فقد يكون من برنامج آخر أو من تحليل غير موجود في القائمة.",
  states: { match: "مطابق", differs: "مختلف", old: "تغيّرت البيانات بعده", unknown: "لم نجد مصدره" },
  toReview: "جداول تحتاج مراجعة",
  nothingToReview: "لم نجد رقمًا يختلف عن نتيجة محفوظة.",
  fine: "جداول مطابقة",
  noSource: "جداول لم نجد لها نتيجة محفوظة",
  tableNumber: (n) => `الجدول رقم ${n} في الملف`,
  allDiffer: "الأسماء في هذا الجدول تشبه نتيجة محفوظة، لكن لا يوجد رقم واحد مطابق. قد يكون من تحليل آخر، أو من بيانات تغيّرت.",
  inThesis: "في الرسالة",
  inResult: "في النتيجة المحفوظة",
  place: "المكان",
  state: "ما وجدناه",
  source: "النتيجة",
  or: " أو ",
  runAgain: "شغّل التحليل من جديد",
  sameDigits: "يوجد رقم مثله في",
  showTable: "اعرض الجدول",
  errors: {
    ...outputsText.ar.errors,
    thesis_old_word: "هذا ملف وورد قديم (doc). افتحه في الوورد واحفظه بصيغة docx، ثم افتح الملف الجديد.",
    thesis_not_word: "يمكن مراجعة ملفات الوورد (docx) فقط.",
    thesis_unreadable: "تعذرت قراءة الملف. إذا كانت له كلمة مرور، فاحفظ نسخة بدونها.",
    thesis_too_large: "الجداول في هذا الملف أكبر من أن نقرأها.",
    file_unreadable: "تعذرت قراءة الملف. أغلقه في الوورد، ثم حاول مرة أخرى.",
  },
};

export const thesisText = { en, ar };

export function explainThesisError(error: unknown, locale: "ar" | "en"): string {
  const raw = error instanceof Error ? error.message : String(error);
  const [marker, code] = raw.split("|");
  return (marker === "data_error" && thesisText[locale].errors[code]) || `${outputsText[locale].unknownError} ${raw}`;
}
