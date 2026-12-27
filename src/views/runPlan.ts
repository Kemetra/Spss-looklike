import type { Choices } from "./analysisChoices";
import { isStopped } from "./stopping";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";

/** One analysis of a locked plan, with its place there. */
export interface PlannedRun {
  place: number;
  choices: Choices;
}

/** Runs analyses of the locked plan `id` one after another, and keeps with the plan how far it came. */
export async function runPlan(
  { runSteps }: Pick<ReturnType<typeof useDataAnalysis>, "runSteps">,
  { planRan, endPlan }: Pick<ReturnType<typeof useOutputs>, "planRan" | "endPlan">,
  id: string,
  runs: PlannedRun[],
  { start, end, stopped }: Parameters<typeof runSteps>[1],
): Promise<"finished" | "stopped" | "broken"> {
  let ended = 0;
  let isEnded = false;
  await runSteps(
    runs.map((r) => r.choices),
    {
      stopped,
      start,
      end: (n, outcome) => {
        if (!("error" in outcome)) {
          if (outcome.itemId) planRan(id, runs[n].place, outcome.itemId);
        } else if (isStopped(outcome.error)) isEnded = true;
        if (!isEnded) ended += 1;
        end(n, outcome);
      },
    },
  );
  // A step without an end belongs to a file that is not open any more.
  const how = ended === runs.length ? "finished" : isEnded || stopped() ? "stopped" : "broken";
  endPlan(id, how);
  return how;
}
