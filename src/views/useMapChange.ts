import { useEffect, useRef, useState } from "react";
import type { AiWriter } from "../ai";
import type { AiChanges } from "../types/ai";
import type { DatasetSummary, Preparation } from "../types/dataAnalysis";
import { fileColumnNames, isSameData, preparationBy, sameContents, type Choices, type Contents } from "./analysisChoices";
import { withChanceOf } from "./studyDesign";
import { readPlan, withoutToken } from "./planRecord";
import { FILE_IS_NEWER, isNewerFile, isStep, numberOf, reopen, repeatStep, requestWith, type Reopened, type Step } from "./repeat";
import { NEW_CHAPTER, kindOf, linkTo, newLink, withDescription, type ChapterChange, type Hypothesis, type LinkedResult } from "./chapter";
import { answered, reopened, replyTo } from "./commentReply";
import { changesNow, readingOf, withReadings } from "./commentReading";
import type { CommentCard } from "./comments";
import { changesOfReply, choicesOf, describes, effectOf, fileKey, followAnswers, hasSeen, isChange, isWhole, knownAnswers, linkedSteps, questionsAbout, type ChangeOf, type Effect, type MapChange } from "./mapChange";
import type { MethodId } from "./plannedMethods";
import { sameHypothesis } from "./planText";
import type { Describing } from "./chapterNeeds";
import { directionOf, type MapAnswers, type MapStep } from "./thesisMap";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { OutputItem } from "./outputs";
import { placeAt, type useOutputs } from "./useOutputs";

/** Where one part of the work stands. */
export type Progress = Pick<MapStep, "state" | "error">;

/** A request from its words to the new numbers. */
export interface Draft {
  id: string;
  request: string;
  /** A request of the person, a comment from the page of comments, or what the app found missing in the chapter. */
  from: "person" | "supervisor" | "chapter";
  /** The hypothesis that the person wants an analysis for. */
  about: string | null;
  /** The analysis of that hypothesis that did not run, to begin with. */
  tried?: Choices;
  /** The card of the supervisor's comment that this answers. */
  comment: string | null;
  /** "words": still to be read. "open": a list of changes to approve. */
  state: "words" | "open" | "running" | "finished";
  changes: MapChange[];
  answers: MapAnswers;
  /** Goes into the chapter. */
  why: string;
  /** Words of the request without a change, and what the assistant says about them. */
  cannot: string[];
  note: string;
  dropped: number;
  /** The changes that the assistant found, by id. */
  found: string[];
  /** The assistant that found them; null when nobody was asked. */
  by: AiWriter | null;
  /** By the id of a result or of a change. */
  progress: Record<string, Progress>;
}

/** Whether the keys and the rows of the preparation before a change still say in the open data what they said then. `then`: the data of the change, where they are known. */
export function holdsIn(data: DatasetSummary, { before, after }: Pick<ChapterChange, "before" | "after">, then: (Contents & { columns: string[] }) | null): boolean {
  const columns = fileColumnNames(data);
  const placesIn = (p: Preparation) => {
    const places = new Set<number>();
    const add = (key: string) => {
      const n = numberOf(key);
      if (n) places.add(Number(n) - 1);
      return key;
    };
    // What columns mean and whether chance formed the groups is not taken back, and not compared with today.
    preparationBy({ ...p, meanings: undefined, design: withChanceOf(p.design, undefined) }, add, data);
    return places;
  };
  const isSameTable = then !== null && sameContents(then, data);
  const rows = (p: Preparation) => JSON.stringify((p.excluded ?? []).filter((e) => e.type === "rows"));
  if (!isSameTable && rows(before) !== rows(after)) return false;
  // The preparation of today is the one after the change, and a newer file moves it by the names. So the columns of that one did not move.
  const stayed = then ? null : placesIn(after);
  return [...placesIn(before)].every((n) => (then ? then.columns[n] === columns[n] : stayed!.has(n)));
}

const names = (data: DatasetSummary, keys: string[]) => keys.map((k) => data.columns.find((c) => c.key === k)?.name ?? k);

type Sentence = (choices: ChangeOf<"test">["choices"]) => string;

/** Changes to a study that has results already. Lives in the app, so that a request can come from any page. */
export function useMapChange(session: ReturnType<typeof useDataAnalysis>, outputs: ReturnType<typeof useOutputs>, /** The results as they have to be read since the person said how the answers were collected. */ read: (items: OutputItem[]) => OutputItem[]) {
  const { data, preparation } = session;
  const { chapter, items } = outputs;
  const { open: entry } = outputs.shelf;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [effect, setEffect] = useState<Effect | null>(null);
  const [error, setError] = useState<unknown>(null);
  /** Why an approved change was not done. It stays when the list is worked out again, until the person does something. */
  const [stopped, setStopped] = useState<unknown>(null);
  /** Work on the way back to the numbers before a change. */
  const [going, setGoing] = useState(false);
  /** The effect is worked out for the list as it is now. */
  const [looking, setLooking] = useState(false);
  const running = draft?.state === "running";
  /** The data of the last change, for one that locked no plan. */
  const changedIn = useRef<(Contents & { id: string; columns: string[] }) | null>(null);
  /** The data as they are now, for work that began earlier. */
  const live = useRef(session);
  live.current = session;

  /** Goes up when the study is left, so that work for it stops there. */
  const turn = useRef(0);
  const leave = () => {
    turn.current += 1;
    setDraft(null);
    setError(null);
    setStopped(null);
  };

  // The list belongs to one working copy of a file. Another one has other columns.
  const file = fileKey(data, entry);
  const last = useRef(file);
  useEffect(() => {
    if (last.current !== file) leave();
    last.current = file;
  }, [file]);

  /** The columns that the new analyses of the list were chosen in. */
  const chosenIn = useRef<Pick<Effect, "data" | "preparation"> | null>(null);

  const open = draft?.state === "open";
  // Words touch nothing, so typing them does not ask again.
  const parts = open ? JSON.stringify(draft.changes.map((c) => (c.type === "test" ? { ...c, text: "", reason: "" } : c))) : null;
  const id = draft?.id;
  const forget = () => {
    setEffect(null);
    chosenIn.current = null;
  };
  useEffect(forget, [id]);
  useEffect(() => {
    if (parts === null || !data) return;
    let current = true;
    setLooking(true);
    setError(null);
    effectOf(chapter ?? NEW_CHAPTER, items, data, preparation, JSON.parse(parts) as MapChange[], entry)
      .then(
        (e) => {
          if (!current) return;
          setEffect(e);
          const was = chosenIn.current ?? { data, preparation };
          chosenIn.current = e;
          setDraft((d) => {
            const changes = d?.state === "open" ? followAnswers(d.changes, was, e) : null;
            return d && changes ? { ...d, changes } : d;
          });
        },
        (e) => {
          if (!current) return;
          setEffect(null);
          setError(e);
        },
      )
      .finally(() => current && setLooking(false));
    return () => {
      current = false;
    };
  }, [parts, data, preparation, chapter, items, entry]);

  const steps = data && chapter ? linkedSteps(chapter, items, data, entry) : [];
  const questions = draft && data ? questionsAbout(effect?.data ?? data, draft.changes, draft.answers) : null;
  const whole = draft && data ? draft.changes.every((c) => isWhole(c, data, draft.answers, effect?.data)) : false;
  const ready = open && !looking && effect !== null && whole && draft.changes.length > 0 && (questions?.open ?? 0) === 0;

  const edit = (change: (draft: Draft) => Partial<Draft>) => {
    setStopped(null);
    setDraft((d) => (d && d.state !== "running" ? { ...d, ...change(d) } : d));
  };
  const set = (id: string, progress: Progress) => setDraft((d) => d && { ...d, progress: { ...d.progress, [id]: progress } });

  const start = (first: Pick<Draft, "request" | "from"> & Partial<Draft>) => {
    // A change that is being made is finished first.
    if (running) return;
    setError(null);
    setStopped(null);
    setDraft({ id: crypto.randomUUID(), about: null, comment: null, state: "words", changes: [], answers: knownAnswers(steps), why: "", cannot: [], note: "", dropped: 0, found: [], by: null, progress: {}, ...first });
  };
  const begin = (request: string) => start({ request, from: "person" });
  /** A reply as a list to approve. */
  const listOf = (reply: AiChanges, data: DatasetSummary, sentence: Sentence, locale: "ar" | "en") => {
    const read = changesOfReply(reply, data, preparation, chapter?.hypotheses ?? [], sentence, locale);
    return { state: "open" as const, ...read, found: read.changes.map((c) => c.id), cannot: reply.cannot, note: reply.note };
  };
  const receive = (reply: AiChanges, sentence: Sentence, locale: "ar" | "en", by?: AiWriter) => {
    if (!data || !file) return;
    // The reading stays with the comment, so that it is not sent again.
    const { comment } = draft ?? {};
    if (comment) outputs.setComments((desk) => withReadings(desk, [comment], [{ ...reply, number: 1 }], file, chapter ?? NEW_CHAPTER, by));
    edit(() => ({ ...listOf(reply, data, sentence, locale), by: by ?? null }));
  };
  /** A comment of the supervisor. What was read in it opens as a list. Without a reading, its words do. */
  const beginComment = (card: CommentCard, sentence: Sentence, locale: "ar" | "en") => {
    const reading = readingOf(card, file);
    start({ request: card.text.trim(), from: "supervisor", comment: card.id, ...(reading && data && { ...listOf(changesNow(reading, chapter ?? NEW_CHAPTER), data, sentence, locale), by: reading.by ?? null }) });
  };

  /**
   * Reads the file for the results that are calculated again, before anything is changed. A file that is a newer one by then stops
   * the whole change: a part of the numbers would come from other answers, and the change belongs to the open ones. The file is
   * compared with the open data too, because a result can have been calculated again on the newer file since.
   * One that cannot be read stops only these results, and `makeAgain` says why.
   */
  const readFor = async (steps: Step[]): Promise<{ opened: Reopened } | { error: unknown } | null> => {
    const { source } = session;
    if (!data || !source || steps.length === 0) return null;
    const read = await reopen(source, { sheet: data.sheet, encoding: data.encoding, reading: data.reading }).then(
      (opened) => ({ opened }),
      (error: unknown) => ({ error }),
    );
    if ("opened" in read) {
      const { summary } = read.opened;
      const isOpen = sameContents(data, summary) && JSON.stringify(fileColumnNames(data)) === JSON.stringify(fileColumnNames(summary));
      if (!isOpen) throw new Error(FILE_IS_NEWER);
      if (steps.some((s) => !isSameData(s.made.work, summary))) throw new Error("data_error|result_of_another_file|");
    }
    // What the change would put in place was worked out before the file was read. A decision made since must not get lost under it.
    const { data: is, preparation: wants, busy } = live.current;
    if (is !== data || wants !== preparation || busy === "prepare" || busy === "open") throw new Error("data_error|decided_meanwhile|");
    return read;
  };
  /** Makes every result again for a preparation. Those that fail keep their numbers and say why. */
  const makeAgain = async (ids: string[], file: Awaited<ReturnType<typeof readFor>>, next: Preparation, follow: boolean, left: () => boolean, onEach: (id: string, progress: Progress) => void) => {
    if (!file || ids.length === 0) return;
    if ("error" in file) throw file.error;
    for (const id of ids) {
      if (left()) return;
      const item = items.find((i) => i.id === id);
      if (!item || !isStep(item)) continue;
      onEach(id, { state: "running", error: null });
      try {
        const { result, made } = await repeatStep(item, file.opened, {}, { next, followsAxes: follow });
        if (left()) return;
        outputs.addRepeated(id, result, made, {}, null);
        onEach(id, { state: "done", error: null });
      } catch (e) {
        onEach(id, { state: "failed", error: e });
      }
    }
  };

  /** `record` writes the note that goes to Output before anything runs. */
  const approve = async ({ record, title, locale }: { record: (fingerprint: string | null) => string; title: string; locale: "ar" | "en" }) => {
    if (!data || !draft || !effect || !ready) return;
    const { again, renewed, preparation: next, people } = effect;
    // Words that the chapter has already are no new hypothesis.
    const tests = draft.changes.filter(isChange("test")).map((c) => ({ ...c, hypothesis: c.hypothesis ?? (c.text.trim() ? chapter?.hypotheses.find((h) => sameHypothesis(h.text, c.text))?.id : null) ?? null })).concat(renewed);
    const made = new Map<string, LinkedResult[]>();
    const mine = (turn.current += 1);
    const left = () => turn.current !== mine;
    const failed = new Set<string>();
    const show = (id: string, progress: Progress) => {
      if (progress.state === "failed") failed.add(id);
      set(id, progress);
    };
    const at = new Date().toISOString();
    setError(null);
    setStopped(null);
    setDraft({ ...draft, state: "running", progress: Object.fromEntries([...again.map((s) => s.id), ...tests.map((c) => c.id)].map((id) => [id, { state: "waiting", error: null }])) });
    let file: Awaited<ReturnType<typeof readFor>>;
    try {
      file = await readFor(again);
    } catch (e) {
      if (left()) return;
      setStopped(e);
      return setDraft((d) => d && { ...d, state: "open", progress: {} });
    }
    if (left()) return;
    if (next !== preparation) {
      const problem = await session.prepare(next);
      if (problem !== null) {
        setStopped(problem);
        return setDraft((d) => d && { ...d, state: "open", progress: {} });
      }
      if (left()) return;
    }
    // The changed analyses are a plan of their own, with those that are calculated again.
    const planned = session.planned(tests.map((c) => choicesOf(c, draft.answers)));
    const about = tests.map((c) => c.text.trim() || (chapter?.hypotheses.find((h) => h.id === c.hypothesis)?.text.trim() ?? ""));
    const texts = [...new Set(about.filter(Boolean))];
    const analyses = [
      ...again.flatMap(({ made }) => (made.followUp ? [] : [{ hypotheses: [], request: withoutToken(requestWith(made, next)), again: true as const }])),
      ...(planned?.asked.flatMap((asked, n) => (asked ? [{ hypotheses: about[n] ? [texts.indexOf(about[n])] : [], request: asked }] : [])) ?? []),
    ];
    if (planned && analyses.length > 0) {
      try {
        if (!(await outputs.lockPlan({ id: draft.id, from: "change", by: draft.found.length > 0 ? draft.by : null, request: draft.request.trim(), hypotheses: texts.map((text) => ({ text, kind: kindOf(text) })), analyses, work: planned.work }, record, title)) || left()) return;
      } catch (e) {
        if (left()) return;
        // Nothing of the change was done, so the data go back too.
        if (next !== preparation) await session.prepare(preparation);
        if (left()) return;
        setStopped(e);
        return setDraft((d) => d && { ...d, state: "open", progress: {} });
      }
    } else outputs.addText(record(null), title);

    // The chapter says what changed before the first new number is there.
    const fresh = tests.filter((c) => c.hypothesis === null && !describes(c));
    const own = new Map(fresh.map((c) => [c.id, crypto.randomUUID()]));
    const change: ChapterChange = {
      id: draft.id,
      at,
      data: entry,
      request: draft.request.trim(),
      why: draft.why.trim(),
      seen: hasSeen(chapter ?? NEW_CHAPTER, items, data),
      people,
      out: (effect.data.excluded?.answers ?? []).filter((a) => draft.changes.some((c) => c.type === "leave_out" && names(data, [c.column])[0] === a.column && (a.side ? String(c[a.side]) === a.text : c.answers.includes(a.text)))),
      back: names(data, draft.changes.filter(isChange("bring_back")).map((c) => c.column)),
      scales: draft.changes.filter(isChange("scale")).map((c) => ({ name: preparation.axes.find((a) => a.key === c.key)?.name ?? "", added: names(data, Object.keys(c.turn)), removed: names(data, c.remove) })),
      joined: draft.changes.filter(isChange("join")).map((c) => ({ column: names(data, [c.column])[0], texts: c.texts, to: c.to.trim() })),
      added: [...own.values()],
      replaced: tests.flatMap((c) => (c.hypothesis ? [{ hypothesis: c.hypothesis, results: chapter?.hypotheses.find((h) => h.id === c.hypothesis)?.results ?? [] }] : [])),
      described: [],
      again: again.map((s) => s.id),
      before: preparation,
      after: next,
    };
    changedIn.current = { id: change.id, sha256: data.sha256, contents: data.contents, columns: fileColumnNames(data) };
    outputs.changeChapter((ch) => ({
      ...ch,
      hypotheses: [...ch.hypotheses, ...fresh.map((c): Hypothesis => ({ id: own.get(c.id)!, text: c.text.trim().replace(/[\s.،,؛;]+$/, ""), kind: kindOf(c.text), results: [], comment: "" }))],
      changes: [...(ch.changes ?? []), change],
    }));

    try {
      await makeAgain(change.again, file, next, true, left, show);
    } catch (e) {
      change.again.forEach((id) => failed.add(id));
      setError(e);
    }
    if (left()) return;
    await session.runSteps(
      tests.map((c) => choicesOf(c, draft.answers)),
      {
        stopped: left,
        start: (n) => show(tests[n].id, { state: "running", error: null }),
        end: (n, outcome) => {
          const test = tests[n];
          if ("error" in outcome) return show(test.id, { state: "failed", error: outcome.error });
          show(test.id, { state: "done", error: null });
          const { itemId } = outcome;
          if (!itemId || left()) return;
          const target = test.hypothesis ?? own.get(test.id);
          if (!target) {
            return outputs.changeChapter((ch, all) => {
              const at = ch.before.findIndex((l) => l.itemId === test.instead);
              const old = ch.before[at];
              // The chapter can have this very result already. Then it is not this change that brought it.
              const there = ch.before.some((l) => l.itemId === itemId);
              return {
                ...(old ? { ...ch, before: ch.before.flatMap((l) => (l !== old ? [l] : there ? [] : [newLink(itemId)])) } : withDescription(ch, itemId, all)),
                changes: ch.changes?.map((c) => (c.id === change.id ? { ...c, described: there ? c.described : [...c.described, itemId], ...(old && { gone: [...(c.gone ?? []), { link: old, at }] }) } : c)),
              };
            });
          }
                    outputs.changeChapter((ch, all) => {
            const link = { ...linkTo(itemId, all, test.text, undefined, ch.hypotheses.some((h) => h.id !== target && h.results.some((l) => l.itemId === itemId))), expected: directionOf(test.text, test.choices.kind) };
            const links = [...(made.get(target) ?? []), link];
            made.set(target, links);
            return { ...ch, hypotheses: ch.hypotheses.map((h) => (h.id === target ? { ...h, results: links } : h)) };
          });
        },
      },
    );
    if (draft.comment && !left()) {
      // A part without a change, or one that the person took out, is still to be answered.
      const whole = failed.size === 0 && draft.cannot.length === 0 && draft.dropped === 0 && draft.found.every((id) => draft.changes.some((c) => c.id === id));
      outputs.setComments((desk, { chapter, items }) => {
        const said = chapter?.changes?.find((c) => c.id === change.id);
        if (!chapter || !said) return desk;
        const reply = replyTo(said, chapter, read(items), said.again.filter((id) => !failed.has(id)).length, locale);
        return desk.map((c) => (c.id === draft.comment ? answered(c, said.id, reply, whole) : c));
      });
    }
    setDraft((d) => (d?.id === change.id ? { ...d, state: "finished" } : d));
  };

  /** What was found in a comment, held against the study as it is. Null when it was not read for these data, or when its changes were made. */
  const foundIn = (card: CommentCard) => {
    const reading = card.answers ? null : readingOf(card, file);
    return reading && data && changesOfReply(changesNow(reading, chapter ?? NEW_CHAPTER), data, preparation, chapter?.hypotheses ?? [], () => "", "en");
  };
  /** How many changes that fit the study a comment asks for. */
  const asks = (card: CommentCard): number | null => foundIn(card)?.changes.length ?? null;
  /** How many were found that do not fit it. */
  const misfits = (card: CommentCard): number => foundIn(card)?.dropped ?? 0;

  const latest = chapter?.changes?.at(-1) ?? null;
  /** What a column means changes no number, and neither does whether chance formed the groups. So saying it closes no way back, and going back does not take it away. */
  const prepared = (p: Preparation) => JSON.stringify({ ...p, meanings: undefined, design: withChanceOf(p.design, undefined) });
  /** The data that the last change was made in. Its plan has the same id. */
  const lastIn = () => {
    if (changedIn.current?.id === latest?.id) return changedIn.current;
    const plan = outputs.plans.find((p) => p.id === latest?.id);
    const locked = plan && readPlan(plan);
    return locked ? { ...locked.data, columns: locked.columns } : null;
  };
  /** The way back is open while the data are prepared as that change left them, and the columns stand where they stood then. */
  const canGoBack = latest !== null && data !== null && !going && draft?.state !== "running" && (latest.data ?? entry) === entry && prepared(latest.after) === prepared(preparation) && holdsIn(data, latest, lastIn());
  /** Everything as it was before the last change. The numbers that go stay with each result, among the earlier ones. */
  const goBack = async ({ record, title }: { record: string; title: string }) => {
    if (!canGoBack || !latest) return;
    setGoing(true);
    setError(null);
    const mine = (turn.current += 1);
    const gone = () => turn.current !== mine;
    try {
      // Those with their numbers from then need no file.
      const file = await readFor(items.filter(isStep).filter((i) => latest.again.includes(i.id) && placeAt(i, latest.at) < 0));
      if (gone()) return;
      // Half of the way back would close the rest of it.
      if (file && "error" in file) throw file.error;
      const { meanings, design } = preparation;
      const before: Preparation = { ...latest.before, meanings, design: withChanceOf(latest.before.design, design) };
      const problem = prepared(before) === prepared(latest.after) ? null : await session.prepare(before);
      if (problem !== null) return setError(problem);
      if (gone()) return;
      outputs.addText(record, title);
      const left = outputs.bringBack(latest.again, latest.at);
      const failed: unknown[] = [];
      await makeAgain(left, file, before, false, gone, (_, p) => p.state === "failed" && failed.push(p.error));
      if (gone()) return;
      if (failed.length > 0) setError(failed[0]);
      outputs.changeChapter((ch) => ({
        ...ch,
        before: (latest.gone ?? []).reduce(
          (all, { link, at }) => (all.some((l) => l.itemId === link.itemId) ? all : [...all.slice(0, at), link, ...all.slice(at)]),
          ch.before.filter((l) => !latest.described.includes(l.itemId)),
        ),
        hypotheses: ch.hypotheses.filter((h) => !latest.added.includes(h.id)).map((h) => ({ ...h, results: latest.replaced.find((r) => r.hypothesis === h.id)?.results ?? h.results })),
        changes: ch.changes?.filter((c) => c.id !== latest.id),
      }));
      outputs.setComments((desk) => desk.map((c) => reopened(c, latest.id)));
      setDraft(null);
    } catch (e) {
      if (!gone()) setError(isNewerFile(e) ? new Error("data_error|back_needs_file|") : e);
    } finally {
      setGoing(false);
    }
  };

  return {
    draft, effect, looking, error: error ?? stopped, questions, ready, whole, steps, latest, canGoBack, going, file, asks, misfits,
    begin, beginComment, receive, approve, goBack,
    /** What the chapter still needs, as a list to approve. */
    complete: (found: Describing[]) => start({ request: "", from: "chapter", state: "open", changes: found.map(({ choices, instead }) => ({ id: crypto.randomUUID(), type: "test", hypothesis: null, text: "", choices, reason: "", describes: true as const, ...(instead && { instead }) })) }),
    /** An analysis for a hypothesis that has none, chosen by hand. */
    choose: (hypothesis: string, tried?: Choices) => start({ request: "", from: "chapter", state: "open", about: hypothesis, tried }),
    /** The analyses that the words of a hypothesis ask for, as a list to approve. They take the place of its results. */
    test: ({ id, text }: Pick<Hypothesis, "id" | "text">, choices: Choices[]) => start({ request: "", from: "chapter", state: "open", changes: choices.map((c) => ({ id: crypto.randomUUID(), type: "test", hypothesis: id, text, choices: c, reason: "" })) }),
    /** The reason for a change that was made before, for the chapter. */
    explain: (id: string, why: string) => outputs.changeChapter((ch) => ({ ...ch, changes: ch.changes?.map((c) => (c.id === id ? { ...c, why } : c)) })),
    /** A method that the plan names and the study does not need any more. */
    notNeeded: (id: MethodId) => outputs.changeChapter((ch) => ({ ...ch, named: ch.named?.map((n) => (n.id === id ? { ...n, off: true } : n)) })),
    /** The list without the assistant, to be filled by hand. */
    byHand: () => edit(() => ({ state: "open" })),
    /** Back to the words of the request. */
    rewrite: () => {
      edit(() => ({ state: "words", changes: [], cannot: [], note: "", dropped: 0, found: [] }));
      forget();
    },
    say: (request: string) => edit(() => ({ request })),
    setWhy: (why: string) => edit(() => ({ why })),
    answer: (change: Partial<MapAnswers>) => edit((d) => ({ answers: { ...d.answers, ...change } })),
    add: (change: MapChange) => edit((d) => ({ changes: [...d.changes, change] })),
    patch: <T extends MapChange["type"]>(change: ChangeOf<T>, next: Partial<ChangeOf<T>>) => edit((d) => ({ changes: d.changes.map((c) => (c.id === change.id ? ({ ...c, ...next } as MapChange) : c)) })),
    drop: (id: string) => edit((d) => ({ changes: d.changes.filter((c) => c.id !== id) })),
    close: () => {
      if (!running) setDraft(null);
      setError(null);
      setStopped(null);
    },
    /** Another thesis was opened. */
    clear: leave,
  };
}
export type ChangeSession = ReturnType<typeof useMapChange>;
