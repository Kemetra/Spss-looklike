/**
 * What a hypothesis asks of the two people of a pair: whether something is so for one of them, whether a relationship differs
 * between them, or for whom it is the stronger one.
 *
 * An answer to one of these is no answer to another, so the app reads a hypothesis only when it knows every word of it. Any
 * other word leaves it open, and the person points at the test that decides. A list of the words that must not be there, such
 * as "mostly" and "above all", would never end.
 */
const SMALL = "a an the there is are be of in on with within between and to for among by at from that than its own their his her s person any has have no not do does";
const LINKED = "relationship relationships relation relations related relate relates association associations associated correlation correlations correlated correlate correlates link links linked goes go together effect effects affect affects influence influences impact impacts predict predicts explain explains";
const SURE = "statistically significant significantly level levels";
const SIGN = "positive negative positively negatively";
const APART = "differ differs different difference differences vary varies two both people persons roles pair pairs";
const STRONGER = "stronger strongest weaker weakest higher highest lower lowest greater greatest larger largest smaller smallest more most less least mainly mostly especially particularly";

const SMALL_AR = "و ل ب بين مع على علي في من منها منه الى الي عند لدى لدي عن هناك يوجد توجد ذات ذو هو هي هذه هذا نفسه نفسها لا ليس ليست وجود عدم اي";
const LINKED_AR = "علاقة علاقات ارتباط ارتباطية يرتبط ترتبط أثر تأثير يؤثر تؤثر يتنبأ تتنبأ يفسر تفسر";
const SURE_AR = "دلالة مستوى دال دالة إحصائيا إحصائية معنوية معنويا";
const SIGN_AR = "موجب موجبة سالب سالبة طردي طردية عكسي عكسية إيجابي إيجابية إيجابيا سلبي سلبية سلبيا";
const APART_AR = "يختلف تختلف اختلاف مختلفة فرق فروق شخصين طرفين طرفي شخصي زوج أزواج دور دورين صفة صفتين";
const STRONGER_AR = "أقوى أضعف أكبر أصغر أكثر أقل أعلى أدنى أشد خاصة خصوصا غالبا";

const even = (text: string) =>
  text
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
const set = (...lists: string[]) => new Set(lists.flatMap((l) => l.split(" ")).map(even));
const PLAIN = set(SMALL, LINKED, SURE, SMALL_AR, LINKED_AR, SURE_AR);
const SIGNS = set(SIGN, SIGN_AR);
const DIFFERS = set(APART, APART_AR);
const COMPARES = set(STRONGER, STRONGER_AR);

/** Signs such as ">" are words of their own here: "deputy > manager" says who is the stronger one. */
const wordsIn = (text: string) => even(text).match(/[\p{L}\p{M}\p{N}]+|[<>=≠≥≤]/gu) ?? [];
/** An Arabic word may carry "and", "in", "for" and "the" in front. */
const FRONT = [/^/, /^[وف]/, /^[وف]?[بكل]/, /^[وف]?[بك]?ال/, /^[وف]?لل/];
const bare = (word: string) => FRONT.filter((f) => f.test(word)).map((f) => word.replace(f, "")).filter((w) => w !== "");
const isIn = (list: ReadonlySet<string>, word: string) => bare(word).some((w) => list.has(w));
const many = (word: string) => [word, `${word}s`, word.replace(/y$/, "ies")];

export interface PairReading {
  /** null: some word leaves it open. */
  asks: "one" | "differ" | "stronger" | null;
  /** Whether a word of comparison is in it, also where the rest leaves it open. */
  compares: boolean;
  /** The names that stand in the text as a whole. */
  whole: ReadonlySet<string>;
}

/** Where a name stands in a text as a whole, from this word on: the number of its words, or 0. */
const standsAt = (all: string[], at: number, name: string[]) => (name.length > 0 && name.every((w, i) => all[at + i] === w || (i === 0 && all[at] !== undefined && bare(all[at]).includes(w)) || (i === name.length - 1 && many(w).includes(all[at + i]))) ? name.length : 0);

/** `names`: of the columns. `people`: what each of the two is called. */
export function readPairWords(text: string, names: string[], people: [string[], string[]]): PairReading {
  const all = wordsIn(text);
  const known = [...new Set([...names, ...people.flat()])].map((name) => ({ name, words: wordsIn(name) })).sort((a, b) => b.words.length - a.words.length);
  const own = new Set(known.flatMap((k) => k.words).filter((w) => ![PLAIN, SIGNS, DIFFERS, COMPARES].some((list) => list.has(w))).flatMap(many));
  const whole = new Set<string>();
  const rest: string[] = [];
  let unclear = false;
  for (let i = 0; i < all.length; ) {
    const found = known.find((k) => standsAt(all, i, k.words) > 0);
    if (found) {
      whole.add(found.name);
      // A column called "Difference" or "Stronger": the word may be meant as a word.
      if (found.words.length === 1 && [DIFFERS, COMPARES].some((list) => isIn(list, all[i]))) unclear = true;
      i += found.words.length;
      continue;
    }
    if (!bare(all[i]).some((w) => own.has(w)) && !/^\p{N}+$/u.test(all[i])) rest.push(all[i]);
    i += 1;
  }
  const only = (...lists: ReadonlySet<string>[]) => rest.every((w) => lists.some((list) => isIn(list, w)));
  const has = (list: ReadonlySet<string>) => rest.some((w) => isIn(list, w));
  const times = people.map((called) => all.filter((_, i) => called.some((name) => standsAt(all, i, wordsIn(name)) > 0)).length);
  // "…differs, and is significant for the deputy" says more than that the two differ.
  const asks = unclear ? null
    : has(COMPARES) ? (only(PLAIN, SIGNS, DIFFERS, COMPARES) ? "stronger" : null)
    : has(DIFFERS) ? (only(PLAIN, DIFFERS) && times[0] === times[1] ? "differ" : null)
    : only(PLAIN, SIGNS) ? "one" : null;
  return { asks, compares: has(COMPARES), whole };
}
