import React from "react";
import { Check, Expand, History, TriangleAlert } from "lucide-react";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { directionOn } from "../i18n/direction";
import { reasonOf, wordingText } from "../i18n/thesisWording";
import type { Remark, RemarkState, Wording } from "./thesisWording";
import "../styles/desk.css";

const ICONS = { differs: TriangleAlert, old: History, wide: Expand, missing: null, unknown: null, match: Check };
const STATES: (RemarkState | "match")[] = ["differs", "old", "wide", "missing", "match", "unknown"];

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

/** What the sentences of the thesis say beside the saved results. `resultLink`: the way to a result of the list. */
export const TextRemarks: React.FC<{
  wording: Wording;
  feminine: boolean;
  hasHypotheses: boolean;
  resultLink: (itemId: string | null) => React.ReactNode;
}> = ({ wording, feminine, hasHypotheses, resultLink }) => {
  const { locale, dir } = useI18n();
  const t = wordingText[locale];
  const { remarks, fits, parts } = wording;
  const review = remarks.filter((r) => r.state !== "unknown");
  const unread = remarks.filter((r) => r.state === "unknown");
  const count = (state: RemarkState | "match") => (state === "match" ? fits : remarks.filter((r) => r.state === state).length);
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
          {unread.length > 0 && <Disclosure title={t.unread(unread.length)}>{list(unread)}</Disclosure>}
          <div className="sheet-meta">
            <p>{t.read(parts.map((p) => t.parts[p]).join(t.comma))}</p>
            {!hasHypotheses && <p>{t.noHypotheses}</p>}
          </div>
        </>
      )}
    </section>
  );
};
