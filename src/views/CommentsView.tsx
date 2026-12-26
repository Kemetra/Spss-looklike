import React, { useCallback, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, FileDown, FolderOpen, Link2, Plus, Trash2, Waypoints } from "lucide-react";
import { api, pickOpenFileDialog } from "../api/client";
import { ChapterBody } from "../components/ChapterBody";
import { Disclosure } from "../components/Disclosure";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { commentsText, explainCommentsError } from "../i18n/comments";
import { explainOutputError } from "../i18n/outputs";
import { useLook } from "../look";
import type { DatasetSummary, WordComment } from "../types/dataAnalysis";
import { CARD_STATES, hintsFor, merge, numbersFor, sourceOf, suggestedFor, tableOf, typedCards, type CardState, type CommentCard, type HintPlace } from "./comments";
import { buildReplies, isUnanswered } from "./commentsReport";
import { saveReports } from "./saveReports";
import { FileLanguagePicker, FilePreview, useThesisFiles } from "./thesisFiles";
import { AS_IS, deskIn } from "./thesisWords";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { useDataToday } from "./filesNow";
import { checkThesis } from "./thesisCheck";
import type { useOutputs } from "./useOutputs";
import "../styles/desk.css";

const CLOSED: CardState[] = ["done", "kept"];

const CardBody: React.FC<{
  card: CommentCard;
  items: OutputItem[];
  onChange: (patch: Partial<CommentCard>) => void;
  onAsk: (request: string) => void;
  onGoTo: (place: HintPlace) => void;
  onShowResult: (itemId: string) => void;
}> = ({ card, items, onChange, onAsk, onGoTo, onShowResult }) => {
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
      {!CLOSED.includes(card.state) && card.text.trim() && (
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" onClick={() => onAsk(card.text.trim())}>
            <Waypoints size={15} aria-hidden="true" />
            {t.ask}
          </button>
          <span className="sheet-meta">{t.askHint}</span>
        </div>
      )}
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
        <label className="da-field">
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

      <label className="da-field">
        <span>{t.reply}</span>
        <textarea className="textarea" rows={3} dir={card.reply ? "auto" : undefined} placeholder={t.replyHint} value={card.reply} onChange={(e) => onChange({ reply: e.target.value })} />
      </label>
      <div className="dk-row">
        <label className="da-field dk-short">
          <span>{t.page}</span>
          <input className="input" value={card.page} maxLength={20} onChange={(e) => onChange({ page: e.target.value })} />
        </label>
        <label className="da-field">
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
  /** Takes the comment to the page that shows what it would change. */
  onAsk: (request: string) => void;
  onGoTo: (place: HintPlace) => void;
  onShowResult: (itemId: string) => void;
  onBack: () => void;
}> = ({ outputs, data, onAsk, onGoTo, onShowResult, onBack }) => {
  const { locale, dir } = useI18n();
  const t = commentsText[locale];
  const look = useLook();
  const { items, comments: desk, setComments } = outputs;
  const [typed, setTyped] = useState("");
  const [named, setNamed] = useState<string | null>(null);
  const author = named ?? desk.at(-1)?.author ?? "";
  const [filter, setFilter] = useState<CardState | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ card: CommentCard; index: number } | null>(null);
  const [reading, setReading] = useState(false);
  const [found, setFound] = useState<{ lines: string[] } | { error: unknown } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ file: string } | { error: unknown } | null>(null);
  const files = useThesisFiles();
  const today = useDataToday();
  const { words } = files;
  const reportIn = useCallback((l: "ar" | "en") => buildReplies(deskIn(desk, words, l), l), [desk, words]);
  const report = useMemo(() => reportIn(files.shown), [reportIn, files.shown]);

  const change = (next: (desk: CommentCard[]) => CommentCard[]) => {
    setSaved(null);
    setComments(next);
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

  const save = async (kind: "docx" | "pdf") => {
    setSaving(true);
    try {
      // The supervisor's own words fill this sheet, so none of them is exchanged.
      const file = await files.save({ title: t.save, name: (l) => commentsText[l].sheet, ext: kind, write: (dest, l) => saveReports(dest, [reportIn(l)], look, 0, AS_IS) });
      if (file) setSaved({ file });
    } catch (error) {
      setSaved({ error });
    } finally {
      setSaving(false);
    }
  };

  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  const count = (state: CardState) => desk.filter((c) => c.state === state).length;
  // The open card stays in sight when its state no longer fits the list.
  const shown = desk.filter((c) => filter === "all" || c.state === filter || c.id === open);
  const unanswered = desk.filter(isUnanswered).length;

  return (
    <div className="stack stack-page dk-page">
      <div className="page-header">
        <div>
          <button type="button" className="link th-back" onClick={onBack}>
            <Back size={15} aria-hidden="true" /> {t.back}
          </button>
          <h1 className="page-title">{t.title}</h1>
          <p className="page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      <section className="sheet stack">
        {api.isTauri() && (
          <div>
            <button type="button" className={desk.length === 0 ? "btn btn-primary" : "btn"} onClick={read} disabled={reading}>
              <FolderOpen size={15} aria-hidden="true" />
              {reading ? t.reading : desk.length === 0 ? t.choose : t.chooseNext}
            </button>
          </div>
        )}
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
        <p className="sheet-meta">{t.privacy}</p>
        <Disclosure title={t.typeTitle} defaultOpen={desk.length === 0 && !api.isTauri()}>
          <div className="stack">
            <label className="da-field">
              <span className="sheet-meta">{t.typeHint}</span>
              <textarea className="textarea" rows={3} aria-label={t.typeTitle} placeholder={t.typePlaceholder} value={typed} onChange={(e) => setTyped(e.target.value)} />
            </label>
            <div className="dk-row">
              <label className="da-field">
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
      </section>

      {removed && (
        <div className="callout row-wrap" role="status">
          <span>{t.removed}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              change((all) => [...all.slice(0, removed.index), removed.card, ...all.slice(removed.index)]);
              setRemoved(null);
            }}
          >
            {t.undo}
          </button>
        </div>
      )}

      {desk.length > 0 && (
        <div className="dk-row">
          <label className="da-field">
            <span>{t.show}</span>
            <select className="select" value={filter} onChange={(e) => setFilter(CARD_STATES.find((s) => s === e.target.value) ?? "all")}>
              <option value="all">{`${t.all} (${desk.length})`}</option>
              {CARD_STATES.map((s) => (
                <option key={s} value={s}>{`${t.states[s]} (${count(s)})`}</option>
              ))}
            </select>
          </label>
          <p role="status">{t.progress(CLOSED.reduce((n, s) => n + count(s), 0), desk.length)}</p>
        </div>
      )}
      {desk.length > 0 && shown.length === 0 && <p>{t.noneHere}</p>}
      {shown.map((card) => {
        const isOpen = card.id === open;
        const said = card.text.trim() || t.noText;
        return (
          <article key={card.id} className="sheet stack" aria-label={said.slice(0, 80)}>
            <div className="out-head">
              <button type="button" className="dk-toggle" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : card.id)}>
                <ChevronDown size={17} aria-hidden="true" />
                <span>
                  <span className="dk-said" dir="auto">
                    {said}
                  </span>
                  <span className="dk-from">
                    {[card.author || (card.file === null ? t.typed : ""), t.states[card.state], card.answered && t.newReply].filter(Boolean).map((part, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && " · "}
                        <Mixed>{part || null}</Mixed>
                      </React.Fragment>
                    ))}
                  </span>
                </span>
              </button>
              {isOpen && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setRemoved({ card, index: desk.indexOf(card) });
                    change((all) => all.filter((c) => c.id !== card.id));
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  {t.remove}
                </button>
              )}
            </div>
            {isOpen && <CardBody card={card} items={items} onAsk={onAsk} onChange={(patch) => change((all) => all.map((c) => (c.id === card.id ? { ...c, ...patch } : c)))} onGoTo={onGoTo} onShowResult={onShowResult} />}
          </article>
        );
      })}

      {desk.length > 0 && (
        <section className="sheet stack">
          <h2 className="sheet-title">{t.sheet}</h2>
          {unanswered > 0 && <p>{t.unanswered(unanswered)}</p>}
          <FileLanguagePicker />
          {api.isTauri() && (
            <div className="row-wrap">
              <button type="button" className="btn btn-primary" onClick={() => save("docx")} disabled={saving}>
                <FileDown size={15} aria-hidden="true" />
                {saving ? t.saving : t.save}
              </button>
              <button type="button" className="btn" onClick={() => save("pdf")} disabled={saving}>
                <FileDown size={16} aria-hidden="true" />
                PDF
              </button>
            </div>
          )}
          {saved && ("file" in saved ? (
            <p role="status">{t.saved(saved.file)}</p>
          ) : (
            <p className="callout callout-err" role="alert">{explainOutputError(saved.error, locale)}</p>
          ))}
          <Disclosure title={t.preview}>
            <FilePreview locale={files.shown}>
              <ChapterBody report={report} plain />
            </FilePreview>
          </Disclosure>
        </section>
      )}
    </div>
  );
};
