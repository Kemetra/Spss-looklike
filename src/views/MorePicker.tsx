import React, { useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Mixed, NameOption } from "../components/Mixed";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { moreText } from "../i18n/more";
import type { CorrelationMethod, DataColumn } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { MAX_HIDDEN_GROUPS, madeFirst } from "./analysisChoices";
import { MANY_ANSWERS, MAX_STEPS, USUAL_CUT, markId, nobodyId, readKey, stepOf, type MoreForm } from "./moreChoices";
import { tasksOf } from "./register";

type Part = { form: MoreForm; columns: DataColumn[]; choices: Choices; change: (patch: Partial<Choices>) => void };
const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((k) => k !== x) : [...list, x]);

const Select: React.FC<{ id: string; label: string; value: string; options: DataColumn[]; empty: string; onPick: (key: string) => void }> = ({ id, label, value, options, empty, onPick }) => (
  <div className="da-field">
    <label className="field-label" htmlFor={id}>{label}</label>
    <select id={id} className="select" value={value} onChange={(e) => onPick(e.target.value)}>
      <option value="">{empty}</option>
      {options.map((c) => <NameOption key={c.key} value={c.key}>{c.name}</NameOption>)}
    </select>
  </div>
);

/** The answers of the result: their order, or the one that the others are compared with. */
const Answers: React.FC<Pick<Part, "form" | "choices" | "change">> = ({ form, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const { order, ranked } = form;
  if (form.wrongNumber) return <p className="callout callout-warn">{t.answersWrong(MANY_ANSWERS.least, MANY_ANSWERS.most)}</p>;
  if (ranked.length === 0) return null;
  if (!order) {
    // As they stand in the file, so that a choice does not move the list.
    const answers = [...ranked].sort((a, b) => a.value - b.value);
    return (
      <fieldset className="da-question">
        <legend>{t.against}</legend>
        {answers.map((a) => (
          <label key={a.value} className="da-check">
            <input type="radio" name="da-against" checked={form.against?.value === a.value} onChange={() => change({ against: a.text })} />
            <Mixed>{a.text}</Mixed>
          </label>
        ))}
      </fieldset>
    );
  }
  const swap = (i: number, j: number) => {
    const texts = ranked.map((a) => a.text);
    [texts[i], texts[j]] = [texts[j], texts[i]];
    change({ order: texts });
  };
  return (
    <fieldset className="da-question">
      <legend>{t.order}</legend>
      <p className="sheet-meta">{order.known ? t.orderKnown : t.orderHint}</p>
      <ol className="answer-order">
        {ranked.map((a, i) => (
          <li key={a.value}>
            <Mixed>{a.text}</Mixed>
            <button type="button" className="btn btn-sm" disabled={i === 0} aria-label={t.up(a.text)} onClick={() => swap(i, i - 1)}>
              <ArrowUp size={16} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-sm" disabled={i === ranked.length - 1} aria-label={t.down(a.text)} onClick={() => swap(i, i + 1)}>
              <ArrowDown size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      {!order.known && (
        <label className="da-check">
          <input type="checkbox" checked={choices.orderSure && choices.order.length > 0} onChange={(e) => change({ orderSure: e.target.checked, order: ranked.map((a) => a.text) })} />
          {t.orderSure}
        </label>
      )}
    </fieldset>
  );
};

/** The columns whose percentages in the population are known, or how many people of each group were asked. */
const Shares: React.FC<Part> = ({ form, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const percent = (v: number) => `\u200e${v.toFixed(1).replace(/\.0$/, "")}%\u200e`;
  const counted = form.task === "asked";
  const number = (id: string, value: string) => (
    <span className="ask-part">
      <input className="input ask-number" type="number" step={counted ? "1" : "any"} min="0" max={counted ? undefined : "100"} dir="ltr" value={value} onChange={(e) => change({ shares: { ...choices.shares, [id]: e.target.value } })} />
      {!counted && "%"}
    </span>
  );
  return (
    <fieldset className="da-field">
      <legend className="field-label">{counted ? t.askedGroups : t.raked}</legend>
      <p className="sheet-meta">{counted ? t.askedGroupsHint : t.rakedHint}</p>
      <div className="da-columns">
        {madeFirst(form.otherOptions).map((c) => (
          <label key={c.key} className="da-check">
            <input type="checkbox" checked={form.others.includes(c.key)} onChange={() => change({ others: flip(form.others, c.key) })} />
            <Mixed>{c.name}</Mixed>
          </label>
        ))}
      </div>
      {form.raked.map((r) => (
        <fieldset key={r.key} className="da-question">
          <legend>
            <Mixed>{columns.find((c) => c.key === r.key)?.name}</Mixed>
          </legend>
          {r.parts.map((p) => (
            <label key={p.id} className="share-line">
              <Mixed>{p.text}</Mixed>
              {number(p.id, p.typed)}
              <span className="sheet-meta">{counted ? t.answeredHere(p.count) : t.sampleHas(percent(p.sample))}</span>
            </label>
          ))}
          {form.kind === "who_missing" && (
            <label className="share-line">
              <span>{t.nobodyHere}</span>
              {number(nobodyId(r.key), r.typedNobody)}
              <span className="sheet-meta">{t.nobodyHint}</span>
            </label>
          )}
          {r.filled && !r.right && <p role="status">{!counted ? t.sum(percent(r.sum)) : r.few.length > 0 ? t.askedFew(r.few.join(locale === "ar" ? "، " : ", ")) : t.askedWrong}</p>}
          {counted && r.right && <p className="sheet-meta">{t.askedSum(r.sum)}</p>}
        </fieldset>
      ))}
    </fieldset>
  );
};

/** What was left empty is no group that was asked, and a number of people is no percentage. */
const ANOTHER_QUESTION = { others: [], known: "", shares: {} } satisfies Partial<Choices>;

/** Which form of the analysis, the column in question, and the groups: what stands above the list of columns. */
export const MoreAbove: React.FC<Part> = ({ form, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const tasks = tasksOf(form.kind);
  return (
    <>
      {tasks.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.task[form.kind]}</legend>
          {tasks.map((task) => (
            <label key={task} className="da-check">
              <input type="radio" name="da-task" checked={form.task === task} onChange={() => change(form.kind === "who_missing" ? { task, ...ANOTHER_QUESTION } : { task })} />
              <span>
                {(t.tasks[`${form.kind}_${task}`] ?? t.tasks[task])[0]}
                <span className="sheet-meta"> {(t.tasks[`${form.kind}_${task}`] ?? t.tasks[task])[1]}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {form.kind === "pair_links" && form.outcomes.length === 0 && <p className="callout callout-info">{t.noPairs}</p>}
      {form.hasOutcome && <Select id="da-outcome" label={t.outcome[form.kind]!} value={form.outcome} options={form.outcomes} empty={dataAnalysisText[locale].choose} onPick={(outcome) => change({ outcome, order: [], orderSure: false, against: "" })} />}
      {form.kind === "many_answers" && <Answers form={form} choices={choices} change={change} />}
      {form.one && (
        <>
          <Select id="da-other" label={t.other[form.kind]!} value={form.others[0] ?? ""} options={form.otherOptions} empty={form.otherOptional ? t.sameForAll : dataAnalysisText[locale].choose} onPick={(key) => change({ others: key ? [key] : [], event: "" })} />
          {t.otherHint[form.kind] && <p className="sheet-meta">{t.otherHint[form.kind]}</p>}
        </>
      )}
      {form.task === "left" && (
        <fieldset className="da-field">
          <legend className="field-label">{t.leftEmpty}</legend>
          <p className="sheet-meta">{form.otherOptions.length > 0 ? t.leftEmptyHint : t.nothingEmpty}</p>
          <div className="da-columns">
            {form.otherOptions.map((c) => (
              <label key={c.key} className="da-check">
                <input type="checkbox" checked={form.others.includes(c.key)} onChange={() => change({ others: flip(form.others, c.key) })} />
                <span>
                  <Mixed>{c.name}</Mixed> <span className="sheet-meta">{t.emptyCells(c.missing)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {form.task === "asked" && (
        <div className="stack" style={{ gap: 4 }}>
          <label className="ask-part">
            <span>{t.askedAll}</span>
            <input className="input ask-number" type="number" step="1" min="1" dir="ltr" value={choices.known} onChange={(e) => change({ known: e.target.value })} />
          </label>
          <span className="sheet-meta">{t.askedAllHint}</span>
          {form.numberWrong && <span role="status">{t.askedWrong}</span>}
        </div>
      )}
      {(form.task === "shares" || form.task === "asked" || form.task === "population") && <Shares form={form} columns={columns} choices={choices} change={change} />}
      {form.answers.length > 0 && (
        <fieldset className="da-question">
          <legend>{form.kind === "waiting" ? t.happened : form.kind === "choices" ? t.picked : t.event}</legend>
          {form.answers.map((a) => (
            <label key={a.value} className="da-check">
              <input type="radio" name="da-event" checked={form.event?.value === a.value} onChange={() => change({ event: String(a.value) })} />
              <Mixed>{a.text}</Mixed>
            </label>
          ))}
        </fieldset>
      )}
      {form.kind === "known_number" && (
        <div className="stack" style={{ gap: 4 }}>
          <label className="ask-part">
            <span>{t.known[form.task]}</span>
            <input className="input ask-number" type="number" step="any" dir="ltr" value={choices.known} onChange={(e) => change({ known: e.target.value })} />
          </label>
          {form.numberWrong && <span role="status">{t.knownWrong}</span>}
        </div>
      )}
      {form.hasGroup && <Select id="da-group" label={t.group[form.kind]!} value={form.group} options={form.groups} empty={form.groupOptional ? (form.kind === "trend_change" ? t.noTime : form.kind === "who_missing" ? t.noMoment : t.noGroup) : dataAnalysisText[locale].choose} onPick={(group) => change(form.task === "late" ? { group, known: "" } : { group })} />}
      {form.kind === "trend_change" && (
        <div className="stack" style={{ gap: 4 }}>
          <label className="ask-part">
            <span>{form.group ? t.changeTime : t.changeRow}</span>
            <input className="input ask-number" type="number" step="any" dir="ltr" value={choices.known} onChange={(e) => change({ known: e.target.value })} />
          </label>
          <span className="sheet-meta">{form.group ? t.changeTimeHint : t.changeRowHint}</span>
        </div>
      )}
      {form.task === "late" && form.group && (
        <div className="stack" style={{ gap: 4 }}>
          <label className="ask-part">
            <span>{t.lateFrom}</span>
            <input className="input ask-number" type={form.byDay ? "date" : "number"} step={form.byDay ? undefined : "any"} dir="ltr" value={choices.known} onChange={(e) => change({ known: e.target.value })} />
          </label>
          <span className="sheet-meta">{form.byDay ? t.lateFromDayHint : t.lateFromHint}</span>
        </div>
      )}
      {form.kind === "clusters" && (
        <div className="da-field">
          <label className="field-label" htmlFor="da-count">{t.count}</label>
          <select id="da-count" className="select" value={choices.count ?? ""} onChange={(e) => change({ count: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{t.countBest}</option>
            {Array.from({ length: MAX_HIDDEN_GROUPS - 1 }, (_, i) => <option key={i} value={i + 2}>{i + 2}</option>)}
          </select>
        </div>
      )}
    </>
  );
};

/** The right answer of each item: one by one, or the whole key at once. */
const RightAnswers: React.FC<Part> = ({ form, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const fill = () => {
    const key = readKey(typed, form.items);
    setWrong(key === null);
    if (key) change({ right: { ...choices.right, ...key } });
  };
  return (
    <fieldset className="da-question">
      <legend>{t.right}</legend>
      <div className="row-wrap">
        <label className="ask-part">
          <span>{t.key}</span>
          <input className="input" dir="auto" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <button type="button" className="btn btn-sm" onClick={fill} disabled={typed.trim() === ""}>{t.keyFill}</button>
      </div>
      {wrong ? <p role="status">{t.keyWrong(form.items.length)}</p> : <p className="sheet-meta">{t.keyHint}</p>}
      <div className="ask-sentence">
        {form.items.map(({ key, answers }, i) => (
          <label key={key} className="ask-part">
            <Mixed>{columns.find((c) => c.key === key)?.name ?? key}</Mixed>
            <select className="select" value={form.right[i]} onChange={(e) => change({ right: { ...choices.right, [key]: e.target.value } })}>
              <option value="">{dataAnalysisText[locale].choose}</option>
              {answers.map((a) => <NameOption key={a.value} value={a.value}>{a.text}</NameOption>)}
            </select>
          </label>
        ))}
      </div>
      {form.right.includes("") && <p role="status">{t.rightNeed(form.right.filter((r) => r === "").length)}</p>}
    </fieldset>
  );
};

/** Who belongs to the set of the result and of each factor, and when a combination counts. */
const Sets: React.FC<Part> = ({ form, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  return (
    <fieldset className="da-question">
      <legend>{t.sets}</legend>
      <p className="sheet-meta">{t.setsHint}</p>
      {form.sets.map(({ key, answers, member, typed, right }) => {
        const name = columns.find((c) => c.key === key)?.name ?? key;
        return (
          <fieldset key={key} className="da-question">
            <legend>
              <Mixed>{name}</Mixed>
            </legend>
            <div className="ask-sentence">
              {answers ? (
                <label className="ask-part">
                  <span>{t.member}</span>
                  <select className="select" value={member === null ? "" : String(member)} onChange={(e) => change({ members: { ...choices.members, [key]: e.target.value } })}>
                    <option value="">{dataAnalysisText[locale].choose}</option>
                    {answers.map((a) => <NameOption key={a.value} value={a.value}>{a.text}</NameOption>)}
                  </select>
                </label>
              ) : (
                typed.map((value, i) => (
                  <label key={i} className="ask-part">
                    <span>{t.marks[i]}</span>
                    <input className="input ask-number" type="number" step="any" dir="ltr" value={value} onChange={(e) => change({ marks: { ...choices.marks, [markId(key, i)]: e.target.value } })} />
                  </label>
                ))
              )}
            </div>
            {!answers && !right && <p role="status">{t.marksWrong}</p>}
            {key !== form.outcome && (
              <label className="da-check">
                <input type="checkbox" checked={form.expected.includes(key)} onChange={(e) => change({ expected: { ...choices.expected, [key]: e.target.checked } })} />
                {t.helps}
              </label>
            )}
          </fieldset>
        );
      })}
      <p className="sheet-meta">{t.helpsHint}</p>
      <div className="ask-sentence">
        <label className="ask-part">
          <span>{t.cut}</span>
          <input className="input ask-number" type="number" step="any" min="50" max="100" dir="ltr" value={choices.cut || String(USUAL_CUT)} onChange={(e) => change({ cut: e.target.value })} />%
        </label>
        <label className="ask-part">
          <span>{t.leastPeople}</span>
          <input className="input ask-number" type="number" step="1" min="1" dir="ltr" value={choices.least || String(form.leastPeople)} onChange={(e) => change({ least: e.target.value })} />
        </label>
      </div>
      {form.limitsWrong && <p role="status">{t.limitsWrong}</p>}
    </fieldset>
  );
};

/** What the list of columns needs beside it: steps, columns to hold constant, and the answers that mean "chosen". */
export const MoreBelow: React.FC<Part> = ({ form, columns, choices, change }) => {
  const { locale } = useI18n();
  const t = moreText[locale];
  const words = dataAnalysisText[locale];
  const nameOf = (key: string) => columns.find((c) => c.key === key)?.name ?? key;
  return (
    <>
      {form.kind === "blocks" && form.variables.length > 1 && (
        <fieldset className="da-question">
          <legend>{t.steps}</legend>
          <p className="sheet-meta">{t.stepsHint}</p>
          <div className="ask-sentence">
            {form.variables.map((key) => (
              <label key={key} className="ask-part">
                <Mixed>{nameOf(key)}</Mixed>
                <select className="select ask-number" value={stepOf(choices.steps, key)} onChange={(e) => change({ steps: { ...choices.steps, [key]: e.target.value } })}>
                  {Array.from({ length: MAX_STEPS }, (_, i) => <option key={i} value={i + 1}>{t.step(i + 1)}</option>)}
                </select>
              </label>
            ))}
          </div>
          {form.stepsWrong && <p role="status">{t.stepsWrong}</p>}
        </fieldset>
      )}
      {(form.kind === "partial" || form.kind === "manova") && (
        <>
          <fieldset className="da-field">
            <legend className="field-label">{form.kind === "manova" ? t.heldOrCrossed : t.held}</legend>
            <p className="sheet-meta">{form.kind === "manova" ? t.heldOrCrossedHint : t.heldHint}</p>
            <div className="da-columns">
              {madeFirst(form.otherOptions).map((c) => (
                <label key={c.key} className="da-check">
                  <input type="checkbox" checked={form.others.includes(c.key)} onChange={() => change({ others: flip(form.others, c.key) })} />
                  <Mixed>{c.name}</Mixed>
                </label>
              ))}
            </div>
            {form.crossed.length > 1 && <p role="status">{t.oneMoreGrouping}</p>}
          </fieldset>
          {form.kind === "partial" && <div className="da-field">
            <label className="field-label" htmlFor="da-method">{t.method}</label>
            <select id="da-method" className="select" value={choices.method === "kendall" ? "pearson" : choices.method} onChange={(e) => change({ method: e.target.value as CorrelationMethod })}>
              <option value="pearson">{words.pearson}</option>
              <option value="spearman">{words.spearman}</option>
            </select>
          </div>}
        </>
      )}
      {form.variables.length > 0 && form.sets.length > 0 && <Sets form={form} columns={columns} choices={choices} change={change} />}
      {form.items.length > 0 && <RightAnswers form={form} columns={columns} choices={choices} change={change} />}
      {form.opinions.length > 0 && (
        <fieldset className="da-question">
          <legend>{t.accepted}</legend>
          {form.opinions.map((text) => (
            <label key={text} className="da-check">
              <input type="checkbox" checked={form.accepted.includes(text)} onChange={() => change({ accepted: flip(form.accepted, text) })} />
              <Mixed>{text}</Mixed>
            </label>
          ))}
          {form.accepted.length === 0 && <p role="status">{t.acceptedNeed}</p>}
        </fieldset>
      )}
    </>
  );
};
