import { useEffect, useRef, useState } from "react";
import type { AiWriter } from "../ai";
import type { AiStep } from "../types/ai";
import { readChoices, type Choices } from "./analysisChoices";
import { stepChoices } from "./assistantPlan";
import { newLink, withHypotheses, type Hypothesis } from "./chapter";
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
}

/** Analyses that were proposed. None of them runs before the person approves. */
export interface Plan {
  id: string;
  from: "request" | "hypotheses" | "claude";
  /** The assistant that proposed it. */
  by: AiWriter;
  /** What was asked for, in the person's own words. */
  request: string;
  hypotheses: Pick<Hypothesis, "text" | "kind">[];
  steps: PlanStep[];
  /** Steps that did not fit the form. */
  dropped: number;
  note: string;
  state: "open" | "running" | "finished";
}
export type Proposal = Pick<Plan, "from" | "by" | "request" | "hypotheses" | "dropped" | "note"> & { steps: AiStep[] };

/** Lives in the app, so that a plan survives a look at one of its results. */
export function usePlan(session: ReturnType<typeof useDataAnalysis>, outputs: ReturnType<typeof useOutputs>) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const stopping = useRef(false);
  const { data } = session;
  // What happens outside a drawing of the page, such as a call from Claude, sees the newest plan.
  const now = useRef(plan);
  const put = (next: Plan | null) => {
    now.current = next;
    setPlan(next);
  };
  const patch = (id: string, change: (plan: Plan) => Plan) => {
    if (now.current?.id === id) put(change(now.current));
  };

  // A plan belongs to the file whose columns it names.
  const file = data ? `${data.sha256}|${data.sheet}` : null;
  const last = useRef(file);
  useEffect(() => {
    if (last.current !== file) put(null);
    last.current = file;
  }, [file]);

  /** Shows a proposal; null when no step of it fits the open file. */
  const propose = ({ steps, dropped, ...rest }: Proposal): Plan | null => {
    if (!data) return null;
    const fitting = steps.flatMap((s): PlanStep[] => {
      const choices = stepChoices(data, s);
      return choices ? [{ hypothesis: s.hypothesis, choices, reason: s.reason, wanted: true, state: "waiting", itemId: null, error: null }] : [];
    });
    const next: Plan = { ...rest, id: crypto.randomUUID(), steps: fitting, dropped: dropped + steps.length - fitting.length, state: "open" };
    put(next);
    return fitting.length > 0 ? next : null;
  };

  const editStep = (place: number, change: Partial<PlanStep>) => plan && patch(plan.id, (p) => ({ ...p, steps: p.steps.map((s, i) => (i === place ? { ...s, ...change } : s)) }));
  /** An answer about a column holds for every step that uses it. */
  const answer = (change: (choices: Choices) => Partial<Choices>) =>
    plan && patch(plan.id, (p) => ({ ...p, steps: p.steps.map((s) => ({ ...s, choices: { ...s.choices, ...change(s.choices) } })) }));

  const isReady = (step: PlanStep) => data !== null && readChoices(data, step.choices).request !== null;
  const ready = plan?.steps.filter((s) => s.wanted && isReady(s)) ?? [];

  /** Runs the ticked steps. The plan is kept before the first result exists, with a note in Output that `record` writes. */
  const approve = async ({ record, title, inChapter }: { record: (fingerprint: string) => string; title: string; inChapter: boolean }) => {
    if (!plan || plan.state !== "open" || ready.length === 0) return;
    const { id, hypotheses, from, by, request } = plan;
    const places = plan.steps.flatMap((s, i) => (ready.includes(s) ? [i] : []));
    stopping.current = false;
    patch(id, (p) => ({ ...p, state: "running" }));
    const planned = session.planned(places.map((i) => plan.steps[i].choices));
    if (planned) {
      const analyses = planned.asked.flatMap((asked, n) => (asked ? [{ hypotheses: [plan.steps[places[n]].hypothesis - 1].filter((h) => h in hypotheses), request: asked }] : []));
      try {
        // Another thesis or another file was opened meanwhile.
        if (!(await outputs.lockPlan({ from, by, request, hypotheses: hypotheses.map(({ text, kind }) => ({ text, kind })), analyses, work: planned.work }, record, title)) || now.current?.id !== id) return;
      } catch (error) {
        // Without the plan nothing runs, and each step says why.
        return patch(id, (p) => ({ ...p, state: "finished", steps: p.steps.map((s, i) => (places.includes(i) ? { ...s, state: "failed", error } : s)) }));
      }
    }
    if (inChapter) {
      outputs.changeChapter((chapter, items) => {
        const missing = hypotheses.filter((h) => !chapter.hypotheses.some((x) => x.text.trim() === h.text));
        return missing.length > 0 ? withHypotheses(chapter, missing, items) : chapter;
      });
    }
    const set = (n: number, change: Partial<PlanStep>) => patch(id, (p) => ({ ...p, steps: p.steps.map((s, i) => (i === places[n] ? { ...s, ...change } : s)) }));
    await session.runSteps(places.map((i) => plan.steps[i].choices), {
      stopped: () => stopping.current,
      start: (n) => set(n, { state: "running" }),
      end: (n, outcome) => {
        if ("error" in outcome) return set(n, { state: "failed", error: outcome.error });
        set(n, { state: "done", itemId: outcome.itemId });
        const about = hypotheses[plan.steps[places[n]].hypothesis - 1];
        const { itemId } = outcome;
        if (!inChapter || !about || !itemId) return;
        outputs.changeChapter((chapter) => {
          const at = chapter.hypotheses.findIndex((h) => h.text.trim() === about.text);
          return { ...chapter, hypotheses: chapter.hypotheses.map((h, i) => (i === at ? { ...h, results: [...h.results, newLink(itemId)] } : h)) };
        });
      },
    });
    patch(id, (p) => ({ ...p, state: "finished" }));
  };

  return {
    plan, propose, editStep, answer, isReady, ready, approve,
    /** Ends the step that runs, and does not begin the ones after it. */
    stop: () => {
      stopping.current = true;
      void session.stop().catch(() => {});
    },
    clear: () => put(null),
    current: () => now.current,
  };
}
export type PlanSession = ReturnType<typeof usePlan>;
