type Rule = readonly [RegExp | string, string];

/** In order. The result page talks to the person ("your data", "judge whether..."); a thesis talks about the study. */
const ENGLISH: Rule[] = [
  ["The last tables show what the model leaves over.", "The tables of what is left over show what the model does not account for."],
  ["Do not rely on this solution yet: ", "This solution is not dependable yet: "],
  [" Read the relationships with care until the model fits.", " Until the model fits, its relationships are uncertain."],
  ["so read it with the measures above", "so it is read together with the fit measures"],
  ["Trust the 95% intervals more than the P column.", "The 95% intervals are more dependable here than the P column."],
  [
    "Change the model only where your theory or the wording of the items gives a reason, and say in the thesis that you changed it after seeing the data.",
    "A change to the model needs a reason in the theory or in the wording of the items, and a change made after seeing the data has to be stated.",
  ],
  ["so do not rely on their shares", "so their shares are not dependable"],
  [" Honest people can show one too, and the app removes nobody.", " Honest people can show one too."],
  ["See whether the study says that it used one: ", "It is not known here whether the study used one: "],
  [" If the question allows lower or higher ones, write them beside the axis.", ""],
  [/No \S+, or not enough information\? (The real .*?) If all of these are small to you, .*? not enough to tell\./, "$1"],
  [/To get an answer, write the smallest .*? that matters to you beside the columns\./, ""],
  [/^The (\S+) matters: the whole interval is beyond (.*?), the smallest that matters to you\./, "The $1 is large enough to matter: the whole interval is beyond $2, the smallest value set as important."],
  [/There is no (\S+) that matters to you/, "There is no $1 of the size set as important"],
  ["it is too small to matter to you", "it is smaller than the size set as important"],
  [/, the smallest that matters to you: /, ", the smallest value set as important: "],
  ["Too small to matter to you: ", "Smaller than the size set as important: "],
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
  // People inside places, change over time, missing answers and hidden groups.
  ["Use this result as a description: with", "This result is a description only: with"],
  ["so read the counts of people as a description.", "so the counts of people are a description only."],
  [" Read the averages at each time as well.", " The averages at each time say more than the line."],
  [". Report both.", "."],
  ["the columns you chose can explain", "the chosen columns can explain"],
  ["so do not rely on the group of a single person", "so the group of a single person is not dependable"],
  [" Try fewer groups.", ""],
  [/^You chose (\S+) groups\. The best fit has (\S+) \(lowest BIC\), so explain your choice\./, "The study chose $1 groups, while the best fit has $2 (lowest BIC)."],
  [/^You chose (\S+) groups, which/, "The study chose $1 groups, which"],
  [" Their names are yours to give.", " Their names were chosen in the study."],
  ["in your file", "in the data file"],
  [/\byour data\b/g, "the data"],
  [/\bYour data\b/g, "The data"],
];

const ARABIC: Rule[] = [
  ["الجداول الأخيرة تعرض ما لم يشرحه النموذج.", "تعرض جداول مؤشرات التعديل ما لم يشرحه النموذج."],
  ["لا تعتمد على هذه النتيجة بعد: ", "هذه النتيجة لا يُعتمد عليها بعد: "],
  [" اقرأ العلاقات بحذر حتى تتحسن المطابقة.", " وتبقى العلاقات غير مؤكدة حتى تتحسن المطابقة."],
  ["فاقرأه مع المؤشرات السابقة", "لذلك يُقرأ مع مؤشرات المطابقة"],
  ["اعتمد على فترات الثقة 95% أكثر من عمود القيمة الاحتمالية.", "لذلك ففترات الثقة 95% أدق هنا من عمود القيمة الاحتمالية."],
  [
    "لا تعدّل النموذج إلا إذا كان في النظرية أو في صياغة الفقرات سبب، واذكر في الرسالة أنك عدّلته بعد رؤية البيانات.",
    "وتعديل النموذج يحتاج إلى سبب من النظرية أو من صياغة الفقرات، وأي تعديل بعد رؤية البيانات يجب ذكره.",
  ],
  ["فلا تعتمد على أنصبتها", "فلا يُعتمد على أنصبتها"],
  ["العلامة سبب للمراجعة وليست دليلًا. قد تظهر عند شخص أجاب بصدق، والبرنامج لا يحذف أحدًا.", "العلامة سبب للفحص وليست دليلًا، فقد تظهر عند شخص أجاب بصدق."],
  ["على الجملة وعكسها", "على العبارة وعكسها"],
  ["، فانظر هل ذكر البحث أنه استخدمه: ", "، ولا يُعرف هنا هل استخدمه البحث: "],
  [" إذا كان السؤال يسمح بإجابات أقل أو أعلى، فاكتبها عند المحور.", ""],
  [/هل لا \S+ \S+، أم أن المعلومات لا تكفي؟ (.*?) إذا كانت كل هذه القيم صغيرة في نظرك، .*? لا يكفون للحكم\./, "$1"],
  [/لتحصل على حكم واضح، اكتب أصغر .*? بجانب اختيار الأعمدة\./, ""],
  [/^([^:]+): فترة الثقة كلها أبعد من (.*?)، وهو أصغر ما يهمك\./, "$1: فترة الثقة كلها أبعد من $2، وهو أصغر قدر اعتُبر مهمًا."],
  [/(?<!أصغر )(علاقة|فرق) [تي]همك/, "$1 بالقدر الذي اعتُبر مهمًا"],
  ["لكنها أصغر من أن تهمك", "لكنها أصغر من القدر الذي اعتُبر مهمًا"],
  ["لكنه أصغر من أن يهمك", "لكنه أصغر من القدر الذي اعتُبر مهمًا"],
  ["، وهو أصغر ما يهمك: ", "، وهو أصغر قدر اعتُبر مهمًا: "],
  [/^أصغر من أن يهمك: /, "أصغر من القدر الذي اعتُبر مهمًا: "],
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
  ["استخدم النتيجة للوصف: مع", "لذلك فالنتيجة للوصف فقط: مع"],
  ["، فاقرأ الأرقام الخاصة بالأماكن بحذر.", "، لذلك فالأرقام الخاصة بالأماكن أقل دقة."],
  ["، فاقرأ أعداد الأشخاص كوصف فقط.", "، لذلك فأعداد الأشخاص وصف فقط."],
  [" اقرأ متوسطات كل مرة أيضًا.", " ومتوسطات كل مرة أدق من الخط."],
  [". اذكر النتيجتين.", "."],
  ["الأعمدة التي اخترتها تفسر", "الأعمدة المختارة تفسر"],
  ["فلا تعتمد على تصنيف شخص بعينه", "فلا يُعتمد على تصنيف شخص بعينه"],
  [" جرّب عددًا أقل من الأنواع.", ""],
  [/^اخترت (\S+) أنواع\. العدد الأنسب للبيانات هو (\S+) \(أقل BIC\)، فوضّح سبب اختيارك\./, "اختارت الدراسة $1 أنواع، والعدد الأنسب للبيانات هو $2 (أقل BIC)."],
  [/^اخترت (\S+) أنواع، وهو/, "اختارت الدراسة $1 أنواع، وهو"],
  [" وتسميتها قرارك أنت.", " وأسماؤها من اختيار الدراسة."],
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
  /بياناتك|خريطتك|ملفك|منك(?![\u0621-\u064a])|يهمك|راجع|احكم|تأكد|(?<![\u0621-\u064a])(ف?لا )?تعتمد عليها وحدها|لا تعتمد|فاعتبر|استخدم |فاعكس|أخذنا|نعتبر|رأيك|نظرك|الجملة|الجمل |(?<![\u0621-\u064a])(ف?(?:اعتمد|اقرأ|اكتب|انظر|تهمك)|لا تعدّل|لتحصل|و?اذكر|اخترت|جرّب|فوضّح|قرارك|اختيارك)|\b([Yy]ours?|[Yy]ou|[Jj]udge|[Cc]heck that|check their|[Rr]eview|[Uu]se this|[Ss]ee the|we|treat these|[Dd]o not rely|[Rr]ead the relationships|so read it|[Tt]rust the|[Cc]hange the model|write (?:them|the)|[Ss]ee whether|[Rr]eport both|[Tt]ry (?:fewer|more)|[Rr]ead the (?:averages|counts)|explain your|[Tt]he sentences?|sentences above)\b/;
