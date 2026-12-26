import React from "react";
import { Mixed } from "../components/Mixed";
import { useI18n } from "../i18n";
import { ratersText } from "../i18n/raters";
import { RATING_TASKS, type Choices, type readChoices } from "./analysisChoices";

type Part = { form: ReturnType<typeof readChoices>; choices: Choices; change: (patch: Partial<Choices>) => void };

/** What kind of answers the judges gave, which decides the measure of agreement. */
export const RatingTaskChoice: React.FC<Part> = ({ choices, change }) => {
  const { locale } = useI18n();
  const t = ratersText[locale];
  return (
    <fieldset className="da-question">
      <legend>{t.task}</legend>
      {RATING_TASKS.map((task) => (
        <label key={task} className="da-check">
          <input type="radio" name="da-rating" checked={choices.rating === task} onChange={() => change({ rating: task })} />
          <span>
            {t.tasks[task][0]}
            <span className="sheet-meta"> {t.tasks[task][1]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
};

/** The answers by which an expert accepts an item. */
export const AcceptedAnswers: React.FC<Part> = ({ form, change }) => {
  const { locale } = useI18n();
  const t = ratersText[locale];
  if (form.opinions.length === 0) return null;
  const toggle = (text: string) => change({ accepted: form.accepted.includes(text) ? form.accepted.filter((a) => a !== text) : [...form.accepted, text] });
  return (
    <fieldset className="da-question">
      <legend>{t.accepted}</legend>
      {form.opinions.map((text) => (
        <label key={text} className="da-check">
          <input type="checkbox" checked={form.accepted.includes(text)} onChange={() => toggle(text)} />
          <Mixed>{text}</Mixed>
        </label>
      ))}
      {form.accepted.length === 0 && <p role="status">{t.acceptedNeed}</p>}
    </fieldset>
  );
};
