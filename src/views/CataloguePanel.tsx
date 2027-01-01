import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChartPie, CircleAlert, ClipboardCheck, Clock, Columns3, ListChecks, Scale, Search, Star, Target, TrendingUp, Users, Waypoints } from "lucide-react";
import { Mixed } from "../components/Mixed";
import { NotHereList } from "../components/NotHere";
import { useI18n } from "../i18n";
import { dataAnalysisText } from "../i18n/dataAnalysis";
import { CATALOGUE, COLUMNS, GROUPS, kindsOf, recentKinds, search, starredKinds, toggleStar, type GroupId, type Kind } from "./catalogue";
import { GUIDE } from "./catalogueGuide";
import { absentFrom, type Opened } from "./notHere";
import { lastPlace } from "./lastPlace";
import { SENTENCES, questionOf } from "./questionSentence";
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
/** The pointer crosses other names on its way to the guide, so it has to rest on one first. */
const REST = 110;

/** The analyses that ask one plain question. */
const ASKED = Object.keys(SENTENCES) as Kind[];

/** What an analysis needs, what it gives, and what to keep in mind. */
export const GuideFacts: React.FC<{ kind: Kind }> = ({ kind }) => {
  const { locale, tx } = useI18n();
  const at = locale === "ar" ? 1 : 0;
  const { needs, gives, mind } = GUIDE[kind];
  const facts = [
    [Columns3, tx("You need", "تحتاج إلى"), needs],
    [ListChecks, tx("You get", "ستحصل على"), gives],
    [CircleAlert, tx("Keep in mind", "انتبه"), mind],
  ] as const;
  return (
    <dl className="guide-facts">
      {facts.map(([Icon, label, text]) => (
        <div key={label}>
          <dt>
            <Icon size={16} aria-hidden="true" />
            {label}
          </dt>
          <dd>{text[at]}</dd>
        </div>
      ))}
    </dl>
  );
};

/** Every analysis on one page, by the kind of question it answers, with a guide to the one that is pointed at. */
export const CataloguePanel: React.FC<{
  /** `set`: choices that are settled already, such as ranks. */
  onPick: (kind: Kind, set?: Opened["set"]) => void;
  /** What is open already, and the way back to it. */
  back?: React.ReactNode;
  /** Other ways to begin, beside the title. */
  actions?: React.ReactNode;
  /** The questions that lead to an analysis. They open into the page. */
  chooser?: React.ReactNode;
  /** Ready-made questions about the sample. */
  examples?: React.ReactNode;
}> = ({ onPick: pick, back, actions, chooser, examples }) => {
  const { locale, dir, tx } = useI18n();
  const kinds = dataAnalysisText[locale].kinds;
  const at = locale === "ar" ? 1 : 0;
  const [typed, setFilter] = useState(lastPlace.filter);
  // It waits while the person looks at another page, and has done its work once an analysis is picked.
  const setTyped = (text: string) => {
    lastPlace.filter = text;
    setFilter(text);
  };
  const onPick: typeof pick = (...picked) => {
    lastPlace.filter = "";
    pick(...picked);
  };
  const [recent] = useState(recentKinds);
  const [starred, setStarred] = useState(starredKinds);
  const [shown, setShown] = useState<Kind | null>(() => recent[0] ?? null);
  const list = useRef<HTMLDivElement | null>(null);
  const resting = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(resting.current), []);

  const found = search(typed);
  const searching = typed.trim() !== "";
  /** Methods of these names that the app lacks. */
  const absent = searching ? absentFrom(typed, locale, true) : [];
  const order = searching ? found : COLUMNS.flat().flatMap(kindsOf);
  /** One stop for the Tab key. The arrows go from name to name. */
  const stop = shown && order.includes(shown) ? shown : order[0];
  const guided = searching ? (stop ?? null) : shown;

  const star = (kind: Kind) => setStarred(toggleStar(kind));
  const show = (kind: Kind) => {
    window.clearTimeout(resting.current);
    setShown(kind);
  };
  const point = (kind: Kind) => {
    window.clearTimeout(resting.current);
    resting.current = window.setTimeout(() => setShown(kind), REST);
  };
  const goTo = (kind: Kind | undefined) => kind && list.current?.querySelector<HTMLElement>(`.cat-entry[data-kind="${kind}"]`)?.focus();
  const onArrows = (e: React.KeyboardEvent) => {
    const kind = (e.target as HTMLElement).dataset.kind as Kind | undefined;
    if (!kind || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = order.indexOf(kind);
    const aside = () => {
      if (searching) return undefined;
      const columns = COLUMNS.map((groups) => groups.flatMap(kindsOf));
      const from = columns.findIndex((c) => c.includes(kind));
      const next = columns[from + ((e.key === "ArrowRight") === (dir === "ltr") ? 1 : -1)];
      return next?.[Math.min(columns[from].indexOf(kind), next.length - 1)];
    };
    const to = e.key === "ArrowDown" ? order[i + 1] : e.key === "ArrowUp" ? order[i - 1] : e.key === "Home" ? order[0] : e.key === "End" ? order.at(-1) : e.key === "ArrowLeft" || e.key === "ArrowRight" ? aside() : undefined;
    if (to) goTo(to);
    else if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
  };

  const entry = (kind: Kind) => {
    const { name, term } = CATALOGUE[kind];
    const marked = starred.includes(kind);
    return (
      <div key={kind} className="cat-row" data-shown={guided === kind || undefined} onMouseEnter={() => point(kind)} onMouseLeave={() => window.clearTimeout(resting.current)}>
        <button type="button" className="cat-entry" data-kind={kind} tabIndex={kind === stop ? 0 : -1} aria-describedby={`cat-help-${kind}`} onClick={() => onPick(kind)} onFocus={() => show(kind)}>
          <span>{name[at]}</span>
          <Mixed className="cat-term">{term[at]}</Mixed>
          <span id={`cat-help-${kind}`} hidden>
            {kinds[kind][1]}
          </span>
        </button>
        {/* With the keyboard, the same star stands in the guide. */}
        <button type="button" className="cat-star" tabIndex={-1} aria-pressed={marked} aria-label={tx(`Favourite: ${name[0]}`, `المفضلة: ${name[1]}`)} title={marked ? tx("Take out of the favourites", "أزل من المفضلة") : tx("Add to the favourites", "أضف إلى المفضلة")} onClick={() => star(kind)}>
          <Star size={15} aria-hidden="true" />
        </button>
      </div>
    );
  };

  const shelf = (label: string, items: Kind[]) =>
    items.length > 0 && (
      <div className="cat-shelf" role="group" aria-label={label}>
        <span className="sheet-meta">{label}</span>
        {items.map((k) => (
          <button key={k} type="button" className="cat-chip" onClick={() => onPick(k)} onMouseEnter={() => point(k)} onMouseLeave={() => window.clearTimeout(resting.current)} onFocus={() => show(k)}>
            {CATALOGUE[k].name[at]}
          </button>
        ))}
      </div>
    );

  const Go = dir === "rtl" ? ArrowLeft : ArrowRight;
  return (
    <div className="cat">
      <div className="cat-main">
        <div className="page-header cat-header">
          <h1 className="page-title">{tx("Choose the analysis", "اختر التحليل")}</h1>
          <label className="cat-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              className="input"
              aria-label={tx("Look for an analysis", "ابحث عن تحليل")}
              placeholder={tx("Name or question, in English or Arabic", "الاسم أو السؤال، بالعربي أو الإنجليزي")}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && found.length > 0) onPick(found[0]);
                else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  goTo(stop);
                }
              }}
            />
          </label>
          {actions && <div className="page-actions">{actions}</div>}
        </div>
        {back}
        {!searching && (
          <ul className="cat-asked" aria-label={tx("Start from your question", "ابدأ من سؤالك")}>
            {ASKED.map((kind) => (
              <li key={kind}>
                <button type="button" onClick={() => onPick(kind)} onMouseEnter={() => point(kind)} onMouseLeave={() => window.clearTimeout(resting.current)} onFocus={() => show(kind)}>
                  {questionOf(kind, locale)?.map((part, i) => ("text" in part ? part.text : <i key={i}>…</i>))}
                </button>
              </li>
            ))}
          </ul>
        )}
        {!searching && (
          <div className="cat-shelves">
            {shelf(tx("Favourites", "المفضلة"), starred)}
            {shelf(tx("Used lately", "استخدمتها مؤخرًا"), recent.filter((k) => !starred.includes(k)))}
            {examples}
          </div>
        )}

        <div ref={list} role="toolbar" aria-orientation="vertical" aria-label={tx("Analyses. The arrow keys move between them.", "التحليلات. تنقّل بينها بأسهم لوحة المفاتيح.")} onKeyDown={onArrows}>
          {searching ? (
            <section aria-label={tx("What was found", "نتائج البحث")}>
              <p className="sheet-meta" role="status">
                {found.length > 0 ? tx(`${found.length} found`, `عدد النتائج: ${found.length}`) : absent.length > 0 ? tx("No analysis of the app has this name.", "لا يوجد في البرنامج تحليل بهذا الاسم.") : tx("Nothing by this name. Try another word, or see the whole list.", "لا يوجد تحليل بهذا الاسم. جرّب كلمة أخرى، أو ارجع إلى القائمة كلها.")}
              </p>
              <NotHereList list={absent} onOpen={({ kind, set }) => onPick(kind, set)} />
              <div className="cat-found">{found.map(entry)}</div>
            </section>
          ) : (
            <div className="cat-columns">
              {COLUMNS.map((groups) => (
                <div key={groups[0]}>
                  {groups.map((g) => {
                    const Icon = ICONS[g];
                    return (
                      <section key={g} aria-labelledby={`cat-${g}`}>
                        <h2 id={`cat-${g}`}>
                          <Icon size={16} aria-hidden="true" />
                          {GROUPS[g][at]}
                        </h2>
                        {kindsOf(g).map(entry)}
                      </section>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <aside className="cat-guide" aria-label={tx("About the analysis", "عن التحليل")}>
        {/* First, and not under the guide: whoever does not know the names looks here before anywhere else, and the questions stay in their place. */}
        {chooser && <div className="cat-lost">{chooser}</div>}
        {guided ? (
          <>
            <h2>{kinds[guided][0]}</h2>
            <p className="cat-method">
              <Mixed>{GUIDE[guided].method[at]}</Mixed>
            </p>
            <p className="cat-asks">{kinds[guided][1]}</p>
            <GuideFacts kind={guided} />
            <div className="cat-use">
              <button type="button" className="btn btn-primary" onClick={() => onPick(guided)}>
                {tx("Choose the columns", "اختر الأعمدة")}
                <Go size={16} aria-hidden="true" />
              </button>
              <button type="button" className="btn cat-mark" aria-pressed={starred.includes(guided)} onClick={() => star(guided)}>
                <Star size={16} aria-hidden="true" />
                {starred.includes(guided) ? tx("In your favourites", "في المفضلة") : tx("Add to favourites", "أضف للمفضلة")}
              </button>
            </div>
          </>
        ) : (
          <p className="cat-asks">{tx("Point at an analysis to read what it answers, what it needs and what you get.", "قف على أي تحليل لتقرأ السؤال الذي يجيب عنه، وما يحتاج إليه، وما ستحصل عليه.")}</p>
        )}
      </aside>
    </div>
  );
};
