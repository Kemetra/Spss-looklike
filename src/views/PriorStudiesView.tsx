import React, { useCallback, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, FileDown, Plus, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { ChapterBody } from "../components/ChapterBody";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { OldNumbers } from "../components/OldNumbers";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { explainOutputError } from "../i18n/outputs";
import { foundText, priorText } from "../i18n/priorStudies";
import { useLook } from "../look";
import type { DatasetSummary } from "../types/dataAnalysis";
import { findingsOf, type Finding } from "./findings";
import { saveReports } from "./saveReports";
import { FileLanguagePicker, FilePreview, useThesisFiles } from "./thesisFiles";
import { boardIn, itemsIn } from "./thesisWords";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { agreementSentence, buildPrior, clearText, sizeSentences, studyName } from "./priorReport";
import { FOUND, choicesFor, currentComparison, fromChapter, judge, mineOf, newEntry, newQuestion, readComparison, sizeOf, sizeRequest, subjectOf, type Mine, type PriorEntry, type PriorQuestion, type PriorStudy } from "./priorStudies";
import type { useOutputs } from "./useOutputs";
import "../styles/desk.css";

const Field: React.FC<{ label: string; value: string; hint?: string; short?: boolean; onChange: (value: string) => void }> = ({ label, value, hint, short, onChange }) => (
  <label className={short ? "da-field dk-short" : "da-field"}>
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
    <label className="da-field">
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
  const [removed, setRemoved] = useState<{ question: PriorQuestion; index: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ file: string } | { error: unknown } | null>(null);
  const files = useThesisFiles();
  const { words } = files;
  const reportIn = useCallback((l: "ar" | "en") => buildPrior(boardIn(board, items, words, l), itemsIn(items, words, l), l), [board, items, words]);
  const report = useMemo(() => reportIn(files.shown), [reportIn, files.shown]);
  const offered = useMemo(() => fromChapter(outputs.chapter, items, board), [outputs.chapter, items, board]);

  const change = (next: Parameters<typeof setPrior>[0]) => {
    setSaved(null);
    setPrior(next);
  };
  const editQuestion = (id: string, edit: (q: PriorQuestion) => PriorQuestion) => change((b) => ({ ...b, questions: b.questions.map((q) => (q.id === id ? edit(q) : q)) }));
  const editEntry = (id: string, studyId: string, patch: Partial<PriorEntry>) =>
    editQuestion(id, (q) => ({ ...q, entries: q.entries.map((e) => (e.studyId === studyId ? { ...e, ...patch } : e)) }));
  const editStudy = (id: string, patch: Partial<PriorStudy>) => change((b) => ({ ...b, studies: b.studies.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const addStudy = (questionId: string) => {
    const study: PriorStudy = { id: crypto.randomUUID(), name: "", year: "", people: "", sample: "", tool: "" };
    change((b) => ({ studies: [...b.studies, study], questions: b.questions.map((q) => (q.id === questionId ? { ...q, entries: [...q.entries, newEntry(study.id)] } : q)) }));
  };
  const addQuestions = (all: { item: AnalysisItem; finding: Finding }[]) => {
    setRemoved(null);
    change((b) => ({ ...b, questions: [...b.questions, ...all.map(({ item, finding }) => newQuestion(item, finding))] }));
  };

  const save = async (kind: "docx" | "pdf") => {
    setSaving(true);
    try {
      const file = await files.save({ title: t.save, name: (l) => priorText[l].open, ext: kind, write: (dest, l, terms) => saveReports(dest, [reportIn(l)], look, 0, terms) });
      if (file) setSaved({ file });
    } catch (error) {
      setSaved({ error });
    } finally {
      setSaving(false);
    }
  };

  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  const hasFindings = useMemo(() => items.some((i) => i.kind === "analysis" && findingsOf(i.result, locale).length > 0), [items, locale]);
  const used = new Set(board.questions.flatMap((q) => q.entries.map((e) => e.studyId)));
  const unnamed = board.studies.some((s) => used.has(s.id) && !s.name.trim());

  const entryCard = (q: PriorQuestion, mine: Mine, entry: PriorEntry, study: PriorStudy) => {
    const { finding } = mine;
    const verdict = mine.changed ? null : judge(finding, entry.found);
    const edit = (patch: Partial<PriorEntry>) => editEntry(q.id, study.id, patch);
    const choices = choicesFor(finding);
    return (
      <fieldset key={study.id} className="dk-study stack">
        <legend className="sr-only">{studyName(study, locale)}</legend>
        <div className="dk-row">
          <Field label={t.name} hint={t.nameHint} value={study.name} onChange={(name) => editStudy(study.id, { name })} />
          <Field label={t.year} short value={study.year} onChange={(year) => editStudy(study.id, { year })} />
          <Field label={t.people} short value={study.people} onChange={(people) => editStudy(study.id, { people })} />
        </div>
        <div className="dk-row">
          <Field label={t.sample} hint={t.sampleHint} value={study.sample} onChange={(sample) => editStudy(study.id, { sample })} />
          <Field label={t.tool} value={study.tool} onChange={(tool) => editStudy(study.id, { tool })} />
        </div>
        <label className="da-field">
          <span>{t.foundLabel}</span>
          <select className="select" value={entry.found && choices.includes(entry.found) ? entry.found : ""} onChange={(e) => edit({ found: FOUND.find((f) => f === e.target.value) ?? null })}>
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
        {!mine.changed && <SizePart mine={mine} study={study} entry={entry} onChange={edit} />}
        <label className="da-field">
          <span>{t.note}</span>
          <textarea className="textarea" rows={2} dir={entry.note ? "auto" : undefined} placeholder={t.noteHint} value={entry.note} onChange={(e) => edit({ note: e.target.value })} />
        </label>
        <div>
          <button type="button" className="btn btn-sm" aria-label={`${t.removeStudy}: ${studyName(study, locale)}`} onClick={() => editQuestion(q.id, (x) => ({ ...x, entries: x.entries.filter((e) => e !== entry) }))}>
            {t.removeStudy}
          </button>
        </div>
      </fieldset>
    );
  };

  return (
    <div className="stack stack-page dk-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {t.back}
          </button>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      {!hasFindings && <p className="callout callout-warn">{t.noResults}</p>}
      {hasFindings && (
        <section className="sheet stack">
          <FindingSelect label={t.addQuestion} items={items} taken={board.questions} onChoose={(item, finding) => addQuestions([{ item, finding }])} />
          {offered.length > 0 && (
            <div>
              <button type="button" className="btn" onClick={() => addQuestions(offered)}>
                <Plus size={15} aria-hidden="true" />
                {t.fromChapter(offered.length)}
              </button>
            </div>
          )}
        </section>
      )}

      {removed && (
        <div className="callout row-wrap" role="status">
          <span>{t.removed}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              change((b) => ({ ...b, questions: [...b.questions.slice(0, removed.index), removed.question, ...b.questions.slice(removed.index)] }));
              setRemoved(null);
            }}
          >
            {t.undo}
          </button>
        </div>
      )}

      {board.questions.map((q, index) => {
        const mine = mineOf(q, items, locale);
        const entries = q.entries.flatMap((entry) => {
          const study = board.studies.find((s) => s.id === entry.studyId);
          return study ? [{ entry, study }] : [];
        });
        const others = board.studies.filter((s) => s.name.trim() && !q.entries.some((e) => e.studyId === s.id));
        const sentence = mine && !mine.changed && agreementSentence(entries.map(({ entry, study }) => ({ study, verdict: judge(mine.finding, entry.found) })), locale);
        const title = mine?.finding.label ?? `${t.yours} ${index + 1}`;
        return (
          <article key={q.id} className="sheet stack" aria-label={title}>
            <div className="out-head">
              <h2 className="sheet-title ch-name">
                <Mixed>{title}</Mixed>
              </h2>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setRemoved({ question: q, index });
                  change((b) => ({ ...b, questions: b.questions.filter((x) => x.id !== q.id) }));
                }}
              >
                <Trash2 size={15} aria-hidden="true" />
                {t.removeQuestion}
              </button>
            </div>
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
                {entries.map(({ entry, study }) => entryCard(q, mine, entry, study))}
                <div className="dk-row">
                  <button type="button" className="btn" onClick={() => addStudy(q.id)}>
                    <Plus size={15} aria-hidden="true" />
                    {t.addStudy}
                  </button>
                  {others.length > 0 && (
                    <label className="da-field">
                      <span>{t.knownStudy}</span>
                      <select className="select" value="" onChange={(e) => e.target.value && editQuestion(q.id, (x) => ({ ...x, entries: [...x.entries, newEntry(e.target.value)] }))}>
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
          </article>
        );
      })}

      {(report.blocks ?? []).length > 0 && (
        <section className="sheet stack">
          <h2 className="sheet-title">{t.sheet}</h2>
          {unnamed && <p>{t.needName}</p>}
          <FileLanguagePicker />
          {api.isTauri() && (
            <div className="row-wrap">
              <button type="button" className="btn btn-primary" onClick={() => save("docx")} disabled={saving}>
                <FileDown size={15} aria-hidden="true" />
                {saving ? t.saving : t.save}
              </button>
              <button type="button" className="btn" onClick={() => save("pdf")} disabled={saving}>
                <FileDown size={16} aria-hidden="true" />
                PDF
              </button>
            </div>
          )}
          {saved && ("file" in saved ? (
            <p role="status">{t.saved(saved.file)}</p>
          ) : (
            <p className="callout callout-err" role="alert">{explainOutputError(saved.error, locale)}</p>
          ))}
          <Disclosure title={t.preview}>
            <FilePreview locale={files.shown}>
              <ChapterBody report={report} />
            </FilePreview>
          </Disclosure>
        </section>
      )}
    </div>
  );
};
