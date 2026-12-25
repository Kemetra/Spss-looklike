type Rule = readonly [RegExp | string, string];

/** In order. The result page talks to the person ("your data", "judge whether..."); a thesis talks about the study. */
const ENGLISH: Rule[] = [
  [" Judge whether it matters in practice.", ""],
  ["The order of the columns is your assumption.", "The order of the variables is an assumption of the study."],
  ["The direction of the arrows is your assumption.", "The direction of the arrows is an assumption of the study."],
  [", so review the lowest loadings.", "."],
  ["the smallest difference you care about", "the smallest difference set as important"],
  ["Use this result as a description only.", "This result is a description only."],
  ["They may be worded in reverse, so check their text.", "They may be worded in reverse."],
  [" Review their meaning.", ""],
  [/ If they are worded in reverse, reverse them first in “[^”]*”\./, " They may be worded in reverse."],
  ["Check that these people are not different from the rest.", "These people may differ from the rest."],
  ["The sentence about pairs uses", "The statement about pairs uses"],
  ["the sentences above use it", "the statements in the text use it"],
  [/\b(the|The) sentence uses/g, "$1 interpretation uses"],
  ["is calculated and used in the sentence", "is calculated and used in the interpretation"],
  ["If we take one person from each group at random", "If one person is taken from each group at random"],
  ["See the last table, and do not rely on it alone.", "It is not dependable on its own."],
  [", so treat these numbers as rough.", ", so these numbers are rough."],
  ["so do not rely on comparing its relationships", "so a comparison of its relationships is not dependable"],
  ["as strong as a column you held is missing", "as strong as a column that was held constant is missing"],
  ["If your map is right, ", "If the assumed map of causes is right, "],
  ["Your map says that", "The assumed map of causes says that"],
  ["The map is your opinion. The app cannot prove that it is right, or that nothing is missing from it.", "The map of causes is an assumption of the study. The data cannot prove that it is right, or that nothing is missing from it."],
  ["in your file", "in the data file"],
  [/\byour data\b/g, "the data"],
  [/\bYour data\b/g, "The data"],
];

const ARABIC: Rule[] = [
  ["لكن الفرق صغير، فاحكم على أهميته العملية.", "لكن الفرق صغير."],
  ["ترتيب الأعمدة افتراض منك.", "ترتيب المتغيرات افتراض من الدراسة."],
  ["اتجاه الأسهم افتراض منك.", "اتجاه الأسهم افتراض من الدراسة."],
  ["، فراجع أقل التشبعات.", "."],
  ["الفرق أصغر من أن يهمك", "الفرق أصغر من أن تكون له أهمية"],
  ["أصغر فرق يهمك", "أصغر فرق اعتُبر مهمًا"],
  ["استخدم النتيجة للوصف فقط.", "لذلك فالنتيجة للوصف فقط."],
  ["قد تكون صياغتها عكسية، فراجع نصها.", "قد تكون صياغتها عكسية."],
  [" راجع معناها.", ""],
  [/ إذا كانت صياغتها عكسية، فاعكس درجاتها أولًا من «[^»]*»\./, " قد تكون صياغتها عكسية."],
  ["تأكد أن أصحابها لا يختلفون عن الباقين.", "وقد يختلف أصحابها عن الباقين."],
  ["الجملة المكتوبة تعتمد على", "يعتمد التفسير على"],
  ["جملة الأزواج تعتمد على", "يعتمد ما ذُكر عن الأزواج على"],
  ["وعليها تعتمد الجمل السابقة", "وعليها يعتمد التفسير"],
  [/لذلك تعتمد الجملة على|تعتمد الجملة على/g, "يعتمد التفسير على"],
  ["وتعتمد عليها الجملة", "ويعتمد عليها التفسير"],
  ["الجملة تعتمد على", "يعتمد التفسير على"],
  ["إذا أخذنا شخصًا عشوائيًا من كل مجموعة", "إذا اختير شخص عشوائيًا من كل مجموعة"],
  ["راجع الجدول الأخير، ولا تعتمد عليها وحدها.", "ولا يُعتمد عليها وحدها."],
  ["، فاعتبر هذه الأرقام تقريبية.", "، فهذه الأرقام تقريبية."],
  ["نعتبرها هنا غير واضحة", "تُعتبر هنا غير واضحة"],
  ["فلا تعتمد على مقارنة علاقاته", "فلا يُعتمد على مقارنة علاقاته"],
  ["إذا كانت خريطتك صحيحة", "إذا كانت خريطة الأسباب المفترضة صحيحة"],
  ["خريطتك تقول إنه", "خريطة الأسباب المفترضة تقول إنه"],
  ["الخريطة رأيك أنت. لا يستطيع البرنامج أن يثبت أنها صحيحة", "خريطة الأسباب افتراض من الدراسة. لا تستطيع البيانات أن تثبت أنها صحيحة"],
  ["ولا يخبرنا شيئًا عن", "ولا يدل على شيء عن"],
  ["يشبهون من في ملفك", "يشبهون أفراد العينة"],
  ["في ملفك", "في ملف البيانات"],
  ["بياناتك", "البيانات"],
];

const NAMES = /(“[^”]*”|«[^»]*»)/;
const spans = (from: RegExp | string) => /[“«]/.test(typeof from === "string" ? from : from.source);
const swap = (text: string, [from, to]: Rule) => (typeof from === "string" ? text.replaceAll(from, to) : text.replace(from, to));

/** A sentence of the result page as it can stand in a thesis. Numbers and quoted names stay as they are. */
export function inThesisVoice(text: string, locale: "ar" | "en"): string {
  const rules = locale === "ar" ? ARABIC : ENGLISH;
  const whole = rules.filter(([from]) => spans(from)).reduce(swap, text);
  const inPart = rules.filter(([from]) => !spans(from));
  return whole
    .split(NAMES)
    .map((part, i) => (i % 2 === 1 ? part : inPart.reduce(swap, part)))
    .join("");
}

/** Words that talk to the person. The test looks for them in every sentence that the app can write. */
export const TO_THE_PERSON =
  /بياناتك|خريطتك|ملفك|منك(?![\u0621-\u064a])|يهمك|راجع|احكم|تأكد|(?<![\u0621-\u064a])(ف?لا )?تعتمد عليها وحدها|لا تعتمد|فاعتبر|استخدم |فاعكس|أخذنا|نعتبر|رأيك|الجملة|الجمل |\b([Yy]ours?|[Yy]ou|[Jj]udge|[Cc]heck that|check their|[Rr]eview|[Uu]se this|[Ss]ee the|we|treat these|do not rely|[Tt]he sentences?|sentences above)\b/;
