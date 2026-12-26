import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, FileCode2, Play, Save, Trash2 } from "lucide-react";
import { useI18n } from "../i18n";
import { COMMON_COMMANDS, commandText, optionNames } from "../i18n/commands";
import { scriptText } from "../i18n/scripts";
import type { CommandOption, RCommand } from "../types/commands";
import type { DatasetSummary } from "../types/dataAnalysis";
import { HINTS, badNumbers, buildScript, commandId, mainOptions, searchCommands, usedColumns, usesData, type ShowChoices } from "../views/commandForm";
import type { CommandScreen } from "../views/useCommands";
import type { ScriptSession } from "../views/useScripts";
import { CommandField } from "./CommandField";
import { ConfirmDialog } from "./ConfirmDialog";
import { Disclosure } from "./Disclosure";
import { Mixed } from "./Mixed";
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

/** Finds a command in the installed R libraries. */
const CommandPicker: React.FC<{ session: ScriptSession }> = ({ session }) => {
  const { locale } = useI18n();
  const t = commandText[locale];
  const { commands: all, load, query, setQuery, library, setLibrary, open, opening, saved, setScreen, remove } = session.commands;

  useEffect(() => {
    if (all === null) load();
  }, [all, load]);

  const libraries = useMemo(() => [...new Set((all ?? []).map((c) => c.library))].sort((a, b) => a.localeCompare(b)), [all]);
  const byId = useMemo(() => new Map((all ?? []).map((c) => [commandId(c), c])), [all]);
  const found = useMemo(() => {
    const within = library ? (all ?? []).filter((c) => c.library === library) : (all ?? []);
    if (query.trim()) return searchCommands(within, query, SEARCH_WORDS);
    return library ? within.slice(0, 200) : [];
  }, [all, query, library]);
  const title = (c: RCommand) => COMMON_COMMANDS.find((x) => x.id === commandId(c))?.[locale];

  return (
    <div className="stack">
      <p>{t.intro}</p>
      {saved.length > 0 && (
        <section className="stack">
          <h2 className="da-table-title">{t.mine}</h2>
          <ul className="cs-list">
            {saved.map((s) => (
              <li key={s.title} className="cs-saved">
                <button type="button" className="cs-command" onClick={() => setScreen(s)}>
                  <Mixed>{s.title}</Mixed>
                  <bdi dir="ltr" className="cs-name">
                    {commandId(s.command)}
                  </bdi>
                </button>
                <button type="button" className="btn btn-sm" aria-label={t.removeNamed(s.title)} onClick={() => remove(s.title)}>
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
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
  const { running, job, shown, commands } = session;
  const { command, forms, formId, values, show } = screen;
  const id = commandId(command);
  const hint = HINTS[id];
  const form = forms.find((f) => f.id === formId)!;
  const [naming, setNaming] = useState<string | null>(null);
  const [savedNow, setSavedNow] = useState<boolean | null>(null);
  const [confirmMove, setConfirmMove] = useState(false);
  const output = useRef<HTMLDivElement | null>(null);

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
  const list = (names: string[]) => names.map((n) => isolated(n, locale)).join(locale === "ar" ? "، " : ", ");

  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current !== running) output.current?.scrollIntoView?.({ block: running ? "nearest" : "start" });
    wasRunning.current = running;
  }, [running]);

  const run = () => {
    if (!ready || !code) return;
    commands.setRanCode(code);
    session.run(code, data?.token ?? null);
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
        <button type="button" className="btn btn-sm" onClick={() => commands.setScreen(null)}>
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
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" disabled={!ready} onClick={run}>
          <Play size={15} aria-hidden="true" />
          {t.run}
        </button>
        {naming === null ? (
          <button type="button" className="btn" onClick={() => setNaming(title ?? command.name)}>
            <Save size={15} aria-hidden="true" />
            {t.save}
          </button>
        ) : (
          <form
            className="row-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              setSavedNow(commands.save(naming.trim()));
              setNaming(null);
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
        {savedNow !== null && <span role="status">{savedNow ? t.saved : t.notKept}</span>}
      </div>

      {code && (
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
        {shown && !running && shown.code !== null && shown.code === commands.ranCode && (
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
    </div>
  );
};

/** Any command of any installed R library as a screen with boxes and choices. */
export const CommandScreens: React.FC<Props> = (props) => {
  const { screen } = props.session.commands;
  return screen ? <CommandForm key={commandId(screen.command)} {...props} screen={screen} /> : <CommandPicker session={props.session} />;
};
