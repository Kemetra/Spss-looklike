import React, { useCallback, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, FolderOpen, Link2, Plus, Trash2 } from "lucide-react";
import { api, pickOpenFileDialog } from "../api/client";
import { ChapterBody } from "../components/ChapterBody";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { PaperHead } from "../components/PaperHead";
import { LEAST_PAGE, PaperPage } from "../components/PaperPage";
import { PickList } from "../components/PickList";
import { WorkPanes } from "../components/WorkPanes";
import { useI18n } from "../i18n";
import { commentsText, explainCommentsError } from "../i18n/comments";
import { useLook } from "../look";
import type { DatasetSummary, Preparation, WordComment } from "../types/dataAnalysis";
import { CommentAsks, NextComments, SendComments, useAsking } from "./CommentChanges";
import { isOpen } from "./commentReading";
import { CARD_STATES, CLOSED, hintsFor, merge, numbersFor, sourceOf, suggestedFor, tableOf, typedCards, type CardState, type CommentCard, type HintPlace } from "./comments";
import { buildReplies, isUnanswered, stateIn } from "./commentsReport";
import { blocksOnPaper } from "./paper";
import { saveReports } from "./saveReports";
import { useThesisSave } from "./thesisFiles";
import { AS_IS, deskIn } from "./thesisWords";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { useDataToday } from "./filesNow";
import { checkThesis } from "./thesisCheck";
import type { ChangeSession } from "./useMapChange";
import type { useOutputs } from "./useOutputs";
import "../styles/desk.css";

/** The table of all comments and replies, which the list begins with. */
const SHEET = "sheet";
/** What goes to the assistant so that it reads the comments. */
const SENDING = "sending";
/** A comment longer than this is a text to read, not a title. */
const LONG = 160;

const CardBody: React.FC<{
  card: CommentCard;
  items: OutputItem[];
  change: ChangeSession;
  onChange: (patch: Partial<CommentCard>) => void;
  onAnswer: (card: CommentCard) => void;
  onGoTo: (place: HintPlace) => void;
  onShowResult: (itemId: string) => void;
}> = ({ card, items, change, onChange, onAnswer, onGoTo, onShowResult }) => {
  const { locale } = useI18n();
  const t = commentsText[locale];
  const date = (at: string | null) => (at && !Number.isNaN(Date.parse(at)) ? new Date(at).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB") : "");
  const linked = card.links.flatMap((id) => items.find((i): i is AnalysisItem => i.id === id && i.kind === "analysis") ?? []);
  const gone = card.links.filter((id) => !linked.some((i) => i.id === id));
  const free = items.filter((i) => i.kind === "analysis" && !card.links.includes(i.id));
  const suggested = suggestedFor(card, items);
  const hints = hintsFor(card);
  const link = (id: string) => id && onChange({ links: [...card.links, id] });
  const unlink = (ids: string[]) => onChange({ links: card.links.filter((l) => !ids.includes(l)), ...(ids.includes(card.byNumbers ?? "") && { byNumbers: null }) });

  return (
    <>
      {(card.quote || card.heading) && (
        <div className="dk-quote">
          {card.quote && (
            <p>
              <span className="sheet-meta">{t.on}</span> <Mixed>{card.quote}</Mixed>
            </p>
          )}
          {card.heading && (
            <p className="sheet-meta">
              <Mixed>{t.under(card.heading)}</Mixed>
            </p>
          )}
        </div>
      )}
      {card.replies.length > 0 && (
        <div>
          <h3 className="field-label">{t.wordReplies}</h3>
          <ul className="dk-list">
            {card.replies.map((r, i) => (
              <li key={i}>
                <Mixed>{r.text}</Mixed>{" "}
                <span className="sheet-meta">
                  <Mixed>{r.author}</Mixed> <Mixed>{date(r.date)}</Mixed>
                </span>
              </li>
            ))}
          </ul>
          {card.answered && (
            <button type="button" className="btn btn-sm" onClick={() => onChange({ answered: false })}>
              {t.seen}
            </button>
          )}
        </div>
      )}
      {isOpen(card) && card.text.trim() && <CommentAsks card={card} change={change} onAnswer={onAnswer} />}
      {hints.length > 0 && (
        <div>
          <h3 className="field-label">{t.mayHelp}</h3>
          <ul className="dk-list">
            {hints.map(({ id, place }) => (
              <li key={id}>
                {t.hints[id]}{" "}
                <button type="button" className="link" onClick={() => onGoTo(place)}>
                  {t.go}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(linked.length > 0 || gone.length > 0) && (
        <div className="stack">
          <h3 className="field-label">{t.results}</h3>
          {linked.map((item) => {
            const numbers = numbersFor(card, item, locale);
            return (
              <div key={item.id}>
                <div className="row-wrap">
                  <button type="button" className="link" onClick={() => onShowResult(item.id)}>
                    <Mixed>{titleOf(item, locale)}</Mixed>
                  </button>
                  {numbers.length > 0 && (
                    <button type="button" className="btn btn-sm" onClick={() => onChange({ reply: [card.reply.trimEnd(), ...numbers].filter(Boolean).join("\n") })}>
                      {t.putNumbers}
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" aria-label={`${t.unlink}: ${titleOf(item, locale)}`} onClick={() => unlink([item.id])}>
                    {t.unlink}
                  </button>
                </div>
                {card.byNumbers === item.id && <p className="sheet-meta">{t.byNumbers}</p>}
              </div>
            );
          })}
          {gone.length > 0 && (
            <div className="callout callout-warn row-wrap">
              <span>{t.gone}</span>
              <button type="button" className="btn btn-sm" onClick={() => unlink(gone)}>
                {t.forget}
              </button>
            </div>
          )}
        </div>
      )}
      {suggested.length > 0 && (
        <div className="stack">
          <p className="sheet-meta">{t.suggested}</p>
          {suggested.map((i) => (
            <div key={i.id} className="row-wrap">
              <button type="button" className="btn btn-sm" onClick={() => link(i.id)} aria-label={`${t.link}: ${titleOf(i, locale)}`}>
                <Link2 size={15} aria-hidden="true" />
                {t.link}
              </button>
              <Mixed>{titleOf(i, locale)}</Mixed>
            </div>
          ))}
        </div>
      )}
      {free.length > 0 && (
        <label className="field-over">
          <span>{t.linkOther}</span>
          <select className="select" value="" onChange={(e) => link(e.target.value)}>
            <option value="">{t.chooseResult}</option>
            {free.map((i) => (
              <option key={i.id} value={i.id}>
                {titleOf(i, locale)}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="field-over">
        <span>{t.reply}</span>
        <textarea className="textarea" rows={4} dir={card.reply ? "auto" : undefined} placeholder={t.replyHint} value={card.reply} onChange={(e) => onChange({ reply: e.target.value })} />
      </label>
      <div className="dk-row">
        <label className="field-over dk-page">
          <span>{t.page}</span>
          <input className="input" value={card.page} maxLength={20} onChange={(e) => onChange({ page: e.target.value })} />
        </label>
        <label className="field-over">
          <span>{t.stateLabel}</span>
          <select className="select" value={card.state} onChange={(e) => onChange({ state: CARD_STATES.find((s) => s === e.target.value) ?? "todo" })}>
            {CARD_STATES.map((s) => (
              <option key={s} value={s}>
                {t.states[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {card.state === "kept" && isUnanswered(card) && <p className="callout callout-warn">{t.noReason}</p>}
    </>
  );
};

export const CommentsView: React.FC<{
  outputs: ReturnType<typeof useOutputs>;
  data: DatasetSummary | null;
  preparation: Preparation;
  /** What a comment asks for, and what came of it. */
  session: ChangeSession;
  /** The comment that the page opens at. */
  at: string | null;
  /** Takes the comment to the page that shows what it would change. */
  onAnswer: (card: CommentCard) => void;
  onSettings: () => void;
  onGoTo: (place: HintPlace) => void;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
}> = ({ outputs, data, preparation, session, at: first, onAnswer, onSettings, onGoTo, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const t = commentsText[locale];
  const look = useLook();
  const { items, comments: desk, setComments } = outputs;
  const [typed, setTyped] = useState("");
  const [named, setNamed] = useState<string | null>(null);
  const author = named ?? desk.at(-1)?.author ?? "";
  const [filter, setFilter] = useState<CardState | "all">("all");
  const [picked, setPicked] = useState(first);
  const [removed, setRemoved] = useState<{ card: CommentCard; index: number } | null>(null);
  const [reading, setReading] = useState(false);
  const [found, setFound] = useState<{ lines: string[] } | { error: unknown } | null>(null);
  const { files, save: write, saving, saved, forget } = useThesisSave();
  const today = useDataToday();
  const { words } = files;
  const reportIn = useCallback((l: "ar" | "en") => buildReplies(deskIn(desk, words, l), l), [desk, words]);
  const page = useMemo(() => blocksOnPaper(reportIn(files.shown), files.shown), [reportIn, files.shown]);
  const top = useRef<HTMLElement | null>(null);

  const asked = useAsking(desk, session, data);
  const sending = picked === SENDING && asked.canRead;
  // The first comment that still needs work, until the person picks one.
  const card = picked === SHEET || sending ? null : (desk.find((c) => c.id === picked) ?? desk.find((c) => !CLOSED.includes(c.state)) ?? null);

  const change = (next: (desk: CommentCard[]) => CommentCard[]) => {
    forget();
    setComments(next);
  };
  const goTo = (id: string) => {
    setPicked(id);
    setFound(null);
    top.current?.scrollIntoView?.({ block: "start" });
  };
  const add = () => {
    change((all) => [...all, ...typedCards(typed, author)]);
    setTyped("");
  };

  const read = async () => {
    const path = await pickOpenFileDialog(t.choose, "docx", t.fileKind);
    if (!path) return;
    setReading(true);
    setFound(null);
    try {
      // Without the tables, a comment only misses its link to a result.
      const [file, thesis] = await Promise.all([api.readComments(path), api.readThesis(path).catch(() => null)]);
      const tables = thesis ? checkThesis(thesis, items, data, today.files) : [];
      const source = (c: WordComment) => {
        const table = thesis ? tables[tableOf(c, thesis)] : undefined;
        return table ? sourceOf(table) : null;
      };
      const lines = file.comments.length === 0 ? [t.none(file.fileName)] : [];
      if (file.comments.length > 0) {
        change((all) => {
          const { desk: next, added, known, answered } = merge(all, file, source);
          if (added > 0 || known === 0) lines.push(t.added(added));
          if (known > 0) lines.push(t.known(known));
          if (answered > 0) lines.push(t.answeredCount(answered));
          return next;
        });
      }
      if (file.trackedChanges) lines.push(t.tracked);
      setFound({ lines });
    } catch (error) {
      setFound({ error });
    } finally {
      setReading(false);
    }
  };

  // The supervisor's own words fill this sheet, so none of them is exchanged.
  const save = (kind: "docx" | "pdf") => write({ title: t.save, name: (l) => commentsText[l].sheet, ext: kind, write: (dest, l) => saveReports(dest, [reportIn(l)], look, 0, AS_IS) });

  const [Back, Forward] = dir === "rtl" ? [ArrowRight, ArrowLeft] : [ArrowLeft, ArrowRight];
  const count = (state: CardState) => desk.filter((c) => c.state === state).length;
  const saidIn = (c: CommentCard) => c.text.trim() || t.noText;
  // One table for each person who commented, so the list has the same order. The open one stays in sight when its state no longer fits.
  const authors = [...new Set(desk.map((c) => c.author))];
  const groups = authors.map((name) => ({ name, cards: desk.filter((c) => c.author === name && (filter === "all" || c.state === filter || c.id === card?.id)) }));
  const shown = groups.flatMap((g) => g.cards);
  const at = shown.findIndex((c) => c.id === card?.id);
  const unanswered = desk.filter(isUnanswered).length;
  const current = sending ? SENDING : (card?.id ?? SHEET);
  const wants = (c: CommentCard) => {
    const n = isOpen(c) ? session.asks(c) : null;
    if (n === null) return "";
    if (n > 0) return t.asked.short(n);
    // Something was found that has no change here. That is not the same as nothing.
    return session.misfits(c) > 0 || (c.read?.changes.cannot.length ?? 0) > 0 ? t.asked.shortUnsure : t.asked.shortNone;
  };

  const remove = (gone: CommentCard) => {
    const next = shown[at + 1] ?? shown[at - 1];
    setRemoved({ card: gone, index: desk.indexOf(gone) });
    change((all) => all.filter((c) => c.id !== gone.id));
    setPicked(next?.id ?? null);
  };

  /** What came of the last file or press. It stands where the person looks: beside the list there may be no room for it. */
  const news = (found || removed) && (
    <div className="cw-note stack">
      {found && ("lines" in found ? (
        <div role="status">
          {found.lines.map((line) => (
            <p key={line}>
              <Mixed>{line}</Mixed>
            </p>
          ))}
        </div>
      ) : (
        <p className="callout callout-err" role="alert">{explainCommentsError(found.error, locale)}</p>
      ))}
      {removed && (
        <div className="callout row-wrap" role="status">
          <span>{t.removed}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              change((all) => [...all.slice(0, removed.index), removed.card, ...all.slice(removed.index)]);
              setPicked(removed.card.id);
              setRemoved(null);
            }}
          >
            {t.undo}
          </button>
        </div>
      )}
    </div>
  );

  const setup = (
    <div className="cw-outline">
      <header>
        <button type="button" className="link th-back" onClick={onBack}>
          <Back size={15} aria-hidden="true" /> {t.back}
        </button>
        <h1 className="page-title">{t.title}</h1>
        <p className="sheet-meta">{t.subtitle}</p>
      </header>
      {desk.length === 0 && news}
      {api.isTauri() && (
        <div>
          <button type="button" className={desk.length === 0 ? "btn btn-primary" : "btn btn-sm"} onClick={read} disabled={reading}>
            <FolderOpen size={15} aria-hidden="true" />
            {reading ? t.reading : desk.length === 0 ? t.choose : t.chooseNext}
          </button>
        </div>
      )}
      <Disclosure title={t.typeTitle} defaultOpen={desk.length === 0 && !api.isTauri()}>
        <div className="stack">
          <label className="field-over">
            <span className="sheet-meta">{t.typeHint}</span>
            <textarea className="textarea" rows={3} aria-label={t.typeTitle} placeholder={t.typePlaceholder} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </label>
          <div className="dk-row">
            <label className="field-over">
              <span>{t.author}</span>
              <input className="input" value={author} onChange={(e) => setNamed(e.target.value)} />
            </label>
            <button type="button" className="btn" onClick={add} disabled={!typed.trim()}>
              <Plus size={15} aria-hidden="true" />
              {t.add}
            </button>
          </div>
        </div>
      </Disclosure>
      <NextComments asked={asked} quiet={sending} onRead={() => goTo(SENDING)} onAnswer={onAnswer} onData={() => onGoTo("data")} onSettings={onSettings} />
      {desk.length > 0 && (
        <>
          <PickList label={t.sheet} current={current} onPick={goTo} groups={[{ picks: [{ id: SHEET, name: t.sheet, state: t.progress(CLOSED.reduce((n, s) => n + count(s), 0), desk.length) }] }]} />
          <label className="field-over">
            <span>{t.show}</span>
            <select className="select" value={filter} onChange={(e) => setFilter(CARD_STATES.find((s) => s === e.target.value) ?? "all")}>
              <option value="all">{`${t.all} (${desk.length})`}</option>
              {CARD_STATES.map((s) => (
                <option key={s} value={s}>{`${t.states[s]} (${count(s)})`}</option>
              ))}
            </select>
          </label>
          {shown.length === 0 && <p>{t.noneHere}</p>}
          <PickList
            label={t.outline}
            current={current}
            onPick={goTo}
            groups={groups.map((g) => ({
              title: authors.length > 1 ? (g.name ? t.of(g.name) : t.typed) : undefined,
              picks: g.cards.map((c) => ({ id: c.id, name: saidIn(c), state: [stateIn(c, locale), c.answered && t.newReply, wants(c)].filter(Boolean).join(" · "), done: CLOSED.includes(c.state) })),
            }))}
          />
        </>
      )}
      <p className="sheet-meta">{t.privacy}</p>
    </div>
  );

  return (
    <div className="stack stack-page an-page">
      <WorkPanes setupLabel={t.outline} setup={setup} strip={t.title} place="comments" alone={desk.length === 0} done={desk.length > 0}>
        {desk.length > 0 && (
          <section ref={top} className={card || sending ? undefined : "cw-paper"} aria-label={card || sending ? t.open : t.sheet}>
            <PaperHead
              says={sending ? t.title : !card ? t.sheet : card.author ? <Mixed>{t.of(card.author)}</Mixed> : t.typed}
              only={t.only}
              files={sending ? [] : [{ name: "PDF", save: () => void save("pdf") }, { name: t.save, save: () => void save("docx") }]}
              saving={saving && t.saving}
              saved={saved}
              savedText={t.saved}
              later={asked.asking.length > 0 || asked.canRead}
            />
            {news}
            {card ? (
              <article key={card.id} className="stack pick-open" aria-label={saidIn(card).slice(0, 80)}>
                <div className="dk-top">
                  <p className="sheet-meta">{t.place(at + 1, shown.length)}</p>
                  <button type="button" className="btn btn-sm" onClick={() => remove(card)}>
                    <Trash2 size={15} aria-hidden="true" />
                    {t.remove}
                  </button>
                </div>
                <h2 className={saidIn(card).length > LONG ? "pick-title pick-long" : "pick-title"} dir="auto">
                  {saidIn(card)}
                </h2>
                <CardBody
                  card={card}
                  items={items}
                  change={session}
                  onAnswer={onAnswer}
                  onChange={(patch) => {
                    setPicked(card.id);
                    change((all) => all.map((c) => (c.id === card.id ? { ...c, ...patch } : c)));
                  }}
                  onGoTo={onGoTo}
                  onShowResult={onShowResult}
                />
                <div className="pick-move">
                  <button type="button" className="btn" onClick={() => goTo(shown[at - 1].id)} disabled={at <= 0}>
                    <Back size={15} aria-hidden="true" />
                    {t.previous}
                  </button>
                  <button type="button" className="btn" onClick={() => goTo(shown[at + 1].id)} disabled={at === shown.length - 1}>
                    {t.next}
                    <Forward size={15} aria-hidden="true" />
                  </button>
                </div>
              </article>
            ) : sending && data && session.file ? (
              <SendComments asked={asked} outputs={outputs} data={data} preparation={preparation} file={session.file} onDone={() => setPicked(null)} />
            ) : (
              <>
                {unanswered > 0 && <p className="cw-note">{t.unanswered(unanswered)}</p>}
                <PaperPage locale={files.shown} least={LEAST_PAGE}>
                  <ChapterBody report={page} plain />
                </PaperPage>
              </>
            )}
          </section>
        )}
      </WorkPanes>
    </div>
  );
};
