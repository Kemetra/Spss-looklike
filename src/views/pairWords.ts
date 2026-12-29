/**
 * What the words of a hypothesis ask of a pair, once the names of the columns are out of them.
 *
 * Both readings go by the whole text and by short lists of the words that may stand in it. A list of the words that may not,
 * such as "stronger", "mostly" and "above all", would never end. Any other word leads to the difference between the two people,
 * and to the question which of them the hypothesis speaks of.
 */
const SMALL = "a an the there is are be of in on with within between and to for among by at from that it its own their his her s person";
const LINKED = "relationship relationships relation relations related relate relates association associations associated correlation correlations correlated correlate correlates link links linked goes go together effect effects affect affects influence influences impact impacts predict predicts explain explains";
const STATED = "statistically significant significantly level levels positive negative positively negatively";
const APART = "differ differs different difference differences vary varies two both people persons roles pair pairs";

const SMALL_AR = "و بين مع على علي في من الى الي عند لدى لدي عن هناك يوجد توجد ذات ذو هو هي هذه هذا نفسه نفسها";
const LINKED_AR = "علاقة علاقه علاقات ارتباط ارتباطية ارتباطيه يرتبط ترتبط أثر تأثير يؤثر تؤثر يتنبأ تتنبأ يفسر تفسر";
const STATED_AR = "دلالة مستوى دال دالة إحصائيا إحصائية معنوية معنويا موجب موجبة سالب سالبة طردي طردية عكسي عكسية إيجابي إيجابية إيجابيا سلبي سلبية سلبيا";
const APART_AR = "يختلف تختلف اختلاف مختلفة فرق فروق شخصين طرفين طرفي شخصي زوج أزواج دور دورين صفة صفتين";

const even = (word: string) =>
  word
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
const set = (...lists: string[]) => new Set(lists.flatMap((l) => l.split(" ")).map(even));
const ONE = set(SMALL, LINKED, STATED, SMALL_AR, LINKED_AR, STATED_AR);
const DIFFERS = set(APART, APART_AR);

/** The words of a text in which the names of columns stand as "…". An Arabic word may carry "and", "in", "for" and "the" in front. */
const wordsIn = (rest: string) => rest.split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w !== "" && !/^\p{N}+$/u.test(w)).map(even);
const FRONT = [/^/, /^[وف]/, /^[وف]?[بكل]/, /^[وف]?[بك]?ال/, /^[وف]?لل/];
const isIn = (list: ReadonlySet<string>, word: string) => FRONT.some((f) => f.test(word) && list.has(word.replace(f, "")));

/** Whether a text only says that things go together, so that it may be about one of the two people alone. */
export const saysOnlyALink = (rest: string) => wordsIn(rest).every((w) => isIn(ONE, w));

/** Whether a text only says that the two people differ, and not for whom the relationship is the stronger one. */
export function saysOnlyThatTheyDiffer(rest: string): boolean {
  const all = wordsIn(rest);
  return all.some((w) => isIn(DIFFERS, w)) && all.every((w) => isIn(DIFFERS, w) || isIn(ONE, w));
}
