import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for the small choices that most people leave alone. See `Details` in the Rust core. */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const DETAILS_TABLES: Record<string, Pair> = {
  shape: ["Skewness and kurtosis", "الالتواء والتفرطح"],
  normality: ["Tests of Normality", "اختبارات التوزيع الطبيعي"],
  route_contrasts: ["One route against another", "كل مسار مقابل الآخر"],
  repeated_mauchly: ["Mauchly's Test of Sphericity", "اختبار ماوكلي للكروية"],
};
/** Tables that SPSS has under no such name. */
export const OWN_DETAILS_TABLES = ["shape", "route_contrasts"];

export const DETAILS_WORDS: Record<string, Pair> = {
  skewness: ["Skewness", "الالتواء (Skewness)"],
  se_skewness: ["Std. Error of skewness", "الخطأ المعياري للالتواء"],
  se_kurtosis: ["Std. Error of kurtosis", "الخطأ المعياري للتفرطح"],
  ks: ["Kolmogorov-Smirnov (Lilliefors)", "كولموجوروف-سميرنوف (بتصحيح ليليفورس)"],
  ks_p: ["Sig. (Kolmogorov-Smirnov)", "القيمة الاحتمالية (كولموجوروف-سميرنوف)"],
  shapiro: ["Shapiro-Wilk", "شابيرو-ويلك"],
  shapiro_p: ["Sig. (Shapiro-Wilk)", "القيمة الاحتمالية (شابيرو-ويلك)"],
  mean_less_sd: ["One standard deviation below the mean", "أقل من المتوسط بانحراف معياري"],
  at_mean: ["At the mean", "عند المتوسط"],
  mauchly: ["Mauchly", "ماوكلي"],
  mauchly_w: ["Mauchly's W", "قيمة ماوكلي (W)"],
  mean_plus_sd: ["One standard deviation above the mean", "أعلى من المتوسط بانحراف معياري"],
};

export const DETAILS_PROBABILITIES = ["ks_p", "shapiro_p"];

/** A word that means something else in this table than in the rest of the app. */
export const detailsHeading = (table: string, column: string): Pair | null => (table === "shape" && column === "kurtosis" ? ["Kurtosis", "التفرطح"] : null);

/** A common guide for a shape far from a normal curve (West, Finch and Curran, 1995). */
const FAR_SKEW = 2;
const FAR_KURTOSIS = 7;

const at = (t: ResultTable | undefined, row: number, col: string): number | null => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === col)] ?? null;

/** The loadings that the person chose to leave blank. The result itself keeps them. */
export const isHiddenLoading = ({ factoring }: DataAnalysisResult, id: string, column: string, value: unknown): boolean =>
  typeof factoring?.hideBelow === "number" && ["factor_loadings", "factor_structure"].includes(id) && /^factor\d+$/.test(column) && typeof value === "number" && Math.abs(value) < factoring.hideBelow / 100;

/** How many words describe a mean on this scale: what the person chose, or else one for each answer. */
export const levelsOf = ({ details }: DataAnalysisResult, { min, max }: { min: number; max: number }) => details?.levels ?? max - min + 1;

/** The two routes of a row such as "route1-route3", by their places in the table of the routes. */
export const routesOf = (key: string): [number, number] | null => {
  const found = /^route(\d+)-route(\d+)$/.exec(key);
  return found && [Number(found[1]) - 1, Number(found[2]) - 1];
};

interface Tools {
  locale: Locale;
  label: (l: ResultTable["rows"][number]["label"]) => string;
  num: (key: string, v: number | null) => string;
  ltr: (s: string) => string;
  /** A route as its table names it. */
  route: (place: number) => string;
}

export function describeDetails(result: DataAnalysisResult, { locale, label, num, ltr, route }: Tools): { paragraphs: string[]; footnotes: string[] } {
  const ar = locale === "ar";
  const [paragraphs, footnotes]: string[][] = [[], []];
  const say = (en: string, arabic: string) => paragraphs.push(ar ? arabic : en);
  const foot = (en: string, arabic: string) => footnotes.push(ar ? arabic : en);
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const noted = (code: string) => result.notes.some((n) => n.code === code);
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);

  const [shape, tests] = [find("shape"), find("normality")];
  const shapeless = result.notes.flatMap((n) => (n.code === "no_shape" ? [quote(label(n.detail))] : [])).join(ar ? "، " : ", ");
  if (!shape && shapeless) say(`The shape was not calculated for ${shapeless}: fewer than 4 answers, or the same answer from everybody.`, `لم يُحسب شكل التوزيع في ${shapeless}: الإجابات أقل من 4، أو كل الإجابات متساوية.`);
  if (shape) {
    const far = shape.rows.flatMap((r, i) => (Math.abs(at(shape, i, "skewness") ?? 0) > FAR_SKEW || Math.abs(at(shape, i, "kurtosis") ?? 0) > FAR_KURTOSIS ? [quote(label(r.label))] : []));
    if (far.length > 0) say(`The answers are far from the shape of a normal curve in: ${far.join(", ")}.`, `شكل توزيع الإجابات بعيد عن المنحنى الطبيعي في: ${far.join("، ")}.`);
    else say("By skewness and kurtosis, no column is far from the shape of a normal curve.", "حسب الالتواء والتفرطح، لا يوجد عمود بعيد عن شكل المنحنى الطبيعي.");
    if (shapeless.length > 0) say(`The shape was not calculated for ${shapeless}: fewer than 4 answers, or the same answer from everybody.`, `لم يُحسب شكل التوزيع في ${shapeless}: الإجابات أقل من 4، أو كل الإجابات متساوية.`);
    const large = tests?.rows.flatMap((r, i) => (at(tests, i, "shapiro") === null ? [quote(label(r.label))] : [])) ?? [];
    if (large.length > 0) foot(`Shapiro-Wilk is made for up to 5000 answers, so it is missing for: ${large.join(", ")}.`, `اختبار شابيرو-ويلك مصمم لعدد لا يتجاوز ${ltr("5000")} إجابة، لذلك لم يُحسب في: ${large.join("، ")}.`);
    foot(
      `“Far” here means a skewness beyond ${FAR_SKEW} or a kurtosis beyond ${FAR_KURTOSIS}, a common guide. Kurtosis is zero for a normal curve, as in SPSS.`,
      `المقصود بكلمة «بعيد» هنا: التواء يتجاوز ${ltr(String(FAR_SKEW))} أو تفرطح يتجاوز ${ltr(String(FAR_KURTOSIS))}، وهو دليل شائع. والتفرطح يساوي صفرًا في المنحنى الطبيعي، كما في SPSS.`,
    );
    foot(
      "The tests of normality do not choose your analysis. With many people they find tiny departures, and with few people they miss large ones, so look at the drawing too. As in SPSS, a Kolmogorov-Smirnov p-value of .200 means .200 or more.",
      `اختبارات التوزيع الطبيعي لا تختار لك التحليل. مع عدد كبير من الأشخاص تلتقط فروقًا صغيرة جدًا، ومع عدد قليل تفوتها فروق كبيرة، فانظر إلى الرسم أيضًا. وكما في SPSS، القيمة الاحتمالية ${ltr(".200")} لاختبار كولموجوروف-سميرنوف تعني ${ltr(".200")} أو أكثر.`,
    );
  }

  const contrasts = find("route_contrasts");
  if (contrasts) {
    const clear = contrasts.rows.flatMap((r, i) => {
      const [low, high, places] = [at(contrasts, i, "boot_low") ?? 0, at(contrasts, i, "boot_high") ?? 0, routesOf(r.label.key)];
      return places && (low > 0 || high < 0) ? [{ places, b: at(contrasts, i, "b") }] : [];
    });
    for (const { places, b } of clear) {
      say(
        `The indirect relationship through ${route(places[0])} differs from the one through ${route(places[1])}: the first minus the second is ${num("b", b)}, and its 95% interval does not include zero.`,
        `العلاقة غير المباشرة عبر ${route(places[0])} تختلف عن العلاقة عبر ${route(places[1])}: الأولى ناقص الثانية تساوي ${ltr(num("b", b))}، وفترة الثقة 95% لا تشمل الصفر.`,
      );
    }
    if (clear.length === 0) say("There is no sufficient evidence that one route is stronger than another. This does not prove that they are equal.", "لا توجد أدلة كافية على أن مسارًا أقوى من الآخر. وهذا لا يثبت أنها متساوية.");
    foot("One route against another: the first minus the second, from the same samples as the routes.", "كل مسار مقابل الآخر: الأول ناقص الثاني، من نفس عينات المسارات.");
  }

  if (find("repeated_mauchly")) {
    foot(
      "Mauchly's test is shown because SPSS shows it. It does not choose the row: the Greenhouse-Geisser row is right with or without sphericity.",
      "اختبار ماوكلي معروض لأن SPSS يعرضه، لكنه لا يختار الصف: صف جرينهاوس-جيسر صحيح مع الكروية وبدونها.",
    );
  }

  if ((find("conditional") ?? find("conditional_indirect"))?.rows.some((r) => r.label.key === "at_mean")) {
    foot("The relationship is shown at the mean of the moderator, and one standard deviation below and above it.", "العلاقة معروضة عند متوسط العامل المعدِّل، وتحته وفوقه بانحراف معياري واحد.");
    if (noted("moderator_end")) {
      foot(
        "One standard deviation from the mean lies outside the values that people have, so the lowest or highest value of a person stands there.",
        "تقع قيمة الانحراف المعياري الواحد خارج القيم الموجودة عند الناس، لذلك استُخدمت بدلًا منها أقل أو أعلى قيمة موجودة.",
      );
    }
  }

  if (noted("fewer_samples")) {
    foot(
      "You asked for 10,000 samples. With a file or a model this large, 1,000 were drawn, because more would take very long and change little.",
      `طلبت ${ltr("10,000")} عينة. ولأن الملف أو النموذج كبير جدًا سُحبت ${ltr("1,000")} فقط، لأن الزيادة تأخذ وقتًا طويلًا ولا تغيّر النتيجة إلا قليلًا.`,
    );
  }
  const hidden = result.factoring?.hideBelow;
  if (hidden && find("factor_loadings")) {
    const limit = ltr(`0.${hidden}`);
    foot(`Loadings below ${limit} are left blank in the table. They are still in the calculation.`, `التشبعات الأقل من ${limit} متروكة فارغة في الجدول، لكنها داخلة في الحساب.`);
  }
  return { paragraphs, footnotes };
}
