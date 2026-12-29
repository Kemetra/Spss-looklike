import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { api } from "../api/client";
import { Mixed, NameOption } from "../components/Mixed";
import { useI18n } from "../i18n";
import { coverageText } from "../i18n/coverage";
import { isolated } from "../i18n/direction";
import { explainResponsesError } from "../i18n/responses";
import type { Coverage, CoverageForm, Frame } from "../types/coverage";
import type { Following } from "../types/responses";
import { sheetDesignText } from "../i18n/sheetDesign";
import { sheetForCoverage, sheetRoles } from "./sheetDesign";
import type { Planning } from "./usePlanning";
import { askedIn, frameOf, judge, NO_COVERAGE, percent, readCount, withAsked, withoutGroup } from "./coverage";

const WAIT = 250;
const badCount = (written: string) => written.trim() !== "" && readCount(written) === null;

/** Whole pairs, single halves and places, beside the people who were asked. Shows numbers, and names nobody. */
export const CoveragePanel: React.FC<{ following: Following; sha256: string; /** Holds the sheet for the answers, which says how people answer. */ planning: Pick<Planning, "sheet" | "library">; onChange: (coverage: CoverageForm) => void }> = ({ following, sha256, planning, onChange }) => {
  const { locale } = useI18n();
  const t = coverageText[locale];
  const quote = (text: string) => isolated(text, locale);
  const f = following.coverage ?? NO_COVERAGE;
  const frame = JSON.stringify({ ...frameOf(f, following.person), expected: sheetRoles(planning.sheet, planning.library) } satisfies Frame);
  /** `frame` tells which choices the counts belong to. */
  const [found, setFound] = useState<{ frame: string; now: Coverage } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [place, setPlace] = useState("");
  const { path } = following;
  /** One reading at a time: a choice that is already out of date is never read. */
  const reading = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    let still = true;
    const timer = setTimeout(() => {
      reading.current = reading.current.then(async () => {
        if (!still) return;
        try {
          const now = await api.responsesCoverage(path, JSON.parse(frame));
          if (!still) return;
          setFound({ frame, now });
          setError(null);
        } catch (e) {
          if (still) setError(e);
        }
      });
    }, WAIT);
    return () => {
      still = false;
      clearTimeout(timer);
    };
  }, [path, frame, sha256]);

  const change = (patch: Partial<CoverageForm>) => onChange({ ...f, ...patch });
  const now = found?.now ?? null;
  // Counts of an earlier choice never stand beside the new one.
  const current = found && found.frame === frame && error === null ? found.now : null;
  const refused = (what: "pair" | "role" | "group") => current?.refused.includes(what) ?? false;
  /** `known` holds the choice too, so that a column that is gone is still seen. */
  const choice = (what: "pair" | "role" | "group", label: string, none: string, columns: string[]) => (
    <div className="da-field">
      <label className="field-label" htmlFor={`cv-${what}`}>
        {label}
      </label>
      <select id={`cv-${what}`} className="select rs-select" value={f[what]} aria-invalid={refused(what)} aria-describedby={`cv-${what}-hint`} onChange={(e) => change({ [what]: e.target.value })}>
        <option value="">{none}</option>
        {[...new Set([...columns, ...(f[what] ? [f[what]] : [])])].map((c) => (
          <NameOption key={c} value={c}>{c}</NameOption>
        ))}
      </select>
      <div id={`cv-${what}-hint`} className="sheet-meta pl-hint">
        {refused(what) ? t.refused : what === "group" ? t.groupHint : ""}
      </div>
    </div>
  );
  const others = (current?.roleAnswers ?? []).length === 2 && f.roles.every((r) => r.trim() === "") ? (current!.roleAnswers as [string, string]) : null;

  const fromSheet = now && sheetForCoverage(planning.sheet, planning.library, f, now);
  const s = sheetDesignText[locale];

  return (
    <section className="sheet stack" aria-label={t.title}>
      <h2 className="sheet-title">{t.title}</h2>
      <p>{t.hint}</p>
      {error !== null && (
        <p className="callout callout-err" role="alert">
          {explainResponsesError(error, locale)}
        </p>
      )}
      {fromSheet && (
        <div className={`callout ${fromSheet.otherwise.length > 0 || fromSheet.people ? "callout-warn" : "callout-info"}`} data-from="sheet">
          <div className="callout-lines">
            {fromSheet.otherwise.length > 0 && <p>{s.coverageOther(fromSheet.otherwise)}</p>}
            {fromSheet.people && <p>{s.coveragePeople(fromSheet.people.name, fromSheet.people.said, fromSheet.people.chosen)}</p>}
            {Object.keys(fromSheet.patch).length > 0 && (
              <>
                <p>
                  {s.coverage} {fromSheet.patch.pair && s.says.pairs(fromSheet.patch.pair)} {fromSheet.patch.roles && s.role(fromSheet.patch.role ?? f.role, fromSheet.patch.roles)}{" "}
                  {fromSheet.patch.group && s.says.places(fromSheet.patch.group)}
                </p>
                <div>
                  <button type="button" className="btn btn-sm btn-primary"
                    onClick={() => {
                      change(fromSheet.patch);
                      // The button goes away with the offer, so the keyboard goes on where its answers now stand.
                      document.getElementById(fromSheet.patch.group && !fromSheet.patch.pair ? "cv-group" : "cv-pair")?.focus();
                    }}
                  >
                    {s.coverageTake}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {choice("pair", t.pair, t.noPair, now?.pairColumns ?? [])}
      {f.pair !== "" && choice("role", t.role, t.noRole, now?.roleColumns ?? [])}
      {f.pair !== "" && f.role !== "" && (
        <div className="row-wrap">
          {([0, 1] as const).map((i) => (
            <label key={i} className="row-wrap sheet-meta">
              {t.roles[i]}
              <input className="input" value={f.roles[i]} onChange={(e) => change({ roles: i === 0 ? [e.target.value, f.roles[1]] : [f.roles[0], e.target.value] })} />
            </label>
          ))}
          {others && (
            <button type="button" className="btn btn-sm" onClick={() => change({ roles: others })}>
              {t.take(quote(others[0]), quote(others[1]))}
            </button>
          )}
        </div>
      )}
      {choice("group", t.group, t.noGroup, now?.groupColumns ?? [])}
      {f.pair !== "" && (
        <div className="da-field">
          <label className="field-label" htmlFor="cv-needed">
            {t.needed}
          </label>
          <input id="cv-needed" className="input pl-number" inputMode="numeric" dir="ltr" value={f.needed} aria-invalid={badCount(f.needed)} onChange={(e) => change({ needed: e.target.value })} />
        </div>
      )}
      {current && (
        <Judged form={f} found={current} person={following.person.type === "column" ? following.person.name : null} onChange={onChange}>
        {f.group !== "" && !refused("group") && !refused("pair") && (
          <form
            className="row-wrap sheet-meta"
            onSubmit={(e) => {
              e.preventDefault();
              const name = place.trim().replace(/\s+/g, " ");
              if (!name) return;
              if (!current.groups.some((g) => g.text === name)) onChange(withAsked(f, name, {}));
              setPlace("");
            }}
          >
            <label className="row-wrap">
              {t.addPlace}
              <input className="input" value={place} onChange={(e) => setPlace(e.target.value)} />
            </label>
            <button type="submit" className="btn btn-sm" disabled={place.trim() === ""}>
              {t.add}
            </button>
          </form>
        )}
        </Judged>
      )}
    </section>
  );
};

const Judged: React.FC<{ form: CoverageForm; found: Coverage; person: string | null; onChange: (coverage: CoverageForm) => void; children: React.ReactNode }> = ({ form: f, found, person, onChange, children }) => {
  const { locale } = useI18n();
  const t = coverageText[locale];
  const quote = (text: string) => isolated(text, locale);
  const { unit, rows, lines } = judge(f, found, person);
  const paired = unit === "pairs";
  const unknown = lines.filter((l) => l.state === "unknown").length;
  const wrong = rows.some((r) => r.name !== "" && Object.values(askedIn(f, r.name)).some(badCount));
  const share = (n: number | null) => (n === null ? <span className="sheet-meta">{t.unknown}</span> : <bdi dir="ltr">{percent(n)}</bdi>);
  const p = found.pairs;
  const pairRows: [string, number][] = p
    ? [
        [t.wholePairs, p.whole],
        ...f.roles.flatMap((r, i): [string, number][] => (r.trim() && (p.halves[i] > 0 || p.byRole[0] + p.byRole[1] > 0) ? [[t.only(quote(r)), p.halves[i]]] : [])),
        ...(p.halves[2] > 0 ? [[t.onlyOne, p.halves[2]] as [string, number]] : []),
        ...(p.sameRole + p.tooMany + p.unclearRole > 0 ? [[t.unsorted, p.sameRole + p.tooMany + p.unclearRole] as [string, number]] : []),
        [t.allPairs, p.codes],
      ]
    : [];
  return (
    <>
      <p className="sheet-meta">{t.numbers[unit]}</p>
      <div className="table-scroll">
        <table className="data-table cv-table">
          <thead>
            <tr>
              <th scope="col">{f.group ? <Mixed>{f.group}</Mixed> : null}</th>
              <th scope="col">{t.columns.eligible}</th>
              <th scope="col">{t.columns.asked}</th>
              <th scope="col">{t.columns[unit]}</th>
              <th scope="col">{t.columns.share}</th>
              {paired && <th scope="col">{t.columns.whole}</th>}
              {paired && <th scope="col">{t.columns.wholeShare}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const name = r.name === null ? t.everybody : r.name || t.noPlace;
              const written = askedIn(f, r.name);
              return (
                <tr key={r.name === null ? "all" : `g:${r.name}`}>
                  <th scope="row">
                    <span className="cv-name">
                      <Mixed>{name}</Mixed>
                      {r.added && (
                        <button type="button" className="btn btn-sm" aria-label={t.remove(name)} title={t.remove(name)} onClick={() => onChange(withoutGroup(f, r.name!))}>
                          <X size={14} aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  </th>
                  {(["eligible", "asked"] as const).map((key) => (
                    <td key={key}>
                      {r.name !== "" && (
                        <input
                          className="input pl-number"
                          inputMode="numeric"
                          dir="ltr"
                          aria-label={(key === "eligible" ? t.eligibleOf : t.askedOf)(name)}
                          value={written[key]}
                          aria-invalid={badCount(written[key])}
                          onChange={(e) => onChange(withAsked(f, r.name, { [key]: e.target.value }))}
                        />
                      )}
                    </td>
                  ))}
                  <td className="num">{r.answered ?? "–"}</td>
                  <td className="num">{share(r.share)}</td>
                  {paired && <td className="num">{r.whole ?? "–"}</td>}
                  {paired && <td className="num">{share(r.wholeShare)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {children}
      {wrong && <p className="callout callout-warn">{t.badNumber}</p>}
      {found.onlyCodes > 0 && <p className="sheet-meta">{t.onlyCodes(found.onlyCodes)}</p>}
      {pairRows.length > 0 && (
        <div className="table-scroll">
          <table className="data-table cv-table">
            <thead>
              <tr>
                <th scope="col">{t.pairsTitle}</th>
                <th scope="col">{t.pairsColumn}</th>
              </tr>
            </thead>
            <tbody>
              {pairRows.map(([name, n]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td className="num">{n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 className="da-table-title">{t.close}</h3>
      <ul className="cv-lines">
        {lines.map((l) => (
          <li key={l.code} data-state={l.state}>
            <strong>{t.states[l.state]}</strong>
            <span>{t.lines[l.code](l, (l.names ?? []).map(quote).join(locale === "ar" ? "، " : ", "), l.of ? percent(l.n! / l.of) : "0%")}</span>
          </li>
        ))}
      </ul>
      {unknown > 0 && <p>{t.open(unknown)}</p>}
      <p className="sheet-meta">{t.bound}</p>
      {lines.some((l) => l.state === "look" && l.code.startsWith("pairs")) && <p className="sheet-meta">{t.find}</p>}
    </>
  );
};
