import React, { useState } from "react";
import { BookOpenCheck, ChartPie, ClipboardCheck, Clock, Scale, Search, Target, TrendingUp, Users, Waypoints } from "lucide-react";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { CATALOGUE, COLUMNS, GROUPS, kindsOf, recentKinds, search, type GroupId, type Kind } from "./catalogue";
import "../styles/catalogue.css";

const ICONS: Record<GroupId, typeof Scale> = {
  describe: ChartPie,
  survey: ClipboardCheck,
  differences: Scale,
  time: Clock,
  relations: TrendingUp,
  factors: Target,
  models: Waypoints,
  people: Users,
};

/** Every analysis on one page, by the kind of question it answers. */
export const CataloguePanel: React.FC<{
  onPick: (kind: Kind) => void;
  /** Other ways to begin, beside the title. */
  actions?: React.ReactNode;
  /** The questions that lead to an analysis. They open into the page. */
  chooser?: React.ReactNode;
  /** Ready-made questions about the sample. */
  examples?: React.ReactNode;
}> = ({ onPick, actions, chooser, examples }) => {
  const { locale, tx } = useI18n();
  const kinds = dataAnalysisText[locale].kinds;
  const at = locale === "ar" ? 1 : 0;
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState<Kind | null>(null);
  const [recent] = useState(recentKinds);
  const found = search(typed);
  const searching = typed.trim() !== "";

  const entry = (kind: Kind) => {
    const { name, term } = CATALOGUE[kind];
    return (
      <button key={kind} type="button" className="cat-entry" data-kind={kind} title={kinds[kind][0]} aria-describedby={`cat-help-${kind}`} onClick={() => onPick(kind)} onMouseEnter={() => setShown(kind)} onFocus={() => setShown(kind)}>
        <span>{name[at]}</span>
        {term && <bdi className="cat-term">{term[at]}</bdi>}
        <span id={`cat-help-${kind}`} hidden>{kinds[kind][1]}</span>
      </button>
    );
  };

  return (
    <div className="cat">
      <div className="page-header cat-header">
        <h1 className="page-title">{tx("Choose the analysis", "اختر التحليل")}</h1>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      <div className="row-wrap cat-find">
        <label className="cat-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            className="input"
            aria-label={tx("Look for an analysis", "ابحث عن تحليل")}
            placeholder={tx("The name of an analysis, in English or Arabic", "اكتب اسم التحليل بالعربي أو الإنجليزي")}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && found.length > 0) onPick(found[0]);
            }}
          />
        </label>
        {chooser}
        {recent.length > 0 && !searching && (
          <div className="row-wrap cat-recent" role="group" aria-label={tx("Used lately", "استخدمتها مؤخرًا")}>
            <span className="sheet-meta">{tx("Used lately:", "استخدمتها مؤخرًا:")}</span>
            {recent.map((k) => (
              <button key={k} type="button" className="btn btn-sm" onClick={() => onPick(k)}>
                {CATALOGUE[k].name[at]}
              </button>
            ))}
          </div>
        )}
      </div>

      {!searching && examples}

      {searching ? (
        <section aria-label={tx("What was found", "نتائج البحث")}>
          <p className="sheet-meta" role="status">
            {found.length > 0 ? tx(`${found.length} found`, `عدد النتائج: ${found.length}`) : tx("Nothing by this name. Try another word, or see the whole list.", "لا يوجد تحليل بهذا الاسم. جرّب كلمة أخرى، أو ارجع إلى القائمة كلها.")}
          </p>
          <ul className="cat-found">
            {found.map((k) => (
              <li key={k}>
                <button type="button" data-kind={k} onClick={() => onPick(k)}>
                  <strong>{kinds[k][0]}</strong>
                  <span className="sheet-meta">{kinds[k][1]}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <div className="cat-columns">
            {COLUMNS.map((groups) => (
              <div key={groups[0]}>
                {groups.map((g) => {
                  const Icon = ICONS[g];
                  return (
                    <section key={g} aria-labelledby={`cat-${g}`}>
                      <h2 id={`cat-${g}`}>
                        <Icon size={17} aria-hidden="true" />
                        {GROUPS[g][at]}
                      </h2>
                      {kindsOf(g).map(entry)}
                    </section>
                  );
                })}
              </div>
            ))}
          </div>
          {/* The same words are read out with each button. */}
          <p className="cat-help" aria-hidden="true">
            {shown ? (
              <>
                <strong>{kinds[shown][0]}</strong> {kinds[shown][1]}
              </>
            ) : (
              <>
                <BookOpenCheck size={16} /> {tx("Point at an analysis to read what it answers.", "قف على أي تحليل لتقرأ السؤال الذي يجيب عنه.")}
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
};
