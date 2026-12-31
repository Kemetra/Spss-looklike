import React from "react";
import { Mixed } from "./Mixed";
import { useI18n } from "../i18n";
import { codebookText } from "../i18n/codebook";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { planRecordText, sayDay, sayDifference, upper } from "../i18n/planRecord";
import { thesisMapText } from "../i18n/thesisMap";
import type { Hypothesis } from "../views/chapter";
import { useDataToday } from "../views/filesNow";
import { peopleOf, testName } from "../views/findings";
import type { NumberPlace } from "../views/numberTrace";
import type { AnalysisItem } from "../views/outputs";
import { readPlan } from "../views/planRecord";
import { usePlansNow } from "../views/plansNow";
import { sayDesign } from "../views/studyDesign";

/** A number in a sentence. It is no button element, because the browser would take that out of the direction of its sentence. */
export const PressNumber: React.FC<{ text: React.ReactNode; label: string; pressed: boolean; onPress: () => void }> = ({ text, label, pressed, onPress }) => (
  <span
    role="button"
    tabIndex={0}
    className="tm-press"
    aria-pressed={pressed}
    aria-label={label}
    onClick={onPress}
    onKeyDown={(e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      onPress();
    }}
  >
    {text}
  </span>
);

/** The road of one number: the hypothesis that it is about, if any, the data, the analysis and the table. */
export const NumberRoad: React.FC<{ number: string; place: NumberPlace; about: { name: string; h: Hypothesis } | null; item: AnalysisItem; onTable: () => void; onCode: () => void }> = ({ number, place, about, item, onTable, onCode }) => {
  const { locale } = useI18n();
  const t = thesisMapText[locale].results;
  const { result } = item;
  const { scores, reversed, design, joined } = result.preparation;
  const collected = sayDesign(design, Boolean(joined));
  const axes = scores.filter((s) => !s.total);
  const model = result.model ? [result.model.focal, ...result.model.mediators, result.model.moderator ?? ""] : [];
  const names = new Set([result.outcome ?? "", result.group ?? "", result.second ?? "", ...model, ...result.tables.filter((x) => ["correlation_pairs", "coefficients"].includes(x.id)).flatMap((x) => x.rows.filter((r) => r.label.key !== "constant").flatMap((r) => r.label.names))].filter(Boolean));
  const drawn = result.notes.find((n) => n.code === "boot_samples")?.detail;
  const samples = drawn?.names[0] || drawn?.key || "";
  const { standing, open } = usePlansNow();
  const plan = standing(item);
  const p = planRecordText[locale];
  const { preparedNow } = useDataToday();
  const book = item.made?.work.codebook;
  const today = item.made && preparedNow(item.made)?.codebook;
  const b = codebookText[locale];
  const means = book && `${b.road(book)}${today ? `${b.comma}${today === book ? b.sameToday : b.otherToday(today)}` : ""}.`;
  const day = plan?.plan ? sayDay(readPlan(plan.plan)?.at ?? "", locale) : "";
  const steps: { what: React.ReactNode; more: React.ReactNode }[] = [
    ...(about ? [{ what: about.name, more: about.h.source ? <Mixed>{t.fromPlan(about.h.source.file, about.h.source.section)}</Mixed> : t.typed }] : []),
    ...(plan
      ? [
          {
            what: `${p.open}: ${p.state[plan.state]}`,
            more: (
              <>
                {plan.state === "broken" ? p.file.broken : plan.differences.length > 0 ? <Mixed>{upper(plan.differences.map((d) => sayDifference(d, locale)).join(p.and))}</Mixed> : day && p.approvedAt(day)}
                {open && (
                  <span className="row-wrap">
                    <button type="button" className="link" onClick={open}>
                      {p.show}
                    </button>
                  </span>
                )}
              </>
            ),
          },
        ]
      : []),
    { what: t.data(axes.length, axes.reduce((n, s) => n + s.items, 0), names.size), more: (reversed.length > 0 || collected || means) && (
        <>
          {t.turned(reversed.length)}
          {collected && (
            <div>
              <Mixed>{collected[locale === "ar" ? 1 : 0]}</Mixed>
            </div>
          )}
          {means && <div>{means}</div>}
        </>
      ),
    },
    { what: t.inR(testName(result, locale) ?? dataAnalysisText[locale].kinds[result.analysis as keyof (typeof dataAnalysisText)["ar"]["kinds"]]?.[0] ?? ""), more: t.people(peopleOf(result, locale), samples) },
    {
      what: <Mixed>{place.table}</Mixed>,
      more: (
        <>
          <Mixed>{t.place(place.row, place.column)}</Mixed>
          <span className="row-wrap">
            <button type="button" className="link" onClick={onTable}>
              {t.openTable}
            </button>
            <button type="button" className="link" onClick={onCode}>
              {t.code}
            </button>
          </span>
        </>
      ),
    },
  ];
  return (
    <section className="tm-trace" aria-live="polite" aria-label={t.where(number)}>
      <h3>{t.where(`\u2066${number}\u2069`)}</h3>
      <ol>
        {steps.map(({ what, more }, i) => (
          <li key={i}>
            <span className="tm-number" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              {what}
              {more && <div className="tm-muted">{more}</div>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
};
