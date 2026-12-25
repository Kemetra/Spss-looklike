/** Texts about the output files of SPSS: opening them, and comparing the app with the person's own SPSS. */
const en = {
  errors: {
    spv_too_old: "This file is from SPSS 15 or older (.spo). Only files that end in .spv can be opened, from SPSS 16 and later.",
    spv_wrong_kind: "Choose an SPSS output file. Its name ends in .spv.",
    spv_unreadable: "This SPSS output file is damaged, or it is not an SPSS file.",
    spv_password: "This file has a password. Open it in SPSS and save a copy without a password.",
    spv_too_large: "This output file is too large to open here. In SPSS, delete the parts you do not need and save a copy.",
    trial_other_output: "This is an SPSS output file, but not of our commands. Run the saved commands in SPSS first, then save the output and choose it here.",
    trial_save_failed: "The commands could not be saved here. Try another folder.",
  } as Record<string, string>,

  open: "Open an SPSS output file",
  openHint: "Files that end in .spv open here without SPSS. The file itself never changes.",
  opened: "SPSS output",
  from: (file: string, version: string) => `From the file ${file}${version && `, saved by SPSS ${version}`}. SPSS calculated these numbers, not this app.`,
  tables: (n: number) => `Tables: ${n}`,
  noTables: "This file has no tables that can be shown.",
  commands: "Commands that ran",
  notCommands: "Word and Excel get the tables and texts, without the commands.",
  notShown: (n: number) => `Parts of the file that cannot be shown here: ${n}. Each one is named in its place. Open them in SPSS.`,
  missing: {
    chart: (title: string) => `A chart${title && ` (${title})`}. SPSS does not save charts as pictures, so it can be seen only in SPSS.`,
    old_table: (title: string) => `A table in an old format${title && ` (${title})`}.`,
    model: (title: string) => `A part that only SPSS can draw${title && ` (${title})`}.`,
    damaged: (title: string) => `A damaged table${title && ` (${title})`}.`,
  },

  trial: {
    title: "Compare with your own SPSS",
    text: (questions: number, numbers: number) =>
      `If SPSS is on your computer, or on one you can use, you can test the app against it: ${questions} analyses and ${numbers} numbers, on 160 invented people. SPSS has to run them only once.`,
    steps: [
      "Save the commands. The invented people are inside the same file.",
      "Start SPSS with no other data open. Choose File, Open, Syntax, and pick the file you saved. Then choose Run, All.",
      "Wait until SPSS finishes. In its output window choose File, Save As, and keep the type .spv.",
      "Open that output file here.",
    ],
    modules: "Some analyses need extra parts of SPSS. If your copy lacks one, SPSS shows an error for it and goes on. That is fine.",
    saveCommands: "Save the commands for SPSS",
    commandsSaved: (file: string) => `Saved: ${file}`,
    fileName: "Compare with Thesis Studio",
    fileKind: "SPSS commands",
    open: "Open the output of SPSS",
    outputKind: "SPSS output",
    progress: (n: number, of: number) => `Comparing analysis ${n} of ${of}...`,
    allAgree: (n: number, version: string) => `All ${n} numbers agree with ${version || "SPSS"}.`,
    counts: (agrees: number, differs: number, unclear: number, version: string) =>
      `Compared with ${version || "SPSS"}. Agree: ${agrees}. Differ: ${differs}. Not found in the output: ${unclear}.`,
    differsMeaning: "A number that differs can come from another method in this version of SPSS, or from a mistake in the app. Send the Word file to the makers of the app, so that they can look at each one.",
    unclearMeaning: "Not found means that the app did not recognise the place of the number in the tables of SPSS. The nearest number is shown, so you can look for yourself.",
    unanswered: (n: number) => `SPSS gave no tables for ${n} analyses, most often because your copy does not have that part:`,
    of: (good: number, all: number) => `${good} of ${all} agree`,
    headers: { what: "Number", ours: "This app", spss: "SPSS", verdict: "Result" },
    verdicts: { agrees: "Agrees", differs: "Differs", unclear: "Not found" },
    nearest: (n: string) => `nearest: ${n}`,
    none: "none",
    save: "Save the comparison to Word",
    reportTitle: "The app compared with SPSS",
    about: (file: string, r: string, app: string, when: string) => `SPSS output: ${file}. Calculated on this computer with R ${r} and app version ${app}, ${when}.`,
    precision: "Numbers count as equal when they agree in at least six digits. Where both programs search for the best answer step by step, they may stop a little apart, so three digits are enough there.",
  },
};

const ar: typeof en = {
  errors: {
    spv_too_old: "هذا الملف من SPSS 15 أو أقدم (امتداده spo). يمكن فتح الملفات التي امتدادها spv فقط، من SPSS 16 وما بعده.",
    spv_wrong_kind: "اختر ملف مخرجات من SPSS، وامتداده spv.",
    spv_unreadable: "ملف مخرجات SPSS هذا تالف، أو أنه ليس من SPSS.",
    spv_password: "لهذا الملف كلمة سر. افتحه في SPSS واحفظ منه نسخة بدون كلمة سر.",
    spv_too_large: "ملف المخرجات هذا أكبر من أن يُفتح هنا. احذف منه في SPSS ما لا تحتاجه واحفظ نسخة.",
    trial_other_output: "هذا ملف مخرجات من SPSS، لكنه ليس ناتج أوامرنا. شغّل الأوامر المحفوظة في SPSS أولًا، ثم احفظ المخرجات واخترها هنا.",
    trial_save_failed: "تعذر حفظ الأوامر هنا. جرّب مجلدًا آخر.",
  },

  open: "افتح مخرجات SPSS",
  openHint: "الملفات التي امتدادها spv تُفتح هنا بدون SPSS، والملف نفسه لا يتغير.",
  opened: "مخرجات SPSS",
  from: (file, version) => `من ملف ${file}${version && `، محفوظ ببرنامج SPSS إصدار ${version}`}. هذه الأرقام حسبها SPSS، وليس هذا البرنامج.`,
  tables: (n) => `عدد الجداول: ${n}`,
  noTables: "لا توجد في هذا الملف جداول يمكن عرضها.",
  commands: "الأوامر التي اشتغلت",
  notCommands: "تنتقل الجداول والنصوص إلى Word وExcel بدون الأوامر.",
  notShown: (n) => `أجزاء من الملف لا يمكن عرضها هنا: ${n}. اسم كل جزء مكتوب في مكانه، ويمكنك رؤيته في SPSS.`,
  missing: {
    chart: (title) => `رسم بياني${title && ` (${title})`}. لا يحفظ SPSS الرسوم كصور، فلا يمكن رؤيته إلا في SPSS.`,
    old_table: (title) => `جدول محفوظ بشكل قديم${title && ` (${title})`}.`,
    model: (title) => `جزء لا يرسمه إلا SPSS${title && ` (${title})`}.`,
    damaged: (title) => `جدول تالف${title && ` (${title})`}.`,
  },

  trial: {
    title: "قارن مع SPSS الموجود عندك",
    text: (questions, numbers) =>
      `إذا كان SPSS على جهازك، أو على جهاز يمكنك استخدامه، فيمكنك اختبار البرنامج أمامه: ${questions} تحليلًا و${numbers} رقمًا، على 160 شخصًا خياليًا. يكفي أن يشغّلها SPSS مرة واحدة.`,
    steps: [
      "احفظ ملف الأوامر. الأشخاص الخياليون موجودون داخل الملف نفسه.",
      "افتح SPSS بدون أي بيانات أخرى. اختر File ثم Open ثم Syntax، واختر الملف الذي حفظته. ثم اختر Run ثم All.",
      "انتظر حتى ينتهي SPSS. في نافذة المخرجات اختر File ثم Save As، واترك النوع spv كما هو.",
      "افتح ملف المخرجات هنا.",
    ],
    modules: "بعض التحليلات تحتاج إلى أجزاء إضافية من SPSS. إذا لم يكن الجزء في نسختك، يعرض SPSS رسالة خطأ لهذا التحليل ويكمل الباقي. هذا عادي.",
    saveCommands: "احفظ الأوامر لبرنامج SPSS",
    commandsSaved: (file) => `تم الحفظ: ${file}`,
    fileName: "مقارنة مع Thesis Studio",
    fileKind: "أوامر SPSS",
    open: "افتح ناتج SPSS",
    outputKind: "مخرجات SPSS",
    progress: (n, of) => `جارٍ مقارنة التحليل ${n} من ${of}...`,
    allAgree: (n, version) => `كل الأرقام متطابقة مع ${version || "SPSS"}، وعددها ${n}.`,
    counts: (agrees, differs, unclear, version) => `المقارنة مع ${version || "SPSS"}. متطابق: ${agrees}. مختلف: ${differs}. لم نجده في المخرجات: ${unclear}.`,
    differsMeaning: "قد يختلف الرقم لأن هذا الإصدار من SPSS يستخدم طريقة أخرى، أو بسبب خطأ في البرنامج. أرسل ملف Word لمن يطوّر البرنامج ليراجع كل رقم مختلف.",
    unclearMeaning: "«لم نجده» معناها أن البرنامج لم يتعرف على مكان الرقم في جداول SPSS. يظهر أقرب رقم لتراجعه بنفسك.",
    unanswered: (n) => `تحليلات لم يُخرج لها SPSS جداول، وعددها ${n}، والسبب غالبًا أن هذا الجزء ليس في نسختك:`,
    of: (good, all) => `متطابق: ${good} من ${all}`,
    headers: { what: "الرقم", ours: "هذا البرنامج", spss: "SPSS", verdict: "النتيجة" },
    verdicts: { agrees: "متطابق", differs: "مختلف", unclear: "لم نجده" },
    nearest: (n) => `الأقرب: ${n}`,
    none: "لا يوجد",
    save: "احفظ المقارنة في Word",
    reportTitle: "مقارنة البرنامج مع SPSS",
    about: (file, r, app, when) => `مخرجات SPSS: ${file}. تم الحساب على هذا الجهاز ببرنامج R إصدار ${r} وإصدار البرنامج ${app}، ${when}.`,
    precision: "نعتبر الرقمين متطابقين إذا اتفقا في ستة أرقام على الأقل. وفي التحليلات التي يبحث فيها البرنامجان عن أفضل حل خطوة بخطوة قد يتوقفان عند نقطتين متقاربتين، فتكفي فيها ثلاثة أرقام.",
  },
};
export const spssFilesText = { en, ar };

/** The text of an error that belongs to these files; null for any other. */
export function spssFileError(code: string | undefined, locale: "ar" | "en"): string | null {
  return (code && spssFilesText[locale].errors[code]) || null;
}
