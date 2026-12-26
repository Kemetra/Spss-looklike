import React from "react";
import { useI18n } from "../i18n";
import { repeatText } from "../i18n/repeat";
import type { Renames } from "../views/repeat";
import { Mixed } from "./Mixed";

/** For each column that a file no longer has: which of its new columns is the same one under another name. */
export const NameMatches: React.FC<{ gone: string[]; free: string[]; names: Renames; called?: (name: string) => string; onChange: (names: Renames) => void }> = ({ gone, free, names, called = (n) => n, onChange }) => {
  const { locale } = useI18n();
  const t = repeatText[locale];
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>{t.oldName}</th>
            <th>{t.newName}</th>
          </tr>
        </thead>
        <tbody>
          {gone.map((name) => (
            <tr key={name}>
              <td>
                <Mixed>{name}</Mixed>
              </td>
              <td>
                <select className="select" aria-label={`${t.newName}: ${name}`} value={names[name] ?? ""} onChange={(e) => onChange({ ...names, [name]: e.target.value })}>
                  <option value="">{t.notThere}</option>
                  {free
                    .filter((f) => f === names[name] || !Object.values(names).includes(f))
                    .map((f) => (
                      <option key={f} value={f}>
                        {f}
                        {called(f) === f ? "" : ` - ${called(f)}`}
                      </option>
                    ))}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
