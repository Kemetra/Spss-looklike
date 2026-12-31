import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n";
import type { DataAnalysisResult, DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES, readChoices, readSession, type Choices } from "./analysisChoices";
import { buildReport } from "./analysisReport";
import { limitsOf } from "./chapterCautions";
import { findingsOf } from "./findings";
import { buildMethod } from "./methodReport";
import type { AnalysisItem } from "./outputs";
import { partsOf } from "./references";
import { groupsDoubt } from "./semGroupsReport";
import { asHandedIn } from "./publication";
import { StructurePicker } from "./StructurePicker";
import { inThesisVoice } from "./thesisVoice";
import made from "./testData/pathsBetweenGroups.json";

const { two, three } = structuredClone(made) as unknown as Record<string, DataAnalysisResult>;
const LOCALES = ["en", "ar"] as const;
const clean = (s: string) => s.replace(/[\u200e\u200f]/g, "").replace(/\u00a0/g, " ");
const saidIn = (r: DataAnalysisResult, locale: "ar" | "en" = "en") => clean(buildReport(r, locale).paragraphs.join("\n"));
/** The same result with other numbers in one table, or with a note. */
const withCells = (r: DataAnalysisResult, table: string, row: string, cells: Record<string, number | null>): DataAnalysisResult => ({
  ...r,
  tables: r.tables.map((t) => (t.id !== table ? t : { ...t, rows: t.rows.map((x) => (x.label.key !== row ? x : { ...x, cells: x.cells.map((v, i) => (t.columns[i].key in cells ? cells[t.columns[i].key] : v)) })) })),
});
const withNote = (r: DataAnalysisResult, code: string, key: string, names: string[]): DataAnalysisResult => ({ ...r, notes: [...r.notes, { code, detail: { key, names } }] });
const unlike = withCells(two, "sem_group_changes", "loadings", { cfi_change: -0.04, rmsea_change: 0.03, p: 0.0001 });

describe("whether a relationship differs between groups", () => {
  it("names the relationship that differs with its size in each group, after saying that the comparison is fair", () => {
    const said = saidIn(two);
    expect(said).toContain("The items are tied to their axes alike in the groups");
    expect(said).toContain("This relationship differs between the groups: X → M. It is 0.077 in “City”, 0.708 in “Village” (p < .001).");
    expect(said).not.toContain("differs between the groups: X → Y");
    expect(said.indexOf("tied to their axes alike")).toBeLessThan(said.indexOf("This relationship differs"));
    expect(said).toContain("People with no answer in “place”: 5.");
    expect(saidIn(two, "ar")).toContain("علاقة تختلف بين المجموعات: X ← M");
    expect(groupsDoubt(two)).toBeNull();
  });

  it("does not take no evidence for sameness", () => {
    expect(saidIn(three)).toContain("There is no sufficient evidence that any relationship differs between the groups. This does not prove that they are the same.");
    expect(saidIn(three, "ar")).toContain("وهذا لا يثبت أنها متساوية");
  });

  it.each([
    ["loadings", unlike, /not tied to their axes alike/, /equal loadings are not supported/],
    ["open", withCells(two, "sem_group_changes", "loadings", { cfi_change: -0.04, rmsea_change: 0.001 }), /not clear whether the items are tied/, /not clear whether the loadings are equal/],
    ["misfit", withCells(two, "sem_group_steps", "pattern", { cfi: 0.7 }), /does not fit the groups well enough \(CFI = 0.700\)/, /the model does not fit the groups/],
    ["impossible", withNote(two, "impossible_group", "V10=2", ["Village"]), /The comparison of the groups cannot be relied on yet.*“Village”/, /the solution is impossible/],
  ])("says before the tests, in their title and in the chapter that they are in doubt: %s", (doubt, result, sentence, title) => {
    expect(groupsDoubt(result)).toBe(doubt);
    for (const locale of LOCALES) {
      const report = buildReport(result, locale);
      const table = report.tables.find((t) => t.of?.id === "sem_group_paths")!;
      expect(table.title.length).toBeGreaterThan(buildReport(two, locale).tables.find((t) => t.of?.id === "sem_group_paths")!.title.length);
      expect(report.cautions?.length ?? 0).toBeGreaterThan(buildReport(two, locale).cautions?.length ?? 0);
      expect(limitsOf(result, locale).length).toBeGreaterThan(limitsOf(two, locale).length);
    }
    expect(saidIn(result)).toMatch(sentence);
    expect(buildReport(result, "en").tables.find((t) => t.of?.id === "sem_group_paths")!.title).toMatch(title);
    expect(limitsOf(result, "en").map(clean).join("\n")).toMatch(sentence);
    // Nothing after it says the opposite.
    expect(saidIn(result)).not.toContain("so relationships can be compared");
    expect(saidIn(result, "ar")).not.toContain("فيمكن مقارنة العلاقات");
    expect(/This relationship differs|no sufficient evidence that any/.test(saidIn(result))).toBe(["open", "unchecked"].includes(groupsDoubt(result)!));
    expect(buildReport(result, "en").tables.filter((t) => t.of?.id.startsWith("sem_group_arrows")).every((t) => title.test(t.title))).toBe(true);
  });

  it("names the items and the groups when directions differ between them, and compares nothing", () => {
    const none = { ...two, tables: two.tables.filter((t) => !["sem_group_steps", "sem_group_paths", "sem_group_arrows", "sem_group_changes"].includes(t.id)) };
    const turned = withNote(none, "item_turned_in_group", "L1|V1|V10=1", ["X", "x1", "City"]);
    const ways = withNote(none, "item_two_ways", "L1|V1|V10=1|V10=2", ["X", "x1", "City", "Village"]);
    const axis = withNote(none, "axis_two_ways", "L1|V10=1|V10=2", ["X", "City", "Village"]);
    const all = withNote(withNote(turned, "axis_two_ways", "L2|V10=1|V10=2", ["M", "City", "Village"]), "small_fair_group", "V10=1", ["City"]);
    expect(saidIn(turned)).toContain("and with it in another: “x1” (axis “X”) in “City”.");
    expect(saidIn(turned, "ar")).toContain("«x1» (محور «X») في «City».");
    expect(saidIn(ways)).toContain("“x1” (axis “X”) in “City” and “Village”.");
    expect(saidIn(ways, "ar")).toContain("«x1» (محور «X») في «City» و«Village».");
    expect(saidIn(axis)).toContain("cannot tell which of them changed: axis “X” in “City” and “Village”.");
    expect(saidIn(all).split("Check the wording")).toHaveLength(2);
    expect(saidIn(all)).not.toContain("With small groups, real differences");
    for (const result of [turned, ways, axis, all]) {
      expect(saidIn(result)).toContain("Nothing in your data was changed");
      for (const locale of LOCALES) {
        // As the thesis has it, where each piece between quotation marks is worked on by itself.
        const item = { kind: "analysis", id: "a", at: "2026-12-31T00:00:00Z", result, made: null } as unknown as AnalysisItem;
        expect(JSON.stringify(buildMethod([item], locale))).not.toMatch(/compared between the groups|Jöreskog, 1971/);
        const handed = clean(asHandedIn(buildReport(result, locale)).paragraphs.join("\n") + limitsOf(result, locale).map((l) => inThesisVoice(l, locale)).join("\n"));
        expect(handed).toMatch(locale === "en" ? /impossible numbers\. The model of everybody mixes both directions\.(\n|$)/ : /أرقام غير ممكنة\. ونموذج الجميع يخلط الاتجاهين\.(\n|$)/);
        expect(handed).not.toMatch(/Check the|your|questionnaire|turn its|راجع|ملفك|بياناتك|الاستبيان|فاعكس/);
        const title = buildReport(result, locale).tables.find((t) => t.of?.id === "sem_group_sizes")!.title;
        expect(title).toMatch(/not compared|لم تتم مقارنتها/);
      }
      expect(saidIn(result)).not.toMatch(/are compared after|differs between the groups: |no sufficient evidence that any|so relationships can be compared|undefined/);
      expect(findingsOf(result, "en").filter((f) => f.key.startsWith("group:"))).toEqual([]);
    }
  });

  it("warns beside the tests when a small group cannot show whether an item runs the other way", () => {
    const unclear = withNote(two, "item_unclear_in_group", "L1|V1|V10=1", ["X", "x1", "City"]);
    expect(groupsDoubt(unclear)).toBe("item");
    const said = saidIn(unclear);
    expect(said).toMatch(/seems to differ between groups: “x1” \(axis “X”\) in “City”/);
    expect(said).not.toContain("so relationships can be compared");
    expect(said.indexOf("seems to differ")).toBeLessThan(said.indexOf("This relationship differs"));
    // Where neither group can be blamed, both are named.
    expect(saidIn(withNote(two, "item_unclear_in_group", "L1|V1|V10=1|V10=2", ["X", "x1", "City", "Village"]))).toMatch(/“x1” \(axis “X”\) in “City” and “Village”/);
    for (const locale of LOCALES) expect(buildReport(unclear, locale).tables.find((t) => t.of?.id === "sem_group_paths")!.title).toMatch(/with caution|بحذر/);
  });

  it("gives every trouble its own sentence", () => {
    expect(saidIn(withNote(two, "small_fair_group", "V10=2", ["Village"]))).toContain("Fewer than 100 people in: “Village”");
    expect(saidIn(withNote(two, "group_arrow_unsolved", "L1|L2", ["X", "M"]))).toContain("could not be calculated for: X → M");
    const none = { ...two, tables: two.tables.filter((t) => !["sem_group_paths", "sem_group_arrows", "sem_group_changes"].includes(t.id)) };
    const lost = withNote(none, "groups_unsolved", "pattern", []);
    expect(saidIn(lost)).toContain("The groups could not be compared");
    expect(saidIn(withNote(lost, "group_alone_unsolved", "V10=2", ["Village"]))).toContain("None was found for the model by itself in: “Village”.");
    // Nothing says that they were compared.
    const item = { kind: "analysis", id: "a", at: "2026-12-31T00:00:00Z", result: lost, made: null } as unknown as AnalysisItem;
    expect(JSON.stringify(buildMethod([item], "en"))).not.toContain("compared between the groups");
    expect(buildReport(lost, "en").footnotes.join()).not.toContain("group.equal");
    expect(partsOf(lost).flatMap((p) => p.sources)).not.toContain("joreskogGroups");
  });

  it("shows no code instead of a name, in both languages", () => {
    for (const locale of LOCALES) {
      for (const t of buildReport(two, locale).tables.filter((x) => x.of?.id.startsWith("sem_group_"))) {
        const shown = [t.title, ...t.headers, ...t.rows.map((r) => r[0])].join(" ");
        expect(shown).not.toMatch(/[a-z]+_[a-z]+|V10=|undefined|\bpattern\b/);
      }
    }
  });

  it("is a finding beside the model and never the answer to a hypothesis by itself, and none where the loadings differ", () => {
    const of = (r: DataAnalysisResult) => findingsOf(r, "en").filter((f) => f.key.startsWith("group:"));
    expect(of(two).map((f) => [f.clear, f.main])).toEqual([[true, false], [false, false], [false, false]]);
    expect(of(unlike)).toEqual([]);
    const alone = { ...two, group: null, tables: two.tables.filter((t) => !t.id.startsWith("sem_group_")) };
    const main = (r: DataAnalysisResult) => findingsOf(r, "en").filter((f) => !f.key.startsWith("group:"));
    expect(main(two)).toEqual(main(alone));
  });

  it("stands in the method section and in the sources", () => {
    const item = { kind: "analysis", id: "a", at: "2026-12-31T00:00:00Z", result: two, made: null } as unknown as AnalysisItem;
    for (const locale of LOCALES) {
      const text = JSON.stringify(buildMethod([item], locale));
      expect(text).toContain("Jöreskog, 1971");
      expect(text).toMatch(/Holm|هولم/);
      const one = { ...two, tables: two.tables.map((t) => (t.id === "sem_group_paths" ? { ...t, rows: t.rows.slice(0, 1) } : t)) };
      expect(JSON.stringify(buildMethod([{ ...item, result: one } as AnalysisItem], locale))).not.toMatch(/correction of Holm|بتصحيح هولم/);
    }
    expect(clean(buildReport(two, "en").footnotes.join())).toContain("p (Holm) decides here");
    expect(partsOf(two).flatMap((p) => p.sources)).toContain("joreskogGroups");
    expect(partsOf({ ...two, tables: [] }).flatMap((p) => p.sources)).not.toContain("joreskogGroups");
  });
});

const column = (key: string, distinct: number, answers: string[] = []): DataColumn =>
  ({ key, name: key.toLowerCase(), description: null, kind: answers.length > 0 ? "text" : "numeric", valid: 100, missing: 0, distinct, answers: answers.map((value) => ({ value, label: null, count: 20 })), suspectCodes: [], numericCodes: false, roleUnclear: false, origin: null }) as unknown as DataColumn;
const data = { token: "t", columns: [...["V1", "V2", "V3", "V4"].map((k) => column(k, 5)), column("V5", 2, ["City", "Village"]), column("V6", 3, ["a", "b", "c"]), column("V7", 7, [..."abcdefg"])], rows: 100, multi: [], preparation: { scores: [] } } as unknown as DatasetSummary;
const axis = (name: string, ...items: string[]) => ({ name, items, formative: false });
const model: Choices = { ...NO_CHOICES, kind: "sem", constructs: [axis("A", "V1", "V2"), axis("B", "V3", "V4")], paths: [[0, 1]] };

describe("asking for the comparison", () => {
  it("is a choice of its own, so that a saved model with a group left over from another analysis opens as before", () => {
    expect(readChoices(data, { ...model, modelGroup: "V5" }).request).toMatchObject({ analysis: "sem", group: null });
    expect(readChoices(data, { ...model, semGroup: "V5" }).request).toMatchObject({ analysis: "sem", group: "V5" });
    expect(readChoices(data, { ...model, semGroup: "V6" }).request?.group).toBe("V6");
    expect(readChoices(data, { ...model, semGroup: "V7" }).request?.group).toBeNull();
    expect(readChoices(data, { ...model, kind: "pls", semGroup: "V5" }).request?.group).toBeNull();
    const older: Partial<Choices> = { ...model };
    delete older.semGroup;
    const saved = { v: 1, source: { type: "file", path: "/f.csv" }, fileName: "f.csv", sheet: null, encoding: null, sha256: "s", columns: [], choices: older, showResult: true, autoUpdate: true, savedAt: "2026-01-01T00:00:00Z" };
    expect(readSession(saved)?.choices.semGroup).toBe("");
    expect(readSession({ ...saved, choices: { ...older, semGroup: 3 } })).toBeNull();
  });

  it("sends no group where it cannot be, and says why", () => {
    const show = (more: Partial<Choices>) => {
      const Page = () => {
        const [choices, set] = useState<Choices>({ ...model, semGroup: "V5", ...more });
        return <StructurePicker form={readChoices(data, choices).structure!} choices={choices} change={(patch) => set((old) => ({ ...old, ...patch }))} axes={[]} found={[]} />;
      };
      localStorage.setItem("thesis-studio-locale", "en");
      const { unmount } = render(<I18nProvider><Page /></I18nProvider>);
      return unmount;
    };
    const close = show({});
    const list = screen.getByLabelText<HTMLSelectElement>(/Do the relationships differ between groups/);
    expect(list.value).toBe("V5");
    fireEvent.change(list, { target: { value: "V6" } });
    expect(list.value).toBe("V6");
    close();
    for (const [more, reason] of [
      [{ ordered: true }, /while the answers are taken as an order/],
      [{ everyone: true }, /while everybody who skipped an item is kept/],
    ] as const) {
      expect(readChoices(data, { ...model, semGroup: "V5", ...more }).request?.group).toBeNull();
      const end = show(more);
      expect(screen.getByText(reason)).toBeTruthy();
      expect(screen.getByLabelText<HTMLSelectElement>(/Do the relationships differ between groups/).disabled).toBe(true);
      end();
    }
    show({ paths: [] });
    expect(screen.queryByLabelText(/Do the relationships differ between groups/)).toBeNull();
  });
});
