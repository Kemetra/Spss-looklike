import { leastShare } from "./questionnaire";
import { sayMended } from "../i18n/mends";
import { whoIsOut } from "../i18n/questionnaire";
import { keepTogether } from "../look";
import type { AnalysisReport, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport, fixed } from "./analysisReport";
import { apartName } from "./apartReport";
import { intervalPercent } from "./chosenSettings";
import { keepsEveryone } from "./everyoneCounts";
import { arrowTests, testsGroups } from "./semGroupsReport";
import { find, countRange, hasGaps, peopleOf, testKey, testName } from "./findings";
import type { AnalysisItem } from "./outputs";
import { overTime, sameWork, type SameWork } from "./papers";
import { R_YEARS, SOURCES, inText, sourcesOf } from "./references";
import { columnsIn } from "./resultNames";
import { scaleOf } from "./scaleName";
import { GUESSES, sayChance, sayDesign } from "./studyDesign";
import { inThesisVoice } from "./thesisVoice";

type Locale = "ar" | "en";

/** More names than this are counted instead. */
const MOST_NAMES = 6;

/** What an analysis was about: the title of its report, or the columns where the title has none. */
function about(r: DataAnalysisResult, locale: Locale): string {
  const ar = locale === "ar";
  const comma = ar ? "، " : ", ";
  const listed = (names: string[], what: readonly [string, string]) => (names.length > MOST_NAMES ? what[ar ? 1 : 0] : names.join(comma));
  const rows = (id: string) => [...new Set(find(r, id)?.rows.flatMap((row) => row.label.names) ?? [])];
  const count = (n: number, en: string, arabic: string) => [`${n} ${en}`, `${arabic} ${n}`] as const;
  if (r.analysis === "correlation") {
    const names = rows("correlation_pairs");
    return listed(names, count(names.length, "columns", "أعمدة عددها"));
  }
  if (r.analysis === "descriptives") {
    const names = [...rows("descriptives"), ...r.tables.flatMap((t) => (t.id === "frequencies" ? (t.subject?.names ?? []) : []))];
    return listed([...new Set(names)], count(names.length, "columns", "أعمدة عددها"));
  }
  if (r.analysis === "reliability") {
    const names = rows("items");
    const scale = scaleOf(r)?.name;
    return `${scale ? `${scale}: ` : ""}${count(names.length, "items", "فقرات عددها")[ar ? 1 : 0]}`;
  }
  // A title has no room for all names, and a method has.
  const columns = r.outcome ? [] : columnsIn(r);
  if (columns.length > 0) return listed(columns, count(columns.length, "columns", "أعمدة عددها"));
  const title = buildReport(r, locale).title.split(": ").slice(1).join(": ");
  if (r.analysis !== "regression") return title;
  const factors = [...new Set(r.factors?.map((f) => f.name) ?? find(r, "coefficients")?.rows.flatMap((row) => row.label.names) ?? [])];
  return factors.length === 0 ? title : ar ? `${title}، والعوامل: ${factors.join(comma)}` : `${title}, with the factors ${factors.join(comma)}`;
}

/** What was done, in the order it was done, from what the saved results record. Lines in brackets are what no result can know. */
export function buildMethod(chosen: AnalysisItem[], locale: Locale): AnalysisReport {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const comma = L(", ", "، ");
  const ltr = (s: string | number) => (ar ? `\u200e${s}\u200e` : String(s));
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const blocks: ReportBlock[] = [];
  const say = (...sentences: (string | null | false)[]) => {
    const text = sentences.filter(Boolean).join(" ");
    if (text) blocks.push({ type: "text", text: keepTogether(inThesisVoice(text, locale)) });
  };
  const heading = (level: 2 | 3, text: string) => blocks.push({ type: "heading", level, text });

  const works = sameWork(chosen);
  const typed = chosen.filter((i) => i.result.analysis === "published");

  const people = ({ people: n, items, preparation: { excluded, joined, design, chance } }: SameWork) => {
    if (items.every(overTime)) {
      const all = n + (excluded?.total ?? 0);
      say(L(`The data file held ${all} measurements over time.`, `ضم ملف البيانات قياسات عبر الزمن، وعددها ${all}.`), n < all && L(`After the exclusions below, the analyses used ${n}.`, `وبعد الاستبعاد المذكور أدناه، استخدمت التحليلات ${n} منها.`));
    } else if (joined) {
      const [a, b] = joined.roles;
      const out = joined.leftOut + joined.otherRows;
      say(
        L(
          `The unit of analysis is one unit of ${quote(joined.unit)}, with the answers of two people about it: ${a} and ${b}. The analyses used ${n} units.`,
          `وحدة التحليل هي الوحدة الواحدة من ${quote(joined.unit)}، ومعها إجابتا شخصين عنها: ${a} و${b}. وعدد الوحدات في التحليلات ${n}.`,
        ),
        out > 0 && L(`Units without one person in each role were left out: ${joined.leftOut}. Rows without a unit or with another role: ${joined.otherRows}.`, `تُركت الوحدات التي ليس فيها شخص واحد لكل صفة: ${joined.leftOut}. وعدد الصفوف التي بلا وحدة أو بصفة أخرى: ${joined.otherRows}.`),
      );
    } else if (excluded) {
      say(L(`The data file held the answers of ${n + excluded.total} people. After the exclusions below, the analyses used ${n}.`, `ضم ملف البيانات إجابات ${n + excluded.total} من الأشخاص. وبعد الاستبعاد المذكور أدناه، استخدمت التحليلات إجابات ${n} منهم.`));
    } else {
      say(L(`The analyses used the answers of ${n} people.`, `عدد الأشخاص الذين استُخدمت إجاباتهم في التحليلات: ${n}.`));
    }
    const collected = sayDesign(design, Boolean(joined));
    // The file only looks as if rows go together, so the sentence is left for the person to write.
    const looksSo = items.some((i) => i.result.notes.some((note) => GUESSES.includes(note.code)));
    say(collected ? collected[ar ? 1 : 0] : looksSo && L("[Whether some of these answers belong together, such as pairs or one person at two times]", "[هل توجد إجابات مرتبطة ببعضها، مثل الأزواج أو الشخص نفسه في مرتين؟]"));
    if (chance) say(sayChance(chance)[ar ? 1 : 0]);
    if (excluded) {
      const parts = excluded.answers.map((a) => `${whoIsOut(quote(a.column), a, locale)} (${a.count})`);
      if (excluded.rows.length > 0) parts.push(L(`rows chosen one by one (${excluded.rows.length})`, `صفوف محددة بأرقامها (${excluded.rows.length})`));
      say(
        L(`People left out of every analysis: ${excluded.total}. They are: ${parts.join(comma)}.`, `عدد من استُبعدوا من كل التحليلات: ${excluded.total}، وهم: ${parts.join(comma)}.`),
        L("[Why these people were left out]", "[سبب استبعاد هؤلاء]"),
      );
    }
  };

  const answers = ({ preparation, missingCodes }: SameWork) => {
    const { codings, themes = [], reversed, scores, differences = [], joined, mended = [] } = preparation;
    const before = blocks.length;
    for (const m of mended) say(sayMended(m, locale));
    if (missingCodes.length > 0) {
      const codes = missingCodes.map((m) => `${ltr(m.value)} ${L("in", "في")} ${quote(m.column)}`).join(comma);
      say(L(`These values stood for “no answer” and were not used as numbers: ${codes}.`, `القيم التالية تعني «بلا إجابة»، فلم تُستخدم كأرقام: ${codes}.`));
    }
    for (const coded of codings) {
      const text = coded.map((a) => `${quote(a.text)} = ${a.value === null ? L("no answer", "بلا إجابة") : ltr(a.value)}`).join(comma);
      say(L(`Written answers were turned into numbers: ${text}.`, `حُولت الإجابات المكتوبة إلى أرقام: ${text}.`));
    }
    for (const { question, second, read, unread } of themes) {
      say(
        L(`The written answers to ${quote(question)} were read and the ideas in them were marked by ${second ? "a second reader" : "the researcher"}: ${read} answers.`, `قُرئت الإجابات المكتوبة عن ${quote(question)} وحدد ${second ? "قارئ ثانٍ" : "الباحث"} الأفكار الموجودة فيها: ${read} من الإجابات.`),
        unread > 0 && L(`Answers that were not read were left out: ${unread}.`, `ولم تدخل الإجابات التي لم تُقرأ: ${unread}.`),
      );
    }
    if (reversed.length > 0) {
      const ranges = [...new Set(reversed.map((r) => `${r.min}|${r.max}`))];
      for (const range of ranges) {
        const [min, max] = range.split("|");
        const names = reversed.filter((r) => `${r.min}|${r.max}` === range).map((r) => quote(r.name)).join(comma);
        say(L(`The answers to items worded in the opposite direction were reversed, so that ${max} became ${min} and ${min} became ${max}: ${names}.`, `عُكست درجات الفقرات التي صياغتها في الاتجاه المعاكس، فأصبحت ${ltr(max)} تساوي ${ltr(min)}، و${ltr(min)} تساوي ${ltr(max)}: ${names}.`));
      }
    }
    // Axes made in the same way need one sentence.
    const kinds = new Map<string, typeof scores>();
    for (const s of scores) {
      const made = `${s.total === true}|${leastShare(s.minAnswered, s.items)}|${s.min}|${s.max}`;
      kinds.set(made, [...(kinds.get(made) ?? []), s]);
    }
    for (const group of kinds.values()) {
      const [{ total, items, minAnswered, min, max }] = group;
      const share = ltr(leastShare(minAnswered, items));
      const names = group.map((s) => `${quote(s.name)} (${total ? L(`${s.items} axes`, `عدد المحاور ${s.items}`) : L(`${s.items} items`, `عدد الفقرات ${s.items}`)})`).join(comma);
      const range = L(`from ${min} to ${max}`, `من ${ltr(min)} إلى ${ltr(max)}`);
      say(
        total
          ? L(`A total score is the mean of the scores of its axes, each with the same weight, ${range}: ${names}.`, `الدرجة الكلية هي متوسط درجات محاورها، ولكل محور الوزن نفسه، ${range}: ${names}.`)
          : L(`The score of an axis is the mean of its items, ${range}: ${names}.`, `درجة المحور هي متوسط فقراته، ${range}: ${names}.`),
        minAnswered < 1
          ? L(`It was calculated for people who answered at least ${share} of them.`, `وحُسبت لمن أجاب عن ${share} منها على الأقل.`)
          : L("It was calculated only for people who answered all of them.", "وحُسبت لمن أجاب عنها كلها فقط."),
      );
    }
    if (joined && differences.length > 0) {
      const [a, b] = joined.roles;
      say(L(`A difference between the two people is ${a} minus ${b}: ${differences.map((d) => quote(d.name)).join(comma)}.`, `الفرق بين الشخصين هو درجة ${a} ناقص درجة ${b}: ${differences.map((d) => quote(d.name)).join(comma)}.`));
    }
    return blocks.length > before;
  };

  const analyses = (items: AnalysisItem[]) => {
    const tests = new Map<string, { name: string; sources: string; parts: string[]; why: string[] }>();
    for (const { result, why } of items) {
      const key = `${testKey(result) ?? result.analysis}|${testName(result, locale)}`;
      const cited = (sourcesOf(result) ?? []).map((id) => inText(SOURCES[id])).join("; ");
      const one = tests.get(key) ?? { name: testName(result, locale) ?? buildReport(result, locale).title.split(": ")[0], sources: cited, parts: [], why: [] };
      // A row of these is a published study, and k is the usual letter for their number.
      const letter = result.tables.some((t) => t.id === "meta_model") ? "k" : "n";
      const n = result.rowsUsed <= 0 ? "" : countRange(result) ? `${letter} = ${peopleOf(result, locale)}` : ltr(`${letter} = ${peopleOf(result, locale)}`);
      const what = `${about(result, locale)}${apartName(result)}`.trim();
      const part = [what, n && (what ? `(${n})` : n)].filter(Boolean).join(" ");
      if (part && !one.parts.includes(part)) one.parts.push(part);
      if (why?.trim() && !one.why.includes(why.trim())) one.why.push(why.trim());
      tests.set(key, one);
    }
    let n = 0;
    for (const { name, sources, parts, why } of tests.values()) {
      const reason = why.length > 0 ? ` ${L("Reason:", "السبب:")} ${why.join(L("; ", "؛ "))}${/[.!؟?]$/.test(why.at(-1)!) ? "" : "."}` : "";
      say(`${++n}. ${name}${sources && ` ${ltr(`(${sources})`)}`}${parts.length > 0 ? `: ${parts.join(L("; ", "؛ "))}` : ""}.${reason}`);
    }
  };

  heading(2, L("The people", "أفراد الدراسة"));
  say(L("[Who the people are, how they were chosen, and when and where they answered]", "[من هم أفراد الدراسة، وكيف جرى اختيارهم، ومتى وأين أجابوا]"));
  works.forEach((w, i) => {
    if (works.length > 1) heading(3, L(`Part ${i + 1} of the analyses`, `الجزء ${i + 1} من التحليلات`));
    people(w);
  });
  const at = blocks.length;
  heading(2, L("Preparation of the answers", "تجهيز الإجابات"));
  const prepared = works.map((w, i) => {
    const from = blocks.length;
    const any = answers(w);
    if (any && works.length > 1) blocks.splice(from, 0, { type: "heading", level: 3, text: L(`Part ${i + 1} of the analyses`, `الجزء ${i + 1} من التحليلات`) });
    return any;
  });
  if (!prepared.includes(true)) blocks.length = at;

  heading(2, L("The analyses, in the order they were done", "التحليلات بترتيب إجرائها"));
  works.forEach((w, i) => {
    if (works.length > 1) heading(3, L(`Part ${i + 1} of the analyses`, `الجزء ${i + 1} من التحليلات`));
    analyses(w.items);
  });
  if (typed.length > 0) {
    say(L("These numbers were taken from published studies, not from the answers of this study:", "الأرقام التالية مأخوذة من دراسات منشورة، وليست من إجابات هذه الدراسة:"));
    analyses(typed);
  }
  const results = chosen.map((i) => i.result);
  const holm = results.some((r) => r.tables.some((t) => t.columns.some((c) => c.key === "p_holm")));
  const gaps = results.some((r) => r.analysis !== "published" && r.analysis !== "trend_change" && !keepsEveryone(r) && hasGaps(r));
  if (gaps) say(L("Each analysis used the people who had answers in the columns that it needed, so the number of people can differ from one analysis to another.", "دخل في كل تحليل من لديه إجابات في الأعمدة التي يحتاجها، ولذلك قد يختلف عدد الأشخاص من تحليل إلى آخر."));
  say(
    L("The significance level is 0.05.", "مستوى الدلالة المعتمد هو \u200e0.05\u200e."),
    holm && L(`Where several tests answered one question together, the p-values were adjusted by Holm's method (${inText(SOURCES.holm)}).`, `وعندما أجابت عدة اختبارات معًا عن سؤال واحد، عُدلت قيم الدلالة بطريقة هولم ${ltr(`(${inText(SOURCES.holm)})`)}.`),
  );
  // Who repeats the study needs the number of the random samples, and where they began.
  const noted = (r: DataAnalysisResult, code: string) => r.notes.filter((n) => n.code === code).map((n) => n.detail.names[0] || n.detail.key)[0];
  for (const drawn of new Set(results.flatMap((r) => (noted(r, "boot_samples") && noted(r, "boot_seed") ? [`${noted(r, "boot_samples")}|${noted(r, "boot_seed")}`] : [])))) {
    const [samples, seed] = drawn.split("|");
    say(L(`The bootstrap intervals rest on ${samples} random samples with the seed ${seed}, so the same data give the same numbers every time.`, `تستند فترات الثقة بإعادة المعاينة (Bootstrap) إلى ${samples} عينة عشوائية ببداية ثابتة ${ltr(seed)}، ولذلك تعطي البيانات نفسها الأرقام نفسها في كل مرة.`));
  }
  // A setting that was changed belongs in the method, with the result it was changed for.
  for (const [asked, sentence] of [
    [(r: DataAnalysisResult) => intervalPercent(r) !== 95, (r: DataAnalysisResult) => L(`The confidence level of the intervals was ${intervalPercent(r)}%`, `كان مستوى فترات الثقة ${ltr(`${intervalPercent(r)}%`)}`)],
    [(r: DataAnalysisResult) => r.details?.corrected === true, () => L("The bootstrap intervals were corrected for bias (Efron, 1987)", `صُححت فترات الثقة بإعادة المعاينة من التحيز ${ltr("(Efron, 1987)")}`)],
    [(r: DataAnalysisResult) => r.details?.oneSided === true, () => L("The main tests were one-sided", "كانت الاختبارات الأساسية من طرف واحد")],
    [(r: DataAnalysisResult) => r.notes.some((n) => n.code === "means_filled"), () => L("Missing answers were replaced with the mean of their column", "استُبدلت الإجابات الناقصة بمتوسط عمودها")],
    [keepsEveryone, () => L("Everybody who answered at least one item of the model was kept, by full information maximum likelihood (Enders & Bandalos, 2001)", `بقي في الحساب كل من أجاب عن فقرة واحدة على الأقل من النموذج، بطريقة ${ltr("Full information maximum likelihood (Enders & Bandalos, 2001)")}`)],
    [testsGroups, (r: DataAnalysisResult) => {
      const many = arrowTests(r).length > 1;
      return L(`The relationships of the model were compared between the groups of “${r.group}”, with equal loadings, by the difference in chi-square${many ? " and with the correction of Holm" : ""} (Jöreskog, 1971)`, `قورنت علاقات النموذج بين مجموعات «${r.group}» مع تساوي التشبعات، باختبار الفرق في مربع كاي${many ? " وبتصحيح هولم" : ""} ${ltr("(Jöreskog, 1971)")}`);
    }],
    [(r: DataAnalysisResult) => r.details?.factorScheme === true, () => L("PLS-SEM used the factor weighting scheme", `استُخدم في ${ltr("PLS-SEM")} مخطط العوامل للأوزان ${ltr("(Factor weighting)")}`)],
  ] as const) {
    for (const said of new Set(results.filter(asked).map(sentence))) {
      const those = [...new Set(results.filter((r) => asked(r) && sentence(r) === said).map((r) => about(r, locale)).filter(Boolean))].join(L("; ", "؛ "));
      say(`${said}${those && ` (${those})`}.`);
    }
  }
  for (const matters of new Set(results.flatMap((r) => (r.matters != null ? [r.matters] : [])))) {
    const those = [...new Set(results.filter((r) => r.matters === matters).map((r) => about(r, locale)).filter(Boolean))].join(L("; ", "؛ "));
    say(L(`The smallest value set as important was ${fixed(matters, 2)}${those && ` (${those})`}.`, `أصغر قيمة اعتُبرت مهمة هي ${ltr(fixed(matters, 2))}${those && ` (${those})`}.`));
  }
  const versions = (of: (r: DataAnalysisResult) => string) => [...new Set(results.map(of).filter(Boolean))];
  const r = versions((x) => x.rVersion).map((v) => `${v} (R Core Team, ${R_YEARS[v] ?? L("[year]", "[السنة]")})`);
  if (r.length > 0) {
    say(L(`The calculations were done in R, version ${r.join(" and ")}, through Thesis Studio, version ${versions((x) => x.appVersion).join(" and ")}.`, `أُجريت الحسابات ببرنامج R إصدار ${r.map(ltr).join(" و")} من خلال برنامج Thesis Studio إصدار ${versions((x) => x.appVersion).map(ltr).join(" و")}.`));
  }
  return { locale, title: L("The method", "منهج الدراسة وإجراءاتها"), paragraphs: [], tables: [], footnotes: [], blocks };
}
