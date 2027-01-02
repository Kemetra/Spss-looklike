import type { AnalysisKind, Chance, DataAnalysisResult, DatasetSummary, Design, DesignRecord, Rows } from "../types/dataAnalysis";
import { ROW_GUESSES } from "./engineRules";
import list from "../../src-tauri/resources/analyses/needs.json";

/**
 * What the rows of a file have to do with each other, what each analysis needs of them, and what a result is worth when
 * the two do not fit. The engine finds it (`design.rs`); the words are here.
 */

type Pair = readonly [en: string, ar: string];
const namesOf = (all: string[]): Pair => [all.map((n) => `“${n}”`).join(", "), all.map((n) => `«${n}»`).join("، ")];

/** What an analysis needs. The engine reads the same file, so nothing of this is written twice. */
export interface Needs {
  /**
   * "apart": its tests need rows that have nothing to do with each other. "shared": it allows for rows that share the column
   * of groups. "counted": it counts or describes them. "own": its form says what a row is, such as a month.
   */
  rows: "apart" | "shared" | "counted" | "own";
  /** Its intervals can have another level than 95%. */
  level: boolean;
  /** What answers the same question once the two people of a pair, or the times of a person, stand in one row. */
  paired?: AnalysisKind;
  /** "People inside places" answers the same question for rows that share a place. */
  nested?: boolean;
}
// A new kind of analysis does not compile until the file has an entry for it. A table that is put together from results is made here and not in the engine.
export const NEEDS = { ...(list satisfies Record<Exclude<AnalysisKind, "joined">, { rows: string; level: boolean }>), joined: { rows: "counted", level: false } } as Record<AnalysisKind, Needs>;

/** What the person said, or null: nobody said it, or every row is another person. */
export const sharedRows = (data: Pick<DatasetSummary, "design" | "joined"> | null | undefined): DesignRecord | null =>
  data?.design && data.design.rows !== "apart" && !(data.joined && data.design.rows !== "places") ? data.design : null;

/**
 * What is known of an analysis before it runs. "unsaid": nobody has said how the answers were collected. "places": its tests
 * do not allow for people of one place being alike. "unfit": its tests take rows that go together for apart. The engine
 * judges the result itself, because only it sees which rows take part.
 */
export type Fit = "unsaid" | "fits" | "places" | "unfit";

export function fitOf(data: Pick<DatasetSummary, "design" | "joined" | "rows">, design: Design | undefined, asked: { kind: AnalysisKind; group?: string; second?: string }): Fit | null {
  const { rows, level } = NEEDS[asked.kind];
  if (rows === "own" || (data.joined && !design)) return null;
  if (!design) return "unsaid";
  const said = sharedRows(data);
  const { unit } = design;
  // Nobody shares it, or only a few do: that is told in the result.
  if (!said || (said.unit !== null && said.shared * 20 < data.rows)) return "fits";
  // The units themselves are compared, or their form has no place for them yet.
  if (unit ? [asked.group, asked.second].includes(unit) : false) return "fits";
  // What only counts rows goes on, but intervals among its numbers are too narrow for people of one place.
  if (!asked.group && rows !== "apart") return rows === "counted" && level && said.rows === "places" ? "places" : "fits";
  return said.rows === "places" ? "places" : "unfit";
}

/**
 * Why numbers are no evidence. "rows": the rows behind them go together and the test takes them for apart. "impossible":
 * the model ended at numbers that cannot be right together. "unsettled": a note of the result says so of this relationship
 * (`unsettled.ts`), so its question is not settled. That is no "not supported".
 */
export type Reason = "rows" | "impossible" | "unsettled";
export type Withheld = Reason | "both";
export const withheldBy = (rows: boolean, impossible: boolean): Withheld | null => (rows && impossible ? "both" : rows ? "rows" : impossible ? "impossible" : null);

/** A result with one of these is no evidence for or against a hypothesis, in all that it says. */
const NO_EVIDENCE = "rows_not_apart";
/** The same for what it says of the columns that are named. */
export const NONE_OF_THESE = "same_for_place";
/** Everything that the engine can say about rows that go together, the gravest first. */
export const ROW_NOTES = [NO_EVIDENCE, NONE_OF_THESE, "places_ignored", "rows_counted", "rows_may_share"];
/** What the engine says when the file looks as if rows go together. "rows_may_share" also stands where the person said so and few do. */
export const GUESSES: readonly string[] = ROW_GUESSES;

/** The columns in the key of a row or of a finding: "factor:V2|V2=3" is about V2. */
const columnsIn = (key: string | null) => (key ?? "").split(/[|=:~]/);

/**
 * Whether what a result found is no evidence, because its tests take rows for people who have nothing to do with each
 * other. A group is called by its answer ("private") and not by its column, so the keys count beside the names.
 */
export function withheldFrom(result: DataAnalysisResult): (found: { key: string; names: string[] }) => boolean {
  if (result.notes.some((n) => n.code === NO_EVIDENCE)) return () => true;
  const same = new Set(placeColumns(result));
  if (same.size === 0) return () => false;
  // An axis that holds such a column is as much about the places as the column is.
  const axes = result.structure?.constructs ?? [];
  const holds = (name: string, seen: string[] = []): boolean =>
    same.has(name) || (!seen.includes(name) && axes.some((a) => a.name === name && [...a.items, ...(a.parts ?? []).map((i) => axes[i].name)].some((item) => holds(item, [...seen, name]))));
  const keys = new Set(result.notes.filter((n) => n.code === NONE_OF_THESE).flatMap((n) => (n.detail.key ? columnsIn(n.detail.key) : [])));
  const isAbout = (key: string | null) => columnsIn(key).some((k) => keys.has(k));
  return ({ key, names }) => {
    // What changed in the same people compares nobody with another place, unless the measure itself belongs to the place.
    // The first name is that of the groups.
    if (result.analysis === "mixed_design" && /^(effect:times$|change:)/.test(key)) return names.slice(1).some((name) => holds(name));
    const step = /^step:(\d+)$/.exec(key)?.[1];
    if (step && keys.size > 0) {
      const inStep = result.tables.find((t) => t.id === "block_coefficients")?.rows.filter((r) => r.label.key.startsWith(`step${step}|`)) ?? [];
      return holds(names[0]) || inStep.some((r) => isAbout(r.label.key));
    }
    // A test of all factors together rests on every one of them.
    return key === "model" || isAbout(key) || names.some((name) => holds(name));
  };
}

/** The columns that say the same about everybody in a place, where a result is no evidence about them. */
export const placeColumns = (result: DataAnalysisResult) => result.notes.filter((n) => n.code === NONE_OF_THESE).flatMap((n) => n.detail.names);

/** Whether nothing that a result says is evidence. */
export const isWithheld = (result: DataAnalysisResult) => result.notes.some((n) => n.code === NO_EVIDENCE);

const TOGETHER: Record<Exclude<Rows, "apart">, (unit: string | null) => Pair> = {
  pairs: (u) =>
    u ? [`The rows of this file are pairs: people of one “${u}” answered about the same thing.`, `صفوف هذا الملف أزواج: أفراد «${u}» الواحد أجابوا عن الشيء نفسه.`] : ["The rows of this file are pairs of people who answered about the same thing.", "صفوف هذا الملف أزواج من أشخاص أجابوا عن الشيء نفسه."],
  times: (u) =>
    u ? [`The rows of this file are the same people at different times, by “${u}”.`, `صفوف هذا الملف لنفس الأشخاص في أوقات مختلفة، حسب «${u}».`] : ["The rows of this file are the same people at different times.", "صفوف هذا الملف لنفس الأشخاص في أوقات مختلفة."],
  places: (u) =>
    u ? [`The people of this file stand in groups such as schools or companies, by “${u}”.`, `أشخاص هذا الملف موزعون على أماكن مثل المدارس أو الشركات، حسب «${u}».`] : ["The people of this file stand in groups such as schools or companies.", "أشخاص هذا الملف موزعون على أماكن مثل المدارس أو الشركات."],
};

/** How the answers were collected, in a sentence for a method chapter; null when nobody said it. */
export function sayDesign(design: DesignRecord | undefined, joined: boolean): Pair | null {
  if (!design) return null;
  const { rows, unit, units } = design;
  const by = unit ? [`, by “${unit}”`, `، حسب «${unit}»`] : ["", ""];
  const many = unit && units > 0 && !joined ? [` (${units} in all)`, ` (وعددها ${units})`] : ["", ""];
  switch (rows) {
    case "apart":
      return ["Every row of the data is another person, and no two of them belong together.", "كل صف في البيانات لشخص مختلف، ولا يرتبط أي شخصين ببعضهما."];
    case "pairs":
      return [`The answers were collected in pairs${by[0]}${many[0]}, so the people of one pair are not independent of each other.`, `جُمعت الإجابات في أزواج${by[1]}${many[1]}، لذلك فإجابات طرفي الزوج الواحد ليست مستقلة عن بعضها.`];
    case "times":
      return [`The same people answered more than once${by[0]}, so the answers of one person are not independent of each other.`, `أجاب نفس الأشخاص أكثر من مرة${by[1]}، لذلك فإجابات الشخص الواحد ليست مستقلة عن بعضها.`];
    case "places":
      return [`The answers were collected from people inside places${by[0]}${many[0]}, and people of one place can be alike.`, `جُمعت الإجابات من أشخاص داخل أماكن${by[1]}${many[1]}، وقد يتشابه أفراد المكان الواحد.`];
  }
}

/** Whether chance decided who came into which group, in a sentence for a method chapter. `groups` are names. */
export function sayChance({ decided, groups }: Chance): Pair {
  if (!decided) return ["The study did not assign people to groups by chance, so a difference or a relationship in its data does not show by itself what causes it.", "لم يكن في الدراسة توزيع عشوائي على المجموعات، لذلك فالفرق أو العلاقة في بياناتها لا يدل وحده على السبب."];
  if (!groups) return ["Chance decided who came into which group (random assignment).", "كان التوزيع على المجموعات عشوائيًا."];
  const [en, ar] = namesOf(groups);
  return [`Chance decided who came into which group of ${en} (random assignment).`, `كان التوزيع على مجموعات ${ar} عشوائيًا.`];
}

/** The answer on rows with what another one says of chance, as long as there is an answer on rows. */
export const withChanceOf = (design: Design | undefined, other: Design | undefined): Design | undefined =>
  design && { rows: design.rows, unit: design.unit, ...(other?.chance && { chance: other.chance }) };

/** Where a question that the design rules out can be answered instead. `names`: what the page calls the analyses. */
export function remedyFor(kind: AnalysisKind, design: Pick<DesignRecord, "rows" | "unit">, names: (kind: AnalysisKind) => Pair): Pair {
  const { paired, nested } = NEEDS[kind];
  const unit = design.unit;
  const [en, ar] = unit ? [`with “${unit}” as the place`, `واجعل «${unit}» هو المكان`] : ["with the place as a column", "واجعل المكان عمودًا"];
  const inside: Pair = [`Use “${names("nested")[0]}” instead, ${en}.`, `استخدم بدلًا منه «${names("nested")[1]}»، ${ar}.`];
  if (design.rows === "places") return nested ? inside : ["Name this among the limits of the study.", "اذكر ذلك ضمن حدود الدراسة."];
  // Without a column that names them, the two people cannot be brought together.
  if (!unit) return ["A column that tells which rows belong together, such as a code for each pair or person, would let the app put them in one row or allow for them. Without it, name this among the limits of the study.", "لو وُجد عمود يبين الصفوف المرتبطة ببعضها، مثل كود لكل زوج أو شخص، لأمكن جمعها في صف واحد أو مراعاتها في التحليل. وبدونه، اذكر ذلك ضمن حدود الدراسة."];
  if (paired) {
    const row: Pair = [`Put what belongs together in one row first, in step 3 of “Prepare the questionnaire”. Then use “${names(paired)[0]}”.`, `اجعل المرتبطين ببعضهم في صف واحد أولًا من الخطوة 3 في «جهّز الاستبيان»، ثم استخدم «${names(paired)[1]}».`];
    return nested ? [`${row[0]} With more than two rows for each, use “${names("nested")[0]}”, ${en}.`, `${row[1]} وإذا كان لكل واحد أكثر من صفين، فاستخدم «${names("nested")[1]}»، ${ar}.`] : row;
  }
  if (nested) return inside;
  return design.rows === "times"
    ? ["Put what belongs together in one row first, in step 3 of “Prepare the questionnaire”, or look at one of the times alone.", "اجعل المرتبطين ببعضهم في صف واحد أولًا من الخطوة 3 في «جهّز الاستبيان»، أو حلّل وقتًا واحدًا وحده."]
    : ["Put what belongs together in one row first, in step 3 of “Prepare the questionnaire”, or look at one of the two people at a time.", "اجعل المرتبطين ببعضهم في صف واحد أولًا من الخطوة 3 في «جهّز الاستبيان»، أو حلّل أحد الطرفين وحده."];
}

/** Whoever puts two people in one row says with it that their rows go together. That they come from schools stays true. */
export const designOfJoined = (design: Design | undefined, unit: string): Design =>
  design?.rows === "places" ? design : { rows: design?.rows === "times" ? "times" : "pairs", unit, ...(design?.chance && { chance: design.chance }) };

/** What a report says of each of these notes. A new line begins a paragraph of its own: the first one can stand as the headline of a result. */
export function rowNotes(result: DataAnalysisResult, names: (kind: AnalysisKind) => Pair): Record<string, () => Pair> {
  const design = result.preparation.design;
  const unit = design?.unit ?? null;
  const rows = design?.rows ?? "apart";
  const [en, ar] = rows === "apart" ? ["", ""] : TOGETHER[rows](unit);
  const remedy = remedyFor(result.analysis, { rows, unit }, names);
  return {
    [NO_EVIDENCE]: () => [
      `This result is no evidence for or against a hypothesis, because rows that go together were taken for people who have nothing to do with each other.\n${en ? `${en} ` : ""}The p-values and the intervals of this analysis do not hold for such rows. ${remedy[0]}`,
      `هذه النتيجة ليست دليلًا مع أي فرضية أو ضدها، لأن التحليل يعتبر الصفوف المرتبطة ببعضها أشخاصًا لا علاقة بينهم.\n${ar ? `${ar} و` : ""}القيم الاحتمالية وفترات الثقة في هذا التحليل غير صحيحة لصفوف كهذه. ${remedy[1]}`,
    ],
    [NONE_OF_THESE]: () => {
      const same = placeColumns(result);
      const [which, whichAr] = namesOf(same);
      const several = same.length > 1;
      const by = unit ?? "";
      const count = design?.units ?? 0;
      return [
        `What this result says of ${which} is no evidence for or against a hypothesis, because everybody in one “${by}” has the same value ${several ? "of each of them" : "there"}.\nThe number of these places counts for it (${count}), and not the number of people. ${remedy[0]}`,
        `ما تقوله هذه النتيجة عن ${whichAr} ليس دليلًا مع أي فرضية أو ضدها، لأن كل أفراد «${by}» الواحد لهم القيمة نفسها ${several ? "في كل منها" : "فيه"}.\nالمهم هنا هو عدد هذه الأماكن (${count}) وليس عدد الأشخاص. ${remedy[1]}`,
      ];
    },
    places_ignored: () => [
      `${en} People of one place are often alike, and this analysis does not allow for that, so its intervals and p-values can look surer than they are. ${remedy[0]}`,
      `${ar} وأفراد المكان الواحد يتشابهون غالبًا، وهذا التحليل لا يراعي ذلك، فقد تبدو فترات الثقة والقيم الاحتمالية مؤكدة أكثر من حقيقتها. ${remedy[1]}`,
    ],
    rows_counted: () => [
      `${en} The numbers here count rows: ${rows === "times" ? "a person stands in them once for each time" : "each pair stands in them more than once"}. Intervals and p-values among them take every row for another person, so they look surer than they are.`,
      `${ar} والأرقام هنا تعد الصفوف: ${rows === "times" ? "فالشخص الواحد محسوب فيها مرة عن كل وقت" : "فالزوج الواحد محسوب فيها أكثر من مرة"}. وما فيها من فترات ثقة وقيم احتمالية يعتبر كل صف شخصًا آخر، فتبدو مؤكدة أكثر من حقيقتها.`,
    ],
    rows_may_share: () => {
      const by = result.notes.find((n) => n.code === "rows_may_share")?.detail.names[0] ?? "";
      if (!design) {
        return [
          `Several rows of this file have the same “${by}”, so they may go together, such as two people of one “${by}” or one person at two times. If they do, this result looks surer than it is. Say at the top of “Prepare the questionnaire” how the answers were collected.`,
          `عدة صفوف في هذا الملف لها نفس «${by}»، فقد تكون مرتبطة ببعضها، مثل شخصين من «${by}» الواحد أو الشخص نفسه في وقتين. إذا كانت كذلك، فهذه النتيجة تبدو مؤكدة أكثر من حقيقتها. اذكر في أول «جهّز الاستبيان» كيف جُمعت الإجابات.`,
        ];
      }
      // A result of one group, from before the answer: only a new calculation can count its rows.
      if (unit && !by)
        return [
          `${en} This result looks at one group of them, and two rows that go together may stand in it. If they do, it looks surer than it is. Calculate it again, and the app counts them.`,
          `${ar} وهذه النتيجة عن مجموعة واحدة منهم، وقد يكون فيها صفان مرتبطان. إذا كان كذلك، فهي تبدو مؤكدة أكثر من حقيقتها. أعد الحساب ليعدّها البرنامج.`,
        ];
      if (unit)
        return [
          `A few rows go together by “${unit}” (${design.shared} of ${result.rowsTotal}), and this analysis takes them for people who have nothing to do with each other. Compare with the result without the second row of each.`,
          `بعض الصفوف مرتبطة ببعضها حسب «${unit}» (${design.shared} من ${result.rowsTotal})، وهذا التحليل يعتبرها لأشخاص لا علاقة بينهم. قارن بالنتيجة بعد استبعاد الصف الثاني لكل منها.`,
        ];
      return [
        `${en} No column of the file says which rows go together, so two of them may stand in this group. If they do, this result looks surer than it is.`,
        `${ar} ولا يوجد عمود في الملف يوضح أي الصفوف مرتبطة، فقد يكون في هذه المجموعة صفان مرتبطان. إذا كان كذلك، فهذه النتيجة تبدو مؤكدة أكثر من حقيقتها.`,
      ];
    },
  };
}
