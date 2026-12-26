import { joinedText } from "../i18n/joined";
import type { Construct, ReportFigure } from "../types/dataAnalysis";
import type { Source } from "./joinedTable";
import { wayBetween } from "./modelEdits";

type Locale = "ar" | "en";
type Drawn = Extract<ReportFigure, { type: "structure" }>;
type Arrow = [from: string, to: string];

/** Stands at every number that is not about the same thing in the two versions. */
const APART = "†";

const keyOf = ([from, to]: Arrow) => JSON.stringify([from, to]);
const sameItems = (a: Construct, b: Construct) => a.formative === b.formative && JSON.stringify([...a.items].sort()) === JSON.stringify([...b.items].sort());

interface Version {
  name: string;
  axes: Map<string, Construct>;
  arrows: Arrow[];
  errors: string[][];
  drawn: Drawn;
}

function versionOf({ name, result, report }: Source): Version | null {
  const { structure } = result;
  const drawn = report.figures?.find((f): f is Drawn => f.type === "structure" && !f.items);
  if (!structure?.paths.length || !drawn) return null;
  const nameAt = (i: number) => structure.constructs[i].name;
  return {
    name,
    axes: new Map(structure.constructs.map((c) => [c.name, c])),
    arrows: structure.paths.map(([from, to]): Arrow => [nameAt(from), nameAt(to)]),
    errors: (structure.errors ?? []).map((pair) => [...pair].sort()),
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
  const versions = sources.map(versionOf);
  const [one, two] = versions;
  if (!one || !two) return null;
  const t = joinedText[locale].models;
  const comma = locale === "ar" ? "، " : ", ";
  const quote = (s: string) => (locale === "ar" ? `«${s}»` : `“${s}”`);
  const arrowText = ([from, to]: Arrow) => t.arrow(quote(from), quote(to));

  const names = [...new Set([...one.axes.keys(), ...two.axes.keys()])];
  const measured = names.filter((n) => one.axes.has(n) && two.axes.has(n) && !sameItems(one.axes.get(n)!, two.axes.get(n)!));
  const has = (v: Version, a: Arrow) => v.arrows.some((x) => keyOf(x) === keyOf(a));
  const back = ([from, to]: Arrow): Arrow => [to, from];
  const isApart = (arrow: string[]) => has(one, arrow as Arrow) && has(two, arrow as Arrow) && arrow.some((n) => measured.includes(n));

  // An arrow that would close a circle with the others cannot decide where its ends stand.
  const at = (n: string) => names.indexOf(n);
  const places = [...one.arrows, ...two.arrows].reduce<[number, number][]>((kept, [from, to]) => {
    const next: [number, number] = [at(from), at(to)];
    return kept.some(([a, b]) => a === next[0] && b === next[1]) || wayBetween(kept, next[1], next[0]) ? kept : [...kept, next];
  }, []);

  const figureOf = (own: Version, other: Version): Drawn => {
    const numbers = new Map(own.drawn.paths.map((p) => [keyOf([own.drawn.constructs[p.from].name, own.drawn.constructs[p.to].name]), p]));
    const mine = own.arrows.map((a) => {
      const { text, clear } = numbers.get(keyOf(a))!;
      return { from: at(a[0]), to: at(a[1]), text: isApart(a) && text ? `${text} ${APART}` : text, clear, ...(has(other, a) ? {} : { only: "here" as const }) };
    });
    // A turned arrow is seen in its own direction in each drawing, and a second one on top of it would hide it.
    const theirs = other.arrows.filter((a) => !has(own, a) && !has(own, back(a))).map(([from, to]) => ({ from: at(from), to: at(to), text: "", clear: true, only: "there" as const }));
    const gone = names.some((n) => !own.axes.has(n));
    const caption = [t.numbers, mine.some((p) => !p.clear) && t.dashed, mine.some((p) => p.only) && t.thick, (theirs.length > 0 || gone) && t.dotted, mine.some((p) => p.text.endsWith(APART)) && t.dagger(APART)].filter(Boolean).join(" ");
    return {
      type: "structure",
      title: t.title(own.name),
      caption,
      constructs: names.map((name) => (own.axes.has(name) ? { name, note: own.drawn.constructs.find((c) => c.name === name)!.note } : { name, note: t.notHere, gone: true })),
      paths: [...mine, ...theirs],
      places: places.map(([from, to]) => ({ from, to })),
    };
  };

  const turned = one.arrows.filter((a) => has(two, back(a)));
  const pairs = (v: Version, other: Version) => v.errors.filter((e) => !other.errors.some((x) => x.join("\n") === e.join("\n")));
  const only = [[one, two], [two, one]].flatMap(([v, other]) => {
    const [arrows, axes, errors] = [v.arrows.filter((a) => !has(other, a) && !has(other, back(a))), [...v.axes.keys()].filter((n) => !other.axes.has(n)), pairs(v, other)];
    return [
      axes.length > 0 && t.axes(quote(v.name), axes.map(quote).join(comma)),
      arrows.length > 0 && t.arrows(quote(v.name), arrows.map(arrowText).join(comma)),
      errors.length > 0 && t.errors(quote(v.name), errors.map((e) => e.map(quote).join(" + ")).join(comma)),
    ];
  });
  const own = (n: string) =>
    [[one, two], [two, one]].flatMap(([v, other]) => {
      const items = v.axes.get(n)!.items.filter((i) => !other.axes.get(n)!.items.includes(i));
      return items.length > 0 ? [t.itemsIn(quote(v.name), items.map(quote).join(comma))] : [];
    });
  const differences = [
    ...only,
    ...turned.map((a) => t.turned(quote(one.name), arrowText(a), quote(two.name), arrowText(back(a)))),
    ...measured.map((n) => (one.axes.get(n)!.formative === two.axes.get(n)!.formative ? t.items(quote(n), own(n).join(". ")) : t.way(quote(n)))),
  ].filter((x): x is string => Boolean(x));
  const apart = one.arrows.filter(isApart);
  return {
    figures: [figureOf(one, two), figureOf(two, one)],
    differences: differences.length > 0 ? differences : [t.same],
    apart: apart.length > 0 ? t.apart(APART, measured.map(quote).join(comma)) : "",
    marked: (text, arrow) => (isApart(arrow) ? `${text} ${APART}` : text),
  };
}
