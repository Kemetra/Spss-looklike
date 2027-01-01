import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, BookOpenText, ChartColumn, ChartNoAxesGantt, ClipboardList, Code2, FileDown, FolderArchive, FolderOpen, GitCompare, PencilLine, Repeat, StickyNote, Table2, Trash2 } from "lucide-react";
import { PracticeNotice } from "../components/FileNotes";
import { ActionMenu, type Entry } from "../components/ActionMenu";
import { api } from "../api/client";
import { Comparison } from "../components/Comparison";
import { LookPicker } from "../components/LookPicker";
import { Disclosure } from "../components/Disclosure";
import { EffectForest } from "../components/EffectForest";
import { Mixed } from "../components/Mixed";
import { PageHeader } from "../components/PageHeader";
import { RText } from "../components/RText";
import { SpssOutputBody } from "../components/SpssOutputBody";
import { MethodNote } from "../components/MethodNote";
import { ScriptBody, ScriptFacts } from "../components/ScriptOutput";
import { useI18n } from "../i18n";
import { againText } from "../i18n/again";
import { chapterText, documentText } from "../i18n/chapter";
import { evidencePackText } from "../i18n/evidencePack";
import { joinedText } from "../i18n/joined";
import { sayDamaged } from "../i18n/damaged";
import { explainOutputError, outputsText } from "../i18n/outputs";
import { repeatText } from "../i18n/repeat";
import { scriptText } from "../i18n/scripts";
import { thesesText } from "../i18n/theses";
import { versionsText } from "../i18n/versions";
import { numberTables, useLook } from "../look";
import { buildReport } from "./analysisReport";
import { FileLanguagePicker, useItemsShown, useReport, useTerms, useThesisFiles } from "./thesisFiles";
import { sayIn, setName } from "./thesisWords";
import { draftLines, tablesBefore, titleOf } from "./outputExport";
import type { Made } from "./analysisChoices";
import { besideLine } from "./chapterPlan";
import { partNames } from "./chapterReport";
import { hasChoices, isOpenData, isPreparedAlike } from "./choicesAgain";
import { useDataToday } from "./filesNow";
import { CopyButton } from "../components/CopyButton";
import { ChangeChoicesButton, ChangeChoicesNotice } from "../components/ChangeChoices";
import { isOutOfDate, usedOf, type AnalysisItem, type OutputItem } from "./outputs";
import type { useDataAnalysis } from "./useDataAnalysis";
import { shortKinds, useExport } from "./useExport";
import type { useOutputs } from "./useOutputs";
import { EvidencePackPanel } from "./EvidencePackPanel";
import { JoinPanel } from "./JoinPanel";
import { JoinedEntry } from "./JoinedEntry";
import { isTable, versionsOf } from "./joinedFit";
import { RCodePanel } from "./RCodePanel";
import { WholeResult } from "./ResultWorkspace";
import { NextSteps } from "../components/NextSteps";
import { isLinked } from "./chapter";
import type { StepPage } from "./nextSteps";
import type { useTheses } from "./useTheses";
import "../styles/blocks.css";
import "../styles/ease.css";
import { DraftBy } from "../components/DraftBy";
import { WaysNote } from "../components/WaysNote";
import { waysText } from "../i18n/ways";
import { isOtherWay, wayBeside } from "./ways";
import { OldMark, OldNumbers, useBeside } from "../components/OldNumbers";
import { PlanMark } from "../components/PlanMark";
import { planRecordText } from "../i18n/planRecord";
import { PlanRecordPanel } from "./PlanRecordPanel";
import { usePlansNow } from "./plansNow";
import { RepeatPanel } from "./RepeatPanel";
import type { useRepeat } from "./useRepeat";
import type { DatasetSummary } from "../types/dataAnalysis";
import "../styles/outputs.css";
import "../styles/scripts.css";

type Outputs = ReturnType<typeof useOutputs>;

const tableId = (item: OutputItem, index: number) => `output-${item.id}-${index}`;

const tableTitles = (item: OutputItem, locale: "ar" | "en"): string[] =>
  item.kind === "analysis"
    ? buildReport(item.result, locale).tables.map((table) => table.title)
    : item.kind === "spss"
      ? item.output.parts.flatMap((p) => (p.type === "table" ? [p.title] : []))
      : [];

const TITLE = "out-title";
const EARLIER = "out-earlier";
const dayAndTime = (at: string, locale: "ar" | "en") => new Date(at).toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
/** The title of the result is a field, so changing it starts there. */
const toTitle = () =>
  // A result that was only chosen now is on the page by then.
  setTimeout(() => {
    const title = document.getElementById(TITLE) as HTMLTextAreaElement | null;
    title?.focus();
    title?.select();
  }, 0);

/** The result whose R code is open. */
export interface CodeShown {
  of: string | null;
  show: (id: string | null) => void;
}

/** What can be done with one result: the same list beside its title, and under a right-click on it or on its name at the side. */
function useItemActs(outputs: Outputs, theses: ReturnType<typeof useTheses>, code: CodeShown) {
  const { locale } = useI18n();
  const t = outputsText[locale];
  const exports = useExport(outputs.items, theses);
  return (item: OutputItem): Entry[] => {
    const index = outputs.items.findIndex((i) => i.id === item.id);
    return [
      { id: "rename", label: t.renameAct, icon: PencilLine, keys: "F2", run: () => (outputs.select(item.id), toTitle()) },
      { id: "note", label: t.addAfter, icon: StickyNote, run: () => outputs.addText("", null, item.id) },
      // Numbers typed from a published study have no answers behind them, and a table of several results has none of its own.
      ...(item.kind === "analysis" && item.result.analysis !== "published" && !isTable(item) ? [{ id: "code", label: t.code, icon: Code2, run: () => (outputs.select(item.id), code.show(item.id)) }] : []),
      "line",
      { id: "up", label: t.up, icon: ArrowUp, keys: "Alt+↑", off: index === 0 && t.first, run: () => outputs.move(item.id, -1) },
      { id: "down", label: t.down, icon: ArrowDown, keys: "Alt+↓", off: index === outputs.items.length - 1 && t.lastOne, run: () => outputs.move(item.id, 1) },
      ...(theses.can ? (["line", { head: t.exportOne, acts: shortKinds(exports.one(item)) }] satisfies Entry[]) : []),
      "line",
      { id: "remove", label: t.remove, icon: Trash2, danger: true, run: () => outputs.remove(item.id) },
    ];
  };
}

/** One name in the list at the side. */
const ListRow: React.FC<{ item: OutputItem; data: DatasetSummary | null; name: string; current: boolean; entries: Entry[]; onSelect: () => void }> = ({ item, data, name, current, entries, onSelect }) => {
  const { locale } = useI18n();
  const row = useRef<HTMLDivElement | null>(null);
  const Icon = item.kind === "text" ? StickyNote : item.kind === "script" ? Code2 : ChartColumn;
  return (
    <div ref={row}>
      <button type="button" className="outline-item" aria-current={current ? "page" : undefined} onClick={onSelect}>
        <Icon size={15} aria-hidden="true" />
        <Mixed>{name}</Mixed>
        <OldMark item={item} data={data} />
      </button>
      <ActionMenu label={outputsText[locale].acts} entries={entries} area={row} onArea={onSelect} bare />
    </div>
  );
};

/** The list at the side: every item, and the tables of the one that is open. */
export const OutputsList: React.FC<{ outputs: Outputs; theses: ReturnType<typeof useTheses>; code: CodeShown; data?: DatasetSummary | null }> = ({ outputs, theses, code, data = null }) => {
  const { locale, tx } = useI18n();
  const t = outputsText[locale];
  const { select, selected } = outputs;
  const items = useItemsShown(outputs.items);
  const terms = useTerms(locale);
  const acts = useItemActs(outputs, theses, code);
  return (
    <>
      <div className="out-list-head">
        <h2 className="outline-group">{t.listTitle}</h2>
        <button type="button" className="btn btn-sm" aria-label={t.addNote} onClick={() => outputs.addText()}>
          <StickyNote size={15} aria-hidden="true" />
          {tx("Note", "ملاحظة")}
        </button>
      </div>
      {items.map((item, i) => (
        <React.Fragment key={item.id}>
          <ListRow item={item} data={data} name={terms(titleOf(item, locale))} current={item.id === selected?.id} entries={acts(outputs.items[i])} onSelect={() => select(item.id)} />
          {item.id === selected?.id &&
            tableTitles(item, locale).map((title, i) => (
              <button
                key={i}
                type="button"
                className="outline-item out-table"
                onClick={() => document.getElementById(tableId(item, i))?.scrollIntoView({ block: "start" })}
              >
                <Mixed>{terms(title)}</Mixed>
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
  /** The page where the answers are checked and mended. */
  onData: () => void;
  onVersions: () => void;
  onPage: (page: StepPage) => void;
  /** Opens the choices of a result again on the page of the analyses. */
  onChange?: (item: AnalysisItem & { made: Made }) => void;
  /** Opens the results chapter at one of its hypotheses. */
  onHypothesis?: (id: string) => void;
  /** The person came here from the results chapter. */
  onBack?: (() => void) | null;
  theses: ReturnType<typeof useTheses>;
  code: CodeShown;
  /** Opens a thesis or an SPSS output that was saved before. */
  onOpenFile: () => void;
  /** Counts how often the page of the plans was asked for; 0 when it is closed. */
  plansAsked?: number;
  onClosePlans?: () => void;
}> = ({ outputs, analysis, repeat, onAnalyse, onData, onVersions, onPage, onChange, onHypothesis, onBack = null, theses, code, onOpenFile, plansAsked = 0, onClosePlans = () => {} }) => {
  const { locale, tx } = useI18n();
  const t = outputsText[locale];
  const { items, selected, removed, error, work, unread, damaged } = outputs;
  const [effects, setEffects] = useState(false);
  const [packing, setPacking] = useState(false);
  /** The table of several results that is made or changed: its entry, or null for a new one, with the results that it begins with. */
  const [joining, setJoining] = useState<{ of: string | null; start?: string[] } | null>(null);
  /** The work whose data file was not found. Another thesis has work of its own. */
  const [missing, setMissing] = useState<typeof work>(null);
  const look = useLook();

  const openData = async (saved: NonNullable<typeof work>) => setMissing((await analysis.openWork(saved, outputs.workId)) ? null : saved);
  const exports = useExport(items, theses);
  const acts = useItemActs(outputs, theses, code);
  const section = useRef<HTMLElement | null>(null);
  const files = useThesisFiles();
  const again = againText[locale];
  const { preparedNow } = useDataToday();
  const standing = useBeside(items, analysis.data);
  /** What a file says under a result. Whoever copies a part of it takes that along. */
  const beside = selected ? besideLine(selected, { ...standing, called: sayIn(files.words, locale) }, locale, items) : "";
  /** The result whose choices were asked for, while the person reads what is different now. */
  const [asking, setAsking] = useState<string | null>(null);
  const changing = onChange && selected?.kind === "analysis" && !isTable(selected) && hasChoices(selected.made) ? { ...selected, made: selected.made } : null;
  const prepared = changing && preparedNow(changing.made);
  const isOpen = Boolean(changing && prepared && analysis.data && isOpenData(changing.made, prepared, outputs.shelf, analysis.data));
  const isAlike = changing !== null && prepared !== null && isPreparedAlike(changing.made, prepared);
  const askChange = changing && (() => (isOpen && isAlike && !analysis.hasUnrun ? onChange!(changing) : setAsking(changing.id)));
  /** The hypotheses of the chapter that rest on this result, by their names there. */
  const answers = useMemo(() => {
    const { chapter } = outputs;
    if (!chapter || !selected) return [];
    const names = partNames(chapter.hypotheses, documentText(locale, chapter.feminine));
    return chapter.hypotheses.flatMap((h, i) => (h.results.some((r) => r.itemId === selected.id) ? [{ id: h.id, name: names[i], text: h.text }] : []));
  }, [outputs, selected, locale]);
  const terms = useTerms(locale);
  const shownItems = useItemsShown(items);
  const shown = shownItems.find((i) => i.id === selected?.id) ?? null;
  const shownTitle = shown ? titleOf(shown, locale) : "";
  const report = useReport(selected?.kind === "analysis" ? selected.result : null);
  const versions = useMemo(() => (selected?.kind === "analysis" ? versionsOf(selected, items) : null), [selected, items]);
  /** A title that has a translation keeps the one of the other language. */
  const rename = (item: OutputItem, title: string) => {
    const pair = files.words.names.find((n) => n.name === item.title);
    if (item.title && pair?.[locale] && title.trim()) outputs.setWords(setName(files.words, item.title, locale, title.trim()));
    else outputs.rename(item.id, title);
  };

  /** Opens a result, and goes to one of its tables when that is named as the screen names it. */
  const showResult = (id: string, table?: string) => {
    outputs.select(id);
    const item = shownItems.find((i) => i.id === id);
    const at = item && table ? tableTitles(item, locale).indexOf(table) : -1;
    // The result is on the page by then.
    if (item && at >= 0) setTimeout(() => document.getElementById(tableId(item, at))?.scrollIntoView({ block: "start" }), 0);
  };

  /** The latest numbers of this result from another choice, which a button here or on the page of the analysis opens. */
  const lastWay = selected?.kind === "analysis" ? (selected.earlier ?? []).reduce((last, e, i) => (isOtherWay(e, selected) ? i : last), -1) : -1;
  const { wayAsked } = outputs;
  const earlierAsked = wayAsked !== null && wayAsked.id === selected?.id ? wayAsked.times : 0;
  useEffect(() => {
    if (earlierAsked === 0) return;
    // After the page has gone to the top of the result.
    const timer = setTimeout(() => {
      const place = document.getElementById(EARLIER);
      place?.scrollIntoView({ block: "start" });
      place?.querySelector("button")?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [earlierAsked]);

  const open = useRef(selected?.id);
  // Another result begins at its top, also after a look at the end of the one before.
  useLayoutEffect(() => {
    if (open.current === selected?.id) return;
    open.current = selected?.id;
    const top = section.current?.getBoundingClientRect().top ?? 0;
    const page = section.current?.closest(".main-content")?.getBoundingClientRect();
    if (page && (top < page.top || top > page.top + page.height / 2)) section.current?.scrollIntoView({ block: "start" });
  }, [selected?.id]);

  const keys = useRef({ selected, move: outputs.move });
  keys.current = { selected, move: outputs.move };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { selected, move } = keys.current;
      if (!selected || e.defaultPrevented || e.ctrlKey || e.metaKey || document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (e.key === "F2" && !e.altKey) toTitle();
      // In a list, Alt and the arrow open it.
      else if (e.target instanceof Element && e.target.closest("input, select, textarea")) return;
      else if (e.altKey && e.key === "ArrowUp") move(selected.id, -1);
      else if (e.altKey && e.key === "ArrowDown") move(selected.id, 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const planned = usePlansNow();
  const plansOpen = planned.open;
  const hasPlans = planned.plans.length > 0 || planned.old;
  const more: Entry[] = [
    { id: "joined", label: joinedText[locale].open, icon: Table2, run: () => setJoining({ of: null }) },
    ...(hasPlans && plansOpen ? [{ id: "plans", label: planRecordText[locale].open, hint: planRecordText[locale].openHint, icon: ClipboardList, run: plansOpen }] : []),
    { id: "effects", label: t.effects.open, icon: ChartNoAxesGantt, run: () => setEffects(true) },
    { id: "repeat", label: repeatText[locale].open, icon: Repeat, run: () => void repeat.show() },
    { id: "versions", label: versionsText[locale].open, icon: GitCompare, run: onVersions },
  ];
  const pack = evidencePackText[locale];
  const saveAll: Entry[] = [...exports.all(), ...(items.some((i) => i.kind === "analysis") ? (["line", { head: t.mainOnly, acts: exports.main() }, exports.pages(), { id: "chapter", label: again.byHypothesis, hint: again.byHypothesisHint, icon: BookOpenText, run: () => onPage("chapter") }, "line", { id: "evidence", label: pack.open, hint: pack.openHint, icon: FolderArchive, run: () => setPacking(true) }] satisfies Entry[]) : [])];
  const otherData = work && analysis.data?.sha256 !== work.sha256;

  return (
    <div className="stack stack-page blocks">
      {items.length === 0 ? (
        <PageHeader title={t.title} subtitle={t.subtitle} />
      ) : (
        <section className="stack out-tools">
          <div className="row-wrap">
            <h1 className="page-title">{t.title}</h1>
            {theses.can && <ActionMenu label={t.exportAll} icon={FileDown} entries={saveAll} className="btn btn-primary" end />}
            {items.some((i) => i.kind === "analysis") && <ActionMenu label={tx("More", "المزيد")} entries={more} end />}
            <LookPicker>{api.isTauri() && <FileLanguagePicker />}</LookPicker>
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

      {error !== null && !theses.notice?.failed && (
        <p className="callout callout-err" role="alert">
          {explainOutputError(error, locale)}
        </p>
      )}
      {missing && missing === work && <p className="callout callout-warn">{t.dataMissing}</p>}
      {unread > 0 && <p className="callout callout-warn">{t.unread(unread)}</p>}
      {damaged.length > 0 && <p className="callout callout-warn">{sayDamaged(damaged, locale)}</p>}

      <PracticeNotice outputs={outputs} />
      {removed && (
        <div className="callout row-wrap" role="status">
          <span>{removed.length === 1 ? t.removed(titleOf(removed[0].item, locale)) : t.removedMany(removed.length)}</span>
          <button type="button" className="btn btn-sm" onClick={outputs.undoRemove}>
            {t.undo}
          </button>
        </div>
      )}

      {items.length === 0 && (
        <section className="sheet da-open">
          <h2 className="sheet-title">{t.emptyTitle}</h2>
          <p>{t.empty}</p>
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" onClick={onAnalyse}>
              {t.toData}
            </button>
            {theses.can && (
              <button type="button" className="btn" onClick={onOpenFile} disabled={theses.busy}>
                <FolderOpen size={15} aria-hidden="true" />
                {thesesText[locale].openAny}
              </button>
            )}
          </div>
        </section>
      )}

      {packing && items.length > 0 && <EvidencePackPanel items={items} chapter={outputs.chapter} onClose={() => setPacking(false)} />}
      {joining && items.length > 0 && (
        <JoinPanel
          key={joining.of ?? joining.start?.join()}
          items={items}
          start={joining.start}
          of={items.find((i): i is AnalysisItem => i.kind === "analysis" && i.id === joining.of) ?? null}
          onSave={(record) => {
            outputs.putTable(record, joining.of);
            setJoining(null);
          }}
          onClose={() => setJoining(null)}
        />
      )}
      {effects && items.length > 0 && <EffectForest items={shownItems} onClose={() => setEffects(false)} />}
      {plansAsked > 0 && hasPlans && items.length > 0 && (
        <PlanRecordPanel
          items={items}
          data={analysis.data}
          asked={plansAsked}
          onResult={(id) => {
            outputs.select(id);
            setTimeout(() => section.current?.scrollIntoView({ block: "start" }), 0);
          }}
          onClose={onClosePlans}
        />
      )}
      {repeat.shown && (items.length > 0 || repeat.job !== null) && <RepeatPanel items={items} repeat={repeat} calledNow={analysis.calledNow} chapter={outputs.chapter} onData={onData} onChapter={() => onPage("chapter")} />}

      {selected && (
        <section className="sheet stack" aria-label={shownTitle} key={selected.id} ref={section}>
          <div className="out-head">
            {/* A long title takes the lines that it needs; it is still one line of text. */}
            <h2 className="out-name">
              <textarea
                id={TITLE}
                className="input out-title"
                rows={1}
                aria-label={t.rename}
                defaultValue={terms(shownTitle)}
                key={terms(shownTitle)}
                onBlur={(e) => {
                  const title = e.target.value.replace(/\s*\n\s*/g, " ");
                  if (title !== terms(shownTitle)) rename(selected, title);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  e.currentTarget.blur();
                }}
              />
            </h2>
            <div className="out-acts">
              {askChange && <ChangeChoicesButton onPress={askChange} disabled={analysis.busy !== null} />}
              {theses.can && <ActionMenu label={t.exportOne} icon={FileDown} entries={exports.one(selected)} end className="btn btn-sm" />}
              <ActionMenu label={t.acts} entries={acts(selected)} dots end className="btn btn-sm" area={section} />
            </div>
          </div>
          {(onBack || answers.length > 0) && (
            <p className="out-places">
              {answers.length > 0 && onHypothesis && (
                <span>
                  {again.answers}{" "}
                  {answers.map((h, i) => (
                    <React.Fragment key={h.id}>
                      {i > 0 && (locale === "ar" ? "، " : ", ")}
                      <button type="button" className="link" title={h.text || undefined} onClick={() => onHypothesis(h.id)}>{h.name}</button>
                    </React.Fragment>
                  ))}
                </span>
              )}
              {onBack && (
                <span>
                  {again.backTo} <button type="button" className="link" onClick={onBack}>{again.chapter}</button>
                </span>
              )}
            </p>
          )}
          {asking === selected.id && changing && (
            <ChangeChoicesNotice
              file={isOpen ? null : (selected.kind === "analysis" && selected.result.dataName) || changing.made.work.fileName}
              prepared={!isAlike}
              unrun={analysis.hasUnrun}
              busy={analysis.busy !== null}
              onOpen={() => (setAsking(null), onChange!(changing))}
              onCancel={() => {
                setAsking(null);
                // Back to the button that asked, once it can be pressed.
                setTimeout(() => section.current?.querySelector<HTMLElement>("[data-change]")?.focus(), 0);
              }}
            />
          )}
          {selected.kind === "analysis" && code.of === selected.id && <RCodePanel item={selected} title={shownTitle} onClose={() => code.show(null)} />}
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
              <MethodNote used={usedOf(selected)} result={selected.result} />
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
              <OldNumbers item={selected} data={analysis.data} onChange={asking === selected.id ? undefined : (askChange ?? undefined)} busy={analysis.busy !== null} />
              {!isTable(selected) && <WaysNote item={selected} onShow={() => outputs.showWay(selected.id)} />}
              {!isTable(selected) && <PlanMark item={selected} data={analysis.data} />}
              {report && isTable(selected) && (
                <JoinedEntry
                  item={selected}
                  items={items}
                  report={numberTables(report, look, tablesBefore(items, selected.id, locale))}
                  tableId={(i) => tableId(selected, i)}
                  onEdit={() => setJoining({ of: selected.id })}
                  onRenew={() => outputs.renewTable(selected.id)}
                  onShow={showResult}
                  onCode={(id) => (outputs.select(id), code.show(id))}
                  beside={beside}
                />
              )}
              {report && !isTable(selected) && <WholeResult report={numberTables(report, look, tablesBefore(items, selected.id, locale))} result={selected.result} tableId={(i) => tableId(selected, i)} beside={beside} />}
              {versions && (
                <div>
                  <button type="button" className="btn btn-sm" onClick={() => setJoining({ of: null, start: versions })}>
                    <GitCompare size={15} aria-hidden="true" />
                    {joinedText[locale].models.open}
                  </button>
                </div>
              )}
              {!isTable(selected) && <NextSteps result={selected.result} around={{ inChapter: isLinked(outputs.chapter, selected.id), done: new Set(), tabs: null }} onGo={(goal) => "page" in goal && onPage(goal.page)} />}
              {/* This one has its reason already, written before its numbers. */}
              {selected.result.analysis !== "shake" && !isTable(selected) && <label className="da-field">
                <span>{chapterText[locale].why}</span>
                <textarea className="textarea" rows={2} placeholder={chapterText[locale].whyHint} value={selected.why ?? ""} onChange={(e) => outputs.setWhy(selected.id, e.target.value)} />
              </label>}
              {selected.earlier?.map((e, i, all) => (
                <Disclosure key={`${e.replacedAt} ${i} ${earlierAsked}`} id={i === lastWay ? EARLIER : undefined} defaultOpen={i === lastWay && earlierAsked > 0} title={isOtherWay(e, selected) ? waysText[locale].beside(...wayBeside(e, selected, locale), dayAndTime(e.result.ranAt, locale)) : repeatText[locale].earlier(dayAndTime(e.replacedAt, locale))}>
                  <Comparison before={e.result} after={selected.result} names={Object.assign({}, ...all.slice(i).map((x) => x.names))} />
                  {e.aiDraft && (
                    <div>
                      <h4 className="sheet-meta">{waysText[locale].draft}</h4>
                      <p className="sheet-meta">{t.aiDraft}</p>
                      <DraftBy by={e.draftBy} />
                      <p className="ai-text ai-reply">{e.aiDraft}</p>
                    </div>
                  )}
                </Disclosure>
              ))}
              {selected.aiDraft && (
                <div>
                  <p className="sheet-meta">{t.aiDraft}</p>
                  <DraftBy by={selected.draftBy} />
                  <p className="ai-text ai-reply">{shown?.kind === "analysis" ? shown.aiDraft : selected.aiDraft}</p>
                  <CopyButton text={draftLines(shown?.kind === "analysis" ? shown : selected, locale).join("\n")} />
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
};
