import type { MapRole } from "../views/causeMap";

const join = (names: string[], comma: string) => names.join(comma);

const en = {
  focal: "The cause you ask about",
  outcome: "The result",
  addColumn: "Add a column to the map",
  addHidden: "Add something that is not in your file",
  hiddenExample: "Such as: motivation",
  add: "Add",
  full: (most: number) => `The map holds at most ${most} boxes.`,
  how: "Draw an arrow from each thing to what it affects: drag from the dot under a box to another box. Or press the first box, then the second. Press an arrow to remove it.",
  canvas: "Your map",
  start: "Choose the cause and the result first. They will appear here.",
  lists: "Draw with lists instead of the mouse",
  from: "From",
  to: "To",
  addArrow: "Add the arrow",
  removeArrow: (from: string, to: string) => `Remove the arrow from ${from} to ${to}`,
  loop: (from: string, to: string) => `“${to}” already leads to “${from}”, so this arrow would make a circle. Remove the other way first.`,
  noRoute: (x: string, y: string) => `No arrows lead from “${x}” to “${y}” yet. Draw the way you expect.`,
  reversed: (x: string, y: string) => `Your arrows lead from “${y}” to “${x}”, the opposite of your question. Turn them round, or swap the cause and the result.`,
  advice: "What your map says",
  choice: "Any one of these is enough. Choose one:",
  nothing: "Hold nothing constant",
  open: (names: string[]) =>
    `“${join(names, "”, “")}” affects both sides and is not in your file, so the answer will not be complete. Run it anyway: the app will tell you how strong this missing cause must be to overturn the result.`,
  /** Written in the box. */
  notes: { hold: "hold constant", between: "leave out", after: "leave out", opens: "leave out", lacking: "missing", free: "" } as Record<MapRole, string>,
  hiddenNote: "not in the file",
  focalNote: "cause",
  outcomeNote: "result",
  reasons: {
    hold: (n) => `Hold constant: ${n}. Otherwise part of the relationship would be theirs.`,
    lacking: () => "",
    between: (n) => `Do not hold constant: ${n}. The effect passes through here, so holding it would hide part of it.`,
    after: (n) => `Do not hold constant: ${n}. This comes after the cause or the result.`,
    opens: (n) => `Do not hold constant: ${n}. Holding it would create a relationship that is not real.`,
    free: (n) => `Not needed: ${n}.`,
  } as Record<MapRole, (names: string) => string>,
  assumption: "The map is your opinion. The app cannot prove that it is right, or that nothing is missing from it.",
};

const ar: typeof en = {
  focal: "السبب الذي تسأل عنه",
  outcome: "النتيجة",
  addColumn: "أضف عمودًا إلى الخريطة",
  addHidden: "أضف شيئًا غير موجود في ملفك",
  hiddenExample: "مثل: الدافعية",
  add: "أضف",
  full: (most) => `أكبر عدد للمربعات في الخريطة ${most}.`,
  how: "ارسم سهمًا من كل شيء إلى ما يؤثر فيه: اسحب من النقطة تحت المربع إلى مربع آخر. أو اضغط على المربع الأول ثم الثاني. ولحذف سهم اضغط عليه.",
  canvas: "خريطتك",
  start: "اختر السبب والنتيجة أولًا، وسيظهران هنا.",
  lists: "ارسم بالقوائم بدلًا من الماوس",
  from: "من",
  to: "إلى",
  addArrow: "أضف السهم",
  removeArrow: (from, to) => `احذف السهم من ${from} إلى ${to}`,
  loop: (from, to) => `«${to}» يؤدي بالفعل إلى «${from}»، فهذا السهم سيصنع دائرة. احذف الطريق الآخر أولًا.`,
  noRoute: (x, y) => `لا توجد أسهم توصل من «${x}» إلى «${y}» بعد. ارسم الطريق الذي تتوقعه.`,
  reversed: (x, y) => `أسهمك توصل من «${y}» إلى «${x}»، وهذا عكس سؤالك. اعكس الأسهم، أو بدّل السبب والنتيجة.`,
  advice: "ماذا تقول خريطتك",
  choice: "أي واحد من هذه الاختيارات يكفي. اختر واحدًا:",
  nothing: "لا تثبّت شيئًا",
  open: (names) =>
    `«${join(names, "» و«")}» يؤثر في الناحيتين وليس في ملفك، فلن تكون الإجابة كاملة. شغّل التحليل على أي حال: سيخبرك البرنامج كم يجب أن يكون هذا السبب الناقص قويًا ليقلب النتيجة.`,
  notes: { hold: "ثبّته", between: "لا تثبّته", after: "لا تثبّته", opens: "لا تثبّته", lacking: "سبب ناقص", free: "" },
  hiddenNote: "ليس في الملف",
  focalNote: "السبب",
  outcomeNote: "النتيجة",
  reasons: {
    hold: (n) => `ثبّت: ${n}. وإلا فسيُحسب جزء من تأثيره على السبب الذي تسأل عنه.`,
    lacking: () => "",
    between: (n) => `لا تثبّت: ${n}. التأثير يمر من هنا، وتثبيته يخفي جزءًا منه.`,
    after: (n) => `لا تثبّت: ${n}. هذا يأتي بعد السبب أو بعد النتيجة.`,
    opens: (n) => `لا تثبّت: ${n}. تثبيته يصنع علاقة غير حقيقية.`,
    free: (n) => `غير مطلوب: ${n}.`,
  },
  assumption: "الخريطة رأيك أنت. لا يستطيع البرنامج أن يثبت أنها صحيحة، ولا أنه لا ينقصها شيء.",
};

export const causeMapText = { en, ar };
