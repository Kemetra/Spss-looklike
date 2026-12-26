import type { Locale } from "../i18n";
import type { ColumnsLook, LookNumbers, OneColumn, SmallGroups } from "../types/columnLook";
import type { DataColumn, ReportFigure, ReportTable } from "../types/dataAnalysis";
import { fixed, formatNumber } from "./analysisReport";

/** One look at a column: the drawing, a few numbers, and the drawing once more as a table. */
export interface ShownLook {
  figure: ReportFigure | null;
  numbers: ReportTable;
  table: ReportTable | null;
  /** Whose answers these are, and what is not shown. */
  notes: string[];
}

type Pair = [en: string, ar: string];
type Say = (pair: Pair) => string;

const share = (n: number, of: number) => (of > 0 ? fixed((100 * n) / of, 1) : "");
/** A number of a scale, without the noise of the last digits. */
const plain = (v: number) => String(Number(v.toPrecision(12)));

/** The name of each bar: "20 to 24" for whole numbers, and "1.5 to less than 2" for others. */
function barNames({ start, step, whole, bars }: NonNullable<OneColumn["steps"]>, L: Say): string[] {
  return bars.map((_, i) => {
    const [from, next] = [plain(start + i * step), plain(start + (i + 1) * step)];
    if (whole) return step === 1 ? from : L([`${from} to ${plain(start + (i + 1) * step - 1)}`, `من ${from} إلى ${plain(start + (i + 1) * step - 1)}`]);
    return i === bars.length - 1 ? L([`${from} to ${next}`, `من ${from} إلى ${next}`]) : L([`${from} to less than ${next}`, `من ${from} إلى أقل من ${next}`]);
  });
}

const ANSWERS: (keyof LookNumbers)[] = ["min", "q1", "median", "q3", "max"];
/** As in the results: where all answers of a column of the table are whole, they are written without ".000". */
const written = (list: (LookNumbers | null)[], key: keyof LookNumbers) => {
  const whole = ANSWERS.includes(key) && list.every((n) => n === null || Number.isInteger(n[key]));
  return (n: LookNumbers | null) => (n === null || n[key] === null ? "" : whole ? String(n[key]) : formatNumber(key, n[key]));
};

function numbersTable(look: ColumnsLook, names: string[], L: Say): ReportTable {
  const any = look.columns.some((c) => c.numbers);
  const heads: Pair[] = [["Column", "العمود"], ["Answered", "أجابوا"], ["No answer", "دون إجابة"]];
  const more: [keyof LookNumbers, Pair][] = [["min", ["Smallest", "الأصغر"]], ["max", ["Largest", "الأكبر"]], ["mean", ["Average", "المتوسط"]], ["median", ["Middle (median)", "الأوسط (الوسيط)"]], ["sd", ["Spread (SD)", "التشتت (الانحراف المعياري)"]]];
  return {
    title: L(["A few numbers", "أرقام سريعة"]),
    headers: [...heads, ...(any ? more.map((m) => m[1]) : [])].map(L),
    rows: look.columns.map((c, i) => [names[i], String(c.answered), String(c.missing), ...(any ? more.map(([key]) => written([c.numbers], key)(c.numbers)) : [])]),
  };
}

const withoutSmall = ({ groups, people }: SmallGroups, L: Say) =>
  groups === 0 ? [] : [L([`Groups of fewer than 5 people are not shown (groups: ${groups}, people: ${people}).`, `المجموعات التي فيها أقل من 5 أشخاص لا تظهر (المجموعات: ${groups}، الأشخاص: ${people}).`])];

/** `names`: of the chosen columns, as the person calls them. */
export function shownLook(look: ColumnsLook, columns: DataColumn[], names: string[], locale: Locale): ShownLook {
  const L: Say = (pair) => pair[locale === "ar" ? 1 : 0];
  const about = look.columns.map((c) => columns.find((x) => x.key === c.key));
  const drawn = look.pair ? ofPair(look, look.pair, about, names, L) : ofOne(look.columns[0], about[0], names[0], L);
  const asked = look.pair && look.pair.type !== "none" ? [L([`Answered both columns: ${look.pair.people}.`, `أجابوا عن العمودين معًا: ${look.pair.people}.`])] : [];
  const left = look.leftOut > 0 ? [L([`Left out by you, and not counted here: ${look.leftOut}.`, `تركتهم خارج التحليل ولا يدخلون هنا: ${look.leftOut}.`])] : [];
  return {
    ...drawn,
    numbers: numbersTable(look, names, L),
    notes: [L([`This is your data as it is prepared today. People in it: ${look.people}.`, `هذه بياناتك كما هي مجهزة اليوم. عدد الأشخاص فيها: ${look.people}.`]), ...left, ...asked, ...drawn.notes],
  };
}

type Drawn = Pick<ShownLook, "figure" | "table" | "notes">;
const PEOPLE: Pair = ["People", "عدد الأشخاص"];

function ofOne(c: OneColumn, about: DataColumn | undefined, name: string, L: Say): Drawn {
  if (c.answered === 0) return { figure: null, table: null, notes: [L(["Nobody answered this column.", "لا توجد إجابات في هذا العمود."])] };
  if (c.steps && c.numbers) {
    const { start, step, whole, bars } = c.steps;
    const { min, q1, median, q3, max } = c.numbers;
    const middle = whole ? start - 0.5 : start;
    return {
      figure: {
        type: "histogram",
        title: L([`${name}: how many people at each size`, `${name}: عدد الأشخاص عند كل مقدار`]),
        caption: L(["The higher a bar, the more people have a number in its place. The box under the bars holds the middle half of the people, the thick line in it is the middle, and the thin lines reach the smallest and the largest number.", "كلما ارتفع العمود زاد عدد الأشخاص عند هذا المقدار. والصندوق تحت الأعمدة يضم النصف الأوسط من الأشخاص، والخط السميك داخله هو الوسيط، والخطان الرفيعان يصلان إلى أصغر رقم وأكبر رقم."]),
        x: name,
        y: L(PEOPLE),
        start: middle,
        step,
        bars,
        box: { low: min, q1, median, q3, high: max },
      },
      table: { title: name, headers: [L(["From and to", "من وإلى"]), L(PEOPLE), "%"], rows: barNames(c.steps, L).map((bar, i) => [bar, String(bars[i]), share(bars[i], c.answered)]) },
      notes: [],
    };
  }
  const rows = [...c.answers.map((a) => ({ name: a.text, count: a.count })), ...(c.others && c.answers.length > 0 ? [{ name: L(["Other answers", "إجابات أخرى"]), count: c.others.people }] : [])];
  const own = c.others && about?.kind === "text";
  const notes = [
    ...(rows.length === 0 && !own ? [L([`There are ${about?.distinct ?? ""} different answers, which are too many for a picture.`, `عدد الإجابات المختلفة ${about?.distinct ?? ""}، وهو أكثر مما يتسع له الرسم.`])] : []),
    ...(rows.length === 0 && own ? [L([`People wrote ${about?.distinct ?? ""} different answers in their own words, so there is no picture. Their words are not listed here.`, `كتب الأشخاص ${about?.distinct ?? ""} إجابة مختلفة بكلامهم، لذلك لا يوجد رسم. وكلامهم لا يظهر هنا.`])] : []),
    ...(rows.length > 0 && c.others ? [L([`“Other answers” are ${c.others.answers} answers that one person wrote each. Their words are not listed here.`, `«إجابات أخرى» عددها ${c.others.answers}، وكل واحدة كتبها شخص واحد. وكلامهم لا يظهر هنا.`])] : []),
    ...(c.numbers && rows.length > 0 ? [L(["The average says something only if the answers are steps of one scale.", "للمتوسط معنى فقط إذا كانت الإجابات درجات على مقياس واحد."])] : []),
  ];
  if (rows.length === 0) return { figure: null, table: null, notes };
  return {
    figure: {
      type: "levels",
      title: L([`${name}: how many gave each answer`, `${name}: عدد من اختار كل إجابة`]),
      caption: L(["Each bar is the number of people who gave the answer.", "كل عمود هو عدد من أعطى هذه الإجابة."]),
      x: L(PEOPLE),
      guides: [],
      rows: rows.map((r) => ({ name: r.name, value: r.count, text: String(r.count), low: false })),
    },
    table: { title: name, headers: [L(["Answer", "الإجابة"]), L(PEOPLE), "%"], rows: rows.map((r) => [r.name, String(r.count), share(r.count, c.answered)]) },
    notes,
  };
}

function ofPair(look: ColumnsLook, pair: NonNullable<ColumnsLook["pair"]>, about: (DataColumn | undefined)[], names: string[], L: Say): Drawn {
  if (pair.type === "none") {
    const name = names[look.columns.findIndex((c) => c.key === pair.column)];
    return { figure: null, table: null, notes: [L([`“${name}” has too many different answers to stand beside another column.`, `«${name}» فيه إجابات مختلفة كثيرة، فلا يمكن وضعه بجانب عمود آخر.`])] };
  }
  const both = L([`${names[0]} and ${names[1]}`, `${names[0]} و${names[1]}`]);
  if (pair.people === 0) return { figure: null, table: null, notes: [] };
  const few = L(["fewer than 5", "أقل من 5"]);
  const groups = pair.type === "boxes" ? pair.groups : pair.type === "cloud" ? pair.along : [];
  const of = (n: LookNumbers | null, key: keyof LookNumbers) => written(groups.map((g) => g.numbers), key)(n);
  if (pair.type === "cloud") {
    const range = (key: "x" | "y"): [number, number] => [Math.min(...pair.cells.map((c) => c[key])), Math.max(...pair.cells.map((c) => c[key]))];
    const bars = look.columns[0].steps;
    const rows = bars ? barNames(bars, L).flatMap((name, i) => (pair.along[i].people > 0 ? [[name, pair.along[i].numbers ? String(pair.along[i].people) : few, of(pair.along[i].numbers, "median"), of(pair.along[i].numbers, "mean")]] : [])) : [];
    return {
      figure: {
        type: "cloud",
        title: both,
        caption: `${L(["A larger circle stands for more people.", "كلما كبرت الدائرة زاد عدد الأشخاص عندها."])}${pair.gathered ? ` ${L(["There are many different numbers, so each circle gathers the people near it.", "الأرقام المختلفة كثيرة، فكل دائرة تجمع الأشخاص القريبين منها."])}` : ""}`,
        x: names[0],
        y: names[1],
        xRange: range("x"),
        yRange: range("y"),
        cells: pair.cells,
        people: true,
      },
      table: { title: both, headers: [names[0], L(PEOPLE), L([`${names[1]}: middle`, `${names[1]}: الوسيط`]), L([`${names[1]}: average`, `${names[1]}: المتوسط`])], rows },
      notes: [L(["Single people can be seen in this picture, so it stays on the screen and is not saved.", "يمكن تمييز أشخاص بعينهم في هذا الرسم، لذلك يظهر على الشاشة فقط ولا يُحفظ."])],
    };
  }
  if (pair.type === "boxes") {
    const [group, number] = pair.by === 0 ? [names[0], names[1]] : [names[1], names[0]];
    const rows = pair.groups.flatMap((g) => (g.numbers ? [{ ...g.numbers, name: g.text ?? "", people: g.people }] : []));
    const title = L([`${number} in each group of ${group}`, `${number} في كل مجموعة من ${group}`]);
    if (rows.length === 0) return { figure: null, table: null, notes: withoutSmall(pair.small, L) };
    return {
      figure: {
        type: "boxes",
        title,
        caption: L(["The box holds the middle half of the people, and the thick line in it is the median. The thin lines reach the lowest and the highest answer. The small diamond is the average.", "الصندوق يضم النصف الأوسط من الأشخاص، والخط السميك داخله هو الوسيط. والخطان الرفيعان يصلان إلى أقل إجابة وأعلاها. والمعيّن الصغير هو المتوسط."]),
        x: number,
        head: L(["Median [quartiles]", "الوسيط [الربيعان]"]),
        rows: rows.map((r) => ({ name: `${r.name} (${r.people})`, low: r.min, q1: r.q1, median: r.median, q3: r.q3, high: r.max, mean: r.mean, text: `${of(r, "median")} [${of(r, "q1")}, ${of(r, "q3")}]` })),
      },
      table: {
        title,
        headers: ([[group, group], PEOPLE, ["Smallest", "الأصغر"], ["A quarter lie below", "ربع الأشخاص تحته"], ["Middle (median)", "الأوسط (الوسيط)"], ["A quarter lie above", "ربع الأشخاص فوقه"], ["Largest", "الأكبر"], ["Average", "المتوسط"]] as Pair[]).map(L),
        rows: rows.map((r) => [r.name, String(r.people), ...(["min", "q1", "median", "q3", "max", "mean"] as const).map((key) => of(r, key))]),
      },
      notes: withoutSmall(pair.small, L),
    };
  }
  const keys = [...pair.keys, ...(pair.others ? [L(["Other answers", "إجابات أخرى"])] : [])];
  if (pair.rows.length === 0) return { figure: null, table: null, notes: withoutSmall(pair.small, L) };
  const title = L([`${names[1]} in each group of ${names[0]}`, `${names[1]} في كل مجموعة من ${names[0]}`]);
  const rows = pair.rows.map((r) => ({ name: `${r.text} (${r.people})`, cells: r.counts.map((n) => ({ value: (100 * n) / r.people, text: share(n, r.people) })) }));
  const ordered = about[1]?.kind === "numeric" && !pair.others;
  const caption = L(["Each row is one group and adds up to 100%.", "كل صف مجموعة، ومجموعه 100%."]);
  return {
    // The same rule as in the results: more parts than four colours, and no order, are read better as shaded cells.
    figure: !ordered && keys.length > 4 ? { type: "matrix", title, caption, columns: keys, rows, ends: [0, 100] } : { type: "stacked", title, caption, keys, ordered, rows: rows.map((r) => ({ name: r.name, parts: r.cells })) },
    table: { title, headers: [names[0], L(PEOPLE), ...keys], rows: pair.rows.map((r) => [r.text, String(r.people), ...r.counts.map((n) => `${n} (${share(n, r.people)}%)`)]) },
    notes: withoutSmall(pair.small, L),
  };
}
