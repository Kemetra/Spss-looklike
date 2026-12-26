import { useState } from "react";
import type { DataAnalysisResult } from "../types/dataAnalysis";
import { choiceFor, newChoice, type PublishChoice } from "./publication";

/** What a file of the result will hold. It stays while the person looks at another view. Titles, columns and what was allowed about people belong to one run of one result. */
export function usePublishChoice(result: DataAnalysisResult) {
  const run = `${result.analysis}|${result.fileSha256}|${result.ranAt}`;
  const [kept, setKept] = useState<{ run: string; choice: PublishChoice }>(() => ({ run, choice: newChoice("publication") }));
  const choice = kept.run === run ? kept.choice : choiceFor(kept.choice);
  if (kept.run !== run) setKept({ run, choice });
  return { choice, setChoice: (next: PublishChoice) => setKept({ run, choice: next }) };
}
