import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { mapExample } from "../i18n/mapExample";
import type { AiWriter } from "../ai";
import type { AiReply } from "../types/ai";
import type { DatasetSummary, PlanFile, Preparation } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { NEW_CHAPTER, newLink, withDescription, withHypotheses, type Hypothesis } from "./chapter";
import type { OnMap } from "../components/PlannedMethods";
import { describingLeft, keysOfChapter, type Describing } from "./chapterNeeds";
import { saidBefore, withName, type Meaning } from "./mapNames";
import type { OutputItem } from "./outputs";
import { linesOfText, sameHypothesis, sectionsByHeading, sectionsOf, tickedFirst, type FoundHypothesis, type PlanSection } from "./planText";
import { compareMethods, isExtra, isUsual, keysOfChoices, methodsIn, type MethodId, type Named } from "./plannedMethods";
import { eachAlone, saysTogether, sharedOutcomes, withShared } from "./sharedOutcome";
import { NO_ANSWERS, analysesIn, answered, directionOf, drawMap, isReady, keysOf, newRow, newStep, preparationOf, questionsOf, rowRead, sameChoices, sourceOfPlan, sourceOfReply, type Drawing, type MapAnswers, type MapAxis, type MapRow, type MapSource, type MapStep } from "./thesisMap";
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
  /** Whether the study is described before its hypotheses are tested. */
  describe: boolean;
  /** The descriptions that were approved, with what came of them. */
  before: DescribingStep[];
  /** By outcome: whether its hypotheses are tested together, in one analysis. The answer can change what the data say, so nothing runs without it. */
  together: Record<string, boolean>;
  /** Where the plan itself says so. */
  says: ReturnType<typeof saysTogether>;
  /** The methods that the plan names, with what the person took off. */
  named: Named[];
  /** Rows that the person took out, to bring them back. */
  removed: { row: MapRow; at: number }[];
}

/** A description on the map, as a step. */
export type DescribingStep = Describing & { step: MapStep };

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
const planOf = (file: PlanFile): PlanText => {
  const sections = sectionsOf(file.lines);
  return { fileName: file.fileName, words: file.words, sections, ticked: tickedFirst(sections) };
};
const questionnaireOf = ({ fileName, words, lines }: PlanFile): QuestionnaireText => ({ fileName, words, lines: lines.map((l) => l.text) });
/** Whether a new result answers the very question that an earlier one did. */
const isSameQuestion = (a: OutputItem | undefined, b: OutputItem | undefined) =>
  a?.kind === "analysis" && b?.kind === "analysis" && a.made !== null && b.made !== null && JSON.stringify(a.made?.request) === JSON.stringify(b.made?.request);

/** The road from a research plan to the results chapter. Lives in the app, so that a look at another page loses nothing. */
export function useThesisMap(session: ReturnType<typeof useDataAnalysis>, outputs: ReturnType<typeof useOutputs>) {
  const [plan, setPlan] = useState<PlanText | null>(null);
  const [questionnaire, setQuestionnaire] = useState<QuestionnaireText | null>(null);
  const [map, setMap] = useState<ThesisMap | null>(null);
  const [busy, setBusy] = useState<"reading" | "drawing" | "naming" | null>(null);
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
  const edit = (change: (map: ThesisMap) => Partial<ThesisMap>) =>
    map?.state === "open" &&
    patch(map.id, (m) => {
      const next = { ...m, ...change(m) };
      // Another hypothesis or another item can change which factors stand together.
      return Object.keys(next.together).length > 0 ? { ...next, rows: withShared(next, next.together) } : next;
    });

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
    // What was pasted alone is what the person wants to be read.
    const sections = sectionsByHeading(linesOfText(text)).map((s) => (s.title || s.kind !== "other" ? s : { ...s, kind: "hypotheses" as const }));
    setPlan(sections.length > 0 ? { fileName: "", words: countWords(text), sections, ticked: sections.map((s) => s.id) } : null);
  };
  const readQuestionnaire = (path: string) =>
    reading(async () => setQuestionnaire(questionnaireOf(await api.readPlan(path))));
  /** An invented study, whose texts take the same way as those of a file. */
  const takeExample = async (locale: "ar" | "en") => {
    const { plan: texts, questionnaire: asked } = mapExample[locale];
    setError(null);
    setPlan(planOf(texts));
    setQuestionnaire(questionnaireOf(asked));
    await session.openSample(locale);
  };
  const tick = (id: number, on: boolean) => plan && setPlan({ ...plan, ticked: on ? [...plan.ticked, id] : plan.ticked.filter((x) => x !== id) });
  const chosen = plan?.sections.filter((s) => plan.ticked.includes(s.id)) ?? [];

  const look = (p: Preparation) => api.tryPreparation(data!.token, p);
  const against = (p: Preparation) => api.itemDirections(data!.token, p);
  const draw = async (source: MapSource, sections: PlanSection[], words: Preparation["words"], describe = true, before: ThesisMap | null = null) => {
    if (!data) return;
    setBusy("drawing");
    setError(null);
    try {
      let drawing = await drawMap(data, preparation, source, words, look, against);
      for (const [name, means] of before ? saidBefore(before, drawing) : []) drawing = { ...drawing, ...(await withName(data, preparation, drawing, name, means, words, look, against)) };
      // The columns of the new map can have other keys, and the names stay.
      const said = new Map(before?.data.columns.flatMap((c) => (c.key in before.together ? [[c.name, before.together[c.key]]] : [])));
      const together = Object.fromEntries(drawing.data.columns.flatMap((c) => (said.has(c.name) ? [[c.key, said.get(c.name)!]] : [])));
      const off = new Set([...(outputs.chapter?.named ?? []), ...(before?.named ?? [])].flatMap((n) => (n.off ? [n.id] : [])));
      const named = methodsIn(plan?.sections ?? sections).map((n) => ({ ...n, off: off.has(n.id) }));
      put({ ...drawing, rows: withShared(drawing, together), id: crypto.randomUUID(), source, sections, base: preparation, answers: NO_ANSWERS, state: "open", describe, before: [], together, says: saysTogether(plan?.sections ?? sections), named, removed: [] });
      setAgain(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  const fileName = plan?.fileName ?? "";
  const receive = (reply: AiReply, words: Preparation["words"], by?: AiWriter) => (reply.type === "map" ? draw(sourceOfReply(reply, chosen, fileName, by), chosen, words) : undefined);
  /** The app reads the hypotheses itself, and looks for the axes in the questionnaire and in the whole plan. */
  const drawAlone = (words: Preparation["words"]) => draw(sourceOfPlan(chosen, fileName, [...(questionnaire?.lines ?? []), ...(plan?.sections.flatMap((s) => [s.title, ...s.lines]) ?? [])]), chosen, words);
  /** The same reply for data that were prepared in another way since. Nothing is sent again. */
  const redraw = (words: Preparation["words"]) => map && draw(map.source, map.sections, words, map.describe, map);
  /** What a name of the plan is in the file. The hypotheses that speak of it are read again. */
  const sayName = async (name: string, means: Meaning, words: Preparation["words"]) => {
    setBusy("naming");
    setError(null);
    try {
      for (let from = now.current; data && from?.state === "open"; from = now.current) {
        const next = await withName(data, from.base, { ...from, rows: eachAlone(from.rows) }, name, means, words, look, against);
        // The person may have changed the map meanwhile, and then it is done again.
        if (now.current !== from) continue;
        put({ ...from, ...next, rows: withShared(next, from.together) });
        break;
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const editRow = (id: string, change: (row: MapRow) => Partial<MapRow>) => edit((m) => ({ rows: m.rows.map((r) => (r.id === id ? { ...r, ...change(r) } : r)) }));
  const editAxis = (key: string, change: (axis: MapAxis) => Partial<MapAxis>) => edit((m) => ({ axes: m.axes.map((a) => (a.key === key ? { ...a, ...change(a) } : a)) }));

  const asked = map ? questionsOf(map, map.answers) : null;
  const shared = map?.state === "open" ? sharedOutcomes(map).map((s) => ({ ...s, answer: map.together[s.outcome] ?? null })) : [];
  const questions = asked && { ...asked, shared, open: asked.open + shared.filter((s) => s.answer === null).length };
  const steps = map?.rows.flatMap((r) => r.steps) ?? [];
  const ready = map ? analysesIn(steps.filter((s) => isReady(map.data, s, map.answers))) : [];
  /** The steps that run, or that will once the questions are answered. */
  const wantedOf = (of: ThesisMap, columns: DatasetSummary) => of.rows.flatMap((r) => r.steps).filter((s) => isReady(columns, s, { ...of.answers, once: of.answers.once ?? true }));
  const keysOfSteps = (list: Pick<MapStep, "choices">[], of: ThesisMap, columns: DatasetSummary) => list.flatMap((s) => keysOfChoices(answered(s.choices, of.answers), columns));
  /** What describes the study of these steps, without what the chapter has already. */
  const describing = (of: ThesisMap, columns: DatasetSummary, named = of.named): DescribingStep[] => {
    const wanted = wantedOf(of, columns);
    const used = [...new Set(wanted.flatMap((s) => keysOf(s.choices)))];
    const groups = wanted.flatMap(({ choices }) => [choices.group, choices.second]).filter(Boolean);
    const left = used.length > 0 ? describingLeft(outputs.chapter ?? NEW_CHAPTER, outputs.items, columns, outputs.shelf.open, { used, groups, roles: of.answers.roles, named, keys: keysOfSteps(wanted, of, columns) }) : null;
    return (left ?? []).map((d) => ({ ...d, step: newStep(d.choices) }));
  };
  const offered = map?.state === "open" ? describing(map, map.data) : [];
  const before = map?.state === "open" ? (map.describe ? offered : []) : (map?.before ?? []);
  /** The methods of the plan beside what the map brings and the chapter has. */
  const methodsOf = (of: ThesisMap): OnMap[] => {
    const possible = describing(of, of.data, of.named.map((n) => ({ ...n, off: false })));
    // A description that only the plan asks for has a line of its own, where it can be taken off.
    const usual = of.describe ? possible.filter((d) => !isExtra(d.kind)).map((d) => d.step) : [];
    const keys = new Set([...keysOfSteps([...wantedOf(of, of.data), ...usual], of, of.data), ...(outputs.chapter ? keysOfChapter(outputs.chapter, outputs.items) : [])]);
    const open = sharedOutcomes(of).some((s) => !(s.outcome in of.together));
    return compareMethods(of.named, keys)
      .map((m) => ({ ...m, offered: possible.some((d) => d.kind === m.extra), asked: open && m.id === "multiple" && m.state !== "there" }))
      .filter((m) => of.describe || m.state === "there" || !(m.extra || isUsual(m.id)));
  };
  const methods = map?.state === "open" && map.named.length > 0 ? methodsOf(map) : [];

  /** The data were prepared in another way after the map was drawn. */
  const stale = map?.state === "open" && map.base !== preparation;

  /** Prepares the data and runs every step that is ready. The plan is kept before the first result exists, with a note in Output that `record` writes. */
  const approve = async ({ record, title, words }: { record: (fingerprint: string) => string; title: string; words: Preparation["words"] }) => {
    if (!map || map.state !== "open" || stale || questions?.open !== 0 || ready.length === 0) return;
    const { id, source, answers } = map;
    stopping.current = false;
    setError(null);
    patch(id, (m) => ({ ...m, state: "running" }));
    const wanted = preparationOf(map.base, map, words);
    let first: DescribingStep[] = [];
    try {
      // The items that are turned round have columns of their own only now.
      if (map.describe) first = describing(map, wanted === map.base ? map.data : await api.tryPreparation(data!.token, wanted));
    } catch (e) {
      setError(e);
      return patch(id, (m) => ({ ...m, state: "open" }));
    }
    patch(id, (m) => ({ ...m, before: first }));
    const problem = wanted === map.base ? null : await session.prepare(wanted);
    if (problem !== null) {
      setError(problem);
      return patch(id, (m) => ({ ...m, state: "open" }));
    }
    // Another file was opened while the data were prepared.
    if (now.current?.id !== id) return;
    // Hypotheses with the same analysis share its one result.
    const places: { rows: MapRow[]; step: MapStep }[] = [
      ...first.map(({ step }) => ({ rows: [], step })),
      ...ready.map((step) => ({ rows: map.rows.filter((r) => r.steps.some((s) => sameChoices(s.choices, step.choices))), step })),
    ];
    const planned = session.planned(places.map(({ step }) => answered(step.choices, answers)));
    if (planned) {
      const analyses = planned.asked.flatMap((asked, n) => (asked ? [{ hypotheses: places[n].rows.map((r) => map.rows.indexOf(r)), request: asked }] : []));
      try {
        // Another thesis or another file was opened meanwhile.
        if (!(await outputs.lockPlan({ from: "map", by: source.by ?? null, request: "", hypotheses: map.rows.map(({ text, kind }) => ({ text, kind })), analyses, work: planned.work }, record, title)) || now.current?.id !== id) return;
      } catch (e) {
        setError(e);
        return patch(id, (m) => ({ ...m, state: "open" }));
      }
    }
    outputs.changeChapter((chapter, items) => {
      const missing = map.rows
        .filter((r, i) => !chapter.hypotheses.some((h) => sameHypothesis(h.text, r.text)) && map.rows.findIndex((o) => sameHypothesis(o.text, r.text)) === i)
        .map((r): Pick<Hypothesis, "text" | "kind" | "source" | "lacks"> => ({ text: r.text, kind: r.kind, ...(r.section && { source: { file: source.file, section: r.section } }), ...(r.lacks && { lacks: r.lacks }) }));
      // A new chapter says الفرضية or الفرض as the plan does.
      const own = chapter.hypotheses.length === 0 ? { ...chapter, feminine: map.sections.some((s) => /فرضي/.test(s.title)) || (chapter.feminine && !map.sections.some((s) => /فروض|فرض/.test(s.title))) } : chapter;
      const next = missing.length > 0 ? withHypotheses(own, missing, items) : own;
      // The plan of this map has the last word about its methods. Those of an earlier plan stay.
      const named = [...(chapter.named ?? []).filter((n) => !map.named.some((m) => m.id === n.id)), ...map.named];
      return named.length > 0 ? { ...next, named } : next;
    });
    const set = ({ rows, step }: (typeof places)[number], change: Partial<MapStep>) => {
      if (rows.length === 0) return patch(id, (m) => ({ ...m, before: m.before.map((d) => (d.step.choices === step.choices ? { ...d, step: { ...d.step, ...change } } : d)) }));
      patch(id, (m) => ({ ...m, rows: m.rows.map((r) => ({ ...r, steps: r.steps.map((s) => (sameChoices(s.choices, step.choices) ? { ...s, ...change } : s)) })) }));
    };
    await session.runSteps(
      places.map(({ step }) => answered(step.choices, answers)),
      {
        stopped: () => stopping.current,
        start: (n) => set(places[n], { state: "running" }),
        end: (n, outcome) => {
          const { rows, step } = places[n];
          if ("error" in outcome) return set(places[n], { state: "failed", error: outcome.error });
          const { itemId } = outcome;
          set(places[n], { state: "done", itemId });
          if (!itemId) return;
          if (rows.length === 0) return outputs.changeChapter((chapter, items) => withDescription(chapter, itemId, items));
          outputs.changeChapter((chapter, items) => {
            const itemOf = (key: string) => items.find((i) => i.id === key);
            return {
              ...chapter,
              hypotheses: chapter.hypotheses.map((h) => {
                const row = rows.find((r) => sameHypothesis(h.text, r.text));
                // An older answer to the same question gives way. It stays in Output.
                return row ? { ...h, results: [...h.results.filter((l) => !isSameQuestion(itemOf(l.itemId), itemOf(itemId))), { ...newLink(itemId), expected: directionOf(row.text, step.choices.kind) }] } : h;
              }),
            };
          });
        },
      },
    );
    patch(id, (m) => ({ ...m, state: "finished" }));
  };

  return {
    /** The open file as it is, without what the map would add to it. */
    file: data,
    plan, questionnaire, map, busy, error, again, chosen, questions, ready, stale, offered, before, methods,
    readPlan, pastePlan, readQuestionnaire, takeExample, tick, receive, drawAlone, redraw, sayName, approve,
    dropPlan: () => setPlan(null),
    dropQuestionnaire: () => setQuestionnaire(null),
    answer: (change: Partial<MapAnswers>) => edit((m) => ({ answers: { ...m.answers, ...change } })),
    setDescribe: (describe: boolean) => edit(() => ({ describe })),
    /** Whether a description that the plan names is made. */
    turnMethod: (id: MethodId, on: boolean) => edit((m) => ({ named: m.named.map((n) => (n.id === id ? { ...n, off: !on } : n)) })),
    /** Whether the hypotheses about this outcome are tested together. */
    setTogether: (outcome: string, on: boolean) => edit((m) => ({ together: { ...m.together, [outcome]: on } })),
    turn: (item: string, answer: boolean) => edit((m) => ({ axes: m.axes.map((a) => (!a.own && item in a.turn ? { ...a, turn: { ...a.turn, [item]: answer } } : a)) })),
    setItems: (axis: string, items: string[]) => editAxis(axis, () => ({ items })),
    /** Puts a step in the place of another, or after the others. Without choices the step goes. The app does not read this hypothesis again. */
    setStep: (row: string, at: number | null, choices: Choices | null) =>
      editRow(row, (r) => ({ own: true, missing: undefined, steps: at === null ? [...r.steps, ...(choices ? [newStep(choices)] : [])] : r.steps.flatMap((s, i) => (i === at ? (choices ? [{ ...newStep(choices), ...(s.alone && { apart: true as const }) }] : []) : [s])) })),
    addRow: ({ text, kind, section }: FoundHypothesis) =>
      edit((m) => {
        const found = { text, kind, section, lacks: "" };
        return { rows: [...m.rows, m.source.from === "app" ? rowRead(m.data, found, m.names) : newRow(found)] };
      }),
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
    /** Ends the analysis that runs, and does not begin the ones after it. */
    stop: () => {
      stopping.current = true;
      void session.stop().catch(() => {});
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
