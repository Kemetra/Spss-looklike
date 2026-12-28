import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DraftBy } from "../components/DraftBy";
import { PlanMark } from "../components/PlanMark";
import { I18nProvider } from "../i18n";
import { planRecordText, sayDifference } from "../i18n/planRecord";
import type { OutputItem } from "./outputs";
import type { PlanRecord, Setting } from "./planRecord";
import { PlanRecordPanel } from "./PlanRecordPanel";
import { PlansContext, usePlans } from "./plansNow";
import { AFTER, BEFORE, changed, GROUPS, LATER, LINE, locked, once, ran, real, request, work } from "./testData/plans";

const on = { open: vi.fn(), result: vi.fn(), close: vi.fn() };
const Page = ({ plans, items, old = false }: { plans: PlanRecord[]; items: OutputItem[]; old?: boolean }) => (
  <PlansContext.Provider value={{ ...usePlans(plans, items, null, on.open), ...(old && { old }) }}>
    {items.map((i) => (
      <PlanMark key={i.id} item={i} data={null} />
    ))}
    <PlanRecordPanel items={items} data={null} asked={1} onResult={on.result} onClose={on.close} />
  </PlansContext.Provider>
);
const RELATED = request("correlation", { variables: ["V3", "V4"] });
const ABOUT = request("descriptives", { variables: ["V1"] });

beforeEach(() => Object.values(on).forEach((f) => f.mockReset()));

describe("the page of the plan", () => {
  it.each(["en", "ar"] as const)("has each analysis with its results, and apart what no plan has (%s)", async (locale) => {
    const t = planRecordText[locale];
    const items = [ran(ABOUT, AFTER), ran(GROUPS, AFTER), ran({ ...LINE, robust: true }, AFTER), ran(RELATED, AFTER), ran(GROUPS, BEFORE)].map(real);
    const plan = await locked([ABOUT, GROUPS, LINE]);
    render(<I18nProvider initialLocale={locale}><Page plans={[plan]} items={items} /></I18nProvider>);
    const panel = screen.getByRole("region", { name: t.title });
    expect(within(panel).getByRole("heading", { name: t.title })).toHaveFocus();
    const [described, compared, line] = within(within(panel).getByRole("article")).getAllByRole("listitem").filter((li) => li.parentElement!.className === "pr-analyses");
    // A description is no test, so no word about the plan stands beside it.
    expect(described).toHaveTextContent(t.noTest);
    expect(described).not.toHaveTextContent(t.state.planned);
    expect(compared).toHaveTextContent(t.state.planned);
    expect(line).toHaveTextContent(t.state.changed);
    expect(within(line).getByRole("list")).toHaveTextContent(locale === "en" ? "Robust standard errors (HC3): no in the plan, yes here" : "الأخطاء المعيارية المتينة (HC3): في الخطة لا، وهنا نعم");
    const others = within(panel).getByRole("heading", { name: t.others }).nextElementSibling as HTMLElement;
    expect(within(others).getAllByRole("listitem").map((li) => li.querySelector(".pr-state")!.textContent)).toEqual([t.state.exploratory, t.state.before]);
    fireEvent.click(within(others).getAllByRole("button")[0]);
    expect(on.result).toHaveBeenCalledWith(items[3].id);
    // Beside each result the same is said, and the description has no such line.
    expect(screen.getAllByRole("note").map((n) => n.querySelector("strong")!.textContent)).toEqual([t.state.planned, t.state.changed, t.state.exploratory, t.state.before].map((s) => `${s}.`));
    fireEvent.click(within(screen.getAllByRole("note")[0]).getByRole("button", { name: t.show }));
    expect(on.open).toHaveBeenCalled();
  });

  it.each(["en", "ar"] as const)("does not say of an unplanned test that it was approved when a change calculated it again (%s)", async (locale) => {
    const t = planRecordText[locale];
    const fewer = work({}, { excluded: [{ type: "rows", rows: [4] }] });
    const plans = [await locked([LINE]), await changed([GROUPS, LINE], "2026-12-27T11:00:00.000Z", fewer)];
    const items = [GROUPS, LINE].map((r) => once(real(ran(r, AFTER)), real(ran(r, LATER, fewer))));
    render(<I18nProvider initialLocale={locale}><Page plans={plans} items={items} /></I18nProvider>);
    const [unplanned, planned] = screen.getAllByRole("note");
    expect(unplanned).toHaveTextContent(t.state.exploratory);
    expect(unplanned).toHaveTextContent(locale === "en" ? /You approved a change of the data .+ That did not choose this analysis/ : /اعتمدت تغييرًا في البيانات .+، ولم يكن في ذلك اختيار لهذا التحليل/);
    expect(planned).toHaveTextContent(t.state.changed);
    expect(planned).toHaveTextContent(locale === "en" ? /You approved this change/ : /اعتمدت هذا التغيير/);
  });

  it("says that a question to the assistant is no plan of the thesis, where there is one", async () => {
    const t = planRecordText.en;
    const question = await locked([RELATED], { at: "2026-12-27T08:00:00.000Z", from: "request", request: "Do they go together?", hypotheses: [] });
    const items = [real(ran(RELATED, AFTER))];
    const { unmount } = render(<Page plans={[question]} items={items} />);
    expect(screen.queryByText(t.question)).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent(t.state.planned);
    unmount();
    // A map that was tried on the made-up answers of the app is no plan for this file.
    const tried = await locked([GROUPS], {}, work({ source: { type: "sample", locale: "en" } }));
    const second = render(<Page plans={[question, tried]} items={items} />);
    expect(screen.queryByText(t.question)).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent(t.state.planned);
    second.unmount();
    render(<Page plans={[question, await locked([GROUPS])]} items={items} />);
    const [asked] = screen.getAllByRole("article");
    expect(within(asked).getByText(t.question)).toBeInTheDocument();
    expect(asked).not.toHaveTextContent(t.state.planned);
    expect(screen.getAllByText(t.question)).toHaveLength(1);
    expect(screen.getByRole("note")).toHaveTextContent(t.state.exploratory);
  });

  it("says when the plan is not the text that was locked", async () => {
    const plan = await locked([GROUPS]);
    const { unmount } = render(<Page plans={[plan]} items={[]} />);
    expect(await screen.findByText(planRecordText.en.isSame)).toBeInTheDocument();
    expect(screen.getByText(plan.fingerprint)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    unmount();
    render(<Page plans={[{ ...plan, text: plan.text.replace("compare_groups", "regression") }]} items={[]} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This plan was changed outside the app after it was locked");
    expect(screen.queryByText(planRecordText.en.isSame)).toBeNull();
  });

  it("says beside a result that its plan was changed, and no longer that it is as planned", async () => {
    const plan = await locked([GROUPS]);
    // The text still reads as a plan that has this analysis, with an earlier time.
    const moved = { ...plan, text: plan.text.replace("2026-12-27T10:00", "2026-12-27T09:59") };
    expect(moved.text).not.toBe(plan.text);
    const item = real(ran(GROUPS, AFTER));
    const { unmount } = render(<Page plans={[plan]} items={[item]} />);
    const mark = () => screen.getAllByRole("note")[0];
    expect(mark()).toHaveTextContent(planRecordText.en.state.planned);
    unmount();
    render(<Page plans={[moved]} items={[item]} />);
    await waitFor(() => expect(mark()).toHaveTextContent(`${planRecordText.en.state.broken}. ${planRecordText.en.file.broken}`));
    expect(mark()).not.toHaveTextContent(planRecordText.en.state.planned);
    expect(mark()).not.toHaveTextContent("Approved");
  });

  it("holds no result against a plan that was changed, and does not list one as exploratory on its word", async () => {
    const plan = await locked([GROUPS, LINE]);
    const items = [real(ran(GROUPS, AFTER)), real(ran({ ...LINE, robust: true }, AFTER)), real(ran(RELATED, AFTER))];
    const t = planRecordText.en;
    const { unmount } = render(<Page plans={[plan]} items={items} />);
    expect(screen.getByRole("article")).toHaveTextContent(t.state.planned);
    expect(screen.getByRole("article")).toHaveTextContent(t.state.changed);
    unmount();
    render(<Page plans={[{ ...plan, text: plan.text.replace("2026-12-27T10:00", "2026-12-27T09:59") }]} items={items} />);
    await screen.findByRole("alert");
    const shown = screen.getByRole("article");
    await waitFor(() => expect(shown).not.toHaveTextContent(t.state.planned));
    for (const state of [t.state.changed, "Robust standard errors"]) expect(shown).not.toHaveTextContent(state);
    // The results of its analyses are still there to open, and the third one stands below.
    expect(within(shown).queryByText(t.noResult)).toBeNull();
    const others = screen.getByText(t.others).parentElement!;
    expect(within(others).getAllByRole("listitem")).toHaveLength(1);
    expect(others).toHaveTextContent(t.state.broken);
    expect(others).not.toHaveTextContent(t.state.exploratory);
  });

  it("says it also of a plan that cannot be read any more", async () => {
    const plan = await locked([GROUPS]);
    render(<Page plans={[{ ...plan, text: "{" }]} items={[]} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(planRecordText.en.isOther);
    expect(screen.queryByText(planRecordText.en.unreadable)).toBeNull();
  });

  it("speaks of a plan of an older or a newer version", async () => {
    const plan = await locked([GROUPS]);
    render(<Page plans={[{ ...plan, text: '{"v":9}' }]} items={[real(ran(GROUPS, AFTER))]} old />);
    expect(screen.getByText(planRecordText.en.unreadable)).toBeInTheDocument();
    expect(screen.getByText(planRecordText.en.oldPlan)).toBeInTheDocument();
  });

  it("is not there beside a result of a thesis without a plan", () => {
    render(<Page plans={[]} items={[real(ran(GROUPS, AFTER))]} />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("the words of the plan", () => {
  it("name every setting in both languages, with values where these can be said", () => {
    // The names come from the types; an analysis that has a new choice cannot be built without a name for it.
    const settings: Setting[] = ["method", "robust", "ranks", "matters", "factoring.rotation", "details.level", "details.samples", "details.fillMeans", "rating.task", "more.cut", "further.count"];
    for (const locale of ["en", "ar"] as const)
      for (const setting of settings) {
        const text = sayDifference({ what: "setting", setting, planned: undefined, done: setting === "method" ? "spearman" : setting === "factoring.rotation" ? "promax" : setting === "rating.task" ? "ordered" : ["robust", "ranks", "details.fillMeans"].includes(setting) ? true : 99 }, locale);
        expect(text, setting).toMatch(locale === "en" ? /^[^:]+: .+ in the plan, .+ here$/ : /^[^:]+: في الخطة .+، وهنا .+$/);
        expect(text).not.toMatch(/undefined|null|\[object/);
      }
  });

  it("say who wrote a draft, or that this is not known", () => {
    render(<><DraftBy by={{ service: "claude", model: "claude-opus-5-6", at: AFTER }} /><DraftBy by={undefined} /></>);
    expect(screen.getByText(/^Written by .*claude-opus-5-6.*, 27 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText(planRecordText.en.draft.unknown)).toBeInTheDocument();
  });
});
