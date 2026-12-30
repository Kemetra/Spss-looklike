import { isModeratedMediation } from "./moderatedMediation";
import type { AnalysisReport, Bars, DataAnalysisResult, ReportBlock } from "../types/dataAnalysis";
import { buildReport, fixed } from "./analysisReport";
import { apartName, peopleOfStudy } from "./apartReport";
import { limitsOf } from "./chapterCautions";
import { cell, find, findingsOf } from "./findings";
import type { AnalysisItem } from "./outputs";
import { scaleOf } from "./scaleName";
import { hasImpossibleSolution } from "./semReport";
import { placeColumns } from "./studyDesign";
import { inOneRow } from "./testsReport";
import { documentText } from "../i18n/chapter";
import { NOT_BESIDE, type Beside } from "./chapterPlan";

type Locale = "ar" | "en";

/** More sentences or bars than this stop being short. */
const MOST = 6;
const USUAL_ALPHA = 0.7;

/** Of a model that ended at an impossible solution. */
export const NOTHING_FROM_IT = {
  en: "This result cannot answer the question yet. The calculation ended at numbers that cannot be right together, so nothing is said here from it.",
  ar: "لا تستطيع هذه النتيجة أن تجيب عن السؤال بعد. فالحساب انتهى إلى أرقام لا يمكن أن تكون صحيحة معًا، لذلك لا يُقال هنا شيء منها.",
};

/** One result for someone who has never studied statistics. */
export interface Plain {
  ask: string;
  bars: Bars | null;
  say: string[];
  /** Whether the data answer clearly; null when the result has no test. */
  clear: boolean | null;
  /** `say` only tells that nothing short can be said. */
  silent: boolean;
}

/** Whether the items of an axis go together as far as is usually asked. */
function agreement(result: DataAnalysisResult) {
  const table = result.analysis === "reliability" ? find(result, "reliability") : undefined;
  const alpha = cell(table, 0, "alpha");
  return alpha === null ? null : { axis: scaleOf(result)?.name ?? null, items: cell(table, 0, "items"), enough: alpha >= USUAL_ALPHA };
}

/** No symbols, no p-values and no causes. What cannot be said plainly without losing its meaning says so. */
export function explain(result: DataAnalysisResult, locale: Locale): Plain {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const ltr = (s: string) => (ar ? `\u200e${s}\u200e` : s);
  const comma = L(", ", "، ");
  const { analysis, outcome } = result;
  const number = (v: number) => fixed(v, 2).replace(/\.?0+$/, "") || "0";
  const all = findingsOf(result, locale);
  /** What is evidence. The rest only gives the question its words. */
  const sound = all.filter((f) => !f.withheld);
  const main = (sound.some((f) => f.main) ? sound : all).filter((f) => f.main);
  const judged = main.some((f) => f.withheld) ? sound : main;
  const clear = judged.length > 0 ? judged.some((f) => f.clear) : null;
  const say: string[] = [];
  let silent = false;
  let bars: Bars | null = null;

  const topOf = (names: string[]) => {
    const tops = new Set(names.map((n) => result.preparation.scores.find((s) => s.name === n)?.max));
    const [top] = tops;
    return tops.size === 1 && top !== undefined ? top : null;
  };
  /** Lengths start at zero, so they are drawn only where zero is the bottom. */
  const draw = (caption: string, rows: { name: string; value: number | null }[], top: number | null, unit = "") => {
    if (rows.length < 1 || rows.length > 10 || rows.some((r) => r.value === null || r.value < 0)) return;
    const values = rows.map((r) => r.value!);
    const max = top ?? Math.max(...values) * 1.1;
    if (max > 0) bars = { caption, max, bars: rows.map((r) => ({ name: r.name, value: r.value!, text: `${number(r.value!)}${unit}` })) };
  };
  const chance = L("Such a result would be rare if only chance were at work.", "ونتيجة كهذه نادرة لو كان الأمر مجرد مصادفة.");
  const unclear = L("The answers do not show this clearly. That does not mean that there is nothing there.", "الإجابات لا تُظهر ذلك بوضوح. وهذا لا يعني أنه غير موجود.");
  const together = L("Going together does not mean that one of them causes the other.", "ووجود علاقة لا يعني أن أحدهما سبب للآخر.");

  let ask = buildReport(result, locale).title;

  /** The rows that have a name of their own; a last row for everyone has none. */
  const named = (t: ReturnType<typeof find>, column: string) => (t?.rows ?? []).flatMap((r, i) => (r.label.names.length > 0 ? [{ name: r.label.names.join(" - "), value: cell(t, i, column) }] : []));
  /** Whole numbers are enough for "of every 100 people". */
  const whole = (rows: { name: string; value: number | null }[]) => rows.map((r) => ({ ...r, value: r.value === null ? null : Number(fixed(r.value, 0)) }));

  const compared = (table: string, column: string, what: string, first: string) => {
    const t = find(result, table);
    const rows = named(t, column);
    const top = topOf(outcome ? [outcome] : rows.map((r) => r.name));
    draw(L(`${what} ${first}${top !== null ? `, out of ${top}` : ""}`, `${what} ${first}${top !== null ? ` من ${ltr(String(top))}` : ""}`), rows, top);
    const known = rows.filter((r): r is { name: string; value: number } => r.value !== null).sort((a, b) => b.value - a.value);
    if (known.length < 2) return;
    const [high, low] = [known[0], known.at(-1)!];
    /** Everyone who has this value: two groups can share the highest or the lowest one. */
    const sharing = (value: number) => known.filter((r) => number(r.value) === number(value)).map((r) => quote(r.name)).join(L(" and ", " و"));
    if (clear) {
      say.push(L("There is a clear difference.", "يوجد فرق واضح."), chance);
      // Two middle values can be equal although the people differ.
      if (number(high.value) !== number(low.value)) say.push(L(`Highest: ${sharing(high.value)} (${number(high.value)}). Lowest: ${sharing(low.value)} (${number(low.value)}).`, `الأعلى: ${sharing(high.value)} (${number(high.value)}). والأقل: ${sharing(low.value)} (${number(low.value)}).`));
      if (known.length > 2) say.push(L("This does not mean that each of them differs from every other.", "وهذا لا يعني أن كل واحد منها يختلف عن كل الباقين."));
    } else say.push(unclear);
  };
  const [average, middle] = [L("The average", "متوسط"), L("The middle answer", "الإجابة الوسطى في")];

  if (analysis === "compare_groups" && outcome) {
    ask = L(`Does ${quote(outcome)} differ between the groups of ${quote(result.group ?? "")}?`, `هل يختلف ${quote(outcome)} بين مجموعات ${quote(result.group ?? "")}؟`);
    if (find(result, "group_stats")) {
      // The score of an axis is already called a mean.
      const isMean = /^(mean|average|متوسط)\s/i.test(outcome);
      compared("group_stats", "mean", isMean ? L("By group:", "حسب المجموعة:") : average, isMean ? quote(outcome) : L(`of ${quote(outcome)}`, quote(outcome)));
    } else compared("group_ranks", "median", middle, L(`about ${quote(outcome)}`, quote(outcome)));
  } else if (analysis === "repeated") {
    const id = find(result, "repeated_stats") ? "repeated_stats" : "repeated_medians";
    const names = find(result, id)?.rows.map((r) => quote(r.label.names.join(" - "))) ?? [];
    const [en, own] = inOneRow(result);
    ask = L(`Do the answers of ${en} differ between ${names.join(comma)}?`, `هل تختلف درجات ${own} بين ${names.join(comma)}؟`);
    compared(id, id === "repeated_stats" ? "mean" : "median", id === "repeated_stats" ? average : middle, L(`of ${en} in each`, `كل منها ل${own}`));
  } else if (analysis === "correlation") {
    const names = [...new Set(main.flatMap((f) => f.names))].map(quote);
    ask = names.length === 2 ? L(`Do ${names[0]} and ${names[1]} go together?`, `هل يرتبط ${names[0]} بـ${names[1]}؟`) : L(`Which of these go together: ${names.join(comma)}?`, `أي من هذه يرتبط بعضه ببعض: ${names.join(comma)}؟`);
    const found = main.filter((f) => f.clear);
    // One sentence for all that go with the same axis in the same way.
    const kinds = new Map<string, { first: string; up: boolean; others: string[] }>();
    for (const f of found) {
      const [a, b] = f.names.map(quote);
      const kind = `${f.sign < 0 ? "-" : "+"}${a}`;
      if (!kinds.has(kind)) kinds.set(kind, { first: a, up: f.sign >= 0, others: [] });
      kinds.get(kind)!.others.push(b);
    }
    const told = [...kinds.values()].slice(0, MOST);
    for (const { first, up, others } of told) {
      const all = others.length > 1 ? `${others.slice(0, -1).join(comma)}${L(" and ", " و")}${others.at(-1)}` : others[0];
      say.push(up ? L(`People who are higher in ${first} tend to be higher in ${all} too.`, `الأعلى في ${first} يميل إلى أن يكون أعلى في ${all} أيضًا.`) : L(`People who are higher in ${first} tend to be lower in ${all}.`, `الأعلى في ${first} يميل إلى أن يكون أقل في ${all}.`));
    }
    const left = found.length - told.reduce((n, k) => n + k.others.length, 0);
    if (left > 0) say.push(L(`Other pairs that go together: ${left}.`, `أزواج أخرى ترتبط ببعضها: ${left}.`));
    if (found.length === 0) say.push(unclear);
    else {
      if (main.length > found.length) say.push(L(`Pairs where the answers show nothing clear: ${main.length - found.length}.`, `أزواج لا تُظهر الإجابات فيها شيئًا واضحًا: ${main.length - found.length}.`));
      say.push(together);
    }
  } else if (analysis === "association" && find(result, "crosstab") && !find(result, "mcnemar")) {
    ask = L(`Do ${quote(outcome ?? "")} and ${quote(result.group ?? "")} go together?`, `هل يرتبط ${quote(outcome ?? "")} بـ${quote(result.group ?? "")}؟`);
    const t = find(result, "crosstab")!;
    const shares = t.columns.filter((c) => c.key.startsWith("percent|"));
    if (shares.length === 2) {
      draw(L(`${quote(shares[0].names[0])}: how many of every 100 people`, `${quote(shares[0].names[0])}: كم شخصًا من كل 100`), whole(named(t, shares[0].key)), 100);
    }
    say.push(...(clear ? [L("The answers are divided differently from one group to another.", "تتوزع الإجابات بشكل مختلف من مجموعة إلى أخرى."), chance, together] : [unclear]));
  } else if (analysis === "regression") {
    const factors = (sound.length > 0 ? sound : all).filter((f) => !f.main);
    const names = factors.map((f) => quote(f.names[0])).join(comma);
    ask = L(`What goes together with ${quote(outcome ?? "")}?`, `ما الذي يرتبط بـ${quote(outcome ?? "")}؟`);
    const share = cell(find(result, "model"), 0, "r2");
    if (share !== null) {
      draw(L(`How much of the differences between people in ${quote(outcome ?? "")} goes with ${names} together, out of 100`, `كم من الاختلاف بين الناس في ${quote(outcome ?? "")} يرتبط بـ${names} معًا، من 100`), [{ name: L("These together", "هذه معًا"), value: Number(fixed(100 * share, 0)) }, { name: L("Other things", "أشياء أخرى"), value: 100 - Number(fixed(100 * share, 0)) }], 100);
    }
    const found = factors.filter((f) => f.clear);
    for (const f of found.slice(0, MOST)) {
      const name = quote(f.names[0]);
      // "V1=2": one group of a column, beside the group that all are compared with.
      if (f.key.includes("=")) {
        say.push(f.sign < 0 ? L(`The group ${name} tends to be lower than the group it is compared with.`, `المجموعة ${name} تميل إلى أن تكون أقل من المجموعة التي تُقارن بها.`) : L(`The group ${name} tends to be higher than the group it is compared with.`, `المجموعة ${name} تميل إلى أن تكون أعلى من المجموعة التي تُقارن بها.`));
        continue;
      }
      say.push(
        factors.length > 1
          ? f.sign < 0 ? L(`Among people alike in the others, those higher in ${name} tend to be lower in ${quote(outcome ?? "")}.`, `بين المتشابهين في الباقي، الأعلى في ${name} يميل إلى أن يكون أقل في ${quote(outcome ?? "")}.`) : L(`Among people alike in the others, those higher in ${name} tend to be higher in ${quote(outcome ?? "")}.`, `بين المتشابهين في الباقي، الأعلى في ${name} يميل إلى أن يكون أعلى في ${quote(outcome ?? "")}.`)
          : f.sign < 0 ? L(`Those higher in ${name} tend to be lower in ${quote(outcome ?? "")}.`, `الأعلى في ${name} يميل إلى أن يكون أقل في ${quote(outcome ?? "")}.`) : L(`Those higher in ${name} tend to be higher in ${quote(outcome ?? "")}.`, `الأعلى في ${name} يميل إلى أن يكون أعلى في ${quote(outcome ?? "")}.`),
      );
    }
    const rest = factors.filter((f) => !f.clear);
    if (rest.length > 0) say.push(L(`The answers show nothing clear for: ${rest.map((f) => quote(f.names[0])).join(comma)}.`, `لا تُظهر الإجابات شيئًا واضحًا عن: ${rest.map((f) => quote(f.names[0])).join(comma)}.`));
    if (found.length > 0) say.push(together);
  } else if (analysis === "reliability") {
    const agree = agreement(result);
    ask = agree?.axis ? L(`Do the items of ${quote(agree.axis)} agree with one another?`, `هل تتفق فقرات ${quote(agree.axis)} مع بعضها؟`) : L("Do the items of the questionnaire agree with one another?", "هل تتفق فقرات الاستبيان مع بعضها؟");
    if (agree) {
      say.push(
        agree.enough
          ? L(`Yes, as far as is usually asked. People who score high on one of the ${agree.items} items tend to score high on the others.`, `نعم، بالقدر المطلوب عادة. فمن يرتفع في إحدى الفقرات، وعددها ${agree.items}، يميل إلى الارتفاع في باقيها.`)
          : L(`Less than is usually asked. The average of these ${agree.items} items is therefore less dependable.`, `أقل من القدر المطلوب عادة. ولذلك فمتوسط هذه الفقرات، وعددها ${agree.items}، أقل دقة.`),
      );
    }
  } else if (analysis === "descriptives" || analysis === "item_table") {
    ask = analysis === "item_table" ? L("How did people answer the items?", "كيف أجاب الناس عن الفقرات؟") : L("What do the answers look like?", "كيف تبدو الإجابات؟");
    const t = find(result, analysis === "item_table" ? "item_scores" : "descriptives");
    const rows = named(t, "mean").filter((r): r is { name: string; value: number } => r.value !== null);
    const tops = new Set(result.preparation.scores.map((s) => s.max));
    const top = analysis === "item_table" ? (tops.size === 1 ? [...tops][0] : null) : topOf(rows.map((r) => r.name));
    const sorted = [...rows].sort((a, b) => b.value - a.value);
    if (top !== null) draw(L(`The average answer, out of ${top}`, `متوسط الإجابات من ${ltr(String(top))}`), sorted.slice(0, 10), top);
    if (sorted.length > 1 && top !== null) say.push(L(`The highest average is ${quote(sorted[0].name)}, and the lowest is ${quote(sorted.at(-1)!.name)}.`, `أعلى متوسط ${quote(sorted[0].name)}، وأقل متوسط ${quote(sorted.at(-1)!.name)}.`));
    else for (const r of rows.slice(0, MOST)) say.push(L(`The average of ${quote(r.name)} is ${number(r.value)}${top !== null ? ` out of ${top}` : ""}.`, `متوسط ${quote(r.name)} هو ${number(r.value)}${top !== null ? ` من ${ltr(String(top))}` : ""}.`));
    const counts = result.tables.find((x) => x.id === "frequencies" && x.rows.filter((r) => r.label.names.length > 0).length > 1 && x.rows.length <= 10);
    if (counts && !bars) draw(L(`${quote(counts.subject?.names[0] ?? "")}: how many of every 100 people`, `${quote(counts.subject?.names[0] ?? "")}: كم شخصًا من كل 100`), whole(named(counts, "valid_percent")), 100);
    say.push(L("These describe the people who answered.", "وهذا وصف لمن أجابوا."));
  } else if (analysis === "raters" && clear !== null) {
    const names = [...new Set(main.flatMap((f) => f.names))].map(quote).join(comma);
    ask = names ? L(`Do ${names} agree?`, `هل يتفق ${names}؟`) : ask;
    say.push(...(clear && main[0].sign >= 0 ? [L("They agree more often than chance alone would give.", "يتفقون أكثر مما تعطيه المصادفة وحدها."), L("That alone does not mean that they agree well.", "وهذا وحده لا يعني أن اتفاقهم كبير.")] : [unclear]));
  } else if (isModeratedMediation(result) && main.length > 0) {
    const by = quote(result.model?.moderator ?? "");
    const [from, to] = [quote(main[0].names[0]), quote(outcome ?? "")];
    ask = L(`Does the way from ${from} to ${to} change with ${by}?`, `هل يتغير المسار من ${from} إلى ${to} حسب ${by}؟`);
    for (const f of main.slice(0, MOST)) {
      const way = quote(f.names[1]);
      say.push(f.clear ? L(`The way through ${way} changes with ${by}.`, `المسار من خلال ${way} يتغير حسب ${by}.`) : L(`The answers show no clear change in the way through ${way}.`, `لا تُظهر الإجابات تغيرًا واضحًا في المسار من خلال ${way}.`));
    }
    say.push(together);
  } else if (analysis === "mediation" && main.length > 0) {
    const and = L(" and ", " و");
    const between = [...new Set(main.flatMap((f) => f.names.slice(1, -1)))].map(quote);
    const [from, to] = [quote(main[0].names[0]), quote(main[0].names.at(-1)!)];
    ask = L(`Is ${from} related to ${to} through ${between.join(and)}?`, `هل يرتبط ${from} بـ${to} من خلال ${between.join(and)}؟`);
    const found = main.filter((f) => f.clear);
    for (const f of found.slice(0, MOST)) {
      const way = f.names.slice(1, -1).map(quote).join(L(" and then ", " ثم "));
      say.push(L(`${from} is related to ${to} through ${way}.`, `يرتبط ${from} بـ${to} من خلال ${way}.`));
    }
    if (found.length > MOST) say.push(L(`Other ways between them: ${found.length - MOST}.`, `طرق أخرى بينهما: ${found.length - MOST}.`));
    if (found.length === 0) say.push(unclear);
    else {
      if (main.length > found.length) say.push(L(`Ways where the answers show nothing clear: ${main.length - found.length}.`, `طرق لا تُظهر الإجابات فيها شيئًا واضحًا: ${main.length - found.length}.`));
      say.push(together);
    }
  } else if (main.length > 0 && analysis !== "profiles") {
    const { focal, moderator } = result.model ?? {};
    if (analysis === "moderation" && focal && moderator) ask = L(`Does the relationship of ${quote(focal)} with ${quote(outcome ?? "")} change with ${quote(moderator)}?`, `هل تتغير علاقة ${quote(focal)} بـ${quote(outcome ?? "")} حسب ${quote(moderator)}؟`);
    if (analysis === "logistic") ask = L(`What goes together with ${quote(outcome ?? "")}?`, `ما الذي يرتبط بـ${quote(outcome ?? "")}؟`);
    if (analysis === "factorial") {
      const by = [result.group, result.second].filter((g): g is string => Boolean(g)).map(quote).join(L(" and ", " و"));
      ask = L(`Does ${quote(outcome ?? "")} differ by ${by}?`, `هل يختلف ${quote(outcome ?? "")} حسب ${by}؟`);
    }
    // The title names as many axes as it has room for.
    if ((analysis === "pls" || analysis === "sem") && ask.includes(": ")) ask = L(`How do these go together: ${ask.split(": ").slice(1).join(": ")}?`, `كيف ترتبط هذه ببعضها: ${ask.split(": ").slice(1).join(": ")}؟`);
    for (const f of main.slice(0, MOST)) {
      const [a, b] = f.names.map(quote);
      if (f.clear && f.names.length === 2 && f.directions?.[1] === L("They go up together", "علاقة طردية")) {
        say.push(f.sign < 0 ? L(`Those higher in ${a} tend to be lower in ${b}.`, `الأعلى في ${a} يميل إلى أن يكون أقل في ${b}.`) : L(`Those higher in ${a} tend to be higher in ${b}.`, `الأعلى في ${a} يميل إلى أن يكون أعلى في ${b}.`));
        continue;
      }
      const what = f.clear ? (f.directions && f.sign !== 0 ? f.directions[f.sign < 0 ? 0 : 1] : L("the answers show this clearly", "تُظهر الإجابات ذلك بوضوح")) : L("the answers show nothing clear", "لا تُظهر الإجابات شيئًا واضحًا");
      say.push(`${f.label}: ${what}.`);
    }
    if (main.length > MOST) say.push(L(`Other questions in this result: ${main.length - MOST}.`, `أسئلة أخرى في هذه النتيجة: ${main.length - MOST}.`));
    if (main.some((f) => !f.clear)) say.push(L("Nothing clear does not mean that there is nothing there.", "وعدم الوضوح لا يعني أنه غير موجود."));
    if (main.some((f) => f.clear && f.names.length === 2)) say.push(together);
  } else {
    silent = true;
    say.push(L("This part has no short answer that keeps its meaning. Its details are in the thesis.", "ليس لهذا الجزء إجابة قصيرة تحفظ معناه، وتفاصيله في الرسالة."));
  }
  // Where rows go together as well, a mended model would not answer the question either.
  if (hasImpossibleSolution(result) && !all.some((f) => f.withheld === "both")) {
    say.splice(0, say.length, NOTHING_FROM_IT[locale]);
    return { ask, bars: null, say, clear: null, silent: false };
  }
  // Nothing is left, or what the sentences above are about is no evidence.
  if (all.length > 0 && (sound.length === 0 || (main.some((f) => f.withheld) && analysis !== "regression"))) {
    if (all.every((f) => !f.withheld || f.withheld === "unsettled")) {
      say.splice(0, say.length, L("This result does not settle the question. The numbers are right, but they show nothing for sure here, and the details in the thesis give the reason. So it is neither a yes nor a no.", "هذه النتيجة لا تحسم السؤال. فالأرقام صحيحة، لكنها لا تُثبت شيئًا هنا، والسبب مذكور مع التفاصيل في الرسالة. فهي لا تعني نعم ولا تعني لا."));
      return { ask, bars: null, say, clear: null, silent: false };
    }
    say.splice(0, say.length, L("This result cannot answer the question. Some of these people belong together, and the calculation took them for people who have nothing to do with each other.", "لا تستطيع هذه النتيجة أن تجيب عن السؤال. فبعض هؤلاء الأشخاص مرتبطون ببعضهم، والحساب اعتبرهم أشخاصًا لا علاقة بينهم."));
    return { ask, bars, say, clear: null, silent: false };
  }
  const places = placeColumns(result).map(quote).join(comma);
  if (places) say.push(L(`Nothing can be said here about ${places}, because everybody in one place has the same value there.`, `ولا يمكن قول شيء هنا عن ${places}، لأن كل أفراد المكان الواحد لهم القيمة نفسها فيه.`));
  const open = all.filter((f) => f.withheld === "unsettled");
  if (open.length > 0) {
    const more = open.length - MOST;
    const list = [...open.slice(0, MOST).map((f) => f.label), ...(more > 0 ? [L(`${more} more`, `وغيرها: ${more}`)] : [])].join(L("; ", "؛ "));
    say.push(L(`Not settled, which means neither a yes nor a no: ${list}. The details in the thesis give the reason.`, `لم يُحسم، أي لا نعم ولا لا: ${list}. والسبب مذكور مع التفاصيل في الرسالة.`));
  }
  const { only } = result;
  if (only) {
    if (!ask.endsWith(apartName(result))) ask += apartName(result);
    say.unshift(L(`This is about ${quote(only.text)} alone. It does not say how the other groups answered, or whether they differ.`, `هذا عن ${quote(only.text)} وحدها. ولا يقول كيف أجابت المجموعات الأخرى، ولا إن كانت مختلفة.`));
  }
  return { ask, bars, say, clear: analysis === "profiles" ? null : clear, silent };
}

/** The chosen results on a page or two, for the family, the school or the workplace where the study was done. */
export function buildPlain(chosen: AnalysisItem[], study: string, locale: Locale, { standing, stale }: Pick<Beside, "standing" | "stale"> = NOT_BESIDE): AnalysisReport {
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const blocks: ReportBlock[] = [];
  const say = (text: string, tone?: "note") => blocks.push({ type: "text", text, ...(tone ? { tone } : {}) });
  if (study.trim()) say(L(`This page is about the study “${study.trim()}”.`, `هذه الصفحة عن دراسة «${study.trim()}».`));
  const people = Math.max(0, ...chosen.filter((i) => i.result.analysis !== "published").map((i) => peopleOfStudy(i.result)));
  if (people > 0) say(L(`People who took part: ${people}.`, `عدد المشاركين: ${people}.`));
  say(L("[Why this study matters, in one or two sentences]", "[أهمية هذه الدراسة في جملة أو جملتين]"));
  // One question for all axes, not the same question once for each of them.
  const axes = chosen.flatMap(({ result }) => {
    const agree = agreement(result);
    return agree?.axis ? [{ ...agree, result }] : [];
  });
  const gathered = axes.length > 1 ? axes : [];
  for (const { result } of chosen) {
    if (gathered.some((g) => g.result === result)) {
      if (gathered[0].result !== result) continue;
      const names = (enough: boolean) => gathered.filter((g) => g.enough === enough).map((g) => L(`“${g.axis}”${apartName(g.result)} (${g.items} items)`, `«${g.axis}»${apartName(g.result)} (عدد فقراته ${g.items})`)).join(L(", ", "، "));
      blocks.push({ type: "heading", level: 2, text: L("Do the items of each axis agree with one another?", "هل تتفق فقرات كل محور مع بعضها؟") });
      if (names(true)) say(L(`Yes, as far as is usually asked, in: ${names(true)}. People who score high on one of the items of an axis tend to score high on its others.`, `نعم، بالقدر المطلوب عادة، في: ${names(true)}. فمن يرتفع في إحدى فقرات المحور يميل إلى الارتفاع في باقيها.`));
      if (names(false)) say(L(`Less than is usually asked, in: ${names(false)}. The average of such an axis is therefore less dependable.`, `أقل من القدر المطلوب عادة، في: ${names(false)}. ولذلك فمتوسط المحور أقل دقة.`));
      continue;
    }
    const plain = explain(result, locale);
    blocks.push({ type: "heading", level: 2, text: plain.ask });
    if (plain.bars) blocks.push({ type: "bars", ...plain.bars });
    plain.say.forEach((text) => say(text));
    const item = chosen.find((i) => i.result === result)!;
    const state = standing(item)?.state;
    if (state === "changed") say(L("The analysis behind this answer is not exactly the one that was planned before the results were seen.", "التحليل وراء هذه الإجابة ليس هو نفسه الذي خُطط له قبل رؤية النتائج."));
    else if (state === "broken" || state === "unknown") say(L("It cannot be shown that this question was planned before the results were seen.", "لا يمكن إثبات أن هذا السؤال كان في الخطة قبل رؤية النتائج."));
    else if (state && state !== "planned") say(L("This question was not fixed before results were seen, so its answer is a first idea that another study has to test.", "لم يُحدَّد هذا السؤال قبل رؤية النتائج، ولذلك فإجابته فكرة أولى تحتاج إلى دراسة أخرى تختبرها."));
    if (stale.has(item.id)) say(documentText(locale, false).oldNumbers);
    if (plain.clear !== null && limitsOf(result, locale).length > 0) say(L("This answer is less certain than it looks. The thesis says why.", "هذه الإجابة أقل تأكيدًا مما تبدو، والرسالة تذكر السبب."));
  }
  if (chosen.some((i) => findingsOf(i.result, locale).length > 0)) {
    say(L("“Clear” here means: if there were really nothing there, chance alone would give such a result less than 5 times in every 100.", "المقصود بكلمة «واضح»: لو لم يكن هناك شيء في الحقيقة، لظهرت نتيجة كهذه بالمصادفة أقل من 5 مرات في كل 100 مرة."), "note");
  }
  return { locale, title: L("The study in plain words", "الدراسة بكلام بسيط"), paragraphs: [], tables: [], footnotes: [], blocks };
}
