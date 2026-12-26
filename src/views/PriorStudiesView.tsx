import React, { useCallback, useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { ChapterBody } from "../components/ChapterBody";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { OldNumbers } from "../components/OldNumbers";
import { PaperHead } from "../components/PaperHead";
import { LEAST_PAGE, PaperPage } from "../components/PaperPage";
import { PickList } from "../components/PickList";
import { WorkPanes } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { foundText, priorText } from "../i18n/priorStudies";
import { useLook } from "../look";
import type { DatasetSummary } from "../types/dataAnalysis";
import { findingsOf, type Finding } from "./findings";
import { blocksOnPaper } from "./paper";
import { saveReports } from "./saveReports";
import { useThesisSave } from "./thesisFiles";
import { boardIn, itemsIn } from "./thesisWords";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { agreementSentence, buildPrior, clearText, sizeSentences, studyName } from "./priorReport";
import { AGREEING, FOUND, choicesFor, currentComparison, fromChapter, judge, mineOf, newEntry, newQuestion, readComparison, sizeOf, sizeRequest, subjectOf, type Mine, type PriorBoard, type PriorEntry, type PriorQuestion, type PriorStudy } from "./priorStudies";
import type { useOutputs } from "./useOutputs";
import "../styles/desk.css";

/** The table of all studies, which the list begins with. */
const SHEET = "sheet";

const Field: React.FC<{ label: string; value: string; hint?: string; short?: boolean; onChange: (value: string) => void }> = ({ label, value, hint, short, onChange }) => (
  <label className={short ? "field-over dk-short" : "field-over"}>
    <span>{label}</span>
    <input className="input" dir={value ? "auto" : undefined} placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
);

/** Every finding of every saved result, to choose one from. */
const FindingSelect: React.FC<{ label: string; items: OutputItem[]; taken: PriorQuestion[]; onChoose: (item: AnalysisItem, finding: Finding) => void }> = ({ label, items, taken, onChoose }) => {
  const { locale } = useI18n();
  const groups = useMemo(
    () => items.flatMap((item) => (item.kind === "analysis" ? [{ item, all: findingsOf(item.result, locale) }] : [])).filter((g) => g.all.length > 0),
    [items, locale],
  );
  return (
    <label className="field-over">
      <span>{label}</span>
      <select
        className="select"
        value=""
        onChange={(e) => {
          const [g, f] = e.target.value.split(":").map(Number);
          const group = groups[g];
          if (group?.all[f]) onChoose(group.item, group.all[f]);
        }}
      >
        <option value="">{priorText[locale].choose}</option>
        {groups.map(({ item, all }, g) => (
          <optgroup key={item.id} label={titleOf(item, locale)}>
            {all.map((f, i) => (
              <option key={f.key} value={`${g}:${i}`} disabled={taken.some((q) => q.itemId === item.id && q.finding === f.key)}>
                {f.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
};

const SizePart: React.FC<{ mine: Mine; study: PriorStudy; entry: PriorEntry; onChange: (patch: Partial<PriorEntry>) => void }> = ({ mine: { item, finding }, study, entry, onChange }) => {
  const { locale } = useI18n();
  const t = priorText[locale];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const size = sizeOf(item, finding);
  if (!size) return null;
  const asked = sizeRequest(size, entry, study);
  const compared = currentComparison(size, entry, study);
  const groups = finding.names.length >= 3 ? finding.names.slice(-2) : [];
  const people = (at: 0 | 1, value: string) => onChange({ people: at === 0 ? [value, entry.people[1]] : [entry.people[0], value] });

  const compare = async () => {
    if (!asked || !("key" in asked)) return;
    setBusy(true);
    setError(null);
    try {
      onChange({ compared: readComparison(await api.analysePublished(asked.request), asked.key) });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Disclosure title={t.size} defaultOpen={entry.size !== ""}>
      <div className="stack">
        <p className="sheet-meta">{t.sizeWhy}</p>
        <div className="dk-row">
          <Field label={t.sizeName[size.kind]} value={entry.size} onChange={(v) => onChange({ size: v })} />
          {size.kind === "r" ? (
            <Field label={t.people} value={entry.people[0]} hint={study.people} onChange={(v) => people(0, v)} />
          ) : (
            <>
              <Field label={groups[0] ? t.groupPeople(groups[0]) : t.firstGroup} value={entry.people[0]} onChange={(v) => people(0, v)} />
              <Field label={groups[1] ? t.groupPeople(groups[1]) : t.secondGroup} value={entry.people[1]} onChange={(v) => people(1, v)} />
            </>
          )}
        </div>
        {finding.directions && <p className="sheet-meta">{t.sizeSign(finding.directions[1])}</p>}
        {asked && "problem" in asked && <p className="callout callout-warn">{t.problems[asked.problem]}</p>}
        {!compared && (
          <div>
            <button type="button" className="btn btn-sm" onClick={compare} disabled={busy || !asked || "problem" in asked}>
              {busy ? t.comparing : t.compare}
            </button>
          </div>
        )}
        {error !== null && !compared && <p className="callout callout-err" role="alert">{explainError(error, locale)}</p>}
        {compared && (
          <div role="status">
            {sizeSentences(compared, size, judge(finding, entry.found), locale).map((s) => (
              <p key={s}>{s}</p>
            ))}
          </div>
        )}
      </div>
    </Disclosure>
  );
};

/** One study beside a result. A study that is written is one line, and opens again. */
const StudyPart: React.FC<{
  mine: Mine;
  entry: PriorEntry;
  study: PriorStudy;
  open: boolean;
  onOpen: (open: boolean) => void;
  onEntry: (patch: Partial<PriorEntry>) => void;
  onStudy: (patch: Partial<PriorStudy>) => void;
  onRemove: () => void;
}> = ({ mine, entry, study, open, onOpen, onEntry, onStudy, onRemove }) => {
  const { locale } = useI18n();
  const t = priorText[locale];
  const body = useId();
  const { finding } = mine;
  const verdict = mine.changed ? null : judge(finding, entry.found);
  const choices = choicesFor(finding);
  const named = study.name.trim() ? studyName(study, locale) : t.newStudy;
  return (
    <section className="dk-study" aria-label={named}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={body} onClick={() => onOpen(!open)}>
          <ChevronDown size={16} aria-hidden="true" />
          <Mixed>{named}</Mixed>
          {!open && <span className="sheet-meta">{verdict ? t.verdicts[verdict] : t.waiting}</span>}
        </button>
      </h3>
      <div id={body} className="stack dk-body" hidden={!open}>
        {open && (
          <>
            <div className="dk-row">
              <Field label={t.name} hint={t.nameHint} value={study.name} onChange={(name) => onStudy({ name })} />
              <Field label={t.year} short value={study.year} onChange={(year) => onStudy({ year })} />
              <Field label={t.people} short value={study.people} onChange={(people) => onStudy({ people })} />
            </div>
            <div className="dk-row">
              <Field label={t.sample} hint={t.sampleHint} value={study.sample} onChange={(sample) => onStudy({ sample })} />
              <Field label={t.tool} value={study.tool} onChange={(tool) => onStudy({ tool })} />
            </div>
            <label className="field-over">
              <span>{t.foundLabel}</span>
              <select className="select" value={entry.found && choices.includes(entry.found) ? entry.found : ""} onChange={(e) => onEntry({ found: FOUND.find((f) => f === e.target.value) ?? null })}>
                <option value="">{t.chooseFound}</option>
                {choices.map((c) => (
                  <option key={c} value={c}>
                    {foundText(c, finding, locale)}
                  </option>
                ))}
              </select>
            </label>
            {verdict && (
              <p role="status" className="dk-verdict">
                {t.verdicts[verdict]}
              </p>
            )}
            {!mine.changed && <SizePart mine={mine} study={study} entry={entry} onChange={onEntry} />}
            <label className="field-over">
              <span>{t.note}</span>
              <textarea className="textarea" rows={2} dir={entry.note ? "auto" : undefined} placeholder={t.noteHint} value={entry.note} onChange={(e) => onEntry({ note: e.target.value })} />
            </label>
            <div>
              <button type="button" className="btn btn-sm" aria-label={`${t.removeStudy}: ${studyName(study, locale)}`} onClick={onRemove}>
                {t.removeStudy}
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export const PriorStudiesView: React.FC<{
  outputs: ReturnType<typeof useOutputs>;
  data: DatasetSummary | null;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
}> = ({ outputs, data, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const t = priorText[locale];
  const look = useLook();
  const { items, prior: board, setPrior } = outputs;
  const [removed, setRemoved] = useState<{ says: string; undo: (b: PriorBoard) => PriorBoard; at: string } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const top = useRef<HTMLElement | null>(null);
  const { files, save: write, saving, saved, forget } = useThesisSave();
  const { words } = files;
  const reportIn = useCallback((l: "ar" | "en") => buildPrior(boardIn(board, items, words, l), itemsIn(items, words, l), l), [board, items, words]);
  const report = useMemo(() => reportIn(files.shown), [reportIn, files.shown]);
  const page = useMemo(() => blocksOnPaper(report, files.shown), [report, files.shown]);
  const offered = useMemo(() => fromChapter(outputs.chapter, items, board), [outputs.chapter, items, board]);

  const change = (next: Parameters<typeof setPrior>[0]) => {
    forget();
    setPrior(next);
  };
  const editQuestion = (id: string, edit: (q: PriorQuestion) => PriorQuestion) => change((b) => ({ ...b, questions: b.questions.map((q) => (q.id === id ? edit(q) : q)) }));
  const editEntry = (id: string, studyId: string, patch: Partial<PriorEntry>) =>
    editQuestion(id, (q) => ({ ...q, entries: q.entries.map((e) => (e.studyId === studyId ? { ...e, ...patch } : e)) }));
  const editStudy = (id: string, patch: Partial<PriorStudy>) => change((b) => ({ ...b, studies: b.studies.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const goTo = (id: string) => {
    setPicked(id);
    top.current?.scrollIntoView?.({ block: "start" });
  };
  // The studies that are written fold when another one is added.
  const addStudy = (questionId: string) => {
    const study: PriorStudy = { id: crypto.randomUUID(), name: "", year: "", people: "", sample: "", tool: "" };
    setPicked(questionId);
    setOpened({ [`${questionId}:${study.id}`]: true });
    change((b) => ({ studies: [...b.studies, study], questions: b.questions.map((q) => (q.id === questionId ? { ...q, entries: [...q.entries, newEntry(study.id)] } : q)) }));
  };
  const addKnown = (questionId: string, studyId: string) => {
    setPicked(questionId);
    setOpened({ [`${questionId}:${studyId}`]: true });
    editQuestion(questionId, (q) => ({ ...q, entries: [...q.entries, newEntry(studyId)] }));
  };
  const addQuestions = (all: { item: AnalysisItem; finding: Finding }[]) => {
    const added = all.map(({ item, finding }) => newQuestion(item, finding));
    setRemoved(null);
    setPicked(added[0].id);
    change((b) => ({ ...b, questions: [...b.questions, ...added] }));
  };
  const removeStudy = (q: PriorQuestion, entry: PriorEntry) => {
    const at = q.entries.indexOf(entry);
    const back = (x: PriorQuestion) => (x.id === q.id && !x.entries.some((e) => e.studyId === entry.studyId) ? { ...x, entries: [...x.entries.slice(0, at), entry, ...x.entries.slice(at)] } : x);
    setRemoved({ says: t.removedStudy, undo: (b) => ({ ...b, questions: b.questions.map(back) }), at: q.id });
    setPicked(q.id);
    editQuestion(q.id, (x) => ({ ...x, entries: x.entries.filter((e) => e.studyId !== entry.studyId) }));
  };

  const save = (kind: "docx" | "pdf") => write({ title: t.save, name: (l) => priorText[l].open, ext: kind, write: (dest, l, terms) => saveReports(dest, [reportIn(l)], look, 0, terms) });

  const [Back, Forward] = dir === "rtl" ? [ArrowRight, ArrowLeft] : [ArrowLeft, ArrowRight];
  const hasFindings = useMemo(() => items.some((i) => i.kind === "analysis" && findingsOf(i.result, locale).length > 0), [items, locale]);
  const used = new Set(board.questions.flatMap((q) => q.entries.map((e) => e.studyId)));
  const unnamed = board.studies.some((s) => used.has(s.id) && !s.name.trim());

  const questions = board.questions.map((q, index) => {
    const mine = mineOf(q, items, locale);
    const entries = q.entries.flatMap((entry) => {
      const study = board.studies.find((s) => s.id === entry.studyId);
      return study ? [{ entry, study, verdict: mine && !mine.changed ? judge(mine.finding, entry.found) : null }] : [];
    });
    const agree = entries.filter((e) => e.verdict && AGREEING.includes(e.verdict)).length;
    const partly = entries.filter((e) => e.verdict === "partly").length;
    const judged = entries.filter((e) => e.verdict).length;
    return {
      q,
      mine,
      entries,
      title: mine?.finding.label ?? `${t.yours} ${index + 1}`,
      state: !mine || mine.changed ? t.toCheck : t.tally(entries.length, agree, partly, judged - agree - partly),
      complete: judged > 0 && judged === entries.length,
    };
  });
  const hasSheet = (report.blocks ?? []).length > 0;
  // The first result that still waits for a study or an answer, until the person picks one.
  const shown = picked === SHEET && hasSheet ? null : (questions.find((x) => x.q.id === picked) ?? questions.find((x) => !x.complete) ?? (hasSheet ? null : (questions[0] ?? null)));
  const at = questions.findIndex((x) => x === shown);

  const news = removed && (
    <div className="cw-note">
      <div className="callout row-wrap" role="status">
        <span>{removed.says}</span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            change(removed.undo);
            setPicked(removed.at);
            setRemoved(null);
          }}
        >
          {t.undo}
        </button>
      </div>
    </div>
  );

  const setup = (
    <div className="cw-outline">
      <header>
        <button type="button" className="link th-back" onClick={onBack}>
          <Back size={15} aria-hidden="true" /> {t.back}
        </button>
        <h1 className="page-title">{t.title}</h1>
        <p className="sheet-meta">{t.subtitle}</p>
      </header>
      {questions.length === 0 && news}
      {!hasFindings && <p className="callout callout-warn">{t.noResults}</p>}
      {hasFindings && <FindingSelect label={t.addQuestion} items={items} taken={board.questions} onChoose={(item, finding) => addQuestions([{ item, finding }])} />}
      {hasFindings && offered.length > 0 && (
        <div>
          <button type="button" className="btn btn-sm" onClick={() => addQuestions(offered)}>
            <Plus size={15} aria-hidden="true" />
            {t.fromChapter(offered.length)}
          </button>
        </div>
      )}
      {questions.length > 0 && (
        <PickList
          label={t.outline}
          current={shown?.q.id ?? SHEET}
          onPick={goTo}
          groups={[{ picks: hasSheet ? [{ id: SHEET, name: t.sheet }] : [] }, { title: t.outlineTitle, picks: questions.map((x) => ({ id: x.q.id, name: x.title, state: x.state })) }]}
        />
      )}
    </div>
  );

  const questionPage = ({ q, mine, entries, title }: (typeof questions)[number]) => {
    const others = board.studies.filter((s) => s.name.trim() && !q.entries.some((e) => e.studyId === s.id));
    const sentence = mine && !mine.changed && agreementSentence(entries, locale);
    return (
      <article key={q.id} className="stack pick-open" aria-label={title}>
        <div className="dk-top">
          <p className="sheet-meta">{t.place(at + 1, questions.length)}</p>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setRemoved({ says: t.removed, undo: (b) => ({ ...b, questions: [...b.questions.slice(0, at), q, ...b.questions.slice(at)] }), at: q.id });
              setPicked((questions[at + 1] ?? questions[at - 1])?.q.id ?? null);
              change((b) => ({ ...b, questions: b.questions.filter((x) => x.id !== q.id) }));
            }}
          >
            <Trash2 size={15} aria-hidden="true" />
            {t.removeQuestion}
          </button>
        </div>
        <h2 className="pick-title">
          <Mixed>{title}</Mixed>
        </h2>
        {!mine ? (
          <>
            <p className="callout callout-warn">{t.gone}</p>
            {entries.length > 0 && <p><Mixed>{entries.map(({ study }) => studyName(study, locale)).join(locale === "ar" ? "، " : ", ")}</Mixed></p>}
            <FindingSelect
              label={t.addQuestion}
              items={items}
              taken={board.questions}
              // The studies were judged beside another result, so they wait to be confirmed.
              onChoose={(item, finding) => editQuestion(q.id, (x) => ({ ...x, itemId: item.id, finding: finding.key }))}
            />
          </>
        ) : (
          <>
            <div>
              <p>
                {t.yours}: <strong>{clearText(mine.finding, locale)}</strong> <Mixed className="sheet-meta">{mine.finding.stat}</Mixed>
              </p>
              <button type="button" className="link" onClick={() => onShowResult(mine.item.id)}>
                {t.see}
              </button>
            </div>
            <OldNumbers item={mine.item} data={data} />
            {mine.changed && (
              <div className="callout callout-warn row-wrap">
                <span>{t.changed}</span>
                <button type="button" className="btn btn-sm" onClick={() => editQuestion(q.id, (x) => ({ ...x, subject: subjectOf(mine.item.result, mine.finding) }))}>
                  {t.confirm}
                </button>
              </div>
            )}
            {entries.length > 0 && (
              <div className="dk-studies">
                {entries.map(({ entry, study }) => {
                  const key = `${q.id}:${study.id}`;
                  // What is being written stays open when it is complete.
                  const keep = () => {
                    setPicked(q.id);
                    setOpened((all) => ({ ...all, [key]: true }));
                  };
                  return (
                    <StudyPart
                      key={study.id}
                      mine={mine}
                      entry={entry}
                      study={study}
                      open={opened[key] ?? (entries.length === 1 || !study.name.trim() || !entry.found)}
                      onOpen={(on) => setOpened((all) => ({ ...all, [key]: on }))}
                      onEntry={(patch) => {
                        keep();
                        editEntry(q.id, study.id, patch);
                      }}
                      onStudy={(patch) => {
                        keep();
                        editStudy(study.id, patch);
                      }}
                      onRemove={() => removeStudy(q, entry)}
                    />
                  );
                })}
              </div>
            )}
            <div className="dk-row">
              <button type="button" className="btn" onClick={() => addStudy(q.id)}>
                <Plus size={15} aria-hidden="true" />
                {t.addStudy}
              </button>
              {others.length > 0 && (
                <label className="field-over">
                  <span>{t.knownStudy}</span>
                  <select className="select" value="" onChange={(e) => e.target.value && addKnown(q.id, e.target.value)}>
                    <option value="">{t.chooseFound}</option>
                    {others.map((s) => (
                      <option key={s.id} value={s.id}>
                        {studyName(s, locale)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {sentence && <p role="status">{sentence}</p>}
          </>
        )}
        {questions.length > 1 && (
          <div className="pick-move">
            <button type="button" className="btn" onClick={() => goTo(questions[at - 1].q.id)} disabled={at === 0}>
              <Back size={15} aria-hidden="true" />
              {t.previous}
            </button>
            <button type="button" className="btn" onClick={() => goTo(questions[at + 1].q.id)} disabled={at === questions.length - 1}>
              {t.next}
              <Forward size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="stack stack-page an-page">
      <WorkPanes setupLabel={t.outline} setup={setup} strip={t.open} place="prior" alone={questions.length === 0} done={questions.length > 0}>
        {questions.length > 0 && (
          <section ref={top} className={shown ? undefined : "cw-paper"} aria-label={shown ? t.open : t.sheet}>
            <PaperHead
              says={shown ? t.open : t.sheet}
              only={t.only}
              files={hasSheet ? [{ name: "PDF", save: () => void save("pdf") }, { name: t.save, save: () => void save("docx") }] : []}
              saving={saving && t.saving}
              saved={saved}
              savedText={t.saved}
            />
            {news}
            {shown ? (
              questionPage(shown)
            ) : (
              <>
                {unnamed && <p className="cw-note">{t.needName}</p>}
                <PaperPage locale={files.shown} least={LEAST_PAGE}>
                  <ChapterBody report={page} />
                </PaperPage>
              </>
            )}
          </section>
        )}
      </WorkPanes>
    </div>
  );
};
