/** Texts for a thesis that was damaged in one place, and for a page that could not be shown. */
import type { DamagedPart } from "../views/outputs";

const en = {
  parts: {
    results: "how some results were made",
    work: "the open data and its choices",
    data: "the list of data files and their preparation",
    chapter: "the results chapter",
    viva: "the answers to the committee",
    papers: "the papers of the thesis",
    comments: "the comments of the supervisor",
    prior: "the earlier studies",
    words: "the names and words",
    plans: "the plans",
  } as Record<DamagedPart, string>,
  some: (list: string) => `Some parts of this thesis could not be read whole: ${list}. The app shows what it could read. The rest stays in the file as it came.`,
  title: "This page could not be shown",
  text: "Something that it shows is damaged, or the app made a mistake. The app stays open, and nothing on your disk was changed: your theses and data files are as they were.",
  whole: "Something that the app shows is damaged, or the app made a mistake. Nothing on your disk was changed: your theses and data files are as they were.",
  retry: "Try again",
  home: "Go on from the start page",
  reopen: "Start the app again",
  details: "For the person who helps you",
};
export type DamagedText = typeof en;

const ar: DamagedText = {
  parts: {
    results: "طريقة حساب بعض النتائج",
    work: "البيانات المفتوحة واختياراتها",
    data: "قائمة ملفات البيانات وتجهيزها",
    chapter: "فصل النتائج",
    viva: "إجابات أسئلة اللجنة",
    papers: "أوراق الرسالة",
    comments: "ملاحظات المشرف",
    prior: "الدراسات السابقة",
    words: "الأسماء والكلمات",
    plans: "الخطط",
  },
  some: (list) => `أجزاء من هذه الرسالة لم نتمكن من قراءتها كاملة: ${list}. البرنامج يعرض ما أمكنت قراءته، والباقي محفوظ في الملف كما جاء.`,
  title: "تعذر عرض هذه الصفحة",
  text: "في هذه الصفحة شيء تالف، أو أخطأ البرنامج. البرنامج ما زال مفتوحًا، ولم يتغير شيء على جهازك: رسائلك وملفات بياناتك كما كانت.",
  whole: "شيء مما يعرضه البرنامج تالف، أو أخطأ البرنامج. لم يتغير شيء على جهازك: رسائلك وملفات بياناتك كما كانت.",
  retry: "حاول مرة أخرى",
  home: "أكمل من صفحة البداية",
  reopen: "ابدأ البرنامج من جديد",
  details: "لمن يساعدك",
};

export const damagedText = { en, ar };
/** Which parts of a thesis could not be read whole. */
export const sayDamaged = (parts: DamagedPart[], locale: "ar" | "en") => damagedText[locale].some(parts.map((p) => damagedText[locale].parts[p]).join(locale === "ar" ? "، " : ", "));
