import { describe, expect, it } from "vitest";
import type { CommandForm, CommandOption } from "../types/commands";
import type { DataColumn } from "../types/dataAnalysis";
import type { RLibrary, ScriptResult } from "../types/scripts";
import { DEFAULT_LOOK } from "../look";
import { caseLines, methodLines } from "./methodLines";
import { reportsOf } from "./outputExport";
import { keptScript, readOutputs, usedOf, withUnread, type OutputItem } from "./outputs";
import { NO_METHOD, agrees, caseScript, isPrinted, isScreen, joinScreens, readTable, readUsed, resultStanding, runOf, runsTheSame, screenStanding, usedScreen, versionsHere, versionsIn, type SavedScreen, type TestCase, type TestRun } from "./ownMethod";

const option = (name: string, patch: Partial<CommandOption> = {}): CommandOption => ({ name, kind: "none", usual: "", about: "", choices: [], ...patch });
const form: CommandForm = { id: "only", options: [option("y", { about: "a data matrix" }), option("exact", { kind: "yes_no", usual: "FALSE" })] };
const run: TestRun = { at: "2026-12-28T00:00:00Z", versions: { library: "1.0", r: "4.3.3" }, settings: { y: "columns: amounts" }, numbers: [["statistic / F", "3.82925158417537"], ["p.value", "0.0151890200732746"]] };
const test: TestCase = { table: "A\tB\n5\t4\n1\t3", values: { y: { mode: "columns", columns: ["A", "B"] } }, expected: [{ place: "statistic / F", says: "3.83" }, { place: "p.value", says: ".015" }], ran: run };
const own = { does: "Compares ways", reference: "A book, p. 375", limits: "Fewer than 5 people", test };
const screen: SavedScreen = {
  title: "My method", command: { library: "madeup", name: "f", title: "F" }, forms: [form], formId: "only",
  values: { y: { mode: "columns", columns: ["المدرسة", "البيت"] } }, show: { table: false, result: true, summary: false, plot: false }, own,
};
const with_ = (patch: Partial<TestCase>, of: Partial<SavedScreen> = {}): SavedScreen => ({ ...screen, ...of, own: { ...own, test: { ...test, ...patch } } });
const columns = (names: string[], kind: "numeric" | "text" = "numeric") => names.map((name) => ({ name, kind })) as DataColumn[];
const table = columns(["المدرسة", "البيت"]);
const installed = (version: string): RLibrary[] => [{ name: "base", version: "4.3.3" }, { name: "madeup", version }] as unknown as RLibrary[];
const result = (patch: Partial<ScriptResult> = {}): ScriptResult => ({
  status: "finished", blocks: [{ type: "text", text: "F = 3.83", leftOut: 0 }], shortened: false, files: [], scriptSha256: "s", fileName: "f.csv", sheet: null, fileSha256: "one",
  rVersion: "4.3.3", libraries: ["madeup 1.0"], ranAt: "2026-12-28T00:00:00Z", ...patch,
});
const numbers = { type: "table" as const, headers: ["", "place", "value"], rows: [["1", "p.value", "0.2"]], totalRows: 1, totalColumns: 2 };

describe("the table of an example", () => {
  it("is read as it comes from Excel, a page or a book", () => {
    expect(readTable("A\tB\r\n1\t2.5\r\n٣\t٤٫٥\r\n\r\n")).toMatchObject({ rows: 2, cells: [[1, 3], [2.5, 4.5]] });
    expect(readTable('x,"group"\n1,a\n,b')).toMatchObject({ cells: [[1, null], ["a", "b"]], columns: [{ name: "x", kind: "numeric", missing: 1 }, { name: "group", kind: "text" }] });
    // A comma is a decimal point only where it does not part the cells.
    expect(readTable("x;y\n1,5;NA\n2;7")).toMatchObject({ cells: [[1.5, 2], [null, 7]] });
    expect(readTable("x\n1\n2")).toMatchObject({ rows: 2, cells: [[1, 2]] });
    // The minus sign of books. A line alone is a text.
    expect(readTable("x\ty\n−1\t–\n2\tb")).toMatchObject({ cells: [[-1, 2], ["–", "b"]] });
  });

  it("is refused with the reason", () => {
    expect(["", "x", "a\tb\n1", "a\ta\n1\t2", "a\t\n1\t2", `x\n${"1\n".repeat(501)}`, `x\n${"1".repeat(40_001)}`].map(readTable)).toEqual(["empty", "empty", "uneven", "names", "names", "large", "large"]);
  });

  it("becomes code that holds its names and texts as texts", () => {
    const odd = caseScript(with_({ table: 'a"b\\\tB\nx"); quit("\t1' , values: { y: { mode: "columns", columns: ['a"b\\', "B"] } } }))!;
    expect(odd).toContain('c("x\\"); quit(\\"")');
    expect(odd).toContain('col.names = c("a\\"b\\\\", "B")');
    expect(odd).toContain('madeup::f(as.matrix(data[c("a\\"b\\\\", "B")]))');
  });
});

describe("a printed number", () => {
  it("agrees with R's when that one is rounded to as many decimals", () => {
    const yes: [string, string][] = [["3.83", "3.82925"], [".015", "0.0151890"], ["0.0152", "0.0151890"], ["< .001", "0.00099"], ["<0.05", "0"], ["> .05", "0.2"], ["4", "4.4"], ["-0.50", "-0.4951"], ["٠٫٠١٥", "0.01519"], ["1.2e-5", "0.0000123"], ["0.5", "0.45"], ["2.50", "2.5"], ["−2.34", "-2.341"], ["–2.34", "-2.341"], ["-3482258.63459582", "-3482258.63459582"], ["1234567.891", "1234567.8912"], ["0.000000000012", "1.2e-11"]];
    const no: [string, string][] = [["3.82", "3.82925"], ["3.830", "3.82925"], ["< .001", "0.001"], ["> .05", "0.05"], ["0.50", "-0.5"], ["1.2e-5", "0.0000126"], ["4", "4.51"], ["3.83", ""], ["3.83", "NaN"], ["3.83", "Inf"], ["", "0"], ["abc", "3"],
      // As many digits as a source prints are compared, and a number that a computer cannot hold agrees with nothing.
      ["1234567.891", "1234567.892"], ["1000000001", "1000000002"], ["-3482258.63459582", "-3482258.637"], ["3.830000000000", "3.830000003"], ["1e400", "5"], ["-1e999", "0"], ["1e400", "Inf"]];
    expect(yes.filter(([says, got]) => !agrees(says, got))).toEqual([]);
    expect(no.filter(([says, got]) => agrees(says, got))).toEqual([]);
  });
  it("is told from words", () => {
    expect(["3.83", ".05", "<.001", "< .001", "1e-4", "٣٫٨٣"].every(isPrinted)).toBe(true);
    expect(["", "p", "1,2,3", "3.8.3", "= 3", "3 (4)", "--1", "1e400"].some(isPrinted)).toBe(false);
  });
});

describe("what a test case says", () => {
  const of = (s: SavedScreen, version = "1.0") => screenStanding(s, installed(version), table);

  it("is worked out from the numbers, and never better than they are", () => {
    expect(of(screen)).toMatchObject({ state: "agrees", settings: [], versions: null, numbers: [{ fits: true }, { fits: true }] });
    expect(of(with_({ expected: [...test.expected, { place: "p.value", says: "0.02" }, { place: "p.value", says: "0.03" }] }))).toMatchObject({ state: "differs", numbers: [{ fits: true }, { fits: true }, { fits: true }, { fits: false }] });
    // A place that R no longer gives is a difference, not a number to leave out.
    expect(of(with_({ expected: [{ place: "gone", says: "1" }] }))).toMatchObject({ state: "differs", numbers: [{ got: null, fits: false }] });
    expect(of(with_({ ran: { ...run, numbers: [], error: "no such thing" } }))).toMatchObject({ state: "differs", error: "no such thing" });
    // R can stop without a word.
    expect(of(with_({ ran: { ...run, numbers: [], error: "" }, expected: [] }))).toMatchObject({ state: "differs", error: "" });
    // What cannot be read is said, and nothing agrees while it stands there.
    expect(of(with_({ expected: [...test.expected, { place: "p.value", says: "small" }, { place: "", says: "3" }] }))).toMatchObject({ state: "unclear", unread: ["small", "3"], numbers: [{ fits: true }, { fits: true }] });
    expect(of(with_({ expected: [{ place: "p.value", says: "0.9" }, { place: "p.value", says: "3,83" }] })).state).toBe("differs");
    expect(of(with_({ expected: [] }))).toMatchObject({ state: "unclear", unread: [], hasNumbers: true });
    expect(of(with_({ expected: [{ place: "p.value", says: " " }] })).state).toBe("unclear");
    expect(of(with_({ expected: [], ran: { ...run, numbers: [] } }))).toMatchObject({ state: "unclear", hasNumbers: false });
    expect(of(with_({ ran: null })).state).toBe("waits");
    expect(of(with_({ ran: null, table: "" })).state).toBe("none");
    expect(of({ ...screen, own: { ...own, test: null } }).state).toBe("none");
  });

  it("holds for the versions and the choices that it ran with", () => {
    expect(of(screen, "1.1").versions).toEqual({ was: { library: "1.0", r: "4.3.3" }, now: { library: "1.1", r: "4.3.3" } });
    expect(screenStanding(screen, null, table).versions).toBeNull();
    expect(versionsHere({ library: "gone", name: "f", title: "" }, installed("1"))).toEqual({ library: "", r: "4.3.3" });
    const exact = { ...screen, values: { ...screen.values, exact: { mode: "yes_no" as const, text: "TRUE" } } };
    expect(of(exact).settings).toEqual(["exact"]);
    // Other columns are other data, and columns that are not chosen yet are no other choice.
    expect(of({ ...screen, values: { y: { mode: "columns", columns: ["a", "b", "c"] } } }).settings).toEqual([]);
    expect(of({ ...screen, values: { y: { mode: "columns", columns: ["البيت"] } } }).settings).toEqual([]);
    expect(of({ ...screen, values: { y: { mode: "columns" } } }).settings).toEqual([]);
    expect(of({ ...screen, values: { y: { mode: "code", text: "data[1:3]" } } }).settings).toEqual(["y"]);
  });

  it("holds only when number codes went in the same way", () => {
    const aov: CommandForm = { id: "only", options: [option("formula"), option("data")] };
    const of_ = (outcome: string | undefined, column: string, groups: boolean, together = false): SavedScreen["values"] => ({
      formula: { mode: "formula", outcome, terms: [{ column, groups }, { column: "z", groups }], together }, data: { mode: "data", all: true },
    });
    const one: SavedScreen = { ...screen, forms: [aov], values: of_("score", "class", true), own: { ...own, test: { ...test, table: "y\tg\tz\n1\t1\t1\n2\t2\t2", values: of_("y", "g", true) } } };
    const ran = runOf(one, result({ blocks: [numbers] }))!;
    const done = { ...one, own: { ...own, test: { ...one.own!.test!, ran } } };
    const study = columns(["score", "class", "z"]);
    const names = (values: SavedScreen["values"], of = study) => screenStanding({ ...done, values }, null, of).settings;
    expect(names(of_("score", "class", true))).toEqual([]);
    // The trap: 1, 2, 3 as amounts is a regression, not a comparison of groups.
    expect(names(of_("score", "class", false))).toEqual(["formula"]);
    expect(names(of_("score", "class", true, true))).toEqual(["formula"]);
    expect(names(of_(undefined, "class", true))).toEqual(["formula"]);
    // Words are groups without being told so.
    expect(names(of_("score", "class", false), [...columns(["score"]), ...columns(["class", "z"], "text")])).toEqual([]);
    // Without the file nobody knows, and nothing can run.
    expect(names(of_("score", "class", false), [])).toEqual([]);
    expect(resultStanding(usedScreen({ ...done, values: of_("score", "class", false) }, "F", study)!, result()).settings).toEqual(["formula"]);
  });

  it("is not offered as code while a number in it is none", () => {
    const level: CommandForm = { id: "only", options: [form.options[0], option("level", { kind: "number", usual: "0.95" })] };
    const at = (text: string) => caseScript({ ...screen, forms: [level], values: { ...screen.values, level: { mode: "number", text } } });
    expect(at("0.9")).toContain("level = 0.9");
    expect(at("quit()")).toBeNull();
  });

  it("takes the numbers of the run, and nothing from one that was stopped", () => {
    expect(runOf(screen, result({ blocks: [numbers] }))).toEqual({ at: "2026-12-28T00:00:00Z", versions: { library: "1.0", r: "4.3.3" }, settings: { y: "columns: amounts" }, numbers: [["p.value", "0.2"]] });
    expect(runOf(screen, result({ status: "stopped" }))).toBeNull();
    expect(runOf(screen, result({ status: "error", blocks: [{ type: "error", line: 3, missingLibrary: null, text: "no x\n" }] }))).toMatchObject({ numbers: [], error: "no x" });
    // R finished, and its result has no number: that is no error.
    expect(runOf(screen, result())).toMatchObject({ numbers: [] });
    expect(runOf(screen, result())).not.toHaveProperty("error");
    expect(versionsIn("stats::quade.test", { rVersion: "4.3.3", libraries: ["broom 1.0.5"] })).toEqual({ library: "4.3.3", r: "4.3.3" });
    expect(versionsIn("psych::alpha", { rVersion: "4.3.3", libraries: ["psychotools 0.7", "psych 2.4.1"] }).library).toBe("2.4.1");
  });

  it("is said with a result by the versions of that result", () => {
    const used = usedScreen(screen, "F", table)!;
    expect(used).toMatchObject({ title: "My method", command: "madeup::f", settings: { y: "columns: amounts" } });
    expect(resultStanding(used, result())).toMatchObject({ state: "agrees", versions: null });
    expect(resultStanding(used, result({ libraries: ["madeup 1.2"] })).versions?.now.library).toBe("1.2");
    expect(usedScreen({ ...screen, own: NO_METHOD }, "F", table)).toBeNull();
    expect(usedScreen({ ...screen, own: undefined, title: undefined }, "F", table)).toBeNull();
  });
});

describe("the words beside a result", () => {
  const lines = (s: SavedScreen, patch: Partial<ScriptResult> = {}, locale: "ar" | "en" = "en") => methodLines(usedScreen(s, "F", table)!, result(patch), locale);
  const plain = (all: { text: string }[]) => all.map((l) => l.text.replace(/[\u2066-\u2069]/g, "")).join("\n");

  it("name the method, its source, its limits and the numbers, in both languages", () => {
    expect(plain(lines(screen))).toBe(
      ["A method that the researcher added: My method (madeup::f)", "What it does: Compares ways", "Source: A book, p. 375", "When it does not suit: Fewer than 5 people", "Test case: R gives what the source prints (numbers compared: 2). The app compared the numbers. It did not read the source.", "statistic / F: 3.83 in the source, 3.829252 from R", "p.value: .015 in the source, 0.01518902 from R"].join("\n"),
    );
    expect(lines(screen).some((l) => l.tone)).toBe(false);
    expect(plain(lines(screen, {}, "ar"))).toContain("المصدر: A book, p. 375");
  });

  it("say what failed, what is missing and what changed", () => {
    const failed = lines(with_({ expected: [{ place: "p.value", says: "0.5" }] }), { libraries: ["madeup 1.1"] });
    expect(plain(failed)).toContain("The test case failed: 1 of 1 numbers are not what the source prints.");
    expect(plain(failed)).toContain("The test case ran with madeup 1.0, R 4.3.3, and this result was calculated with madeup 1.1, R 4.3.3, so it does not speak for this result.");
    expect(failed.filter((l) => l.tone).map((l) => l.tone)).toEqual(["bad", "bad", "warn"]);
    expect(plain(lines(with_({ expected: [{ place: "p.value", says: "3,83" }] })))).toContain("cannot say whether it agrees.\nThese could not be compared: 3,83.");
    expect(plain(lines(with_({ expected: [] })))).toContain("Choose a number of the result");
    expect(plain(lines(with_({ expected: [], ran: { ...run, numbers: [] } })))).toContain("R gave no number that can be compared");
    const bare = lines({ ...screen, own: { ...NO_METHOD, does: "x" } });
    expect(bare.filter((l) => l.tone === "warn").map((l) => l.text)).toEqual(["No source was written for this method.", "It has no test case, so nothing shows that this command gives the numbers of its source."]);
    expect(plain(caseLines(screenStanding(with_({ ran: { ...run, numbers: [], error: "no x" } }), null, table), "madeup::f", "screen", "en"))).toMatch(/R stopped with an error.*\nno x$/);
  });

  it("go into every file with the result", () => {
    const item: OutputItem = { id: "1", kind: "script", title: null, addedAt: "x", code: "madeup::f(1)", result: keptScript(result())!, screen: usedScreen(screen, "F", table) };
    const [report] = reportsOf([item], "en", DEFAULT_LOOK);
    expect(report.title).toBe("R script: My method");
    expect(plain(report.paragraphs.map((text) => ({ text })))).toContain("Source: A book, p. 375");
    // A later version may write it differently: the result is still shown, as a script.
    const later = { ...item, screen: { title: "My method", v: 2 } };
    expect(usedOf(later)).toBeNull();
    expect(reportsOf([later], "en", DEFAULT_LOOK)[0].title).toBe("R script: madeup::f(1)");
    expect(readOutputs({ items: [later], work: null })?.items).toEqual([later]);
  });
});

describe("a screen that was saved", () => {
  it("is known by what it would run, not by what was written about it", () => {
    expect(runsTheSame(screen, { ...screen, title: "Other", own: { ...own, does: "", test: { ...test, ran: null, expected: [] } } })).toBe(true);
    expect(runsTheSame(screen, { ...screen, values: { y: { mode: "code", text: "system('x')" } } })).toBe(false);
    expect(runsTheSame(screen, with_({ values: { y: { mode: "code", text: "system('x')" } } }))).toBe(false);
    expect(runsTheSame(screen, { ...screen, command: { ...screen.command, name: "g" } })).toBe(false);
    expect(runsTheSame(screen, { ...screen, forms: [{ ...form, options: [option("y", { about: "a data frame" })] }] })).toBe(false);
  });

  it("is refused when a part of it is not what it should be", () => {
    expect(isScreen(JSON.parse(JSON.stringify(screen)))).toBe(true);
    expect(isScreen({ ...screen, own: undefined })).toBe(true);
    const wrong: unknown[] = [
      null, [], {}, { ...screen, title: "" }, { ...screen, command: { ...screen.command, library: "x); quit(" } }, { ...screen, command: { ...screen.command, name: 3 } }, { ...screen, formId: "none" },
      { ...screen, forms: [{ id: "only", options: [{ name: "y" }] }] }, { ...screen, values: { y: { mode: "columns", columns: [1] } } }, { ...screen, values: { y: null } }, { ...screen, show: null },
      { ...screen, own: { ...own, does: 1 } }, with_({ table: 3 as unknown as string }), with_({ expected: [{ place: "p.value" }] as never }), with_({ ran: { ...run, numbers: [["a", 1]] as never } }), with_({ ran: { ...run, versions: null as never } }),
      // A mode that a later version knows, and names that every object of JavaScript has.
      { ...screen, values: { y: { mode: "date" } } }, { ...screen, values: { y: { mode: "__proto__" } } }, { ...screen, values: { y: { mode: "yes_no", text: "quit()" } } }, { ...screen, formId: "__proto__", forms: [{ ...form, id: "__proto__" }] },
      { ...screen, forms: [{ ...form, options: [option("__proto__")] }] }, { ...screen, forms: [{ ...form, options: [option("constructor")] }] }, { ...screen, forms: [{ ...form, options: [option("y", { choices: ["__proto__"] })] }] },
      { ...screen, command: { ...screen.command, name: "f\nsystem('echo hi')\n#" } },
    ];
    expect(wrong.filter(isScreen)).toEqual([]);
    expect(readUsed({ title: "x", command: "a::b", settings: {}, own: { ...own, test: { ...test, ran: 5 } } })).toBeNull();
  });

  it("stays in the thesis where this version cannot read it", () => {
    const later = { ...screen, title: "Later", formId: "of a later version" };
    expect(readOutputs({ items: [], screens: [screen, later] })).toMatchObject({ screens: [screen], unread: { screens: [later] } });
    expect(readOutputs({ items: [], screens: { v: 3 } })).toMatchObject({ screens: [], unread: { parts: { screens: { v: 3 } } } });
  });

  it("stays in the automatic draft too, in whatever form a later version keeps it", () => {
    const { unread } = readOutputs({ items: [], screens: { v: 3 } })!;
    expect(withUnread({ items: [], screens: [] }, unread).screens).toEqual({ v: 3 });
    expect(withUnread({ items: [], screens: [screen] }, unread).screens).toEqual([screen]);
  });

  it("has a name of its own in a file that names two alike", () => {
    const two = { ...screen, own: { ...own, reference: "Another book" } };
    expect(readOutputs({ items: [], screens: [screen, two, screen, two] })?.screens.map((s) => s.title)).toEqual(["My method", "My method 2"]);
  });

  it("keeps a name of its own when two lists become one", () => {
    const other = { ...screen, own: { ...own, reference: "Another book" } };
    const later = with_({ ran: null });
    expect(joinScreens([screen], [later]).map((s) => [s.title, s.own!.test!.ran])).toEqual([["My method", null]]);
    expect(joinScreens([screen, { ...screen, title: "My method 2" }], [other]).map((s) => [s.title, s.own!.reference])).toEqual([["My method", "A book, p. 375"], ["My method 2", "A book, p. 375"], ["My method 3", "Another book"]]);
    expect(joinScreens([], [screen])).toEqual([screen]);
  });
});
