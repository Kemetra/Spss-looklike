import type { LookStyle } from "../look";

/** Texts of the choice of a look, on the Output page. */
const en = {
  title: "The look of tables and drawings",
  hint: "Your choice applies to everything, here and in Word, Excel and PDF, and stays for next time. The numbers do not change.",
  styles: {
    app: ["App", "The colours of this app"],
    spss: ["SPSS", "A full grid, like SPSS output"],
    apa: ["Research (APA)", "Few lines, like a journal"],
    thesis: ["Thesis", "With the font and size a faculty asks for"],
  } as Record<LookStyle, [name: string, about: string]>,
  sampleGroup: "Group",
  sampleMean: "Mean",
  sampleRows: ["Male", "Female"],
  thesisHint: "Take the font and sizes from the faculty's guide. The font must be installed on the computer that opens the file.",
  setup: "Settings of",
  unnamed: (n: number) => `Thesis ${n}`,
  setupName: "Name of these settings",
  addSetup: "Settings for another thesis",
  removeSetup: "Delete these settings",
  font: "Font",
  textSize: "Text size",
  tableSize: "Table size",
  firstTable: "Number of the first table",
  wide: "In Word, a table with many columns gets smaller letters so that it fits the page.",
};

const ar: typeof en = {
  title: "شكل الجداول والرسوم",
  hint: "اختيارك يمشي على كل شيء، هنا وفي Word وExcel وPDF، ويبقى للمرة القادمة. الأرقام لا تتغير.",
  styles: {
    app: ["البرنامج", "ألوان هذا البرنامج"],
    spss: ["SPSS", "شبكة كاملة مثل مخرجات SPSS"],
    apa: ["الأبحاث (APA)", "خطوط قليلة مثل المجلات العلمية"],
    thesis: ["الرسالة", "بالخط والحجم الذي تطلبه الكلية"],
  },
  sampleGroup: "المجموعة",
  sampleMean: "المتوسط",
  sampleRows: ["ذكور", "إناث"],
  thesisHint: "خذ الخط والأحجام من دليل الكلية. ويجب أن يكون الخط موجودًا على الجهاز الذي يفتح الملف.",
  setup: "إعدادات",
  unnamed: (n) => `رسالة ${n}`,
  setupName: "اسم هذه الإعدادات",
  addSetup: "إعدادات لرسالة أخرى",
  removeSetup: "احذف هذه الإعدادات",
  font: "الخط",
  textSize: "حجم الكلام",
  tableSize: "حجم الجداول",
  firstTable: "رقم أول جدول",
  wide: "في Word، الجدول الذي فيه أعمدة كثيرة يُكتب بحروف أصغر ليتسع في الصفحة.",
};

export const looksText = { en, ar };
