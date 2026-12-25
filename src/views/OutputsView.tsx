import React, { useState } from "react";
import { ArrowDown, ArrowUp, ChartNoAxesGantt, Code2, FileDown, FileInput, FilePlus2, FileSearch, FileText, FolderOpen, Files, GitCompare, Library, MessageSquareText, MessagesSquare, Repeat, Save, StickyNote, Trash2 } from "lucide-react";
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
import { commentsText } from "../i18n/comments";
import { priorText } from "../i18n/priorStudies";
import { explainOutputError, outputsText } from "../i18n/outputs";
import { rCodeText } from "../i18n/rCode";
import { repeatText } from "../i18n/repeat";
import { scriptText } from "../i18n/scripts";
import { papersText } from "../i18n/papers";
import { versionsText } from "../i18n/versions";
import { vivaText } from "../i18n/viva";
import { spssFilesText } from "../i18n/spssFiles";
import { thesisText } from "../i18n/thesis";
import { numberTables, useLook } from "../look";
import { buildReport } from "./analysisReport";
import { cleanFileName, reportsOf, tablesBefore, titleOf } from "./outputExport";
import { isItemOutOfDate, isOutOfDate, type OutputItem } from "./outputs";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";
import { RCodePanel } from "./RCodePanel";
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

/** The list at the side: every item, and the tables of the one that is open. `onLeave`: the list stands beside another page. */
export const OutputsList: React.FC<{ outputs: Outputs; onLeave?: () => void }> = ({ outputs, onLeave }) => {
  const { locale } = useI18n();
  const t = outputsText[locale];
  const { items, select } = outputs;
  const selected = onLeave ? null : outputs.selected;
  return (
    <>
      <h2 className="outline-group">{t.listTitle}</h2>
      {items.map((item) => (
        <React.Fragment key={item.id}>
          <button type="button" className="outline-item" aria-current={item.id === selected?.id ? "page" : undefined} onClick={() => {
              select(item.id);
              onLeave?.();
            }}>
            <bdi>{titleOf(item, locale)}</bdi>
          </button>
          {item.id === selected?.id &&
            tableTitles(item, locale).map((title, i) => (
              <button
                key={i}
                type="button"
                className="outline-item out-table"
                onClick={() => document.getElementById(tableId(item, i))?.scrollIntoView({ block: "start" })}
              >
                <bdi>{title}</bdi>
              </button>
            ))}
        </React.Fragment>
      ))}
    </>
  );
};

export const OutputsView: React.FC<{
  outputs: Outputs;
  analysis: ReturnType<typeof useDataAnalysis>;
  repeat: ReturnType<typeof useRepeat>;
  onAnalyse: () => void;
  onCheckThesis: () => void;
  onWriteChapter: () => void;
  onPractise: () => void;
  onPapers: () => void;
  onVersions: () => void;
  onComments: () => void;
  onPrior: () => void;
}> = ({ outputs, analysis, repeat, onAnalyse, onCheckThesis, onWriteChapter, onPractise, onPapers, onVersions, onComments, onPrior }) => {
  const { locale } = useI18n();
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
  const open = async () => {
    const file = await pickOpenFileDialog(t.open, EXTENSION, t.fileKind);
    if (!file) return;
    setDataMissing(false);
    const found = await outputs.openFrom(file);
    // Data that is open already, or work that waits to be continued, is never replaced without asking.
    if (found && !analysis.data && !analysis.offer) await openData(found);
  };
  /** Work that stays when the list has no result. */
  const hasOtherWork = outputs.chapter !== null || outputs.comments.length > 0 || outputs.prior.questions.length > 0;
  const orAsk = (action: () => void) => () => (unsaved && (items.length > 0 || hasOtherWork) ? setAsked(() => action) : action());

  /** The entry whose R code is open. */
  const [codeOf, setCodeOf] = useState<string | null>(null);
  const [exported, setExported] = useState<{ file: string } | { error: unknown } | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportTo = async (which: OutputItem[], name: string, ext: "docx" | "xlsx") => {
    const clean = cleanFileName(name) || t.defaultName;
    const dest = await pickSaveFileDialog(t.exportTitle, `${clean}.${ext}`, ext);
    if (!dest) return;
    setExporting(true);
    try {
      await api.exportReports(dest, reportsOf(which, locale, look, tablesBefore(items, which[0].id, locale)), look);
      setExported({ file: dest.split(/[\\/]/).pop() ?? dest });
    } catch (e) {
      setExported({ error: e });
    } finally {
      setExporting(false);
    }
  };
  const exportButtons = (label: string, which: OutputItem[], name: string) =>
    api.isTauri() && (
      <div className="row-wrap" role="group" aria-label={label}>
        <span className="sheet-meta">{label}</span>
        {(["docx", "xlsx"] as const).map((ext) => (
          <button key={ext} type="button" className="btn btn-sm" onClick={() => exportTo(which, name, ext)} disabled={exporting}>
            <FileDown size={15} aria-hidden="true" />
            {ext === "docx" ? "Word" : "Excel"}
          </button>
        ))}
      </div>
    );

  const openButton = api.isTauri() && (
    <button type="button" className="btn" onClick={orAsk(open)} disabled={listBusy}>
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
    <button type="button" className="btn btn-primary" onClick={() => save(true)} disabled={busy}>
      <Save size={15} aria-hidden="true" />
      {busy ? t.saving : t.save}
    </button>
  );
  const commentsButton = (
    <button type="button" className="btn" onClick={onComments}>
      <MessageSquareText size={15} aria-hidden="true" />
      {commentsText[locale].open}
    </button>
  );
  const priorButton = (
    <button type="button" className="btn" onClick={onPrior}>
      <Library size={15} aria-hidden="true" />
      {priorText[locale].open}
    </button>
  );
  const otherData = work && analysis.data?.sha256 !== work.sha256;

  return (
    <div className="stack stack-page">
      <div className="page-header">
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
            {commentsButton}
            {outputs.prior.questions.length > 0 && priorButton}
          </div>
          {api.isTauri() && <p className="sheet-meta">{spssFilesText[locale].openHint}</p>}
          {hasOtherWork && saveButton && <div className="row-wrap">{saveButton}</div>}
        </section>
      ) : (
        <section className="sheet stack">
          <div className="row-wrap">
            {saveButton}
            {api.isTauri() && path && (
              <button type="button" className="btn" onClick={() => save(false)} disabled={busy}>
                {t.saveAs}
              </button>
            )}
            {openButton}
            {spssButton}
            <button type="button" className="btn" onClick={() => outputs.addText()}>
              <StickyNote size={15} aria-hidden="true" />
              {t.addNote}
            </button>
            <button type="button" className="btn" onClick={orAsk(outputs.startEmpty)} disabled={listBusy}>
              <FilePlus2 size={15} aria-hidden="true" />
              {t.startEmpty}
            </button>
            <button type="button" className="btn" onClick={onWriteChapter}>
              <FileText size={15} aria-hidden="true" />
              {chapterText[locale].open}
            </button>
            <button type="button" className="btn" onClick={onCheckThesis}>
              <FileSearch size={15} aria-hidden="true" />
              {thesisText[locale].open}
            </button>
            {commentsButton}
            {items.some((i) => i.kind === "analysis") && priorButton}
            {items.some((i) => i.kind === "analysis") && (
              <button type="button" className="btn" onClick={onPractise}>
                <MessagesSquare size={15} aria-hidden="true" />
                {vivaText[locale].open}
              </button>
            )}
            {!effects && items.some((i) => i.kind === "analysis") && (
              <button type="button" className="btn" onClick={() => setEffects(true)}>
                <ChartNoAxesGantt size={15} aria-hidden="true" />
                {t.effects.open}
              </button>
            )}
            {items.some((i) => i.kind === "analysis") && (
              <button type="button" className="btn" onClick={onPapers}>
                <Files size={15} aria-hidden="true" />
                {papersText[locale].open}
              </button>
            )}
            {items.some((i) => i.kind === "analysis") && (
              <button type="button" className="btn" onClick={onVersions}>
                <GitCompare size={15} aria-hidden="true" />
                {versionsText[locale].open}
              </button>
            )}
            {!repeating && items.some((i) => i.kind === "analysis") && (
              <button type="button" className="btn" onClick={() => setRepeating(true)}>
                <Repeat size={15} aria-hidden="true" />
                {repeatText[locale].open}
              </button>
            )}
          </div>
          {exportButtons(t.exportAll, items, fileName.replace(/\.[^.]+$/, "") || t.defaultName)}
          {exported && ("file" in exported ? (
            <p className="sheet-meta" role="status">{t.exported(exported.file)}</p>
          ) : (
            <p className="callout callout-err" role="alert">{explainOutputError(exported.error, locale)}</p>
          ))}
          <div className="sheet-meta">
            <p role="status">{!path ? t.notInFile : unsaved ? t.changed(fileName) : t.inFile(fileName)}</p>
            <p>{t.saveNote}</p>
          </div>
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

      {items.length > 0 && (
        <section className="sheet">
          <LookPicker />
        </section>
      )}
      {effects && items.length > 0 && <EffectForest items={items} onClose={() => setEffects(false)} />}
      {repeating && items.length > 0 && <RepeatPanel items={items} repeat={repeat} onClose={() => setRepeating(false)} />}

      {selected && (
        <section className="sheet stack" aria-label={titleOf(selected, locale)} key={selected.id}>
          <div className="out-head">
            <input
              className="input out-title"
              aria-label={t.rename}
              defaultValue={titleOf(selected, locale)}
              key={`${titleOf(selected, locale)}`}
              onBlur={(e) => {
                if (e.target.value !== titleOf(selected, locale)) outputs.rename(selected.id, e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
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
          {exportButtons(t.exportOne, [selected], titleOf(selected, locale))}
          {selected.kind === "analysis" && codeOf === selected.id && <RCodePanel item={selected} title={titleOf(selected, locale)} onClose={() => setCodeOf(null)} />}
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
              <ReportBody report={numberTables(buildReport(selected.result, locale), look, tablesBefore(items, selected.id, locale))} tableId={(i) => tableId(selected, i)} />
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
                  <p className="ai-text ai-reply">{selected.aiDraft}</p>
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
