/** Texts for "R code": a saved result as a script that runs without the app. */
const en = {
  open: "R code",
  title: "The R code of this result",
  intro: "Your supervisor can run it in R without this app and get the same numbers.",
  close: "Close",
  running: "The app is writing the code, running it and comparing every number...",
  same: (n: number) => `The app ran this code, and all ${n} numbers are the same as in the app.`,
  differs: (same: number, n: number) =>
    `The app ran the code, but only ${same} of ${n} numbers are the same. So the code is not given to you as correct. Your result has not changed.`,
  older: "The app calculates other numbers now than the ones saved in this result, for example because the app was updated. The code gives the new numbers. Run the analysis again to update the result.",
  engine: "This analysis is long, so the code carries the app's own calculation functions. It gives the same numbers, but it is harder to read.",
  save: "Save the code and its data",
  saved: (code: string, data: string) => `Saved: ${code} and ${data}. Send both files together, in the same folder.`,
  data: "The data file holds the answers of everyone in the study, only in the columns that this analysis uses. Share it only with someone who may see them.",
  copy: "Copy the code",
  copied: "The code was copied. It needs its data file, which comes with saving.",
  copyFailed: "Copying did not work. Select the code and copy it by hand.",
  noChoices: "This result was made before the app kept the choices behind it, so its code cannot be written. Run the analysis again, and the new result will have it.",
  codeLabel: "The code",
  errors: {
    source_changed: "The data file has changed since this result was made, so the code would give other numbers. Repeat the result on the changed file first.",
    file_not_found: "The data file of this result is not in its place. Put it back, then try again:",
    code_differs: "One of the numbers is different now, so the code was not saved.",
    code_save_failed: "The code could not be saved here. If a file with this name is open, close it, or try another folder.",
  } as Record<string, string>,
};

const ar: typeof en = {
  open: "كود R",
  title: "كود R لهذه النتيجة",
  intro: "يستطيع مشرفك تشغيله في R بدون هذا البرنامج والحصول على نفس الأرقام.",
  close: "إغلاق",
  running: "البرنامج يكتب الكود ويشغّله ويقارن كل رقم...",
  same: (n) => `شغّل البرنامج هذا الكود، وكل الأرقام (${n}) هي نفسها التي في البرنامج.`,
  differs: (same, n) =>
    `شغّل البرنامج الكود، لكن ${same} فقط من ${n} من الأرقام متطابقة. لذلك لا يعطيك البرنامج الكود على أنه صحيح. نتيجتك لم تتغير.`,
  older: "يحسب البرنامج الآن أرقامًا غير المحفوظة في هذه النتيجة، مثلًا لأن البرنامج تحدّث. الكود يعطي الأرقام الجديدة. شغّل التحليل مرة أخرى لتحديث النتيجة.",
  engine: "هذا التحليل طويل، لذلك يحمل الكود دوال الحساب الخاصة بالبرنامج. يعطي نفس الأرقام، لكن قراءته أصعب.",
  save: "احفظ الكود وبياناته",
  saved: (code, data) => `تم الحفظ: \u2068${code}\u2069 و\u2068${data}\u2069. أرسل الملفين معًا في نفس المجلد.`,
  data: "ملف البيانات فيه إجابات كل المشاركين، في الأعمدة التي يستخدمها هذا التحليل فقط. لا ترسله إلا لمن يحق له رؤيتها.",
  copy: "انسخ الكود",
  copied: "تم نسخ الكود. يحتاج إلى ملف بياناته، وهو يأتي مع الحفظ.",
  copyFailed: "لم ينجح النسخ. حدّد الكود وانسخه بنفسك.",
  noChoices: "هذه النتيجة أقدم من حفظ الاختيارات في البرنامج، لذلك لا يمكن كتابة كودها. شغّل التحليل مرة أخرى وستجد الكود مع النتيجة الجديدة.",
  codeLabel: "الكود",
  errors: {
    source_changed: "تغيّر ملف البيانات بعد هذه النتيجة، لذلك سيعطي الكود أرقامًا أخرى. كرّر النتيجة على الملف بعد تغييره أولًا.",
    file_not_found: "ملف بيانات هذه النتيجة ليس في مكانه. أعده إلى مكانه ثم حاول مرة أخرى:",
    code_differs: "أحد الأرقام مختلف الآن، لذلك لم يُحفظ الكود.",
    code_save_failed: "تعذر حفظ الكود هنا. إذا كان هناك ملف مفتوح بنفس الاسم فأغلقه، أو جرّب مجلدًا آخر.",
  },
};

export const rCodeText = { en, ar };
