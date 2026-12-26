/** What the app says about a file that it just saved. */
const en = {
  saved: "Saved:",
  open: "Open it",
  openNamed: (name: string) => `Open ${name}`,
  show: "Show it in its folder",
  showBoth: "Show them in their folder",
  gone: "This file is no longer in its place. It may have been moved, or its name may have changed.",
  noProgram: "This computer has no program that opens this kind of file. The file itself is saved in its place.",
  failed: "The file did not open from here. It is saved in its place, and you can open it from its folder.",
};

const ar: typeof en = {
  saved: "تم الحفظ:",
  open: "افتحه",
  openNamed: (name) => `افتح ${name}`,
  show: "اعرضه في مجلده",
  showBoth: "اعرضهما في مجلدهما",
  gone: "هذا الملف لم يعد في مكانه. ربما نُقل أو تغيّر اسمه.",
  noProgram: "لا يوجد على هذا الجهاز برنامج يفتح هذا النوع من الملفات. الملف نفسه محفوظ في مكانه.",
  failed: "لم يُفتح الملف من هنا. هو محفوظ في مكانه، وتستطيع فتحه من مجلده.",
};

export const savedFilesText = { en, ar };
