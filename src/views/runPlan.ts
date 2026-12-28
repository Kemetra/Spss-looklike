import type { Choices } from "./analysisChoices";
import { isStopped } from "./stopping";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";

/** One analysis of a locked plan, with its place there. */
export interface PlannedRun {
  place: number;
  choices: Choices;
}

/** Without R nothing was calculated, so the analysis still waits. */
const isWithoutR = (error: unknown) => String(error).includes("|r_missing|");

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
          ended += 1;
        } else if (isStopped(outcome.error)) isEnded = true;
        else if (!isWithoutR(outcome.error)) ended += 1;
        end(n, outcome);
      },
    },
  );
  // A step without an end belongs to a file that is not open any more, or R was not there.
  const how = ended === runs.length ? "finished" : isEnded || stopped() ? "stopped" : "broken";
  endPlan(id, how);
  return how;
}
