import React, { useEffect, useMemo, useRef, useState } from "react";
import { Mixed } from "../components/Mixed";
import { loadAiSettings } from "../ai";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { openAnswersText } from "../i18n/openAnswers";
import { questionnaireText } from "../i18n/questionnaire";
import type { ThemeSet, WrittenAnswer } from "../types/dataAnalysis";
import {
  codeKeys, emptySet, frequentWords, matches, toggled, withCode, withName, withReading, withoutCode, writtenColumns, type Reader,
} from "./openAnswers";
import { TopicsPanel } from "./TopicsPanel";
import type { useDataAnalysis } from "./useDataAnalysis";

type Session = ReturnType<typeof useDataAnalysis>;

const PAGE = 25;
/** Long enough to tick several ideas of one answer. */
const SAVE_DELAY = 1500;

const CodeEditor: React.FC<{ set: ThemeSet; onChange: (set: ThemeSet) => void }> = ({ set, onChange }) => {
  const { locale } = useI18n();
  const t = openAnswersText[locale];
  const [name, setName] = useState("");
  const [taken, setTaken] = useState(false);
  const used = (id: number) => [set.answers, set.second].flatMap((r) => Object.values(r)).filter((codes) => codes.includes(id)).length;
  const attempt = (next: ThemeSet | null) => {
    setTaken(next === null);
    if (next) onChange(next);
    return next !== null;
  };

  return (
    <div className="stack">
      <form
        className="row-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          if (attempt(withCode(set, name))) setName("");
        }}
      >
        <input className="input" aria-label={t.newCode} placeholder={t.newCode} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn" disabled={name.trim() === ""}>
          {t.add}
        </button>
      </form>
      {taken && <p className="callout callout-warn" role="alert">{t.taken}</p>}
      {set.codes.length > 0 && (
        <details className="qn-columns">
          <summary>{t.editCodes}</summary>
          <ul className="qn-list">
            {set.codes.map((c) => (
              <li key={c.id}>
                <input
                  className="input"
                  aria-label={c.name}
                  defaultValue={c.name}
                  maxLength={120}
                  onBlur={(e) => {
                    if (e.target.value.trim() !== c.name && !attempt(withName(set, c.id, e.target.value))) e.target.value = c.name;
                  }}
                />
                <button type="button" className="btn btn-sm" onClick={() => onChange(withoutCode(set, c.id))}>
                  {t.deleteCode(c.name, used(c.id))}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};

/** Reads the answers of one question. What the person ticks is saved a moment later, and on leaving. */
const ReadAnswers: React.FC<{ session: Session; start: ThemeSet; reader: Reader; onClose: () => void }> = ({ session, start, reader, onClose }) => {
  const { locale } = useI18n();
  const t = openAnswersText[locale];
  const { data } = session;
  const words = questionnaireText[locale].words;
  const [ai] = useState(loadAiSettings);
  const [set, setSet] = useState(start);
  const [answers, setAnswers] = useState<WrittenAnswer[] | null>(null);
  const [blank, setBlank] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [state, setState] = useState<"clean" | "saving" | "saved">("clean");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("unread");
  const [limit, setLimit] = useState(PAGE);
  const [round, setRound] = useState(0);

  // Saving gives the data a new token, and the answers stay the same.
  const token = useRef(data?.token ?? "");
  useEffect(() => {
    let wanted = true;
    api.writtenAnswers(token.current, start.column).then(
      (written) => {
        if (!wanted) return;
        // An id is a fingerprint of the words, so its order has nothing to do with the file or the first reader.
        setAnswers(reader === "second" ? [...written.answers].sort((a, b) => (a.id < b.id ? -1 : 1)) : written.answers);
        setBlank(written.blank);
      },
      (e) => wanted && setError(e),
    );
    return () => {
      wanted = false;
    };
  }, [start.column, reader]);

  const now = useRef(set);
  const unsaved = useRef(false);
  const store = (next: ThemeSet) => session.saveThemes(next, words);
  const save = useRef(store);
  save.current = store;
  const change = (next: ThemeSet) => {
    now.current = next;
    unsaved.current = true;
    setSet(next);
  };
  useEffect(() => {
    if (!unsaved.current) return;
    const timer = setTimeout(async () => {
      unsaved.current = false;
      setState("saving");
      const problem = await save.current(set);
      setError(problem);
      setState(problem === null ? "saved" : "clean");
    }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [set]);
  useEffect(
    () => () => {
      if (unsaved.current) save.current(now.current);
      unsaved.current = false;
    },
    [],
  );

  const frequent = useMemo(() => frequentWords(answers ?? []), [answers]);
  // An answer stays in its place while the person ticks it, so the list does not follow `set`.
  const found = useMemo(() => {
    const reading = now.current[reader];
    const fits = (id: string) => {
      const codes = reading[id];
      if (filter === "unread") return codes === undefined;
      if (filter === "none") return codes?.length === 0;
      return filter === "all" || Boolean(codes?.includes(Number(filter)));
    };
    return (answers ?? []).filter((a) => fits(a.id) && matches(a.text, search));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, filter, search, reader, round]);

  const read = (answers ?? []).filter((a) => set[reader][a.id] !== undefined).length;
  const restart = () => {
    setLimit(PAGE);
    setRound(round + 1);
  };

  return (
    <div className="qn-card stack">
      <div>
        <h3>
          <Mixed>{data?.columns.find((c) => c.key === start.column)?.name}</Mixed>
        </h3>
        <p className="sheet-meta">{reader === "second" ? t.secondHint : t.codesHint}</p>
      </div>
      {reader === "answers" && <CodeEditor set={set} onChange={change} />}
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainError(error, locale)}
        </p>
      )}
      {!answers && error === null && <p>{t.loading}</p>}
      {answers && (
        <>
          {ai.on && reader === "answers" && <TopicsPanel settings={ai} question={data?.columns.find((c) => c.key === start.column)?.name ?? ""} set={set} answers={answers} onChange={change} />}
          {frequent.length > 0 && (
            <details className="qn-columns" open={reader === "answers"}>
              <summary>{t.words}</summary>
              <p className="sheet-meta">{t.wordsHint}</p>
              <div className="row-wrap">
                {frequent.map((w) => (
                  <button
                    key={w.search}
                    type="button"
                    className="btn btn-sm"
                    aria-pressed={search === w.search}
                    onClick={() => {
                      setSearch(search === w.search ? "" : w.search);
                      setFilter("all");
                      restart();
                    }}
                  >
                    <Mixed>{w.word}</Mixed> <span className="tabular">{w.people}</span>
                  </button>
                ))}
              </div>
            </details>
          )}
          <div className="row-wrap">
            <label className="row-wrap sheet-meta">
              {t.search}
              <input
                className="input oa-search"
                type="search"
                aria-describedby="oa-search-hint"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLimit(PAGE);
                }}
              />
            </label>
            <label className="row-wrap sheet-meta">
              {t.show}
              <select
                className="select"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setLimit(PAGE);
                }}
              >
                <option value="unread">{t.unread}</option>
                <option value="all">{t.all}</option>
                <option value="none">{t.none}</option>
                {set.codes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="sheet-meta tabular">{t.progress(read, answers.length)}</span>
            <span className="sheet-meta" role="status">
              {state === "saving" ? t.saving : state === "saved" ? t.saved : ""}
            </span>
          </div>
          <p id="oa-search-hint" className="sheet-meta">{t.searchHint}</p>
          {set.codes.length === 0 && <p className="callout">{t.noCodes}</p>}
          {found.length === 0 && <p>{filter === "unread" && read === answers.length ? t.allRead : t.nothing}</p>}
          <ul className="oa-list">
            {found.slice(0, limit).map((a) => {
              const codes = set[reader][a.id];
              return (
                <li key={a.id}>
                  <p className="oa-text" dir="auto">
                    {a.text}
                  </p>
                  <div className="row-wrap oa-codes" role="group" aria-label={a.text.slice(0, 80)}>
                    {set.codes.map((c) => (
                      <label key={c.id} className="oa-code">
                        <input type="checkbox" checked={codes?.includes(c.id) ?? false} onChange={() => change(toggled(set, reader, a.id, c.id))} />
                        <Mixed>{c.name}</Mixed>
                      </label>
                    ))}
                    {set.codes.length > 0 && (
                      <label className="oa-code">
                        <input
                          type="checkbox"
                          checked={codes?.length === 0}
                          onChange={() => change(withReading(set, reader, a.id, codes?.length === 0 ? undefined : []))}
                        />
                        {t.none}
                      </label>
                    )}
                    <span className="sheet-meta">
                      {[a.count > 1 ? t.people(a.count) : t.row(a.row), codes === undefined ? t.notRead : ""].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="row-wrap">
            {filter === "unread" && found.length > 0 ? (
              <button type="button" className="btn" onClick={restart}>
                {t.next}
              </button>
            ) : (
              found.length > limit && (
                <button type="button" className="btn" onClick={() => setLimit(limit + PAGE)}>
                  {t.more}
                </button>
              )
            )}
          </div>
          {blank > 0 && <p className="sheet-meta">{t.blank(blank)}</p>}
        </>
      )}
      <div>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </div>
  );
};

export const OpenAnswersPanel: React.FC<{ session: Session }> = ({ session }) => {
  const { locale } = useI18n();
  const t = openAnswersText[locale];
  const { data, preparation, busy, change, setTab, saveThemes } = session;
  const [open, setOpen] = useState<{ set: ThemeSet; reader: Reader } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const sets = preparation.themes ?? [];
  const waiting = data ? writtenColumns(data, preparation) : [];
  if (!data || (waiting.length === 0 && sets.length === 0)) return null;

  const working = busy !== null;
  const nameOf = (key: string) => data.columns.find((c) => c.key === key)?.name ?? key;
  const analyse = (set: ThemeSet, kind: "descriptives" | "readers") => {
    change({ kind, chosen: codeKeys(set, "answers"), partners: {} });
    setTab("analyse");
  };

  return (
    <details className="sheet qn-join" aria-label={t.title} open={sets.length > 0 || undefined}>
      <summary className="sheet-title">{t.title}</summary>
      <div className="stack">
        <p className="sheet-meta">{t.hint}</p>
        {error !== null && (
          <p className="callout callout-err" role="alert">
            {explainError(error, locale)}
          </p>
        )}
        {open ? (
          <ReadAnswers key={open.set.column + open.reader} session={session} start={open.set} reader={open.reader} onClose={() => setOpen(null)} />
        ) : (
          <>
            {sets.length > 0 && (
              <ul className="qn-list">
                {sets.map((s) => {
                  const [first, second] = [s.answers, s.second].map((r) => Object.keys(r).length);
                  const all = data.columns.find((c) => c.key === s.column)?.distinct ?? 0;
                  const ready = !working && s.codes.length > 0 && first > 0;
                  return (
                    <li key={s.column}>
                      <div>
                        <strong>
                          <Mixed>{nameOf(s.column)}</Mixed>
                        </strong>
                        <p className="sheet-meta">
                          {t.summary(s.codes.length, Math.min(first, all), all)} {second > 0 && t.secondSummary(second)}
                        </p>
                      </div>
                      <div className="row-wrap">
                        <button type="button" className="btn btn-sm" disabled={working} onClick={() => setOpen({ set: s, reader: "answers" })}>
                          {t.go}
                        </button>
                        <button type="button" className="btn btn-sm" disabled={!ready} onClick={() => analyse(s, "descriptives")}>
                          {t.count}
                        </button>
                        <button type="button" className="btn btn-sm" disabled={!ready} onClick={() => setOpen({ set: s, reader: "second" })}>
                          {t.second}
                        </button>
                        {second > 0 && (
                          <button type="button" className="btn btn-sm" disabled={!ready} onClick={() => analyse(s, "readers")}>
                            {t.compare}
                          </button>
                        )}
                        {removing === s.column ? (
                          <>
                            <span>{t.removeSure}</span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={working}
                              onClick={async () => {
                                setRemoving(null);
                                setError(await saveThemes(emptySet(s.column), questionnaireText[locale].words));
                              }}
                            >
                              {t.remove}
                            </button>
                            <button type="button" className="btn btn-sm" onClick={() => setRemoving(null)}>
                              {t.keep}
                            </button>
                          </>
                        ) : (
                          <button type="button" className="btn btn-sm" disabled={working} onClick={() => setRemoving(s.column)}>
                            {t.remove}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {waiting.length > 0 && (
              <label className="row-wrap sheet-meta">
                {t.choose}
                <select className="select" value="" disabled={working} onChange={(e) => setOpen({ set: emptySet(e.target.value), reader: "answers" })}>
                  <option value="">{t.pick}</option>
                  {waiting.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name} ({t.different(c.distinct)})
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
      </div>
    </details>
  );
};
