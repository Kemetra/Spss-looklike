import { describe, expect, it } from "vitest";
import type { CommandForm, CommandOption, RCommand } from "../types/commands";
import { badNumbers, buildScript, fieldCode, guessMode, mainOptions, plainNumber, rName, searchCommands, startingValues, usedColumns, usesData, type FormValues } from "./commandForm";

const option = (name: string, patch: Partial<CommandOption> = {}): CommandOption => ({ name, kind: "none", usual: "", about: "", choices: [], ...patch });
const command = (library: string, name: string, title = ""): RCommand => ({ library, name, title });
const lm: CommandForm = {
  id: "only",
  options: [
    option("formula", { about: "an object of class \"formula\"" }),
    option("data", { about: "an optional data frame" }),
    option("weights", { about: "an optional vector of weights" }),
    option("model", { kind: "yes_no", usual: "TRUE" }),
    option("..."),
  ],
};
const quiet = { table: false, result: true, summary: false, plot: false };
const call = (c: RCommand, form: CommandForm, values: FormValues) =>
  buildScript(c, form, values, quiet, "x")?.split("\n").find((l) => l.startsWith("result <- "))?.slice(10) ?? null;

describe("a command as a form", () => {
  it("writes a formula with Arabic names, group codes and an interaction", () => {
    const values = startingValues(lm);
    expect(call(command("stats", "lm"), lm, values)).toBeNull();
    values.formula = { mode: "formula", outcome: "الرضا العام", terms: [{ column: "النوع", groups: true }, { column: "age", groups: false }] };
    expect(call(command("stats", "lm"), lm, values)).toBe("stats::lm(`الرضا العام` ~ factor(`النوع`) + age, data = data)");
    values.formula = { ...values.formula, together: true };
    values.weights = { mode: "column", columns: ["w"] };
    values["..."] = { mode: "code", text: "tol = 1e-7" };
    expect(call(command("stats", "lm"), lm, values)).toBe("stats::lm(`الرضا العام` ~ factor(`النوع`) * age, data = data, weights = data$w, tol = 1e-7)");
    expect(usesData(values)).toBe(true);
    expect(usesData({ x: { mode: "text", text: "data" } })).toBe(false);
    expect(usedColumns(values)).toEqual(["الرضا العام", "النوع", "age", "w"]);
  });

  it("keeps odd names and texts as names and texts", () => {
    expect(rName("a`; quit()\\")).toBe("`a\\`; quit()\\\\`");
    expect(rName("if")).toBe("`if`");
    expect(rName("2nd")).toBe("`2nd`");
    expect(fieldCode({ mode: "text", text: 'a"); quit("' }, option("main"))).toBe('"a\\"); quit(\\""');
    expect(fieldCode({ mode: "text", text: "f =~ a + b\nc" }, option("model"))).toBe('"f =~ a + b\\nc"');
    expect(fieldCode({ mode: "columns", columns: ['x"y', "z"] }, option("x"))).toBe('data[c("x\\"y", "z")]');
    expect(fieldCode({ mode: "columns", columns: ["a", "b c"] }, option("..."))).toBe("data$a, data$`b c`");
  });

  it("hands over a matrix where the command takes nothing else, and a group as a result", () => {
    expect(fieldCode({ mode: "columns", columns: ["a", "b"] }, option("y", { about: "a data matrix" }))).toBe('as.matrix(data[c("a", "b")])');
    expect(fieldCode({ mode: "columns", columns: ["a", "b"] }, option("x", { about: "a matrix or data frame" }))).toBe('data[c("a", "b")]');
    expect(fieldCode({ mode: "formula", outcome: "passed", outcomeGroups: true, terms: [{ column: "hours", groups: false }] }, option("formula"))).toBe("factor(passed) ~ hours");
  });

  it("leaves out what is as usual", () => {
    const level = option("conf.level", { kind: "number", usual: "0.95" });
    expect(fieldCode({ mode: "number", text: "" }, level)).toBeNull();
    expect(fieldCode({ mode: "number", text: "0.95" }, level)).toBeNull();
    expect(fieldCode({ mode: "number", text: "0.9" }, level)).toBe("0.9");
    const side = option("alternative", { kind: "choice", choices: ["two.sided", "less"] });
    expect(fieldCode({ mode: "choice", text: "two.sided" }, side)).toBeNull();
    expect(fieldCode({ mode: "choice", text: "less" }, side)).toBe('"less"');
    expect(fieldCode({ mode: "yes_no", text: "TRUE" }, option("paired", { kind: "yes_no", usual: "FALSE" }))).toBe("TRUE");
  });

  it("reads Arabic digits and refuses what is not a number", () => {
    expect(plainNumber("٠٫٩٥")).toBe("0.95");
    const form: CommandForm = { id: "only", options: [option("x"), option("mu", { kind: "number", usual: "0" })] };
    expect(badNumbers(form, { mu: { mode: "number", text: "1; quit()" } })).toEqual(["mu"]);
    expect(badNumbers(form, { mu: { mode: "number", text: "-1.5e3" } })).toEqual([]);
  });

  it("guesses each box from R's help", () => {
    const guess = (o: CommandOption, form: CommandForm = { id: "only", options: [o] }) => guessMode(o, form);
    expect(guess(option("x", { about: "a (non-empty) numeric vector of data values." }))).toBe("column");
    expect(guess(option("x", { about: "A data.frame or matrix of data" }))).toBe("columns");
    expect(guess(option("group", { kind: "null", about: "Character. A variable name in the data frame defining the groups" }))).toBe("column_name");
    expect(guess(option("use", { kind: "text", usual: "everything", choices: ["everything", "all.obs"] }))).toBe("choice");
    expect(guess(option("data"), lm)).toBe("data");
    expect(guess(option("y", { about: "response variable" }), { id: "formula", options: [option("y")] })).toBe("formula");
    expect(mainOptions(lm).map((o) => o.name)).toEqual(["formula", "data"]);
  });

  it("finds a command by its name, its title or the app's Arabic name", () => {
    const all = [command("stats", "t.test", "Student's t-Test"), command("stats", "pairwise.t.test", "Pairwise t tests"), command("psych", "alpha", "Find two estimates of reliability"), command("x", "latest", "Latest")];
    const names = { "psych::alpha": "الثبات (ألفا كرونباخ)" };
    const names1 = (q: string) => searchCommands(all, q, names).map((c) => c.name);
    expect(names1("t-test")[0]).toBe("t.test");
    expect(names1("الفا")).toEqual(["alpha"]);
    expect(names1("reliability")).toEqual(["alpha"]);
    expect(names1("psych::alpha")).toEqual(["alpha"]);
    expect(names1("  ")).toEqual([]);
  });
});
