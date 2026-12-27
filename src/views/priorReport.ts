import { foundText, priorText } from "../i18n/priorStudies";
import type { AnalysisReport, ReportBlock } from "../types/dataAnalysis";
import { formatNumber, formatP } from "./analysisReport";
import type { Finding } from "./findings";
import type { OutputItem } from "./outputs";
import { studyDesignText } from "../i18n/studyDesign";
import { AGREEING, currentComparison, foundHere, judge, mineOf, sizeOf, type Compared, type PriorBoard, type PriorEntry, type PriorStudy, type Size, type Verdict } from "./priorStudies";

type Locale = "ar" | "en";

/** "Ahmed and Salem (2020)", as a sentence names a study. */
export function studyName(s: PriorStudy, locale: Locale): string {
  const name = s.name.trim().replace(/^دراسة\s+/, "") || priorText[locale].noName;
  return s.year.trim() ? `${name} (${s.year.trim()})` : name;
}

/** R's answer about the two sizes, in sentences. */
export function sizeSentences(c: Compared, size: Size, verdict: Verdict | null, locale: Locale): string[] {
  const t = priorText[locale];
  const range = ([value, low, high]: Compared["mine"]) => `${formatNumber("r", value)}, 95% CI [${formatNumber("r", low)}, ${formatNumber("r", high)}]`;
  const p = formatP(c.p);
  const test = `Q(1) = ${formatNumber("chi2", c.q)}, p ${/^[<>]/.test(p) ? p : `= ${p}`}`;
  const inside = locale === "ar" ? `\u200e${test}\u200e` : test;
  const differs = c.p < 0.05;
  return [
    t.sizes(size.kind === "r" ? "r" : "g", range(c.mine), range(c.theirs)),
    differs ? t.differ(inside) : t.same(inside),
    ...(!differs && (verdict === "only_here" || verdict === "only_there") ? [t.sameAlthough] : []),
    ...(size.kind === "d" ? [t.hedges] : []),
  ];
}

/** One sentence that says who agrees and who differs; null before any study is judged. */
export function agreementSentence(entries: { study: PriorStudy; verdict: Verdict | null }[], locale: Locale): string | null {
  const t = priorText[locale];
  const ar = locale === "ar";
  const join = (parts: string[], last: string) => (parts.length < 2 ? parts.join("") : ar ? parts.join(last) : `${parts.slice(0, -1).join(", ")}${last}${parts.at(-1)}`);
  const names = (test: (v: Verdict) => boolean) =>
    join(entries.filter((e) => e.verdict !== null && test(e.verdict)).map((e) => (ar ? `دراسة ${studyName(e.study, locale)}` : studyName(e.study, locale))), ar ? " و" : " and ");
  const [agree, partly, differ] = [names((v) => AGREEING.includes(v)), names((v) => v === "partly"), names((v) => v !== "partly" && !AGREEING.includes(v))];
  const parts = [
    agree && t.agreeWith(agree),
    partly && (agree ? t.partlyWith(partly) : t.firstPartly(partly)),
    differ && (agree || partly ? t.differWith(differ) : t.firstDiffer(differ)),
  ].filter(Boolean);
  if (parts.length === 0) return null;
  const neither = entries.some((e) => e.verdict === "neither") ? ` ${t.neitherNote}` : "";
  return `${join(parts, ar ? "، و" : ", and ")}.${neither}`;
}

export const clearText = (f: Finding, locale: Locale) =>
  f.withheld ? studyDesignText[locale].noEvidence : foundText(foundHere(f), f, locale);

/** The board as Word receives it. Questions whose result is gone or has to be checked first are left out. */
export function buildPrior(board: PriorBoard, items: OutputItem[], locale: Locale): AnalysisReport {
  const t = priorText[locale];
  const blocks: ReportBlock[] = [];
  const comma = locale === "ar" ? "، " : ", ";
  const line = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();
  for (const q of board.questions) {
    const mine = mineOf(q, items, locale);
    if (!mine || mine.changed || q.entries.length === 0) continue;
    const { item, finding } = mine;
    // The size may be as it is, but its interval is too narrow for rows that go together, so nothing is compared with it.
    const size = finding.withheld ? null : sizeOf(item, finding);
    const rows = q.entries.flatMap((entry: PriorEntry) => {
      const study = board.studies.find((s) => s.id === entry.studyId);
      return study ? [{ entry, study, verdict: judge(finding, entry.found) }] : [];
    });
    const [hasTool, hasNote] = [rows.some((r) => r.study.tool.trim()), rows.some((r) => r.entry.note.trim())];
    const columns = (study: string, sample: string, tool: string, found: string, verdict: string, note: string) => [study, sample, ...(hasTool ? [tool] : []), found, verdict, ...(hasNote ? [note] : [])];
    const h = t.headers;
    blocks.push({ type: "heading", level: 2, text: finding.label });
    blocks.push({ type: "text", text: `${t.yours}: ${clearText(finding, locale)} (${finding.stat}).` });
    blocks.push({
      type: "table",
      own: true,
      title: "",
      headers: columns(h.study, h.sample, h.tool, h.found, h.verdict, h.note),
      rows: [
        columns(t.thisStudy, t.peopleCount(String(item.result.rowsUsed)), "", clearText(finding, locale), "", ""),
        ...rows.map(({ entry, study, verdict }) =>
          columns(
            studyName(study, locale),
            [line(study.sample), study.people.trim() && t.peopleCount(study.people.trim())].filter(Boolean).join(comma),
            line(study.tool),
            entry.found && (verdict || finding.withheld) ? foundText(entry.found, finding, locale) : t.undecided,
            verdict ? t.verdicts[verdict] : "",
            line(entry.note),
          ),
        ),
      ],
    });
    const sentence = agreementSentence(rows, locale);
    if (sentence) blocks.push({ type: "text", text: sentence });
    for (const { entry, study, verdict } of rows) {
      const compared = currentComparison(size, entry, study);
      if (compared && size) blocks.push({ type: "text", text: `${t.sizesOf(studyName(study, locale))} ${sizeSentences(compared, size, verdict, locale).join(" ")}` });
    }
    blocks.push({ type: "text", text: t.reason });
  }
  return { locale, title: t.sheet, paragraphs: [], tables: [], footnotes: [], blocks };
}
