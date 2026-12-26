import React, { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { useI18n } from "../i18n";
import { SUGGESTED_LIBRARIES, scriptText } from "../i18n/scripts";
import type { ScriptSession } from "../views/useScripts";
import { Disclosure } from "./Disclosure";
import { RText } from "./RText";
import { RJobProgress } from "./RJobProgress";

/** Installs R libraries one at a time or all together, and updates them. */
export const RLibraries: React.FC<{ session: ScriptSession }> = ({ session }) => {
  const { locale } = useI18n();
  const t = scriptText[locale].libraries;
  const { libraries, loadLibraries, libraryResult, running, job, changeLibraries } = session;
  const [other, setOther] = useState("");

  useEffect(loadLibraries, [loadLibraries]);

  const found = new Map((libraries ?? []).map((l) => [l.name, l]));
  const suggested = SUGGESTED_LIBRARIES.map((s) => s.name);
  const absent = suggested.filter((n) => !found.has(n));
  const others = (libraries ?? []).filter((l) => l.own && !suggested.includes(l.name));
  const list = (names: string[]) => names.map((n) => `\u2066${n}\u2069`).join(locale === "ar" ? "، " : ", ");
  const busy = running || libraries === null;
  const ready = absent.length === 0 && suggested.some((n) => found.get(n)?.withApp);

  return (
    <div className="stack">
      <section className="stack">
        <p>{ready ? t.introWithApp : t.intro}</p>
        <div className="row-wrap">
          {absent.length > 0 && (
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => changeLibraries("install", absent)}>
              <Download size={15} aria-hidden="true" />
              {t.installAll(absent.length)}
            </button>
          )}
          <button
            type="button"
            className="btn"
            disabled={busy || (absent.length === suggested.length && others.length === 0)}
            onClick={() => changeLibraries("update", suggested)}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t.updateAll}
          </button>
          {absent.length > 1 && <span className="sheet-meta">{t.allHint}</span>}
        </div>
      </section>

      {running && <RJobProgress job={job} />}

      {libraryResult && !running && (
        <div className={`callout ${libraryResult.failed.length + libraryResult.unknown.length > 0 ? "callout-warn" : "callout-info"}`} role="status">
          <div>
            {libraryResult.stopped && <p>{t.stopped}</p>}
            {libraryResult.installed.length > 0 && <p>{t.done(list(libraryResult.installed.map((l) => `${l.name} ${l.version}`)))}</p>}
            {libraryResult.unknown.length > 0 && <p>{t.unknown(list(libraryResult.unknown))}</p>}
            {libraryResult.failed.length > 0 && <p>{t.failed(list(libraryResult.failed))}</p>}
            {!libraryResult.stopped && libraryResult.installed.length + libraryResult.unknown.length + libraryResult.failed.length === 0 && (
              <p>{t.upToDate}</p>
            )}
            {libraryResult.log && (
              <details>
                <summary>{t.details}</summary>
                <pre className="rs-output" dir="ltr">
                  <RText text={libraryResult.log} />
                </pre>
              </details>
            )}
          </div>
        </div>
      )}

      <section className="sheet stack">
        {libraries === null && !session.error && <p role="status">{t.loading}</p>}
        <div className="table-scroll rs-libraries">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t.name}</th>
                <th>{t.use}</th>
                <th>{t.version}</th>
              </tr>
            </thead>
            <tbody>
              {SUGGESTED_LIBRARIES.map((s) => {
                const here = found.get(s.name);
                return (
                  <tr key={s.name}>
                    <td>
                      <bdi dir="ltr">{s.name}</bdi>
                    </td>
                    <td>{s[locale]}</td>
                    <td>
                      {here ? (
                        <>
                          <bdi dir="ltr" className="tabular">
                            {here.version}
                          </bdi>
                          {!here.own && <div className="sheet-meta">{here.withApp ? t.withApp : t.inYourR}</div>}
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          aria-label={t.installNamed(s.name)}
                          disabled={busy}
                          onClick={() => changeLibraries("install", [s.name])}
                        >
                          {t.install}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <form
          className="da-field"
          onSubmit={(e) => {
            e.preventDefault();
            changeLibraries("install", [other.trim()]);
          }}
        >
          <label className="field-label" htmlFor="rs-other">
            {t.other}
          </label>
          <div className="row-wrap">
            <input
              id="rs-other"
              className="input"
              dir="ltr"
              spellCheck={false}
              autoComplete="off"
              aria-describedby="rs-other-hint"
              value={other}
              onChange={(e) => setOther(e.target.value)}
            />
            <button type="submit" className="btn" disabled={busy || !other.trim()}>
              {t.install}
            </button>
            <span id="rs-other-hint" className="sheet-meta">
              {t.otherHint}
            </span>
          </div>
        </form>
      </section>

      {others.length > 0 && (
        <Disclosure title={t.others} hint={String(others.length)}>
          <p className="sheet-meta">{t.othersHint}</p>
          <p dir="ltr" className="rs-others">
            {others.map((l) => `${l.name} ${l.version}`).join(", ")}
          </p>
        </Disclosure>
      )}
    </div>
  );
};
