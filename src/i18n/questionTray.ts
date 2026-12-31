import { arabicCount, many } from "./thesisMap";

/** Texts of "What does this answer rest on?", the closed part in the panel of a hypothesis. */

/** Who a result counted: `used` can be a range. `unit`: the rows are units. `group`: it is about one group only. `every`: those with every measurement. */
export interface Counted {
  used: string;
  total: number;
  unit?: string;
  group?: { column: string; text: string };
  every: boolean;
  /** How many people were taken out of the file before. They are not in `total`. */
  without?: number;
}

const en = {
  title: "What does this answer rest on?",
  things: (n: number) => `${many(n, "thing", "things")} to look at`,
  noTest: "No test of it is chosen as the one that decides.",
  counted: ({ used, total, unit, group, every, without }: Counted) =>
    `${used} of the ${total} ${unit ? `units of “${unit}”` : "rows"}${group ? ` in the group “${group.text}” of “${group.column}”` : unit ? "" : without ? " that stay" : " of the file"}${every ? ", those with every measurement" : ""}${without ? ` (left out before: ${without})` : ""}`,
  notSaid: "Nobody has said how these answers were collected.",
  noPlan: "It is not compared with a plan made before.",
  data: { now: "from the data as they are now", old: "", unknown: "the app cannot tell whether the data are still the same" },
  same: "They come from the same people, so they are not separate confirmations.",
  some: "Some of them come from the same people, so those are not separate confirmations.",
  unsure: "The app cannot tell whether they come from the same people.",
  different: "They come from different data. The app does not say whether their numbers can be compared.",
  apart: "They are listed one by one and not in one drawing, because their numbers may not measure the same thing.",
  toLook: "To look at",
  gone: (n: number) => (n === 1 ? "A linked result was deleted, so nothing of it counts here." : `${n} linked results were deleted, so nothing of them counts here.`),
  openInChapter: "Open in the chapter",
  seeAsked: "See the analysis that it asks for",
  kept: "You kept these results, although they seem to answer another question.",
  old: "A linked result is from before a change. What changed stands beside the result.",
  limits: "What limits the linked results:",
  noRemark: "No remark here does not mean that the result is right.",
  notJudged: "What the app could not judge",
  notJudgedWhy: {
    noData: "Whether the results answer these words: no data file is open.",
    words: "Whether the results answer these words: the app did not understand the whole of them.",
    results: "Whether the results answer these words: the app cannot tell what a linked result is about in the open data.",
  },
  byRules: "By the rules of the app, from the results that are linked now:",
  noComment: "You have not written an interpretation yet.",
  readComment: "Read or change it in the chapter",
  writeComment: "Write it in the chapter",
};

const ar: typeof en = {
  title: "على ماذا تقوم هذه الإجابة؟",
  things: (n) => arabicCount(n, ["أمر واحد للنظر", "أمران للنظر", "أمور للنظر", "أمرًا للنظر", "أمر للنظر"]),
  noTest: "لم يُختر منها اختبار يحسم.",
  counted: ({ used, total, unit, group, every, without }) =>
    `المحسوب من ${unit ? `وحدات «${unit}»` : "صفوف"}${group ? `${unit ? " في" : ""} المجموعة «${group.text}» في «${group.column}»` : unit ? "" : without ? " الملف الباقية" : " الملف"}: ${used} من ${total}${every ? "، وهي التي فيها كل القياسات" : ""}${without ? ` (المستبعد قبلها: ${without})` : ""}`,
  notSaid: "لم يذكر أحد كيف جُمعت هذه الإجابات.",
  noPlan: "ليست هناك مقارنة بينها وبين خطة سابقة.",
  data: { now: "من البيانات كما هي الآن", old: "", unknown: "ولا يستطيع البرنامج معرفة هل ما زالت البيانات كما هي" },
  same: "مصدرها الأشخاص أنفسهم، فلا يؤكد بعضها بعضًا تأكيدًا مستقلًا.",
  some: "مصدر بعضها الأشخاص أنفسهم، فلا يؤكد هذا البعض بعضه بعضًا تأكيدًا مستقلًا.",
  unsure: "لا يستطيع البرنامج معرفة هل مصدرها الأشخاص أنفسهم.",
  different: "مصدرها بيانات مختلفة. ولا يقول البرنامج إن كانت أرقامها قابلة للمقارنة.",
  apart: "هي مذكورة واحدة واحدة وليست في رسم واحد، لأن أرقامها قد لا تقيس الشيء نفسه.",
  toLook: "ما يحتاج إلى نظر",
  gone: (n) => (n === 1 ? "حُذفت نتيجة مرتبطة، فلا يُحسب منها شيء هنا." : `النتائج المرتبطة التي حُذفت: ${n}، فلا يُحسب منها شيء هنا.`),
  openInChapter: "افتح في الفصل",
  seeAsked: "اعرض التحليل المطلوب",
  kept: "أبقيت هذه النتائج مع أنها تبدو إجابة عن سؤال آخر.",
  old: "إحدى النتائج المرتبطة محسوبة قبل تغيير، وما تغيّر مكتوب بجانبها.",
  limits: "ما يحد من النتائج المرتبطة:",
  noRemark: "عدم وجود ملاحظة هنا لا يعني أن النتيجة صحيحة.",
  notJudged: "ما لم يستطع البرنامج الحكم عليه",
  notJudgedWhy: {
    noData: "هل تجيب النتائج عن هذا النص: لا يوجد ملف بيانات مفتوح.",
    words: "هل تجيب النتائج عن هذا النص: لم يفهم البرنامج النص كله.",
    results: "هل تجيب النتائج عن هذا النص: لا يستطيع البرنامج معرفة موضوع إحدى النتائج المرتبطة في البيانات المفتوحة.",
  },
  byRules: "بقواعد البرنامج، من النتائج المرتبطة الآن:",
  noComment: "لم تكتب تفسيرًا بعد.",
  readComment: "اقرأه أو غيّره في الفصل",
  writeComment: "اكتبه في الفصل",
};

export const questionTrayText = { en, ar };
