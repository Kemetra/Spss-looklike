import { describe, expect, it } from "vitest";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { buildReport } from "./analysisReport";
import { MODEL_DOUBTS, doubtAbout } from "./modelChecks";
import { publication, newChoice } from "./publication";
import sample from "./testData/sampleResults.json";
import { TO_THE_PERSON, inThesisVoice } from "./thesisVoice";

const results = sample as unknown as Record<string, DataAnalysisResult>;
const plain = (texts: string[] = []) => texts.join("\n").replace(/[\u200e\u200f]/g, "");
const noted = (name: string, ...notes: [code: string, key: string, ...names: string[]][]): DataAnalysisResult => ({
  ...results[name],
  notes: [...results[name].notes, ...notes.map(([code, key, ...names]) => ({ code, detail: { key, names } }))],
});
const MODELS = ["regression", "steps", "mediation", "moderation", "logistic", "counts_wide", "ordered", "unordered"];

describe("a doubt about a model", () => {
  it("says what it is about: a factor, a group of it, an interaction or an arrow", () => {
    const about = (key: string, names: string[], arrow: string | null = null) => doubtAbout({ key, names }, arrow);
    expect(about("V2", ["Trust"])).toBe("Trust");
    expect(about("V2|V2=3", ["City", "Other"])).toBe("City: Other");
    expect(about("V2|V3", ["Trust", "Age"])).toBe("Trust × Age");
    expect(about("V2|V3=2", ["Trust", "Women"])).toBe("Trust × Women");
    expect(about("V1|V3", ["Sales", "Trust"], " → ")).toBe("Trust → Sales");
    expect(about("V1|V3|V4", ["Sales", "Trust", "Age"], " → ")).toBe("Trust × Age → Sales");
    expect(about("V1|V5|V5=2", ["Sales", "City", "Other"], " → ")).toBe("City: Other → Sales");
    // A column that is no longer in the file keeps what is known of it.
    expect(about("V9", [])).toBe("V9");
  });

  it("names the arrow of a mediation in the reading direction of the language", () => {
    const result = noted("mediation", ["uneven_arrow", "V1|V3", "Sales", "Trust"], ["one_person_turns", "V1|V3", "Sales", "Trust"]);
    expect(plain(buildReport(result, "en").cautions)).toContain("are not safe: Trust → Sales.");
    expect(plain(buildReport(result, "ar").cautions)).toContain("الإجابة عن: Trust ← Sales.");
  });

  it("says what can be done about it, and removes or repairs nothing", () => {
    const said = (name: string, code: string) => plain(buildReport(noted(name, [code, "V2", "Trust"]), "en").cautions);
    for (const name of MODELS) for (const code of ["one_person_turns", "one_person_pulls"]) {
      expect(said(name, code), name).toContain("report the result with and without this person");
      expect(said(name, code), name).toContain("Do not leave anyone out because the result looks better that way");
    }
    // Only the regression has a page that shows who it is.
    expect(said("regression", "one_person_turns")).toContain("“Can it be trusted?” beside the regression shows who it is.");
    expect(said("logistic", "one_person_turns")).toContain("Look in your file for someone");
    // The turning point needs a quantity as its result.
    expect(said("regression", "bent_relation")).toContain("Turning point");
    for (const name of ["logistic", "counts_wide", "ordered", "unordered"]) expect(said(name, "bent_relation"), name).not.toContain("Turning point");
  });

  it("speaks of the study, and not to the person, in a thesis", () => {
    for (const locale of ["en", "ar"] as const) for (const name of MODELS) for (const code of MODEL_DOUBTS) {
      const doubt = noted(name, [code, "V2|V3", "Trust", "Age"]);
      const before = new Set(buildReport(results[name], locale).paragraphs);
      const added = buildReport(doubt, locale).paragraphs.filter((p) => !before.has(p));
      expect(added, `${name}, ${code}`).toHaveLength(1);
      const voiced = inThesisVoice(added[0], locale);
      expect(voiced, `${name}, ${code}`).not.toMatch(TO_THE_PERSON);
      expect(voiced, `${name}, ${code}`).toContain("Trust");
      expect(voiced, `${name}, ${code}`).not.toMatch(/[،,;؛:]$|\s$/);
    }
  });
});

describe("the checks of a model", () => {
  const notes = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => buildReport(r, locale).footnotes;
  const LOOKED = "Looked for in this model";
  const COULD_NOT = "These data are not enough to look for";
  const NO_CHECK = "This analysis has no check for";

  it("are named, also when they found nothing", () => {
    const all = noted("regression", ["looked_at", "spread"], ["looked_at", "bends"], ["looked_at", "person"]);
    const [said] = notes(all).filter((f) => f.startsWith(LOOKED));
    for (const part of ["errors that are larger for some people", "bent relationships", "one person who decides a number alone", "No warning is no proof"]) expect(said).toContain(part);
    expect(buildReport(all, "en").cautions).toEqual(buildReport(results.regression, "en").cautions);
    expect(notes(all, "ar").filter((f) => f.startsWith("تم البحث في هذا النموذج"))).toHaveLength(1);
  });

  it("are told apart from those that these data do not allow", () => {
    const some = notes(noted("logistic", ["looked_at", "person"], ["not_looked_at", "bends"]));
    expect(some.find((f) => f.startsWith(LOOKED))).not.toContain("bent");
    expect(some.find((f) => f.startsWith(COULD_NOT))).toContain("bent relationships");
  });

  it("are missed aloud where an analysis has none", () => {
    for (const name of ["theories", "cause_map", "missing_answers", "agreement", "turning", "importance", "partial", "waiting_groups", "nested", "ancova", "growth", "pls", "sem"]) {
      const said = notes(results[name]).filter((f) => f.startsWith(NO_CHECK));
      expect(said, name).toHaveLength(1);
      expect(said[0], name).toContain("one person who decides a number alone");
      expect(said[0], name).not.toContain("(");
    }
    // No arrows, so nothing that could bend.
    expect(notes(results.cfa).find((f) => f.startsWith(NO_CHECK))).not.toContain("bent");
    for (const name of ["welch", "descriptives", "correlation", "logistic", "regression", "mediation"]) expect(notes(results[name]).some((f) => f.startsWith(NO_CHECK)), name).toBe(false);
  });

  it("say nothing in a result from before they were made", () => {
    for (const name of MODELS) expect(notes(results[name]).some((f) => f.startsWith(LOOKED) || f.startsWith(COULD_NOT)), name).toBe(false);
  });

  it("go into a file for a reviewer, and talk to nobody there", () => {
    const result = noted("logistic", ["looked_at", "person"], ["not_looked_at", "bends"]);
    for (const locale of ["en", "ar"] as const) {
      const file = publication(buildReport(result, locale), newChoice("review"));
      expect(file.footnotes.length).toBeGreaterThan(0);
      for (const f of [...file.footnotes, ...notes(results.pls, locale)]) expect(inThesisVoice(f, locale)).not.toMatch(TO_THE_PERSON);
    }
  });
});
