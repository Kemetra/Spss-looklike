import { reasonOf } from "../i18n/thesisWording";
import { equationsIn, isNumber, QUOTED, type Equation } from "./equations";
import { ASSUMPTION, checkNumbers, DENIED, groupsIn, idleIn, KINDS, labelledIn, leadsIn, lists, namesIn, readNames, remembered, type Lead, type Names, type Near } from "./numbersInText";
import { kindOf, placesOf, type Place } from "./numberPlaces";
import type { AnalysisItem } from "./outputs";
import { isCited, readSentences, type Said } from "./thesisSentences";

/**
 * Whose the numbers in a text of the assistant are. Where the reply is read, a number that is nowhere in the result is
 * marked. Here the right number of another variable is found, by the same rules as in a written thesis.
 */

export interface OwnersFound {
  /** Numbers that go against the results, with what the results say. */
  wrong: { said: string; reason: string }[];
  /** Numbers that could not be tied to what the text says, with the names that the results have them for when these are the only ones. */
  open: Open[];
}
export interface Open {
  said: string;
  owner: string[];
}
export const NO_OWNERS: OwnersFound = { wrong: [], open: [] };

/** Bold and slanted letters of Markdown. */
const SIGNS_OF_STYLE = /[*`]+|(?<![\p{L}\p{N}])_+(?=\p{L})|(?<=\p{L})_+(?![\p{L}\p{N}])/gu;
/** "0,476" and "٠،٤٧٦" are written for 0.476. In "F(2,117)" and in "1,234" the comma is none of a decimal. */
const COMMA = /(?<![\d٠-٩.,،٫])([0٠]|(?<!\p{L}\()[\d٠-٩]{1,3})[,،]([\d٠-٩]{2}(?![\d٠-٩])|(?<=(?<![\d٠-٩])[0٠][,،])[\d٠-٩]{2,})(?![,،.٫]?[\d٠-٩])/gu;
const asWritten = (text: string) => text.replace(SIGNS_OF_STYLE, "").replace(COMMA, "$1.$2").replace(/٪/g, "%");

/** Made once for the same results, because a draft is checked again while someone writes it. */
const known = new WeakMap<AnalysisItem[], ReturnType<typeof straysIn>>();

/** `before` stands above the text and is read only for what it speaks of. */
export function ownersIn(text: string, items: AnalysisItem[], locale: "ar" | "en", before = ""): OwnersFound {
  if (items.length === 0 || !/\p{N}/u.test(text)) return NO_OWNERS;
  const [above, own] = [before, text].map((part) => readSentences([{ text: "Results", level: 1, bold: false, table: false }, ...asWritten(part).split("\n").map((line) => ({ text: line, level: null, bold: false, table: false }))]).map((s) => ({ ...s, heading: "" })));
  // The text goes on in the last paragraph of what stands above it.
  const from = (above.at(-1)?.line ?? 1) - 1;
  const said = own.map((s): Said => ({ ...s, line: s.line + from, around: aroundOf(own, s) }));
  // The assistant was not told the numbers of an earlier time.
  const { remarks } = checkNumbers([...above, ...said], items.map((i) => ({ ...i, earlier: undefined })), new Set(), () => null);
  const wrong = remarks.filter((r) => r.state === "differs" && said.includes(r.said));
  if (!known.has(items)) known.set(items, straysIn(items));
  const strays = known.get(items)!;
  const open = said.flatMap((s, i) => {
    const mine = remarks.filter((r) => r.said === s && r.state !== "differs").map((r) => r.about.said);
    if (isCited(s.read)) return equationsIn(s.read).map((e) => ({ said: e.text, owner: [] }));
    return strays(s, [...above, ...said.slice(0, i)], mine.join(), wrong.some((r) => r.said === s));
  });
  return { wrong: wrong.map((r) => ({ said: r.about.said, reason: reasonOf(r.state, r.about, true, locale) })), open: open.filter((o, i) => !open.slice(0, i).some((x) => x.said === o.said)) };
}

const isItem = ({ text }: Said) => /^\s*(?:[-•*–]|\d+[.)])\s/.test(text);
/** A line that ends like no sentence, or that has a number in front: "Commitment", "Table 2. Predictors of commitment", "H2: trust predicts commitment." */
const isLabel = (line: Said[]) => {
  const text = line.map((s) => s.read).join(" ");
  return /^\P{L}*(?:\p{L}+\s?)?\d+\s?[.:)]\s/u.test(text) || !/[.!]$/.test(text);
};
/** "Commitment" or "**Effects on commitment:**" above "- Trust: B = 0.48", and "It predicts commitment." behind it. */
function aroundOf(all: Said[], said: Said): string[] {
  const next = all[all.indexOf(said) + 1];
  const goesOn = next && !/\d/.test(next.read) && /^(?:it|this)\s|^و?(?:هو|هي|هذا|هذه)\s/.test(next.read) ? [next.read] : [];
  const above = [...new Set(all.map((s) => s.line))].filter((l) => l < said.line).reverse().map((l) => all.filter((s) => s.line === l));
  const beside = isItem(said) ? above.find(([first]) => !isItem(first)) : above[0];
  const label = beside && isLabel(beside) ? beside : above.find(([first]) => /^\s*#/.test(first.text));
  return [...goesOn, ...(label ? [label.map((s) => s.read).join(" ")] : [])];
}

/* The line of a table that a number stands in */

interface Cell {
  value: number;
  ofP: boolean;
  /** An end of an interval, which is no t, F or B itself. */
  isEnd: boolean;
  /** The first and the last name of a way through another column. */
  outer: Set<string>;
  /** The names that it belongs to, in each way they can be told; an empty one for a line of a whole model. */
  ways: Set<string>[];
  /** What these act on, which a text may leave out. */
  target: Set<string>;
  /** The same, or what a whole model explains, or the end of a way through another column. */
  aim: Set<string>;
  /** What other lines of the result act on, without the columns that act on the same as this one. */
  rivals: Set<string>;
  /** What the same names act on in other lines. */
  others: Set<string>;
  /** Names that may stand beside it and change nothing. */
  neutral: Set<string>;
  /** What the whole analysis is about, which a text need not say again. */
  known: Set<string>;
  /** Other lines of the table have other names, so that it takes a name to tell them apart. */
  isOneOfMany: boolean;
  /** A test of an assumption, or the direct, indirect or total effect. */
  kind: Place["kind"];
  /** The names of the lines that have a test of their own. */
  apart: Set<string>[];
}
/** Tables with the checks of what a test assumes. */
const CHECKS = /levene|normal|shapiro|homogen|mauchly|spheric/;
/** A sentence about what a test assumes. */
const isOfChecks = (read: string) => ASSUMPTION.test(read) || /varianc|spheric|assumption|تباين|كرويه|افتراض/.test(read);
/** Tables with one line for each outcome, which say what the whole model explains of it. */
const isOfModel = (table: string) => table === "model_fit" || table.endsWith("_r2");
const isP = (key: string) => /^p(?:_|$)/.test(key);
const isWithin = (some: Iterable<string>, all: ReadonlySet<string>) => [...some].every((x) => all.has(x));
const isAny = (some: ReadonlySet<string>, of: ReadonlySet<string>) => [...some].some((x) => of.has(x));
const isSame = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && isWithin(a, b);
const without = (some: ReadonlySet<string>, others: ReadonlySet<string>) => new Set([...some].filter((x) => !others.has(x)));

function cellsOf(item: AnalysisItem, { id }: Names): Cell[] {
  const r = item.result;
  const ids = (names: (string | null | undefined)[]) => new Set(names.filter((n): n is string => Boolean(n)).map(id));
  const places = new Map(placesOf(item, r).map((p) => [p.row, p]));
  const factors = new Map((r.factors ?? []).filter((f) => f.groups.length === 2).flatMap((f) => f.groups.map((g) => [id(g.text), id(f.name)] as const)));
  const levels = ids((r.factors ?? []).flatMap((f) => f.groups.map((g) => g.text)));
  const lines = r.tables.flatMap((t) => {
    const labels = t.rows.map((row) => row.label.names.join());
    return t.rows.map((row) => {
      const at = `${t.id}|${t.subject?.key ?? ""}|${row.label.key}`;
      const place = places.get(at);
      // The effect at one value of the moderator is that of the factor.
      const own = place ? place.names.map(ids) : [ids(t.id === "conditional" ? [r.model?.focal] : row.label.names)];
      const to = place?.to ? id(place.to) : null;
      const target = isOfModel(t.id) ? new Set<string>() : to !== null ? new Set([to]) : ids(place ? place.implied : (t.subject?.names ?? [r.outcome]));
      // The line "Male" is that of gender, where the only other answer is "Female".
      const [only] = own[0];
      const ofFactor = t.columns.some((c) => c.key === "b") && own[0].size === 1 && factors.has(only) ? [new Set([factors.get(only)!])] : [];
      // The findings write "Course - vocational" for its two names.
      const ofBoth = row.label.names.length > 1 ? [ids([row.label.names.join(" - ")])] : [];
      return { t, row, kind: CHECKS.test(at) ? ("check" as const) : (kindOf(at) ?? (t.id === "coefficients" ? ("direct" as const) : null)), isTest: t.columns.some((c) => isP(c.key)), isOneOfMany: row.label.names.length > 0 && new Set(labels).size > 1, ways: [...own.map((w) => (to === null ? w : without(w, new Set([to])))), ...ofFactor, ...ofBoth], target };
    });
  });
  const apart = lines.filter((l) => l.isTest && l.row.label.names.length > 0).flatMap((l) => l.ways);
  const keyOf = (names: Set<string>) => [...names].sort().join("|");
  /** What the same names act on in all lines, and which names act on the same. */
  const [aimsOf, actorsOf] = [new Map<string, Set<string>>(), new Map<string, Set<string>>()];
  for (const { ways, target } of lines) {
    aimsOf.set(keyOf(ways[0]), new Set([...(aimsOf.get(keyOf(ways[0])) ?? []), ...target]));
    actorsOf.set(keyOf(target), new Set([...(actorsOf.get(keyOf(target)) ?? []), ...ways.flatMap((w) => [...w])]));
  }
  const targets = new Set(lines.flatMap((l) => [...l.target]));
  const rivalsOf = new Map([...actorsOf].map(([key, actors]) => [key, without(targets, actors)]));
  return lines.flatMap(({ t, row, ways, target, ...rest }) =>
    row.cells.flatMap((value, c): Cell[] => {
      if (typeof value !== "number") return [];
      const { key, names } = t.columns[c];
      const all = key === "w_value" ? [ids([r.model?.moderator])] : ways.map((w) => new Set([...w, ...names.map(id)]));
      const rivals = rivalsOf.get(keyOf(target))!;
      const onto = all.some((w) => isWithin(target, w)) ? new Set<string>() : target;
      return [{ ...rest, value, ofP: isP(key), isEnd: /_(?:low|high)$/.test(key), outer: rest.kind === "indirect" ? ids([row.label.names[0], row.label.names.at(-1)]) : new Set(), ways: all, target: onto, aim: isOfModel(t.id) ? ways[0] : rest.kind === "indirect" ? ids([row.label.names.at(-1)]) : onto, rivals, others: aimsOf.get(keyOf(ways[0]))!, neutral: new Set([...ids([r.group, r.second, all[0].size > 1 ? r.model?.moderator : null]), ...levels]), known: ids([r.outcome, r.model?.focal, ...(rest.kind === "indirect" && r.model?.mediators?.length === 1 ? r.model.mediators : [])]), apart }];
    }),
  );
}

type Read = Omit<Equation, "statistic"> & { statistic: Equation["statistic"] | null };
const BARE = /(?:(?<![\p{L}\p{N}_.])|(?<=(?<![\p{L}\p{N}_])و))[-+]?\d*\.\d{2,}(?!\.?\d)/gu;
/** Before a number: "its p-value is below .001", and "< .001" in a line of a table. */
const BELOW = /(?:[<≤]|(?<!\p{L})(?:below|under|(?:less|smaller|lower) than|(?:اقل|اصغر|ادني) من))\s?$/u;
const ABOVE = /(?:[>≥]|(?<!\p{L})(?:above|over|(?:more|greater|larger|higher) than|exceeds?|(?:اكبر|اعلي|اكثر) من|[يت]تجاوز|[يت]زيد (?:عن|علي)))\s?$/u;
/** "Above the usual guideline of 0.70." */
const GUIDELINE = /(?:above|below|over|under|than|at least|at most|exceed\p{L}*|guideline|threshold|limit|cut-?off|benchmark|minimum|criterion|(?:usual|common|recommended|accepted|critical) (?:value|level)|(?:اعلي|اقل|اكبر|اصغر) من|[يت]زيد عن|[يت]قل عن|تجاوز|حد|الحد|المعيار|المحك|(?:القيمه|المستوي) ال\p{L}+)(?:\s(?:of|is|was|the|usual|common|recommended|ال\p{L}+|هو|هي|وهو|وهي|البالغ|عليها?|بها?|لمؤشر [a-z]+،?))*\s?$/u;
/** What the fit of a model is held against, besides round numbers such as 0.70. */
const FIT_LIMITS = new Set([0.06, 0.08]);
const FIT = /\b(?:srmr|rmsea)\b/;
const LEVELS = new Set([0.05, 0.01, 0.001, 0.1]);
/** Numbers that no letter and no word tells of, such as that of "a coefficient of 0.41" or the ends of an interval. */
const bareIn = (read: string, equations: Equation[]) =>
  [...read.replace(QUOTED, (name) => "_".repeat(name.length)).matchAll(BARE)]
    .map((m): Read => {
      const value = Number(m[0]);
      const before = read.slice(0, m.index);
      const bound = LEVELS.has(value) ? (BELOW.test(before) ? "<" : ABOVE.test(before) ? ">" : null) : null;
      return { statistic: bound ? "p" : null, text: m[0], value, decimals: m[0].split(".")[1].length, bound, from: m.index, to: m.index + m[0].length, df: [], lettered: false, ranks: false, dashed: false };
    })
    .filter((b) => !equations.some((e) => b.from < e.to && b.to > e.from));

/** "Lower by 0.18" is a right way to write -0.18. */
const isIn = (e: Read, { value, ofP, isEnd }: Cell) => {
  if (e.statistic !== null && (isEnd || ofP !== (e.statistic === "p"))) return false;
  const ways = [value, ...(e.statistic === null && e.value > 0 ? [-value] : []), ...(e.statistic === "r2" ? [value / 100] : [])];
  return ways.some((x) => isNumber(e as Equation, x));
};
/** Said of a line of two names, such as an interaction, where only one of them is told. */
const CHANGING = /interact|moderat|chang|depend|differ|تفاعل|معدل|تعديل|تغير|يختلف|تختلف/;

const MEDIATOR = /\bmediator\b|وسيط/;
/** "All routes together: 0.030." */
const ROUTES = /\broutes?\b|(?<!\p{L})(?:ال)?مسار/u;
/** "0.475 was direct and 0.025 went through workload": what is said of the number before the next part of the sentence. */
const REST = /^(?:[^,;:،؛.()]|\.(?=\d))*?(?=[,;:،؛.()]|\s(?:and|while|but|whereas|compared)\s|\sو|$)/u;
const kindsIn = (read: string) => KINDS.filter(([, form]) => form.test(read)).map(([kind]) => kind);

interface Beside {
  /** The names said of the number, the nearest first. */
  near: Set<string>[];
  /** Every name of the text so far. */
  all: Set<string>;
  read: string;
  /** The direct, the indirect or the total effect, where the words tell them apart. */
  kinds: Place["kind"][];
  /** What stands beside the number itself, or beside the one that it goes on from. */
  beside: Near;
  /** Names of the sentence that no number is told of. */
  idle: Set<string>;
  /** What a label or the next sentence names as acted upon. */
  labelled: Set<string>;
  /** What the sentences before and the label name as acted upon, the nearest first. */
  led: Lead[];
}
/** "… who did not differ from each other": a pair without the group that the sentence began with. */
const EACH_OTHER = /\b(?:each other|one another|(?:these|those|the (?:other|latter|former|last|first|remaining)) two|two others)\b|بعضهما|بينهما|الاخيرتين|الاخيرين|الاخريين|الاخرين/;
/** Whether the nearest sentence before that names an outcome of the same column names this one. */
function isLed({ aim, others }: Cell, led: Lead[]): boolean {
  const lead = led.find(({ ids }) => isAny(ids, others));
  return !lead || (lead.isSure && isAny(lead.ids, aim));
}
/** Whether the number of this cell can be said of these names. */
function isSaidOf(cell: Cell, { near, all, read, kinds, beside, idle, labelled, led }: Beside): boolean {
  if (cell.kind === "check" && !isOfChecks(read)) return false;
  if (kinds.length > 0 && cell.kind !== null && cell.kind !== "pair" && !kinds.includes(cell.kind)) return false;
  if (kinds.length === 0 && cell.kind === "indirect" && !ROUTES.test(read)) return false;
  // "Commitment had an effect on trust" is not the effect of trust on commitment, and "trust (B = 0.48) predicted workload" is another one.
  if (isAny(beside.by, cell.target) || isAny(beside.through, cell.outer) || (cell.aim.size > 0 && beside.goal.size > 0 && !isAny(beside.goal, cell.aim))) return false;
  if (cell.ways[0].size > 0 && cell.ways.every((w) => isWithin(w, beside.excluded))) return false;
  // "Leadership (B = 0.18) shows that performance can be predicted", with the effect on another outcome.
  const isNamed = [idle, beside.goal, beside.others].some((names) => isAny(names, cell.aim));
  if (cell.aim.size > 0 && !isNamed && (isAny(labelled, cell.others) || isAny(idle, cell.rivals) || !isLed(cell, led))) return false;
  const told = beside.aside && !cell.isOneOfMany ? undefined : near.find((names) => without(names, cell.target).size > 0);
  if (!told) return !cell.isOneOfMany;
  const own = without(told, cell.target);
  const isApart = cell.apart.some((names) => isSame(names, own));
  if (cell.ways[0].size === 0) return !isApart || new Set(cell.apart.map((names) => [...names].join())).size === 1;
  const way = cell.ways.find((w) => [...own].some((n) => w.has(n)) && isWithin(isApart ? own : without(own, cell.neutral), w));
  if (!way) return false;
  const rest = without(without(way, own), cell.known);
  // "Nurses differed from technicians (p = .006) and from doctors (p = .020)": both are pairs with the nurses.
  const first = [...all].find((n) => cell.apart.some((names) => names.has(n)));
  if (cell.kind === "pair" && !EACH_OTHER.test(read) && first !== undefined && rest.size > 0 && !own.has(first) && !rest.has(first)) return false;
  // "Trust predicted commitment" is not told of the line of trust and workload together.
  const isMore = (cell.kind === "indirect" ? rest : without(way, own)).size > 0;
  return isWithin(rest, all) && (!isMore || !isApart || CHANGING.test(read));
}

/** Finds numbers that stand in a line of something else than the words beside them say. `open`: what the check above could not decide. */
function straysIn(items: AnalysisItem[]): (said: Said, above: Said[], open: string, isWrong: boolean) => Open[] {
  const names = namesIn(items.map((i) => i.result));
  const byValue = new Map<string, Cell[]>();
  for (const c of items.flatMap((i) => cellsOf(i, names))) {
    const at = `${c.value}|${c.ofP}`;
    if (!byValue.has(at)) byValue.set(at, []);
    byValue.get(at)!.push(c);
  }
  const acting = new Set([...byValue.values()].flat().flatMap((c) => (c.aim.size > 0 ? c.ways.flatMap((w) => [...w]) : [])));
  const found = new WeakMap<Read, Cell[]>();
  /** The cells that a number can come from. */
  const cellsWith = (e: Read) => {
    if (!found.has(e)) found.set(e, [...byValue.values()].flatMap((same) => (isIn(e, same[0]) ? same : [])));
    return found.get(e)!;
  };
  const readAll = remembered((read) => {
    const equations = equationsIn(read);
    const bare = bareIn(read, equations);
    const all: Read[] = [...equations, ...bare].sort((a, b) => a.from - b.from);
    const words = readNames(read, all, names);
    return { equations, bare, all, words, ids: new Set(words.mentions.filter((m) => m.strength !== "loose").map((m) => m.id)), labelled: labelledIn(read, words) };
  });
  return (said, above, open, isWrong) => {
    const { read } = said;
    const { equations, bare, all, words, ids } = readAll(read);
    const doubted = new Set<Read>(equations.filter((e) => open.includes(e.text)));
    const asked: Read[] = isWrong ? [...doubted] : all.filter((e) => doubted.has(e) || bare.includes(e));
    if (asked.length === 0) return [];
    const groups = lists(groupsIn(read, all, words), (e, n) => cellsWith(e).some((c) => c.target.has(n) || (c.ways[0].size > 1 && c.ways[0].has(n))), (e, n) => cellsWith(e).some((c) => c.ways.some((w) => w.has(n))));
    const idle = idleIn(said, words, groups, (text) => readAll(text).words);
    const labelled = new Set([...(said.around ?? []), ...(read.includes(":") ? [read.split(":")[0]] : [])].flatMap((text) => [...readAll(text).labelled]));
    const earlier = [...above].reverse().map((s) => ({ ...readAll(s.read), line: s.line, read: s.read }));
    // "Trust predicted commitment. The coefficient of trust was 0.48": the nearest sentence of the same paragraph that says what is acted upon.
    const beforeIt = [...earlier.filter((s) => s.line === said.line), ...(said.around ?? []).map((text) => ({ ...readAll(text), read: text }))];
    const led = [...leadsIn(beforeIt, read, (id) => acting.has(id))].map((lead, i) => (beforeIt[i].labelled.size === 0 && (MEDIATOR.test(beforeIt[i].read) || (beforeIt[i].ids.size > 1 && isItem(said))) ? { ids: new Set<string>(), isSure: true } : lead));
    // "It is 0.025" goes on with what the sentence before speaks of.
    const topic = ids.size > 0 || kindsIn(read).length > 0 ? read : `${earlier.find((s) => s.ids.size > 0)?.read ?? ""} ${read}`;
    return asked
      .filter((e) => {
        const mine = cellsWith(e);
        const isGuideline = (Number.isInteger(Math.round(e.value * 1e6) / 1e5) || (FIT_LIMITS.has(e.value) && FIT.test(read))) && GUIDELINE.test(read.slice(0, e.from));
        // A number that stands in no line comes from a note, such as a usual limit. An invented one is marked where the reply is read.
        if (mine.length === 0) return doubted.has(e) && !isGuideline && !(e.bound && DENIED.test(read));
        if (isGuideline) return false;
        const at = groups.findIndex((g) => g.equations.includes(e));
        // A number without names of its own goes on with those of the number before.
        let from = at;
        while (from >= 0 && groups[from].near.names.size === 0) from--;
        const beside = groups[from < 0 ? at : from].near;
        // A word that may be a variable which no result knows leaves the doubt of the check above.
        const last = earlier.find((s) => s.ids.size > 0 || s.words.strange.length > 0);
        const canBeOthers = mine.some((c) => c.apart.length > 0);
        if (doubted.has(e) && ((beside.unknown && (e.statistic !== "p" || canBeOthers)) || (e.statistic !== "p" && canBeOthers && ids.size === 0 && last?.ids.size === 0))) return true;
        if (doubted.has(e) && ASSUMPTION.test(read) && !mine.some((c) => c.kind === "check")) return true;
        const near = [...groups.slice(0, at + 1).reverse().map((g) => g.near.names), ids, ...earlier.map((s) => s.ids)].filter((n) => n.size > 0);
        // "The VIF was 1.04 for both trust and workload."
        if (near.length > 0 && near[0].size > 1 && [...near[0]].every((n) => mine.some((c) => c.ways.some((w) => w.size === 1 && w.has(n))))) return false;
        return !mine.some((c) => isSaidOf(c, { near, all: new Set([...ids, ...earlier.flatMap((s) => [...s.ids])]), read: topic, kinds: [REST.exec(read.slice(e.to))?.[0] ?? "", groups[at].before, topic].map(kindsIn).find((k) => k.length > 0) ?? [], beside, idle, labelled, led }));
      })
      .map((e) => {
        const owners = new Map(cellsWith(e).filter((c) => c.ways[0].size > 0).map((c) => [[...c.ways[0]].sort().join("|"), c]));
        const [owner] = owners.size === 1 && e.statistic !== "p" ? owners.values() : [];
        return { said: e.text, owner: owner ? [...owner.ways[0]].map(names.nameOf) : [] };
      });
  };
}
