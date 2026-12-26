import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { AiReply } from "../types/ai";
import type { PlanFile, Preparation } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { newLink, withHypotheses, type Hypothesis } from "./chapter";
import type { OutputItem } from "./outputs";
import { SENT_FIRST, linesOfText, sameHypothesis, sectionsOf, type FoundHypothesis, type PlanSection } from "./planText";
import { NO_ANSWERS, answered, directionOf, drawMap, isReady, newRow, newStep, preparationOf, questionsOf, sourceOfPlan, sourceOfReply, type Drawing, type MapAnswers, type MapAxis, type MapRow, type MapSource, type MapStep } from "./thesisMap";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";

/** The research plan as it was read on this computer, and the sections that may be used. */
export interface PlanText {
  /** Empty for text that was pasted. */
  fileName: string;
  words: number;
  sections: PlanSection[];
  ticked: number[];
}
export interface QuestionnaireText {
  fileName: string;
  words: number;
  lines: string[];
}

export interface ThesisMap extends Drawing {
  id: string;
  source: MapSource;
  /** The sections that the map was drawn from. */
  sections: PlanSection[];
  /** How the data were prepared when it was drawn. */
  base: Preparation;
  answers: MapAnswers;
  state: "open" | "running" | "finished";
  /** Rows that the person took out, to bring them back. */
  removed: { row: MapRow; at: number }[];
}

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
const planOf = (file: Pick<PlanFile, "fileName" | "words" | "lines">): PlanText => {
  const sections = sectionsOf(file.lines);
  return { fileName: file.fileName, words: file.words, sections, ticked: sections.filter((s) => SENT_FIRST.includes(s.kind)).map((s) => s.id) };
};
/** Whether a new result answers the very question that an earlier one did. */
const isSameQuestion = (a: OutputItem | undefined, b: OutputItem | undefined) =>
  a?.kind === "analysis" && b?.kind === "analysis" && a.made !== null && b.made !== null && JSON.stringify(a.made?.request) === JSON.stringify(b.made?.request);

/** The road from a research plan to the results chapter. Lives in the app, so that a look at another page loses nothing. */
export function useThesisMap(session: ReturnType<typeof useDataAnalysis>, outputs: ReturnType<typeof useOutputs>) {
  const [plan, setPlan] = useState<PlanText | null>(null);
  const [questionnaire, setQuestionnaire] = useState<QuestionnaireText | null>(null);
  const [map, setMap] = useState<ThesisMap | null>(null);
  const [busy, setBusy] = useState<"reading" | "drawing" | null>(null);
  const [error, setError] = useState<unknown>(null);
  /** The person wants to draw another map although the chapter has hypotheses already. */
  const [again, setAgain] = useState(false);
  const stopping = useRef(false);
  const { data, preparation } = session;

  const now = useRef(map);
  const put = (next: ThesisMap | null) => {
    now.current = next;
    setMap(next);
  };
  const patch = (id: string, change: (map: ThesisMap) => ThesisMap) => {
    if (now.current?.id === id) put(change(now.current));
  };
  /** A change by the person, possible until the approval. */
  const edit = (change: (map: ThesisMap) => Partial<ThesisMap>) => map?.state === "open" && patch(map.id, (m) => ({ ...m, ...change(m) }));

  // A map names the columns of one file.
  const file = data ? `${data.sha256}|${data.sheet}` : null;
  const last = useRef(file);
  useEffect(() => {
    if (last.current !== file) put(null);
    last.current = file;
  }, [file]);

  const reading = async (work: () => Promise<void>) => {
    setBusy("reading");
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  const readPlan = (path: string) => reading(async () => setPlan(planOf(await api.readPlan(path))));
  const pastePlan = (text: string) => {
    setError(null);
    const pasted = planOf({ fileName: "", words: countWords(text), lines: linesOfText(text) });
    // What was pasted alone is what the person wants to be read.
    setPlan(pasted.sections.length > 0 ? { ...pasted, sections: pasted.sections.map((s) => (s.title || s.kind !== "other" ? s : { ...s, kind: "hypotheses" })), ticked: pasted.sections.map((s) => s.id) } : null);
  };
  const readQuestionnaire = (path: string) =>
    reading(async () => {
      const read = await api.readPlan(path);
      setQuestionnaire({ fileName: read.fileName, words: read.words, lines: read.lines.map((l) => l.text) });
    });
  const tick = (id: number, on: boolean) => plan && setPlan({ ...plan, ticked: on ? [...plan.ticked, id] : plan.ticked.filter((x) => x !== id) });
  const chosen = plan?.sections.filter((s) => plan.ticked.includes(s.id)) ?? [];

  const draw = async (source: MapSource, sections: PlanSection[], words: Preparation["words"]) => {
    if (!data) return;
    setBusy("drawing");
    setError(null);
    try {
      const drawing = await drawMap(data, preparation, source, words, (p) => api.tryPreparation(data.token, p));
      put({ ...drawing, id: crypto.randomUUID(), source, sections, base: preparation, answers: NO_ANSWERS, state: "open", removed: [] });
      setAgain(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  const fileName = plan?.fileName ?? "";
  const receive = (reply: AiReply, words: Preparation["words"]) => (reply.type === "map" ? draw(sourceOfReply(reply, chosen, fileName), chosen, words) : undefined);
  const drawAlone = (words: Preparation["words"]) => draw(sourceOfPlan(chosen, fileName), chosen, words);
  /** The same reply for data that were prepared in another way since. Nothing is sent again. */
  const redraw = (words: Preparation["words"]) => map && draw(map.source, map.sections, words);

  const editRow = (id: string, change: (row: MapRow) => Partial<MapRow>) => edit((m) => ({ rows: m.rows.map((r) => (r.id === id ? { ...r, ...change(r) } : r)) }));
  const editAxis = (key: string, change: (axis: MapAxis) => Partial<MapAxis>) => edit((m) => ({ axes: m.axes.map((a) => (a.key === key ? { ...a, ...change(a) } : a)) }));

  const questions = map ? questionsOf(map, map.answers) : null;
  const steps = map?.rows.flatMap((r) => r.steps) ?? [];
  const ready = map ? steps.filter((s) => isReady(map.data, s, map.answers)) : [];
  /** The data were prepared in another way after the map was drawn. */
  const stale = map?.state === "open" && map.base !== preparation;

  /** Prepares the data and runs every step that is ready. `record` is kept in Output before the first result exists. */
  const approve = async ({ record, title, words }: { record: string; title: string; words: Preparation["words"] }) => {
    if (!map || map.state !== "open" || stale || questions?.open !== 0 || ready.length === 0) return;
    const { id, source, answers } = map;
    stopping.current = false;
    setError(null);
    patch(id, (m) => ({ ...m, state: "running" }));
    const wanted = preparationOf(map.base, map, words);
    const problem = wanted === map.base ? null : await session.prepare(wanted);
    if (problem !== null) {
      setError(problem);
      return patch(id, (m) => ({ ...m, state: "open" }));
    }
    outputs.addText(record, title);
    const places = map.rows.flatMap((row) => row.steps.filter((s) => ready.includes(s)).map((step) => ({ row, step })));
    outputs.changeChapter((chapter, items) => {
      const missing = map.rows
        .filter((r) => !chapter.hypotheses.some((h) => sameHypothesis(h.text, r.text)))
        .map((r): Pick<Hypothesis, "text" | "kind" | "source" | "lacks"> => ({ text: r.text, kind: r.kind, ...(r.section && { source: { file: source.file, section: r.section } }), ...(r.lacks && { lacks: r.lacks }) }));
      // A new chapter says الفرضية or الفرض as the plan does.
      const own = chapter.hypotheses.length === 0 ? { ...chapter, feminine: map.sections.some((s) => /فرضي/.test(s.title)) || (chapter.feminine && !map.sections.some((s) => /فروض|فرض/.test(s.title))) } : chapter;
      return missing.length > 0 ? withHypotheses(own, missing, items) : own;
    });
    const set = (step: MapStep, change: Partial<MapStep>) =>
      patch(id, (m) => ({ ...m, rows: m.rows.map((r) => ({ ...r, steps: r.steps.map((s) => (s.choices === step.choices ? { ...s, ...change } : s)) })) }));
    await session.runSteps(
      places.map(({ step }) => answered(step.choices, answers)),
      {
        stopped: () => stopping.current,
        start: (n) => set(places[n].step, { state: "running" }),
        end: (n, outcome) => {
          const { row, step } = places[n];
          if ("error" in outcome) return set(step, { state: "failed", error: outcome.error });
          const { itemId } = outcome;
          set(step, { state: "done", itemId });
          if (!itemId) return;
          outputs.changeChapter((chapter, items) => {
            const itemOf = (key: string) => items.find((i) => i.id === key);
            const link = { ...newLink(itemId), expected: directionOf(row.text, step.choices.kind) };
            return {
              ...chapter,
              // An older answer to the same question gives way. It stays in Output.
              hypotheses: chapter.hypotheses.map((h) => (sameHypothesis(h.text, row.text) ? { ...h, results: [...h.results.filter((l) => !isSameQuestion(itemOf(l.itemId), itemOf(itemId))), link] } : h)),
            };
          });
        },
      },
    );
    patch(id, (m) => ({ ...m, state: "finished" }));
  };

  return {
    plan, questionnaire, map, busy, error, again, chosen, questions, ready, stale,
    readPlan, pastePlan, readQuestionnaire, tick, receive, drawAlone, redraw, approve,
    dropPlan: () => setPlan(null),
    dropQuestionnaire: () => setQuestionnaire(null),
    answer: (change: Partial<MapAnswers>) => edit((m) => ({ answers: { ...m.answers, ...change } })),
    turn: (axis: string, item: string, answer: boolean) => editAxis(axis, (a) => ({ turn: { ...a.turn, [item]: answer } })),
    setItems: (axis: string, items: string[]) => editAxis(axis, () => ({ items })),
    /** Puts a step in the place of another, or after the others. Without choices the step goes. */
    setStep: (row: string, at: number | null, choices: Choices | null) =>
      editRow(row, (r) => ({ steps: at === null ? [...r.steps, ...(choices ? [newStep(choices)] : [])] : r.steps.flatMap((s, i) => (i === at ? (choices ? [newStep(choices)] : []) : [s])) })),
    addRow: ({ text, kind, section }: FoundHypothesis) => edit((m) => ({ rows: [...m.rows, newRow({ text, kind, section, lacks: "" })] })),
    removeRow: (id: string) =>
      edit((m) => {
        const at = m.rows.findIndex((r) => r.id === id);
        return at < 0 ? {} : { rows: m.rows.filter((r) => r.id !== id), removed: [...m.removed, { row: m.rows[at], at }] };
      }),
    undoRemove: () =>
      edit((m) => {
        const back = m.removed.at(-1);
        return back ? { rows: [...m.rows.slice(0, back.at), back.row, ...m.rows.slice(back.at)], removed: m.removed.slice(0, -1) } : {};
      }),
    /** The analysis that runs is finished first. */
    stop: () => {
      stopping.current = true;
    },
    /** Back to the page where a map begins. The files that were read stay. */
    restart: () => {
      put(null);
      setAgain(true);
      setError(null);
    },
    /** Back to the results that are there already. */
    cancelRestart: () => setAgain(false),
    /** Another thesis was opened. */
    clear: () => {
      put(null);
      setPlan(null);
      setQuestionnaire(null);
      setAgain(false);
      setError(null);
    },
  };
}
export type MapSession = ReturnType<typeof useThesisMap>;
