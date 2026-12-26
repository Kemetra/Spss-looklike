import { describe, expect, it } from "vitest";
import { commentsText } from "../i18n/comments";
import type { DataAnalysisResult, ThesisFile, WordComment } from "../types/dataAnalysis";
import { HINTS, hintsFor, merge, numbersFor, readDesk, sourceOf, suggestedFor, tableOf, typedCards, type CommentCard } from "./comments";
import { buildReplies, stateIn } from "./commentsReport";
import type { AnalysisItem } from "./outputs";
import sample from "./testData/sampleResults.json";
import type { CheckedNumber, CheckedTable } from "./thesisCheck";

const byName = (name: string) => (sample as unknown as Record<string, DataAnalysisResult>)[name];
const item = (id: string, name: string): AnalysisItem => ({ kind: "analysis", id, title: null, addedAt: "2026-01-01T00:00:00Z", result: byName(name), aiDraft: null, made: null });
const comment = (text: string, patch: Partial<WordComment> = {}): WordComment => ({ author: "Reader", date: "2026-01-01T10:00:00Z", text, resolved: false, quote: "", passage: "", heading: "", table: null, replies: [], ...patch });
const ids = () => {
  let n = 0;
  return () => `c${++n}`;
};
const none = () => null;
const load = (desk: CommentCard[], comments: WordComment[], id = ids(), source: (c: WordComment) => string | null = none) => merge(desk, { fileName: "a.docx", comments }, source, id);

describe("a file with comments", () => {
  it("makes a card of each, done when it was resolved in Word", () => {
    const { desk, added, known } = load([], [comment("One"), comment("Two", { resolved: true })], ids(), (c) => (c.text === "One" ? "r1" : null));
    expect([added, known]).toEqual([2, 0]);
    expect(desk.map((c) => [c.text, c.state, c.links, c.byNumbers])).toEqual([["One", "todo", ["r1"], "r1"], ["Two", "done", [], null]]);
  });

  it("adds only what is new in the next round and keeps the work", () => {
    const newId = ids();
    const first = load([], [comment("One"), comment("Gone")], newId).desk.map((c): CommentCard => ({ ...c, state: "done", reply: `about ${c.text}`, links: ["mine"] }));
    const reply = { author: "Reader", date: null, text: "Not yet" };
    const next = load(first, [comment("New"), comment("One", { quote: "moved", resolved: false, replies: [reply] })], newId, () => "other");
    expect([next.added, next.known, next.answered]).toEqual([1, 1, 1]);
    expect(next.desk.map((c) => c.text)).toEqual(["One", "Gone", "New"]);
    expect(next.desk[0]).toMatchObject({ state: "done", reply: "about One", links: ["mine"], quote: "moved", answered: true, replies: [reply] });
    expect(next.desk[1].reply).toBe("about Gone");
    // The same file once more brings no news.
    expect(load(next.desk, [comment("One", { replies: [reply] })], newId)).toMatchObject({ added: 0, known: 1, answered: 0 });
  });

  it("tells equal comments apart by their words, then by their order", () => {
    const newId = ids();
    const first = load([], [comment("Source?", { quote: "a" }), comment("Source?", { quote: "b" }), comment("Source?", { quote: "c" })], newId).desk;
    const marked = first.map((c): CommentCard => ({ ...c, reply: c.quote }));
    const next = load(marked, [comment("Source?", { quote: "x" }), comment("Source?", { quote: "c" }), comment("Source?", { quote: "a" })], newId);
    expect([next.added, next.known]).toEqual([0, 3]);
    expect(next.desk.map((c) => [c.reply, c.quote])).toEqual([["a", "a"], ["b", "x"], ["c", "c"]]);
  });

  it("never mixes a typed comment with one from Word", () => {
    const typed = typedCards("One", "Reader", ids());
    expect(load(typed, [comment("One", { date: null })], () => "w").desk).toHaveLength(2);
  });
});

it("reads remarks one to a line, without their numbering but with numbers that belong to them", () => {
  expect(typedCards("1- Add the effect size\n\n٢. لماذا استبعدت 14 شخصًا؟\n• Page 5\n14 people were left out\n3.5 is wrong", " Dr. A ", ids()).map((c) => [c.author, c.text])).toEqual([
    ["Dr. A", "Add the effect size"], ["Dr. A", "لماذا استبعدت 14 شخصًا؟"], ["Dr. A", "Page 5"], ["Dr. A", "14 people were left out"], ["Dr. A", "3.5 is wrong"],
  ]);
});

it("reads saved cards and leaves out what it cannot read", () => {
  const { desk } = load([], [comment("One", { replies: [{ author: "B", date: null, text: "Yes" }] })]);
  expect(readDesk(JSON.parse(JSON.stringify(desk)))).toEqual(desk);
  expect(readDesk([desk[0], desk[0], 5, { id: "x" }, { id: "y", text: "ok", state: "later", links: [1, "a", "a"], replies: "no" }]).map((c) => [c.id, c.state, c.links])).toEqual([["c1", "todo", []], ["y", "todo", ["a"]]]);
  for (const raw of [undefined, null, "x", {}]) expect(readDesk(raw)).toEqual([]);
});

describe("the result behind a table", () => {
  const number = (itemId: string | null, state: CheckedNumber["state"] = "match") => ({ itemId, state }) as CheckedNumber;
  const table = (...numbers: CheckedNumber[]) => ({ rows: [numbers.map((n) => ({ numbers: [n] }))] }) as unknown as CheckedTable;
  it("needs three numbers and more than half", () => {
    expect(sourceOf(table(number("a"), number("a"), number("a", "old"), number("b"), number(null, "unknown")))).toBe("a");
    expect(sourceOf(table(number("a"), number("a")))).toBeNull();
    expect(sourceOf(table(...["a", "a", "a", "b", "b", "b"].map((x) => number(x))))).toBeNull();
    expect(sourceOf(table(...["a", "a", "a"].map((x) => number(x, "differs"))))).toBeNull();
  });
  it("finds the table from a comment in it or on its title only", () => {
    const thesis = { tables: [{ index: 0, before: ["Text", "Table 1. Ages"] }, { index: 2, before: ["جدول 2"] }] } as unknown as ThesisFile;
    expect(tableOf(comment("x", { table: 2 }), thesis)).toBe(1);
    expect(tableOf(comment("x", { passage: "جدول 2" }), thesis)).toBe(1);
    expect(tableOf(comment("x", { passage: "Text" }), thesis)).toBe(-1);
    expect(tableOf(comment("x", { table: 1 }), thesis)).toBe(-1);
  });
});

describe("help for a comment", () => {
  it("points to the page that fits, in both languages", () => {
    const first = (text: string) => hintsFor({ text })[0]?.id ?? null;
    expect(["Add the effect size", "أَضِف حجم الأثر", "أين ثبات المقياس؟", "Report the reliability", "اذكر المرجع", "قارن نتيجتك بالدراسات السابقة", "لماذا استخدمت هذا الاختبار؟", "هل حجم العينة كافٍ؟", "الرقم غير صحيح"].map(first)).toEqual([
      "size", "size", "reliability", "reliability", "references", "earlier", "method", "people", "numbers",
    ]);
    // Words that only contain such a word.
    expect(["أحسنت", "Very good", "الأصدقاء كثيرون", "إثبات الهوية"].map(first)).toEqual([null, null, null, null]);
    for (const locale of ["ar", "en"] as const) expect(Object.keys(commentsText[locale].hints)).toEqual([...HINTS]);
  });

  it("suggests a result by its columns, and gives its numbers", () => {
    const [card] = load([], [comment("Why is this so?", { passage: "The mean satisfaction by gender was compared." })]).desk;
    const items = [item("w", "welch"), item("a", "answer_map")];
    expect(suggestedFor(card, items)[0].id).toBe("w");
    expect(suggestedFor({ ...card, links: ["w"] }, items)).toEqual([]);
    for (const locale of ["ar", "en"] as const) expect(numbersFor(card, items[0], locale).join()).toContain("-0.213");
  });
});

it("writes a table for each person, and says what has no reply", () => {
  const { desk } = load([], [comment("Add\nit", { heading: "Results", quote: "the test" }), comment("Why?", { author: "Other" }), comment("", {})]);
  const [a, ...rest] = desk;
  for (const locale of ["ar", "en"] as const) {
    const t = commentsText[locale];
    const tables = (buildReplies([{ ...a, reply: "Added\nto the table", page: "12", state: "done" }, ...rest], locale).blocks ?? []).flatMap((b) => (b.type === "table" ? [b] : []));
    expect(tables.map((x) => x.title)).toEqual([t.of("Reader"), t.of("Other")]);
    expect(tables[0].rows[0][0]).toBe("1. Add it");
    expect(tables[0].rows[0][1]).toContain(t.pageIn("12"));
    expect(tables[0].rows[0].slice(2)).toEqual(["Added to the table", t.states.done]);
    expect(tables[0].rows[1]).toEqual([`2. ${t.noText}`, "", t.noReply, t.states.todo]);
    // A reply without a state was begun, and is not finished.
    expect(stateIn({ ...desk[1], state: "todo", reply: "Half of it" }, locale)).toBe(t.begun);
  }
});
