import React, { useState } from "react";
import { useI18n } from "../i18n";
import { fileNowText } from "../i18n/fileNow";
import { quoted, shortList } from "../i18n/mends";
import type { OtherNames } from "../views/otherNames";
import type { Renames } from "../views/repeat";
import { NameMatches } from "./NameMatches";

/** A newer version of the file has no column under a name that the work uses. Only the person knows whether it was renamed. */
export const OtherNamesPanel: React.FC<{ names: OtherNames; busy: boolean; onNames: (names: Renames) => void; onNone: () => void }> = ({ names: { gone, free, suggested, axes }, busy, onNames, onNone }) => {
  const { locale } = useI18n();
  const t = fileNowText[locale].otherNames;
  const [names, setNames] = useState<Renames>(suggested);
  const less = axes.length > 0 && <p>{t.axes(shortList(axes.map((a) => t.axis(quoted(a.name, locale), a.now, a.was)), locale))}</p>;
  if (free.length === 0) return less && <div className="callout callout-warn"><div className="callout-lines">{less}</div></div>;
  return (
    <div className="callout callout-warn stack" role="group" aria-label={t.title}>
      <strong>{t.title}</strong>
      <p>{t.ask}</p>
      {less}
      <NameMatches gone={gone} free={free} names={names} onChange={setNames} />
      <div className="row-wrap">
        <button type="button" className="btn btn-primary" disabled={busy || !Object.values(names).some(Boolean)} onClick={() => onNames(names)}>
          {t.use}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={onNone}>
          {t.none}
        </button>
      </div>
    </div>
  );
};
