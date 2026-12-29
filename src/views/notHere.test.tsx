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
import { absentFrom, CHOSEN_IN, isOpened, notHereIn, OPENED_FOR, SAME_QUESTION, type Opened } from "./notHere";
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

  it("chooses nothing about the people for the person", () => {
    for (const open of [...Object.values(SAME_QUESTION), ...Object.values(CHOSEN_IN)]) expect(Object.keys(open.set ?? {}).filter((name) => !["ranks", "second", "method", "task"].includes(name))).toEqual([]);
  });

  it("is found in what somebody asks for", () => {
    for (const said of ["اختبار دنكن", "اختبار دنكان", "Duncan's test"]) expect(askedFor(said), said).toEqual(["loose_pairs"]);
    expect(askedFor("أريد مقارنات LSD بعد تحليل التباين الأحادي")).toEqual(["anova", "loose_pairs"]);
    expect(askedFor("If LSD is not there, use Dunnett.")).toEqual(["loose_pairs", "dunnett"]);
    expect(askedFor("Is there a difference between men and women?\nDoes stress go with age?")).toEqual([]);
    expect(absentFrom("Compare the groups with a t-test, then a random forest", "en").map((n) => n.id)).toEqual(["learning"]);
  });

  it.each([
    "Do not use Duncan's test", "Compare the groups without LSD", "Use Scheffe instead of the Duncan test", "Remove the random forest", "No LSD please", "There is no need for LSD", "Leave out the stepwise regression", "Use neither LSD nor Dunnett", "لا داعي لاختبار دنكان", "Skip the Duncan test", "The stepwise regression should not be used", "Do not use LSD, Duncan's test or Dunnett", "Replace LSD with Tukey",
    "قارن المجموعات بدون اختبار دنكان", "لا تستخدم اختبار دنكان", "لا أريد أن أستخدم اختبار دنكان", "استبدل اختبار دنكان بغيره", "احذف الغابة العشوائية", "ليس اختبار دنكان", "من غير اختبار دنكان", "استخدم توكي وليس اختبار دنكان", "بدون LSD والغابة العشوائية",
  ])("is not answered where somebody does not want it: %s", (said) => expect(absentFrom(said, "en")).toEqual([]));

  it.each([
    ["Do not use LSD, use Dunnett", "dunnett"], ["Not LSD but Dunnett", "dunnett"], ["لا تستخدم LSD، واستخدم اختبار دانيت", "dunnett"], ["لا أريد LSD بل اختبار دانيت", "dunnett"], ["لا تستخدم LSD واستخدم اختبار دانيت", "dunnett"], ["The groups do not differ (Dunnett's test)", "dunnett"], ["لا توجد فروق بين المجموعات في اختبار دانيت", "dunnett"],
    ["Why not LSD", "loose_pairs"], ["Replace Tukey with LSD", "loose_pairs"], ["استبدل توكي باختبار دنكان", "loose_pairs"], ["بدلا من توكي استخدم اختبار LSD", "loose_pairs"], ["There is no LSD in the app", "loose_pairs"], ["لا أعرف كيف أستخدم اختبار دنكان", "loose_pairs"], ["لا بد من اختبار دنكان", "loose_pairs"], ["لا يوجد LSD في البرنامج", "loose_pairs"],
    ["Remove the outliers and run a stepwise regression", "stepwise"], ["احذف القيم المتطرفة ونفذ الانحدار التدريجي", "stepwise"],
    ["The data are not normal so use quantile regression", "quantile"], ["البيانات لا تتبع التوزيع الطبيعي فاستخدم الانحدار الكميني", "quantile"], ["لا أجد الانحدار الكميني في البرنامج", "quantile"],
    ["I do not know how to run a Rasch analysis", "item_response"],
  ])("is answered where the refusal is about something else: %s", (said, id) => expect(absentFrom(said, "en").map((n) => n.id)).toEqual([id]));

  it("is found by its name alone in a search, and there only", () => {
    for (const [typed, id] of [["دنكان", "loose_pairs"], ["Duncan", "loose_pairs"], ["كوكران", "cochran"], ["دانيت", "dunnett"], ["راش", "item_response"], ["IRT", "item_response"], ["تعلم الآلة", "learning"], ["شجرة القرار", "learning"], ["propensity", "matching"], ["جرانجر", "long_series"], ["هوسمان", "panel"]]) {
      expect(absentFrom(typed, "en", true).map((n) => n.id), typed).toEqual([id]);
      expect(absentFrom(typed, "en"), typed).toEqual([]);
    }
  });
});

describe("a method that is a choice in a form", () => {
  it("leads to the form with that choice made, and is that method there", () => {
    for (const [id, open] of Object.entries(CHOSEN_IN) as [MethodId, Opened][]) {
      const chosen = id === "ancova" || id === "wilcoxon" ? ["A", "B"] : ["A", "B", "C"];
      const groups = { ...data, columns: [{ ...group, distinct: id === "mann_whitney" ? 2 : 3 }] };
      const filled = { ...NO_CHOICES, group: "G", chosen, covariates: ["C"], ...open.set, kind: open.kind };
      expect(state(id, keysOfChoices(filled, groups)), id).toBe("there");
      expect(isOpened(open, filled), id).toBe(true);
    }
  });

  it("is found too where no plan is read for it", () => {
    const ids = (text: string) => notHereIn(text, "ar").map((n) => n.id);
    expect([ids("Run a MANCOVA"), ids("تحليل التباين المصاحب المتعدد"), ids("Relate them with Kendall"), ids("معامل كندال")]).toEqual([["mancova"], ["mancova"], ["kendall"], ["kendall"]]);
    for (const other of ["Run a MANOVA", "Kendall's W of the raters", "Without Kendall's tau", "Trust is measured as in Friedman (1962)", "As Kendall (1938) says", "نظرية كندال", "نظرية سبيرمان في الذكاء"]) expect(ids(other), other).toEqual([]);
  });

  it("is not taken for the usual form of the same analysis", () => {
    const [spearman, ...rest] = notHereIn("Relate them with Spearman", "en");
    expect(rest).toEqual([]);
    expect(spearman.why).toMatch(/^The app has it/);
    expect(isOpened(spearman.open!, { ...NO_CHOICES, kind: "correlation" })).toBe(false);
    expect(isOpened(spearman.open!, { ...NO_CHOICES, kind: "correlation", method: "spearman" })).toBe(true);
    expect(isOpened(spearman.open!, { ...NO_CHOICES, kind: "regression", method: "spearman" })).toBe(false);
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
    show(<NotHereList list={notHereIn("Use Duncan's test and quantile regression", "en")} onOpen={onOpen} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[1]).queryByRole("button")).toBeNull();
    fireEvent.click(within(items[0]).getByRole("button", { name: /^Open “/ }));
    expect(onOpen).toHaveBeenCalledWith({ kind: "compare_groups" });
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
