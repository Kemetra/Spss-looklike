import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NotHereList } from "../components/NotHere";
import { PlannedMethods } from "../components/PlannedMethods";
import { I18nProvider } from "../i18n";
import { whyAbsent } from "../i18n/notHere";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { NO_CHOICES } from "./analysisChoices";
import { BY_HAND } from "./assistantPlan";
import { CataloguePanel } from "./CataloguePanel";
import { absentFrom, notHereIn, OPENED_FOR, SAME_QUESTION } from "./notHere";
import { askedFor, compareMethods, isAbsent, keysOfChoices, METHOD_IDS, type MethodId, type Named } from "./plannedMethods";
import { tasksOf } from "./register";

const group: DataColumn = { key: "G", name: "Stage", description: null, kind: "text", valid: 90, missing: 0, distinct: 3, strayText: [], strayCells: 0, categorical: true, labelled: false, suspectCodes: [], answers: [], origin: null };
const data: DatasetSummary = { token: "t", fileName: "f.csv", sheet: null, sheets: [], encoding: null, sha256: "x", rows: 90, preview: [], columns: [group] };
const named = (id: MethodId): Named => ({ id, text: "", section: "", off: false });
const state = (id: MethodId, keys: string[]) => compareMethods([named(id)], new Set(keys))[0].state;
const absent = METHOD_IDS.filter(isAbsent);

describe("a method that the app lacks", () => {
  it("has its reason in both languages", () => {
    expect(absent.length).toBeGreaterThan(15);
    for (const id of absent) {
      expect(whyAbsent(id, "en"), id).toMatch(/^[^\u0600-\u06ff]{40,}\.$/);
      expect(whyAbsent(id, "ar"), id).toMatch(/[\u0600-\u06ff].{30,}\.$/);
    }
  });

  it("gets another analysis only where a map or a chapter takes that for the same question too", () => {
    for (const id of absent) {
      const open = SAME_QUESTION[id];
      // Any analysis that the app has, whatever is chosen in it. A plan that names stepwise regression can have one of these three.
      if (!open) expect([id, state(id, ["welch_anova", "mixed_design", "multiple", "nested", "pls", "sem", "logistic", "trend_change"])]).toEqual([id, id === "stepwise" ? "other" : "missing"]);
      else expect([id, state(id, keysOfChoices({ ...NO_CHOICES, group: "G", chosen: ["A", "B", "C"], ...open.set, kind: open.kind }, data))]).not.toEqual([id, "missing"]);
    }
  });

  it("is found in what somebody asks for, also beside a no", () => {
    for (const said of ["اختبار دنكن", "اختبار دنكان", "Duncan's test"]) expect(askedFor(said), said).toEqual(["loose_pairs"]);
    expect(askedFor("أريد مقارنات LSD بعد تحليل التباين الأحادي")).toEqual(["anova", "loose_pairs"]);
    expect(askedFor("If LSD is not there, use Dunnett.")).toEqual(["loose_pairs", "dunnett"]);
    expect(askedFor("Is there a difference between men and women?\nDoes stress go with age?")).toEqual([]);
    expect(absentFrom("Compare the groups with a t-test, then a random forest", "en").map((n) => n.id)).toEqual(["learning"]);
  });
});

describe("a method that only the person can open", () => {
  it("leads to an analysis that is that method and that no plan holds", () => {
    for (const [id, kind] of Object.entries(OPENED_FOR) as [MethodId, (typeof BY_HAND)[number]][]) {
      expect(BY_HAND, id).toContain(kind);
      const forms = tasksOf(kind).length > 0 ? tasksOf(kind) : [""];
      expect(forms.some((task) => state(id, keysOfChoices({ ...NO_CHOICES, kind, task }, data)) === "there"), id).toBe(true);
    }
  });

  it("is never called missing", () => {
    const [pls, ...rest] = notHereIn("Test my model with PLS-SEM", "en");
    expect(rest).toEqual([]);
    expect(pls).toMatchObject({ id: "pls", open: { kind: "pls" } });
    expect(pls.why).toMatch(/^The app has it/);
    // What the assistant itself says counts too, once each, and nothing that is no analysis.
    expect(notHereIn("Test my model with PLS", "en", ["clusters", "pls", "correlation", "x"]).map((n) => n.id)).toEqual(["pls", "clusters"]);
  });
});

describe("the page", () => {
  const show = (page: React.ReactElement, locale: "ar" | "en" = "en") => render(<I18nProvider initialLocale={locale}>{page}</I18nProvider>);

  it("says why, and opens what answers the same question", () => {
    const onOpen = vi.fn();
    show(<NotHereList list={notHereIn("Use Duncan and quantile regression", "en")} onOpen={onOpen} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[1]).queryByRole("button")).toBeNull();
    fireEvent.click(within(items[0]).getByRole("button", { name: /^Open “/ }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "compare_groups", set: { paired: false } });
  });

  it("answers a search for such a method, instead of sending the person to look for another word", () => {
    const onPick = vi.fn();
    show(<CataloguePanel onPick={onPick} />, "ar");
    const type = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
    type("اختبار كوكران");
    expect(screen.getByRole("status")).toHaveTextContent("لا يوجد في البرنامج تحليل بهذا الاسم.");
    fireEvent.click(screen.getByRole("button", { name: /^افتح «/ }));
    expect(onPick).toHaveBeenLastCalledWith("repeated", { ranks: true });
    type("AHP");
    expect(screen.getByText(whyAbsent("weighing", "ar"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^افتح «/ })).toBeNull();
    type("بيرسون");
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("says it beside a map too, where the plan names the method", () => {
    const on = (id: MethodId, ...keys: string[]) => ({ ...compareMethods([{ ...named(id), text: "The plan names it." }], new Set(keys))[0], offered: false, asked: false });
    show(<PlannedMethods methods={[on("quantile"), on("loose_pairs", "welch_anova"), on("pls")]} onTurn={() => {}} />);
    const [quantile, pairs, pls] = screen.getAllByRole("listitem");
    expect(quantile).toHaveTextContent(whyAbsent("quantile", "en"));
    expect(pairs).toHaveTextContent(/keeps to that level\. It is on the page “Analysis”: “Compare groups”/);
    expect(pls).toHaveTextContent("No hypothesis on the map is tested with it.");
  });
});
