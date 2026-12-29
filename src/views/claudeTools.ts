import type { AiWriter } from "../ai";
import { dataAnalysisText, explainError } from "../i18n/dataAnalysis";
import type { ClaudeAnswer } from "../types/ai";
import type { DatasetSummary } from "../types/dataAnalysis";
import { analysesForAi, byHandForAi, columnsForAi, proposedChoices } from "./assistantPlan";
import { notHereIn } from "./notHere";
import type { OutputItem } from "./outputs";
import { resultsForAi } from "./resultsForAi";
import { isStopped } from "./stopping";
import type { NamePair } from "./thesisWords";
import type { Plan, PlanSession } from "./usePlan";

/** What the app answers when an assistant app, such as Claude or ChatGPT, calls one of its tools. The texts are for the assistant, so they are in English. */

const MAX_STEPS = 12;
const MAX_REQUEST = 2000;
const MAX_REASON = 500;

export interface ClaudeContext {
  data: DatasetSummary | null;
  items: OutputItem[];
  locale: "ar" | "en";
  /** What the person calls things in each language. */
  names?: NamePair[];
  plan: Pick<PlanSession, "propose" | "current">;
  /** The name that the assistant app gives itself. */
  client?: string | null;
}

const yes = (value: unknown): ClaudeAnswer => ({ ok: true, text: typeof value === "string" ? value : JSON.stringify(value) });
const no = (text: string): ClaudeAnswer => ({ ok: false, text });
const NO_DATA = "No data file is open. Ask the person to open one in Thesis Studio, under My data.";

const BY_HAND_ABOUT = "Thesis Studio has these too, but propose_analyses cannot hold them. Never say that it lacks one of them: name it, and tell the person to open it in Thesis Studio, under Analysis.";

const field = (from: unknown, name: string): unknown => (typeof from === "object" && from !== null ? (from as Record<string, unknown>)[name] : undefined);
/** The last list that an assistant sent, as it sent it, and the proposal that came of it. */
let sent: { list: string; id: string } | null = null;

/** Why an analysis failed, in the words of the page. What the page adds to them can be an answer of one person, so it stays out. */
function whyFailed(error: unknown): string {
  const [marker, code] = (error instanceof Error ? error.message : String(error)).split("|");
  if (isStopped(error)) return "The person stopped it.";
  if (marker !== "data_error" || !dataAnalysisText.en.errors[code]) return "Thesis Studio shows the reason to the person.";
  const why = explainError(`data_error|${code}`, "en");
  return why.endsWith(":") ? `${why.slice(0, -1)}. Thesis Studio shows the person where.` : why;
}

/** The first signs of a text. A letter outside the first plane of Unicode is two halves here, and one half alone cannot be saved. */
const cut = (text: string, max: number) => [...text].slice(0, max).join("").replace(/\p{Cs}/gu, "\ufffd");
const words = (value: unknown, max: number) => (typeof value === "string" ? cut(value.trim(), max) : "");

export function answerCall(tool: string, args: unknown, { data, items, locale, names, plan, client }: ClaudeContext): ClaudeAnswer {
  switch (tool) {
    case "list_columns":
      return data ? yes({ columns: columnsForAi(data) }) : no(NO_DATA);
    case "list_analyses":
      return data ? yes({ analyses: analysesForAi(data, dataAnalysisText[locale].kinds), opened_by_the_person: { about: BY_HAND_ABOUT, analyses: byHandForAi(dataAnalysisText[locale].kinds) } }) : no(NO_DATA);
    case "list_results":
      return yes({ results: resultsForAi(items, locale, names).map(({ item, text }) => ({ id: item.id, title: text.title })) });
    case "read_result": {
      const found = resultsForAi(items, locale, names).find(({ item }) => item.id === field(args, "result"));
      return found ? yes(found.text) : no("There is no such result. Use list_results.");
    }
    case "propose_analyses":
      return data ? propose(args, data, locale, plan, client) : no(NO_DATA);
    case "check_proposal":
      return check(field(args, "proposal"), items, locale, names, plan);
    default:
      return no("This version of Thesis Studio does not know that tool. Ask the person to save and install the extension again.");
  }
}

/** What the assistant app calls itself is no proof of who it is, so it is only shown: short, as plain text. */
export function writerOf(client: string | null | undefined): Pick<AiWriter, "service" | "model"> {
  return { service: "assistant_app", model: cut((typeof client === "string" ? client : "").replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim(), 40).trim() };
}

function propose(args: unknown, data: DatasetSummary, locale: "ar" | "en", plan: ClaudeContext["plan"], client?: string | null): ClaudeAnswer {
  const now = plan.current();
  const list = JSON.stringify([field(args, "request"), field(args, "steps")]);
  // The answer to a call can be lost on its way. The same call again gets the proposal that is there, and shows nothing twice.
  if (now && now.state !== "finished" && sent?.id === now.id && sent.list === list) return yes({ proposal: now.id, state: stateOf(now), next: "This list was proposed already, and nothing was added. Use check_proposal." });
  // A list that changes while the person reads it could be approved without being read.
  if (now && now.state !== "finished") return no(now.state === "left" ? "A list of analyses that the person approved did not come to its end. Ask them to go on with it, or to leave the rest, in Thesis Studio first." : "A list of analyses already waits for the person, or is running. Ask them to approve or dismiss it in Thesis Studio first.");
  const given = field(args, "steps");
  if (!Array.isArray(given) || given.length === 0 || given.length > MAX_STEPS) return no(`Give between 1 and ${MAX_STEPS} steps.`);
  const steps = given.map((s) => {
    const variables = field(s, "variables");
    return {
      hypothesis: 0,
      analysis: words(field(s, "analysis"), 100),
      outcome: words(field(s, "outcome"), 100) || null,
      group: words(field(s, "group"), 100) || null,
      variables: Array.isArray(variables) ? variables.filter((v): v is string => typeof v === "string") : [],
      reason: words(field(s, "reason"), MAX_REASON),
    };
  });
  const wrong = steps.flatMap((s, i) => (proposedChoices(data, s) ? [] : [i + 1]));
  if (wrong.length > 0) return no(`Nothing was shown to the person. These steps do not fit the analysis or the columns: ${wrong.join(", ")}. Look at list_analyses and list_columns, and send the whole list again.`);
  const request = words(field(args, "request"), MAX_REQUEST);
  const made = plan.propose({ from: "claude", by: { ...writerOf(client), at: new Date().toISOString() }, request, hypotheses: [], steps, dropped: 0, note: "" });
  sent = made && { list, id: made.id };
  // The person reads the same beside the proposal.
  const named = notHereIn(request, locale).map(({ name, why }) => ({ name, why }));
  return made ? yes({ proposal: made.id, state: "waiting for approval", ...(named.length > 0 && { named_and_not_in_the_proposal: named }), next: "Ask the person to review and approve the analyses in Thesis Studio, under Analysis. Then use check_proposal." }) : no(NO_DATA);
}

const stateOf = ({ state, left }: Plan) =>
  ({ open: "waiting for approval", running: "running", finished: "finished", left: `${left?.stopped ? "stopped by the person" : "interrupted"}: the person can go on with it, or leave the rest, in Thesis Studio, under Analysis` })[state];

function check(id: unknown, items: OutputItem[], locale: "ar" | "en", names: NamePair[] | undefined, plan: ClaudeContext["plan"]): ClaudeAnswer {
  const now = plan.current();
  if (!now || now.id !== id) return no("This proposal is no longer open: the person dismissed it or began something else. Results that it gave are in list_results.");
  const state = stateOf(now);
  const results = resultsForAi(items, locale, names);
  return yes({
    state,
    steps: now.steps.map((s) => ({
      analysis: s.choices.kind,
      state: !s.wanted ? "left out by the person" : s.state === "waiting" ? (now.state === "finished" || now.state === "left" ? "not run" : state) : s.state,
      ...(s.state === "failed" && { why: whyFailed(s.error) }),
      ...(s.itemId && { result: s.itemId, numbers: results.find(({ item }) => item.id === s.itemId)?.text ?? (items.some((i) => i.id === s.itemId) ? "This result has no numbers that Thesis Studio can give here. The person sees it there." : "The person deleted this result.") }),
    })),
  });
}
