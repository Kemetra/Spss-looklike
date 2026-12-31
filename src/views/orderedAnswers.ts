/**
 * Answers such as 1 to 5 in a model of axes. The app takes them for numbers with equal steps, as AMOS does, unless the person
 * asks for their order (WLSMV). The reader has to know which of the two it was, and what the choice costs
 * (docs/plans/2026-12-26-ordered-answers.md shows on made-up data what each does to the loadings and to the fit).
 */
import { people as persons } from "../i18n/thesisMap";
import type { DataAnalysisResult } from "../types/dataAnalysis";

type Pair = readonly [en: string, ar: string];
type Ltr = (s: string) => string;
const ENOUGH_ANSWERS = 5;
/**
 * The skewness of the middle item from which the answers lean strongly to one side. In the trials with five to seven answers
 * the shapes called strong have 1.15 to 1.25, with about half of the people on the last answer, and the leaning ones have 0.8.
 */
const STRONG_LEAN = 1;
/** Fewer people than this are too few for the order. The R code warns below the same number. */
const ORDER_NEEDS = 200;

/** Whether a covariance model took the answers as an order. */
export const isOrdered = ({ analysis, details }: Pick<DataAnalysisResult, "analysis" | "details">) => analysis === "sem" && details?.ordered === true;

const fewest = ({ notes }: DataAnalysisResult) => Number(notes.find((n) => n.code === "answers_as_numbers")?.detail.key ?? 0);

/** For the method, under every model of axes with such items. */
export const answersAsNumbers = (result: DataAnalysisResult, ltr: Ltr): Pair | null =>
  fewest(result) > 0
    ? [
        "The answers to the items are taken as numbers with equal steps between them, as AMOS does, and not as ordered answers (WLSMV).",
        `تُؤخذ إجابات الفقرات كأرقام المسافات بينها متساوية، كما في ${ltr("AMOS")}، وليس كإجابات مرتبة (${ltr("WLSMV")}).`,
      ]
    : null;

/** Whether the answers lean strongly to one side in at least half of the items. */
function leanStrongly({ printout }: DataAnalysisResult): boolean {
  const seen = printout?.find((t) => t.id === "sem_items_seen");
  const at = seen?.columns.findIndex((c) => c.key === "skewness") ?? -1;
  const sizes = (at < 0 ? [] : seen!.rows.flatMap((r) => r.cells[at] ?? [])).map(Math.abs).sort((a, b) => a - b);
  const middle = sizes.length / 2;
  return sizes.length > 0 && (sizes[Math.floor(middle)] + sizes[Math.ceil(middle) - 1]) / 2 >= STRONG_LEAN;
}

/** Too few answers, or answers that lean strongly to one side: as numbers, the loadings then come out too low. */
export function tooFewAnswers(result: DataAnalysisResult, ltr: Ltr): Pair | null {
  const answers = fewest(result);
  if (answers === 0) return null;
  const few = answers < ENOUGH_ANSWERS;
  if (!few && !leanStrongly(result)) return null;
  const [why, whyAr]: Pair = few
    ? [
        `One item or more has only ${answers} different answers. With fewer than five, taking the answers as numbers makes the loadings too low, and the test of fit is less sure.`,
        `توجد فقرة أو أكثر عدد إجاباتها المختلفة ${ltr(String(answers))} فقط. ومع أقل من خمس إجابات، فإن أخذ الإجابات كأرقام يجعل التشبعات أقل من حقيقتها، ويقلل الثقة في اختبار المطابقة.`,
      ]
    : [
        "In half of the items or more, the answers lean strongly to one side of the scale. Taking such answers as numbers makes the loadings too low, and the test of fit is less sure.",
        "في نصف الفقرات أو أكثر تميل الإجابات بشدة إلى أحد طرفي المقياس. وأخذ هذه الإجابات كأرقام يجعل التشبعات أقل من حقيقتها، ويقلل الثقة في اختبار المطابقة.",
      ];
  if (result.analysis !== "sem") {
    return [
      `${why} The model of one group can take the answers as an order (WLSMV), and this comparison cannot. On made-up data that way was no better at comparing groups.`,
      `${whyAr} يمكن لنموذج المجموعة الواحدة أن يأخذ الإجابات كترتيب (${ltr("WLSMV")})، أما هذه المقارنة فلا يمكنها ذلك. وفي بيانات تجريبية لم تكن تلك الطريقة أفضل في مقارنة المجموعات.`,
    ];
  }
  if (result.structure?.constructs.some((c) => c.parts)) {
    return [
      `${why} A method for ordered answers (WLSMV) suits such items better, and it cannot calculate a model with an axis made of axes in this version.`,
      `${whyAr} والأنسب لهذه الفقرات طريقة للإجابات المرتبة (${ltr("WLSMV")})، لكنها لا تحسب في هذه النسخة نموذجًا فيه محور مكوَّن من محاور.`,
    ];
  }
  const lonely = result.structure?.constructs.some((c) => c.items.length < 2) ?? false;
  return [
    `${why} A method for ordered answers (WLSMV) suits such items better. To use it, choose “As an order” in the settings of this analysis. It needs at least ${ORDER_NEEDS} people${lonely ? " and two items for every axis" : ""}.`,
    `${whyAr} والأنسب لهذه الفقرات طريقة للإجابات المرتبة (${ltr("WLSMV")}). لاستخدامها اختر «كترتيب» من إعدادات هذا التحليل. وهي تحتاج إلى ${ORDER_NEEDS} شخص على الأقل${lonely ? "، وإلى فقرتين لكل محور" : ""}.`,
  ];
}

/** The limit of SRMR, which is the only one of the usual four that is the same for every way to estimate. */
export const ORDERED_SRMR = 0.08;

/**
 * Whether a model of ordered answers fits. Chance alone lifts SRMR above its limit when answers or people are few, so the
 * unbiased one is read. Above the limit, a model is called wrong only when the exact test finds something as well: in the
 * trials (docs/plans/2026-12-26-ordered-answers.md) that is said of few right models, and otherwise the question stays open.
 */
export function orderedFit({ tables }: DataAnalysisResult) {
  const at = (id: string, row: string | null, column: string) => {
    const t = tables.find((x) => x.id === id);
    const cell = t?.rows.find((r) => row === null || r.label.key === row)?.cells[t.columns.findIndex((c) => c.key === column)];
    return typeof cell === "number" ? cell : null;
  };
  const [size, high, plain, p] = [at("sem_fit", "usrmr", "value"), at("sem_fit", "usrmr", "ci_high"), at("sem_fit", "srmr", "value"), at("sem_test", null, "p")];
  if (size === null || p === null) return null;
  const verdict: "fits" | "open" | "not" = size <= ORDERED_SRMR ? "fits" : p < 0.05 ? "not" : "open";
  return { verdict, size, high, plain };
}

/** Why CFI, TLI and RMSEA stand without a verdict. */
const NO_LIMITS: Pair = [
  "The usual limits for CFI, TLI and RMSEA come from maximum likelihood and do not carry over to answers taken as an order: with them, a model with faults passes too easily (Xia and Yang, 2019). So these three are shown without a verdict. For whole populations, the limit for SRMR is the same with every method (Shi and Maydeu-Olivares, 2020), so it is the one used here. In a sample, chance alone lifts SRMR when answers or people are few. The unbiased SRMR leaves that part out (Maydeu-Olivares, 2017), and its interval is a 90% one, as for RMSEA.",
  "الحدود المعتادة لمؤشرات \u200eCFI\u200e و\u200eTLI\u200e و\u200eRMSEA\u200e وُضعت لطريقة الأرجحية العظمى، ولا تنتقل إلى الإجابات المأخوذة كترتيب: فمعها ينجح النموذج الذي فيه أخطاء بسهولة أكثر من اللازم \u200e(Xia & Yang, 2019)\u200e. لذلك تُعرض هذه المؤشرات الثلاثة بدون حكم. أما حد \u200eSRMR\u200e فهو نفسه مع كل الطرق على مستوى المجتمع كله \u200e(Shi & Maydeu-Olivares, 2020)\u200e، ولذلك فهو المستخدم هنا. وفي العينة ترفع الصدفة وحدها قيمة \u200eSRMR\u200e عندما تقل الإجابات أو يقل الأشخاص. و\u200eSRMR\u200e غير المتحيز يستبعد هذا الجزء \u200e(Maydeu-Olivares, 2017)\u200e، وفترة ثقته 90% كما في \u200eRMSEA\u200e.",
];

/** What limits the numbers of a model of ordered answers. */
export function orderedLimits(result: DataAnalysisResult): Pair[] {
  const names = (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail);
  const [people] = names("few_people_for_model");
  const [narrow] = names("narrow_links");
  const unknown = names("loading_unknown").flatMap((d) => d.names);
  const out: Pair[] = [];
  if (people) {
    out.push([
      `The sample is small for answers taken as an order. At least ${people.key} people are advised for this model. With fewer, the intervals are too narrow and impossible values are more frequent.`,
      `العينة صغيرة لأخذ الإجابات كترتيب. العدد المقترح لهذا النموذج ${persons(Number(people.key))} على الأقل. ومع عدد أقل تكون فترات الثقة أضيق من اللازم وتزيد القيم غير الممكنة.`,
    ]);
  }
  if (narrow) {
    out.push([
      `Many answers lean to one end of the scale, and there are fewer than ${narrow.key} people. The intervals of the links between the axes and of the arrows can then be a little too narrow, so a p-value just below 0.05 is uncertain.`,
      `إجابات كثيرة تميل إلى أحد طرفي المقياس، وعدد الأشخاص أقل من ${narrow.key}. وفي هذه الحالة قد تكون فترات الثقة لارتباطات المحاور وللأسهم أضيق قليلًا من اللازم، فالقيمة الاحتمالية التي تقل عن 0.05 بقليل غير مؤكدة.`,
    ]);
  }
  if (unknown.length > 0) {
    out.push([
      `The loading of ${unknown.map((n) => `“${n}”`).join(", ")} is so uncertain that it could be almost anything between −1 and 1. The answers do not say how this item belongs to its axis.`,
      `تشبع الفقرة ${unknown.map((n) => `«${n}»`).join("، ")} غير مؤكد إلى درجة أنه قد يكون أي قيمة تقريبًا بين \u200e−1\u200e و\u200e1\u200e. فالإجابات لا توضح مدى انتماء هذه الفقرة إلى محورها.`,
    ]);
  }
  return out;
}

/** The line of lavaan that gives the same numbers. Without the last two words it joins results that no arrow connects. */
export const LAVAAN_LINE = 'sem(model, data, ordered = TRUE, estimator = "WLSMV", auto.cov.lv.x = TRUE, auto.cov.y = FALSE)';

/** Whether an axis took its unit from another item than its first, which lavaan does only when that item is written first. */
export const isTurned = ({ notes }: DataAnalysisResult) => notes.some((n) => n.code === "other_first_item");

/** How the numbers were made, under the tables. */
export const orderedMethod = (result: DataAnalysisResult, ltr: Ltr): Pair[] => [
  [
    "Method: the answers are taken as an order (WLSMV). Behind the answers to an item, the method sees a continuous opinion that cut points divide into these answers. The model is fitted to the correlations behind the answers (polychoric) by diagonally weighted least squares (Muthén, 1984), with a chi-square that is scaled and shifted. The first item of each axis has an estimate of 1.",
    `الطريقة: تُؤخذ الإجابات كترتيب (${ltr("WLSMV")}). تفترض الطريقة أن خلف إجابات كل فقرة رأيًا متصلًا تقسمه نقاط فاصلة إلى هذه الإجابات. ويُحسب النموذج من الارتباطات التي خلف الإجابات (${ltr("Polychoric")}) بالمربعات الصغرى الموزونة قطريًا (${ltr("Muthén, 1984")})، مع مربع كاي مصحح بالقياس والإزاحة (${ltr("Scaled and shifted")}). وتقدير أول فقرة في كل محور يساوي 1.`,
  ],
  [
    "The standard errors and the intervals of the standardised values come from the formula and not from repeated samples. The errors are those of lavaan since version 0.7-3. Mplus and older versions of lavaan give slightly different ones.",
    `الأخطاء المعيارية وفترات الثقة للقيم المعيارية من المعادلة، وليست من إعادة المعاينة. والأخطاء المعيارية هي نفسها في ${ltr("lavaan")} منذ الإصدار ${ltr("0.7-3")}، وتختلف عنها قليلًا في ${ltr("Mplus")} وفي إصدارات ${ltr("lavaan")} الأقدم.`,
  ],
  ...(result.tables.some((t) => t.id === "sem_quality")
    ? ([
        [
          "Composite reliability and AVE belong to what stands behind the answers. The reliability of the sum belongs to the sum of the answers as they are (Green and Yang, 2009), so it is the one for a score made from them. Alpha takes the answers as numbers.",
          `الثبات المركب و${ltr("AVE")} يخصان ما خلف الإجابات. أما ثبات المجموع فيخص مجموع الإجابات كما هي (${ltr("Green & Yang, 2009")})، فهو المناسب للدرجة المحسوبة منها. وألفا تأخذ الإجابات كأرقام.`,
        ],
      ] satisfies Pair[])
    : []),
  ...(result.tables.some((t) => t.id === "sem_fit")
    ? ([
        [
          `Guide for a good fit: SRMR (unbiased) at most ${ORDERED_SRMR.toFixed(2)}. Above it, the model is called unfit only when the exact test finds a difference as well (p < .05); otherwise the question stays open. ${NO_LIMITS[0]}`,
          `حد المطابقة الجيدة: ${ltr("SRMR")} غير المتحيز لا يزيد عن ${ltr(ORDERED_SRMR.toFixed(2))}. وإذا زاد عنه، فلا يُقال إن النموذج لا يطابق البيانات إلا إذا وجد الاختبار الدقيق فرقًا أيضًا (${ltr("p < .05")})، وإلا يبقى السؤال مفتوحًا. ${NO_LIMITS[1]}`,
        ],
      ] satisfies Pair[])
    : []),
  [
    `For whoever wants to check it, this line of lavaan (0.7-3 or later) gives the same numbers in R${isTurned(result) ? ", when the item that took the place of the first one is written first" : ""}: ${LAVAAN_LINE}`,
    `لمن يريد المراجعة، هذا السطر من ${ltr("lavaan")} (الإصدار ${ltr("0.7-3")} أو أحدث) يعطي نفس الأرقام في ${ltr("R")}${isTurned(result) ? "، بشرط كتابة الفقرة التي حلت محل الأولى في أول محورها" : ""}: ${ltr(LAVAAN_LINE)}`,
  ],
];
