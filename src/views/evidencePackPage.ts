import { codebookText } from "../i18n/codebook";
import { evidencePackText } from "../i18n/evidencePack";
import { directionOn } from "../i18n/direction";
import type { DataAnalysisResult, ReportTable } from "../types/dataAnalysis";
import type { PackFacts, PackedResult } from "./evidencePack";
import { peopleOf } from "./findings";

type Locale = "ar" | "en";

const plain = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const DIR = { en: "ltr", ar: "rtl" } as const;
/** A name or a text of the study inside the words of the page keeps its own direction. */
const nameIn = (locale: Locale) => (text: string) => `<bdi dir="${directionOn(DIR[locale], text)}">${plain(text)}</bdi>`;
/** A sentence of the app with names in it reads as the page does, whatever its first letter is. */
const sentenceIn = (locale: Locale) => (text: string) => `<bdi dir="${DIR[locale]}">${plain(text)}</bdi>`;
/** What never stands on two lines, however narrow the page is: "p = .001", "95% CI", and an interval. */
const glued = (part: string) => part.replace(/ (?=[=<>≤≥] )|(?<= [=<>≤≥]) |(?<=%) |(?<=\[\S+,) /g, "\u00a0");
/** A line ends between the parts of a statistic and not inside one. A comma inside brackets ends no part. */
const statisticIn = (locale: Locale) => (text: string) =>
  `<bdi dir="${directionOn(DIR[locale], text)}">${text.split(/(?<=[,،]) (?![^([]*[)\]])/).map((part) => `<span class="part">${plain(glued(part))}</span>`).join(" ")}</bdi>`;
/** Words of the page. A command between quotation marks and the name of a file are read from left to right. */
const words = (text: string) =>
  plain(text)
    .split(/“([^”]*)”/)
    .map((part, i) => (i % 2 ? `<code>${part}</code>` : part.replace(/[\w-]+(?:\.[\w-]+)*\.(?:txt|csv|json|html|R)\b/g, "<code>$&</code>")))
    .join("");
const p = (text: string) => `<p>${words(text)}</p>`;
const list = (items: string[]) => (items.length > 0 ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const link = (to: string, text: string) => `<a href="${to}">${plain(text)}</a>`;

const table = (heads: string[], rows: string[][], numbers = false) =>
  `<div class="wide"><table${numbers ? ' class="numbers"' : ""}><thead><tr>${heads.map((h) => `<th scope="col">${plain(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => (i === 0 ? `<th scope="row">${c}</th>` : `<td>${c}</td>`)).join("")}</tr>`)
    .join("")}</tbody></table></div>`;

const resultTable = (t: ReportTable, locale: Locale) => `<h4>${sentenceIn(locale)(t.title)}</h4>${table(t.headers, t.rows.map((r) => r.map(nameIn(locale))), true)}`;

/** Follows the light or dark look of the reader's own system, and prints on white paper. */
const STYLE = `:root{color-scheme:light dark}
body{font:1rem/1.7 system-ui,"Segoe UI",Tahoma,sans-serif;max-width:62rem;margin:0 auto;padding:1.5rem}
h1,h2,h3,h4{line-height:1.4}
h2{margin-top:2.5rem;border-bottom:1px solid;padding-bottom:.25rem}
h4{margin:1.25rem 0 .5rem}
.wide{overflow-x:auto}
table{border-collapse:collapse;width:100%}
th,td{border:1px solid GrayText;padding:.4rem .6rem;text-align:start;vertical-align:top;font-weight:400}
thead th,h4{font-weight:600}
.part{white-space:nowrap}
@media (max-width:40rem){.part{white-space:normal}th,td{padding:.4rem .3rem}}
.numbers td{font-variant-numeric:tabular-nums}
.note{border:1px solid;border-inline-start-width:.4rem;padding:.25rem 1rem}
code{direction:ltr;unicode-bidi:isolate;font:.92em ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
summary{cursor:pointer}
@media print{details>*{display:block}.wide{overflow:visible}}`;

const unique = (texts: string[]) => [...new Set(texts)];

/** The page to start from: what the pack holds, how to check it, and what it does not hold. */
export function packPage({ answers, results, hypotheses, changes, codebooks, methods, assistant, plans, left }: PackFacts, locale: Locale): string {
  const { page: t, why } = evidencePackText[locale];
  const [own, said] = [nameIn(locale), sentenceIn(locale)];
  const comma = locale === "ar" ? "، " : ", ";
  const name = ({ n }: PackedResult | { n: string }) => `${t.result} ${Number(n)}`;
  const versions = unique(results.map(({ item: { result } }) => t.versions(result.appVersion, `R ${result.rVersion}`)));
  const checkedWith = unique(results.flatMap(({ code }) => ("code" in code ? [`R ${code.code.result.rVersion}`] : []))).join(comma);
  const seeds = unique(results.flatMap((r) => r.seeds));
  const hashes = unique(results.map((r) => r.item.result.fileSha256).filter(Boolean));

  const found = (f: PackFacts["hypotheses"][number]["found"][number]) => [`${link(`#r${f.n}`, name(f))}${f.about ? `: ${said(f.about)}` : ""}`, ...(f.numbers.length > 0 ? [f.numbers.map(statisticIn(locale)).join(comma)] : [])].join("<br>");
  const files = (r: PackedResult) => [link(`results/${r.n}/tables.csv`, t.tables), ...("code" in r.code ? [link(`results/${r.n}/code.R`, t.code)] : []), link(`results/${r.n}/settings.json`, t.settings)].join(comma);
  const people = (r: DataAnalysisResult) => unique((r.joined?.sources.map((s) => s.result) ?? [r]).map((x) => t.of(peopleOf(x, locale), x.rowsTotal))).join(comma);
  const numbers = ({ code }: PackedResult) => plain("code" in code ? t.allSame(code.code.numbers) : t.noCode);

  const hasPlans = plans.list.length > 0 || plans.old || plans.unread + plans.lost > 0;
  /** Which columns say something else than in the version before, and what. */
  const different = ({ different: all }: PackFacts["codebooks"][number]) =>
    list(all.map((d) => `${own(d.name)}: ${plain(d.what.map((w) => codebookText[locale].different[w]).join(comma))}`));
  const linked = (folders: string[]) => folders.map((n) => link(`#r${n}`, name({ n }))).join(comma);
  const planned = ({ plan }: PackedResult) => (plan ? `${plain(plan.state)}${plan.plan === null ? "" : ` (${link(`#p${plan.plan}`, t.planN(plan.plan))})`}` : "");
  const parts = [
    `<h1>${plain(t.title)}</h1>`,
    p(t.lead),
    `<p class="note">${plain(answers ? t.kindAnswers : t.kindBare)}</p>`,
    `<h2>${plain(t.check)}</h2>`,
    list([t.checkFiles, ...(checkedWith ? (answers ? [t.checkRun, t.needAnswers(checkedWith)] : [t.needBare, t.needAnswers(checkedWith)]) : [])].map(words)),
    `<h2>${plain(t.hypotheses)}</h2>`,
    hypotheses.length === 0
      ? p(t.noHypotheses)
      : table(
          [t.hypothesis, t.decision, t.restsOn],
          hypotheses.map((h) => [`<strong>${plain(h.name)}</strong><br>${own(h.text)}${h.note ? `<br><em>${plain(h.note)}</em>` : ""}`, plain(h.decision), h.found.length > 0 ? h.found.map(found).join("<br>") : plain(t.noResult)]),
        ),
    ...(hasPlans
      ? [
          `<h2>${plain(t.plans)}</h2>`,
          plans.list.length > 0 ? p(t.plansLead) + p(t.plansTime) : "",
          plans.old ? p(t.planOld) : "",
          plans.unread > 0 ? p(t.planUnread(plans.unread)) : "",
          plans.lost > 0 ? p(t.planLost(plans.lost)) : "",
          ...plans.list.map((x, i) =>
            [
              `<section id="p${i + 1}"><h3>${plain(t.planN(i + 1))}: ${said(t.approved(x.when))}</h3>`,
              x.isSame ? "" : `<p class="note"><strong>${plain(t.planChanged)}</strong></p>`,
              `<p>${said(x.who)} ${said(x.seen)}</p>`,
              table(
                [t.planned, t.hypothesis, t.came],
                x.analyses.map((a) => [said(a.what), a.hypotheses ? own(a.hypotheses) : "", a.found.length > 0 ? a.found.map((f) => `${link(`#r${f.n}`, name(f))}${f.state && `: ${plain(f.state)}`}`).join("<br>") : plain(t.noCame)]),
              ),
              `<p>${plain(t.print)} <code>${plain(x.fingerprint)}</code></p>`,
              x.file ? `<p>${plain(t.exact)} ${link(x.file, x.file)}</p>` : p(t.noExact),
              "</section>",
            ].join(""),
          ),
        ]
      : []),
    ...(methods
      ? [
          `<h2>${plain(t.methods)}</h2>`,
          p(methods.list.length > 0 ? t.methodsLead : t.methodsNone),
          methods.list.length > 0
            ? table(
                [t.method, t.came],
                methods.list.map((m) => [plain(m.name), [`${plain(m.came)}${m.results.length > 0 ? `: ${linked(m.results)}` : ""}`, ...(m.others.length > 0 ? [`${plain(t.methodState.other)}: ${linked(m.others)}`] : []), ...(m.notNeeded ? [`<em>${plain(t.notNeeded)}</em>`] : [])].join("<br>")]),
              )
            : "",
          methods.unnamed.length > 0 ? `<p>${plain(t.unnamed)} ${linked(methods.unnamed)}</p>` : "",
          methods.unread.length > 0 ? `<p>${plain(t.unread)} ${linked(methods.unread)}</p>` : "",
        ]
      : []),
    changes.length > 0 ? `<h2>${plain(t.changes)}</h2>${list(changes.map((c) => `${own(c.day)}: ${c.sentences.map(said).join(" ")}`))}` : "",
    `<h2>${plain(t.assistant)}</h2>`,
    ...(assistant.plans.length + assistant.drafts.length + assistant.earlier > 0
      ? [
          p(t.assistantLead),
          assistant.plans.length + assistant.drafts.length > 0
            ? table(
                [t.assistantPart, t.assistantDid],
                [...assistant.plans.map((x) => [link(`#p${x.number}`, t.planN(x.number)), said(x.said)]), ...assistant.drafts.map((x) => [linked([x.result]), said(x.said)])],
              )
            : "",
          assistant.earlier > 0 ? p(t.assistantEarlier(assistant.earlier)) : "",
        ]
      : assistant.unknown
        ? []
        : [p(t.assistantNone)]),
    assistant.unknown ? p(t.assistantUnknown) : "",
    p(t.assistantLimit),
    codebooks.length > 0
      ? `<h2>${plain(t.codebook)}</h2>${p(t.codebookLead)}${codebooks.length > 1 ? p(t.codebookSeveral) : ""}${list(codebooks.map((b) => `${link(b.file, b.version)}: ${b.results.map((n) => link(`#r${n}`, name({ n }))).join(comma)}${different(b)}`))}`
      : "",
    `<h2>${plain(t.results)}</h2>`,
    table(
      [t.result, t.about, t.people, t.numbers, ...(hasPlans ? [t.besidePlan] : []), t.files],
      results.map((r) => [link(`#r${r.n}`, String(Number(r.n))), said(r.title), plain(people(r.item.result)), numbers(r), ...(hasPlans ? [planned(r)] : []), files(r)]),
    ),
    ...results.map((r) =>
      [
        `<section id="r${r.n}"><h3>${plain(name(r))}: ${said(r.title)}</h3>`,
        "why" in r.code ? p(`${t.noCode}. ${why[r.code.why]}`) : "",
        r.plan && r.plan.differences.length > 0 ? `<p><strong>${plain(t.besidePlan)}</strong>: ${plain(r.plan.state)}</p>${list(r.plan.differences.map(said))}` : "",
        r.instead.length > 0 ? p(t.insteadOf(r.instead.join(comma))) : "",
        r.codebook && codebooks.every((b) => b.version !== r.codebook) ? p(t.codebookOnly(r.codebook)) : r.codebookThen && r.codebook && r.codebookThen !== r.codebook ? p(t.codebookOther(r.codebookThen, r.codebook)) : "",
        r.cautions.length > 0 ? `<p><strong>${plain(t.cautions)}</strong></p>${list(r.cautions.map(said))}` : "",
        r.report.tables.length > 0 ? `<details><summary>${plain(t.tablesOf(r.report.tables.length))}</summary>${r.report.tables.map((x) => resultTable(x, locale)).join("")}</details>` : "",
        "</section>",
      ].join(""),
    ),
    `<h2>${plain(t.how)}</h2>`,
    ...versions.map(p),
    seeds.length > 0 ? p(t.seeds(seeds.join(comma))) : "",
    hashes.length > 0 ? `<p>${plain(t.data)}</p>${list(hashes.map((h) => `<code>${plain(h)}</code>`))}` : "",
    `<h2>${plain(t.left)}</h2>`,
    list(left.map(said)),
    `<h2>${plain(t.all)}</h2>`,
    list([t.fileIndex, t.fileStudy, t.fileTables, ...(checkedWith ? [t.fileCode] : []), t.fileSettings, ...(answers ? [t.fileData] : []), ...(plans.list.some((x) => x.file) ? [t.filePlans] : []), ...(codebooks.length > 0 ? [t.fileCodebook] : [])].map(words)),
  ];
  return `<!doctype html>
<html lang="${locale}" dir="${DIR[locale]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${plain(t.title)}</title>
<style>
${STYLE}
</style>
</head>
<body>
${parts.filter(Boolean).join("\n")}
</body>
</html>
`;
}
