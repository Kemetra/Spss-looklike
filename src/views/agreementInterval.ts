import type { ResultTable } from "../types/dataAnalysis";

/** The tables of the intraclass correlation: of raters, and of the same people twice. */
const TABLES = ["icc", "twice_icc"];
/** These of its rows share one interval, once for one rater and once for the average. */
const SAME_MARK = ["exact_single", "exact_average"];

const reader = (t: ResultTable) => (row: string, column: string) => t.rows.find((r) => r.label.key === row)?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

/** How many raters the table is about: the degrees of freedom are n - 1 and (n - 1)(k - 1). */
function ratersIn(t: ResultTable): number | null {
  const [rows, rest] = ["df1", "df2"].map((c) => reader(t)("exact_single", c));
  return rows && rest ? Math.round(rest / rows) + 1 : null;
}

/**
 * The agreement of k raters cannot be lower than -1/(k - 1). In a small file, or where the raters contradict each other, the rule for the
 * interval of the same mark can end below that. The end for the average then turns round and lands above 1, and it would read
 * "from 23.8 to .91". The average itself does the same where the agreement of one rater lies that low. The bootstrap interval of the
 * same mark can reach below that limit too. The table as it is shown leaves out such intervals, for one rater and for the average,
 * and an average above 1. The saved numbers stay.
 */
export function withoutTurned(t: ResultTable): ResultTable {
  if (!TABLES.includes(t.id)) return t;
  const [get, k] = [reader(t), ratersIn(t)];
  const [low, from, to, average] = [get("exact_single", "ci_low"), get("exact_average", "ci_low"), get("exact_average", "ci_high"), get("exact_average", "icc")];
  const tooLow = (v: number | null) => v !== null && k !== null && 1 + (k - 1) * v <= 0;
  const over = average !== null && (average > 1 + 1e-9 || tooLow(get("exact_single", "icc")));
  const turned = over || tooLow(low) || (from !== null && to !== null && from > to);
  const again = tooLow(get("exact_single", "boot_low"));
  if (!turned && !again) return t;
  const gone = [...(turned ? ["ci_low", "ci_high"] : []), ...(again ? ["boot_low", "boot_high"] : [])];
  return {
    ...t,
    rows: t.rows.map((r) =>
      SAME_MARK.includes(r.label.key) ? { ...r, cells: r.cells.map((c, i) => (gone.includes(t.columns[i].key) || (over && r.label.key === "exact_average" && t.columns[i].key === "icc") ? null : c)) } : r,
    ),
  };
}

/** Why the table, as it is shown, has no interval of the same mark. null: it has one, or needs none because all marks are alike. */
export function noAgreementInterval(t: ResultTable | undefined, people: boolean): [en: string, ar: string] | null {
  if (!t || !TABLES.includes(t.id)) return null;
  const get = reader(t);
  if (get("exact_single", "ci_low") !== null || (get("exact_single", "icc") ?? 1) > 1 - 1e-9) return null;
  const rule: [string, string] = [
    `There is no F interval for “the same ${people ? "score" : "mark"}”, because the rule for it gives no valid interval here.`,
    "لا توجد فترة ثقة من توزيع F لـ«نفس الدرجة»، لأن قاعدة حسابها لا تعطي فترة صحيحة هنا.",
  ];
  const order = get("alike_single", "ci_high");
  const why: [string, string] =
    order !== null && order < 0
      ? people
        ? ["Those who were high the first time were low the second time. Check whether one of the two was scored the other way round.", "من كانت درجته عالية في المرة الأولى كانت منخفضة في الثانية. راجع هل حُسبت إحدى المرتين بالاتجاه المعكوس."]
        : ["The raters contradict each other: where one gives a high mark, another gives a low one. Check whether one of them used the scale the other way round.", "المحكمون يناقض بعضهم بعضًا: حيث يعطي أحدهم درجة عالية يعطي آخر درجة منخفضة. راجع هل استخدم أحدهم المقياس بالاتجاه المعكوس."]
      : [`This happens with weak agreement and few ${people ? "people" : "rows"}, so the file says little about how high the agreement is.`, `يحدث هذا مع الاتفاق الضعيف وقلة ${people ? "الأشخاص" : "الصفوف"}، لذلك لا يقول الملف الكثير عن مقدار الاتفاق.`];
  // The average is left out only where the number for one rater lies below the limit.
  const below: [string, string] =
    get("exact_average", "icc") === null
      ? [" The estimate itself can fall below the lowest value that an agreement can have, and then its average has no meaning and is left out.", " وقد يقع التقدير نفسه تحت أقل قيمة ممكنة للاتفاق، وعندها لا يكون للمتوسط معنى فلا يُعرض."]
      : ["", ""];
  return [`${rule[0]} ${why[0]}${below[0]}`, `${rule[1]} ${why[1]}${below[1]}`];
}

/** Why the bootstrap interval of the same mark is missing while the same order has one. */
export function noSecondInterval(t: ResultTable | undefined, people: boolean): [en: string, ar: string] | null {
  if (!t || !TABLES.includes(t.id)) return null;
  const get = reader(t);
  if (get("exact_single", "boot_low") !== null || get("alike_single", "boot_low") === null) return null;
  return [`There is no bootstrap interval for “the same ${people ? "score" : "mark"}”, because the samples give no valid one here.`, "لا توجد فترة ثقة بإعادة المعاينة لـ«نفس الدرجة»، لأن العينات لا تعطي فترة صحيحة هنا."];
}
