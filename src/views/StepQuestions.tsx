import React from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import type { DataColumn } from "../types/dataAnalysis";
import type { Choices, Role, readChoices } from "./analysisChoices";

type Form = Pick<ReturnType<typeof readChoices>, "askRole" | "suspects">;
type Change = (patch: Partial<Choices>) => void;

/** Whether two groups are the same people. Only the person knows, and it decides the test. */
export const PairedQuestion: React.FC<{ name: string; paired: boolean | null; change: Change; children?: React.ReactNode }> = ({ name, paired, change, children }) => {
  const t = dataAnalysisText[useI18n().locale];
  return (
    <fieldset className="da-question">
      <legend>{t.pairedQuestion}</legend>
      {[false, true].map((v) => (
        <label key={String(v)} className="da-check">
          <input type="radio" name={name} checked={paired === v} onChange={() => change({ paired: v })} />
          <span>{v ? t.pairedYes : t.pairedNo}</span>
        </label>
      ))}
      {paired && children}
    </fieldset>
  );
};

/** Whether two columns with the same two answers are one question asked twice. */
export const TwiceQuestion: React.FC<{ name: string; askedTwice: boolean | null; change: Change }> = ({ name, askedTwice, change }) => {
  const t = dataAnalysisText[useI18n().locale];
  return (
    <fieldset className="da-question">
      <legend>{t.twiceQuestion}</legend>
      {[false, true].map((v) => (
        <label key={String(v)} className="da-check">
          <input type="radio" name={name} checked={askedTwice === v} onChange={() => change({ askedTwice: v })} />
          <span>{v ? t.twiceYes : t.twiceNo}</span>
        </label>
      ))}
    </fieldset>
  );
};

/** What the numbers of a column are: amounts or codes, and which of them stand for no answer. */
export const NumberQuestions: React.FC<{ name: string; form: Form; choices: Pick<Choices, "roles" | "noAnswer">; change: Change }> = ({ name, form, choices: { roles, noAnswer }, change }) => {
  const t = dataAnalysisText[useI18n().locale];
  const setRoles = (columns: DataColumn[], role: Role) => change({ roles: { ...roles, ...Object.fromEntries(columns.map((c) => [c.key, role])) } });
  return (
    <>
      {form.askRole.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.codeQuestion}</legend>
          <p className="sheet-meta">{t.codeHint}</p>
          {form.askRole.length > 1 && (
            <button type="button" className="btn btn-sm" onClick={() => setRoles(form.askRole, "amount")}>
              {t.allAmounts}
            </button>
          )}
          {form.askRole.map((c) => (
            <div key={c.key} className="da-role" role="radiogroup" aria-label={c.name}>
              <Mixed>{c.name}</Mixed>
              {(["amount", "code"] as Role[]).map((role) => (
                <label key={role} className="da-check">
                  <input type="radio" name={`${name}-role-${c.key}`} checked={roles[c.key] === role} aria-label={t[role]} title={t[role]} onChange={() => setRoles([c], role)} />
                  <span>{t.roleShort[role]}</span>
                </label>
              ))}
            </div>
          ))}
        </fieldset>
      )}

      {form.suspects.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.missingQuestion}</legend>
          {form.suspects.map((s) => (
            <label key={s.id} className="da-check">
              <input type="checkbox" checked={noAnswer[s.id] ?? false} onChange={(e) => change({ noAnswer: { ...noAnswer, [s.id]: e.target.checked } })} />
              <span>{t.missingItem(s.column.name, `\u2066${s.value}\u2069`)}</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
};
