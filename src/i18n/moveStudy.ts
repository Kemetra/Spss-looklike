import type { MissingFile } from "../views/studyMove";
import { quoted } from "./mends";
import { outputsText } from "./outputs";
import { unknownError } from "./unknownError";

/** Texts for taking a whole study to another computer in one file, and for opening it there. */
const list = (names: string[]) => names.map((n) => quoted(n, "en")).join(", ");
const listAr = (names: string[]) => names.map((n) => quoted(n, "ar")).join("، ");
/** A place reads from the left, folder after folder, also where some of them have Arabic names. */
const place = (folder: string) => `\u2066${folder.replace(/[\\/]/g, "$&\u200e")}\u2069`;

const en = {
  act: "Take the study to another computer...",
  hint: "One file with the thesis and the data files that you choose",
  title: "Take the study to another computer",
  intro: "The app makes one file that holds the thesis with all its results. Carry it on a memory stick, and open it on the other computer from File, then Open a file.",
  kind: "Study of Thesis Studio",
  files: "Data files that go along",
  noFiles: "This study has no data file.",
  looking: "Looking for the data files...",
  opening: "Checking everything in the study file...",
  openingWait: "Then the app puts it in the new folder and opens it. With large data files this takes a while.",
  all: "All of them",
  people: (n: number) => `People: ${n}`,
  folder: (name: string) => `in the folder ${list([name])}`,
  results: (n: number) => (n === 1 ? "1 result" : `${n} results`),
  measured: "A measurement that another file was put together from",
  changed: "Its contents changed after your results were calculated. It goes as it is now.",
  gone: "It is not in its place, so it cannot go along. Its results do.",
  far: "It is on another computer of your network. The app reads it only if you choose it.",
  without: "Without the data files, the results can be read there but not calculated again. The app there names the files that are missing.",
  warning: "These files hold what each person answered. Do not leave the study file on a shared computer, and delete it from the memory stick when you are done.",
  printed: "The output of your scripts and of SPSS goes along too. People's answers and the names of folders can stand in it.",
  ack: "I know that people's answers are in it",
  stays: "Your settings, the key of the assistant and the steps under “Go back in time” stay on this computer.",
  others: "For your supervisor, there is the evidence pack under More on the “Output” page. It holds people's answers only if you choose that.",
  before: "Only numbers from before came from it",
  make: "Make the file",
  making: "Making the file. With large data files this takes a while.",
  made: (name: string, files: number) => `${list([name])} holds the thesis${files === 0 ? "" : files === 1 ? " and 1 data file" : ` and ${files} data files`}.`,
  left: (names: string[]) => `Not in it: ${list(names)}.`,
  into: "Choose where to put the study. The app makes a new folder there.",
  arrived: (name: string, folder: string) => `${list([name])} arrived whole. It is in a new folder: ${place(folder)}`,
  beside: (names: string[]) => `Found beside the thesis: ${list(names)}.`,
  there: (names: string[]) => `Also found in the same folder: ${list(names)}.`,
  missing: (files: MissingFile[]) => `Not in their place: ${files.map(({ name, people }) => quoted(name, "en") + (people === null ? "" : ` (${people} people)`)).join(", ")}. Their results are here. To calculate with one of them, put it beside the thesis, or open it from “My data” and show where it is.`,
  other: (names: string[]) => `Beside the thesis there is a file with this name but other contents, so the app did not take it: ${list(names)}. If it holds newer answers, open it from “My data”.`,
  otherR: (there: string, here: string) => `The results were calculated with R ${there}, and this computer has R ${here}. The numbers in the thesis are the same as before. Calculate them again to see whether they come out the same here.`,
  sameR: (here: string) => `This computer has the same R, ${here}. Calculate the results again to be sure that they come out the same here.`,
  noR: "R does not work on this computer yet, so the results can be read but not calculated.",
  newer: "Some results come from a newer version of the app. Update the app here before you calculate them again.",
  check: "Calculate again and compare",
  errors: {
    file_not_found: "The file is no longer there. If it was on a memory stick, put the stick back in.",
    study_unreadable: "This is not a whole study file. It may have been cut off while it was copied. Copy it again from the first computer.",
    study_damaged: "The study file is damaged, so nothing was taken out of it. Copy it again from the first computer.",
    study_newer: "A newer version of the app made this study file. Update the app on this computer, then open it.",
    study_unsafe: "This study file holds something that the app does not take from a file, so nothing was taken out of it.",
    study_too_large: "The files of this study are too large together. Leave some data files out, and copy them yourself.",
    study_unpack_failed: "The study could not be put there. Choose another folder, such as Documents.",
    study_save_failed: "The file could not be saved here. Choose another folder, such as Documents, or another memory stick.",
    study_file_changed: "A data file was saved again while you were choosing. Try once more.",
    study_file_gone: "A data file could not be read. If it is open in another program, close it there and try again.",
    disk_full: "There is no room left there. Free some space, or choose another place.",
  } as Record<string, string>,
};

const ar: typeof en = {
  act: "انقل الدراسة إلى جهاز آخر...",
  hint: "ملف واحد فيه الرسالة وما تختاره من ملفات البيانات",
  title: "انقل الدراسة إلى جهاز آخر",
  intro: "يصنع البرنامج ملفًا واحدًا فيه الرسالة بكل نتائجها. انقله على فلاشة، وافتحه على الجهاز الآخر من قائمة «ملف» ثم «افتح ملفًا».",
  kind: "دراسة Thesis Studio",
  files: "ملفات البيانات التي تنتقل معها",
  noFiles: "ليس في هذه الدراسة ملف بيانات.",
  looking: "يبحث البرنامج عن ملفات البيانات...",
  opening: "يفحص البرنامج كل ما في ملف الدراسة...",
  openingWait: "بعدها يضعه في المجلد الجديد ويفتحه. يأخذ ذلك وقتًا إذا كانت ملفات البيانات كبيرة.",
  all: "كلها",
  people: (n) => `الأشخاص: ${n}`,
  folder: (name) => `في مجلد ${listAr([name])}`,
  results: (n) => (n === 1 ? "نتيجة واحدة" : n === 2 ? "نتيجتان" : n <= 10 ? `${n} نتائج` : `${n} نتيجة`),
  measured: "قياس جُمع منه ملف آخر",
  changed: "تغيّر محتواه بعد حساب نتائجك. سينتقل كما هو الآن.",
  gone: "ليس في مكانه، فلن ينتقل. أما نتائجه فتنتقل.",
  far: "على جهاز آخر في الشبكة. لا يقرؤه البرنامج إلا إذا اخترته.",
  without: "من غير ملفات البيانات تُقرأ النتائج هناك ولا تُحسب من جديد. وسيذكر لك البرنامج هناك أسماء الملفات الناقصة.",
  warning: "في هذه الملفات إجابات كل شخص. لا تترك ملف الدراسة على جهاز مشترك، واحذفه من الفلاشة بعد أن تنتهي.",
  printed: "تنتقل أيضًا مخرجات سكريبتاتك ومخرجات SPSS. قد تكون فيها إجابات أشخاص وأسماء مجلدات.",
  ack: "أعرف أن فيه إجابات الأشخاص",
  stays: "تبقى على هذا الجهاز إعداداتك ومفتاح المساعد وخطوات «ارجع بالزمن».",
  others: "أما مشرفك فله «حزمة أدلة لمشرفك» في قائمة «المزيد» بصفحة «المخرجات»، ولا تدخلها إجابات الأشخاص إلا إذا اخترت ذلك.",
  before: "خرجت منه أرقام سابقة فقط",
  make: "اصنع الملف",
  making: "يصنع البرنامج الملف. يأخذ ذلك وقتًا إذا كانت ملفات البيانات كبيرة.",
  made: (name, files) => `في ${listAr([name])} الرسالة${files === 0 ? "" : files === 1 ? " وملف بيانات واحد" : files === 2 ? " وملفا بيانات" : files <= 10 ? ` و${files} ملفات بيانات` : ` و${files} ملف بيانات`}.`,
  left: (names) => `ليس فيه: ${listAr(names)}.`,
  into: "اختر مكان الدراسة. سيعمل البرنامج فيه مجلدًا جديدًا.",
  arrived: (name, folder) => `وصلت ${listAr([name])} كاملة، وهي في مجلد جديد: ${place(folder)}`,
  beside: (names) => `وجد البرنامج بجانب الرسالة: ${listAr(names)}.`,
  there: (names) => `وجد البرنامج في نفس المجلد أيضًا: ${listAr(names)}.`,
  missing: (files) => `ليس في مكانه: ${files.map(({ name, people }) => quoted(name, "ar") + (people === null ? "" : ` (الأشخاص: ${people})`)).join("، ")}. النتائج موجودة هنا. ولتحسب من أحد هذه الملفات، ضعه بجانب الرسالة، أو افتحه من «بياناتي» وحدد مكانه.`,
  other: (names) => `بجانب الرسالة ملف بهذا الاسم لكن محتواه مختلف، فلم يستخدمه البرنامج: ${listAr(names)}. إن كانت فيه إجابات أحدث، فافتحه من «بياناتي».`,
  otherR: (there, here) => `حُسبت النتائج ببرنامج R ${there}، وعلى هذا الجهاز R ${here}. الأرقام في الرسالة كما كانت. أعد حسابها لترى هل تخرج نفسها هنا.`,
  sameR: (here) => `على هذا الجهاز نفس إصدار R، وهو ${here}. أعد حساب النتائج لتتأكد أنها تخرج نفسها هنا.`,
  noR: "برنامج R لا يعمل على هذا الجهاز بعد، فالنتائج تُقرأ ولا تُحسب.",
  newer: "بعض النتائج من إصدار أحدث من البرنامج. حدّث البرنامج هنا قبل أن تعيد حسابها.",
  check: "أعد الحساب وقارن",
  errors: {
    file_not_found: "لم يعد الملف في مكانه. إذا كان على فلاشة فأعد توصيلها.",
    study_unreadable: "هذا ليس ملف دراسة كاملًا. ربما انقطع نسخه. انسخه مرة أخرى من الجهاز الأول.",
    study_damaged: "ملف الدراسة تالف، فلم يُخرج البرنامج منه شيئًا. انسخه مرة أخرى من الجهاز الأول.",
    study_newer: "صنع هذا الملف إصدار أحدث من البرنامج. حدّث البرنامج على هذا الجهاز ثم افتحه.",
    study_unsafe: "في ملف الدراسة شيء لا يأخذه البرنامج من ملف، فلم يُخرج منه شيئًا.",
    study_too_large: "ملفات هذه الدراسة كبيرة جدًا معًا. اترك بعض ملفات البيانات وانسخها بنفسك.",
    study_unpack_failed: "تعذر وضع الدراسة هناك. اختر مجلدًا آخر، مثل المستندات.",
    study_save_failed: "تعذر حفظ الملف هنا. اختر مجلدًا آخر، مثل المستندات، أو فلاشة أخرى.",
    study_file_changed: "حُفظ أحد ملفات البيانات من جديد وأنت تختار. حاول مرة أخرى.",
    study_file_gone: "تعذرت قراءة أحد ملفات البيانات. إذا كان مفتوحًا في برنامج آخر فأغلقه ثم حاول مرة أخرى.",
    disk_full: "لم تعد هناك مساحة في هذا المكان. أفرغ بعض المساحة أو اختر مكانًا آخر.",
  },
};

export type MoveText = typeof en;
export const moveText = { en, ar };

export function explainMove(error: unknown, locale: "ar" | "en"): string {
  const [marker, code] = (error instanceof Error ? error.message : String(error)).split("|");
  return (marker === "data_error" && (moveText[locale].errors[code] ?? outputsText[locale].errors[code])) || unknownError(error, locale);
}
