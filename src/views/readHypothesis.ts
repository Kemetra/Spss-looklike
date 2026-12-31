import type { AnalysisKind, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import type { HypothesisKind } from "./chapter";
import { answeredIn, bare, candidatesOf, isEmptyWord, leadOf, namedIn, shortenedIn, wordsIn, type Candidate, type Word } from "./namesInText";
import { plainText } from "./questionnaire";
import type { StepForm } from "./thesisMap";

/** Reads what a hypothesis asks for from its own words, without an assistant. It proposes only what the words say plainly; the rest is the person's to choose. */

/** Why the app proposes an analysis; the page has the words for it. */
export type Why = "relation" | "groups" | "amount" | "categories" | "effect" | "effectGroups" | "twoAnswers" | "mediator" | "moderator" | "together" | "beforeAfter" | "level" | "held";
export type ReadStep = StepForm & { why: Why };
export interface Reading {
  steps: ReadStep[];
  /** What was understood when it is not enough for a step. It fills the form of the person. */
  guess: StepForm | null;
  /** What the hypothesis speaks of and no column was found for, in its own words. */
  missing: string[];
}

type Cue =
  | "MEDIATE" | "MODERATE" | "INTERACT" | "TOGETHER" | "DIFFER" | "MORE" | "GROUPBY" | "AFFECTED" | "PREDICTING" | "AFFECT" | "RELATE" | "LEVEL" | "BEFORE" | "AFTER"
  | "BETWEEN" | "AND" | "THROUGH" | "ON" | "IN" | "BY" | "OF" | "TO" | "FROM" | "WITH" | "PLACE" | "EACH" | "SKIP";

/** The letters that may be joined to an Arabic word. */
const J = "(?:[وف]?(?:ال|بال|لل|[بلك])?)";
const YT = "[وفس]?[يت]";
/** Words that build the sentence, as they read after `plainText`. An earlier line wins over a later one. */
const CUES: [Cue, string][] = [
  // What says how sure the finding should be, and not what it is about.
  ["SKIP", `(?:${J}(?:ذات|ذو|ذا) )?${J}(?:دلاله|داله|دال|دالا|معنويه|معنوي|معنويا)(?: (?:ال)?(?:احصائيه|احصائيا|احصائي|معنويه))?(?: عند)?(?: مستوي)?(?: ${J}(?:دلاله|معنويه|معنوي))?(?: α| a)?(?: \\d+)*`],
  ["SKIP", `عند مستوي(?: ${J}(?:دلاله|معنويه|معنوي|ثقه))?(?: α)?(?: \\d+)*`],
  ["SKIP", "(?:at )?(?:the |a )?(?:\\d+ )*(?:level of significance|significance level|confidence level)(?: of)?(?: α)?(?: \\d+)*|at (?:the )?(?:α |p )?(?:\\d+ )+(?:level)?|statistically|significant|significantly|significance"],
  // Mediation and moderation.
  ["MEDIATE", `(?:${J}دورا? )?${J}(?:وسيطا?|وسيطه)|${YT}توسطا?|${J}توسط|(?:مت?غير|كمتغير) وسيط|indirect(?:ly)?(?: (?:effects?|affects?|influences?))?|mediat(?:e|es|ed|ing|or|ors|ion)(?: (?:role|effect|variable))?`],
  ["MEDIATE", `(?:${J}(?:اثر|تاثير)ا? )?غير (?:ال)?مباشره?`],
  ["MODERATE", `(?:${J}دورا? |${J}متغيرا? )(?:ال)?معدلا?|${YT}عدل(?: من)?|${J}معدله? ل|moderat(?:es|ed|ing|or|ors|ion)(?: (?:role|effect|variable))?|moderate(?= the)`],
  ["TOGETHER", `${J}تفاعل بينهما|their interaction|(?:the )?interaction between (?:them|the two)`],
  ["INTERACT", `${J}تفاعل(?= بين| كل|ات)|interactions?(?: effects?)?(?= between| of| among)|interacts?(?= with)`],
  // Who is compared, and in what.
  ["GROUPBY", `${J}(?:تبعا|وفقا|طبقا|استنادا|بناء|نظرا|نتيجه|راجعه?|${YT}?(?:عزي|رجع|عود)|باختلاف|بحسب|حسب|بسبب|باعتبار)(?: (?:ل|الي|علي|لاختلاف|باختلاف))*`],
  ["GROUPBY", `في ضوء|لل?متغير(?:ات|ي)?|due to|according to|based on|attribut(?:ed|able) to|depending on|with (?:respect|regard) to|in terms of|as a function of|across`],
  ["RELATE", "the (?:more|higher|greater|better|less|lower|fewer)(?= .* the (?:more|higher|greater|better|less|lower|fewer) )"],
  ["SKIP", `(?<=(?:فسر|explains?) (?:.* )?)(?:نسبه |جزءا? )?(?:من )?${J}(?:تباين|تغير)(?= في)|(?:the )?(?:variance|variation) (?=in)`],
  ["DIFFER", `${J}(?:فروقا?|فرقا?|فوارق|اختلافا?|اختلافات|تباينا?)|${YT}(?:ختلف|ختلفون|تباين)|differences?|differs?|differ|different|vary|varies|varied`],
  ["MORE", "(?:اعلي|اقل|اكبر|اكثر|افضل|اضعف|اقوي)(?= .*من)|(?:higher|lower|greater|less|more|better|worse|stronger|weaker|larger|smaller|fewer)(?= .*than)"],
  // Who acts on what.
  ["AFFECTED", `${YT}تاثر(?:ون)?|متاثره?|(?:is|are|was|were|be|been)(?: \\p{L}+ly)? (?:affected|influenced|predicted|explained|determined|driven|shaped|improved|reduced)|(?:depends?|dependent)(?= (?:up)?on )|${YT}(?:عتمد|توقف)(?= علي )`],
  ["PREDICTING", `${J}تنب(?:ؤ|و|وء|ا)|predicting|prediction`],
  ["AFFECT", `${J}(?:اثرا?|اثار|تاثيرا?|تاثيرات|اسهاما?|مساهمه|فاعليه|فعاليه|انعكاسا?)|${YT}(?:ؤثر|وثر|ؤثرون|ؤثران|سهم|سهمان|ساهم|فسر|ؤدي|ودي|عزز|حسن|زيد|قلل|خفض|رفع|نمي|لعب|تنبا|نبئ|دعم|نعكس|ضعف)|منبئا?|منبئه`],
  // "وضوح الدور" and "صراع الدور" are names.
  ["AFFECT", `[وف]?[بلك]?دورا?|${J}دور(?= الذي)`],
  ["AFFECT", `${YT}(?:قلل|زيد|رفع|حسن|عزز|حد|خفف|خفض) من`],
  ["AFFECT", "effects?|affects?|impacts?|influences?|predicts?|predictors?|determines?|determinants?|improves?|increases?|decreases?|reduces?|enhances?|contributes?|contributions?|leads?|roles?|explains?|drives?|shapes?|promotes?|strengthens?|weakens?|fosters?"],
  ["RELATE", `${J}(?:علاقه|علاقات(?= .*بين)|ارتباطا?|ارتباطيه|مرتبطه?|اقتران|صله)|${YT}رتبطا?|كلما|relationships?|relations?|related|relates?|associat(?:ed|ion|ions|e|es)|correlat(?:ed|ion|ions|e|es)|link(?:ed|s)?|connect(?:ed|ion)`],
  ["BEFORE", `${J}قبلي|pre ?test|pre`],
  ["AFTER", `${J}بعدي|post ?test|post`],
  ["LEVEL", `${J}(?:مستوي|درجه|مدي|واقع)|levels?|extent|degree`],
  // Small words between the names.
  ["SKIP", "من (?=كل )|(?<=كل )من|both|each of|all of"],
  ["THROUGH", "(?:من )?خلال|عبر|عن طريق|بواسطه|(?:في |ب|في ظل )?وجود|في ظل|بمعلوميه|through|via|by means of|in the presence of"],
  ["PLACE", "لدي|لصالح|عند|داخل|من وجهه نظر|من وجهات نظر|في favou?r of|in favou?r of|within|among(?= (?:the )?(?:employees|students|teachers|nurses|customers|patients|workers|participants|respondents))"],
  ["BETWEEN", "[وف]?(?:فيما |ما )?بين|between|among|amongst"],
  ["ON", "[وف]?علي|on|upon"],
  ["IN", "[وف]?في|in"],
  ["TO", "الي|to|towards?"],
  ["FROM", "من|from|than"],
  ["WITH", "مع|with"],
  ["BY", "by|ب"],
  ["OF", "of|ل"],
  ["AND", "و|او|ام|and|or|as well as|along with|بالاضافه الي|كذلك"],
];
/** Words between the names that say nothing here. */
const NOTHING = new Set(
  (
    "يوجد توجد يكون تكون هناك هنالك لا ليس ليست هل ما هو هي ان انه انها كل كلا كلتا من عن قد كما ايضا التي الذي هذا هذه ذلك بشكل بصوره بدرجه احد بعض جميع كبير كبيره واضح واضحه مباشر مباشره مباشرا المباشر المباشره ايجابي ايجابيه ايجابيا ايجابا الايجابي الايجابيه سلبي سلبيه سلبيا سلبا السلبي السلبيه موجب موجبه موجبا الموجبه سالب سالبه سالبا السالبه طرديه طردي طرديا عكسيه عكسي عكسيا قويه قوي قويا ضعيفه كبيرا واضحا ملحوظا معنويا ارتباطيه الارتباطيه سببيه احصائيه احصائيا " +
    "الديموغرافيه الديمغرافيه الشخصيه الاوليه افراد عينه العينه الدراسه البحث المبحوثين المبحوثات استجابات اجابات اراء تقديرات متوسط متوسطات متوسطي رتب درجات المجموعتين المجموعات مجموعتي مجموعات تحسين زياده رفع خفض تخفيض تقليل تعزيز تنميه تطوير الحد بالغ مهم مهما دور يمكن زاد زادت قل قلت ارتفع ارتفعت انخفض انخفضت " +
    "demographic personal the a an there is are was were be been has have had do does not no any will can may would should it that this these those which who whose what whether how their its positive positively negative negatively strong weak direct directly significant effect respondents participants sample study mean means average averages score scores groups group improving reducing increasing enhancing decreasing reduction improvement when so then as than if"
  )
    .split(" ")
    .map(plainText),
);
/** Of these, the ones that begin a name when another word follows: "study pressure", "positive thinking". */
const BEGINS = new Set(["study", "group", "personal", "positive", "negative"]);
const COMPILED = CUES.map(([cue, words]) => [cue, new RegExp(`(?<=^| )(?:${words})(?= |$)`, "gu")] as const);

interface Node {
  place: Candidate | null;
  /** The words that no column has. */
  text: string;
}
/** A sentence as its cues and the places of its columns: "RELATE BETWEEN #0 AND #1". */
interface Sketch {
  said: string;
  nodes: Node[];
}

/** Which words build the sentence. A word that a column has taken is out of it. */
function cuesOf(words: Word[], taken: Set<number>): (Cue | null)[] {
  const cues: (Cue | null)[] = words.map(() => null);
  const parts = words.map((w, i) => (taken.has(i) ? "§" : w.plain));
  const starts: number[] = [];
  let length = 0;
  for (const p of parts) {
    starts.push(length);
    length += p.length + 1;
  }
  const line = parts.join(" ");
  for (const [cue, pattern] of COMPILED)
    for (const m of line.matchAll(pattern)) {
      const span = starts.flatMap((at, i) => (at >= m.index && at < m.index + m[0].length ? [i] : []));
      if (span.some((i) => cues[i] !== null)) continue;
      span.forEach((i, n) => (cues[i] = n === 0 ? cue : "SKIP"));
    }
  return cues;
}

/** Words that begin with "و" themselves. In every other one it is "and": "وجودة النوم". */
const OWN_AND = /^و(?:ظيف|ظائف|عي|عود|قت|قائ|لاء|لاي|لاد|سائل|سيل|سط|سيط|سم|اقع|اجب|اعي|اضح|احد|الد|حد|حيد|زن|زار|زير|ضوح|ضع|جدان|جود$|جه|ثوق|ثائق|ثيق|رش|راث|رق|طن|فاء|فير|فاه|صول|صف|كال|كيل|تير|باء|بائ|د[يو]|شا|هم|هن)/;
const LEADS: Record<string, Cue> = { و: "AND", ف: "AND", ب: "BY", ل: "OF" };
const lead = (letters: string): Cue[] => [...letters].flatMap((l) => LEADS[l] ?? []);

function sketchOf(text: string, candidates: Candidate[]): Sketch {
  const words = wordsIn(text);
  const first = cuesOf(words, new Set());
  // A long name takes its words from the cues; one word such as "الدور" does not.
  const places = namedIn(words, candidates, (i) => first[i] !== null && first[i] !== "LEVEL");
  const taken = new Set<number>();
  const take = (list: typeof places) => list.forEach((p) => Array.from({ length: p.to - p.from + 1 }, (_, i) => taken.add(p.from + i)));
  take(places);
  const cues = cuesOf(words, taken);
  const closed = (i: number) => (cues[i] !== null && !taken.has(i)) || NOTHING.has(words[i].plain);
  const answers = answeredIn(words, candidates, new Set([...taken, ...cues.flatMap((c, i) => (c !== null ? [i] : []))]));
  take(answers);
  const shorter = shortenedIn(words, candidates, closed, taken);
  take(shorter);
  const all = [...places, ...answers, ...shorter];

  const nodes: Node[] = [];
  const said: string[] = [];
  const node = (n: Node) => {
    const same = n.place ? nodes.findIndex((o) => o.place === n.place) : -1;
    said.push(`#${same >= 0 ? same : nodes.push(n) - 1}`);
  };
  let run: number[] = [];
  /** Words of which the first letter is "and". */
  const joinedTo = new Set<number>();
  const close = () => {
    if (run.length > 0) node({ place: null, text: [joinedTo.has(run[0]) ? words[run[0]].raw.slice(1) : bare(words[run[0]]), ...words.slice(run[0] + 1, run.at(-1)! + 1).map((w) => w.raw)].join(" ") });
    run = [];
  };
  for (let i = 0; i < words.length; i++) {
    // What stands after a comma is another name of the list.
    if (run.length > 0 && words[i - 1].ends) {
      close();
      said.push("AND");
    }
    const place = all.find((p) => p.from === i);
    if (place) {
      close();
      said.push(...lead(place.lead));
      node({ place: place.candidate, text: "" });
      i = place.to;
      if (words[i].ends) said.push("AND");
      continue;
    }
    const { plain } = words[i];
    const cue = cues[i];
    if (cue !== null) {
      // "مستوى الدخل" is a name with its first word; "ما مستوى" is a question.
      if (cue !== "SKIP" && cue !== "LEVEL") close();
      if (cue === "LEVEL") {
        close();
        const joined = /^(?:[وف]?[بل])(?!ال)|^[وف](?=ال|مستوي|درجه)/.exec(plain)?.[0] ?? "";
        said.push(...lead(joined.replace("ال", "")), ...(said.length === 0 ? ["LEVEL"] : []));
        if (words[i + 1] && !taken.has(i + 1) && cues[i + 1] === null) run.push(i);
      } else if (cue !== "SKIP") said.push(cue);
      continue;
    }
    if (/^و?كل$/.test(plain)) {
      close();
      if (plain !== "كل") said.push("AND");
      continue;
    }
    // "الإيجابي" says nothing about an effect, but it is a part of "التفكير الإيجابي".
    const next = words[i + 1];
    const begins = BEGINS.has(plain) && next && !words[i].ends && !taken.has(i + 1) && cues[i + 1] === null && !NOTHING.has(next.plain) && !isEmptyWord(next.plain);
    if ((NOTHING.has(plain) && !begins && !(run.length > 0 && plain.startsWith("ال"))) || (isEmptyWord(plain) && run.length === 0)) {
      // "وعدد" and "بعدد" still join what follows.
      const letters = leadOf(words[i], [...words[i].stems].at(-1)!);
      if (letters && isEmptyWord(plain) && !NOTHING.has(plain)) said.push(...lead(letters));
      continue;
    }
    const joined = /^(?:وال|فال)/.test(plain) ? "و" : /^(?:بال|وبال)/.test(plain) ? "ب" : /^(?:لل|ولل)/.test(plain) ? "ل" : "";
    // A name without "ال" may be joined too, and only what stands before it can tell.
    const and = !joined && (run.length > 0 || said.at(-1)?.startsWith("#")) && /^و\p{L}{3}/u.test(plain) && !OWN_AND.test(plain);
    // "يرتبط التحصيل الدراسي بدخل الأسرة": after a word with "ال", one without it begins another name.
    const by = !joined && !and && /^ب\p{L}{3}/u.test(plain) && /RELATE|AFFECTED/.test(said.join(" ")) && !said.some((s) => /^(?:BETWEEN|BY|WITH)$/.test(s)) && (run.length > 0 ? /^[وفبلك]?ال/.test(words[i - 1].plain) : said.at(-1)?.startsWith("#"));
    if (and || by) joinedTo.add(i);
    if (joined || and || by) {
      close();
      said.push(...lead(joined || (and ? "و" : "ب")));
    }
    run.push(i);
  }
  close();
  return { said: tidy(said.join(" "), nodes), nodes };
}

/** Without what stands after "among" or in a place, and without a word that only describes a column beside it. */
function tidy(said: string, nodes: Node[]): string {
  const known = (n: string) => nodes[Number(n)].place !== null;
  let line = said
    .replace(/ AND(?= AND)|^AND | AND(?! (?:(?:OF|BY|BETWEEN) )*#)/g, "")
    .replace(/(AFFECT|RELATE|DIFFER)(?: \1)+/g, "$1")
    // "أثر المتغيرات": who acts, and not who is compared.
    .replace(/AFFECT GROUPBY/g, "AFFECT OF")
    .replace(/PLACE(?: (?:AND|OF|IN|BY))*(?: #(\d+))?(?: (?:AND|IN|OF|BY) #(\d+))*/g, (all, a: string | undefined) => (a !== undefined && known(a) ? all.replace(/^PLACE ?/, "") : ""));
  for (let before = ""; before !== line; ) {
    before = line;
    line = line
      .replace(/#(\d+) #(\d+)/g, (all, a: string, b: string) => (known(a) && !known(b) ? `#${a}` : !known(a) && known(b) ? `#${b}` : all))
      .replace(/ +/g, " ")
      .trim();
  }
  return line;
}

const N = "#\\d+";
const L = `${N}(?: (?:AND )?(?:BETWEEN )?${N})*`;
const LAND = `${N}(?: AND ${N})*`;
const ids = (list: string | undefined) => [...new Set((list?.match(/\d+/g) ?? []).map(Number))];
const firstOf = (said: string, patterns: string[]): string[] | null => {
  for (const p of patterns) {
    const m = new RegExp(p).exec(said);
    if (m) return m.slice(1);
  }
  return null;
};

/** Who acts on what: [the factors, the result]. */
function directed(said: string): [number[], number[]] | null {
  const back = firstOf(said, [`AFFECTED (?:AND )?(${LAND}) (?:BY|THROUGH|FROM|WITH|ON) (?:THROUGH )?(${L})`, `(${LAND}) AFFECTED (?:BY|THROUGH|FROM|ON) (${L})`]);
  if (back) return [ids(back[1]), ids(back[0])];
  const able = firstOf(said, [`(${L}) (?:ON |IN |TO )?(?:AFFECT )?PREDICTING (?:BY |OF |IN )?(${LAND})`]);
  if (able) return [ids(able[0]), ids(able[1])];
  const predicted = firstOf(said, [`PREDICTING (?:BY |OF |IN )?(${LAND}) (?:FROM |THROUGH |BY |WITH )+(${L})`]);
  if (predicted) return [ids(predicted[1]), ids(predicted[0])];
  const on = firstOf(said, [
    `AFFECT (?:OF |BETWEEN )?(${L}) (?:AFFECT )?(?:ON|IN|TO|BY|FROM) (?:AFFECT )?(${LAND})`,
    `(${L}) (?:AFFECT )+(?:ON|IN|TO|OF|BY) (${LAND})`,
    `(${L}) (?:AFFECT )+(${LAND})`,
    `AFFECT (?:OF )?(${N}) (${N})$`,
  ]);
  return on ? [ids(on[0]), ids(on[1])] : null;
}

/** The two ends of a path or of a relationship. */
function ends(said: string): [number[], number[]] | null {
  const between = firstOf(said, [`BETWEEN (${L}) AND (?:BETWEEN )?(${N})(?! AND)`]);
  // "An indirect effect of A on B" says both that there is a path and where it goes.
  return between ? [ids(between[0]), ids(between[1])] : directed(said.includes("AFFECT") ? said : said.replace("MEDIATE", "AFFECT"));
}

const isMeasure = (c: Candidate) => c.score || c.ordered || (c.column.kind === "numeric" && !c.group);
/** Numbers of which each can be counted as a group, such as codes without names. */
const canGroup = (c: Candidate) => !c.score && (c.group || c.column.distinct <= 12);
const FEW_STEPS = 8;

/** Whether the words say what acts on what. "A relationship between A and B" has no direction, whatever the app proposes for it. */
export function saysDirection(data: DatasetSummary, text: string): boolean {
  const { said } = sketchOf(text, candidatesOf(data));
  return /(?:^| )(?:AFFECT|AFFECTED|PREDICTING)(?= |$)/.test(said) && !/(?:^| )(?:RELATE|AFFECT) BETWEEN /.test(said);
}

export function readHypothesis(data: DatasetSummary, text: string, kind: HypothesisKind, candidates = candidatesOf(data)): Reading {
  const { said, nodes } = sketchOf(text, candidates);
  const place = (n: number) => nodes[n].place;
  const known = (list: number[]) => list.flatMap((n) => place(n) ?? []);
  const missing = (list: number[]) => list.filter((n) => place(n) === null).map((n) => nodes[n].text);
  const key = (c: Candidate) => c.column.key;
  const has = (...cues: Cue[]) => cues.some((c) => new RegExp(`(?:^| )${c}(?= |$)`).test(said));
  const all = nodes.map((_, i) => i);
  const step = (analysis: AnalysisKind, why: Why, parts: Partial<Record<"outcome" | "group", Candidate>> & { variables?: Candidate[] }): ReadStep => ({ analysis, why, outcome: parts.outcome ? key(parts.outcome) : "", group: parts.group ? key(parts.group) : "", variables: (parts.variables ?? []).map(key) });
  const read = (steps: ReadStep[], lost: string[] = []): Reading => ({ steps: steps.slice(0, FEW_STEPS), guess: null, missing: lost });
  const partly = ({ why: _, ...guess }: ReadStep, lost: string[]): Reading => ({ steps: [], guess, missing: lost });

  // A path through a third column, or one that changes with it.
  for (const [cue, analysis, why] of [["MEDIATE", "mediation", "mediator"], ["MODERATE", "moderation", "moderator"]] as const) {
    const pair = ends(said);
    // "The effect of A on B is stronger for men": the effect itself is compared.
    const changes = cue === "MODERATE" && has("DIFFER", "MORE") && has("RELATE", "AFFECT") && pair !== null && all.some((n) => place(n) && !pair.flat().includes(n));
    const through = cue === "MEDIATE" && has("THROUGH") && has("AFFECT", "RELATE") && !has("PREDICTING") && nodes.length > 2;
    if (!has(cue) && !changes && !through) continue;
    const third = pair ? all.filter((n) => !pair.flat().includes(n)) : [];
    // What no column has is a third one only when nothing else can be.
    const others = known(third).length > 0 ? known(third) : [];
    const [from, to] = pair ? [known(pair[0]), known(pair[1])] : [[], []];
    const lost = [...(pair ? missing(pair.flat()) : []), ...(others.length === 0 ? missing(third).slice(0, 1) : [])];
    const made = step(analysis, why, { outcome: to[0], group: from[0], variables: analysis === "moderation" ? others.slice(0, 1) : others });
    const whole = pair !== null && from.length === 1 && to.length === 1 && pair[0].length === 1 && others.length > 0 && (analysis === "mediation" || others.length === 1) && [...to, ...(analysis === "mediation" ? others : [])].every(isMeasure);
    return whole ? read([made]) : partly(made, lost);
  }

  if (has("TOGETHER")) {
    const [factors, results] = (directed(said.replace(/(?: AND)? TOGETHER/, "")) ?? [[], []]).map(known);
    const [a, b] = factors;
    const made = step("factorial", "together", { outcome: results[0], group: a, variables: b ? [b] : [] });
    return factors.length === 2 && results.length === 1 && isMeasure(results[0]) && factors.every(canGroup) ? read([made]) : partly(made, missing(all));
  }
  if (has("INTERACT")) {
    const pair = firstOf(said, [`INTERACT (?:BETWEEN |OF )?(${N}) (?:AND |WITH )?(?:BETWEEN )?(${N})`]);
    const two = pair ? pair.flatMap(ids) : [];
    const rest = all.filter((n) => !two.includes(n));
    const [a, b] = known(two);
    const result = known(rest).find(isMeasure);
    const lost = [...missing(two), ...(result ? [] : missing(rest).slice(0, 1))];
    if (!a || !b || !result) return partly(step("factorial", "together", { outcome: result, group: a, variables: b ? [b] : [] }), lost);
    if (canGroup(a) && canGroup(b) && (a.group || b.group)) return read([step("factorial", "together", { outcome: result, group: a, variables: [b] })]);
    const [focal, other] = isMeasure(a) ? [a, b] : [b, a];
    return read([step("moderation", "moderator", { outcome: result, group: focal, variables: [other] })]);
  }

  /** Every result with every grouping column. A column of amounts makes no groups. */
  const compared = (results: Candidate[], groups: Candidate[], why: Why): ReadStep[] =>
    results.flatMap((r) =>
      groups.flatMap((g) => {
        if (g === r) return [];
        if (!canGroup(g)) return isMeasure(r) ? [step("correlation", "amount", { variables: [g, r] })] : [];
        return isMeasure(r) ? [step("compare_groups", why, { outcome: r, group: g })] : [step("association", "categories", { outcome: r, group: g })];
      }),
    );

  if ((has("DIFFER", "MORE") || (has("GROUPBY") && !has("AFFECT", "AFFECTED", "RELATE"))) && nodes.length + Number(has("BEFORE", "AFTER")) > 0) {
    const times = has("BEFORE", "AFTER") ? timesIn(candidates) : null;
    const marked = ids(firstOf(said, [`GROUPBY(?: (?:GROUPBY|BETWEEN|OF|TO|FROM|IN|BY))* (${L})`, `DIFFER.* BY (${L})`])?.[0]);
    const answered = all.filter((n) => place(n)?.group);
    const by = marked.length > 0 ? marked : answered;
    const groups = known(by);
    const rest = all.filter((n) => !by.includes(n) && !groups.includes(place(n)!));
    let results = known(rest).filter((c) => isMeasure(c));
    if (times && has("BEFORE") && has("AFTER") && groups.length === 0) return times.before && times.after ? read([step("repeated", "beforeAfter", { variables: [times.before, times.after] })]) : partly(step("repeated", "beforeAfter", { variables: results }), []);
    if (times && results.length === 0) results = [has("AFTER") ? times.after : times.before].flatMap((c) => c ?? []);
    if (results.length === 0 && groups.length > 0) results = known(rest);
    const lost = [...missing(by), ...(results.length === 0 ? missing(rest).slice(0, 1) : [])];
    if (results.length > 0 && groups.length > 0) return read(compared(results, groups, "groups"), lost);
    // "Differences between A and B" with two scales and no groups is about the same people.
    return partly(step("compare_groups", "groups", { outcome: results[0], group: groups[0] }), lost);
  }

  const effect = has("AFFECT", "AFFECTED", "PREDICTING") && !(has("RELATE") && has("BETWEEN")) ? directed(said) : null;
  if (effect) {
    const [factors, results] = effect.map(known);
    const lost = [...missing(effect[0]), ...missing(effect[1])];
    if (lost.length > 0 || factors.length === 0 || results.length === 0) return partly(step("regression", "effect", { outcome: results[0], variables: factors }), lost);
    // "Freedom of the mother affects quality": a measure that is neither the factor nor the result was not understood.
    const left = known(all).filter((c) => isMeasure(c) && !factors.includes(c) && !results.includes(c));
    if (left.length > 0) return partly(step("regression", "effect", { outcome: results[0], variables: [...left, ...factors.filter(isMeasure)] }), []);
    return read(
      results.flatMap((r): ReadStep[] => {
        const others = factors.filter((f) => f !== r);
        if (isMeasure(r)) return others.length > 0 && others.every((f) => f.group && !f.ordered) ? compared([r], others, "effectGroups") : [step("regression", "effect", { outcome: r, variables: others })];
        if (r.column.distinct === 2) return [step("logistic", "twoAnswers", { outcome: r, variables: others })];
        return compared([r], others.filter((f) => f.group), "categories");
      }),
    );
  }

  if (has("RELATE") || (has("AFFECT") && has("BETWEEN"))) {
    const between = ids(firstOf(said, [`BETWEEN (${L}(?: (?:WITH|AND BETWEEN|AND) ${L})*)`])?.[0]);
    // "related to" and "كلما" have no "between": every column that was found takes part.
    const part = between.length > 1 ? between : all.filter((n) => between.includes(n) || place(n) !== null || nodes.length <= 2);
    const [found, lost] = [known(part), missing(part)];
    const [measures, groups] = [found.filter(isMeasure), found.filter((c) => !isMeasure(c))];
    if (found.length < 2) return partly(step("correlation", "relation", { variables: found }), lost);
    return read(
      [
        ...(measures.length > 1 ? [step("correlation", "relation", { variables: measures })] : []),
        ...compared(measures, groups, "groups"),
        ...(measures.length === 0 ? groups.slice(1).map((g) => step("association", "categories", { outcome: groups[0], group: g })) : []),
      ],
      lost,
    );
  }

  const found = known(all);
  if ((has("LEVEL") || (kind === "question" && nodes.length === 1)) && found.length > 0) {
    const scores = found.filter((c) => c.score);
    return read([scores.length > 0 ? step("item_table", "level", { variables: scores }) : step("descriptives", "level", { variables: found })]);
  }
  return found.length > 0 ? partly(step("correlation", "relation", { variables: found }), []) : { steps: [], guess: null, missing: [] };
}

/** The two columns of one measurement before and after, when the file has one such pair. */
function timesIn(candidates: Candidate[]): { before: Candidate | null; after: Candidate | null } {
  const only = (said: RegExp) => {
    const found = candidates.filter((c) => isMeasure(c) && said.test(` ${plainText(nameOf(c.column))} `));
    return found.length === 1 ? found[0] : null;
  };
  return { before: only(/ (?:ال)?قبلي | قبل | pre ?test | pre | before /), after: only(/ (?:ال)?بعدي | post ?test | post | after /) };
}
const nameOf = (c: DataColumn) => `${c.name} ${c.description ?? ""}`;
