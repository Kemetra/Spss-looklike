import React, { useMemo } from "react";
import { Unlink } from "lucide-react";
import { useI18n } from "../i18n";
import { chapterText } from "../i18n/chapter";
import { isPrivate, needsDirection, orderIn, tableKeys, withTests, type Linked, type LinkedResult } from "../views/chapter";
import { detailsIn } from "../views/chapterTables";
import { findingsOf, testName, unbroken } from "../views/findings";
import { titleOf } from "../views/outputExport";
import { asksWhichWay, testsAnother } from "../views/hypothesisWords";
import { statesDirection } from "../views/statedDirection";
import { useItemsShown, useReport, useThesisNames } from "../views/thesisFiles";
import { sayIn, translated } from "../views/thesisWords";
import { Disclosure } from "./Disclosure";
import { Mixed, NameOption } from "./Mixed";

/** The numbers of a test, on a line of their own. */
const Stat: React.FC<{ text: string }> = ({ text }) => (
  <bdi className="sheet-meta ch-stat" dir="ltr">
    {unbroken(text)}
  </bdi>
);

/** One linked result: what the decision rests on, the direction, and the tables to show. */
export const LinkEditor: React.FC<{
  linked: Linked;
  /** The text of a hypothesis that says something is there; null for a question or a null hypothesis, which have no direction. */
  text: string | null;
  /** Nobody has said yet which test of a pair decides. */
  open: boolean;
  /** What the numbers of this result lack by now. */
  old: React.ReactNode;
  /** Supporting tables stand at the end of the chapter. */
  appendix: boolean;
  onChange: (link: LinkedResult) => void;
  onRemove: () => void;
  onShow: () => void;
}> = ({ linked, text, open, old, appendix, onChange, onRemove, onShow }) => {
  const { link, item, all, chosen } = linked;
  const { locale } = useI18n();
  const t = chapterText[locale];
  const keys = useMemo(() => tableKeys(item.result), [item.result]);
  const offered = keys.filter((_, i) => !isPrivate(item.result, i));
  const atEnd = useMemo(() => (appendix ? detailsIn(item.result) : []), [appendix, item.result]);
  const tables = useReport(item.result)?.tables ?? [];
  const { words } = useThesisNames();
  // Read only: what is chosen here is kept by its key, which no language changes.
  const labels = useMemo(() => new Map(findingsOf(translated(item.result, sayIn(words, locale)), locale).map((f) => [f.key, f])), [item.result, words, locale]);
  const chosenKeys = chosen.map((f) => f.key);
  const directed = chosen.find((f) => f.directions);
  const directions = directed && (labels.get(directed.key) ?? directed).directions;
  const grouped = chosen.find((f) => f.groups);
  const groups = grouped && (labels.get(grouped.key) ?? grouped).groups?.all;
  const order = grouped ? orderIn(grouped, link.order) : null;
  const ask = text !== null && needsDirection(linked, text);
  /** The decision stands without it, so this is only a question. */
  const which = text !== null && asksWhichWay("research", linked, text);
  /** A test of its own kind has no direction, so the person reads it from the table. */
  const judged = text !== null && !directions && !groups && chosen.length > 0 && statesDirection(text);
  const way = order || (link.expected === null && (ask || which)) ? "" : String(link.expected ?? 0);
  const setWay = (v: string) => onChange({ ...link, order: null, expected: v === "" ? null : (([1, -1, 0] as const).find((x) => String(x) === v) ?? null) });
  const toggle = (list: string[], key: string, on: boolean) => (on ? [...list, key] : list.filter((k) => k !== key));
  const [shown] = useItemsShown(useMemo(() => [item], [item]));
  const name = titleOf(shown, locale);
  return (
    <div className="ch-link stack" role="group" aria-label={name}>
      <div className="ch-linked">
        <button type="button" className="link" onClick={onShow}>
          <Mixed>{name}</Mixed>
        </button>
        <button type="button" className="ch-edit" onClick={onRemove} title={t.unlink} aria-label={`${t.unlink}: ${name}`}>
          <Unlink size={15} aria-hidden="true" />
        </button>
      </div>
      {old}
      {all.length === 0 && <p className="sheet-meta">{t.noFinding}</p>}
      {all.length === 1 && (
        <p className="sheet-meta">
          <Mixed>{testName(item.result, locale)}</Mixed>: <Stat text={all[0].stat} />
        </p>
      )}
      {all.length > 1 && (
        <fieldset className="da-field">
          <legend>{t.decidedBy}</legend>
          <div className="ch-findings">
            {all.map((f) => (
              <label key={f.key} className="da-check">
                <input
                  type="checkbox"
                  checked={chosenKeys.includes(f.key)}
                  onChange={(e) => onChange(withTests(link, all, all.filter((x) => toggle(chosenKeys, f.key, e.target.checked).includes(x.key)).map((x) => x.key)))}
                />
                <span>
                  <bdi dir={locale === "ar" ? "rtl" : "ltr"}>{(labels.get(f.key) ?? f).label}</bdi> <Stat text={f.stat} />
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {open && (
        <p className="callout callout-warn" role="status">
          {t.chooseTest}
        </p>
      )}
      {ask && chosen.length > 0 && (
        <p className="callout callout-warn" role="status">
          {chosen.some((f) => f.between) ? t.chooseStronger : t.chooseDirection}
        </p>
      )}
      {which && (
        <p className="callout callout-warn" role="status">
          {t.whichWay}
        </p>
      )}
      {text !== null && testsAnother("research", linked, text) && (
        <p className="callout callout-warn" role="status">
          {t.testsAnother}
        </p>
      )}
      {(directions || judged) && (
        <label className={ask || which ? "da-field ch-asked" : "da-field"}>
          <span>{t.direction}</span>
          <select className="select" value={way} onChange={(e) => setWay(e.target.value)}>
            {way === "" && <option value="">{t.pickDirection}</option>}
            <option value="1">{directions ? directions[1] : t.sameWay}</option>
            <option value="-1">{directions ? directions[0] : t.otherWay}</option>
            <option value="0">{t.noDirection}</option>
          </select>
        </label>
      )}
      {text !== null && groups && !directions && (
        <div className="row-wrap">
          <label className={ask || which ? "da-field ch-asked" : "da-field"}>
            <span>{t.highest}</span>
            <select
              className="select"
              value={order?.higher ?? way}
              onChange={(e) => (groups.some((g) => g.key === e.target.value) ? onChange({ ...link, expected: null, order: { higher: e.target.value, lower: null } }) : setWay(e.target.value))}
            >
              {way === "" && !order && <option value="">{t.pickDirection}</option>}
              {groups.map((g) => (
                <NameOption key={g.key} value={g.key}>{g.name}</NameOption>
              ))}
              <option value="0">{t.noDirection}</option>
            </select>
          </label>
          {order && (
            <label className="da-field">
              <span>{t.higherThan}</span>
              <select className="select" value={order.lower ?? ""} onChange={(e) => onChange({ ...link, order: { ...order, lower: e.target.value || null } })}>
                <option value="">{t.allOthers}</option>
                {groups
                  .filter((g) => g.key !== order.higher)
                  .map((g) => (
                    <NameOption key={g.key} value={g.key}>{g.name}</NameOption>
                  ))}
              </select>
            </label>
          )}
        </div>
      )}
      <Disclosure title={t.tables} hint={`${offered.filter((k) => !link.skip.includes(k)).length} / ${offered.length}`}>
        <div className="ch-findings">
          {keys.map((key, i) => isPrivate(item.result, i) ? null : (
            <label key={key} className="da-check">
              <input type="checkbox" checked={!link.skip.includes(key)} onChange={(e) => onChange({ ...link, skip: toggle(link.skip, key, !e.target.checked) })} />
              <span>
                <Mixed>{tables[i]?.title}</Mixed>
                {atEnd[i] && <span className="sheet-meta"> ({t.atEnd})</span>}
              </span>
            </label>
          ))}
        </div>
      </Disclosure>
    </div>
  );
};
