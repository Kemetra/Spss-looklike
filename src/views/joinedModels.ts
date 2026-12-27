import { joinedText } from "../i18n/joined";
import type { ReportFigure } from "../types/dataAnalysis";
import type { Source } from "./joinedTable";
import { thinArrows } from "./madeOfAxes";
import { wayBetween } from "./modelEdits";

type Locale = "ar" | "en";
type Drawn = Extract<ReportFigure, { type: "structure" }>;
type Arrow = [from: string, to: string];

/** Stands at every number that is not about the same thing in the two versions. */
const APART = "†";

const keyOf = ([from, to]: Arrow) => JSON.stringify([from, to]);
/** What an axis rests on: its items, or the names of the axes that it is made of. */
interface Axis {
  formative: boolean;
  items: string[];
  parts: string[];
}
const sameList = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const sameAxis = (a: Axis, b: Axis) => a.formative === b.formative && sameList(a.items, b.items) && sameList(a.parts, b.parts);

interface Version {
  name: string;
  axes: Map<string, Axis>;
  arrows: Arrow[];
  /** Each axis that is made of axes with one of those. They are no hypotheses. */
  parts: Arrow[];
  errors: string[][];
  /** What the thin arrows of its drawing are. */
  thin: string;
  drawn: Drawn;
}

function versionOf({ name, result, report }: Source, locale: Locale): Version | null {
  const { structure } = result;
  const drawn = report.figures?.find((f): f is Drawn => f.type === "structure" && !f.items);
  if (!structure?.paths.length || !drawn) return null;
  const nameAt = (i: number) => structure.constructs[i].name;
  return {
    name,
    axes: new Map(structure.constructs.map(({ name: axis, formative, items, parts }) => [axis, { formative, items, parts: (parts ?? []).map(nameAt) }])),
    arrows: structure.paths.map(([from, to]): Arrow => [nameAt(from), nameAt(to)]),
    parts: structure.constructs.flatMap((c) => (c.parts ?? []).map((part): Arrow => [c.name, nameAt(part)])),
    errors: (structure.errors ?? []).map((pair) => [...pair].sort()),
    thin: thinArrows(structure.constructs)[locale === "ar" ? 1 : 0].trim(),
    drawn,
  };
}

/** Two versions of one model beside each other. */
export interface TwoModels {
  /** Both drawings. Every axis and arrow of either has the same place in both. */
  figures: Drawn[];
  /** What is different, in sentences. */
  differences: string[];
  /** Said under the table: which numbers cannot be compared, and why. */
  apart: string;
  /** The name of a row of the table, with the mark when its two numbers are not about the same thing. */
  marked: (text: string, arrow: string[]) => string;
}

/** Whether two results are versions of one model that can be shown beside each other: they share an axis, and both have arrows. */
export const areVersions = (a: Source["result"], b: Source["result"]): boolean =>
  a.analysis === b.analysis && [a, b].every((r) => (r.analysis === "pls" || r.analysis === "sem") && Boolean(r.structure?.paths.length)) && a.structure!.constructs.some((c) => b.structure!.constructs.some((d) => c.name === d.name));

/** What two versions of one model share and where they differ. Every number is the one of its own version. */
export function twoModels(sources: Source[], locale: Locale): TwoModels | null {
  if (sources.length !== 2 || !areVersions(sources[0].result, sources[1].result)) return null;
  const versions = sources.map((s) => versionOf(s, locale));
  const [one, two] = versions;
  if (!one || !two) return null;
  const { models: t, made } = joinedText[locale];
  const comma = locale === "ar" ? "، " : ", ";
  const quote = (s: string) => (locale === "ar" ? `«${s}»` : `“${s}”`);
  const arrowText = ([from, to]: Arrow) => t.arrow(quote(from), quote(to));

  const names = [...new Set([...one.axes.keys(), ...two.axes.keys()])];
  const inBoth = names.filter((n) => one.axes.has(n) && two.axes.has(n));
  const differs = inBoth.filter((n) => !sameAxis(one.axes.get(n)!, two.axes.get(n)!));
  // An axis is not the same either when one of the axes that it is made of is not.
  const measured = inBoth.filter((n) => differs.includes(n) || [one, two].some((v) => v.axes.get(n)!.parts.some((p) => differs.includes(p))));
  const isIn = (list: Arrow[], a: Arrow) => list.some((x) => keyOf(x) === keyOf(a));
  const has = (v: Version, a: Arrow) => isIn(v.arrows, a);
  const back = ([from, to]: Arrow): Arrow => [to, from];
  /** The ends of a thin arrow: it goes to the axis where the others make it up. */
  const thinOf = (v: Version, part: Arrow): Arrow => (v.axes.get(part[0])!.formative ? back(part) : part);
  const isApart = (arrow: string[]) => (["arrows", "parts"] as const).some((of) => isIn(one[of], arrow as Arrow) && isIn(two[of], arrow as Arrow)) && arrow.some((n) => measured.includes(n));

  // An arrow that would close a circle with the others cannot decide where its ends stand.
  const at = (n: string) => names.indexOf(n);
  const places = [...one.arrows, ...two.arrows, ...[one, two].flatMap((v) => v.parts.map((p) => thinOf(v, p)))].reduce<[number, number][]>((kept, [from, to]) => {
    const next: [number, number] = [at(from), at(to)];
    return kept.some(([a, b]) => a === next[0] && b === next[1]) || wayBetween(kept, next[1], next[0]) ? kept : [...kept, next];
  }, []);

  const figureOf = (own: Version, other: Version): Drawn => {
    const numbers = new Map(own.drawn.paths.map((p) => [keyOf([own.drawn.constructs[p.from].name, own.drawn.constructs[p.to].name]), p]));
    const drawn = (a: Arrow, apart: boolean) => {
      const { text, clear } = numbers.get(keyOf(a)) ?? { text: "", clear: true };
      return { from: at(a[0]), to: at(a[1]), text: apart && text ? `${text} ${APART}` : text, clear };
    };
    const mine = own.arrows.map((a) => ({ ...drawn(a, isApart(a)), ...(has(other, a) ? {} : { only: "here" as const }) }));
    const within = own.parts.map((a) => ({ ...drawn(thinOf(own, a), isApart(a)), part: true as const }));
    // A turned arrow is seen in its own direction in each drawing, and a second one on top of it would hide it.
    const free = (a: Arrow) => [a, back(a)].every((x) => !has(own, x) && !isIn(own.parts, x));
    const dotted = (arrows: Arrow[]) => arrows.map(([from, to]) => ({ from: at(from), to: at(to), text: "", clear: true, only: "there" as const }));
    const theirs = dotted(other.arrows.filter(free));
    const inTheirs = dotted(other.parts.filter(free).map((a) => thinOf(other, a))).map((p) => ({ ...p, part: true as const }));
    // The width of a thin arrow says that it is no hypothesis, so which of them stand here alone is said in words.
    const alone = own.parts.filter((a) => !isIn(other.parts, a));
    const gone = names.some((n) => !own.axes.has(n));
    const caption = [t.numbers, within.length > 0 && own.thin, [...mine, ...within].some((p) => !p.clear) && t.dashed, mine.some((p) => p.only) && t.thick, alone.length > 0 && t.thinHere(alone.map((a) => arrowText(thinOf(own, a))).join(comma)), (theirs.length + inTheirs.length > 0 || gone) && t.dotted, [...mine, ...within].some((p) => p.text.endsWith(APART)) && t.dagger(APART)].filter(Boolean).join(" ");
    return {
      type: "structure",
      title: t.title(own.name),
      caption,
      constructs: names.map((name) => (own.axes.has(name) ? { name, note: own.drawn.constructs.find((c) => c.name === name)!.note } : { name, note: t.notHere, gone: true })),
      paths: [...mine, ...theirs, ...within, ...inTheirs],
      places: places.map(([from, to]) => ({ from, to })),
    };
  };

  const turned = one.arrows.filter((a) => has(two, back(a)));
  const pairs = (v: Version, other: Version) => v.errors.filter((e) => !other.errors.some((x) => x.join("\n") === e.join("\n")));
  const madeOf = (name: string, parts: string[]) => (parts.length > 0 ? t.madeOf(name, parts.map(quote).join(locale === "ar" ? " و" : ", ")) : name);
  const only = [[one, two], [two, one]].flatMap(([v, other]) => {
    const [arrows, axes, errors] = [v.arrows.filter((a) => !has(other, a) && !has(other, back(a))), [...v.axes.keys()].filter((n) => !other.axes.has(n)), pairs(v, other)];
    return [
      axes.length > 0 && t.axes(quote(v.name), axes.map((n) => madeOf(quote(n), v.axes.get(n)!.parts)).join(comma)),
      arrows.length > 0 && t.arrows(quote(v.name), arrows.map(arrowText).join(comma)),
      errors.length > 0 && t.errors(quote(v.name), errors.map((e) => e.map(quote).join(" + ")).join(comma)),
    ];
  });
  const own = (n: string, of: "items" | "parts") =>
    [[one, two], [two, one]].flatMap(([v, other]) => {
      const found = v.axes.get(n)![of].filter((i) => !other.axes.get(n)![of].includes(i));
      return found.length > 0 ? [t.itemsIn(quote(v.name), found.map(quote).join(comma))] : [];
    });
  /** What an axis rests on: axes in one and items in the other, or others of a kind, or the same ones that make it up in one of them alone. */
  const difference = (n: string) => {
    const [a, b] = [one.axes.get(n)!, two.axes.get(n)!];
    const both = a.parts.length > 0 && b.parts.length > 0;
    if (!both && (a.parts.length > 0 || b.parts.length > 0)) {
      const [holds, other] = a.parts.length > 0 ? [one, two] : [two, one];
      return [made.axesOrItems(quote(n), quote(holds.name), holds.axes.get(n)!.parts.map(quote).join(comma), quote(other.name))];
    }
    const of = both ? "parts" : "items";
    return [!sameList(a[of], b[of]) && t[of](quote(n), own(n, of).join(". ")), a.formative !== b.formative && (both ? t.wayOfAxes : t.way)(quote(n))];
  };
  const differences = [
    ...only,
    ...turned.map((a) => t.turned(quote(one.name), arrowText(a), quote(two.name), arrowText(back(a)))),
    ...differs.flatMap(difference),
  ].filter((x): x is string => Boolean(x));
  const apart = [...one.arrows, ...one.parts].filter(isApart);
  return {
    figures: [figureOf(one, two), figureOf(two, one)],
    differences: differences.length > 0 ? differences : [t.same],
    apart: apart.length > 0 ? t.apart(APART, measured.map(quote).join(comma)) : "",
    marked: (text, arrow) => (isApart(arrow) ? `${text} ${APART}` : text),
  };
}
