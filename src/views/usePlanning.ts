import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { PlanResult, SamplePlan, Scale } from "../types/planning";
import { NO_SAMPLE, readRehearsal, readSample, readStudy, type SampleForm, type Study, type Tested, NO_STUDY } from "./planning";
import { NO_CHOICE_DRAFT, makeSets, readChoiceDraft, readChoiceForm, type ChoiceDraft, type ChoiceForm } from "./choiceQuestions";
import { readLibrary } from "./scales";
import { NO_SHEET, readSheetForm, type SheetForm } from "./answerSheet";
import { isSameStudy } from "./decisionPaper";
import { isStopped, useStopper } from "./stopping";

const SAVE_DELAY = 400;
export type PlanTab = "scales" | "sample" | "rehearsal" | "choices" | "sheet" | "responses";

/** The scale library and the plans for a study. Lives in the app, so it survives a visit to another section. */
export function usePlanning() {
  const [tab, setTab] = useState<PlanTab>("scales");
  /** null until the saved library was read, so that an empty one never replaces it. */
  const [library, setLibrary] = useState<Scale[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [sample, setSampleForm] = useState<SampleForm>(NO_SAMPLE);
  const [sampled, setSampled] = useState<{ plan: SamplePlan; result: PlanResult } | null>(null);
  const [study, setStudyState] = useState<Study | null>(null);
  const [rehearsed, setRehearsed] = useState<{ study: Study; tested: Tested[]; result: PlanResult } | null>(null);
  const [busy, setBusy] = useState<"sample" | "rehearsal" | null>(null);
  const [failed, setFailed] = useState<{ on: "sample" | "rehearsal"; error: unknown } | null>(null);
  const { begin, stop } = useStopper();
  const [stopped, setStopped] = useState<"sample" | "rehearsal" | null>(null);
  const [choice, setChoice] = useState<ChoiceDraft | null>(null);
  /** What the empty sheet for the answers holds. */
  const [sheet, setSheet] = useState<SheetForm | null>(null);
  /** There are not so many different questions with these parts. */
  const [noRoom, setNoRoom] = useState(false);
  const seed = useRef(1 + Math.floor(Math.random() * 1e6));

  useEffect(() => {
    api.loadPlan("scales").then((raw) => setLibrary((known) => known ?? readLibrary(raw)), setError);
    api.loadPlan("rehearsal").then(
      (raw) => setStudyState((known) => known ?? readStudy(raw)),
      () => setStudyState((known) => known ?? NO_STUDY),
    );
    api.loadPlan("choice_questions").then(
      (raw) => setChoice((known) => known ?? readChoiceDraft(raw)),
      () => setChoice((known) => known ?? NO_CHOICE_DRAFT),
    );
    api.loadPlan("answer_sheet").then(
      (raw) => setSheet((known) => known ?? readSheetForm(raw)),
      () => setSheet((known) => known ?? NO_SHEET),
    );
  }, []);

  /** Saves first and shows it afterwards. Returns the problem, or null. */
  const keepLibrary = useCallback(async (scales: Scale[]): Promise<unknown> => {
    try {
      await api.savePlan("scales", { v: 1, scales });
      setLibrary(scales);
      return null;
    } catch (e) {
      return e;
    }
  }, []);
  const keepScale = async (scale: Scale): Promise<unknown> => {
    if (library === null) return error ?? "The library is not open";
    return keepLibrary(library.some((s) => s.id === scale.id) ? library.map((s) => (s.id === scale.id ? scale : s)) : [...library, scale]);
  };
  const removeScale = async (id: string): Promise<unknown> => (library === null ? null : keepLibrary(library.filter((s) => s.id !== id)));

  const setSample = (patch: Partial<SampleForm>) => {
    setSampleForm((now) => ({ ...now, ...patch }));
    setSampled(null);
    setFailed(null);
    setStopped(null);
  };
  const setStudy = (next: Study) => {
    setStudyState(next);
    setFailed(null);
    setStopped(null);
  };

  const loaded = useRef<Study | null>(null);
  useEffect(() => {
    if (study === null) return;
    // What was just read does not need to be written again.
    if (loaded.current === null) {
      loaded.current = study;
      return;
    }
    const timer = setTimeout(() => api.savePlan("rehearsal", study).catch(() => {}), SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [study]);

  const loadedChoice = useRef<ChoiceDraft | null>(null);
  useEffect(() => {
    if (choice === null) return;
    if (loadedChoice.current === null) {
      loadedChoice.current = choice;
      return;
    }
    const timer = setTimeout(() => api.savePlan("choice_questions", choice).catch(() => {}), SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [choice]);

  const loadedSheet = useRef<SheetForm | null>(null);
  useEffect(() => {
    if (sheet === null) return;
    if (loadedSheet.current === null) {
      loadedSheet.current = sheet;
      return;
    }
    const timer = setTimeout(() => api.savePlan("answer_sheet", sheet).catch(() => {}), SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [sheet]);
  const changeSheet = (patch: Partial<SheetForm>) => setSheet((now) => now && { ...now, ...patch });
  const setChoiceForm = (patch: Partial<ChoiceForm>) => {
    setNoRoom(false);
    setChoice((now) => now && { ...now, form: { ...now.form, ...patch } });
  };
  /** Every press looks for other questions that tell as much. */
  const makeChoices = () => {
    if (!choice) return;
    const read = readChoiceForm(choice.form);
    if (!("parts" in read)) return;
    const sets = makeSets(read.parts.map((p) => p.levels.length), read.questions, choice.form.options, choice.form.none, (seed.current += 1));
    setNoRoom(sets === null);
    if (sets) setChoice({ ...choice, plan: { parts: read.parts, sets, none: choice.form.none } });
  };

  const calculate = async () => {
    const { plan } = readSample(sample);
    if (!plan) return;
    const run = begin();
    setBusy("sample");
    setStopped(null);
    setFailed(null);
    try {
      setSampled({ plan, result: await api.planSampleSize(plan, run) });
    } catch (e) {
      if (isStopped(e)) return setStopped("sample");
      setFailed({ on: "sample", error: e });
    } finally {
      setBusy(null);
    }
  };

  /**
   * Every rehearsal invents new answers. A comparison of designs keeps its start with the study, and takes the next one only
   * when nothing was changed. So a change in one design is not mixed with other chance, and the comparison can be repeated.
   */
  const rehearse = async () => {
    if (!study) return;
    const again = rehearsed !== null && isSameStudy(rehearsed.study, study);
    const start = study.designs && study.seed !== undefined ? study.seed + (again ? 1 : 0) : (seed.current += 1);
    const asked = study.designs && start !== study.seed ? { ...study, seed: start } : study;
    const { plan, ...rest } = readRehearsal(asked, start);
    if (!plan || !("tested" in rest)) return;
    const run = begin();
    setBusy("rehearsal");
    setStopped(null);
    setFailed(null);
    try {
      const result = await api.rehearseStudy(plan, run);
      setRehearsed({ study: asked, tested: rest.tested, result });
      // Whoever changed the study meanwhile keeps the change, and a comparison its start.
      setStudyState((now) => (now === study ? asked : now?.designs && study.designs && now.seed === study.seed ? { ...now, seed: start } : now));
    } catch (e) {
      if (isStopped(e)) return setStopped("rehearsal");
      setFailed({ on: "rehearsal", error: e });
      setRehearsed(null);
    } finally {
      setBusy(null);
    }
  };

  return { tab, setTab, library, error, keepScale, removeScale, sample, setSample, sampled, calculate, study, setStudy, rehearsed, rehearse, choice, sheet, changeSheet, setChoiceForm, makeChoices, noRoom, busy, stop, stopped, failed };
}

export type Planning = ReturnType<typeof usePlanning>;
