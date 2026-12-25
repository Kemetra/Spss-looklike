import React, { useState } from "react";
import { ArrowDown, ArrowUp, ChartColumn, ChartNoAxesGantt, Code2, Ellipsis, FileDown, FileInput, FilePlus2, FolderOpen, GitCompare, Repeat, Save, StickyNote, Trash2 } from "lucide-react";
import { Menu } from "../components/Menu";
import { api, pickOpenFileDialog, pickSaveFileDialog } from "../api/client";
import { Comparison } from "../components/Comparison";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { LookPicker } from "../components/LookPicker";
import { Disclosure } from "../components/Disclosure";
import { EffectForest } from "../components/EffectForest";
import { RText } from "../components/RText";
import { ReportBody } from "../components/ReportBody";
import { SpssOutputBody } from "../components/SpssOutputBody";
import { ScriptBody, ScriptFacts } from "../components/ScriptOutput";
import { useI18n } from "../i18n";
import { chapterText } from "../i18n/chapter";
import { explainOutputError, outputsText } from "../i18n/outputs";
import { rCodeText } from "../i18n/rCode";
import { repeatText } from "../i18n/repeat";
import { scriptText } from "../i18n/scripts";
import { versionsText } from "../i18n/versions";
import { spssFilesText } from "../i18n/spssFiles";
import { numberTables, useLook } from "../look";
import { buildReport } from "./analysisReport";
import { FileLanguagePicker, useItemsShown, useReport, useTerms, useThesisFiles } from "./thesisFiles";
import { itemsIn, setName } from "./thesisWords";
import { FILE_KINDS, lookFor, saveReports, type FileKind } from "./saveReports";
import { cleanFileName, figuresBefore, hasPeople, reportsOf, tablesBefore, titleOf } from "./outputExport";
import { isItemOutOfDate, isOutOfDate, type OutputItem } from "./outputs";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";
import { RCodePanel } from "./RCodePanel";
import { NextSteps } from "../components/NextSteps";
import { isLinked } from "./chapter";
import type { StepPage } from "./nextSteps";
import type { useTheses } from "./useTheses";
import "../styles/ease.css";
import { RepeatPanel } from "./RepeatPanel";
import type { useRepeat } from "./useRepeat";
import "../styles/outputs.css";
import "../styles/scripts.css";

type Outputs = ReturnType<typeof useOutputs>;
const EXTENSION = "tsout";

const tableId = (item: OutputItem, index: number) => `output-${item.id}-${index}`;

const tableTitles = (item: OutputItem, locale: "ar" | "en"): string[] =>
  item.kind === "analysis"
    ? buildReport(item.result, locale).tables.map((table) => table.title)
    : item.kind === "spss"
      ? item.output.parts.flatMap((p) => (p.type === "table" ? [p.title] : []))
      : [];

/** The list at the side: every item, and the tables of the one that is open. */
export const OutputsList: React.FC<{ outputs: Outputs }> = ({ outputs }) => {
  const { locale, tx } = useI18n();
  const t = outputsText[locale];
  const { select, selected } = outputs;
  const items = useItemsShown(outputs.items);
  const terms = useTerms(locale);
  return (
    <>
      <div className="out-list-head">
        <h2 className="outline-group">{t.listTitle}</h2>
        <button type="button" className="btn btn-sm" aria-label={t.addNote} onClick={() => outputs.addText()}>
          <StickyNote size={15} aria-hidden="true" />
          {tx("Note", "ملاحظة")}
        </button>
      </div>
      {items.map((item) => (
        <React.Fragment key={item.id}>
          <button type="button" className="outline-item" aria-current={item.id === selected?.id ? "page" : undefined} onClick={() => select(item.id)}>
            {item.kind === "text" ? <StickyNote size={15} aria-hidden="true" /> : item.kind === "script" ? <Code2 size={15} aria-hidden="true" /> : <ChartColumn size={15} aria-hidden="true" />}
            <bdi>{terms(titleOf(item, locale))}</bdi>
          </button>
          {item.id === selected?.id &&
            tableTitles(item, locale).map((title, i) => (
              <button
                key={i}
                type="button"
                className="outline-item out-table"
                onClick={() => document.getElementById(tableId(item, i))?.scrollIntoView({ block: "start" })}
              >
                <bdi>{terms(title)}</bdi>
              </button>
            ))}
        </React.Fragment>
      ))}
    </>
  );
};

/** Whether the page for a browser also shows the answers and scores of each person. Remembered on this computer. */
const PEOPLE_KEY = "thesis-studio-page-people";
const withPeople = () => {
  try {
    return localStorage.getItem(PEOPLE_KEY) !== "no";
  } catch {
    return true;
  }
};
const keepPeople = (yes: boolean) => {
  try {
    localStorage.setItem(PEOPLE_KEY, yes ? "yes" : "no");
  } catch {
    // It holds until the program closes.
  }
};

export const OutputsView: React.FC<{
  outputs: Outputs;
  analysis: ReturnType<typeof useDataAnalysis>;
  repeat: ReturnType<typeof useRepeat>;
  onAnalyse: () => void;
  onVersions: () => void;
  onPage: (page: StepPage) => void;
  /** Opening another file changes the thesis, with its data. */
  theses: ReturnType<typeof useTheses>;
}> = ({ outputs, analysis, repeat, onAnalyse, onVersions, onPage, theses }) => {
  const { locale, tx } = useI18n();
  const t = outputsText[locale];
  const { items, selected, removed, path, unsaved, error, busy, work } = outputs;
  /** What waits until the person agrees to lose unsaved changes. */
  const [asked, setAsked] = useState<(() => void) | null>(null);
  const [repeating, setRepeating] = useState(repeat.state !== "idle");
  const [effects, setEffects] = useState(false);
  /** Repeated results still go to this list, so another list must not take its place. */
  const listBusy = busy || repeat.state === "running";
  const [dataMissing, setDataMissing] = useState(false);
  const fileName = path?.split(/[\\/]/).pop() ?? "";
  const index = items.findIndex((i) => i.id === selected?.id);
  const look = useLook();

  const save = async (again: boolean) => {
    const dest = again && path ? path : await pickSaveFileDialog(t.save, path ?? `${t.defaultName}.${EXTENSION}`, EXTENSION, t.fileKind);
    if (dest) await outputs.saveTo(dest, analysis.snapshot());
  };
  const openData = async (saved: NonNullable<typeof work>) => setDataMissing(!(await analysis.continueWith(saved)));
  /** Work that stays when the list has no result. */
  const hasOtherWork = outputs.chapter !== null || outputs.comments.length > 0 || outputs.prior.questions.length > 0 || outputs.words.names.length + outputs.words.terms.length > 0;
  const orAsk = (action: () => void) => () => (unsaved && (items.length > 0 || hasOtherWork) ? setAsked(() => action) : action());

  /** The entry whose R code is open. */
  const [codeOf, setCodeOf] = useState<string | null>(null);
  const [exported, setExported] = useState<{ file: string } | { error: unknown } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [people, setPeople] = useState(withPeople);
  const files = useThesisFiles();
  const terms = useTerms(locale);
  const shownItems = useItemsShown(items);
  const shown = shownItems.find((i) => i.id === selected?.id) ?? null;
  const shownTitle = shown ? titleOf(shown, locale) : "";
  const report = useReport(selected?.kind === "analysis" ? selected.result : null);
  /** A title that has a translation keeps the one of the other language. */
  const rename = (item: OutputItem, title: string) => {
    const pair = files.words.names.find((n) => n.name === item.title);
    if (item.title && pair?.[locale] && title.trim()) outputs.setWords(setName(files.words, item.title, locale, title.trim()));
    else outputs.rename(item.id, title);
  };
  const exportTo = async (which: OutputItem[], name: (locale: "ar" | "en") => string, ext: FileKind) => {
    setExporting(true);
    try {
      const file = await files.save({
        title: t.exportTitle,
        name: (l) => cleanFileName(name(l)) || outputsText[l].defaultName,
        ext,
        write: (dest, l, say) => saveReports(dest, reportsOf(itemsIn(which, files.words, l), l, lookFor(ext, look), tablesBefore(items, which[0].id, l), ext === "html", people), lookFor(ext, look), figuresBefore(items, which[0].id, l), say),
      });
      if (file) setExported({ file });
    } catch (e) {
      setExported({ error: e });
    } finally {
      setExporting(false);
    }
  };
  const exportButtons = (label: string, which: OutputItem[], name: (locale: "ar" | "en") => string) =>
    api.isTauri() && (
      <div className="row-wrap" role="group" aria-label={label}>
        <span className="sheet-meta">{label}</span>
        {(Object.keys(FILE_KINDS) as FileKind[]).map((ext) => (
          <button key={ext} type="button" className="btn btn-sm" onClick={() => exportTo(which, name, ext)} disabled={exporting}>
            <FileDown size={15} aria-hidden="true" />
            {FILE_KINDS[ext]}
          </button>
        ))}
      </div>
    );

  const openButton = api.isTauri() && (
    <button type="button" className="btn" onClick={() => {
        setDataMissing(false);
        theses.pick();
      }} disabled={listBusy}>
      <FolderOpen size={15} aria-hidden="true" />
      {t.open}
    </button>
  );
  const openSpss = async () => {
    const file = await pickOpenFileDialog(spssFilesText[locale].open, "spv", spssFilesText[locale].trial.outputKind);
    if (file) await outputs.addSpss(file);
  };
  const spssButton = api.isTauri() && (
    <button type="button" className="btn" onClick={openSpss} disabled={listBusy} title={spssFilesText[locale].openHint}>
      <FileInput size={15} aria-hidden="true" />
      {spssFilesText[locale].open}
    </button>
  );
  const saveButton = api.isTauri() && (
    <button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={busy} title={t.saveNote}>
      <Save size={15} aria-hidden="true" />
      {busy ? t.saving : t.save}
    </button>
  );
  const otherData = work && analysis.data?.sha256 !== work.sha256;

  return (
    <div className="stack stack-page">
      {/* The menu names the page already, so with results on it the title is only for a screen reader. */}
      <div className={items.length > 0 ? "sr-only" : "page-header"}>
        <div>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainOutputError(error, locale)}
        </p>
      )}
      {dataMissing && <p className="callout callout-warn">{t.dataMissing}</p>}

      {removed && (
        <div className="callout row-wrap" role="status">
          <span>{t.removed(titleOf(removed.item, locale))}</span>
          <button type="button" className="btn btn-sm" onClick={outputs.undoRemove}>
            {t.undo}
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <section className="sheet da-open">
          <h2 className="sheet-title">{t.emptyTitle}</h2>
          <p>{t.empty}</p>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={onAnalyse}>
              {t.toData}
            </button>
            {openButton}
            {spssButton}
          </div>
          {api.isTauri() && <p className="sheet-meta">{spssFilesText[locale].openHint}</p>}
          {hasOtherWork && saveButton && <div className="row-wrap">{saveButton}</div>}
        </section>
      ) : (
        <section className="stack out-tools">
          <div className="row-wrap">
            {saveButton}
            {api.isTauri() && path && (
              <button type="button" className="btn" onClick={() => save(false)} disabled={busy}>
                {t.saveAs}
              </button>
            )}
            {api.isTauri() && (
              <Menu icon={<FileDown size={15} aria-hidden="true" />} label={tx("Export all", "صدّر الكل")}>
                {(Object.keys(FILE_KINDS) as FileKind[]).map((ext) => (
                  <button key={ext} type="button" className="btn" disabled={exporting} onClick={() => exportTo(items, (l) => fileName.replace(/\.[^.]+$/, "") || outputsText[l].defaultName, ext)}>
                    <FileDown size={15} aria-hidden="true" />
                    {FILE_KINDS[ext]}
                  </button>
                ))}
              </Menu>
            )}
            {api.isTauri() && hasPeople(items) && (
              <label className="check-row">
                <input type="checkbox" checked={people} onChange={(e) => (setPeople(e.target.checked), keepPeople(e.target.checked))} />
                {t.people}
              </label>
            )}
            <Menu icon={<Ellipsis size={16} aria-hidden="true" />} label={tx("More", "المزيد")}>
              {openButton}
              {spssButton}
              <button type="button" className="btn" onClick={orAsk(outputs.startEmpty)} disabled={listBusy}>
                <FilePlus2 size={15} aria-hidden="true" />
                {t.startEmpty}
              </button>
              {items.some((i) => i.kind === "analysis") && (
                <>
                  <button type="button" className="btn" onClick={() => setEffects(true)} disabled={effects}>
                    <ChartNoAxesGantt size={15} aria-hidden="true" />
                    {t.effects.open}
                  </button>
                  <button type="button" className="btn" onClick={() => setRepeating(true)} disabled={repeating}>
                    <Repeat size={15} aria-hidden="true" />
                    {repeatText[locale].open}
                  </button>
                  <button type="button" className="btn" onClick={onVersions}>
                    <GitCompare size={15} aria-hidden="true" />
                    {versionsText[locale].open}
                  </button>
                </>
              )}
            </Menu>
            <LookPicker />
            {api.isTauri() && <FileLanguagePicker />}
            <span className="sheet-meta out-saved" role="status">{!path ? t.notInFile : unsaved ? t.changed(fileName) : t.inFile(fileName)}</span>
          </div>
          {exported && ("file" in exported ? (
            <p className="sheet-meta" role="status">{t.exported(exported.file)}</p>
          ) : (
            <p className="callout callout-err" role="alert">{explainOutputError(exported.error, locale)}</p>
          ))}
          {otherData && (
            <div className="row-wrap sheet-meta">
              <span>{t.dataFrom(work.fileName)}</span>
              <button type="button" className="btn btn-sm" onClick={() => openData(work)} disabled={analysis.busy !== null}>
                {t.openData}
              </button>
            </div>
          )}
        </section>
      )}

      {effects && items.length > 0 && <EffectForest items={shownItems} onClose={() => setEffects(false)} />}
      {repeating && items.length > 0 && <RepeatPanel items={items} repeat={repeat} onClose={() => setRepeating(false)} />}

      {selected && (
        <section className="sheet stack" aria-label={shownTitle} key={selected.id}>
          <div className="out-head">
            <input
              className="input out-title"
              aria-label={t.rename}
              defaultValue={terms(shownTitle)}
              key={terms(shownTitle)}
              onBlur={(e) => {
                if (e.target.value !== terms(shownTitle)) rename(selected, e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <div className="out-acts">
              <button type="button" className="btn btn-sm" aria-label={t.up} title={t.up} onClick={() => outputs.move(selected.id, -1)} disabled={index === 0}>
                <ArrowUp size={16} aria-hidden="true" />
              </button>
              <button type="button" className="btn btn-sm" aria-label={t.down} title={t.down} onClick={() => outputs.move(selected.id, 1)} disabled={index === items.length - 1}>
                <ArrowDown size={16} aria-hidden="true" />
              </button>
              {/* Numbers typed from a published study have no answers behind them. */}
              {selected.kind === "analysis" && selected.result.analysis !== "published" && (
                <button type="button" className="btn btn-sm" aria-expanded={codeOf === selected.id} onClick={() => setCodeOf(codeOf === selected.id ? null : selected.id)}>
                  <Code2 size={15} aria-hidden="true" />
                  {rCodeText[locale].open}
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={() => outputs.remove(selected.id)}>
                <Trash2 size={15} aria-hidden="true" />
                {t.remove}
              </button>
            </div>
          </div>
          {exportButtons(t.exportOne, [selected], (l) => titleOf(itemsIn([selected], files.words, l)[0], l))}
          {selected.kind === "analysis" && codeOf === selected.id && <RCodePanel item={selected} title={shownTitle} onClose={() => setCodeOf(null)} />}
          {selected.kind === "text" ? (
            <textarea
              className="textarea"
              rows={6}
              aria-label={t.noteLabel}
              placeholder={t.noteHint}
              value={selected.text}
              onChange={(e) => outputs.setText(selected.id, e.target.value)}
            />
          ) : selected.kind === "script" ? (
            <>
              {isOutOfDate(selected.result, analysis.data) && <p className="callout callout-warn">{t.outOfDate}</p>}
              <p className="sheet-meta">{scriptText[locale].fromScript}</p>
              {selected.code && (
                <details>
                  <summary>{t.scriptCode}</summary>
                  <pre className="rs-output" dir="ltr">
                    <RText text={selected.code} />
                  </pre>
                </details>
              )}
              <ScriptBody code={selected.code} result={selected.result} />
              <ScriptFacts result={selected.result} />
            </>
          ) : selected.kind === "spss" ? (
            <SpssOutputBody output={selected.output} tableId={(i) => tableId(selected, i)} />
          ) : (
            <>
              {isItemOutOfDate(selected, analysis.data) && <p className="callout callout-warn">{t.outOfDate}</p>}
              {report && <ReportBody report={numberTables(report, look, tablesBefore(items, selected.id, locale))} tableId={(i) => tableId(selected, i)} />}
              <NextSteps result={selected.result} around={{ inChapter: isLinked(outputs.chapter, selected.id), done: new Set(), tabs: null }} onGo={(goal) => "page" in goal && onPage(goal.page)} />
              {/* This one has its reason already, written before its numbers. */}
              {selected.result.analysis !== "shake" && <label className="da-field">
                <span>{chapterText[locale].why}</span>
                <textarea className="textarea" rows={2} placeholder={chapterText[locale].whyHint} value={selected.why ?? ""} onChange={(e) => outputs.setWhy(selected.id, e.target.value)} />
              </label>}
              {selected.earlier?.map((e, i, all) => (
                <Disclosure key={e.replacedAt} title={repeatText[locale].earlier(new Date(e.replacedAt).toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" }))}>
                  <Comparison before={e.result} after={selected.result} names={Object.assign({}, ...all.slice(i).map((x) => x.names))} />
                </Disclosure>
              ))}
              {selected.aiDraft && (
                <div>
                  <p className="sheet-meta">{t.aiDraft}</p>
                  <p className="ai-text ai-reply">{shown?.kind === "analysis" ? shown.aiDraft : selected.aiDraft}</p>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <ConfirmDialog
        open={asked !== null}
        title={t.replaceTitle}
        description={t.replaceText}
        confirmLabel={t.replaceConfirm}
        tone="danger"
        onCancel={() => setAsked(null)}
        onConfirm={() => {
          asked?.();
          setAsked(null);
        }}
      />
    </div>
  );
};
