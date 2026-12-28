import React, { useMemo, useState } from "react";
import { ChartColumn, FileDown, FileSearch, Plus, X } from "lucide-react";
import { api, pickOpenFileDialog, pickResponsesDialog, pickSaveFileDialog } from "../api/client";
import { Mixed } from "../components/Mixed";
import { ReportBody } from "../components/ReportBody";
import { SavedFiles, fileNameOf } from "../components/SavedFiles";
import { useI18n } from "../i18n";
import { answerSheetText, explainSheetError } from "../i18n/answerSheet";
import { isolated } from "../i18n/direction";
import type { Dictionary, SheetCheck } from "../types/answerSheet";
import { goneScales, sheetOf, withScale, type SheetForm } from "./answerSheet";
import { sheetFindings } from "./sheetCheck";
import type { Planning } from "./usePlanning";

/** Makes the empty sheet for the answers of a study with everything that its columns mean, and looks at a filled one. */
export const AnswerSheetPanel: React.FC<{ planning: Planning; onAnalyse: (path: string) => void }> = ({ planning, onAnalyse }) => {
  const { locale } = useI18n();
  const t = answerSheetText[locale];
  const { sheet: form, changeSheet: change, library } = planning;
  const [saved, setSaved] = useState<string | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const made = useMemo(() => form && library && sheetOf(form, library, locale), [form, library, locale]);
  if (!form || !library || !made) return null;

  const set = (patch: Partial<SheetForm>) => {
    setSaved(null);
    setFailed(null);
    change(patch);
  };
  const save = async (ext: "xlsx" | "csv" | "json") => {
    if (!("sheet" in made)) return;
    setSaved(null);
    setFailed(null);
    setSaving(true);
    try {
      const name = ext === "json" ? t.dictionaryName : t.fileName;
      const dest = await pickSaveFileDialog(ext === "json" ? t.saveDictionary : t.sheetName, `${name}.${ext}`, ext, ext === "xlsx" ? "Excel" : ext.toUpperCase());
      if (!dest) return;
      await api.saveAnswerSheet(dest, made.sheet);
      setSaved(dest);
    } catch (e) {
      setFailed(e);
    } finally {
      setSaving(false);
    }
  };
  const setGroup = (i: number, patch: Partial<SheetForm["groups"][number]>) => set({ groups: form.groups.map((g, j) => (j === i ? { ...g, ...patch } : g)) });
  const nameField = (key: "person" | "pair" | "role" | "place") => (
    <label className="row-wrap sheet-meta">
      {key === "role" ? t.roleName : t.columnName}
      <input className="input" value={form[key] ?? ""} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  );
  const isWhole = "sheet" in made;
  const gone = goneScales(form, library);
  const touched = form.scales.length + form.groups.length > 0;

  return (
    <div className="stack stack-page">
      <section className="sheet stack" aria-label={t.sheetName}>
        <p>{t.hint}</p>
        <fieldset className="da-field stack">
          <legend>{t.scales}</legend>
          {library.length === 0 && (
            <div className="row-wrap">
              <span className="sheet-meta">{t.noScales}</span>
              <button type="button" className="btn btn-sm" onClick={() => planning.setTab("scales")}>{t.toLibrary}</button>
            </div>
          )}
          {library.map((s) => (
            <label key={s.id} className="da-check">
              <input type="checkbox" checked={form.scales.some((x) => x.id === s.id)} onChange={(e) => set({ scales: e.target.checked ? withScale(form.scales, s.id) : form.scales.filter((x) => x.id !== s.id) })} />
              <span>
                <Mixed>{s.name}</Mixed> <span className="sheet-meta">{t.scaleItems(s.axes.flatMap((a) => a.items).length)}</span>
              </span>
            </label>
          ))}
          {gone.length > 0 && (
            <div className="callout callout-warn">
              <div className="callout-lines">
                <p>{t.goneScales(gone.map((s) => s.letter).join(locale === "ar" ? "، " : ", "))}</p>
                <button type="button" className="btn btn-sm" onClick={() => set({ scales: form.scales.filter((x) => !gone.some((s) => s.id === x.id)) })}>{t.forget}</button>
              </div>
            </div>
          )}
        </fieldset>
        <fieldset className="da-field stack">
          <legend>{t.who}</legend>
          <label className="da-check">
            <input type="checkbox" checked={form.person !== null} onChange={(e) => set({ person: e.target.checked ? t.names.person : null })} />
            <span>{t.person} <span className="sheet-meta">{t.personHint}</span></span>
          </label>
          {form.person !== null && nameField("person")}
          <label className="da-check">
            <input type="checkbox" checked={form.pair !== null} onChange={(e) => set({ pair: e.target.checked ? t.names.pair : null, role: form.role || t.names.role })} />
            <span>{t.pair}</span>
          </label>
          {form.pair !== null && (
            <>
              {nameField("pair")}
              {nameField("role")}
              <div className="row-wrap">
                <span className="sheet-meta">{t.roles}</span>
                {([0, 1] as const).map((i) => (
                  <input key={i} className="input" aria-label={i === 0 ? t.first : t.second} placeholder={i === 0 ? t.first : t.second} value={form.roles[i]} onChange={(e) => set({ roles: i === 0 ? [e.target.value, form.roles[1]] : [form.roles[0], e.target.value] })} />
                ))}
              </div>
            </>
          )}
          <label className="da-check">
            <input type="checkbox" checked={form.place !== null} onChange={(e) => set({ place: e.target.checked ? t.names.place : null })} />
            <span>{t.place}</span>
          </label>
          {form.place !== null && nameField("place")}
          {(form.person !== null || form.pair !== null) && (
            <label className="row-wrap sheet-meta">
              {form.pair !== null ? t.count.pairs : t.count.people}
              <input className="input pl-number" inputMode="numeric" dir="ltr" value={form.count} onChange={(e) => set({ count: e.target.value })} />
            </label>
          )}
        </fieldset>
        <fieldset className="da-field stack">
          <legend>{t.groups}</legend>
          <p className="sheet-meta">{t.groupsHint}</p>
          {form.groups.length > 0 && (
            <div className="pl-parts">
              {form.groups.map((g, i) => (
                <fieldset key={i} className="pl-axis stack">
                  <legend>{t.group(i + 1)}</legend>
                  <label className="da-field">
                    <span className="field-label">{t.groupName}</span>
                    <input className="input" value={g.name} onChange={(e) => setGroup(i, { name: e.target.value })} />
                  </label>
                  <label className="da-field">
                    <span className="field-label">{t.groupAnswers}</span>
                    <textarea className="input pl-levels" rows={4} dir={/\p{L}/u.test(g.answers) ? "auto" : undefined} value={g.answers} onChange={(e) => setGroup(i, { answers: e.target.value })} />
                  </label>
                  <button type="button" className="btn btn-sm pl-remove" aria-label={t.removeGroup(i + 1)} title={t.removeGroup(i + 1)} onClick={() => set({ groups: form.groups.filter((_, j) => j !== i) })}>
                    <X size={14} aria-hidden="true" />
                  </button>
                </fieldset>
              ))}
            </div>
          )}
          <div>
            <button type="button" className="btn btn-sm" onClick={() => set({ groups: [...form.groups, { name: "", answers: "" }] })}>
              <Plus size={14} aria-hidden="true" />
              {t.addGroup}
            </button>
          </div>
        </fieldset>
        <label className="row-wrap sheet-meta">
          {t.noAnswer}
          <input className="input pl-number" inputMode="numeric" dir="ltr" value={form.noAnswer} onChange={(e) => set({ noAnswer: e.target.value })} />
          {t.noAnswerHint}
        </label>
        {"problem" in made ? (
          <p className={touched ? "callout callout-warn" : "sheet-meta"} role="status">
            {t.problems[made.problem]} {made.at && <Mixed>{made.at}</Mixed>}
          </p>
        ) : (
          <details>
            <summary className="pl-summary">{t.columns}: {t.summary(made.sheet.dictionary.columns.length, made.sheet.rows.length)}</summary>
            <ReportBody report={{ locale, title: t.columns, paragraphs: [], footnotes: [], tables: [{ title: "", headers: made.sheet.meanings[0], rows: made.sheet.meanings.slice(1) }] }} />
          </details>
        )}
        <div className="row-wrap">
          {([["xlsx", t.saveSheet], ["csv", t.saveCsv], ["json", t.saveDictionary]] as const).map(([ext, label], i) => (
            <button key={ext} type="button" className={i === 0 ? "btn btn-primary" : "btn"} disabled={!isWhole || saving || !api.isTauri()} onClick={() => save(ext)}>
              <FileDown size={15} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <p className="sheet-meta">{t.saveHint}</p>
        {saved && <SavedFiles files={[saved]} />}
        {failed !== null && <p className="callout callout-err" role="alert">{explainSheetError(failed, locale)}</p>}
      </section>
      <FilledSheet own={isWhole ? made.sheet.dictionary : null} onAnalyse={onAnalyse} />
    </div>
  );
};

const FilledSheet: React.FC<{ own: Dictionary | null; onAnalyse: (path: string) => void }> = ({ own, onAnalyse }) => {
  const { locale } = useI18n();
  const t = answerSheetText[locale].check;
  const [other, setOther] = useState<{ name: string; dictionary: Dictionary } | null>(null);
  const [found, setFound] = useState<{ path: string; by: string; check: SheetCheck } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const [fromFile, setFromFile] = useState(false);
  const dictionary = fromFile ? (other?.dictionary ?? null) : own;
  const by = JSON.stringify(dictionary);
  // What was said about another study is no word about this one.
  const shown = found && found.by === by ? found : null;

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setFailed(null);
    try {
      await work();
    } catch (e) {
      setFound(null);
      setFailed(e);
    } finally {
      setBusy(false);
    }
  };
  const look = (path: string, page: string | null) =>
    attempt(async () => {
      if (dictionary) setFound({ path, by, check: await api.checkAnswerSheet(path, page, dictionary) });
    });
  const choose = async () => {
    const path = await pickResponsesDialog(t.choose);
    if (path) await look(path, null);
  };
  const chooseMeanings = async () => {
    const path = await pickOpenFileDialog(t.chooseFile, "json");
    if (path) await attempt(async () => setOther({ name: fileNameOf(path), dictionary: await api.openDictionary(path) }));
  };
  const says = useMemo(() => found && sheetFindings(found.check, locale), [found, locale]);
  const lines = (title: string, all: string[], look: string) =>
    all.length > 0 && (
      <div className={`callout ${look}`}>
        <div className="callout-lines">
          <p><strong>{title}</strong></p>
          <ul>{all.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      </div>
    );
  return (
    <section className="sheet stack" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      <fieldset className="da-field">
        <legend>{t.from}</legend>
        <label className="da-check">
          <input type="radio" name="sheet-by" checked={!fromFile} onChange={() => setFromFile(false)} />
          <span>{t.here}</span>
        </label>
        <label className="da-check">
          <input type="radio" name="sheet-by" checked={fromFile} onChange={() => setFromFile(true)} />
          <span>{t.file}</span>
        </label>
        {fromFile && (
          <div className="row-wrap">
            {other && <span className="sheet-meta">{t.using(isolated(other.name, locale), other.dictionary.columns.length)}</span>}
            <button type="button" className="btn btn-sm" disabled={busy || !api.isTauri()} onClick={chooseMeanings}>{other ? t.anotherFile : t.chooseFile}</button>
          </div>
        )}
      </fieldset>
      <div className="row-wrap">
        <button type="button" className="btn" disabled={busy || !dictionary || !api.isTauri()} onClick={choose}>
          <FileSearch size={15} aria-hidden="true" />
          {t.choose}
        </button>
        {busy && <span role="status">{t.reading}</span>}
      </div>
      {failed !== null && <p className="callout callout-err" role="alert">{explainSheetError(failed, locale)}</p>}
      {shown && says && (
        <div className="stack" role="status">
          <div className="row-wrap">
            <strong>{isolated(shown.check.fileName, locale)}</strong>
            <span className="sheet-meta">
              {t.rows(shown.check.rows)}
              {shown.check.pairs !== null && `${locale === "ar" ? "، " : ", "}${t.pairs(shown.check.pairs)}`}
            </span>
            {shown.check.sheets.length > 1 && (
              <label className="row-wrap sheet-meta">
                {t.page}
                <select className="select" value={shown.check.sheet ?? ""} disabled={busy} onChange={(e) => look(shown.path, e.target.value)}>
                  {shown.check.sheets.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            )}
          </div>
          {says.mend.length === 0 && (says.know.length === 0 ? <p className="callout callout-ok">{t.fine}</p> : <p>{t.nearly}</p>)}
          {lines(t.toMend, says.mend, "callout-warn")}
          {lines(t.toKnow, says.know, "")}
          <p className="sheet-meta">{t.analyseHint}</p>
          <div>
            <button type="button" className="btn" disabled={busy} onClick={() => onAnalyse(shown.path)}>
              <ChartColumn size={15} aria-hidden="true" />
              {t.analyse}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
