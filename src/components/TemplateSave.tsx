import React, { useMemo, useState } from "react";
import { Save } from "lucide-react";
import { api } from "../api/client";
import { placeToSave, useOneSave } from "../oneSave";
import { useI18n } from "../i18n";
import { sayDecided } from "../i18n/fileNow";
import { explainOutputError } from "../i18n/outputs";
import { templateText } from "../i18n/template";
import { getLook, keptLook } from "../look";
import type { DatasetSummary } from "../types/dataAnalysis";
import type { Made, SavedSession } from "../views/analysisChoices";
import { cleanFileName, titleOf } from "../views/outputExport";
import type { useOutputs } from "../views/useOutputs";
import { TEMPLATE_EXTENSION, decisionsOf, templateOf, wordsIn } from "../views/template";
import { Disclosure } from "./Disclosure";
import { Mixed } from "./Mixed";
import { SavedFiles } from "./SavedFiles";
import { TemplateHead } from "./TemplateHead";

const Lines: React.FC<{ title: string; lines: string[]; hint?: string }> = ({ title, lines, hint }) =>
  lines.length > 0 && (
    <Disclosure title={title}>
      {hint && <p className="sheet-meta">{hint}</p>}
      <ul>
        {lines.map((line, i) => (
          <li key={i}><Mixed>{line}</Mixed></li>
        ))}
      </ul>
    </Disclosure>
  );

/** Shows everything that would go into a template of the open thesis, and what stays out of it, before the file is written. */
export const TemplateSave: React.FC<{
  outputs: Pick<ReturnType<typeof useOutputs>, "items" | "chapter">;
  work: SavedSession;
  data: DatasetSummary;
  now: (made: Made) => SavedSession | null;
  /** The name of the thesis, for the name of the file. */
  name: string;
  onClose: () => void;
}> = ({ outputs, work, data, now, name, onClose }) => {
  const { locale } = useI18n();
  const { save: t, ...both } = templateText[locale];
  const { items, chapter } = outputs;
  const { file, left, behind } = useMemo(() => templateOf({ items, chapter, look: keptLook(getLook()), work, data, now }), [items, chapter, work, data, now]);
  const [saved, setSaved] = useState<string | null>(null);
  const [wrong, setWrong] = useState<unknown>(null);
  useOneSave(() => (setSaved(null), setWrong(null)));
  const names = file.columns.map((c) => c.name).filter(Boolean);
  const decided = decisionsOf(file, data);
  const words = wordsIn(file);
  const hypotheses = file.chapter?.hypotheses ?? [];

  const save = async () => {
    setSaved(null);
    setWrong(null);
    try {
      const dest = await placeToSave(t.title, `${cleanFileName(both.fileName(name))}.${TEMPLATE_EXTENSION}`, TEMPLATE_EXTENSION, both.fileKind);
      if (!dest) return;
      await api.saveTemplateFile(dest, file);
      setSaved(dest);
    } catch (e) {
      setWrong(e);
    }
  };
  return (
    <section className="sheet stack" aria-label={t.title}>
      <TemplateHead title={t.title} onClose={onClose} />
      <p>{t.intro}</p>
      <div className="stack">
        <h3 className="da-table-title">{t.inside}</h3>
        <Lines title={t.analyses(file.steps.length)} lines={file.steps.map((s) => s.title[locale])} />
        <Lines title={t.hypotheses(hypotheses.length)} lines={hypotheses.map((h) => h.text)} />
        <Lines title={t.decisions(decided.length)} lines={decided.map((d) => sayDecided(d, locale))} />
        <Lines title={t.columns(names.length)} lines={names} />
        <Lines title={t.words(words.length)} lines={words} hint={t.wordsHint} />
        <p className="sheet-meta">{t.look}</p>
      </div>
      <div className="stack">
        <h3 className="da-table-title">{t.outside}</h3>
        <ul>
          <li>{t.never}</li>
          {behind.map((b) => <li key={b}>{t.behind[b]}</li>)}
        </ul>
        {left.length > 0 && (
          <div className="callout callout-warn">
            <div className="callout-lines">
              <p>{t.left}</p>
              <ul>
                {left.map(({ item, why }) => <li key={item.id}><Mixed>{titleOf(item, locale)}</Mixed>: {t.why[why]}</li>)}
              </ul>
            </div>
          </div>
        )}
      </div>
      {names.length === 0 && <p>{t.nothing}</p>}
      <div>
        <button type="button" className="btn btn-primary" disabled={names.length === 0} onClick={save}>
          <Save size={16} aria-hidden="true" />
          {t.button}
        </button>
      </div>
      {saved && <SavedFiles files={[saved]} />}
      {wrong !== null && <p className="callout callout-err" role="alert">{explainOutputError(wrong, locale)}</p>}
    </section>
  );
};
