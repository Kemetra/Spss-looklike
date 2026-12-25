import type { DataAnalysisResult, ReportFigure, ResultTable } from "../types/dataAnalysis";
import { describeTheory } from "./theories";

type Locale = "ar" | "en";

/** Below this, the two theories are not told apart. A common convention, not a law. */
const CLEAR_RATIO = 3;
const FROM_FACTORS = "theory_factors";

/** "0.4", "13.5", "more than 1000": a ratio needs no more precision than that. */
export function formatRatio(value: number): string {
  if (value > 1000) return "> 1000";
  if (value < 0.001) return "< 0.001";
  return value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value >= 0.1 ? value.toFixed(2) : value.toPrecision(2);
}

/** Never "0%" or "100%": the data leave some doubt. */
export function formatChance(value: number): string {
  return value > 99.9 ? "> 99.9%" : value < 0.1 ? "< 0.1%" : `${value.toFixed(1)}%`;
}

export const theoryNames = (result: DataAnalysisResult, locale: Locale): [string, string] => {
  const plain = locale === "ar" ? ["النظرية الأولى", "النظرية الثانية"] : ["First theory", "Second theory"];
  const given = plain.map((p, i) => result.theories?.[i]?.name || p);
  // Two theories with one name could not be told apart in the tables.
  return (given[0] === given[1] ? plain : given) as [string, string];
};

export function theoryReport(result: DataAnalysisResult, locale: Locale): { paragraphs: string[]; figures: ReportFigure[]; footnotes: string[] } {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const ltr = (s: string) => (ar ? `\u200e${s}\u200e` : s);
  const find = (id: string): ResultTable | undefined => result.tables.find((t) => t.id === id);
  const at = (t: ResultTable | undefined, row: string, col: string): number | null => {
    const c = t?.columns.findIndex((x) => x.key === col) ?? -1;
    return c < 0 ? null : (t?.rows.find((r) => r.label.key === row)?.cells[c] ?? null);
  };
  const support = find("theory_support");
  const [first, second] = [at(find("theory_ratio"), "ratio", "first"), at(find("theory_ratio"), "ratio", "second")];
  const chances = [at(support, "theory1", "chance") ?? 0, at(support, "theory2", "chance") ?? 0];
  const neither = at(support, "neither", "chance");
  if (first === null || second === null) return { paragraphs: [], figures: [], footnotes: [] };

  const names = theoryNames(result, locale);
  const quoted = names.map((n) => (ar ? `«${n}»` : `“${n}”`));
  const factors = find(FROM_FACTORS) !== undefined;
  const lead = first >= second ? 0 : 1;
  const ratio = Math.max(first, second);
  const times = ltr(formatRatio(ratio).replace("> ", ""));
  const more = ratio > 1000;
  const clear = ratio >= CLEAR_RATIO;
  const outsideWins = neither !== null && neither > Math.max(...chances);

  const paragraphs: string[] = [];
  if (outsideWins) {
    paragraphs.push(
      L(
        "Neither theory describes your data well. Another arrangement, which neither of them states, fits better.",
        "لا تصف أي من النظريتين بياناتك جيدًا. هناك ترتيب آخر لم تذكره أي منهما يناسب البيانات أكثر.",
      ),
    );
  }
  if (clear) {
    paragraphs.push(
      L(
        `${outsideWins ? "Between the two only, your" : "Your"} data support ${quoted[lead]} ${more ? "more than " : ""}${times} times as much as ${quoted[1 - lead]}.`,
        `${outsideWins ? "وبين الاثنتين فقط، تؤيد" : "تؤيد"} بياناتك ${quoted[lead]} أكثر من ${quoted[1 - lead]}، بقدر ${more ? "يزيد على " : ""}${times} مرة.`,
      ),
    );
  } else if (ratio < 1.05) {
    paragraphs.push(L("Your data support both theories equally.", "تؤيد بياناتك النظريتين بنفس القدر."));
  } else {
    paragraphs.push(
      L(
        `Your data do not clearly separate the two theories. They lean towards ${quoted[lead]}, but only ${times} times as much. More people may settle it.`,
        `بياناتك لا تفرق بوضوح بين النظريتين. تميل إلى ${quoted[lead]}، لكن بقدر ${times} مرة فقط. قد يحسمها عدد أكبر من الأشخاص.`,
      ),
    );
  }
  const share = (v: number) => ltr(formatChance(v));
  paragraphs.push(
    L(
      `If every explanation had the same chance before the data, the chances now are: ${quoted[0]} ${share(chances[0])}, ${quoted[1]} ${share(chances[1])}${neither === null ? "" : `, neither of them ${share(neither)}`}.`,
      `لو بدأت كل التفسيرات بفرصة متساوية قبل البيانات، ففرصها الآن: ${quoted[0]} ${share(chances[0])}، ${quoted[1]} ${share(chances[1])}${neither === null ? "" : `، ولا واحدة منهما ${share(neither)}`}.`,
    ),
  );

  (result.theories ?? []).forEach((t, i) => paragraphs.push(L(`${quoted[i]} says: `, `${quoted[i]} تقول: `) + `${describeTheory(t, factors, locale)}.`));

  // The same comparison with a wider or narrower starting point.
  const prior = find("theory_prior");
  const verdict = (v: number) => (v >= CLEAR_RATIO ? 1 : v <= 1 / CLEAR_RATIO ? -1 : 0);
  const others = prior?.rows.map((r) => at(prior, r.label.key, "first") ?? first) ?? [];
  if (others.some((v) => verdict(v) !== verdict(first))) {
    paragraphs.push(
      L(
        "This answer is not steady: it changes with a technical setting. See the last table, and do not rely on it alone.",
        "هذه الإجابة غير ثابتة، لأنها تتغير مع إعداد فني في الحساب. راجع الجدول الأخير، ولا تعتمد عليها وحدها.",
      ),
    );
  }
  if (result.notes.some((n) => n.code === "theory_small_groups")) {
    paragraphs.push(L("A group has fewer than 10 people, so treat these numbers as rough.", "توجد مجموعة فيها أقل من 10 أشخاص، فاعتبر هذه الأرقام تقريبية."));
  }
  paragraphs.push(
    factors
      ? L("Support for a theory does not prove it, and a relationship is not a cause.", "تأييد البيانات لنظرية لا يثبتها، ووجود علاقة ليس دليلًا على السبب.")
      : L("Support for a theory does not prove it.", "تأييد البيانات لنظرية لا يثبتها."),
  );

  const bars = names.map((name, i) => ({ name, percent: chances[i], text: formatChance(chances[i]), other: false }));
  if (neither !== null) bars.push({ name: L("Neither", "ولا واحدة"), percent: neither, text: formatChance(neither), other: true });
  const footnotes = [
    L(
      "Method: approximate adjusted fractional Bayes factor (Gu, Mulder and Hoijtink, 2018), the one used by the R package bain. Calculated by the app itself, so small differences from bain are expected: bain draws random samples.",
      "الطريقة: معامل بايز الكسري التقريبي المعدل (Gu, Mulder & Hoijtink, 2018)، وهي طريقة حزمة bain في R. الحساب هنا من داخل البرنامج، ولذلك قد تجد فروقًا صغيرة عن bain لأنها تستخدم عينات عشوائية.",
    ),
    L(
      `A ratio below ${CLEAR_RATIO} is called unclear here. This is a common convention, not a test.`,
      `النسبة الأقل من ${CLEAR_RATIO} نعتبرها هنا غير واضحة. هذا عُرف شائع وليس اختبارًا.`,
    ),
    factors
      ? L("The strength of a factor is its standardised coefficient, with the other factors held constant.", "قوة العامل هي معامله المعياري (بيتا) مع تثبيت باقي العوامل.")
      : L("Each group keeps its own spread, as in Welch's test.", "لكل مجموعة تشتتها الخاص، كما في اختبار ولش."),
  ];
  if (neither === null) footnotes.push(L("The two theories cover every possible result, so there is no “neither”.", "النظريتان تغطيان كل النتائج الممكنة، فلا يوجد احتمال ثالث."));
  return {
    paragraphs,
    figures: [{ type: "shares", caption: L("The chance of each explanation after the data", "فرصة كل تفسير بعد البيانات"), bars }],
    footnotes,
  };
}
