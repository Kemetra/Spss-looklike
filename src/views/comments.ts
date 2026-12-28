import type { CommentsFile, ThesisFile, WordComment } from "../types/dataAnalysis";
import { isObject } from "./analysisChoices";
import { findingsFor, findingsOf, fitting, saidWithNumbers } from "./findings";
import type { AnalysisItem, OutputItem } from "./outputs";
import { readReading, type Reading } from "./commentReading";
import type { CheckedTable } from "./thesisCheck";

/** "kept": left as it is, for the reason in the reply. "ask": the person has to ask the supervisor first. */
export const CARD_STATES = ["todo", "ask", "done", "kept"] as const;
export type CardState = (typeof CARD_STATES)[number];
/** Nothing is left to do about these. */
export const CLOSED: CardState[] = ["done", "kept"];

/** One comment of a supervisor, and what was done about it. */
export interface CommentCard {
  id: string;
  /** The Word file it came from; null when the person typed it. */
  file: string | null;
  author: string;
  date: string | null;
  text: string;
  quote: string;
  passage: string;
  heading: string;
  replies: WordComment["replies"];
  /** A later file brought another reply under it. */
  answered: boolean;
  state: CardState;
  reply: string;
  page: string;
  /** Saved results. */
  links: string[];
  /** The one that the app linked by the numbers of the table. */
  byNumbers: string | null;
  /** What the assistant found in it. */
  read?: Reading;
  /** The changes of the study that answered it, and what each brought to the card. */
  answers?: Answer[];
}
/** What the app added to a card after a change of the study, to take it away again on the way back. */
export interface Answer {
  /** The change, as the chapter has it. */
  id: string;
  text: string;
  links: string[];
}
export type Desk = CommentCard[];

const text = (x: unknown) => (typeof x === "string" ? x : "");
const textOrNull = (x: unknown) => (typeof x === "string" ? x : null);
const texts = (x: unknown) => (Array.isArray(x) ? x : []).filter((l): l is string => typeof l === "string");

/** Saved cards. What cannot be read is left out: it must never keep the results of the list from opening. */
export function readDesk(raw: unknown): Desk {
  const ids = new Set<string>();
  return (Array.isArray(raw) ? raw : []).flatMap((c): CommentCard[] => {
    if (!isObject(c) || typeof c.id !== "string" || typeof c.text !== "string" || ids.has(c.id)) return [];
    ids.add(c.id);
    const replies = (Array.isArray(c.replies) ? c.replies : []).filter(isObject).map((r) => ({ author: text(r.author), date: textOrNull(r.date), text: text(r.text) }));
    const links = texts(c.links);
    const read = readReading(c.read);
    const answers = (Array.isArray(c.answers) ? c.answers : []).flatMap((a): Answer[] => (isObject(a) && typeof a.id === "string" ? [{ id: a.id, text: text(a.text), links: texts(a.links) }] : []));
    return [{
      id: c.id, file: textOrNull(c.file), author: text(c.author), date: textOrNull(c.date), text: c.text, quote: text(c.quote), passage: text(c.passage), heading: text(c.heading),
      replies, answered: c.answered === true, state: CARD_STATES.find((s) => s === c.state) ?? "todo", reply: text(c.reply), page: text(c.page), links: [...new Set(links)], byNumbers: textOrNull(c.byNumbers), ...(read && { read }), ...(answers.length > 0 && { answers }),
    }];
  });
}

const LEAST_NUMBERS = 3;
/** The saved result that most of the recognised numbers of a table come from. */
export function sourceOf(table: CheckedTable): string | null {
  const counts = new Map<string, number>();
  let all = 0;
  for (const n of table.rows.flat().flatMap((c) => c.numbers)) {
    if (n.itemId === null || (n.state !== "match" && n.state !== "old")) continue;
    all++;
    counts.set(n.itemId, (counts.get(n.itemId) ?? 0) + 1);
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  return best && best[1] >= LEAST_NUMBERS && best[1] * 2 > all ? best[0] : null;
}

const CAPTION = /^\s*(ال)?جدول|^\s*table\b/i;
/** The place, in the list of tables, of the one that a comment is about: it stands in the table or on its title. */
export function tableOf(comment: WordComment, thesis: ThesisFile): number {
  if (comment.table !== null) return thesis.tables.findIndex((t) => t.index === comment.table);
  if (!CAPTION.test(comment.passage)) return -1;
  const at = thesis.tables.flatMap((t, i) => (t.before.at(-1) === comment.passage ? [i] : []));
  return at.length === 1 ? at[0] : -1;
}

const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const nameOf = (c: Pick<CommentCard, "author" | "date" | "text">) => JSON.stringify([flat(c.author), c.date, flat(c.text)]);

export interface Merged {
  desk: Desk;
  added: number;
  /** Comments that were on the desk already. */
  known: number;
  /** Of those, how many have a new reply in Word. */
  answered: number;
}

/** Adds the comments of a file. Cards that are there already keep everything the person did with them. */
export function merge(desk: Desk, file: Pick<CommentsFile, "fileName" | "comments">, source: (c: WordComment) => string | null, newId: () => string = () => crypto.randomUUID()): Merged {
  const waiting = new Set(desk.filter((c) => c.file !== null));
  const found = new Map<WordComment, CommentCard>();
  // Two short comments of the same minute, such as "Source?", are told apart by the words they mark, then by their order.
  for (const same of [(a: WordComment, b: CommentCard) => flat(a.quote) === flat(b.quote), () => true]) {
    for (const c of file.comments) {
      if (found.has(c)) continue;
      const card = [...waiting].find((w) => nameOf(w) === nameOf(c) && same(c, w));
      if (!card) continue;
      found.set(c, card);
      waiting.delete(card);
    }
  }
  const renewed = new Map<string, CommentCard>();
  const added: CommentCard[] = [];
  let answered = 0;
  for (const c of file.comments) {
    const { quote, passage, heading, replies } = c;
    const card = found.get(c);
    if (card) {
      const more = replies.length > card.replies.length;
      if (more) answered++;
      renewed.set(card.id, { ...card, file: file.fileName, quote, passage, heading, replies, answered: card.answered || more });
      continue;
    }
    const byNumbers = source(c);
    added.push({
      id: newId(), file: file.fileName, author: c.author, date: c.date, text: c.text, quote, passage, heading, replies, answered: false,
      state: c.resolved ? "done" : "todo", reply: "", page: "", links: byNumbers ? [byNumbers] : [], byNumbers,
    });
  }
  return { desk: [...desk.map((c) => renewed.get(c.id) ?? c), ...added], added: added.length, known: found.size, answered };
}

const NUMBERING = /^[\s•*–-]*(?:\(?[\d\u0660-\u0669]+\)?\s*[-–.):،]\s+)?/;
/** Remarks from a meeting, paper or a message, one to a line. */
export const typedCards = (typed: string, author: string, newId: () => string = () => crypto.randomUUID()): CommentCard[] =>
  typed.split("\n").flatMap((line) => {
    const said = line.replace(NUMBERING, "").trim();
    return said ? [{ id: newId(), file: null, author: author.trim(), date: null, text: said, quote: "", passage: "", heading: "", replies: [], answered: false, state: "todo", reply: "", page: "", links: [], byNumbers: null }] : [];
  });

/** Everything that says what a comment is about. */
const about = (c: CommentCard) => [c.text, c.quote, c.passage, c.heading].join(" ");

/** Saved results whose columns the comment, or the text it stands on, mentions. */
export const suggestedFor = (card: CommentCard, items: OutputItem[], count = 2): AnalysisItem[] =>
  card.links.length > 0
    ? []
    : fitting(items.filter((i): i is AnalysisItem => i.kind === "analysis"), about(card), count);

/** The numbers of a result that belong to a comment, one to a line. */
export const numbersFor = (card: CommentCard, item: AnalysisItem, locale: "ar" | "en"): string[] =>
  findingsFor(findingsOf(item.result, locale), about(card)).map((f) => saidWithNumbers(f, locale));

/** Where in the app help may be found. */
export type HintPlace = "data" | "plan" | "papers" | "thesis" | "prior" | "chapter";
export const HINTS = ["size", "assumptions", "reliability", "missing", "people", "references", "earlier", "numbers", "method", "wording"] as const;
export type HintId = (typeof HINTS)[number];
const RULES: Record<HintId, [RegExp, HintPlace]> = {
  size: [/حجم ال[أا]ثر|حجم الت[أا]ثير|effect size|cohen|كوهين|مربع [إا]يتا|\beta\b/i, "data"],
  assumptions: [/اعتدالي|التوزيع الطبيعي|افتراضات|شروط الاختبار|تجانس|التعددية الخطية|الازدواج الخطي|normality|assumption|homogeneity|collinearity|\bvif\b/i, "data"],
  reliability: [/(?<!\p{L})(و?ال|و)?(ثبات|صدق)(?!\p{L})|كرونباخ|[أا]وميغا|reliability|cronbach|omega|validity/iu, "data"],
  missing: [/القيم المفقودة|البيانات المفقودة|الإجابات الناقصة|القيم المتطرفة|القيم الشاذة|missing (data|values|answers)|outlier/i, "data"],
  people: [/حجم العينة|كفاية العينة|عدد العينة|قوة الاختبار|sample size|statistical power|power analysis/i, "plan"],
  references: [/مرجع|مراجع|المصدر|مصدر|توثيق|\bapa\b|reference|citation|\bcite\b|source/i, "papers"],
  earlier: [/دراس(ة|ات) (ال)?سابقة|الدراسات السابقة|قارن.*دراسات|(previous|earlier|prior) (studies|research|work)|literature/i, "prior"],
  numbers: [/(راجع|تحقق من|ت[أا]كد من|صحح) .*([أا]رقام|رقم|الجدول)|الرقم (خط[أا]|غير صحيح)|لا يتطابق|لا تتطابق|(check|verify|correct) .*(number|table|figure)|does(n.t| not) match/i, "thesis"],
  method: [/منهجية|المنهج|لماذا (استخدم|اختر)|سبب اختيار|مبرر|why did you (use|choose)|justify|methodology/i, "papers"],
  wording: [/تفسير|فسر|صياغة النتيجة|معنى النتيجة|قبول الفرض|رفض الفرض|interpret/i, "chapter"],
};
/** Two at most: a comment that touches everything is helped by nothing. */
export const hintsFor = (card: Pick<CommentCard, "text">): { id: HintId; place: HintPlace }[] =>
  HINTS.filter((id) => RULES[id][0].test(card.text.replace(/[\u064b-\u0652\u0640]/g, ""))).slice(0, 2).map((id) => ({ id, place: RULES[id][1] }));
