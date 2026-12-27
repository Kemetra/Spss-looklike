import React from "react";
import { api } from "../api/client";
import { useI18n } from "../i18n";
import { looksText } from "../i18n/looks";
import { settingsText } from "../i18n/settings";
import { LEVELS, changeLook, isSameLook, keepForNew, useLook, useNewLook } from "../look";
import { FileLanguagePicker } from "../views/thesisFiles";
import { Choice } from "./Choice";
import { LookSettings } from "./LookPicker";
import { Mixed } from "./Mixed";

/** What the open thesis has of its own, and whether new ones begin like it. */
export const ThesisSettings: React.FC<{ name: string | null }> = ({ name }) => {
  const { locale } = useI18n();
  const t = settingsText[locale];
  const looks = looksText[locale];
  const look = useLook();
  const forNew = useNewLook();
  const same = isSameLook(look, forNew);
  return (
    <section className="sheet stack" aria-labelledby="thesis-settings">
      <div>
        <h2 className="sheet-title" id="thesis-settings">
          <Mixed>{t.thesis(name)}</Mixed>
        </h2>
        <p className="sheet-meta">{t.thesisHint}</p>
      </div>
      <LookSettings />
      <div className="choices">
        <p className="sheet-meta">{looks.begin}</p>
        <Choice label={looks.levels} hint={looks.levelsHint} value={look.levels} options={(["", "7", "5", "3", "none"] as const).map((value) => ({ value, label: looks.levelWords[value] }))} onChange={(levels) => changeLook({ levels })} />
        <Choice label={looks.samples} hint={looks.samplesHint} value={look.manySamples} options={[{ value: false, label: "5,000" }, { value: true, label: "10,000" }]} onChange={(manySamples) => changeLook({ manySamples })} />
        <Choice label={looks.level} hint={looks.levelHint} value={look.level} options={LEVELS.map((value) => ({ value, label: `${value}%` }))} onChange={(level) => changeLook({ level })} />
      </div>
      {api.isTauri() && <FileLanguagePicker />}
      <div className="row-wrap settings-new" role="status">
        <span className="sheet-meta">{same ? t.sameAsNew : t.notNew}</span>
        {!same && (
          <>
            <button type="button" className="btn btn-sm" onClick={keepForNew}>
              {t.forNew}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => changeLook({ ...forNew, firstTable: look.firstTable })}>
              {t.likeNew}
            </button>
          </>
        )}
      </div>
    </section>
  );
};
