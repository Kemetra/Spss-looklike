import React, { useMemo } from "react";
import { Play } from "lucide-react";
import { useI18n } from "../i18n";
import { chapterText, documentText } from "../i18n/chapter";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { quoted } from "../i18n/mends";
import { planRecordText, sayDifference, upper } from "../i18n/planRecord";
import { questionTrayText } from "../i18n/questionTray";
import { thesisMapText } from "../i18n/thesisMap";
import type { DatasetSummary } from "../types/dataAnalysis";
import type { Choices } from "../views/analysisChoices";
import type { Chapter, Linked } from "../views/chapter";
import { verdictOf, type ChapterEntry } from "../views/chapterEntries";
import { useDataToday } from "../views/filesNow";
import { findingsOf, noEvidence, peopleOf, testName, unbroken } from "../views/findings";
import { titleOf } from "../views/outputExport";
import type { AnalysisItem, OutputItem } from "../views/outputs";
import { columnsOf } from "../views/PlanPanel";
import { usePlansNow } from "../views/plansNow";
import { questionTray, type DataState, type ToLook } from "../views/questionTray";
import { sayDesign } from "../views/studyDesign";
import { useItemsShown, useThesisNames } from "../views/thesisFiles";
import { sayIn, translated } from "../views/thesisWords";
import { Disclosure } from "./Disclosure";
import { InOrder, Mixed } from "./Mixed";
import { OldNumbers, useIsUnsure, useStale } from "./OldNumbers";

/** How much of the person's interpretation is shown here. It is read and changed in the chapter. */
const SHOWN = 300;

/** What the answer to one hypothesis rests on. Nothing here is calculated or changed: it opens pages where that is done. */
export const QuestionTray: React.FC<{
  entry: ChapterEntry;
  chapter: Chapter;
  items: OutputItem[];
  data: DatasetSummary | null;
  /** Why no result is linked, as the list says it. */
  reason: string;
  busy: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  onShowResult: (id: string) => void;
  onCode: (id: string) => void;
  onChapter: (hypothesis: string) => void;
  /** Shows these analyses, to be approved. */
  onRun: (choices: Choices[]) => void;
}> = ({ entry, chapter, items, data, reason, busy, open, onOpen, onShowResult, onCode, onChapter, onRun }) => {
  const { locale } = useI18n();
  const t = questionTrayText[locale];
  const c = chapterText[locale];
  const results = thesisMapText[locale].results;
  const stale = useStale(items, data);
  const { files } = useDataToday();
  const unsure = useIsUnsure();
  const tray = useMemo(() => questionTray({ entry, chapter, items, data, locale, stale, files, unsure }), [entry, chapter, items, data, locale, stale, files, unsure]);
  const shown = useItemsShown(items);
  const { h, linked } = entry;
  // After the last linked result was deleted nothing is "not tested": the tray says what happened instead.
  const lost = linked.length === 0 && tray.gone > 0;
  const verdict = h.kind === "question" || lost ? "" : verdictOf(entry, chapter.feminine, locale).text;
  const comment = [...h.comment.trim()];
  const nameOf = (item: AnalysisItem) => titleOf(shown.find((i) => i.id === item.id) ?? item, locale);
  const toChapter = (label: string) => (
    <button type="button" className="link" onClick={() => onChapter(h.id)}>
      {label}
    </button>
  );

  const say = (one: ToLook): React.ReactNode => {
    switch (one.kind) {
      case "gone":
        return (
          <>
            <p>{t.gone(one.count)}</p>
            {toChapter(t.openInChapter)}
          </>
        );
      case "fit":
        return (
          <>
            {one.strays.length > 0 && (
              <>
                <p>{c.stray}</p>
                {one.strays.map((i) => (
                  <p key={i.id}>
                    <Mixed>{nameOf(i)}</Mixed>
                  </p>
                ))}
              </>
            )}
            {one.open.length > 0 && (
              <>
                <p>{linked.length > 0 ? c.asksMore : c.asksFor}</p>
                {one.open.map(({ choices, without }, n) => (
                  <p key={n}>
                    <strong>{dataAnalysisText[locale].kinds[choices.kind][0]}</strong>{". "}
                    {data && <Mixed>{columnsOf(data, { choices }, locale).map(([label, names]) => `${label}: ${names}`).join(locale === "ar" ? "؛ " : "; ")}</Mixed>}
                    {without.length > 0 && <Mixed>{` (${c.without(without.map((w) => quoted(w, locale)).join(locale === "ar" ? "، " : ", "))})`}</Mixed>}
                  </p>
                ))}
              </>
            )}
            {one.run ? (
              <>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onRun(one.run!)}>
                  <Play size={15} aria-hidden="true" />
                  {t.seeAsked}
                </button>
                <p className="sheet-meta">{linked.length > 0 ? c.runInstead : c.runHint}</p>
              </>
            ) : (
              toChapter(t.openInChapter)
            )}
          </>
        );
      case "kept":
        return <p>{t.kept}</p>;
      case "old":
        return <p>{t.old}</p>;
      case "limits":
        return (
          <>
            <p>{t.limits}</p>
            {one.said.map((sentence) => (
              <p key={sentence}>
                <Mixed>{sentence}</Mixed>
              </p>
            ))}
          </>
        );
      case "others":
        return (
          <>
            <p>{c.disagree}</p>
            {one.others.map((i) => (
              <button key={i.id} type="button" className="link" onClick={() => onShowResult(i.id)}>
                <Mixed>{nameOf(i)}</Mixed>
              </button>
            ))}
          </>
        );
      case "asksForNull":
        return (
          <>
            <p>{c.isItNull}</p>
            {toChapter(t.openInChapter)}
          </>
        );
      case "reason":
        return <p><InOrder>{`${upper(one.said)}.`}</InOrder></p>;
      case "planned":
        return <p><Mixed>{c.planned(one.names)}</Mixed></p>;
      case "leftOut":
        return <p><Mixed>{one.said}</Mixed></p>;
      case "reread":
        return (
          <>
            <p>{[one.decision && c.rereadDecision, one.words && c.reread].filter(Boolean).join(" ")}</p>
            {toChapter(t.openInChapter)}
          </>
        );
      case "disagree":
      case "undecided":
        return (
          <>
            <p><Mixed>{one.said}</Mixed></p>
            {toChapter(t.openInChapter)}
          </>
        );
    }
  };

  return (
    <Disclosure title={t.title} hint={tray.look.length > 0 ? t.things(tray.look.length) : undefined} open={open} onOpen={onOpen}>
      <div className="qt">
        <div>
          <p className="qt-question">
            <Mixed>{quoted(h.text, locale)}</Mixed>
          </p>
          <p className="tm-muted">{h.source ? <Mixed>{results.fromPlan(h.source.file, h.source.section)}</Mixed> : results.typed}</p>
        </div>
        <section aria-label={t.toLook}>
          <h3>{t.toLook}</h3>
          {tray.look.length > 0 && (
            <ul>
              {tray.look.map((one, i) => (
                <li key={i}>{say(one)}</li>
              ))}
            </ul>
          )}
          <p className="tm-muted">{t.noRemark}</p>
        </section>
        {linked.length > 0 ? (
          <ul className="qt-results">
            {linked.map((one, i) => (
              <Result key={one.item.id} linked={one} state={tray.results[i].data} data={data} onTable={() => onShowResult(one.item.id)} onCode={() => onCode(one.item.id)} />
            ))}
          </ul>
        ) : (
          !lost && (
            <p>
              <InOrder>{reason}</InOrder>
            </p>
          )
        )}
        {tray.together && (
          <div>
            <p>{t[tray.together]}</p>
            <p>{t.apart}</p>
          </div>
        )}
        {tray.notJudged && (
          <section aria-label={t.notJudged}>
            <h3>{t.notJudged}</h3>
            <p>{t.notJudgedWhy[tray.notJudged]}</p>
          </section>
        )}
        <div>
          {verdict && (
            <p>
              {t.byRules} <strong>{verdict}</strong>
            </p>
          )}
          {verdict && tray.small.length > 0 && <p><InOrder>{documentText(locale, chapter.feminine).besideIt(tray.small)}</InOrder></p>}
          {comment.length > 0 ? (
            <p className="qt-comment" dir="auto">
              {comment.length > SHOWN ? `${comment.slice(0, SHOWN).join("")}…` : comment.join("")}
            </p>
          ) : (
            <p className="tm-muted">{t.noComment}</p>
          )}
          {toChapter(comment.length > 0 ? t.readComment : t.writeComment)}
        </div>
      </div>
    </Disclosure>
  );
};

/** Numbers of a result. A word of the page can stand before them, "الفرق -5.398", and the sign stays at the left of its number. */
const Numbers: React.FC<{ children: string }> = ({ children }) => {
  const [, word, numbers] = /^([\u0600-\u06ff\s]*)(.*)$/s.exec(children)!;
  return (
    <>
      {word}
      <bdi dir="ltr">{unbroken(numbers)}</bdi>
    </>
  );
};

/** One linked result by itself: what decides in it, who it counted, and how far it can be traced. */
const Result: React.FC<{ linked: Linked; state: DataState; data: DatasetSummary | null; onTable: () => void; onCode: () => void }> = ({ linked: { item, chosen }, state, data, onTable, onCode }) => {
  const { locale } = useI18n();
  const t = questionTrayText[locale];
  const { openTable, code } = thesisMapText[locale].results;
  const p = planRecordText[locale];
  const { words } = useThesisNames();
  // By their keys, which no language changes, so that the labels have the person's names for the columns.
  const labels = useMemo(() => new Map(findingsOf(translated(item.result, sayIn(words, locale)), locale).map((f) => [f.key, f.label])), [item.result, words, locale]);
  const { result } = item;
  const { design, joined } = result.preparation;
  const collected = sayDesign(design, Boolean(joined));
  const plan = usePlansNow().standing(item);
  const differences = plan?.differences.map((d) => sayDifference(d, locale)).join(p.and);
  const name = testName(result, locale) ?? dataAnalysisText[locale].kinds[result.analysis as keyof (typeof dataAnalysisText)["ar"]["kinds"]]?.[0];
  // Published studies and joined results have rows of their own, which are no people of a file.
  const isOfPeople = result.rowsTotal > 0 && !["published", "joined"].includes(result.analysis);
  return (
    <li>
      <strong>{name}</strong>
      {chosen.length === 0 && <p>{t.noTest}</p>}
      {chosen.map((f) => (
        <div key={f.key}>
          <p>
            <Mixed>{labels.get(f.key) ?? f.label}</Mixed>
          </p>
          {[f.stat, ...[f.size, f.interval].flatMap((x) => x?.split("، ") ?? [])].map(
            (numbers) => numbers && <p key={numbers}><Numbers>{numbers}</Numbers></p>,
          )}
          {f.withheld && <p>{upper(noEvidence(f.withheld, locale))}</p>}
        </div>
      ))}
      {isOfPeople && (
        <p>
          <Mixed>{t.counted({ used: peopleOf(result, locale), total: result.rowsTotal, unit: joined?.unit, group: result.only, every: result.analysis === "repeated", without: result.preparation.excluded?.total })}</Mixed>
        </p>
      )}
      <p>{collected ? <Mixed>{collected[locale === "ar" ? 1 : 0]}</Mixed> : t.notSaid}</p>
      <p>{plan ? p.state[plan.state] : t.noPlan}</p>
      {plan?.state === "broken" ? <p>{p.file.broken}</p> : differences && <p><Mixed>{upper(differences)}</Mixed></p>}
      <p className="tm-muted">
        <Mixed>{result.fileName}</Mixed>
        {state !== "old" && <>{result.fileName && (locale === "ar" ? "، " : ", ")}{t.data[state]}</>}
      </p>
      <OldNumbers item={item} data={data} />
      <span className="row-wrap">
        <button type="button" className="link" aria-label={name && `${openTable}: ${name}`} onClick={onTable}>
          {openTable}
        </button>
        <button type="button" className="link" aria-label={name && `${code}: ${name}`} onClick={onCode}>
          {code}
        </button>
      </span>
    </li>
  );
};
