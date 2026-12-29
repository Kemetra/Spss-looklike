import React from "react";
import { Check, Expand, FileDown, History, TriangleAlert } from "lucide-react";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { SavedFiles } from "../components/SavedFiles";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { directionOn } from "../i18n/direction";
import { explainOutputError } from "../i18n/outputs";
import { reasonOf, wordingText } from "../i18n/thesisWording";
import { useLook } from "../look";
import { usePlansNow } from "./plansNow";
import { saveReports } from "./saveReports";
import { noEvidence } from "./findings";
import { evidenceOf } from "./textEvidence";
import { sayBasis, sayCell, textReport } from "./textReport";
import { useThesisSave } from "./thesisFiles";
import type { Remark, RemarkState, Wording } from "./thesisWording";
import "../styles/desk.css";

const ICONS = { differs: TriangleAlert, old: History, wide: Expand, withheld: TriangleAlert, missing: null, unknown: null, match: Check };
const STATES: (RemarkState | "match")[] = ["differs", "old", "wide", "withheld", "missing", "match", "unknown"];

const State: React.FC<{ state: RemarkState | "match" }> = ({ state }) => {
  const { locale } = useI18n();
  const Icon = ICONS[state];
  return (
    <span className={`th-mark th-${state}`}>
      {Icon && <Icon size={14} aria-hidden="true" />}
      {wordingText[locale].states[state]}
    </span>
  );
};

/** For each number that fits, the cell of the saved result that has it. */
const Sources: React.FC<{ wording: Wording; resultLink: (itemId: string | null) => React.ReactNode }> = ({ wording, resultLink }) => {
  const { locale, dir } = useI18n();
  const t = wordingText[locale];
  const { standing } = usePlansNow();
  // The digits of the thesis decide how a number is shown.
  useLook();
  const sentences = evidenceOf(wording.numbers, locale);
  return (
    <div className="stack">
      <p className="sheet-meta">{t.whereHint}</p>
      <div className="table-scroll">
        <table className="data-table th-found th-sources">
          <thead>
            <tr>
              {Object.values(t.columns).map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sentences.flatMap((s, i) => {
              const lines = s.numbers.flatMap((n) => n.sources.map((source, k) => ({ n, source, isFirst: k === 0 })));
              return lines.map(({ n, source: { item, cells, why }, isFirst }, k) => (
                <tr key={`${i}-${k}`}>
                  {k === 0 && (
                    <td rowSpan={lines.length} dir={directionOn(dir, s.text)}>
                      {s.text}
                    </td>
                  )}
                  {isFirst && (
                    <td rowSpan={n.sources.length} className="tabular">
                      <bdi dir="ltr">{n.text}</bdi>
                    </td>
                  )}
                  <td>
                    {resultLink(item.id)}
                    <div className="sheet-meta">{sayBasis(item, standing, locale)}</div>
                    {why && <div>{t.sourceWithheld(noEvidence(why, locale))}</div>}
                  </td>
                  <td>
                    {cells.length === 0 ? t.noCell : cells.map((c) => (
                      <div key={`${c.table}|${c.row}|${c.column}`}>
                        <Mixed>{sayCell(c)}</Mixed>
                      </div>
                    ))}
                  </td>
                  <td className="tabular">
                    <bdi dir="ltr">{[...new Set(cells.map((c) => c.shown))].join(" / ")}</bdi>
                  </td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/** What the sentences of the thesis say beside the saved results. `resultLink`: the way to a result of the list. */
export const TextRemarks: React.FC<{
  wording: Wording;
  feminine: boolean;
  hasHypotheses: boolean;
  resultLink: (itemId: string | null) => React.ReactNode;
}> = ({ wording, feminine, hasHypotheses, resultLink }) => {
  const look = useLook();
  const { standing } = usePlansNow();
  const { save: write, saving, saved } = useThesisSave();
  const { locale, dir } = useI18n();
  const t = wordingText[locale];
  const { remarks, fits, parts } = wording;
  const review = remarks.filter((r) => r.state !== "unknown");
  const unread = remarks.filter((r) => r.state === "unknown");
  const count = (state: RemarkState | "match") => (state === "match" ? fits : remarks.filter((r) => r.state === state).length);
  // The sentences of the thesis stand in this sheet, so no name in it is exchanged.
  const save = () => write({ title: t.save, name: (l) => wordingText[l].file, ext: "docx", write: (dest, l) => saveReports(dest, [textReport(wording, standing, feminine, l)], look) });
  const list = (some: Remark[]) => (
    <ul className="th-mentions">
      {some.map((r) => (
        <li key={r.id} className="stack">
          <p className="row-wrap">
            <State state={r.state} />
            <span className="sheet-meta">
              <Mixed>{r.heading}</Mixed>
            </span>
          </p>
          <blockquote className="dk-quote" dir={directionOn(dir, r.text)}>{r.text}</blockquote>
          <p>
            <Mixed>{reasonOf(r.state, r.about, feminine, locale)}</Mixed>
          </p>
          {r.itemId && (
            <p className="sheet-meta">
              {t.result}: {resultLink(r.itemId)}
            </p>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="sheet stack" aria-label={t.title}>
      <div>
        <h2 className="sheet-title">{t.title}</h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {parts.length === 0 ? (
        <p>{t.noParts}</p>
      ) : (
        <>
          <ul className="th-totals">
            {STATES.filter((s) => count(s) > 0).map((s) => (
              <li key={s}>
                <State state={s} /> <strong className="tabular">{count(s)}</strong>
              </li>
            ))}
          </ul>
          {review.length === 0 ? <p>{t.nothing}</p> : <h3 className="da-table-title">{`${t.toReview} (${review.length})`}</h3>}
          {review.length > 0 && list(review)}
          {wording.admitted.map((a) => (
            <div key={`${a.itemId}|${a.text}`} className="callout callout-info"><div className="stack">
              <p>
                <Mixed>{t.admitted(a.text, noEvidence(a.why, locale))}</Mixed>
              </p>
              <p>
                {t.result}: {resultLink(a.itemId)}
              </p>
            </div></div>
          ))}
          {unread.length > 0 && <Disclosure title={t.unread(unread.length)}>{list(unread)}</Disclosure>}
          {wording.numbers.length > 0 && (
            <Disclosure title={t.where(wording.numbers.reduce((n, f) => n + f.numbers.length, 0))}>
              <Sources wording={wording} resultLink={resultLink} />
            </Disclosure>
          )}
          {api.isTauri() && (
            <div className="row-wrap">
              <button type="button" className="btn btn-sm" onClick={() => void save()} disabled={saving}>
                <FileDown size={15} aria-hidden="true" />
                {saving ? t.saving : t.save}
              </button>
            </div>
          )}
          {saved && ("files" in saved ? <SavedFiles files={saved.files} /> : <p className="callout callout-err" role="alert">{explainOutputError(saved.error, locale)}</p>)}
          <div className="sheet-meta">
            <p>{t.read(parts.map((p) => t.parts[p]).join(t.comma))}</p>
            {!hasHypotheses && <p>{t.noHypotheses}</p>}
          </div>
        </>
      )}
    </section>
  );
};
