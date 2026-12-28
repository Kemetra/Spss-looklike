import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, FileCode2, Play, Save, Trash2 } from "lucide-react";
import { useI18n } from "../i18n";
import { COMMON_COMMANDS, commandText, optionNames } from "../i18n/commands";
import { scriptText } from "../i18n/scripts";
import type { CommandOption, RCommand } from "../types/commands";
import type { DataColumn, DatasetSummary } from "../types/dataAnalysis";
import { HINTS, badNumbers, buildScript, commandId, mainOptions, searchCommands, usedColumns, usesData, type ShowChoices } from "../views/commandForm";
import { inOrder } from "../views/analysisChoices";
import { caseLines } from "../views/methodLines";
import { caseScript, isDescribed, runsTheSame, screenStanding, usedScreen, type CaseStanding, type OwnMethod, type SavedScreen } from "../views/ownMethod";
import type { CommandScreen } from "../views/useCommands";
import type { ScriptSession } from "../views/useScripts";
import { CommandField } from "./CommandField";
import { ConfirmDialog } from "./ConfirmDialog";
import { Disclosure } from "./Disclosure";
import { MethodLines } from "./MethodNote";
import { Mixed } from "./Mixed";
import { OwnMethodForm } from "./OwnMethodForm";
import { RJobProgress } from "./RJobProgress";
import { RText } from "./RText";
import { ScriptOutput } from "./ScriptOutput";
import { isolated } from "../i18n/direction";

interface Props {
  session: ScriptSession;
  data: DatasetSummary | null;
  onOpenData: () => void;
  onShowOutputs: () => void;
  /** Whether moving a command to the script page would lose something. */
  scriptUnsaved: boolean;
}

const SEARCH_WORDS = Object.fromEntries(COMMON_COMMANDS.map((c) => [c.id, `${c.en} ${c.ar} ${c.words ?? ""}`]));

/** Something that ran elsewhere, with other choices or with another version says less than one that agrees now. */
const inShort = ({ state, settings, versions }: CaseStanding, elsewhere: boolean) => (elsewhere ? "elsewhere" : state === "agrees" && (settings.length > 0 || versions) ? "changed" : state);

/** Screens that were saved, each with what its test case says today. */
const SavedList: React.FC<{ session: ScriptSession; columns: DataColumn[]; title: string; screens: SavedScreen[]; others: SavedScreen[]; onRemove: (title: string) => void; removeLabel: (title: string) => string }> = ({ session, columns, title, screens, others, onRemove, removeLabel }) => {
  const { locale } = useI18n();
  const t = commandText[locale];
  const { openSaved, isOnlyCopy, ranElsewhere } = session.commands;
  const [asked, setAsked] = useState<string | null>(null);
  return (
    <section className="stack">
      <h2 className="da-table-title">{title}</h2>
      <ul className="cs-list">
        {screens.map((s) => {
          const short = isDescribed(s.own) && inShort(screenStanding(s, session.libraries, columns), ranElsewhere(s));
          return (
            <li key={s.title} className="cs-saved">
              <button type="button" className="cs-command" onClick={() => openSaved(s)}>
                <Mixed>{s.title}</Mixed>
                <bdi dir="ltr" className="cs-name">
                  {commandId(s.command)}
                </bdi>
                {short && <span className={short === "differs" ? "cs-bad" : "sheet-meta"}>{t.own.short[short]}</span>}
              </button>
              <button type="button" className="btn btn-sm" aria-label={removeLabel(s.title)} onClick={() => (isOnlyCopy(s, others) ? setAsked(s.title) : onRemove(s.title))}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={asked !== null}
        title={t.removeTitle(`\u2068${asked}\u2069`)}
        description={t.removeText}
        confirmLabel={t.removeConfirm}
        tone="danger"
        onConfirm={() => {
          onRemove(asked!);
          setAsked(null);
        }}
        onCancel={() => setAsked(null)}
      />
    </section>
  );
};

/** Finds a command in the installed R libraries. */
const CommandPicker: React.FC<{ session: ScriptSession; columns: DataColumn[] }> = ({ session, columns }) => {
  const { locale } = useI18n();
  const t = commandText[locale];
  const { commands: all, load, query, setQuery, library, setLibrary, open, opening, saved, inThesis, remove, removeFromThesis } = session.commands;

  useEffect(() => {
    if (all === null) load();
  }, [all, load]);
  const { libraries: installed, loadLibraries } = session;
  const hasRun = [...saved, ...inThesis].some((s) => s.own?.test?.ran);
  useEffect(() => {
    if (hasRun && installed === null) loadLibraries();
  }, [hasRun, installed, loadLibraries]);

  const libraries = useMemo(() => [...new Set((all ?? []).map((c) => c.library))].sort((a, b) => a.localeCompare(b)), [all]);
  const byId = useMemo(() => new Map((all ?? []).map((c) => [commandId(c), c])), [all]);
  const found = useMemo(() => {
    const within = library ? (all ?? []).filter((c) => c.library === library) : (all ?? []);
    if (query.trim()) return searchCommands(within, query, SEARCH_WORDS);
    return library ? within.slice(0, 200) : [];
  }, [all, query, library]);
  /** The ones that the thesis does not have in the same form. */
  const others = saved.filter((s) => !inThesis.some((x) => x.title === s.title && runsTheSame(x, s)));
  const title = (c: RCommand) => COMMON_COMMANDS.find((x) => x.id === commandId(c))?.[locale];

  return (
    <div className="stack">
      <p>{t.intro}</p>
      {inThesis.length > 0 && <SavedList session={session} columns={columns} title={t.inThesis} screens={inThesis} others={saved} onRemove={removeFromThesis} removeLabel={t.removeFromThesis} />}
      {others.length > 0 && <SavedList session={session} columns={columns} title={t.mine} screens={others} others={inThesis} onRemove={remove} removeLabel={t.removeNamed} />}
      <div className="cs-search">
        <div className="da-field grow">
          <label className="field-label" htmlFor="cs-query">
            {t.search}
          </label>
          <input
            id="cs-query"
            type="search"
            className="input full"
            autoComplete="off"
            spellCheck={false}
            placeholder={t.searchHint}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="da-field">
          <label className="field-label" htmlFor="cs-library">
            {t.library}
          </label>
          <select id="cs-library" className="select" value={library} onChange={(e) => setLibrary(e.target.value)}>
            <option value="">{t.allLibraries}</option>
            {libraries.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
      </div>
      {all === null && !session.error && <p role="status">{t.loading}</p>}
      {opening && <p role="status">{t.opening}</p>}

      {all !== null && !query.trim() && !library && (
        <section className="stack">
          <h2 className="da-table-title">{t.common}</h2>
          <ul className="cs-list cs-common">
            {COMMON_COMMANDS.filter((c) => c.starter).map((c) => {
              const command = byId.get(c.id);
              return (
                <li key={c.id}>
                  <button type="button" className="cs-command" disabled={opening || !command} onClick={() => command && open(command)}>
                    <span>{c[locale]}</span>
                    <bdi dir="ltr" className="cs-name">
                      {c.id}
                    </bdi>
                    {!command && <span className="sheet-meta">{t.notInstalled(`\u2066${c.id.split("::")[0]}\u2069`)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="sheet-meta">{t.count(all.length, libraries.length)}</p>
        </section>
      )}
      {found.length > 0 && (
        <ul className="cs-list" aria-label={t.search}>
          {found.map((c) => (
            <li key={commandId(c)}>
              <button type="button" className="cs-command" disabled={opening} onClick={() => open(c)}>
                {title(c) ?? (
                  <bdi dir="ltr" lang="en">
                    {c.title}
                  </bdi>
                )}
                <bdi dir="ltr" className="cs-name">
                  {commandId(c)}
                </bdi>
              </button>
            </li>
          ))}
        </ul>
      )}
      {all !== null && query.trim() && found.length === 0 && (
        <div className="row-wrap">
          <p role="status">{t.noMatch}</p>
          <button type="button" className="btn btn-sm" onClick={() => session.setTab("libraries")}>
            {t.toLibraries}
          </button>
        </div>
      )}
    </div>
  );
};

/** The screen drawn for one command. */
const CommandForm: React.FC<Props & { screen: CommandScreen }> = ({ session, data, onOpenData, onShowOutputs, scriptUnsaved, screen }) => {
  const { locale } = useI18n();
  const t = commandText[locale];
  const { running, job, shown, commands, libraries, loadLibraries } = session;
  const { command, forms, formId, values, show } = screen;
  const id = commandId(command);
  const hint = HINTS[id];
  const form = forms.find((f) => f.id === formId)!;
  const [naming, setNaming] = useState<string | null>(null);
  const [savedNow, setSavedNow] = useState<boolean | null>(null);
  const [confirmMove, setConfirmMove] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  /** The name that another screen has already. */
  const [taken, setTaken] = useState<string | null>(null);
  const output = useRef<HTMLDivElement | null>(null);
  const actions = useRef<HTMLDivElement | null>(null);

  // The versions of today, to say when a library changed since the test case ran.
  const hasRun = Boolean(screen.own?.test?.ran);
  useEffect(() => {
    if (hasRun && libraries === null) loadLibraries();
  }, [hasRun, libraries, loadLibraries]);

  const title = COMMON_COMMANDS.find((c) => c.id === id)?.[locale];
  const columns = data?.columns ?? [];
  const main = mainOptions(form, hint);
  const others = form.options.filter((o) => !main.includes(o));
  const code = buildScript(command, form, values, show, t.comment(id));
  const bad = badNumbers(form, values);
  const used = usedColumns(values);
  const absent = data ? used.filter((n) => !columns.some((c) => c.name === n)) : [];
  const incomplete = columns.some((c) => c.missing > 0 && used.includes(c.name));
  const needsFile = !data && code !== null && usesData(values);
  const ready = code !== null && bad.length === 0 && absent.length === 0 && !needsFile && !running;
  const { strange } = commands;
  const own = isDescribed(screen.own) ? screen.own : null;
  const caseCode = caseScript(screen);
  /** What a person wrote about a method is work that a closed screen would lose. */
  const written = (of: OwnMethod | undefined) => JSON.stringify(of && { ...of, test: of.test && { ...of.test, ran: null } }, inOrder);
  const unsaved = own !== null && ![...commands.inThesis, ...commands.saved].some((s) => commandId(s.command) === id && written(s.own) === written(own));
  const list = (names: string[]) => names.map((n) => isolated(n, locale)).join(locale === "ar" ? "، " : ", ");

  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current !== running) output.current?.scrollIntoView?.({ block: running ? "nearest" : "start" });
    wasRunning.current = running;
  }, [running]);

  const run = () => {
    if (!ready || !code) return;
    commands.setRanCode(code);
    session.run(code, data?.token ?? null, usedScreen(commands.withSeenRun(screen), title ?? command.name, columns));
  };
  const save = (name: string) => {
    setTaken(null);
    setSavedNow(commands.save(name));
    setNaming(null);
  };
  const move = () => {
    if (!code) return;
    setConfirmMove(false);
    session.setCode(code);
    session.setSavedCode(null);
    session.setFileName(null);
    session.setTab("script");
  };

  const field = (option: CommandOption) => (
    <CommandField
      key={`${formId}-${option.name}`}
      option={option}
      value={values[option.name] ?? { mode: "code" }}
      columns={columns}
      hint={hint}
      onChange={(value) => {
        commands.fill(option.name, value);
        setSavedNow(null);
      }}
    />
  );
  const shows: [keyof ShowChoices, string][] = [
    ["table", t.showTable],
    ["result", t.showResult],
    ["summary", t.showSummary],
    ["plot", t.showPlot],
  ];

  return (
    <div className="stack">
      <div>
        <button type="button" className="btn btn-sm" onClick={() => (unsaved ? setConfirmClose(true) : commands.close())}>
          <ArrowRight size={14} aria-hidden="true" className={locale === "en" ? "cs-flip" : undefined} />
          {t.back}
        </button>
      </div>
      <div>
        <h2 className="sheet-title">{title ?? <bdi dir="ltr" lang="en">{command.title}</bdi>}</h2>
        <bdi dir="ltr" className="cs-name">
          {id}
        </bdi>
      </div>
      <p className="callout callout-warn">{t.unchecked}</p>
      {own && <MethodLines lines={commands.ranElsewhere(screen) ? [{ text: t.own.elsewhere, tone: "warn" }] : caseLines(screenStanding(screen, libraries, columns), id, "screen", locale)} />}
      {!data && (
        <div className="row-wrap">
          <span>{t.noData}</span>
          <button type="button" className="btn btn-sm" onClick={onOpenData}>
            {scriptText[locale].openFile}
          </button>
        </div>
      )}
      {forms.length > 1 && (
        <fieldset className="da-field">
          <legend className="field-label">{t.forms.label}</legend>
          <div className="row-wrap">
            {forms.map((f) => (
              <label key={f.id} className="da-check">
                <input type="radio" name="cs-form" checked={f.id === formId} onChange={() => commands.selectForm(f.id)} />
                <span>{t.forms[f.id]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <section className="sheet stack">
        {form.options.length === 0 ? <p>{t.noOptions}</p> : <p className="sheet-meta">{t.guessed}</p>}
        {main.map(field)}
        {others.length > 0 && (
          <Disclosure title={t.more} hint={String(others.length)}>
            <div className="stack">{others.map(field)}</div>
          </Disclosure>
        )}
        <fieldset className="da-field">
          <legend className="field-label">{t.show}</legend>
          <div className="row-wrap da-run">
            {shows.map(([key, label]) => (
              <label key={key} className="da-check">
                <input type="checkbox" checked={show[key]} onChange={(e) => commands.setShow({ ...show, [key]: e.target.checked })} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      {absent.length > 0 && (
        <p className="callout callout-err" role="alert">
          {t.missingColumns(list(absent))}
        </p>
      )}
      {incomplete && <p className="sheet-meta">{t.emptyCells}</p>}
      {code === null && (
        <p className="sheet-meta">{t.fillFirst(form.options[0].name === "..." ? t.extra : (optionNames[locale][form.options[0].name] ?? `\u2066${form.options[0].name}\u2069`))}</p>
      )}
      {strange ? (
        <section className="callout callout-err cs-strange">
          <div role="alert">
            <strong>{t.strange}</strong>
            <p>{t.strangeText}</p>
          </div>
          {code && (
            <pre className="rs-output" dir="ltr">
              <RText text={code} />
            </pre>
          )}
          {caseCode && (
            <>
              <strong>{t.strangeCase}</strong>
              <pre className="rs-output" dir="ltr">
                <RText text={caseCode} />
              </pre>
            </>
          )}
          <div>
            <button type="button" className="btn" disabled={code === null} onClick={() => {
              commands.allow();
              // The button goes away, and the next step stands in its place.
              setTimeout(() => actions.current?.focus({ preventScroll: true }), 0);
            }}>
              {t.allow}
            </button>
          </div>
        </section>
      ) : (
        <div className="row-wrap" ref={actions} tabIndex={-1}>
          <button type="button" className="btn btn-primary" disabled={!ready} onClick={run}>
            <Play size={15} aria-hidden="true" />
            {t.run}
          </button>
          {naming === null ? (
            <button type="button" className="btn" onClick={() => setNaming(screen.title ?? title ?? command.name)}>
              <Save size={15} aria-hidden="true" />
              {t.save}
            </button>
          ) : (
            <form
              className="row-wrap"
              onSubmit={(e) => {
                e.preventDefault();
                const name = naming.trim();
                if (commands.isTaken(name)) setTaken(name);
                else save(name);
              }}
            >
              <input className="input" dir="auto" autoFocus maxLength={80} aria-label={t.screenName} value={naming} onChange={(e) => setNaming(e.target.value)} />
              <button type="submit" className="btn" disabled={!naming.trim()}>
                {t.saveNow}
              </button>
              <button type="button" className="btn" onClick={() => setNaming(null)}>
                {t.cancel}
              </button>
            </form>
          )}
          {savedNow !== null ? <span role="status">{savedNow ? t.saved : t.notKept}</span> : unsaved && <span className="sheet-meta">{t.unsaved}</span>}
        </div>
      )}

      {!strange && (
        <Disclosure title={t.own.title} defaultOpen={own !== null}>
          <OwnMethodForm
            session={session}
            screen={screen}
            onChange={(next) => {
              commands.setOwn(next);
              setSavedNow(null);
            }}
            onRun={() => caseCode && session.runCase(caseCode)}
          />
        </Disclosure>
      )}

      {code && !strange && (
        <Disclosure title={t.code}>
          <div className="stack">
            <pre className="rs-output" dir="ltr">
              <RText text={code} />
            </pre>
            <div>
              <button type="button" className="btn btn-sm" onClick={() => (scriptUnsaved ? setConfirmMove(true) : move())}>
                <FileCode2 size={14} aria-hidden="true" />
                {t.toScript}
              </button>
            </div>
          </div>
        </Disclosure>
      )}

      <div ref={output}>
        {running && <RJobProgress job={job} />}
        {shown && !running && !shown.isCase && shown.code !== null && shown.code === commands.ranCode && (
          <ScriptOutput
            onShowOutputs={onShowOutputs}
            key={shown.jobId}
            shown={shown}
            current={shown.code === code && shown.token === (data?.token ?? null)}
            kept={job?.id === shown.jobId}
            busy={running}
            onInstall={(name) => {
              session.setTab("libraries");
              session.changeLibraries("install", [name]);
            }}
            onError={session.setError}
          />
        )}
      </div>

      <ConfirmDialog
        open={confirmMove}
        title={t.toScriptTitle}
        description={t.toScriptText}
        confirmLabel={t.toScriptConfirm}
        onConfirm={move}
        onCancel={() => setConfirmMove(false)}
      />
      <ConfirmDialog
        open={taken !== null}
        title={t.takenTitle(`\u2068${taken}\u2069`)}
        description={t.takenText}
        confirmLabel={t.takenConfirm}
        tone="danger"
        onConfirm={() => save(taken!)}
        onCancel={() => setTaken(null)}
      />
      <ConfirmDialog open={confirmClose} title={t.closeTitle} description={t.closeText} confirmLabel={t.closeConfirm} tone="danger" onConfirm={commands.close} onCancel={() => setConfirmClose(false)} />
    </div>
  );
};

/** Any command of any installed R library as a screen with boxes and choices. */
export const CommandScreens: React.FC<Props> = (props) => {
  const { screen } = props.session.commands;
  return screen ? <CommandForm key={commandId(screen.command)} {...props} screen={screen} /> : <CommandPicker session={props.session} columns={props.data?.columns ?? []} />;
};
