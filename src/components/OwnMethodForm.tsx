import React, { useId } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import { useI18n } from "../i18n";
import { isolated } from "../i18n/direction";
import { commandText } from "../i18n/commands";
import { HINTS, commandId, mainOptions } from "../views/commandForm";
import { shortNumber } from "../views/methodLines";
import { NO_CASE, NO_METHOD, agrees, caseScript, caseValues, isPrinted, readTable, takesTable, type CommandScreen, type OwnMethod, type TestCase } from "../views/ownMethod";
import type { ScriptSession } from "../views/useScripts";
import { CommandField } from "./CommandField";
import { Disclosure } from "./Disclosure";
import { RText } from "./RText";
import { ScriptBody } from "./ScriptOutput";

/** What the source prints, beside what R gave for it. */
const Expected: React.FC<{ test: TestCase; onChange: (expected: TestCase["expected"]) => void }> = ({ test, onChange }) => {
  const { locale } = useI18n();
  const t = commandText[locale].own;
  const numbers = test.ran?.numbers ?? [];
  const rows = test.expected.length > 0 ? test.expected : [{ place: "", says: "" }];
  const set = (at: number, patch: Partial<(typeof rows)[number]>) => onChange(rows.map((r, i) => (i === at ? { ...r, ...patch } : r)));
  return (
    <fieldset className="da-field">
      <legend className="field-label">{t.expected}</legend>
      <p className="sheet-meta">{t.expectedHint}</p>
      {rows.map(({ place, says }, i) => {
        const got = numbers.find(([p]) => p === place)?.[1];
        const bad = says.trim() !== "" && !isPrinted(says);
        const label = (text: string) => (rows.length > 1 ? `${text} (${i + 1})` : text);
        return (
          <div key={i} className="cs-expected">
            <select className="select" aria-label={label(t.place)} value={place} onChange={(e) => set(i, { place: e.target.value })}>
              <option value="">{t.choosePlace}</option>
              {place && got === undefined && <option value={place}>{place}</option>}
              {numbers.map(([p, value]) => (
                <option key={p} value={p}>{`\u2066${p} = ${shortNumber(value)}\u2069`}</option>
              ))}
            </select>
            <input className="input" dir="ltr" autoComplete="off" aria-label={label(t.says)} placeholder={t.says} aria-invalid={bad} value={says} onChange={(e) => set(i, { says: e.target.value })} />
            <span role="status">
              {bad && <span className="cs-bad">{t.notPrinted}</span>}
              {got !== undefined && isPrinted(says) && <strong className={agrees(says, got) ? undefined : "cs-bad"}>{agrees(says, got) ? t.fits : t.differs}</strong>}
            </span>
            {test.expected.length > 0 && (
              <button type="button" className="btn btn-sm" aria-label={t.drop(isolated(place, locale))} onClick={() => onChange(rows.filter((_, n) => n !== i))}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}
      <div>
        <button type="button" className="btn btn-sm" onClick={() => onChange([...rows, { place: "", says: "" }])}>
          <Plus size={14} aria-hidden="true" />
          {t.another}
        </button>
      </div>
    </fieldset>
  );
};

/** Where the person writes down what stands behind a command that the app does not know, and tries it on an example with a known answer. */
export const OwnMethodForm: React.FC<{ session: ScriptSession; screen: CommandScreen; onChange: (own: OwnMethod) => void; onRun: () => void }> = ({ session, screen, onChange, onRun }) => {
  const { locale } = useI18n();
  const t = commandText[locale].own;
  const id = useId();
  const own = screen.own ?? NO_METHOD;
  const { test } = own;
  const { running, shown } = session;
  const form = screen.forms.find((f) => f.id === screen.formId)!;
  const hint = HINTS[commandId(screen.command)];
  const table = readTable(test?.table ?? "");
  const code = caseScript(screen);
  const filled = caseValues(screen);
  const main = mainOptions(form, hint);
  const fields = form.options.filter((o) => {
    const { mode, text } = filled[o.name] ?? { mode: "code" };
    if (mode === "data") return false;
    // A model that is written as text names its columns too, so the example needs one of its own.
    return takesTable(mode) ? main.includes(o) || o.name in (test?.values ?? {}) || screen.values[o.name]?.columns?.length : (mode === "text" || mode === "code") && Boolean(text?.trim() || screen.values[o.name]?.text?.trim());
  });
  // What ran before no longer speaks for a table or columns that changed.
  const setTest = (patch: Partial<TestCase>) => onChange({ ...own, test: { ...(test ?? NO_CASE), ...patch } });
  const written: [keyof typeof t.line, string, string | undefined][] = [
    ["does", t.does, undefined],
    ["reference", t.reference, t.referenceHint],
    ["limits", t.limits, t.limitsHint],
  ];

  return (
    <div className="stack cs-own">
      <p className="sheet-meta">{t.hint}</p>
      {written.map(([key, label, placeholder]) => (
        <div key={key} className="da-field">
          <label className="field-label" htmlFor={`${id}-${key}`}>
            {label}
          </label>
          <textarea id={`${id}-${key}`} className="textarea" dir="auto" rows={2} maxLength={2000} placeholder={placeholder} value={own[key]} onChange={(e) => onChange({ ...own, [key]: e.target.value })} />
        </div>
      ))}

      {test === null ? (
        <div>
          <button type="button" className="btn" onClick={() => setTest({})}>
            <Plus size={15} aria-hidden="true" />
            {t.addCase}
          </button>
        </div>
      ) : (
        <section className="stack" aria-label={t.test}>
          <h3 className="da-table-title">{t.test}</h3>
          <p className="sheet-meta">{t.testHint}</p>
          <div className="da-field">
            <label className="field-label" htmlFor={`${id}-table`}>
              {t.table}
            </label>
            <textarea id={`${id}-table`} className="textarea mono" dir="ltr" rows={8} spellCheck={false} value={test.table} onChange={(e) => setTest({ table: e.target.value, ran: null })} />
            {test.table.trim() && (
              <p className={typeof table === "string" ? "cs-bad" : "sheet-meta"} role="status">
                {typeof table === "string" ? t.problems[table] : t.tableIs(table.rows, table.columns.map((c) => isolated(c.name, locale)).join(locale === "ar" ? "، " : ", "))}
              </p>
            )}
          </div>
          {typeof table !== "string" && (
            <fieldset className="da-field">
              <legend className="field-label">{t.fill}</legend>
              <p className="sheet-meta">{t.fillHint}</p>
              {fields.map((o) => (
                <CommandField key={`${form.id}-${o.name}`} option={{ ...o, about: "" }} value={filled[o.name] ?? { mode: "code" }} columns={table.columns} hint={hint} onChange={(value) => setTest({ values: { ...test.values, [o.name]: value }, ran: null })} />
              ))}
            </fieldset>
          )}
          <div className="row-wrap">
            <button type="button" className="btn" disabled={running || code === null} onClick={onRun}>
              <Play size={15} aria-hidden="true" />
              {t.run}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onChange({ ...own, test: null })}>
              <Trash2 size={14} aria-hidden="true" />
              {t.dropCase}
            </button>
          </div>
          {(test.ran || test.expected.length > 0) && <Expected test={test} onChange={(expected) => setTest({ expected })} />}
          {shown?.isCase && !running && shown.code === code && (
            <Disclosure title={t.printed} defaultOpen={shown.result.status !== "finished"}>
              {/* The last part is the list of all numbers, which stands above. Without a number there is none. */}
              <ScriptBody code={shown.code} result={shown.result.status === "finished" && test.ran?.numbers.length ? { ...shown.result, blocks: shown.result.blocks.slice(0, -1) } : shown.result} />
            </Disclosure>
          )}
          {code && (
            <Disclosure title={t.code}>
              <pre className="rs-output" dir="ltr">
                <RText text={code} />
              </pre>
            </Disclosure>
          )}
        </section>
      )}
    </div>
  );
};
