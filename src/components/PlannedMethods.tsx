import React, { useId } from "react";
import { Check } from "lucide-react";
import { useI18n } from "../i18n";
import { quoted } from "../i18n/mends";
import { methodName, plannedMethodsText } from "../i18n/plannedMethods";
import { nameOfTest } from "../views/findings";
import { sayAbsent } from "../views/notHere";
import { isAbsent, isUsual, type Compared, type MethodId } from "../views/plannedMethods";

/** A named method on a map. `offered`: the app can add it without a question. */
export interface OnMap extends Compared {
  offered: boolean;
  /** An open question of the map decides whether it is there. */
  asked: boolean;
}

/** The words of the plan that name a method. */
export const PlanSays: React.FC<{ text: string; section: string }> = ({ text, section }) => {
  const { locale } = useI18n();
  const t = plannedMethodsText[locale];
  return (
    <figure className="tm-says">
      <figcaption>{section ? t.says(quoted(section, locale)) : t.saysPlain}</figcaption>
      <blockquote dir="auto">{text}</blockquote>
    </figure>
  );
};

/** The methods that the plan names, beside those of the map: what is there, what can be added now, and what only the person can add. */
export const PlannedMethods: React.FC<{ methods: OnMap[]; onTurn: (id: MethodId, on: boolean) => void }> = ({ methods, onTurn }) => {
  const { locale } = useI18n();
  const t = plannedMethodsText[locale];
  const title = useId();
  if (methods.length === 0) return null;
  const comma = locale === "ar" ? "، " : ", ";
  const there = methods.filter((m) => m.state === "there");
  const rest = methods.filter((m) => m.state !== "there");
  const names = there.map((m) => methodName(m.id, locale)).join(comma);
  const why = (m: OnMap) =>
    m.asked ? t.asked : isAbsent(m.id) ? sayAbsent(m.id, locale) : m.id === "correction" ? t.correction : m.state === "other" ? t.other(m.instead.map((k) => nameOfTest(k, locale)).join(comma)) : m.extra || isUsual(m.id) ? t.noColumns : t.missing;
  return (
    <section className="sheet stack" aria-labelledby={title}>
      <div>
        <h2 id={title} className="sheet-title">
          {t.title}
        </h2>
        <p className="sheet-meta">{t.hint}</p>
      </div>
      {there.length > 0 && (
        <p className="tm-ready">
          <Check size={16} aria-hidden="true" />
          <span>{rest.length > 0 ? t.there(names) : t.all(names)}</span>
        </p>
      )}
      {rest.length > 0 && (
        <ul className="tm-named">
          {rest.map((m) => (
            <li key={m.id}>
              <div className="tm-name">
                <strong>{methodName(m.id, locale)}</strong>
                {m.offered ? (
                  <label className="da-check">
                    <input type="checkbox" checked={!m.off} aria-label={`${methodName(m.id, locale)}: ${t.add}`} onChange={(e) => onTurn(m.id, e.target.checked)} />
                    <span>{t.add}</span>
                  </label>
                ) : (
                  <p>{why(m)}</p>
                )}
              </div>
              <PlanSays text={m.text} section={m.section} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
