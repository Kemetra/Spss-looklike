/** Texts for reading a file that is not as the app expects it, and for what the app says when it cannot. */
const en = {
  startedAt: (row: number) => `The column names are in row ${row}, so the table starts there. What stands above it is not data.`,
  noNames: "The file has no column names. The columns are called (1), (2), (3), and the first row is a person like the others.",
  isPerson: "The first row looks like the answers of a person, not like column names.",
  hasNoNames: "The file has no column names",
  namesIn: "The column names are in",
  wrongNames: "Column names wrong?",
  row: (number: number, words: string) => `Row ${number}: ${words}`,
  comma: (column: string, example: string, read: string) => `The column “${column}” holds numbers with a comma, such as ${example}. Read it as ${read}?`,
  commaYes: "Yes, read them as numbers",
  commaOn: "Numbers with a comma are read as decimals: 60,5 is 60.5.",
  commaNo: "Leave them as they are",
  total: (row: number) => `Row ${row}, the last one, looks like a total or a mean, not a person. Delete it from your file and open the file again, or it is counted as a person.`,
  foundBeside: "The data file was not in its old place. The app found it beside the thesis and wrote down the new place.",
  practice: (n: number) => `Output holds practice results from the made-up answers. Results: ${n}. Remove them, so that they do not mix with yours.`,
  practiceRemove: "Remove them",
  practiceKeep: "Keep them",
  words: (n: number) => `Columns with answers in words: ${n}. Turn them into numbers first, to calculate means and axes.`,
  made: "Axes",
  own: "Columns of the file",
};

const ar: typeof en = {
  startedAt: (row) => `أسماء الأعمدة في الصف ${row}، فبدأ الجدول منه. ما فوقه ليس من البيانات.`,
  noNames: "الملف بلا أسماء أعمدة، فأسماؤها (1) و(2) و(3)، والصف الأول شخص مثل غيره.",
  isPerson: "الصف الأول يبدو إجابات شخص، وليس أسماء أعمدة.",
  hasNoNames: "الملف بلا أسماء أعمدة",
  namesIn: "أسماء الأعمدة في",
  wrongNames: "أسماء الأعمدة غير صحيحة؟",
  row: (number, words) => `الصف ${number}: ${words}`,
  comma: (column, example, read) => `في عمود «${column}» أرقام مكتوبة بفاصلة، مثل ${example}. هل نقرؤها ${read}؟`,
  commaYes: "نعم، اقرأها أرقامًا",
  commaOn: "الأرقام المكتوبة بفاصلة تُقرأ أرقامًا عشرية: 60,5 تعني 60.5.",
  commaNo: "اتركها كما هي",
  total: (row) => `الصف ${row}، وهو الأخير، يبدو مجموعًا أو متوسطًا وليس شخصًا. احذفه من ملفك وافتح الملف من جديد، وإلا سيُحسب كأنه شخص.`,
  foundBeside: "ملف البيانات لم يكن في مكانه القديم. وجده البرنامج بجانب ملف الرسالة وسجّل المكان الجديد.",
  practice: (n) => `في المخرجات نتائج تدريب من الإجابات الخيالية، وعددها ${n}. احذفها حتى لا تختلط بنتائجك.`,
  practiceRemove: "احذفها",
  practiceKeep: "أبقها",
  words: (n) => `أعمدة إجاباتها بالكلام، وعددها ${n}. حوّلها إلى أرقام أولًا لتحسب المتوسطات والمحاور.`,
  made: "المحاور",
  own: "أعمدة الملف",
};

export const importText = { en, ar };

/** Why a file could not be read. The codes come from `table_file.rs` and `dataset.rs`. */
export const FILE_ERRORS = {
  en: {
    unsupported_file: "The app does not open this kind of file. Use Excel, CSV or SPSS (.sav).",
    file_unreadable: "The file could not be read. If it is open in another program, close it there and try again.",
    file_empty: "There is no data in this file. It needs a row of column names and at least one row below it.",
    sheet_empty: "There is no data in this sheet. Choose another one.",
    file_password: "This file has a password. Remove the password in Excel, then try again.",
    file_damaged: "The file is damaged, or it was not downloaded completely. Download it again, or open it in Excel and save it as a new file.",
    numbers_file: "This is a Numbers file. Open it in Numbers, export it to Excel, then open the Excel file here.",
    not_a_table: "This file holds no table of data. The app needs an Excel file with a row for each person and a column for each question.",
    web_page: "This file holds a web page, whatever its name says. Open it in Excel and save it again as xlsx, or download it once more.",
    zip_without_table: "There is not exactly one data file inside this zip. Open the zip, and choose the Excel or CSV file itself.",
  },
  ar: {
    unsupported_file: "البرنامج لا يفتح هذا النوع من الملفات. استخدم Excel أو CSV أو SPSS بامتداد sav.",
    file_unreadable: "تعذرت قراءة الملف. إذا كان مفتوحًا في برنامج آخر فأغلقه هناك، ثم حاول مرة أخرى.",
    file_empty: "لا توجد بيانات في هذا الملف. يجب أن يحتوي على صف بأسماء الأعمدة وصف واحد تحته على الأقل.",
    sheet_empty: "لا توجد بيانات في هذه الورقة. اختر ورقة أخرى.",
    file_password: "على هذا الملف كلمة مرور. أزلها في Excel، ثم حاول مرة أخرى.",
    file_damaged: "الملف تالف أو لم يكتمل تنزيله. نزّله مرة أخرى، أو افتحه في Excel واحفظه ملفًا جديدًا.",
    numbers_file: "هذا ملف Numbers. افتحه في Numbers وصدّره إلى Excel، ثم افتح ملف Excel هنا.",
    not_a_table: "ليس في هذا الملف جدول بيانات. البرنامج يحتاج إلى ملف Excel فيه صف لكل شخص وعمود لكل سؤال.",
    web_page: "داخل هذا الملف صفحة ويب، مهما كان اسمه. افتحه في Excel واحفظه من جديد بصيغة xlsx، أو نزّله مرة أخرى.",
    zip_without_table: "يجب أن يكون داخل الملف المضغوط ملف بيانات واحد. افتح الملف المضغوط، واختر ملف Excel أو CSV نفسه.",
  },
};
