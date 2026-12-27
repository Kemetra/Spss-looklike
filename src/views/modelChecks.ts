import type { AnalysisKind, DataAnalysisResult, ResultLabel } from "../types/dataAnalysis";

/** What a model takes for granted, what the app looked for, and what it says when the data do not keep to it.
    The limits are in `warn_about_*` of analyze_data.R; how often they are right is counted by scripts/compare_with_r/cautions.R. */

type Pair = readonly [en: string, ar: string];

/** Notes that say that a model does not hold for these data. Nothing is repaired: the person decides. */
export const MODEL_DOUBTS = ["one_person_turns", "one_person_pulls", "uneven_spread", "uneven_arrow", "bent_relation", "bent_arrow", "curve_or_interaction"];

const LOOKS = {
  spread: ["errors that are larger for some people than for others (Koenker's test, beside HC3 errors)", "أخطاء أكبر عند بعض الأشخاص من غيرهم (اختبار Koenker مع أخطاء HC3)"],
  bends: ["bent relationships (a square of each factor added to the model)", "علاقات منحنية (بإضافة مربع كل عامل إلى النموذج)"],
  person: ["one person who decides a number alone (the model again without whoever weighs most)", "شخص واحد يحسم رقمًا وحده (بإعادة النموذج من دون صاحب أكبر وزن)"],
} satisfies Record<string, Pair>;
type Look = keyof typeof LOOKS;
const ALL = Object.keys(LOOKS) as Look[];

/** Models that the app has no such check for. Saying nothing would look as if they had passed. */
const NEVER: Partial<Record<AnalysisKind, Look[]>> = {
  theories: ALL,
  cause_map: ALL,
  missing_answers: ALL,
  agreement: ["spread", "person"],
  turning: ["spread", "person"],
  importance: ["bends", "person"],
  partial: ["bends", "person"],
  waiting: ["bends", "person"],
  nested: ["bends", "person"],
  factorial: ["person"],
  growth: ["person"],
  pls: ["bends", "person"],
  sem: ["bends", "person"],
};

const never = (result: DataAnalysisResult): Look[] => {
  const looks = NEVER[result.analysis] ?? [];
  // Curves of waiting alone have no factor, and axes without arrows have no relationship that could bend.
  if (result.analysis === "waiting" && !result.tables.some((t) => t.id === "cox_coefficients")) return [];
  return result.structure && result.structure.paths.length === 0 ? looks.filter((l) => l !== "bends") : looks;
};

/** Which checks were made, which could not be, and which do not exist. A result of an older version says nothing. */
export function modelChecks(result: DataAnalysisResult): Pair[] {
  const noted = (code: string) => ALL.filter((l) => result.notes.some((n) => n.code === code && n.detail.key === l));
  const en = (looks: Look[]) => looks.map((l) => LOOKS[l][0]).join("; ");
  const ar = (looks: Look[]) => looks.map((l) => LOOKS[l][1]).join("؛ ");
  const [looked, could, not] = [noted("looked_at"), noted("not_looked_at"), never(result)];
  return [
    ...(looked.length > 0 ? [[
      `Looked for in this model, because it can make the result mislead: ${en(looked)}. What was found is said beside the result. No warning is no proof that the model suits the data.`,
      `تم البحث في هذا النموذج عما قد يجعل نتيجته مضللة: ${ar(looked)}. وما ظهر من ذلك مذكور مع النتيجة. وعدم وجود تنبيه لا يثبت أن النموذج يناسب البيانات.`,
    ] as const] : []),
    ...(could.length > 0 ? [[
      `These data are not enough to look for: ${en(could)}. So the result says nothing about it.`,
      `هذه البيانات لا تكفي للبحث عن: ${ar(could)}. لذلك لا تقول النتيجة شيئًا عن ذلك.`,
    ] as const] : []),
    ...(not.length > 0 ? [[
      `This analysis has no check for: ${not.map((l) => LOOKS[l][0].replace(/ \(.*/, "")).join("; ")}. Look at drawings of your data before you rely on the result.`,
      `لا يوجد في هذا التحليل فحص لما يلي: ${not.map((l) => LOOKS[l][1].replace(/ \(.*/, "")).join("؛ ")}. انظر إلى رسوم بياناتك قبل الاعتماد على النتيجة.`,
    ] as const] : []),
  ];
}

/** What a doubt is about: a factor, a group of it, an interaction, or an arrow of a mediation (`result|factor`). */
export function doubtAbout({ key, names }: ResultLabel, arrow: string | null): string {
  const parts = key.split("|");
  if (names.length !== parts.length) return names.join(" × ") || key;
  const said: string[] = [];
  parts.forEach((part, i) => {
    // `V2|V2=3` is the third group of V2.
    if (i > 0 && part.startsWith(`${parts[i - 1]}=`)) said[said.length - 1] += `: ${names[i]}`;
    else said.push(names[i]);
  });
  if (!arrow || said.length < 2) return said.join(" × ");
  const [to, ...from] = said;
  return from.join(" × ") + arrow + to;
}

/** What each doubt means for the result, and what can be done. */
export function doubtNotes({ analysis }: DataAnalysisResult): Record<string, (x: string) => Pair> {
  const who: Pair =
    analysis === "regression" || analysis === "ask"
      ? ["“Can it be trusted?” beside the regression shows who it is.", "ويبيّن «هل نثق فيه؟» بجانب الانحدار من هو."]
      : analysis === "blocks"
      ? ["Run a regression with the same factors: “Can it be trusted?” there shows who it is.", "شغّل انحدارًا بالعوامل نفسها، وسيبيّن «هل نثق فيه؟» هناك من هو."]
      : ["Look in your file for someone whose answers in these columns are far from all the others.", "ابحث في ملفك عن شخص إجاباته في هذه الأعمدة بعيدة عن كل الآخرين."];
  const then: Pair = [
    "If it is a mistake, correct it. If it is a real answer, keep it, and report the result with and without this person. Do not leave anyone out because the result looks better that way.",
    "إذا كانت إجابته خطأ فصححها. وإذا كانت حقيقية فأبقِها، واذكر النتيجة به ومن دونه. ولا تستبعد أحدًا لأن النتيجة تبدو أفضل من دونه.",
  ];
  const ratios = ["logistic", "counts", "many_answers"].includes(analysis);
  return {
    one_person_turns: (x) => [
      `One person alone decides the answer about: ${x}. Without this person the test says something else, so do not take it for the answer of everybody. ${who[0]} ${then[0]}`,
      `شخص واحد وحده يحسم الإجابة عن: ${x}. ومن دونه يقول الاختبار شيئًا آخر، فلا تعتبرها إجابة الجميع. ${who[1]} ${then[1]}`,
    ],
    one_person_pulls: (x) => [
      `One person weighs far more than anyone else in the number of: ${x}. Its size would be clearly different without this person. ${who[0]} ${then[0]}`,
      `شخص واحد وزنه أكبر بكثير من أي شخص آخر في رقم: ${x}. ومن دونه كان حجم الرقم سيختلف بوضوح. ${who[1]} ${then[1]}`,
    ],
    uneven_spread: (x) => [
      `The results are not spread alike for everyone, so the usual errors are too small here and the p-values are not safe: ${x}. Run it again with “robust standard errors (HC3)”, which allow for that.`,
      `تشتت النتائج ليس متساويًا عند الجميع، لذلك فالأخطاء المعيارية المعتادة هنا أصغر من اللازم ولا يُعتمد على القيم الاحتمالية: ${x}. أعد التحليل مع «أخطاء معيارية متينة (HC3)»، فهي تراعي ذلك.`,
    ],
    uneven_arrow: (x) => [
      `The results are not spread alike for everyone, so the usual errors of these arrows are too small and their p-values are not safe: ${x}. Run it again with “robust standard errors (HC3)”, which allow for that. The intervals of the indirect relationships come from samples of the people themselves, so they need no even spread.`,
      `تشتت النتائج ليس متساويًا عند الجميع، لذلك فالأخطاء المعيارية المعتادة لهذه الأسهم أصغر من اللازم ولا يُعتمد على قيمها الاحتمالية: ${x}. أعد التحليل مع «أخطاء معيارية متينة (HC3)»، فهي تراعي ذلك. أما فترات الثقة للعلاقات غير المباشرة فتأتي من عينات من الأشخاص أنفسهم، ولا تحتاج إلى تشتت متساوٍ.`,
    ],
    bent_relation: (x) => ratios ? [
      `The relationship with the result is not the same from low to high values: ${x}. One ratio does not describe it. Compare people with low, middle and high values, for example with this factor divided into groups in your file, and write how it changes.`,
      `العلاقة مع النتيجة ليست واحدة من القيم المنخفضة إلى المرتفعة: ${x}. نسبة واحدة لا تصفها. قارن بين أصحاب القيم المنخفضة والمتوسطة والمرتفعة، مثلًا بتقسيم هذا العامل إلى مجموعات في ملفك، واكتب كيف تتغير.`,
    ] : [
      `The relationship with the result is bent and not a straight line: ${x}. One slope does not describe it. The analysis “Turning point” can show where it changes.`,
      `العلاقة مع النتيجة منحنية وليست خطًا مستقيمًا: ${x}. ميل واحد لا يصفها. ويمكن لتحليل «نقطة التحول» أن يوضح أين تتغير.`,
    ],
    bent_arrow: (x) => [
      `These arrows are bent and not straight lines: ${x}. One number does not describe them, nor an indirect relationship that goes through them. The analysis “Turning point” can show where each one changes.`,
      `هذه الأسهم منحنية وليست خطوطًا مستقيمة: ${x}. رقم واحد لا يصفها، ولا يصف علاقة غير مباشرة تمر بها. ويمكن لتحليل «نقطة التحول» أن يوضح أين يتغير كل منها.`,
    ],
    curve_or_interaction: (x) => [
      `This interaction may be only a curve: ${x}. The two go together, and when each may bend, the interaction is no longer significant. Do not take it as evidence that one changes the effect of the other.`,
      `قد يكون هذا التفاعل مجرد علاقة منحنية: ${x}. فهما مرتبطان ببعضهما، وعند السماح لكل منهما بالانحناء لا يعود التفاعل دالًا. فلا تعتبره دليلًا على أن أحدهما يغيّر أثر الآخر.`,
    ],
  };
}
