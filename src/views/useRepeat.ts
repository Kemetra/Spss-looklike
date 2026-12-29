import { useCallback, useRef, useState } from "react";
import type { DataAnalysisResult, ReadAs } from "../types/dataAnalysis";
import { fileColumnNames, isSameSample, namedLike, proposed, readAsBefore, type DataSource, type Made, type SavedSession } from "./analysisChoices";
import { isStopped, useStopper } from "./stopping";
import { columnsOf, placeOf, reopen, repeatStep, suggestRenames, type Asked, type Notice, type Renames, type Reopened, type Step } from "./repeat";

/** One entry that was repeated: its numbers before and now. The first result of a step of a template has none before. */
export interface Repeated {
  id: string;
  title: string;
  before: DataAnalysisResult | null;
  after: DataAnalysisResult;
  notices: Notice[];
}
export interface Job {
  steps: { step: Asked; title: string }[];
  renames: Renames;
  /** The new results stand in the place of the old ones, which are kept with them. */
  inPlace: boolean;
  /** With everything that is decided about the answers today, and not as it was for each result. */
  asNow?: boolean;
}

const sameSource = (a: DataSource, b: DataSource) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Repeats entries of the output list on another data file, one after another. Lives in the app, so leaving the page does not stop it.
 * `todayOf`: the data of a result as they are prepared today; null when they are not in the thesis any more.
 */
export function useRepeat(onRepeated: (id: string, result: DataAnalysisResult, made: Made, names: Renames, title: string | null) => void, todayOf: (made: Made) => SavedSession | null = () => null) {
  const [file, setFile] = useState<Reopened | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [done, setDone] = useState<Repeated[]>([]);
  /** The step that is being worked on, or where the work stopped. */
  const [at, setAt] = useState(0);
  const [state, setState] = useState<"idle" | "opening" | "running" | "stopped" | "finished">("idle");
  const [error, setError] = useState<unknown>(null);
  const stopping = useRef(false);
  const { begin, stop } = useStopper();
  /** The panel is on the page of the output. */
  const [shown, setShown] = useState(false);
  /** The results that the person asked for from another place, already ticked; null for all of one file. */
  const [asked, setAsked] = useState<string[] | null>(null);
  /** The ones of other files that were asked for together with them. Each file is read in its turn. */
  const [rest, setRest] = useState<string[]>([]);
  // The person can mend an answer between a stop and the next try.
  const today = useRef(todayOf);
  today.current = todayOf;

  /** `known`: the work that the results were made in, when its own file is opened again. */
  const open = async (source: DataSource, as: ReadAs, known?: SavedSession) => {
    setState("opening");
    setError(null);
    setJob(null);
    setDone([]);
    try {
      let opened: Reopened;
      try {
        if (known) {
          const summary = await readAsBefore(async (reading) => (await reopen(source, { ...as, reading })).summary, known);
          opened = { summary, source, token: summary.token };
        } else opened = await reopen(source, as);
      } catch (e) {
        // Another file need not have a sheet with the same name. Its first sheet is another table.
        if (!as.sheet) throw e;
        opened = await reopen(source, { ...as, sheet: null, reading: proposed(as.reading) });
      }
      setFile(opened);
      setState("idle");
      return opened;
    } catch (e) {
      setFile(null);
      setError(e);
      setState("idle");
      return null;
    }
  };

  const work = useCallback(
    async (file: Reopened, job: Job, from: number) => {
      stopping.current = false;
      const run = begin();
      setJob(job);
      setError(null);
      setState("running");
      for (let i = from; i < job.steps.length; i++) {
        setAt(i);
        if (stopping.current) return setState("stopped");
        const { step, title } = job.steps[i];
        try {
          // Another file has answers of its own.
          const now = isOwnFile(step, file) ? today.current(step.made) : null;
          const { result, made, notices } = await repeatStep(step, file, job.renames, { today: now && { work: now, whole: job.asNow ?? false }, run });
          onRepeated(step.id, result, made, job.renames, job.inPlace ? null : `${title} (${file.summary.fileName})`);
          setDone((all) => [...all, { id: step.id, title, before: step.result, after: result, notices }]);
        } catch (e) {
          if (!isStopped(e)) setError(e);
          return setState("stopped");
        }
      }
      setState("finished");
    },
    [onRepeated, begin],
  );

  const start = (job: Job) => {
    if (!file) return;
    setDone([]);
    return work(file, job, 0);
  };
  /** Goes on after a stop: again with the same step, or with the one after it. */
  const goOn = (skip: boolean) => file && job && work(file, job, at + (skip ? 1 : 0));

  /**
   * Opens the panel, for these results if some are named. Their own file is read at once, because that is what they wait for.
   * With `titleOf` they are calculated as well, as everything is decided today, unless there is something left to ask.
   */
  const show = async (steps?: Step[], titleOf?: (step: Step) => string) => {
    setShown(true);
    const [first, ...others] = steps ? byFile(steps) : [];
    setAsked(first?.map((s) => s.id) ?? null);
    setRest(others.flat().map((s) => s.id));
    if (!first) return;
    const session = namedLike(first[0].made.work, today.current(first[0].made));
    const opened = await open(session.source, { sheet: session.sheet, encoding: session.encoding, reading: session.reading }, session);
    if (!titleOf || !opened || questionsFor(first, opened).gone.length > 0 || !first.every((s) => isOwnFile(s, opened))) return;
    return work(opened, { steps: first.map((step) => ({ step, title: titleOf(step) })), renames: {}, inPlace: true, asNow: true }, 0);
  };

  /** Calculates the steps of a template on a file that is read and prepared. The panel shows how far it is. */
  const beginOn = (file: Reopened, job: Job) => {
    setShown(true);
    setAsked(null);
    setFile(file);
    setDone([]);
    return work(file, job, 0);
  };

  const close = () => {
    setShown(false);
    setAsked(null);
    setRest([]);
    setFile(null);
    setJob(null);
    setDone([]);
    setError(null);
    setState("idle");
  };

  /** Ends the result that is being calculated, and does not begin the ones after it. */
  const stopNow = () => {
    stopping.current = true;
    void stop().catch(() => {});
  };

  return { file, job, done, at, state, error, shown, asked, rest, show, begin: beginOn, todayOf, open, start, goOn, stop: stopNow, close };
}

/** What has to be settled before `steps` can run on `file`: columns that are gone, and what each could be now. */
export const questionsFor = (steps: Pick<Asked, "made">[], file: Reopened) => matchNames([...new Set(steps.flatMap((s) => columnsOf(s.made)))], fileColumnNames(file.summary));

/** Which of the needed columns are gone from a file, and what each could be called there now. */
export function matchNames(needed: string[], names: string[]) {
  const gone = needed.filter((n) => !names.includes(n));
  const free = names.filter((n) => !needed.includes(n));
  return { gone, free, suggested: suggestRenames(gone, free) };
}

/** Whether the file is the very one the entry came from, perhaps with other contents. The made-up answers in another order are not: the numbers of their answers are others. */
export const isOwnFile = (step: Pick<Asked, "made">, file: Reopened) =>
  file.source.type === "sample" ? isSameSample(step.made.work, { source: file.source, reading: file.summary.reading }) : sameSource(step.made.work.source, file.source) && step.made.work.sheet === file.summary.sheet;

/** The entries by the file they came from, the largest group first. */
export function byFile(steps: Step[]): Step[][] {
  const groups = new Map<string, Step[]>();
  for (const s of steps) groups.set(placeOf(s.made.work), [...(groups.get(placeOf(s.made.work)) ?? []), s]);
  return [...groups.values()].sort((a, b) => b.length - a.length);
}
