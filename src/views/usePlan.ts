import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AiWriter } from "../ai";
import type { AiStep } from "../types/ai";
import type { DatasetSummary } from "../types/dataAnalysis";
import { readChoices, type Choices } from "./analysisChoices";
import { proposedChoices } from "./assistantPlan";
import { NEW_CHAPTER, kindOf, withHypotheses, type Hypothesis } from "./chapter";
import { ENGINE } from "./engineRules";
import { fingerprintOf, type Asked, type Difference, type LockedPlan, type Template } from "./planRecord";
import { isOpenData, isUnfinished, newNames, progressOf, stepsNow, wordsNow, type Progress } from "./planRest";
import { runPlan } from "./runPlan";
import { isStopped } from "./stopping";
import type { TemplatePlan } from "./studyTemplate";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";

export interface PlanStep {
  /** The place of its hypothesis, from 1; 0 for none. */
  hypothesis: number;
  choices: Choices;
  reason: string;
  wanted: boolean;
  state: "waiting" | "running" | "done" | "failed";
  itemId: string | null;
  error: unknown;
  /** The places of all its hypotheses, where it has several. */
  answers?: number[];
  /** How it would differ now from what was approved; null when it does not fit the data any more. */
  differences?: Difference[] | null;
}

/** Analyses that were proposed. None of them runs before the person approves. */
export interface Plan {
  id: string;
  from: Exclude<LockedPlan["from"], "change">;
  /** The assistant that proposed it; null for a map that the app drew. */
  by: AiWriter | null;
  /** The ready plan of the app that it comes from. Its questions can be put in other words until it is approved. */
  template?: Template;
  /** What was asked for, in the person's own words. */
  request: string;
  hypotheses: Pick<Hypothesis, "text" | "kind">[];
  steps: PlanStep[];
  /** Steps that did not fit the form. */
  dropped: number;
  note: string;
  /** Analyses that the assistant says are needed and no step can hold. */
  byHand?: string[];
  /** "left": it was approved before, and did not come to its end. */
  state: "open" | "running" | "finished" | "left";
  left?: Left;
}
/** Why a plan that did not come to its end asks before it goes on. */
export interface Left {
  /** When it was approved. */
  at: string;
  /** The person pressed Stop. */
  stopped: boolean;
  /** The app calculates by other rules now. */
  rules: boolean;
  /** Its text is not the one that was locked. */
  altered: boolean;
  /** For each hypothesis, the other words that the chapter has for it now; null when it is not there any more. */
  words: (string[] | null)[];
}
export type Proposal = Pick<Plan, "from" | "by" | "request" | "hypotheses" | "dropped" | "note" | "byHand"> & { steps: AiStep[] };

export const isLeft = (step: PlanStep) => step.state !== "done";
/** Whether the person has to approve what is left once more. */
export const asksAgain = ({ left, steps }: Plan) => !!left && (left.stopped || left.rules || left.altered || steps.some((s) => isLeft(s) && s.differences?.length !== 0));
/** Whether what is left would be another plan than the one that was approved. */
export const isAnother = ({ left, steps }: Plan) => !!left && (left.altered || steps.some((s) => isLeft(s) && !!s.differences?.length));
/** Whether a step is for the hypothesis at this place, from 1. */
export const isFor = ({ hypothesis, answers = [hypothesis] }: PlanStep, place: number) => answers.includes(place);

/** Why the questions of a ready plan cannot be approved as they stand: one has no words, or two have the same. A question without an analysis does not count. */
export function wordsOpen({ template, hypotheses, steps }: Plan): "empty" | "same" | null {
  if (!template) return null;
  const texts = hypotheses.flatMap(({ text }, n) => (steps.some((s) => s.wanted && isFor(s, n + 1)) ? [text.trim()] : []));
  return texts.includes("") ? "empty" : new Set(texts).size < texts.length ? "same" : null;
}

/** Whether this is a ready plan that nobody has approved yet. */
const isWaiting = (plan: Plan | null): plan is Plan => plan?.template !== undefined && plan.state === "open";
/** What the questions and the steps of a ready plan were written from. */
const asWritten = (data: DatasetSummary | null, { steps }: Plan) =>
  JSON.stringify([
    data?.joined?.roles,
    [...new Set(steps.flatMap(({ choices }) => [choices.outcome, ...choices.chosen]))].map((key) => {
      const column = data?.columns.find((c) => c.key === key);
      return column && [column.name, column.origin?.type === "score" ? column.origin.items : null];
    }),
  ]);

/** The steps at these places that R can be asked, each with its request. */
const asked = (places: number[], steps: PlanStep[], requests: (Asked | null)[]) =>
  places.flatMap((at, n) => {
    const request = requests[n];
    return request ? [{ at, choices: steps[at].choices, request }] : [];
  });

/** What the person approves: the note for Output, and its title. */
interface Approval {
  record: (fingerprint: string) => string;
  title: string;
}

/** Lives in the app, so that a plan survives a look at one of its results. */
export function usePlan(session: ReturnType<typeof useDataAnalysis>, outputs: ReturnType<typeof useOutputs>) {
  const [own, setPlan] = useState<Plan | null>(null);
  const stopping = useRef(false);
  const { data, source, preparation, calledNow } = session;
  const { plans, running, items, shelf, liveId, chapter } = outputs;
  /** A plan whose text is not the one that was locked. */
  const [altered, setAltered] = useState<string | null>(null);
  /** Why analyses of a plan failed before it was stopped. */
  const [failures, setFailures] = useState<{ id: string; at: Map<number, unknown> } | null>(null);

  /** Approved plans that did not come to their end and do not run now, the newest first. */
  const waits = useMemo(() => [...plans].reverse().flatMap((record) => (running.has(record.id) ? [] : (progressOf(record, items) ?? []))), [plans, running, items]);
  const unfinished = useMemo(() => waits.filter(isUnfinished), [waits]);
  // The person ran the very same analysis by hand, or in another plan. It is written down at once, because that result can be calculated again later.
  useEffect(() => {
    for (const of of waits) {
      const { record: { id }, plan: { analyses }, rest, results } = of;
      const words = wordsNow(chapter ?? NEW_CHAPTER, of);
      // The result on the page can still turn into another analysis, until a hypothesis has it. That is one with the words of the plan.
      const isKept = (itemId: string, place: number) => itemId !== liveId || (rest.inChapter && analyses[place].hypotheses.some((n) => words[n]?.length === 0));
      const kept = results.map((itemId, place) => itemId !== null && (rest.steps[place].result !== null || isKept(itemId, place)));
      results.forEach((itemId, place) => {
        if (itemId !== null && kept[place] && rest.steps[place].result === null) outputs.planRan(id, place, itemId, true);
      });
      if (!kept.includes(false)) outputs.endPlan(id, "finished");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the plans, their results and what is on the page decide it.
  }, [waits, liveId, chapter]);
  // A plan of the open data learns the new names of columns, also for the next start.
  useEffect(() => {
    if (!data || !source) return;
    for (const { record: { id }, rest } of unfinished) {
      const names = isOpenData(rest, source, shelf) && newNames(rest, calledNow, data);
      if (names) outputs.planNames(id, names);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the names are for the data that are open.
  }, [unfinished, calledNow, data, source, shelf]);
  /** The one of the open data, as the person would go on with it. */
  const here = useMemo((): { of: Progress; plan: Plan } | null => {
    const open = data && source ? unfinished.filter(({ rest }) => isOpenData(rest, source, shelf)) : [];
    const of = open.find(({ rest }) => !rest.stopped) ?? open[0];
    const now = of && stepsNow(of, data!, session.planned);
    if (!of || !now) return null;
    const { record: { id }, plan: { from, by, template, request, hypotheses, analyses, at }, rest, results } = of;
    const failed = failures?.id === id ? failures.at : null;
    const steps = now.map(({ choices, differences }, n): PlanStep => {
      const answers = analyses[n].hypotheses.map((h) => h + 1);
      const state = results[n] !== null ? "done" : failed?.has(n) ? "failed" : "waiting";
      return { hypothesis: answers[0] ?? 0, ...(answers.length > 1 && { answers }), choices, reason: "", wanted: true, state, itemId: results[n], error: failed?.get(n) ?? null, differences };
    });
    const left = { at, stopped: rest.stopped === true, rules: rest.engine !== ENGINE, altered: altered === id, words: wordsNow(chapter ?? NEW_CHAPTER, of) };
    return { of, plan: { id, from: from as Plan["from"], by, ...(template && { template }), request, hypotheses, steps, dropped: 0, note: "", state: "left", left } };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `planned` reads the data and their preparation, which are both here.
  }, [unfinished, data, source, preparation, shelf, altered, failures, chapter]);
  const plan = own ?? here?.plan ?? null;
  // What happens outside a drawing of the page, such as a call from Claude, sees the newest plan.
  const now = useRef(own);
  const waiting = useRef(here);
  waiting.current = here;
  const put = (next: Plan | null) => {
    now.current = next;
    setPlan(next);
  };
  const patch = (id: string, change: (plan: Plan) => Plan) => {
    if (now.current?.id === id) put(change(now.current));
  };

  const offered = useRef<string[]>([]);
  /** The questions that the person had written for a ready plan that went away; null when none did. They stay until another one is approved or thrown away. */
  const [outdated, setOutdated] = useState<string[] | null>(null);
  const takeAway = useCallback(({ hypotheses }: Plan) => {
    now.current = null;
    setPlan(null);
    const written = hypotheses.map((h) => h.text.trim()).filter((words) => words && !offered.current.includes(words));
    setOutdated((earlier) => [...new Set([...written, ...(earlier ?? [])])]);
  }, []);

  // A plan belongs to the file whose columns it names.
  const file = data ? `${data.sha256}|${data.sheet}` : null;
  const last = useRef(file);
  useEffect(() => {
    const before = last.current;
    last.current = file;
    if (before === file) return;
    if (isWaiting(now.current)) return takeAway(now.current);
    put(null);
    if (before !== null && file !== null) setOutdated(null);
  }, [file, takeAway]);

  // The questions of a ready plan were written from the names of its columns, so they could stand beside other columns now.
  const written = useRef(data);
  useEffect(() => {
    const [before, open] = [written.current, now.current];
    written.current = data;
    if (isWaiting(open) && asWritten(before, open) !== asWritten(data, open)) takeAway(open);
  }, [data, takeAway]);

  /** Shows a proposal; null when no step of it fits the open file. */
  const propose = ({ steps, dropped, ...rest }: Proposal): Plan | null => {
    if (!data) return null;
    const fitting = steps.flatMap((s): PlanStep[] => {
      const choices = proposedChoices(data, s);
      return choices ? [{ hypothesis: s.hypothesis, choices, reason: s.reason, wanted: true, state: "waiting", itemId: null, error: null }] : [];
    });
    const next: Plan = { ...rest, id: crypto.randomUUID(), steps: fitting, dropped: dropped + steps.length - fitting.length, state: "open" };
    put(next);
    return fitting.length > 0 ? next : null;
  };

  /** Shows a ready plan of the app, which the person can change before approving it. */
  const offer = (template: Template, { hypotheses, steps }: TemplatePlan, note: string) => {
    offered.current = hypotheses.map((h) => h.text);
    put({ id: crypto.randomUUID(), from: "hypotheses", by: null, template, request: "", hypotheses, steps: steps.map((s): PlanStep => ({ ...s, wanted: true, state: "waiting", itemId: null, error: null })), dropped: 0, note, state: "open" });
  };
  /** Other words for a question of a ready plan. */
  const reword = (place: number, text: string) =>
    plan && patch(plan.id, (p) => (p.template && p.state === "open" ? { ...p, hypotheses: p.hypotheses.map((h, i) => (i === place ? { text, kind: kindOf(text) } : h)) } : p));

  const editStep = (place: number, change: Partial<PlanStep>) => plan && patch(plan.id, (p) => ({ ...p, steps: p.steps.map((s, i) => (i === place ? { ...s, ...change } : s)) }));
  /** An answer about a column holds for every step that uses it. */
  const answer = (change: (choices: Choices) => Partial<Choices>) =>
    plan && patch(plan.id, (p) => ({ ...p, steps: p.steps.map((s) => ({ ...s, choices: { ...s.choices, ...change(s.choices) } })) }));

  const isReady = (step: PlanStep) => data !== null && step.differences !== null && readChoices(data, step.choices).request !== null;
  const ready = plan?.steps.filter((s) => s.wanted && isLeft(s) && isReady(s)) ?? [];

  /** Runs these steps of the plan on the page, whose locked text is the plan `lockedAs`. */
  const run = async (id: string, lockedAs: string, steps: PlanStep[], runs: { at: number; place: number }[]) => {
    const failed = new Map<number, unknown>();
    const set = (n: number, change: Partial<PlanStep>) => patch(id, (p) => ({ ...p, steps: p.steps.map((s, i) => (i === runs[n].at ? { ...s, ...change } : s)) }));
    const how = await runPlan(session, outputs, lockedAs, runs.map(({ at, place }) => ({ place, choices: steps[at].choices })), {
      stopped: () => stopping.current,
      start: (n) => set(n, { state: "running", error: null }),
      end: (n, outcome) => {
        if ("error" in outcome) {
          if (!isStopped(outcome.error)) failed.set(runs[n].place, outcome.error);
          return set(n, { state: "failed", error: outcome.error });
        }
        set(n, { state: "done", itemId: outcome.itemId });
      },
    });
    if (how === "finished") return patch(id, (p) => ({ ...p, state: "finished" }));
    // What is left of it is offered from the thesis, which knows how far it came.
    setFailures({ id: lockedAs, at: failed });
    if (now.current?.id === id) put(null);
  };

  /** Runs the ticked steps. The plan is kept before the first result exists, with a note in Output that `record` writes. */
  const approve = async ({ record, title, inChapter }: Approval & { inChapter: boolean }) => {
    if (!plan || plan.state !== "open" || ready.length === 0 || wordsOpen(plan) !== null) return;
    const { id, from, by, template, request } = plan;
    const places = plan.steps.flatMap((s, i) => (ready.includes(s) ? [i] : []));
    stopping.current = false;
    // Nobody asked a question of a ready plan whose analysis was taken out. The words of the others are the person's now.
    const about = plan.hypotheses.flatMap((_, n) => (!template || places.some((i) => plan.steps[i].hypothesis === n + 1) ? [n] : []));
    const hypotheses = about.map((n) => (template ? { ...plan.hypotheses[n], text: plan.hypotheses[n].text.trim() } : plan.hypotheses[n]));
    patch(id, (p) => ({ ...p, state: "running" }));
    setOutdated(null);
    const planned = session.planned(places.map((i) => plan.steps[i].choices));
    if (!planned) return;
    const all = asked(places, plan.steps, planned.asked);
    let lockedAs: string | null;
    try {
      const analyses = all.map(({ at, request }) => ({ hypotheses: [about.indexOf(plan.steps[at].hypothesis - 1)].filter((h) => h >= 0), request }));
      lockedAs = await outputs.lockPlan({ id, from, by, ...(template && { template }), request, hypotheses: hypotheses.map(({ text, kind }) => ({ text, kind })), analyses, work: planned.work, toRun: { choices: all.map((a) => a.choices), inChapter } }, record, title);
    } catch (error) {
      // Without the plan nothing runs, and each step says why.
      return patch(id, (p) => ({ ...p, state: "finished", steps: p.steps.map((s, i) => (places.includes(i) ? { ...s, state: "failed", error } : s)) }));
    }
    // Another thesis was opened meanwhile.
    if (lockedAs === null) return;
    if (inChapter) {
      outputs.changeChapter((chapter, items) => {
        const missing = hypotheses.filter((h) => !chapter.hypotheses.some((x) => x.text.trim() === h.text));
        return missing.length > 0 ? withHypotheses(chapter, missing, items) : chapter;
      });
      outputs.placePlan(lockedAs);
    }
    // Another file was opened meanwhile. The plan waits until the person comes back to its data.
    if (now.current?.id !== id) return outputs.endPlan(lockedAs, "broken");
    await run(id, lockedAs, plan.steps, all.map(({ at }, place) => ({ at, place })));
  };

  /**
   * Runs what is left of a plan that was approved before. What is still as it was approved belongs to that plan. When something
   * is not, the person has seen it, and what runs now is locked as a plan of its own.
   */
  const goOn = async ({ record, title }: Approval) => {
    if (own || !here || ready.length === 0) return;
    const { of, plan: shown } = here;
    const { id, from, by, template, request, hypotheses, steps } = shown;
    stopping.current = false;
    put({ ...shown, state: "running" });
    const isHere = () => now.current?.id === id;
    const places = steps.flatMap((s, i) => (ready.includes(s) ? [i] : []));
    /** Nothing ran. The plan is offered as before, and each analysis says why. */
    const notRun = (error: unknown) => {
      setFailures({ id, at: new Map(places.map((i) => [i, error])) });
      if (isHere()) put(null);
    };
    let found: string;
    try {
      found = shown.left!.altered ? of.record.fingerprint : await fingerprintOf(of.record.text);
    } catch (error) {
      return notRun(error);
    }
    if (found !== of.record.fingerprint) {
      // Nobody approved this text, so the page says so first.
      setAltered(id);
      return isHere() ? put(null) : undefined;
    }
    if (!isHere()) return;
    const { inChapter } = of.rest;
    let runs = places.map((at) => ({ at, place: at }));
    let lockedAs: string | null = id;
    if (isAnother(shown)) {
      const planned = session.planned(places.map((i) => steps[i].choices));
      if (!planned) return;
      const all = asked(places, steps, planned.asked);
      const about = hypotheses.flatMap((_, h) => (all.some(({ at }) => isFor(steps[at], h + 1)) ? [h] : []));
      const analyses = all.map(({ at, request }) => ({ hypotheses: about.flatMap((h, n) => (isFor(steps[at], h + 1) ? [n] : [])), request }));
      try {
        lockedAs = await outputs.lockPlan({ from, by, ...(template && { template }), request, hypotheses: about.map((h) => hypotheses[h]), analyses, work: planned.work, toRun: { choices: all.map((a) => a.choices), inChapter, places: about.map((h) => of.rest.places[h] ?? []) }, instead: id }, record, title);
      } catch (error) {
        return notRun(error);
      }
      if (lockedAs === null) return;
      if (!isHere()) return outputs.endPlan(lockedAs, "broken");
      runs = all.map(({ at }, place) => ({ at, place }));
    } else outputs.goOnPlan(id);
    await run(id, lockedAs, steps, runs);
  };

  return {
    plan, outdated, propose, offer, reword, editStep, answer, isReady, ready, approve, goOn,
    /** The newest approved plan that did not come to its end, whichever data it is for. A stopped one waits on its page without a word. */
    unfinished: own ? null : (unfinished.find(({ rest }) => !rest.stopped) ?? null),
    /** Offers nothing of this plan any more. The plan and its results stay. */
    leave: (id: string) => outputs.endPlan(id, "finished"),
    /** Ends the step that runs, and does not begin the ones after it. */
    stop: () => {
      stopping.current = true;
      void session.stop().catch(() => {});
    },
    clear: () => {
      put(null);
      setOutdated(null);
    },
    current: () => now.current ?? waiting.current?.plan ?? null,
  };
}
export type PlanSession = ReturnType<typeof usePlan>;
