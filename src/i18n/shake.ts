/** Texts for "shake the result": the main analysis again under every other defensible choice. */
const en = {
  title: "Does the result hold with other choices?",
  hint: "Another careful researcher could have chosen another test, or left out the farthest values. The app tries all these ways and shows them beside your result, whatever they say.",
  relationship: "Which relationship?",
  factors: "Factors that could be in the model or not (up to 3)",
  factorsHelp: "Mark only a factor that you could defend both ways. The app tries the model with and without it.",
  ways: "What will be tried",
  tests: "Test",
  people: "People",
  sets: "Factors",
  withAndWithout: (names: string) => `With and without: ${names}`,
  upTo: (n: number) => `At most ${n} ways. A rule that leaves out nobody is not counted.`,
  reason: "Why did you choose the main analysis?",
  reasonHelp: "Write it now, before you see the rest. It is kept with the result and cannot be changed afterwards.",
  example: "Example: Welch's test, because the spread may differ between the groups, and everyone who answered.",
  exampleTwice: "Example: the paired t-test, because the question is about the average change, with everyone who answered both times.",
  missing: "Write your reason first.",
  run: "Lock my reason and try the ways",
  another: "Try another relationship",
};

const ar: typeof en = {
  title: "هل تثبت النتيجة مع اختيارات أخرى؟",
  hint: "قد يختار باحث آخر دقيق اختبارًا آخر، أو يستبعد القيم البعيدة جدًا. البرنامج يجرب كل هذه الطرق ويعرضها بجانب نتيجتك، مهما كانت.",
  relationship: "أي علاقة؟",
  factors: "عوامل يمكن أن تكون في النموذج أو خارجه (3 على الأكثر)",
  factorsHelp: "علّم فقط على عامل تستطيع الدفاع عن وجوده وعن غيابه. البرنامج يجرب النموذج به وبدونه.",
  ways: "ما سيُجرَّب",
  tests: "الاختبار",
  people: "الأشخاص",
  sets: "العوامل",
  withAndWithout: (names) => `مرة بها ومرة بدونها: ${names}`,
  upTo: (n) => `عدد الطرق ${n} على الأكثر. القاعدة التي لا تستبعد أحدًا لا تُحسب.`,
  reason: "لماذا اخترت التحليل الأساسي؟",
  reasonHelp: "اكتب السبب الآن، قبل أن ترى الباقي. يُحفظ مع النتيجة ولا يمكن تغييره بعد ذلك.",
  example: "مثال: اختبار ولش، لأن التشتت قد يختلف بين المجموعتين، مع كل من أجابوا.",
  exampleTwice: "مثال: اختبار ت للعينات المترابطة، لأن السؤال عن متوسط التغير، مع كل من أجابوا في المرتين.",
  missing: "اكتب السبب أولًا.",
  run: "ثبّت السبب وجرّب الطرق",
  another: "جرّب علاقة أخرى",
};

export const shakeText = { en, ar };
