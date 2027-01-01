import React, { useEffect, useMemo, useState } from "react";
import { Copy, FileDown } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { api } from "../api/client";
import { placeToSave, useOneSave } from "../oneSave";
import { ARABIC_RUN, RText } from "../components/RText";
import { useI18n } from "../i18n";
import { explainError } from "../i18n/dataAnalysis";
import { rCodeText } from "../i18n/rCode";
import type { RCode, RCodeRequest } from "../types/dataAnalysis";
import { NO_PREPARATION, type Made } from "./analysisChoices";
import { cleanFileName } from "./outputExport";
import type { AnalysisItem } from "./outputs";
import { sameNumbers } from "./repeat";
import { isolated } from "../i18n/direction";
import { SavedFiles, fileNameOf } from "../components/SavedFiles";

/** What the app needs to write the script of a result. */
export const askFor = ({ work, request }: Made, locale: "ar" | "en"): RCodeRequest => ({
  path: work.source.type === "file" ? work.source.path : null,
  sampleLocale: work.source.type === "sample" ? work.source.locale : locale,
  sheet: work.sheet,
  encoding: work.encoding,
  reading: work.reading ?? null,
  sha256: work.sha256,
  contents: work.contents,
  preparation: work.preparation ?? NO_PREPARATION,
  request,
  locale,
});

/** The script line by line: an Arabic comment is a sentence, and reads from right to left as a whole. */
const CodeText: React.FC<{ code: string }> = ({ code }) =>
  code.split("\n").map((line, i) => {
    const [, before, note] = /^((?:[^"#]|"(?:[^"\\]|\\.)*")*# )(.+)$/.exec(line) ?? [];
    return (
      <React.Fragment key={i}>
        {note && note.search(ARABIC_RUN) >= 0 ? (
          <>
            <RText text={before} />
            <Mixed>{note}</Mixed>
          </>
        ) : (
          <RText text={line} />
        )}
        {"\n"}
      </React.Fragment>
    );
  });

/** One result as an R script. It is shown as correct only after the app ran it and every number agreed. */
export const RCodePanel: React.FC<{ item: AnalysisItem; title: string; onClose: () => void }> = ({ item, title, onClose }) => {
  const { locale } = useI18n();
  const t = rCodeText[locale];
  const ask = useMemo(() => item.made && askFor(item.made, locale), [item.made, locale]);
  const [answer, setAnswer] = useState<{ code: RCode } | { error: unknown } | null>(null);
  const [done, setDone] = useState<string | { code: string; data: string } | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  useOneSave(() => (setDone(null), setFailed(null)));

  useEffect(() => {
    if (!ask) return;
    let current = true;
    setAnswer(null);
    setDone(null);
    setFailed(null);
    api.rCode(ask).then(
      (code) => current && setAnswer({ code }),
      (error) => current && setAnswer({ error }),
    );
    return () => {
      current = false;
    };
  }, [ask]);

  const explain = (error: unknown) => {
    const [marker, code] = (error instanceof Error ? error.message : String(error)).split("|");
    const text = marker === "data_error" ? t.errors[code] : undefined;
    if (!text) return explainError(error, locale);
    return text.endsWith(":") && ask?.path ? `${text} ${isolated(ask.path, locale)}` : text;
  };

  const save = async () => {
    const dest = ask && (await placeToSave(t.save, `${cleanFileName(title) || "analysis"}.R`, "R"));
    if (!dest) return;
    setSaving(true);
    setDone(null);
    setFailed(null);
    try {
      const data = await api.saveRCode(ask, dest);
      setDone({ code: dest, data });
    } catch (e) {
      setFailed(e);
    } finally {
      setSaving(false);
    }
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setDone(t.copied);
    } catch {
      setDone(t.copyFailed);
    }
  };

  const code = answer && "code" in answer ? answer.code : null;
  const agrees = code !== null && code.numbers > 0 && code.same === code.numbers;
  return (
    <section className="stack rc-panel" aria-label={t.title} aria-busy={ask !== null && !answer}>
      <div className="row-wrap">
        <h3 className="sheet-title out-grow">{t.title}</h3>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          {t.close}
        </button>
      </div>
      {!ask ? <p>{t.noChoices}</p> : <p>{t.intro}</p>}
      {ask && !answer && <p role="status">{t.running}</p>}
      {answer && "error" in answer && (
        <p className="callout callout-err" role="alert">
          {explain(answer.error)}
        </p>
      )}
      {code && !agrees && (
        <p className="callout callout-err" role="alert">
          {t.differs(code.same, code.numbers)}
        </p>
      )}
      {code && agrees && (
        <>
          <p className="callout callout-ok" role="status">
            {t.same(code.numbers)}
          </p>
          {!sameNumbers(item.result, code.result) && <p className="callout callout-warn">{t.older}</p>}
          {!code.readable && <p>{t.engine}</p>}
          <div className="row-wrap">
            {api.isTauri() && (
              <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
                <FileDown size={15} aria-hidden="true" />
                {t.save}
              </button>
            )}
            <button type="button" className="btn" onClick={() => copy(code.code)}>
              <Copy size={15} aria-hidden="true" />
              {t.copy}
            </button>
          </div>
          {saving && <p role="status">{t.running}</p>}
          {typeof done === "string" ? <p role="status">{done}</p> : done && <SavedFiles files={[done.code]}>{t.saved(fileNameOf(done.code), done.data)}</SavedFiles>}
          {failed !== null && (
            <p className="callout callout-err" role="alert">
              {explain(failed)}
            </p>
          )}
          {api.isTauri() && <p className="sheet-meta">{t.data}</p>}
          <pre className="rs-output" dir="ltr" tabIndex={0} aria-label={t.codeLabel}>
            <CodeText code={code.code} />
          </pre>
        </>
      )}
    </section>
  );
};
