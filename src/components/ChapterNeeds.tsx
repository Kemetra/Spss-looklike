import React, { useId, useState } from "react";
import { ChartSpline, Check, CircleHelp, ClipboardList, Compass, Grid3x3, Group, MessageSquareText, PenLine, RotateCcw, Ruler, SlidersHorizontal, Split, Users, type LucideIcon } from "lucide-react";
import { useI18n } from "../i18n";
import { chapterNeedsText } from "../i18n/chapterNeeds";
import { mapChangeText } from "../i18n/mapChange";
import { quoted } from "../i18n/mends";
import type { ChapterChange, Hypothesis } from "../views/chapter";
import { DESCRIBING_KINDS, type Describing, type DescribingKind, type Yours } from "../views/chapterNeeds";
import { methodName, plannedMethodsText } from "../i18n/plannedMethods";
import { sayAbsent } from "../views/notHere";
import { isAbsent, type MethodId } from "../views/plannedMethods";
import { PlanSays } from "./PlannedMethods";
import { ChangeLine } from "./ChangeLine";

type Locale = "ar" | "en";
const listed = (names: string[], locale: Locale) => names.join(locale === "ar" ? "، " : ", ");
const ICONS: Record<DescribingKind, LucideIcon> = { sample: Users, axes: SlidersHorizontal, shape: ChartSpline, reliability: Ruler, omega: Ruler, factors: Group, relations: Grid3x3, ranks: Grid3x3 };

/** The descriptions in words, each kind once. */
export function describingLines(found: Describing[], locale: Locale): { kind: DescribingKind; title: string; more: string[] }[] {
  const t = chapterNeedsText[locale];
  return DESCRIBING_KINDS.flatMap((kind) => {
    const own = found.filter((d) => d.kind === kind);
    if (own.length === 0) return [];
    const said = (list: Describing[]) => listed(list.flatMap((d) => d.names).map((n) => quoted(n, locale)), locale);
    if (kind === "sample") return own[0].amounts ? { kind, title: t.amounts, more: [t.amountsMore(said(own))] } : { kind, title: t.sample, more: [t.sampleMore(said(own))] };
    if (kind === "axes") return { kind, title: t.axes, more: [t.axesMore(said(own))] };
    if (kind !== "reliability") return { kind, title: t.promised[kind][0], more: [`${t.promised[kind][1]}: ${said(own)}.`, t.promisedBy] };
    const renewed = own.filter((d) => d.instead);
    return { kind, title: t.reliability, more: [t.reliabilityMore(said(own)), ...(renewed.length > 0 ? [t.renewed(said(renewed))] : [])] };
  });
}

/** What a change did, for the person who has to say why. */
function whatChanged({ request, people, out, back, scales, joined }: ChapterChange, locale: Locale): string {
  const t = mapChangeText[locale];
  if (request.trim()) return request.trim();
  const said = (texts: string[]) => listed(texts.map((x) => quoted(x, locale)), locale);
  return [
    ...(out.length > 0 ? [t.leaveOut(people.before - people.after)] : []),
    ...back.map(t.bringBack),
    ...joined.map((j) => t.join(said([j.column]), said(j.texts), said([j.to]))),
    ...scales.map((s) => t.scale(s.name)),
  ].join(locale === "ar" ? "؛ " : "; ");
}

const Reason: React.FC<{ change: ChapterChange; onSave: (why: string) => void }> = ({ change, onSave }) => {
  const { locale } = useI18n();
  const t = chapterNeedsText[locale];
  const [why, setWhy] = useState("");
  return (
    <ChangeLine icon={PenLine} title={t.reason} more={[whatChanged(change, locale)]}>
      <form
        className="cn-reason"
        onSubmit={(e) => {
          e.preventDefault();
          if (why.trim()) onSave(why.trim());
        }}
      >
        <label className="da-field">
          <span>{t.reasonField}</span>
          <input className="input" dir={why ? "auto" : undefined} value={why} onChange={(e) => setWhy(e.target.value)} />
        </label>
        <button type="submit" className="btn btn-sm" disabled={!why.trim()}>
          {t.save}
        </button>
      </form>
    </ChangeLine>
  );
};

/** How many lines the list has. */
export const countNeeds = (found: Describing[], { untested, unfit, impossible, unsettled, rows, direction, open, nothing, which, reread, reasons, words, methods }: Yours) => new Set(found.map((d) => d.kind)).size + untested.length + unfit.length + impossible.length + unsettled.length + Number(rows.length > 0) + Number(direction.length > 0) + Number(open.length > 0) + Number(nothing.length > 0) + Number(which.length > 0) + Number(reread.length > 0) + reasons.length + Number(words.length > 0) + methods.length;

/** What the chapter still needs: what the app can calculate after one approval, and what only the person can say. */
export const ChapterNeeds: React.FC<{
  id?: string;
  /** The place where it stands has its title already. */
  bare?: boolean;
  /** null: the data of these results are not open, so the descriptions are not known. */
  found: Describing[] | null;
  /** The answers changed after these results, and the page says so already. */
  old: boolean;
  yours: Yours;
  /** "Hypothesis 2". */
  nameOf: (hypothesis: Hypothesis) => string;
  busy: boolean;
  onAdd: (found: Describing[]) => void;
  onChoose: (hypothesis: Hypothesis) => void;
  /** null: the assistant is off. */
  onAsk: ((request: string) => void) | null;
  onReason: (change: string, why: string) => void;
  onWrite: (hypothesis: Hypothesis) => void;
  /** A method that the plan names is not needed any more. */
  onNotNeeded: (method: MethodId) => void;
  onData: () => void;
  /** To the question of how the rows of the file go together. */
  onRows: () => void;
}> = ({ id, bare = false, found, old, yours, nameOf, busy, onAdd, onChoose, onAsk, onReason, onWrite, onNotNeeded, onData, onRows }) => {
  const { locale } = useI18n();
  const t = chapterNeedsText[locale];
  const title = useId();
  const lines = describingLines(found ?? [], locale);
  const { untested, unfit, impossible, unsettled, rows, direction, open, nothing, which, reread, reasons, words, methods } = yours;
  const mine = untested.length + unfit.length + impossible.length + unsettled.length + rows.length + direction.length + open.length + nothing.length + which.length + reread.length + reasons.length + words.length + methods.length > 0;
  const unknown = found === null && !old;
  if (found === null && !unknown && !mine) return null;
  const names = (list: Hypothesis[]) => listed(list.map(nameOf), locale);
  return (
    <section id={id} className={bare ? "stack cn" : "sheet stack cn"} aria-labelledby={bare ? undefined : title} tabIndex={-1}>
      <div>
        {!bare && (
          <h2 id={title} className="sheet-title">
            {t.title}
          </h2>
        )}
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {found && lines.length === 0 && !mine && (
        <p className="cn-done">
          <Check size={18} aria-hidden="true" />
          <span>{t.complete}</span>
        </p>
      )}
      <div className="cn-two">
        {(unknown || lines.length > 0) && (
          <div>
            <h3>{t.byApp}</h3>
            {found === null ? (
              <p className="row-wrap">
                <span>{t.noData}</span>
                <button type="button" className="link" onClick={onData}>
                  {t.openData}
                </button>
              </p>
            ) : (
              <>
                <ul className="ch-list">
                  {lines.map(({ kind, title: name, more }) => (
                    <ChangeLine key={kind} icon={ICONS[kind]} title={name} more={more} />
                  ))}
                </ul>
                <div className="row-wrap">
                  <button type="button" className="btn" disabled={busy} onClick={() => onAdd(found)}>
                    {t.add}
                  </button>
                  <span className="tm-muted">{t.addHint}</span>
                </div>
              </>
            )}
          </div>
        )}
        {mine && (
          <div>
            <h3>{t.byYou}</h3>
            <ul className="ch-list">
              {untested.map((h) => (
                <ChangeLine key={h.id} icon={CircleHelp} title={t.untested(nameOf(h))}>
                  <span className="row-wrap">
                    <button type="button" className="link" disabled={busy} aria-label={`${t.choose}: ${nameOf(h)}`} onClick={() => onChoose(h)}>
                      {t.choose}
                    </button>
                    {onAsk && (
                      <button type="button" className="link" disabled={busy} aria-label={`${t.ask}: ${nameOf(h)}`} onClick={() => onAsk(t.request(h.text.trim(), h.kind === "question"))}>
                        <MessageSquareText size={15} aria-hidden="true" /> {t.ask}
                      </button>
                    )}
                  </span>
                </ChangeLine>
              ))}
              {[...unfit.map((h) => ({ h, key: h.id, title: t.unfit(nameOf(h)), more: t.unfitMore })), ...impossible.map((h) => ({ h, key: `${h.id}:impossible`, title: t.impossible(nameOf(h)), more: t.impossibleMore })), ...unsettled.map((h) => ({ h, key: `${h.id}:unsettled`, title: t.unsettled(nameOf(h)), more: t.unsettledMore }))].map(({ h, key, title, more }) => (
                <ChangeLine key={key} icon={Split} title={title} more={[more]}>
                  <span>
                    <button type="button" className="link" disabled={busy} aria-label={`${t.chooseOther}: ${nameOf(h)}`} onClick={() => onChoose(h)}>
                      {t.chooseOther}
                    </button>
                  </span>
                </ChangeLine>
              ))}
              {rows.length > 0 && (
                <ChangeLine icon={Split} title={t.rows(names(rows))} more={[t.rowsMore]}>
                  <span>
                    <button type="button" className="link" onClick={onRows}>
                      {t.rowsGo}
                    </button>
                  </span>
                </ChangeLine>
              )}
              {direction.length > 0 && (
                <ChangeLine icon={Compass} title={t.direction(names(direction))} more={[t.directionMore]}>
                  <span>
                    <button type="button" className="link" onClick={() => onWrite(direction[0])}>
                      {t.confirm}
                    </button>
                  </span>
                </ChangeLine>
              )}
              {open.length > 0 && (
                <ChangeLine icon={Compass} title={t.open(names(open))} more={[t.openMore]}>
                  <span>
                    <button type="button" className="link" onClick={() => onWrite(open[0])}>
                      {t.confirm}
                    </button>
                  </span>
                </ChangeLine>
              )}
              {nothing.length > 0 && (
                <ChangeLine icon={Compass} title={t.nothing(names(nothing))} more={[t.nothingMore]}>
                  <span>
                    <button type="button" className="link" onClick={() => onWrite(nothing[0])}>
                      {t.openIt}
                    </button>
                  </span>
                </ChangeLine>
              )}
              {which.length > 0 && (
                <ChangeLine icon={Compass} title={t.which(names(which))} more={[t.whichMore]}>
                  <span>
                    <button type="button" className="link" onClick={() => onWrite(which[0])}>
                      {t.openIt}
                    </button>
                  </span>
                </ChangeLine>
              )}
              {reread.length > 0 && (
                <ChangeLine icon={RotateCcw} title={t.reread(names(reread))} more={[t.rereadMore]}>
                  <span>
                    <button type="button" className="link" onClick={() => onWrite(reread[0])}>
                      {t.openIt}
                    </button>
                  </span>
                </ChangeLine>
              )}
              {reasons.map((c) => (
                <Reason key={c.id} change={c} onSave={(why) => onReason(c.id, why)} />
              ))}
              {methods.map((m) => (
                <ChangeLine key={m.id} icon={ClipboardList} title={plannedMethodsText[locale].left(methodName(m.id, locale))} more={[...(isAbsent(m.id) ? [sayAbsent(m.id, locale)] : []), plannedMethodsText[locale].leftMore]}>
                  <PlanSays text={m.text} section={m.section} />
                  <span>
                    <button type="button" className="link" aria-label={`${plannedMethodsText[locale].notNeeded}: ${methodName(m.id, locale)}`} onClick={() => onNotNeeded(m.id)}>
                      {plannedMethodsText[locale].notNeeded}
                    </button>
                  </span>
                </ChangeLine>
              ))}
              {words.length > 0 && (
                <ChangeLine icon={PenLine} title={t.words} more={[t.wordsMore(names(words))]}>
                  <span>
                    <button type="button" className="link" onClick={() => onWrite(words[0])}>
                      {t.write}
                    </button>
                  </span>
                </ChangeLine>
              )}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};
