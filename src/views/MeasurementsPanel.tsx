import React, { useEffect, useRef, useState } from "react";
import { CircleCheck, CircleX, FilePlus2, FileSpreadsheet, FolderOpen, Layers, X } from "lucide-react";
import { api, pickDataFileDialog, pickSaveFileDialog } from "../api/client";
import { ActionMenu, type Entry } from "../components/ActionMenu";
import { ChangesNote } from "../components/FileNotes";
import { Mixed, NameOption } from "../components/Mixed";
import { useI18n } from "../i18n";
import { explainMeasuring, measurementsText, type MeasurementsText } from "../i18n/measurements";
import { shortList } from "../i18n/mends";
import { samePlace } from "../recentTheses";
import type { Preparation } from "../types/dataAnalysis";
import type { Combined, Combining, SharedColumn, Time } from "../types/measurements";
import { entryFor, isFar, isPrepared, nameOf, type DataEntry } from "./dataShelf";
import { useDataToday } from "./filesNow";
import { MOST_TIMES, firstPair, nextName, placeFor, whoLeft, withBy, withTimes } from "./measurements";
import { bareName } from "./studyMove";
import type { useDataAnalysis } from "./useDataAnalysis";
import type { useOutputs } from "./useOutputs";
import "../styles/measurements.css";
import { isolated } from "../i18n/direction";

type Locale = "ar" | "en";
const fileOf = (path: string) => path.split(/[\\/]/).pop() ?? path;
const listOf = (names: string[], locale: Locale) => shortList(names.map((n) => isolated(n, locale)), locale);
/** Rows are few and matter one by one, so more of them are named than of anything else. */
const rowsOf = (rows: number[], total: number, locale: Locale) => rows.join(locale === "ar" ? "، " : ", ") + (total > rows.length ? "…" : "");

/** What a preparation holds, in a few words. */
function partsOf(p: Preparation, t: MeasurementsText): string[] {
  const has = (x: unknown[] | undefined) => (x?.length ?? 0) > 0;
  return [
    p.axes.length > 0 && t.parts.axes(p.axes.length),
    has(p.codings) && t.parts.numbers,
    p.axes.some((a) => a.reversed.length > 0) && t.parts.reversed,
    has(p.missing) && t.parts.missing,
    has(p.mends) && t.parts.mends,
    has(p.themes) && t.parts.written,
    p.excluded?.some((e) => e.type !== "rows") && t.parts.out,
  ].filter((x): x is string => Boolean(x));
}

/**
 * Several measurements of the same people become one file with a row for each person. Nothing is matched by the order
 * of the rows, the person confirms the column that says who is who, and everybody who stays out is named.
 */
export const MeasurementsPanel: React.FC<{ session: ReturnType<typeof useDataAnalysis>; outputs: ReturnType<typeof useOutputs> }> = ({ session, outputs }) => {
  const { locale } = useI18n();
  const iso = (text: string) => isolated(text, locale);
  const t = measurementsText[locale];
  const { measuring, setMeasuring, busy, error: failed, setError: setFailed, cancelLook, combine, timeFrom } = session;
  const { files } = useDataToday();
  const { how, into } = measuring!;
  const { times } = how;
  const [found, setFound] = useState<Combined | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [waits, setWaits] = useState(false);
  const [adding, setAdding] = useState(false);
  /** The columns that the person confirmed. Another column has to be confirmed again. */
  const bys = JSON.stringify(times.map((x, i) => x.by ?? found?.times[i]?.by ?? null));
  const [sure, setSure] = useState(into ? bys : "");
  const set = (next: Combining) => {
    setFailed(null);
    setMeasuring({ how: next, into });
  };
  const round = useRef(0);
  /** Goes up when the files are to be read once more though nothing was chosen. */
  const [again, setAgain] = useState(0);

  const asked = JSON.stringify(how);
  useEffect(() => {
    const mine = ++round.current;
    const how = JSON.parse(asked) as Combining;
    if (how.times.length < 2) {
      setFound(null);
      setError(null);
      setWaits(false);
      return;
    }
    setWaits(true);
    // A name is typed letter by letter.
    const timer = setTimeout(async () => {
      try {
        const next = await api.previewMeasurements(how);
        if (mine !== round.current) return;
        setFound(next);
        setError(null);
      } catch (e) {
        if (mine === round.current) setError(e);
      } finally {
        if (mine === round.current) setWaits(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [asked, again]);

  const off = busy !== null || adding;
  const names = times.map((x) => x.name.trim());
  const fits = found !== null && found.times.length === times.length;
  const facts = fits ? found.times : null;
  const known = facts?.every((f) => f.by !== null) ?? false;

  const add = async (path: string, sheet: string | null = null) => {
    setAdding(true);
    setError(null);
    try {
      const next = await timeFrom(path, sheet, nextName(times, t.names, t.more), times[0].reading);
      // The same table twice says nothing. The next sheet of the file is the likelier wish.
      const isHere = (s: string | null) => times.some((x) => samePlace(x.path, path) && x.sheet === s);
      if (isHere(next.sheet)) {
        const { sheets } = await api.previewDataset(path, { sheet: next.sheet, encoding: next.encoding, reading: next.reading });
        const free = sheets.find((s) => !isHere(s));
        if (free) return set(withTimes(how, [...times, await timeFrom(path, free, next.name, times[0].reading)]));
      }
      set(withTimes(how, [...times, next]));
    } catch (e) {
      setError(e);
    } finally {
      setAdding(false);
    }
  };
  const pick = async () => {
    const file = await pickDataFileDialog(t.add);
    if (file) await add(file);
  };
  /** Another sheet is read as the first measurement is, so its questions get the same names. */
  const change = async (i: number, sheet: string) => {
    setAdding(true);
    try {
      const next = await timeFrom(times[i].path, sheet, times[i].name, times[0].reading);
      set(withTimes(how, times.map((x, j) => (j === i ? next : x))));
    } catch (e) {
      setError(e);
    } finally {
      setAdding(false);
    }
  };

  const [sheets, setSheets] = useState<string[]>([]);
  const first = times[0];
  useEffect(() => {
    let still = true;
    // Until there are two, nothing else has read the first file.
    api.previewDataset(first.path, { sheet: first.sheet, encoding: first.encoding, reading: first.reading }).then((seen) => still && setSheets(seen.sheets), () => {});
    return () => {
      still = false;
    };
  }, [first.path, first.sheet, first.encoding, first.reading]);

  const used = (path: string, sheet: string | null) => times.some((x) => samePlace(x.path, path) && x.sheet === sheet);
  const ready = outputs.shelf.all.filter(
    (e) => e.from === null && e.id !== into?.id && e.work.source.type === "file" && !isFar(e.work.source) && !used(e.work.source.path, e.work.sheet ?? null) && !samePlace(e.work.source.path, first.path),
  );
  const free = sheets.filter((s) => !used(first.path, s));
  const entries: Entry[] = [
    ...(free.length > 0 && sheets.length > 1 ? [{ head: t.inSame }, ...free.map((s): Entry => ({ id: `sheet:${s}`, label: s, icon: Layers, own: true, run: () => void add(first.path, s) })), "line" as const] : []),
    ...(ready.length > 0
      ? [{ head: t.inThesis }, ...ready.map((e: DataEntry): Entry => ({ id: e.id, label: nameOf(e), icon: FileSpreadsheet, own: true, run: () => void (e.work.source.type === "file" && add(e.work.source.path, e.work.sheet)) })), "line" as const]
      : []),
    { id: "file", label: t.addFile, icon: FolderOpen, run: () => void pick() },
  ];

  const works = times.map((x) => entryFor(outputs.shelf, { ...x, source: { type: "file", path: x.path } })?.work);
  const from = works.findIndex((w) => w && isPrepared(w));
  const prepared = !into && from >= 0 ? works[from]!.preparation! : null;

  const open = into && files({ source: { type: "file", path: into.path }, sheet: null, encoding: null, reading: null });
  /** The person wrote something in the file that the app made. */
  const byHand = Boolean(into && open && open.sha256 !== into.sha256);
  const save = async () => {
    if (!found) return;
    const { extension } = found;
    const again = into && into.path.toLowerCase().endsWith(`.${extension}`) ? into.path : null;
    // A file that stayed on another computer has only its name here.
    const hasFolder = again !== null && again !== bareName(again);
    const first = again !== null && !hasFolder ? placeFor(how, extension).replace(/[^\\/]+$/, () => again) : placeFor(how, extension);
    const place = hasFolder && !byHand ? again : await pickSaveFileDialog(t.saveTitle, first, extension, extension === "sav" ? "SPSS" : "Excel");
    if (!place) return;
    const done = await combine(how, place, found.times.map((f) => f.sha256), (data, made) => ({ pair: firstPair(data, made.columns, names), left: how.keepApart ? whoLeft(data, made, names) : null }));
    // One of the files may have changed, and the numbers on the page are from before that.
    if (!done) setAgain((n) => n + 1);
  };

  const problem = failed ?? error;
  return (
    <section className="sheet stack ms-panel" aria-labelledby="ms-title" aria-busy={waits || off}>
      <div>
        <h2 className="sheet-title" id="ms-title">{t.title}</h2>
        <p className="sheet-meta">{t.what}</p>
      </div>

      <div className="stack ms-part">
        <h3>{t.first}</h3>
        <p className="sheet-meta">{t.firstHint}</p>
        <ol className="ms-times">
          {times.map((x, i) => (
            <li key={i}>
              <input className="input" dir="auto" maxLength={40} aria-label={t.nameOf(i + 1)} value={x.name} onChange={(e) => set({ ...how, times: times.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} />
              <span className="ms-file" title={x.path}>
                <Mixed>{fileOf(x.path)}</Mixed>
                {facts && <span className="sheet-meta"> {t.people(facts[i].rows)}</span>}
              </span>
              {facts && facts[i].sheets.length > 1 && (
                <label className="row-wrap sheet-meta">
                  {t.sheet}
                  <select className="select" value={facts[i].sheet ?? ""} disabled={off} onChange={(e) => void change(i, e.target.value)}>
                    {facts[i].sheets.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              )}
              {times.length > 2 && (
                <button type="button" className="btn btn-sm" aria-label={t.remove(x.name)} title={t.remove(x.name)} disabled={off} onClick={() => set(withTimes(how, times.filter((_, j) => j !== i)))}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
              <ChangesNote quiet changes={facts?.[i].changes} />
            </li>
          ))}
        </ol>
        {times.length < MOST_TIMES && (
          <div className="row-wrap">
            <ActionMenu label={t.add} entries={entries} icon={FilePlus2} className={`btn${times.length < 2 ? " btn-primary" : " btn-sm"}`} />
            {times.length < 2 && <span className="sheet-meta">{t.addOne}</span>}
          </div>
        )}
      </div>

      {(waits || adding) && !facts && <p role="status">{t.reading}</p>}
      {facts && found && (
        <>
          <Who found={found} times={times} off={off} isSure={known && sure === bys} onSure={(on) => setSure(on ? bys : "")} onPick={(i, by) => set(withBy(how, i, by))} onKey={(key) => set({ ...how, same: [], times: times.map((x, i) => ({ ...x, by: key[i] })) })} />
          {known && <People found={found} how={how} names={names} off={off} onChange={set} />}
          {known && found.people > 0 && <Columns found={found} how={how} names={names} off={off} onChange={set} />}
          {known && prepared && partsOf(prepared, t).length > 0 && (
            <p className="callout">
              {t.prepared(iso(names[from]), listOf(partsOf(prepared, t), locale))} {prepared.excluded?.some((e) => e.type === "rows") && t.rowsStay}
            </p>
          )}
        </>
      )}

      {problem !== null && (
        <p className="callout callout-err" role="alert">
          {explainMeasuring(problem, locale)}
        </p>
      )}
      {byHand && <p className="callout callout-warn">{t.byHand}</p>}
      <div className="row-wrap">
        {facts && found && (
          <button type="button" className="btn btn-primary" disabled={off || waits || sure !== bys || !known || found.people === 0} aria-describedby="ms-result" onClick={() => void save()}>
            {into ? t.saveAgain : t.save}
          </button>
        )}
        <button type="button" className="btn" disabled={off} onClick={cancelLook}>
          {t.cancel}
        </button>
        {facts && found && known && (
          <span className="sheet-meta" id="ms-result" role="status">
            {sure !== bys ? t.confirmFirst : found.people > 0 ? t.result(found.people, found.columns.length) : t.errors.measure_nobody}
          </span>
        )}
      </div>
    </section>
  );
};

/** The column that says who the person is, in each measurement. */
const Who: React.FC<{ found: Combined; times: Time[]; off: boolean; isSure: boolean; onSure: (on: boolean) => void; onPick: (time: number, by: string | null) => void; onKey: (key: string[]) => void }> = ({ found, times, off, isSure, onSure, onPick, onKey }) => {
  const { locale } = useI18n();
  const iso = (text: string) => isolated(text, locale);
  const t = measurementsText[locale];
  const { times: facts, keys } = found;
  const known = facts.every((f) => f.by !== null);
  const counting = facts.filter((f) => f.countsRows).length > 1;
  const called = [...new Set(facts.flatMap((f) => f.by ?? []))];
  const isProposed = known && !counting && keys.some((key) => key.every((k, i) => k === facts[i].by));
  /** The columns are called alike everywhere, so one list is enough. */
  const shared = facts[0].columns.filter((c) => facts.every((f) => f.columns.includes(c)));
  const oneList = shared.length > 0 && (known ? called.length === 1 : facts.every((f) => f.by === null) && !keys.some((k) => new Set(k).size > 1));
  const options = (columns: string[], likely: string[]) => (
    <>
      <option value="">{t.pick}</option>
      {likely.length > 0 && (
        <optgroup label={t.likely}>
          {likely.map((c) => (
            <NameOption key={c} value={c}>{c}</NameOption>
          ))}
        </optgroup>
      )}
      <optgroup label={t.others}>
        {columns.filter((c) => !likely.includes(c)).map((c) => (
          <NameOption key={c} value={c}>{c}</NameOption>
        ))}
      </optgroup>
    </>
  );
  return (
    <div className="stack ms-part">
      <h3>{t.who}</h3>
      <p className="sheet-meta">{t.whoHint}</p>
      <div className="row-wrap ms-who">
        {oneList ? (
          <select className="select" aria-label={t.who} value={facts[0].by ?? ""} disabled={off} onChange={(e) => e.target.value && onKey(times.map(() => e.target.value))}>
            {options(shared, keys.filter((k) => new Set(k).size === 1).map((k) => k[0]))}
          </select>
        ) : (
          facts.map((f, i) => (
            <label key={i} className="da-field">
              <span>{t.whoIn(iso(times[i].name))}</span>
              <select className="select" value={f.by ?? ""} disabled={off} onChange={(e) => e.target.value && onPick(i, e.target.value)}>
                {options(f.columns, [...new Set(keys.map((k) => k[i]))])}
              </select>
            </label>
          ))
        )}
      </div>
      {isProposed && <p className="sheet-meta">{t.proposed(called.map(iso).join(" / "))}</p>}
      {!known && (
        <p className="callout callout-warn">
          {keys.length === 0 && t.nobody} {t.noOrder}
        </p>
      )}
      {known && counting && <p className="callout callout-warn">{t.counts}</p>}
      {known && (
        <label className="da-check ms-sure">
          <input type="checkbox" checked={isSure} disabled={off} onChange={(e) => onSure(e.target.checked)} />
          <span>{t.confirm}</span>
        </label>
      )}
    </div>
  );
};

/** Who is in every measurement, and by name who is not. */
const People: React.FC<{ found: Combined; how: Combining; names: string[]; off: boolean; onChange: (next: Combining) => void }> = ({ found, how, names, off, onChange }) => {
  const { locale } = useI18n();
  const iso = (text: string) => isolated(text, locale);
  const t = measurementsText[locale];
  const { times: facts, apart, apartTotal, near, repeated, repeatedTotal } = found;
  const nameless = facts.reduce((n, f) => n + f.namelessTotal, 0);
  const where = (rows: (number | null)[]) => rows.flatMap((r, i) => (r === null ? [] : [t.at(iso(names[i]), r)])).join(locale === "ar" ? "، " : ", ");
  const isSame = (first: string, second: string, rows: (number | null)[]) =>
    onChange({ ...how, same: [...how.same, ...rows.flatMap((r, time) => (r === null ? [] : [{ time, text: second, knownAs: first }]))] });
  /** One pair can stand for two measurements. */
  const pairs = [...new Map(how.same.map((s) => [JSON.stringify([s.knownAs, s.text]), s])).values()];
  return (
    <div className="stack ms-part">
      <h3>{t.found}</h3>
      <ul className="ms-counts">
        <li className={found.matched > 0 ? "is-ok" : "is-bad"}>
          {found.matched > 0 ? <CircleCheck size={15} aria-hidden="true" /> : <CircleX size={15} aria-hidden="true" />}
          {t.matched(found.matched)}
        </li>
        {facts.map((f, i) => f.missing > 0 && <li key={i}>{t.missing(iso(names[i]), f.missing)}</li>)}
        {nameless > 0 && <li>{t.namelessAll(nameless)}</li>}
      </ul>

      {(near.length > 0 || pairs.length > 0) && (
        <div className="callout stack">
          {near.length > 0 && (
            <>
              <strong>{t.nearTitle}</strong>
              <p className="sheet-meta">{t.nearHint}</p>
              <ul className="ms-near">
                {near.map(({ first, second }) => (
                  <li key={`${first.text}|${second.text}`}>
                    <span>
                      <Mixed>{first.text}</Mixed> <span className="sheet-meta">({where(first.rows)})</span>
                    </span>
                    <span>
                      <Mixed>{second.text}</Mixed> <span className="sheet-meta">({where(second.rows)})</span>
                    </span>
                    <button type="button" className="btn btn-sm" disabled={off} aria-label={`${t.isOne}: ${first.text} = ${second.text}`} onClick={() => isSame(first.text, second.text, second.rows)}>
                      {t.isOne}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {pairs.map(({ text, knownAs }) => (
            <p key={`${text}|${knownAs}`} className="row-wrap">
              {t.one(iso(knownAs), iso(text))}
              <button type="button" className="link" disabled={off} onClick={() => onChange({ ...how, same: how.same.filter((s) => s.text !== text || s.knownAs !== knownAs) })}>
                {t.undo}
              </button>
            </p>
          ))}
        </div>
      )}

      {repeatedTotal > 0 && (
        <div className="callout callout-warn stack">
          <strong>{t.repeatedTitle(repeatedTotal)}</strong>
          <ul className="ms-lines">
            {repeated.map((r) => (
              <li key={`${r.time}|${r.text}`}>{t.repeatedOf(iso(r.text), iso(names[r.time]), rowsOf(r.rows, r.rows.length, locale))}</li>
            ))}
          </ul>
          <div role="radiogroup" aria-label={t.repeatedHow}>
            <span>{t.repeatedHow}</span>
            {(["out", "first", "last"] as const).map((way) => (
              <label key={way} className="da-check">
                <input type="radio" name="ms-repeated" checked={how.repeated === way} disabled={off} onChange={() => onChange({ ...how, repeated: way })} />
                <span>{t.repeatedWays[way]}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {facts.map((f, i) => f.namelessTotal > 0 && <p key={i} className="callout callout-warn">{t.nameless(iso(names[i]), rowsOf(f.nameless, f.namelessTotal, locale), f.namelessTotal)}</p>)}

      {apartTotal > 0 && (
        <details className="ms-apart" open={apartTotal <= 12}>
          <summary>{t.apartTitle(apartTotal)}</summary>
          <p className="sheet-meta">{how.keepApart ? t.apartIn : t.apartOut}</p>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t.person}</th>
                  {names.map((name, i) => (
                    <th key={i} scope="col"><Mixed>{name}</Mixed></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {apart.map((p) => (
                  <tr key={p.text}>
                    <th scope="row"><Mixed>{p.text}</Mixed></th>
                    {p.rows.map((r, i) => (
                      <td key={i}>{r === null ? "-" : t.row(r)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {apart.length < apartTotal && <p className="sheet-meta">{t.listed(apart.length, apartTotal)}</p>}
          <label className="da-check">
            <input type="checkbox" checked={how.keepApart} disabled={off} onChange={(e) => onChange({ ...how, keepApart: e.target.checked })} />
            <span>{t.keepApart}</span>
          </label>
        </details>
      )}
    </div>
  );
};

/** What stands in the new file once for a person, and what for each measurement. */
const Columns: React.FC<{ found: Combined; how: Combining; names: string[]; off: boolean; onChange: (next: Combining) => void }> = ({ found, how, names, off, onChange }) => {
  const { locale } = useI18n();
  const iso = (text: string) => isolated(text, locale);
  const t = measurementsText[locale];
  const { shared, columns } = found;
  const called = (c: SharedColumn) => c.asked ?? c.name;
  const once = shared.filter((c) => c.once).map(called);
  const each = shared.filter((c) => !c.once);
  const alone = columns.filter((c) => c.time !== null && c.from.filter(Boolean).length === 1).map((c) => c.name);
  /** The first question of the study, not the time of the answer, which stands first in every form. */
  const last = each.at(-1);
  const sample = last && called(last);
  const odd = shared.filter((c) => c.examples.length > 0);
  return (
    <div className="stack ms-part">
      <h3>{t.columns}</h3>
      <ul className="ms-lines">
        <li>{once.length > 0 ? t.once(listOf(once, locale)) : t.onceNone}</li>
        {sample && <li>{t.each(each.length, names.map((n) => iso(`${sample} (${n})`)).join(locale === "ar" ? "، " : ", "))}</li>}
        {alone.length > 0 && <li>{t.alone(listOf(alone, locale))}</li>}
      </ul>
      {odd.map((c) => (
        <div key={c.name} className={`callout${c.fact ? " callout-warn" : ""}`}>
          <div className="callout-lines">
            <p>
              {c.fact ? t.fact(iso(called(c)), c.differing, c.compared) : t.differs(iso(called(c)), c.differing, c.compared)} {c.fact && c.differing * 5 > c.compared && t.factMany}
            </p>
            <ul className="ms-lines">
              {c.examples.map((e) => (
                <li key={e.person}>
                  <Mixed>{e.person}</Mixed>: {names.map((n, i) => `${iso(n)}: ${iso(e.values[i] || "-")}`).join(locale === "ar" ? "، " : ", ")}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
      <details>
        <summary>{t.change}</summary>
        <p className="sheet-meta">{t.changeHint}</p>
        <div className="tm-columns">
          {shared.map((c) => (
            <label key={c.name} className="da-check">
              <input type="checkbox" checked={c.once} disabled={off} onChange={(e) => onChange({ ...how, once: { ...how.once, [c.name]: e.target.checked } })} />
              <span>
                <Mixed>{called(c)}</Mixed> {c.asked && <Mixed className="sheet-meta">{c.name}</Mixed>}
              </span>
            </label>
          ))}
        </div>
      </details>
    </div>
  );
};
