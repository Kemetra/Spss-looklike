import { leastShare } from "./questionnaire";
import { biasChecks } from "./biasReport";
import { intervalDecides, sayLevel } from "./chosenSettings";
import { withoutEmptyIntervals } from "./emptyInterval";
import { recipeName } from "./strongerReport";
import type { DataAnalysisResult, ResultTable } from "../types/dataAnalysis";
import { unsureWays } from "./shakeReport";
import { isObject } from "./analysisChoices";
import { buildReport, formatNumber, formatP, levelLimits } from "./analysisReport";
import { reasonsOf } from "./chapterReasons";
import { decide, disagreements, resolve, tableKeys, type Chapter } from "./chapter";
import { cell, find, findingsOf, hasErrorsByPlace, hasGaps, noEvidence, peopleOf, saidWithNumbers, testName, type Finding } from "./findings";
import { byFormula, keepsEveryone, peopleKept } from "./everyoneCounts";
import { arrowTests, groupsDoubt, testsGroups } from "./semGroupsReport";
import { isOrdered } from "./orderedAnswers";
import { titleOf } from "./outputExport";
import type { AnalysisItem, OutputItem } from "./outputs";
import { agreesWeakly } from "./ratersReport";
import { fitsPoorly, hasImpossibleSolution, impossibleIn, impossiblePart } from "./semReport";
import { GUESSES, ROW_NOTES, placeColumns, withheldBy, withheldFrom } from "./studyDesign";
import { isOtherWay } from "./ways";
import { evidenceIn, isInPart, leftOpenIn, onlyNewerRules, type Doubt } from "./textEvidence";
import { inThesisVoice } from "./thesisVoice";
import { cutAround } from "./planText";
import { missingGaps, missingTest, whoMissingWords } from "./whoMissingReport";
import { effectsIn, type CauseClaim, type EveryoneClaim, type WideClaim } from "./wideClaims";
import { documentText } from "../i18n/chapter";
import { quotedNames } from "../i18n/thesisWording";

type Locale = "ar" | "en";
export type Topic = "study" | "questionnaire" | "method" | "hypothesis" | "limits";
export const TOPICS: Topic[] = ["study", "questionnaire", "method", "hypothesis", "limits"];

/** What a question is, by fixed rules on what the app already says of a result. A question that points to no fault is only a "question". */
export type VivaKind = "defect" | "unsupported" | "limitation" | "unassessed" | "question";
/** The gravest first. */
export const KINDS: VivaKind[] = ["defect", "unsupported", "limitation", "unassessed", "question"];
/** From whose side it is asked: the numbers, the method, the reviewer who reads the claims, or someone who repeats the work. */
export type VivaEye = "statistics" | "method" | "reviewer" | "repeat";

/** Pieces of evidence from one saved result; `source` is null for what no result says. */
export interface Evidence {
  source: { id: string; title: string } | null;
  /** Why these numbers are no evidence for or against a hypothesis; "part" and "unsettled_part" when that is so of some of what the result says. */
  doubt?: Doubt;
  texts: string[];
}
/**
 * `is`: a count of rows or a rule is a fact, whatever the result is worth. A size or a spread describes the answers and the
 * person's own reason is theirs, so both stand without a mark. `doubt`: what is known of this
 * piece alone, null when it is sound. `limit`: it says the limit that the question is about, so a long list never hides it.
 */
type Piece = { item: AnalysisItem | null; text: string; is?: "fact" | "describes" | "reason"; doubt?: Evidence["doubt"] | null; limit?: true };
type Told = Omit<Piece, "item">;

/** What a committee may ask about the saved results, and what an answer rests on. */
export interface VivaQuestion {
  /** Stays the same when the numbers change, so that an answer stays with its question. */
  id: string;
  topic: Topic;
  kind: VivaKind;
  eye: VivaEye;
  ask: string;
  evidence: Evidence[];
  /** Another question asks about the same fault, so it is counted there. */
  again?: true;
  /** What a good answer covers. The answer itself is the person's. */
  cover: string[];
}

export interface VivaAnswer {
  text: string;
  ready: boolean;
}
/** The person's answers by the name of the question. */
export type Viva = Record<string, VivaAnswer>;

/** Saved answers. What cannot be read is left out: it must never keep the results of the list from opening. */
export function readViva(raw: unknown): Viva {
  if (!isObject(raw)) return {};
  return Object.fromEntries(Object.entries(raw).flatMap(([id, a]) => (isObject(a) && typeof a.text === "string" ? [[id, { text: a.text, ready: a.ready === true }]] : [])));
}

/** More pieces than this are a table, not a reminder. */
const MOST_EVIDENCE = 12;
const USUAL_ALPHA = 0.7;
/** A sentence of the thesis inside a question. */
const LONGEST_SENTENCE = 180;

const EYES: [ids: RegExp, eye: VivaEye][] = [
  [/^(sample|missing|reversed|scores|signs|cause|method:rows_together|hypothesis:.*:rows)$/, "method"],
  [/^(excluded|wide:.*|weakest|new)$/, "reviewer"],
  [/^(changed|repeatable)$/, "repeat"],
];
const eyeOf = (id: string): VivaEye => EYES.find(([ids]) => ids.test(id))?.[1] ?? "statistics";

/** These say how far judges, or two times, agree, or how one column stands to a number from outside. Nothing in them could be a cause. */
const NO_CAUSE = ["raters", "readers", "steadiness", "known_number"];

/** The analyses that the questions are about: those of the chapter, or all of them while it links none. */
export function vivaItems(items: OutputItem[], chapter: Chapter | null): AnalysisItem[] {
  const analyses = items.filter((i): i is AnalysisItem => i.kind === "analysis" && !i.result.joined);
  const linked = new Set(chapter ? [...chapter.before, ...chapter.hypotheses.flatMap((h) => h.results)].map((l) => l.itemId) : []);
  const inChapter = analyses.filter((i) => linked.has(i.id));
  return inChapter.length > 0 ? inChapter : analyses;
}

/** `claims`: sentences of the thesis that say more than the study shows. They are read once, in the language they are written in. */
export function vivaQuestions(given: OutputItem[], chapter: Chapter | null, locale: Locale, claims: WideClaim[] = []): VivaQuestion[] {
  // As the pages show them: without an interval that its own value lies outside of.
  const items = given.map((i) => (i.kind === "analysis" && withoutEmptyIntervals(i.result) !== i.result ? { ...i, result: withoutEmptyIntervals(i.result) } : i));
  const ar = locale === "ar";
  const L = (en: string, arabic: string) => (ar ? arabic : en);
  const ltr = (s: string) => (ar && !s.startsWith("\u200e") ? `\u200e${s}\u200e` : s);
  const quote = (s: string) => (ar ? `«${s}»` : `“${s}”`);
  const and = L(", ", "، ");
  const num = (key: string, v: number | null) => formatNumber(key, v);
  const is = (name: string, key: string, v: number | null) => (v === null ? null : `${name} = ${num(key, v)}`);
  const pIs = (p: number | null) => (p === null ? null : /^[<>]/.test(formatP(p)) ? `p ${formatP(p)}` : `p = ${formatP(p)}`);
  /** Symbols and numbers, which read from left to right in both languages. */
  const facts = (...parts: (string | null)[]) => ltr(parts.filter(Boolean).join(", "));
  /** A word of the language before such numbers. */
  const named = (name: string, fact: string | null) => (fact ? `${name}: ${ltr(fact)}` : null);
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(and);
  const range = (t: ResultTable | undefined, row: number | string, key: string, low = "ci_low", high = "ci_high") => {
    const [from, to] = [cell(t, row, low), cell(t, row, high)];
    return from === null || to === null ? null : `95% CI [${num(key, from)}, ${num(key, to)}]`;
  };
  const rowName = (t: ResultTable, i: number) => t.rows[i].label.names.map(quote).join(L(" and ", " و"));

  /** One line for each named row; a row for the total has no name. */
  const rows = (t: ResultTable | undefined, tell: (row: number) => string) => t?.rows.flatMap((r, i) => (r.label.names.length > 0 ? [`${quote(r.label.names.join(" - "))}: ${tell(i)}`] : [])) ?? [];

  const used = vivaItems(items, chapter);
  const out: VivaQuestion[] = [];
  /** Entries whose method has a question of its own. */
  const asked = new Set<string>();

  const worth = new Map<DataAnalysisResult, Evidence["doubt"]>();
  /** What a whole result is worth. Where columns say the same for everybody of a place, all that it found can rest on them, or some of it. */
  const doubtIn = (result: DataAnalysisResult): Evidence["doubt"] => {
    if (!worth.has(result)) {
      const whole = evidenceIn(result);
      const same = placeColumns(result);
      const found = same.length > 0 ? findingsOf(result, locale) : [];
      // A result that only has tables rests on the places as a whole when its groups or its outcome do.
      const all = found.length > 0 ? found.every((f) => f.withheld === "rows") : [result.group, result.outcome].some((name) => name !== null && same.includes(name));
      worth.set(result, whole !== "" && whole !== "part" ? whole : same.length === 0 ? leftOpenIn(result) || undefined : all ? "rows" : "part");
    }
    return worth.get(result);
  };
  const doubtOf = ({ item, is, doubt }: Piece): Evidence["doubt"] => (!item || is || doubt === null ? undefined : (doubt ?? doubtIn(item.result)));
  /** Without a `kind`, a question that no number can help to answer is "not assessed", and any other is only a question. */
  const add = (topic: Topic, id: string, ask: string, pieces: Piece[], cover: string[], kind?: VivaKind) => {
    const seen = new Set<string>();
    const all = pieces.filter(({ item, text }) => {
      const key = `${item?.id}|${text}`;
      return text && !seen.has(key) && seen.add(key);
    });
    const more = all.length - MOST_EVIDENCE;
    const distinct = more > 0 ? [...all.filter((x) => x.limit), ...all.filter((x) => !x.limit)] : all;
    const shown: Piece[] = more > 0 ? [...distinct.slice(0, MOST_EVIDENCE), { item: null, text: L(`And ${more} more in the output list.`, `وغيرها في قائمة المخرجات: ${more}.`) }] : distinct;
    const evidence: Evidence[] = [];
    for (const piece of shown) {
      const { item } = piece;
      const doubt = doubtOf(piece);
      // The reason stands once above them all, and not again behind every number.
      const text = doubt && !isInPart(doubt) ? piece.text.replace(` (${noEvidence(doubt, locale)})`, "") : piece.text;
      const same = evidence.find((e) => (e.source?.id ?? null) === (item?.id ?? null) && e.doubt === doubt);
      if (same) same.texts.push(text);
      else evidence.push({ source: item && { id: item.id, title: titleOf(item, locale) }, ...(doubt && { doubt }), texts: [text] });
    }
    const helps = distinct.some((x) => x.is !== "reason" && ((d) => d === undefined || isInPart(d))(doubtOf(x.is === "describes" ? { ...x, is: undefined } : x)));
    out.push({ id, topic, kind: kind ?? (helps ? "question" : "unassessed"), eye: eyeOf(id), ask, evidence, cover });
  };
  const from = (item: AnalysisItem, text: string): Piece => ({ item, text: sayLevel(text, item.result) });
  const fact = (item: AnalysisItem, text: string): Piece => ({ ...from(item, text), is: "fact" });
  const said = (f: Finding) => saidWithNumbers(f, locale);
  const told = (f: Finding): Told => ({ text: said(f), doubt: f.withheld ?? null });
  const withWorth = (item: AnalysisItem, f: Finding): Piece => ({ ...from(item, said(f)), doubt: f.withheld ?? null });
  const statOf = (f: Finding) => `${f.stat}${f.withheld ? ` (${noEvidence(f.withheld, locale)})` : ""}`;
  /** The person's own reason stands before the numbers of the entry. */
  const reason = (i: AnalysisItem): Piece[] => (i.why?.trim() ? [{ item: i, is: "reason", text: L(`The reason you wrote: ${i.why.trim()}`, `السبب الذي كتبته: ${i.why.trim()}`) }] : []);
  const main = (i: AnalysisItem) => findingsOf(i.result, locale).filter((f) => f.main);

  /** One question about a choice, with evidence from every entry that made it. */
  const method = (id: string, applies: (r: DataAnalysisResult) => boolean, ask: string, evidence: (i: AnalysisItem) => (string | Told | null)[], cover: string[], kind?: VivaKind) => {
    const those = used.filter((i) => applies(i.result));
    if (those.length === 0) return;
    those.forEach((i) => asked.add(i.id));
    add("method", `method:${id}`, ask, those.flatMap((i) => [...reason(i), ...evidence(i).flatMap((text) => (!text ? [] : typeof text === "string" ? [from(i, text)] : [{ ...text, ...from(i, text.text) }]))]), cover, kind);
  };
  const has = (...ids: string[]) => (r: DataAnalysisResult) => ids.some((id) => find(r, id));
  const kind = (...kinds: string[]) => (r: DataAnalysisResult) => kinds.includes(r.analysis);
  const stats = (i: AnalysisItem) => main(i).map(told);
  const ofTheFile = ({ result }: AnalysisItem) => {
    const { only, rowsTotal } = result;
    const rowsUsed = peopleOf(result, locale);
    return only ? L(`${rowsUsed} of the ${rowsTotal} people of one group`, `${rowsUsed} من ${rowsTotal} في مجموعة واحدة`) : L(`${rowsUsed} of the ${rowsTotal} rows of the file`, `${rowsUsed} من ${rowsTotal} صفًا في الملف`);
  };

  // The study. Numbers typed from another study say nothing about this sample.
  const own = used.filter((i) => i.result.analysis !== "published" && i.result.rowsTotal > 0);
  if (own.length > 0) {
    const counted = (i: AnalysisItem) => fact(i, ofTheFile(i));
    const most = Math.max(...own.map((i) => i.result.rowsUsed));
    add("study", "sample", L(`Your results rest on ${most} cases. Is that enough, and whom do they represent?`, `نتائجك مبنية على ${most} حالة. هل هذا العدد كافٍ؟ ومن الذين تمثلهم؟`), own.map(counted), [
      L("The population, and how the participants were chosen from it.", "مجتمع الدراسة، وكيف تم اختيار المشاركين منه."),
      L("How the size was planned before the answers were collected, or that it was not.", "كيف تم تحديد العدد قبل جمع الإجابات، أو أنه لم يُحدد مسبقًا."),
      L("To whom the results do not extend.", "من لا تنطبق عليهم النتائج."),
    ]);
    const short = own.filter((i) => !keepsEveryone(i.result) && hasGaps(i.result));
    if (short.length > 0) {
      add("study", "missing", L("Some analyses use fewer cases than the file has. What happened to the others?", "بعض التحليلات تستخدم عددًا أقل مما في الملف. ماذا حدث للباقين؟"), short.map(counted), [
        L("How many answers are missing, and in which questions.", "عدد الإجابات الناقصة، وفي أي أسئلة."),
        L("Why those cases were left out of the analysis.", "لماذا استُبعدت هذه الحالات من التحليل."),
        L("Whether the people who left out answers may differ from the others.", "هل يمكن أن يختلف من تركوا إجابات عن الباقين."),
      ]);
    }
    const kept = own.filter((i) => keepsEveryone(i.result) && peopleKept(i.result).some > 0);
    if (kept.length > 0) {
      const who = (i: AnalysisItem) => {
        const { used, some, none } = peopleKept(i.result);
        return fact(i, L(`Counted: ${used}. Skipped at least one item: ${some}. Answered none, and not counted: ${none}.`, `دخل في الحساب: ${used}. ترك فقرة واحدة على الأقل بدون إجابة: ${some}. لم يجب عن أي فقرة، ولم يدخل في الحساب: ${none}.`));
      };
      add("study", "kept", L("You kept people who skipped some items. Why may you do that, and what does it take for granted?", "أبقيت في الحساب من تركوا بعض الفقرات. لماذا يجوز ذلك، وما الذي يفترضه؟"), kept.map(who), [
        L("That no answer was made up: every person counts with the answers that are there.", "لم تُكتب أي إجابة بدل الناقصة: كل شخص يدخل بالإجابات التي كتبها."),
        L("That it is right only when skipping depends on nothing but the answers in the model, and that the data cannot show this.", "هذا صحيح فقط إذا كان ترك الفقرة لا يعتمد إلا على الإجابات الموجودة في النموذج، والبيانات لا تستطيع أن تبيّن ذلك."),
        L("Why people may have skipped these items.", "لماذا قد يكون الأشخاص تركوا هذه الفقرات."),
      ]);
    }
    const excluding = own.filter((i) => (i.result.preparation.excluded?.total ?? 0) > 0 || (i.result.leftOut?.length ?? 0) > 0);
    if (excluding.length > 0) {
      const what = (i: AnalysisItem): string[] => {
        const e = i.result.preparation.excluded;
        const alone = i.result.leftOut?.length ?? 0;
        return [
          ...(e?.answers.map((a) => L(`everyone who answered ${quote(a.text)} to ${quote(a.column)}: ${a.count}`, `كل من أجاب ${quote(a.text)} في ${quote(a.column)}: ${a.count}`)) ?? []),
          ...(e && e.rows.length > 0 ? [L(`rows chosen one by one: ${e.rows.length}`, `صفوف حُددت واحدًا واحدًا: ${e.rows.length}`)] : []),
          ...(alone > 0 ? [L(`left out of this result alone: ${alone}`, `استُبعدوا من هذه النتيجة وحدها: ${alone}`)] : []),
        ];
      };
      add("study", "excluded", L("You left people out. Why, and did you decide it before you saw the results?", "استبعدت أشخاصًا من التحليل. لماذا؟ وهل قررت ذلك قبل رؤية النتائج؟"), excluding.flatMap((i) => what(i).map((text) => fact(i, text))), [
        L("One rule that was applied to everyone.", "قاعدة واحدة طُبقت على الجميع."),
        L("When the rule was set.", "متى وُضعت هذه القاعدة."),
        L("Whether the results change when these people are kept.", "هل تتغير النتائج إذا بقي هؤلاء الأشخاص."),
      ]);
    }
  }

  // The questionnaire.
  const prepared = used.map((i) => ({ i, p: i.result.preparation }));
  const reversed = prepared.flatMap(({ i, p }) => p.reversed.map((r) => ({ item: i, is: "fact" as const, text: L(`${quote(r.name)}: ${r.min + r.max} − answer`, `${quote(r.name)}: ${r.min + r.max} ناقص الإجابة`) })));
  if (reversed.length > 0) {
    add("questionnaire", "reversed", L("Which items are worded the opposite way, and what did you do with them?", "ما الفقرات التي صياغتها عكسية؟ وماذا فعلت بها؟"), reversed, [
      L("That a high number now means the same thing in every item of the axis.", "أن الرقم العالي أصبح له نفس المعنى في كل فقرات المحور."),
      L("That this was done before the score and the reliability were calculated.", "أن ذلك تم قبل حساب الدرجة والثبات."),
    ]);
  }
  const scores = prepared.flatMap(({ i, p }) =>
    p.scores.map((s) => ({
      item: i,
      is: "fact" as const,
      text: L(
        `${quote(s.name)}: the mean of ${s.items} ${s.total ? "axes" : "items"}, for people who answered ${s.minAnswered < 1 ? `at least ${leastShare(s.minAnswered, s.items)} of them` : "all of them"}.${s.partial > 0 ? ` Scores from fewer than all items: ${s.partial}.` : ""}`,
        `${quote(s.name)}: متوسط ${s.total ? "المحاور" : "الفقرات"} (عددها ${s.items})، لمن أجاب عن${s.minAnswered < 1 ? ` ${leastShare(s.minAnswered, s.items)} منها على الأقل` : "ها كلها"}.${s.partial > 0 ? ` درجات محسوبة من بعض الفقرات فقط: ${s.partial}.` : ""}`,
      ),
    })),
  );
  if (scores.length > 0) {
    add("questionnaire", "scores", L("How did several items become one score?", "كيف تحولت عدة فقرات إلى درجة واحدة؟"), scores, [
      L("Why these items belong together: the source of the scale, or a factor analysis.", "لماذا تنتمي هذه الفقرات إلى بعضها: مصدر المقياس أو التحليل العاملي."),
      L("What was done when an answer was missing.", "ماذا حدث عند نقص إجابة."),
    ]);
  }
  const alphas = used.flatMap((i) => {
    const t = find(i.result, "reliability");
    return t ? t.rows.map((_, row) => ({ i, t, row, alpha: cell(t, row, "alpha") })) : [];
  });
  if (alphas.length > 0) {
    const low = alphas.some((a) => a.alpha !== null && a.alpha < USUAL_ALPHA);
    alphas.forEach((a) => asked.add(a.i.id));
    add(
      "questionnaire",
      "alpha",
      low
        ? L("The reliability of a scale is below the usual 0.70. Why did you still use it?", "ثبات أحد المقاييس أقل من الحد المعتاد 0.70. لماذا استخدمته؟")
        : L("What does Cronbach's alpha tell about your questionnaire, and what does it not tell?", "ماذا يقول معامل ألفا كرونباخ عن استبيانك؟ وما الذي لا يقوله؟"),
      alphas.flatMap(({ i, t, row, alpha }) => [...reason(i), from(i, join(facts(is("α", "alpha", alpha), range(t, row, "alpha")), named(L("items", "عدد الفقرات"), num("items", cell(t, row, "items")))))]),
      [
        L("It shows that the items agree with one another. It does not show that they measure the right thing.", "يبين أن الفقرات متفقة مع بعضها، ولا يبين أنها تقيس الشيء المقصود."),
        L("How validity was checked: experts, an earlier study, or a factor analysis.", "كيف تم التحقق من الصدق: محكمون أو دراسة سابقة أو تحليل عاملي."),
        ...(low ? [L("What a low value does to the results: relationships look weaker than they are.", "أثر الثبات المنخفض في النتائج: تظهر العلاقات أضعف من حقيقتها.")] : [L("That alpha also rises when items are added.", "أن ألفا يرتفع أيضًا بزيادة عدد الفقرات.")]),
      ],
      low ? "limitation" : undefined,
    );
  }

  // What a saved result says against itself, before the questions on the choice of a method.
  const decided = (chapter?.hypotheses ?? []).map((h) => {
    const linked = resolve(h.results, items, h.text, locale, h.kind);
    return { h, linked, decision: decide(h.kind, linked, h.text) };
  });
  /** A hypothesis that nothing decides asks about these itself. */
  const throughHypothesis = new Set(decided.flatMap(({ linked, decision }) => (decision.kind === "withheld" && decision.why !== "rows" ? linked.map((l) => l.item.id) : [])));
  const rowsAskedOf = new Set(decided.flatMap(({ linked, decision }) => (decision.kind === "withheld" && decision.why !== "impossible" ? linked.map((l) => l.item.result) : [])));
  const failed = used.filter((i) => hasImpossibleSolution(i.result) && !throughHypothesis.has(i.id));
  const saysItself = (i: AnalysisItem) => impossibleIn(buildReport(i.result, locale).paragraphs).map((text) => fact(i, text));
  if (failed.length > 0) {
    add("method", "impossible", L("A model that you ran came to an impossible solution. What can you conclude from it?", "نموذج من نماذجك انتهى إلى حل مستحيل. ماذا يمكنك أن تستنتج منه؟"), failed.flatMap((i) => [...saysItself(i), ...main(i).map((f) => withWorth(i, f))]), [
      L("Nothing yet, however good its fit looks and however small its p-values are.", "لا شيء بعد، مهما بدت مطابقته جيدة ومهما صغرت قيمه الاحتمالية."),
      L("Say what may cause it, and what you did about it. The result names the usual causes.", "اذكر ما قد يسبب ذلك وما فعلته بشأنه. والنتيجة تذكر الأسباب المعتادة."),
    ], "defect");
  }
  const failedInPart = used.filter((i) => impossiblePart(i.result) && saysItself(i).length > 0);
  if (failedInPart.length > 0) {
    add("method", "impossible_part", L("One part of a result comes from an impossible solution. Which part is it, and what still stands without it?", "جزء من إحدى نتائجك مأخوذ من حل مستحيل. ما هذا الجزء؟ وما الذي يبقى صالحًا بدونه؟"), failedInPart.flatMap(saysItself), [
      L("That the numbers of this part are not used as evidence.", "أن أرقام هذا الجزء لا تُستخدم كدليل."),
      L("What the rest of the result rests on instead.", "ما الذي يستند إليه باقي النتيجة."),
    ], "limitation");
  }

  // The method of each kind of analysis.
  method(
    "welch",
    has("t_test", "welch_anova"),
    L("Why did you use Welch's method and not the ordinary t-test or analysis of variance?", "لماذا استخدمت طريقة ولش وليس اختبار ت العادي أو تحليل التباين العادي؟"),
    ({ result }) => {
      const [groups, t, levene, welch, anova] = ["group_stats", "t_test", "levene", "welch_anova", "anova"].map((id) => find(result, id));
      return [
        ...rows(groups, (i) => facts(is("n", "n", cell(groups, i, "n")), is("SD", "sd", cell(groups, i, "sd")))).map((text) => ({ text, is: "describes" as const })),
        t ? join(named(L("Welch", "ولش"), pIs(cell(t, "welch", "p"))), named(L("equal variances assumed", "بافتراض تساوي التباين"), pIs(cell(t, "equal", "p")))) : null,
        welch ? join(named(L("Welch", "ولش"), pIs(cell(welch, 0, "p"))), named(L("equal variances assumed", "بافتراض تساوي التباين"), pIs(cell(anova, 0, "p")))) : null,
        named(L("Levene's test", "اختبار ليفين"), pIs(cell(levene, 0, "p"))),
      ];
    },
    [
      L("Welch's method does not assume that the groups have the same spread.", "طريقة ولش لا تفترض أن تشتت المجموعات متساوٍ."),
      L("When the spread is the same, it gives nearly the same answer, so little is lost.", "عندما يتساوى التشتت تعطي نفس الإجابة تقريبًا، فلا نخسر شيئًا يذكر."),
      L("It was chosen from the start, not after looking at Levene's test.", "تم اختيارها من البداية، وليس بعد النظر إلى اختبار ليفين."),
    ],
  );
  method(
    "normal",
    has("t_test", "welch_anova", "paired_test", "repeated_anova"),
    L("Did you check that the data follow a normal distribution?", "هل تأكدت من أن البيانات تتبع التوزيع الطبيعي؟"),
    (i) => {
      const t = find(i.result, "group_stats") ?? find(i.result, "repeated_stats");
      const sizes = rows(t, (row) => facts(is("n", "n", cell(t, row, "n")))).join(and);
      const ranks = items.filter((x): x is AnalysisItem => x.kind === "analysis" && x.result.fileSha256 === i.result.fileSha256 && x.result.outcome === i.result.outcome && x.result.group === i.result.group && x.result.analysis === i.result.analysis && has("mann_whitney", "kruskal", "wilcoxon", "friedman")(x.result));
      const same = (x: AnalysisItem) => main(x).some((f) => main(i).some((g) => g.about === f.about));
      return [{ text: sizes, is: "describes" as const }, ...ranks.filter(same).flatMap((x) => main(x).map((f) => L(`A rank test of the same question: ${statOf(f)}`, `اختبار رتب لنفس السؤال: ${statOf(f)}`)))];
    },
    [
      L("The test needs the averages to behave normally, not every answer. With larger groups they usually do.", "الاختبار يحتاج أن تكون المتوسطات طبيعية التوزيع، وليس كل إجابة. ومع المجموعات الأكبر يتحقق هذا في العادة."),
      L("What the distribution looks like: extreme values, or answers crowded at one end.", "شكل التوزيع: هل فيه قيم متطرفة أو إجابات متجمعة عند طرف واحد."),
      L("Whether a rank test leads to the same conclusion.", "هل يؤدي اختبار الرتب إلى نفس الاستنتاج."),
    ],
  );
  method(
    "ranks",
    has("mann_whitney", "kruskal", "wilcoxon", "friedman"),
    L("Why did you compare ranks and not averages?", "لماذا قارنت الرتب وليس المتوسطات؟"),
    stats,
    [
      L("The reason in the data: answers in order without equal steps, extreme values, or small groups.", "السبب من البيانات: إجابات مرتبة بلا مسافات متساوية، أو قيم متطرفة، أو مجموعات صغيرة."),
      L("What the test says: whether one side tends to have higher answers, not how far apart the averages are.", "ما يقوله الاختبار: هل تميل إجابات طرف إلى أن تكون أعلى، وليس مقدار الفرق بين المتوسطات."),
    ],
  );
  const within = has("paired_test", "repeated_anova", "wilcoxon", "friedman", "mcnemar");
  const inPairs = (r: DataAnalysisResult) => Boolean(r.preparation.joined);
  method(
    "same_unit",
    (r) => within(r) && inPairs(r),
    L("Why did you compare the two people of one unit as a pair?", "لماذا قارنت الشخصين في كل وحدة كزوج؟"),
    stats,
    [
      L("Each row holds one unit, with the answers of both people.", "كل صف فيه وحدة واحدة، ومعها إجابات الشخصين."),
      L("Both answered about the same unit, so their answers go together. A test for independent groups does not allow for that.", "الاثنان أجابا عن الوحدة نفسها، فإجاباتهما مرتبطة. واختبار المجموعات المستقلة لا يراعي ذلك."),
    ],
  );
  method(
    "same_people",
    (r) => within(r) && !inPairs(r),
    L("Why did you treat these measurements as belonging to the same people?", "لماذا تعاملت مع هذه القياسات على أنها لنفس الأشخاص؟"),
    stats,
    [
      L("Each row holds the same person's answers.", "كل صف فيه إجابات نفس الشخص."),
      L("Each person is compared with themselves, so differences between people do not blur the result.", "كل شخص يُقارن بنفسه، فلا تشوش الفروق بين الأشخاص على النتيجة."),
      L("Between two times, other things may have changed too.", "بين وقتين، قد تتغير أشياء أخرى أيضًا."),
    ],
  );
  const restsOnRows = (r: DataAnalysisResult) => ["rows", "both"].includes(doubtIn(r) ?? "");
  const unfit = used.map((i) => i.result).filter((r) => restsOnRows(r) && r.notes.some((n) => ROW_NOTES.includes(n.code)));
  const together = used.map((i) => i.result).filter((r) => r.notes.some((n) => [...ROW_NOTES, ...GUESSES].includes(n.code)));
  method(
    "rows_together",
    (r) => together.includes(r),
    L("Some of your rows go together. How did your analysis allow for that?", "بعض صفوف بياناتك مرتبطة ببعضها. كيف راعى تحليلك ذلك؟"),
    // An analysis that tests nothing has no such line.
    (i) => (main(i).length > 0 ? stats(i) : [ofTheFile(i)]),
    [
      L("How the answers were collected: which people belong together, and by what.", "كيف جُمعت الإجابات: أي الأشخاص مرتبطون ببعضهم، وبماذا."),
      L("Which results do not allow for it, and that they are not used as evidence.", "أي النتائج لا تراعي ذلك، وأنها لا تُستخدم كدليل."),
    ],
    // A column that names the rows shows how many go together. Without one, or as long as nobody has said it, the app does not know.
    unfit.length > 0
      ? "defect"
      : together.some((r) => !restsOnRows(r) && r.notes.some((n) => (n.code === "rows_may_share" && r.preparation.design?.unit && n.detail.names.length > 0) || (ROW_NOTES.includes(n.code) && !GUESSES.includes(n.code))))
      ? "limitation"
      : "unassessed",
  );
  // A hypothesis that nothing decides asks about its own result.
  const onRows = out.find((q) => q.id === "method:rows_together");
  if (onRows && unfit.length > 0 && unfit.every((r) => rowsAskedOf.has(r))) onRows.again = true;
  const PAIRS: [id: string, p: string][] = [["games_howell", "p"], ["dunn", "p_holm"], ["repeated_pairs", "p_holm"], ["signed_rank_pairs", "p_holm"]];
  method(
    "pairs",
    has(...PAIRS.map(([id]) => id)),
    L("The overall test covers several groups. Where exactly are the differences?", "الاختبار العام يشمل عدة مجموعات. أين تقع الفروق بالتحديد؟"),
    ({ result }) => PAIRS.flatMap(([id, p]) => {
      const t = find(result, id);
      return t ? t.rows.map((_, i) => `${rowName(t, i)}: ${join(cell(t, i, "diff") === null ? null : named(L("difference", "الفرق"), num("diff", cell(t, i, "diff"))), facts(pIs(cell(t, i, p))))}`) : [];
    }),
    [
      L("The overall test only says that not all of them are the same.", "الاختبار العام يقول فقط إنها ليست كلها متساوية."),
      L("The p-values of the pairs are adjusted for the number of comparisons.", "القيم الاحتمالية للأزواج معدلة حسب عدد المقارنات."),
    ],
  );
  for (const name of ["pearson", "spearman"] as const) {
    const pearson = name === "pearson";
    method(
      name,
      (r) => r.analysis === "correlation" && r.method === name,
      pearson ? L("Why Pearson's correlation and not Spearman's?", "لماذا معامل بيرسون وليس سبيرمان؟") : L("Why Spearman's correlation and not Pearson's?", "لماذا معامل سبيرمان وليس بيرسون؟"),
      stats,
      [
        pearson
          ? L("Pearson measures a relationship along a straight line, so the drawing of the two columns matters.", "بيرسون يقيس العلاقة على خط مستقيم، لذلك يهم شكل انتشار النقاط بين العمودين.")
          : L("Spearman uses the order of the answers, so extreme values weigh less and the line may be curved.", "سبيرمان يعتمد على ترتيب الإجابات، فيقل أثر القيم المتطرفة ويمكن أن يكون الخط منحنيًا."),
        L("The strength of the relationship, and not only that it is significant.", "قوة العلاقة، وليس فقط أنها دالة."),
      ],
    );
  }
  method(
    "kendall",
    (r) => r.analysis === "correlation" && r.method === "kendall",
    L("Why Kendall's tau-b and not Pearson's or Spearman's correlation?", "لماذا معامل كندال (تاو-ب) وليس بيرسون أو سبيرمان؟"),
    stats,
    [
      L("Kendall's tau-b uses the order of the answers, and allows for people with the same answer. That suits scales with few answers and small samples.", "كندال (تاو-ب) يعتمد على ترتيب الإجابات، ويراعي تساوي إجابات بعض الأشخاص. وهذا يناسب المقاييس قليلة الإجابات والعينات الصغيرة."),
      L("Its number is usually smaller than the other two for the same answers, so its size is not judged by their limits.", "قيمته في العادة أصغر من الاثنين الآخرين لنفس الإجابات، فلا يُحكم على حجمها بحدودهما."),
    ],
  );
  method(
    "normality",
    has("normality"),
    L("Are your answers normally distributed, and what did you do about it?", "هل إجاباتك موزعة توزيعًا طبيعيًا؟ وماذا فعلت بناءً على ذلك؟"),
    ({ result }) => {
      const [shape, tests] = [find(result, "shape")!, find(result, "normality")!];
      return shape.rows.map((_, i) =>
        `${rowName(shape, i)}: ${join(
          named(L("skewness", "الالتواء"), num("skewness", cell(shape, i, "skewness"))),
          named(L("kurtosis", "التفرطح"), num("kurtosis", cell(shape, i, "kurtosis"))),
          cell(tests, i, "shapiro_p") === null ? null : named(L("Shapiro-Wilk", "شابيرو-ويلك"), pIs(cell(tests, i, "shapiro_p"))),
        )}`,
      );
    },
    [
      L("The skewness, the kurtosis and a picture of the answers, and not only the p value: with many people the test finds differences that do not matter, and with few people it misses large ones.", "الالتواء والتفرطح ورسم الإجابات، وليس قيمة الدلالة وحدها: مع عدد كبير من الأشخاص يكشف الاختبار فروقًا لا تهم، ومع عدد قليل تفوته فروق كبيرة."),
      L("A result that is not significant does not prove a normal shape.", "النتيجة غير الدالة لا تثبت أن التوزيع طبيعي."),
      L("What the tests of means need, and why the test you chose suits this shape and this number of people.", "ما تحتاجه اختبارات المتوسطات، ولماذا يناسب الاختبار الذي اخترته هذا الشكل وهذا العدد."),
    ],
  );
  method(
    "levels",
    (r) => r.analysis === "item_table",
    L("How did you decide that an average is low, medium or high?", "كيف حددت أن المتوسط منخفض أو متوسط أو مرتفع؟"),
    ({ result }) => {
      const limits = levelLimits(result, locale);
      return limits.length > 0 ? limits : [L("The table gives averages without such words.", "الجدول يعرض المتوسطات دون هذه الكلمات.")];
    },
    [
      L("The range of the answers divided into equal parts, and where this way comes from.", "مدى الإجابات مقسوم إلى أجزاء متساوية، ومن أين جاءت هذه الطريقة."),
      L("The words describe the average of these people. They are not a test, and a value close to a limit could fall on its other side.", "الكلمات تصف متوسط هؤلاء الأشخاص، وليست اختبارًا، والقيمة القريبة من الحد قد تقع على الجهة الأخرى منه."),
    ],
  );
  method(
    "holm",
    (r) => r.analysis === "correlation" && (find(r, "correlation_pairs")?.columns.some((c) => c.key === "p_holm") ?? false),
    L("You tested several relationships at once. How did you guard against chance findings?", "اختبرت عدة علاقات معًا. كيف تجنبت النتائج التي تظهر بالصدفة؟"),
    ({ result }) => {
      const t = find(result, "correlation_pairs")!;
      return t.rows.map((_, i) => `${rowName(t, i)}: ${join(named(L("before", "قبل التعديل"), pIs(cell(t, i, "p"))), named(L("after Holm", "بعد هولم"), pIs(cell(t, i, "p_holm"))))}`);
    },
    [
      L("The more tests there are, the more likely one of them looks significant by chance.", "كلما زاد عدد الاختبارات زاد احتمال أن يظهر أحدها دالًا بالصدفة."),
      L("Holm's method raises the p-values for the number of relationships, and the decision uses the raised ones.", "طريقة هولم ترفع القيم الاحتمالية حسب عدد العلاقات، والقرار يعتمد على القيم بعد رفعها."),
    ],
  );
  const lowestCount = (r: DataAnalysisResult) => {
    const all = find(r, "expected_counts")?.rows.flatMap((x) => x.cells).filter((v): v is number => v !== null) ?? [];
    return all.length > 0 ? L(`The lowest expected count: ${num("expected", Math.min(...all))}`, `أقل تكرار متوقع: ${num("expected", Math.min(...all))}`) : null;
  };
  const fisher = (r: DataAnalysisResult) => r.notes.some((n) => n.code === "fisher_leads");
  method(
    "fisher",
    (r) => r.analysis === "association" && fisher(r),
    L("Why Fisher's exact test and not the chi-square test?", "لماذا اختبار فيشر الدقيق وليس مربع كاي؟"),
    (i) => [lowestCount(i.result), ...stats(i)],
    [L("The chi-square test needs large enough expected counts. Fisher's test does not.", "مربع كاي يحتاج إلى تكرارات متوقعة كبيرة بقدر كافٍ، واختبار فيشر لا يحتاج إليها."), L("The percentages in the table say what the relationship looks like.", "النسب في الجدول هي التي توضح شكل العلاقة.")],
  );
  method(
    "chi_square",
    (r) => r.analysis === "association" && has("chi_square")(r) && !fisher(r),
    L("What does the chi-square test compare, and how strong is the relationship?", "ماذا يقارن اختبار مربع كاي؟ وما قوة العلاقة؟"),
    (i) => [...stats(i), lowestCount(i.result), facts(is("Cramer's V", "value", cell(find(i.result, "effect_size"), "cramer_v", "value")))],
    [L("It compares the counts found with those expected if there were no relationship.", "يقارن التكرارات الموجودة بالتكرارات المتوقعة لو لم توجد علاقة."), L("The p-value does not give the strength. Cramer's V and the percentages do.", "القيمة الاحتمالية لا تعطي القوة، بل معامل كرامر والنسب.")],
  );
  const share = (i: AnalysisItem): Told[] => {
    // It is of the whole model, so it rests on every factor in it.
    const doubt = withheldFrom(i.result)({ key: "model", names: [] }) ? withheldBy(true, hasImpossibleSolution(i.result))! : undefined;
    const t = find(i.result, "model") ?? find(i.result, "model_fit");
    return t?.rows.map((_, row) => join(facts(is("R²", "r2", cell(t, row, "r2"))), cell(t, row, "adj_r2") === null ? null : named(L("adjusted", "المعدل"), num("r2", cell(t, row, "adj_r2"))))).map((text) => ({ text, doubt })) ?? [];
  };
  method(
    "r2",
    kind("regression", "importance"),
    L("What about the part that your factors do not explain?", "ماذا عن الجزء الذي لا تفسره العوامل التي درستها؟"),
    share,
    [
      L("Causes that were not measured, and the errors of measurement.", "أسباب لم تُقس، وأخطاء القياس."),
      L("A small share can still matter, and a large one does not show a cause.", "قد تكون النسبة الصغيرة مهمة، والنسبة الكبيرة لا تدل على السبب."),
    ],
  );
  method(
    "coefficients",
    (r) => r.analysis === "regression" && (find(r, "coefficients")?.rows.length ?? 0) > 2,
    L("What does the coefficient of one factor mean when the others are in the model?", "ماذا يعني معامل أحد العوامل عند وجود باقي العوامل في النموذج؟"),
    (i) => findingsOf(i.result, locale).filter((f) => !f.main).map(told),
    [
      L("It compares people who are alike in the other factors.", "يقارن بين أشخاص متساوين في باقي العوامل."),
      L("That is why it can differ from the simple correlation of the same factor.", "لذلك قد يختلف عن الارتباط البسيط لنفس العامل."),
    ],
  );
  method(
    "vif",
    (r) => r.analysis === "regression" && (find(r, "coefficients")?.rows.length ?? 0) > 2,
    L("Are your factors so alike that they disturb one another?", "هل العوامل متشابهة لدرجة أن بعضها يؤثر في تقدير بعض؟"),
    ({ result }) => {
      const t = find(result, "coefficients")!;
      return t.rows.map((r, i) => (cell(t, i, "vif") === null ? null : `${quote(r.label.names.join(" - "))}: ${facts(is("VIF", "vif", cell(t, i, "vif")))}`));
    },
    [L("A VIF near 1 means little overlap. Common guides call for attention above 5 or 10.", "إذا اقترب VIF من 1 فالتداخل قليل. والحدود الشائعة التي تستدعي الانتباه هي 5 أو 10."), L("Overlap makes the coefficients less certain. It does not make the whole model wrong.", "التداخل يقلل دقة المعاملات، ولا يعني أن النموذج كله خطأ.")],
  );
  method(
    "robust",
    (r) => r.robust === true && r.analysis !== "nested",
    L("What are robust standard errors, and why did you use them?", "ما الأخطاء المعيارية المتينة؟ ولماذا استخدمتها؟"),
    stats,
    [L("They allow the errors to spread unevenly.", "تسمح بأن يكون تشتت الأخطاء غير متساوٍ."), L("The coefficients stay the same. Only their errors, intervals and p-values change.", "المعاملات لا تتغير، وإنما تتغير أخطاؤها وفترات ثقتها وقيمها الاحتمالية.")],
  );
  const throughOthers = (r: DataAnalysisResult) => ["mediation", "pls", "sem"].includes(r.analysis) && has("indirect", "pls_indirect", "sem_indirect")(r);
  // PLS-SEM has a p for each route, and it decides when the interval has another level. Where the errors come from the formula it is all there is.
  const routes = used.map((i) => i.result).filter(throughOthers);
  const drawn = routes.filter((r) => !byFormula(r));
  const byP = drawn.map((r) => r.analysis === "pls" && !intervalDecides(r));
  method(
    "indirect",
    throughOthers,
    L("How did you test the indirect relationship, and can one round of answers show it?", "كيف اختبرت العلاقة غير المباشرة؟ وهل تكفي إجابات جُمعت مرة واحدة لإظهارها؟"),
    (i) => findingsOf(i.result, locale).filter((f) => f.key.startsWith("indirect:")).map(told),
    [
      ...(routes.some(keepsEveryone) ? [L("The model that keeps everybody who skipped an item draws no samples. Its errors come from the formula and p below .05 is the evidence of the route. The formula treats an indirect value as normally distributed, which is only roughly true.", `النموذج الذي يُبقي من ترك فقرة لا يعيد السحب من العينة. تأتي أخطاؤه المعيارية من المعادلة، والدليل على وجود المسار أن تكون القيمة الاحتمالية أقل من ${ltr(".05")}. وتفترض المعادلة أن القيمة غير المباشرة تتبع التوزيع الطبيعي، وهذا صحيح تقريبًا فقط.`)] : []),
      ...(routes.some(isOrdered) ? [L("For answers taken as an order, the errors come from the formula and p below .05 is the evidence of the route. The formula treats an indirect value as normally distributed, which is only roughly true.", `للإجابات المأخوذة كترتيب تأتي الأخطاء المعيارية من المعادلة، والدليل على وجود المسار أن تكون القيمة الاحتمالية أقل من ${ltr(".05")}. وتفترض المعادلة أن القيمة غير المباشرة تتبع التوزيع الطبيعي، وهذا صحيح تقريبًا فقط.`)] : []),
      ...(drawn.length > 0 ? [L("The interval comes from drawing the sample again many times, because an indirect value is not normally distributed.", "فترة الثقة محسوبة بإعادة المعاينة مرات كثيرة، لأن القيمة غير المباشرة لا تتبع التوزيع الطبيعي.")] : []),
      ...(byP.every(Boolean) ? [] : [L("An interval that leaves out zero is evidence of the route.", "إذا لم تشمل الفترة الصفر فهذا دليل على وجود المسار.")]),
      ...(byP.some(Boolean) ? [L("In PLS-SEM the interval has another level than the test, so p below .05 is the evidence of the route.", `في ${ltr("PLS-SEM")} مستوى فترة الثقة مختلف عن مستوى الاختبار، لذلك فالدليل على وجود المسار أن تكون القيمة الاحتمالية أقل من ${ltr(".05")}.`)] : []),
      L("The order of the variables comes from theory. Answers collected once cannot show what comes first.", "ترتيب المتغيرات مصدره النظرية، والإجابات التي جُمعت مرة واحدة لا تبين أيها يأتي أولًا."),
    ],
  );
  method(
    "routes",
    has("conditional_indirect"),
    L("How do you know that the indirect relationship changes, and not only that it is clear in one group and not in another?", "كيف عرفت أن العلاقة غير المباشرة تتغير، وليس فقط أنها واضحة عند بعض الناس وغير واضحة عند غيرهم؟"),
    stats,
    [
      L("One test compares the values with each other. An interval without zero beside one with zero is no such test.", "اختبار واحد يقارن القيم ببعضها. أما وجود فترة ثقة خالية من الصفر بجانب فترة تشمله فليس اختبارًا لذلك."),
      L("The reason in theory for this moderator and for the arrows that it changes, decided before the analysis.", "السبب النظري لاختيار هذا المتغير المعدِّل والأسهم التي يغيّرها، قبل إجراء التحليل."),
    ],
  );
  method(
    "moderation",
    kind("moderation"),
    L("What does the interaction mean in plain words?", "ماذا يعني التفاعل بكلمات بسيطة؟"),
    (i) => {
      const t = find(i.result, "conditional");
      return [...stats(i), ...(t?.rows.map((_, row) => `${L("When", "عندما يكون")} ${quote(i.result.model?.moderator ?? "")} ${L("is", "=")} ${ltr(num("w_value", cell(t, row, "w_value")))}: ${facts(is("B", "b", cell(t, row, "b")), pIs(cell(t, row, "p")))}`) ?? [])];
    },
    [L("Whether the relationship is stronger, weaker or the same at low and high values of the third column.", "هل العلاقة أقوى أو أضعف أو كما هي عند القيم المنخفضة والمرتفعة للمتغير الثالث."), L("The reason in theory for expecting that.", "السبب النظري لتوقع ذلك.")],
  );
  method(
    "pls",
    kind("pls"),
    L("Why PLS-SEM and not a covariance-based model such as in AMOS?", "لماذا PLS-SEM وليس نموذجًا قائمًا على التغاير كما في AMOS؟"),
    stats,
    [
      L("The aim: explaining and predicting the outcome, or testing a whole theory against the data.", "الهدف: تفسير النتيجة وتوقعها، أم اختبار نظرية كاملة أمام البيانات."),
      L("How each axis is formed from its items.", "كيف يتكون كل محور من فقراته."),
      L("A small sample alone is not a good reason.", "صغر العينة وحده ليس سببًا كافيًا."),
    ],
  );
  method(
    "method_bias",
    kind("method_bias"),
    L("The same people answered everything at one time. Could that alone explain your relationships?", "نفس الأشخاص أجابوا عن كل شيء في وقت واحد. هل يمكن أن يفسر هذا وحده العلاقات؟"),
    ({ result }) => {
      const { share, overlap } = biasChecks(result);
      return [named(L("Held by one factor", "ما يفسره عامل واحد"), share === null ? null : `${num("percent", share)}%`), overlap ? is("VIF", "vif", overlap.value) : null];
    },
    [
      L("What was done in the design: another source, time between the parts, different forms of answer.", "ما تم في التصميم: مصدر آخر، أو وقت بين الأجزاء، أو أشكال مختلفة للإجابة."),
      L("These checks can pass while the bias is strong.", "قد تمر النتيجة من هذه الفحوص مع وجود تحيز قوي."),
      L("How strong the bias would have to be to explain the weakest relationship.", "قوة التحيز التي تكفي لتفسير أضعف علاقة."),
    ],
  );
  const FIT = ["cfi", "tli", "rmsea", "srmr"];
  const isModelled = (r: DataAnalysisResult) => r.analysis === "sem" && has("sem_test")(r);
  const modelled = used.map((i) => i.result).filter(isModelled);
  const misfit = modelled.some((r) => !["rows", "impossible", "both"].includes(evidenceIn(r)) && fitsPoorly(r));
  method(
    "fit",
    isModelled,
    misfit
      ? L("Your model does not fit well enough by the usual guides. What can you still conclude from it?", "نموذجك لا يطابق البيانات بقدر كافٍ حسب الحدود المعتادة. ماذا يمكنك أن تستنتج منه رغم ذلك؟")
      : L("How well does your model fit the data, and could another model fit as well?", "ما مدى مطابقة نموذجك للبيانات؟ وهل يمكن أن يطابقها نموذج آخر بنفس القدر؟"),
    ({ result }) => {
      const [test, fit] = [find(result, "sem_test"), find(result, "sem_fit")];
      return [facts(`χ²(${num("df", cell(test, 0, "df"))}) = ${num("chi2", cell(test, 0, "chi2"))}`, pIs(cell(test, 0, "p"))), facts(...FIT.map((k) => is(k.toUpperCase(), "cfi", cell(fit, k, "value")))), isOrdered(result) ? named(L("Unbiased SRMR", "SRMR غير المتحيز"), num("cfi", cell(fit, "usrmr", "value"))) : null];
    },
    [
      ...(modelled.every(isOrdered) ? [] : [L("The usual guides, and that they are guides and not laws.", "الحدود المعتادة، مع أنها إرشادات وليست قوانين.")]),
      ...(modelled.some(isOrdered) ? [L("For answers taken as an order, only the guide of SRMR holds, and it is read from the unbiased one. Those of CFI, TLI and RMSEA come from maximum likelihood (Xia and Yang, 2019).", `للإجابات المأخوذة كترتيب يصلح حد ${ltr("SRMR")} وحده، ويُقرأ من المؤشر غير المتحيز، أما حدود ${ltr("CFI")} و${ltr("TLI")} و${ltr("RMSEA")} فوُضعت لطريقة الأرجحية العظمى ${ltr("(Xia & Yang, 2019)")}.`)] : []),
      L("Every change made to the model after seeing the data.", "كل تعديل تم على النموذج بعد رؤية البيانات."),
      L("A good fit does not show that the arrows point the right way.", "المطابقة الجيدة لا تدل على أن اتجاه الأسهم صحيح."),
    ],
    misfit ? "limitation" : undefined,
  );
  const doubted = used.map((i) => i.result).filter(testsGroups).some((r) => groupsDoubt(r) !== null);
  method(
    "groups_paths",
    testsGroups,
    doubted
      ? L("Do the axes mean the same in your groups, so that their relationships can be compared at all?", "هل للمحاور نفس المعنى في مجموعاتك حتى يمكن مقارنة علاقاتها أصلًا؟")
      : L("How do you know whether a relationship differs between your groups?", "كيف تعرف هل تختلف علاقة بين مجموعاتك؟"),
    ({ result }) => {
      const costs = find(result, "sem_group_changes");
      return [
        named(L("Equal loadings", "تساوي التشبعات"), facts(is("ΔCFI", "cfi", cell(costs, "loadings", "cfi_change")), is("ΔRMSEA", "rmsea", cell(costs, "loadings", "rmsea_change"))) || null),
        ...arrowTests(result).map((t) => `${t.label.names.join(L(" \u200e→\u200e ", " \u200f←\u200f "))}: ${facts(`Δχ²(${num("df", t.df)}) = ${num("chi2", t.chi2)}`, pIs(t.p))}`),
      ];
    },
    [
      L("The tests stand on equal loadings: an axis has to mean the same in the groups before its relationships are compared.", "الاختبارات مبنية على تساوي التشبعات: يجب أن يكون للمحور نفس المعنى في المجموعات قبل مقارنة علاقاته."),
      L("A clear relationship in one group and none in another does not show that the two differ. Only the test of the difference does.", "ظهور العلاقة في مجموعة وعدم ظهورها في أخرى لا يدل على أنهما مختلفتان. اختبار الفرق وحده يدل على ذلك."),
      L("No evidence of a difference does not prove that the relationships are the same.", "عدم وجود أدلة على فرق لا يثبت أن العلاقات متساوية."),
    ],
    doubted ? "limitation" : undefined,
  );
  method(
    "axes",
    has("pls_quality", "sem_quality"),
    L("How do you know that each axis measures one thing, and not the same thing as another axis?", "كيف تعرف أن كل محور يقيس شيئًا واحدًا، ولا يقيس نفس ما يقيسه محور آخر؟"),
    ({ result }) => {
      const [q, htmt] = [find(result, "pls_quality") ?? find(result, "sem_quality"), find(result, "htmt")];
      const htmt2 = find(result, "htmt2");
      return [
        ...rows(q, (i) => facts(is("CR", "rho_c", cell(q, i, "rho_c")), is("AVE", "ave", cell(q, i, "ave")))),
        ...(htmt?.rows.map((_, i) => `${rowName(htmt, i)}: ${facts(is("HTMT", "htmt", cell(htmt, i, "htmt")), ...(htmt2 ? [is("HTMT2", "htmt2", cell(htmt2, i, "htmt2"))] : []))}`) ?? []),
      ];
    },
    [L("Within an axis: composite reliability from 0.70 and AVE from 0.50 are the usual guides.", "داخل المحور: الحدود المعتادة هي 0.70 للثبات المركب و0.50 لمتوسط التباين المستخلص."), L("Between axes: HTMT and HTMT2 up to 0.90, or 0.85 when they must be clearly apart.", "بين المحاور: HTMT وHTMT2 حتى 0.90، أو 0.85 إذا كان يجب أن تكون متمايزة بوضوح.")],
  );
  method(
    "theories",
    kind("theories"),
    L("Could it be that neither of the two theories is right?", "هل يمكن أن تكون النظريتان غير صحيحتين معًا؟"),
    ({ result }) => {
      const t = find(result, "theory_support");
      return result.theories?.map((x, i) => `${L("Support of the data, compared with no theory", "تأييد البيانات مقارنة بعدم وجود نظرية")}: ${quote(x.name)} ${ltr(num("bf_u", cell(t, i, "bf_u")))}`) ?? [];
    },
    [L("A theory can win over the other and still describe the data badly.", "قد تتفوق نظرية على الأخرى وتظل لا تصف البيانات جيدًا."), L("Where each theory comes from, and that both were written before seeing the data.", "مصدر كل نظرية، وأنهما كُتبتا قبل رؤية البيانات.")],
  );
  method(
    "cause_map",
    kind("cause_map"),
    L("How do you know that no cause is missing from your map?", "كيف تعرف أن خريطتك لا ينقصها سبب؟"),
    (i) => {
      const t = find(i.result, "hidden_limit");
      return [...stats(i), ...(t?.rows.map((r, row) => (cell(t, row, "times_gone") === null ? null : L(`A missing cause would have to be ${num("times_gone", cell(t, row, "times_gone"))} times as strong as ${quote(r.label.names[0])} for the result to vanish`, `لتختفي النتيجة يجب أن تكون قوة السبب الناقص ${num("times_gone", cell(t, row, "times_gone"))} مرة من قوة ${quote(r.label.names[0])}`))) ?? [])];
    },
    [L("It cannot be known from the data. The map rests on theory and earlier studies.", "لا يمكن معرفة ذلك من البيانات، فالخريطة مبنية على النظرية والدراسات السابقة."), L("How strong a missing cause would have to be to change the conclusion.", "ما القوة التي يحتاجها السبب الناقص ليغير الاستنتاج.")],
  );
  method(
    "agreement",
    kind("agreement"),
    L("Why did you not simply subtract one answer from the other?", "لماذا لم تطرح إجابة أحدهما من إجابة الآخر ببساطة؟"),
    (i) => findingsOf(i.result, locale).map(told),
    [L("A difference hides where both stand: two low answers and two high ones both give zero.", "الفرق يخفي موقع الاثنين: إجابتان منخفضتان وإجابتان مرتفعتان تعطيان صفرًا في الحالتين."), L("What the result says along agreement, and what it says along disagreement.", "ماذا تقول النتيجة عند الاتفاق، وماذا تقول عند الاختلاف.")],
  );
  method(
    "turning",
    kind("turning"),
    L("You looked for the best place of a turning point. Does the search itself not create one?", "بحثت عن أفضل مكان لنقطة التحول. ألا يصنع البحث نفسه نقطة غير موجودة؟"),
    stats,
    [L("The p-value allows for the search, because it is calculated by repeating the search on random samples.", "القيمة الاحتمالية تراعي البحث، لأنها محسوبة بتكراره على عينات عشوائية."), L("The interval shows how well the place is known.", "فترة الثقة تبين مدى دقة تحديد المكان.")],
  );
  method(
    "importance",
    kind("importance"),
    L("How did you put the factors in order of importance?", "كيف رتبت العوامل حسب أهميتها؟"),
    ({ result }) => {
      const t = find(result, "importance");
      return t?.rows.map((r, i) => (r.label.key === "together" ? null : `${quote(r.label.names.join(" - "))}: ${ltr(`${num("share_percent", cell(t, i, "share_percent"))}%`)}`)) ?? [];
    },
    [L("Each share is the average of what the factor adds in every possible order.", "نصيب كل عامل هو متوسط ما يضيفه في كل ترتيب ممكن."), L("The shares belong to this list of factors, and change with it.", "الأنصبة تخص هذه القائمة من العوامل وتتغير بتغيرها.")],
  );
  method(
    "prediction",
    kind("prediction"),
    L("How well would your model do with people it has never seen?", "ما مدى نجاح نموذجك مع أشخاص لم يرهم من قبل؟"),
    ({ result }) => {
      const t = find(result, "prediction");
      return [["same_people", L("The same people", "نفس الأشخاص")], ["new_people", L("People held out", "أشخاص تم إخفاؤهم")]].map(([row, name]) => `${name}: ${join(facts(is("R²", "r2", cell(t, row, "r2"))), named(L("mean error", "متوسط الخطأ"), num("mae", cell(t, row, "mae"))))}`);
    },
    [L("Why the second number is usually lower: a model learns some chance details of its own sample.", "لماذا يكون الرقم الثاني أقل عادة: النموذج يتعلم بعض تفاصيل عينته التي ظهرت بالصدفة."), L("The held-out people still come from the same sample, not from another place.", "الأشخاص الذين تم إخفاؤهم من نفس العينة، وليسوا من مكان آخر.")],
  );
  const noted = (r: DataAnalysisResult, code: string) => r.notes.find((n) => n.code === code)?.detail.key ?? null;
  method(
    "logistic",
    kind("logistic"),
    L("What does an odds ratio mean in your result, and how well does the model tell the two answers apart?", "ماذا تعني نسبة الأرجحية في نتيجتك؟ وما مدى قدرة النموذج على التمييز بين الإجابتين؟"),
    (i) => {
      const [counts, table, auc, hosmer] = ["logit_counts", "classification", "auc", "hosmer"].map((id) => find(i.result, id));
      const sizes = counts?.rows.map((_, row) => cell(counts, row, "percent") ?? 0) ?? [];
      const percent = (v: number | null) => (v === null ? null : `${num("percent", v)}%`);
      return [
        ...findingsOf(i.result, locale).map(told),
        named(L("People the model places correctly", "نسبة من صنفهم النموذج تصنيفًا صحيحًا"), percent(cell(table, "total", "correct_percent"))),
        named(L("Correct if everyone were given the more common answer", "النسبة الصحيحة لو أُعطي الجميع الإجابة الأكثر شيوعًا"), sizes.length > 0 ? percent(Math.max(...sizes)) : null),
        named(L("Area under the ROC curve", "المساحة تحت منحنى ROC"), auc ? facts(num("value", cell(auc, 0, "value")), range(auc, 0, "value")) : null),
        named(L("Hosmer and Lemeshow's test", "اختبار هوزمر وليمشو"), pIs(cell(hosmer, 0, "p"))),
      ];
    },
    [
      L("It compares odds, not chances: an odds ratio of 2 does not mean twice as likely.", "تقارن الأرجحية وليس الاحتمال: النسبة 2 لا تعني أن الاحتمال تضاعف."),
      L("Correct placements mean little until they are compared with giving everyone the more common answer.", "نسبة التصنيف الصحيح لا تفيد وحدها، بل بعد مقارنتها بإعطاء الجميع الإجابة الأكثر شيوعًا."),
      L("An area of 0.5 is no better than chance.", "المساحة 0.5 ليست أفضل من التخمين."),
    ],
  );
  method(
    "interaction",
    has("simple_effects"),
    L("You compared by two groupings together. What does that show that two separate comparisons would not?", "قارنت حسب تصنيفين معًا. ماذا يبين ذلك ولا تبينه مقارنتان منفصلتان؟"),
    (i) => {
      const t = find(i.result, "simple_effects")!;
      const inside = t.rows.map(({ label }, row) => `${L(`${quote(label.names[0])} among ${quote(label.names[1])}`, `${quote(label.names[0])} داخل ${quote(label.names[1])}`)}: ${facts(pIs(cell(t, row, "p")))}`);
      return [...stats(i), ...inside];
    },
    [
      L("Whether the difference by one grouping changes from one group of the other to the next.", "هل يتغير الفرق حسب أحد التصنيفين من فئة إلى أخرى في التصنيف الآخر."),
      L("When it changes, the difference has to be told for each group, not once for everyone.", "إذا كان يتغير، فيجب ذكر الفرق في كل فئة وليس مرة واحدة للجميع."),
      L("One group with p below .05 and another above it does not show that the two differ. The test of the interaction asks that.", "وجود دلالة في فئة وعدم وجودها في أخرى لا يدل على اختلاف الفئتين، فاختبار التفاعل هو الذي يجيب عن ذلك."),
    ],
  );
  method(
    "covariate",
    has("slopes_check"),
    L("Why did you hold another measure constant, and was that allowed here?", "لماذا ثبّت متغيرًا آخر عند المقارنة؟ وهل كان ذلك مناسبًا لبياناتك؟"),
    (i) => {
      const [t, means] = [find(i.result, "slopes_check")!, find(i.result, "adjusted_means")];
      const plain = find(i.result, "cell_stats");
      return [
        ...stats(i),
        ...t.rows.map(({ label }, row) => `${L(`Does the line of ${quote(label.names[0])} differ between the groups?`, `هل يختلف ميل ${quote(label.names[0])} بين المجموعات؟`)} ${facts(pIs(cell(t, row, "p")))}`),
        ...rows(means, (row) => {
          const before = cell(plain, means!.rows[row].label.key, "mean");
          return join(before === null ? null : named(L("mean", "المتوسط"), num("mean", before)), named(L("adjusted mean", "المتوسط المعدل"), num("mean", cell(means, row, "mean"))));
        }),
      ];
    },
    [
      L("The measure was chosen from theory, before the results, and the grouping could not have changed it.", "المتغير المثبّت اختير من النظرية قبل النتائج، ولا يمكن أن يكون التصنيف قد أثر فيه."),
      L("Its line should have about the same slope in every group. A p-value above .05 there is no sign of a problem, and not a guarantee.", "يجب أن يكون ميله متقاربًا في كل المجموعات. وعدم الدلالة هنا يعني عدم ظهور مشكلة، وليس ضمانًا."),
      L("Holding a measure constant does not make groups equal that were not formed by chance.", "التثبيت لا يجعل المجموعات متكافئة إذا لم توزع عشوائيًا."),
    ],
  );
  method(
    "find_factors",
    kind("find_factors"),
    L("How did you decide the number of axes behind the items, and which item belongs where?", "كيف حددت عدد المحاور وراء الفقرات؟ وكيف عرفت إلى أي محور تنتمي كل فقرة؟"),
    ({ result }) => {
      const [kmo, variance, loadings] = ["kmo", "factor_variance", "factor_loadings"].map((id) => find(result, id));
      const kept = loadings?.columns.filter((c) => /^factor\d+$/.test(c.key)).length ?? 0;
      return [
        kmo ? facts(is("KMO", "kmo", cell(kmo, 0, "kmo")), `Bartlett χ²(${num("df", cell(kmo, 0, "df"))}) = ${num("chi2", cell(kmo, 0, "chi2"))}`, pIs(cell(kmo, 0, "p"))) : null,
        kept > 0 ? named(L("Axes kept", "عدد المحاور المستخرجة"), String(kept)) : null,
        named(L("Suggested by parallel analysis", "العدد الذي يقترحه التحليل الموازي"), noted(result, "parallel_count")),
        named(L("Eigenvalues above 1", "عدد الجذور الكامنة الأكبر من 1"), noted(result, "kaiser_count")),
        kept > 0 && cell(variance, kept - 1, "extracted_cum_percent") !== null ? named(L("Variance explained by the axes together", "التباين الذي تفسره المحاور معًا"), `${num("percent", cell(variance, kept - 1, "extracted_cum_percent"))}%`) : null,
      ];
    },
    [
      L("Parallel analysis compares the data with random numbers. The rule of eigenvalues above 1 often keeps too many.", "التحليل الموازي يقارن البيانات بأرقام عشوائية، أما قاعدة الجذر الأكبر من 1 فكثيرًا ما تُبقي عددًا زائدًا."),
      L("What was done with items that load on two axes, or on none.", "ماذا فعلت بالفقرات التي تشبعت على محورين أو لم تتشبع على أي محور."),
      L("The names of the axes are the researcher's reading, and a new sample should confirm them.", "أسماء المحاور من تفسير الباحث، وينبغي تأكيدها على عينة جديدة."),
    ],
  );
  method(
    "checkup",
    kind("checkup"),
    L("Did you check the conditions of the regression, and does one person carry the result?", "هل تحققت من شروط الانحدار؟ وهل تعتمد النتيجة على شخص واحد؟"),
    ({ result }) => {
      const [checks, without] = [find(result, "assumption_checks"), find(result, "without_one")];
      const name: Record<string, string> = { even_spread: L("Even spread of the errors", "تساوي تشتت الأخطاء"), straight_line: L("A straight line is enough", "كفاية الخط المستقيم"), bell_shape: L("Normal errors", "اعتدالية الأخطاء") };
      return [
        ...(checks?.rows.map(({ label }, i) => (name[label.key] ? named(name[label.key], pIs(cell(checks, i, "p"))) : null)) ?? []),
        ...rows(without, (i) => L(`B between ${num("b", cell(without, i, "b_lowest"))} and ${num("b", cell(without, i, "b_highest"))} when any one person is left out`, `عند حذف أي شخص واحد تتراوح قيمة ${ltr("B")} بين ${ltr(num("b", cell(without, i, "b_lowest")))} و${ltr(num("b", cell(without, i, "b_highest")))}`)),
      ];
    },
    [
      L("A small p-value here is a sign of a problem. A large one is no sign of one, and not a guarantee.", "القيمة الاحتمالية الصغيرة هنا علامة على وجود مشكلة، والكبيرة تعني عدم ظهور مشكلة وليست ضمانًا."),
      L("What was done about a condition that did not hold.", "ماذا فعلت إذا لم يتحقق أحد الشروط."),
      L("Nobody is left out only because they pull the line.", "لا يُحذف أحد لمجرد أنه يؤثر في الخط."),
    ],
  );
  const isSound = (r: DataAnalysisResult) => !["rows", "impossible", "both"].includes(doubtIn(r) ?? "");
  const FEW_PLACES = ["few_places_behind", "few_places_whole"];
  /** What the result itself says of errors by place that rest on too few places. */
  const fewPlaces = (r: DataAnalysisResult): string[] => {
    const all = r.notes.filter((n) => !FEW_PLACES.includes(n.code));
    if (!hasErrorsByPlace(r) || all.length === r.notes.length) return [];
    const said = ({ paragraphs, footnotes }: ReturnType<typeof buildReport>) => [...paragraphs, ...footnotes];
    const others = said(buildReport({ ...r, notes: all }, locale));
    return said(buildReport(r, locale)).filter((text) => !others.includes(text));
  };
  method(
    "by_place",
    hasErrorsByPlace,
    L("Why did you calculate errors that take each place as one piece?", "لماذا حسبت أخطاء معيارية تعتبر كل مكان قطعة واحدة؟"),
    ({ result }) => {
      const [model, place] = ["nested_coefficients", "nested_by_place"].map((id) => find(result, id));
      return [...fewPlaces(result).map((text) => ({ text, is: "describes" as const, limit: true as const })), ...rows(place, (i) => join(named(L("standard error of the model", "الخطأ المعياري في النموذج"), num("se", cell(model, i, "se"))), named(L("with each place as one piece", "باعتبار كل مكان قطعة واحدة"), num("se", cell(place, i, "se"))), named(L("degrees of freedom", "درجات الحرية"), num("df", cell(place, i, "df")))))];
    },
    [
      L("The model gives every place the same line. Where a factor matters more in some places than in others, its own errors come out too small.", "النموذج يعطي كل الأماكن الخط نفسه. فإذا كان أثر أحد العوامل أكبر في بعض الأماكن، خرجت أخطاؤه المعيارية أصغر من اللازم."),
      L("The coefficients stay the same. Only their errors, intervals and p-values are another way to count.", "المعاملات لا تتغير، وإنما تتغير طريقة حساب أخطائها وفترات ثقتها وقيمها الاحتمالية."),
      L("They rest on the number of places, not of people. With few degrees of freedom they say little.", "تعتمد هذه الأخطاء على عدد الأماكن لا على عدد الأفراد. ومع درجات حرية قليلة لا تقول الكثير."),
    ],
    used.some(({ result: r }) => isSound(r) && fewPlaces(r).length > 0) ? "limitation" : undefined,
  );
  method(
    "nested",
    kind("nested"),
    L("Your people come from the same places. Why does an ordinary regression not suit them?", "أفراد عينتك ينتمون إلى أماكن مشتركة. لماذا لا يناسبهم الانحدار العادي؟"),
    ({ result }) => {
      const [places, share, plain] = ["places", "place_share", "nested_ordinary"].map((id) => find(result, id));
      return [
        join(named(L("Places", "عدد الأماكن"), num("n", cell(places, 0, "places"))), named(L("cases", "عدد الحالات"), num("n", cell(places, 0, "n")))),
        facts(is("ICC", "icc", cell(share, 0, "icc")), range(share, 0, "icc"), pIs(cell(share, 0, "p"))),
        ...rows(plain, (i) => join(named(L("standard error in an ordinary regression", "الخطأ المعياري في الانحدار العادي"), num("se", cell(plain, i, "se_plain"))), named(L("allowing for the place", "مع مراعاة المكان"), num("se", cell(plain, i, "se_nested"))))),
      ];
    },
    [
      L("People of one place are more alike, so each adds less new information than a person chosen alone.", "أفراد المكان الواحد أكثر تشابهًا، فيضيف كل منهم معلومات أقل ممن اختير منفردًا."),
      L("ICC: the part of the differences that lies between the places.", "معنى ICC: الجزء الواقع بين الأماكن من مجموع الاختلافات."),
      L("The number of places matters more than the number of people for what is said about places.", "عند الحديث عن الأماكن يهم عددها أكثر من عدد الأفراد."),
    ],
  );
  method(
    "growth",
    kind("growth"),
    L("Did everyone change in the same way, and is a straight line a fair picture of the change?", "هل تغير الجميع بنفس الطريقة؟ وهل يصف الخط المستقيم هذا التغير جيدًا؟"),
    (i) => {
      const [spread, line, people] = ["growth_spread", "growth_line", "growth_people"].map((id) => find(i.result, id));
      const count = (key: string) => { const n = cell(people, "total", key); return n === null ? null : num("n", n); };
      return [
        ...findingsOf(i.result, locale).map(told),
        named(L("Differences between people in the change", "اختلاف الأشخاص في مقدار التغير"), cell(spread, "step", "sd") === null ? null : [is("SD", "sd", cell(spread, "step", "sd")), pIs(cell(spread, "step", "p"))].filter(Boolean).join(", ")),
        named(L("Test of the straight line", "اختبار كفاية الخط المستقيم"), pIs(cell(line, 0, "p"))),
        join(named(L("Clearly up", "ارتفاع واضح"), count("up")), named(L("not clear", "غير واضح"), count("unclear")), named(L("clearly down", "انخفاض واضح"), count("down"))) || null,
      ];
    },
    [
      L("The average line can hide people who go the other way.", "الخط المتوسط قد يخفي أشخاصًا تغيروا في الاتجاه المعاكس."),
      L("Without a comparison group, time itself or being measured again may explain the change.", "بدون مجموعة مقارنة قد يكون مرور الوقت أو تكرار القياس هو سبب التغير."),
      L("What happened to people who missed one of the times.", "ماذا حدث لمن غاب عن أحد القياسات."),
    ],
  );
  method(
    "missing_answers",
    kind("missing_answers"),
    L("You filled in missing answers. Is that not inventing data?", "عوّضت الإجابات الناقصة. أليس هذا اختراعًا للبيانات؟"),
    ({ result }) => {
      const [columns, model, t, left, little] = ["missing_columns", "missing_model", "missing_coefficients", "missing_left_out", "little"].map((id) => find(result, id));
      return [
        ...(columns?.rows.map(({ label }, i) => (cell(columns, i, "gone") ? `${quote(label.names.join(" - "))}: ${join(L(`${num("n", cell(columns, i, "gone"))} missing`, `عدد الناقص ${num("n", cell(columns, i, "gone"))}`), ltr(`${num("percent", cell(columns, i, "gone_percent"))}%`))}` : null)) ?? []),
        named(L("Copies of the filled-in data", "عدد نسخ التعويض"), noted(result, "copies")),
        join(named(L("Cases with filling in", "الحالات مع التعويض"), num("n", cell(model, "filled", "n"))), named(L("without it", "بدون تعويض"), num("n", cell(model, "left_out", "n")))),
        ...rows(t, (i) => join(named(L("with filling in", "مع التعويض"), facts(is("B", "b", cell(t, i, "b")), pIs(cell(t, i, "p")))), named(L("without it", "بدون تعويض"), facts(is("B", "b", cell(left, t!.rows[i].label.key, "b")), pIs(cell(left, t!.rows[i].label.key, "p")))))),
        named(L("Little's test", "اختبار ليتل"), pIs(cell(little, 0, "p"))),
      ];
    },
    [
      L("The answers are filled in many times, and the differences between the copies make the result less certain, as they should.", "تُعوَّض الإجابات مرات كثيرة، ويزيد اختلاف النسخ من عدم اليقين في النتيجة كما ينبغي."),
      L("The assumption: what is missing can be explained by the columns that were used.", "الافتراض: يمكن تفسير النقص بالأعمدة المستخدمة في التعويض."),
      L("Whether the conclusion is the same without filling in.", "هل يبقى الاستنتاج كما هو بدون تعويض."),
    ],
  );
  method(
    "profiles",
    kind("profiles"),
    L("How do you know that these groups of people are real, and why this number of them?", "كيف تعرف أن هذه الأنواع من الأشخاص حقيقية؟ ولماذا هذا العدد بالذات؟"),
    (i) => {
      const [fit, sizes] = [find(i.result, "profile_fit"), find(i.result, "profile_sizes")];
      return [
        ...(fit?.rows.map((_, row) => `${L("Number of groups", "عدد الأنواع")} ${row + 1}: ${facts(is("BIC", "bic", cell(fit, row, "bic")), is("Entropy", "entropy", cell(fit, row, "entropy")))}`) ?? []),
        ...stats(i),
        sizes ? named(L("People in the smallest group", "عدد أفراد أصغر نوع"), num("n", Math.min(...sizes.rows.map((_, row) => cell(sizes, row, "n") ?? Infinity)))) : null,
      ];
    },
    [
      L("The method always finds groups. They are a summary of the answers, and may be parts of one gradual difference.", "الطريقة تجد أنواعًا دائمًا، فهي تلخيص للإجابات وقد تكون أجزاء من اختلاف متدرج واحد."),
      L("The number rests on the lowest BIC, the test against one group fewer, the size of the smallest group, and whether the groups make sense.", "العدد مبني على أقل قيمة BIC، والمقارنة بعدد أقل بواحد، وحجم أصغر نوع، ووجود معنى واضح للأنواع."),
      L("A new sample is needed to see whether the same groups come back.", "يلزم فحص عينة جديدة لمعرفة هل تظهر نفس الأنواع مرة أخرى."),
    ],
  );
  method(
    "shake",
    kind("shake"),
    L("Would another reasonable choice in the analysis have changed your result?", "هل كان اختيار آخر معقول في التحليل سيغير نتيجتك؟"),
    ({ result }) => {
      const [ways, counts] = [find(result, "shake"), find(result, "shake_choices")];
      const unsure = unsureWays(result);
      const doubtful = ways?.rows.filter((r) => unsure(r.label.key)).length ?? 0;
      const count = (key: string) => (cell(counts, "all_ways", key) === null ? null : String(cell(counts, "all_ways", key)));
      return [
        result.shake?.reason.trim() ? L(`The reason you wrote for the main choice: ${result.shake.reason.trim()}`, `السبب الذي كتبته للاختيار الأساسي: ${result.shake.reason.trim()}`) : null,
        join(named(L("Ways of analysis, with the main one", "عدد طرق التحليل ومنها الأساسية"), count("ways")), named(L("same result", "نفس النتيجة"), count("same_result")), named(L("another result", "نتيجة أخرى"), count("other_result")), count("not_calculated") === "0" ? null : named(L("not calculated", "تعذر حسابها"), count("not_calculated"))),
        doubtful > 0 ? { text: named(L("Ways with an unsure interval, because many repeated samples could not be calculated", "طرق فترة الثقة فيها غير مؤكدة، لأن كثيرًا من العينات المعادة تعذر حسابه"), String(doubtful))!, limit: true as const } : null,
        named(L("The main way", "الطريقة الأساسية") + (ways && unsure(ways.rows[0].label.key) ? L(" (unsure)", " (غير مؤكدة)") : ""), ways ? [num("estimate", cell(ways, 0, "estimate")), range(ways, 0, "estimate"), pIs(cell(ways, 0, "p"))].filter(Boolean).join(", ") : null),
      ];
    },
    [
      L("Why the main way was chosen, and that it was chosen before the others were seen.", "لماذا اخترت الطريقة الأساسية، وأنك اخترتها قبل رؤية الطرق الأخرى."),
      L("Every way is reported, also those that lead to another result.", "تُذكر كل الطرق، حتى التي تصل إلى نتيجة أخرى."),
      L("All the ways use the same people, or nearly the same, so they add no new evidence.", "كل الطرق تستخدم نفس الأشخاص تقريبًا، فلا تضيف دليلًا جديدًا."),
    ],
    used.some(({ result: r }) => r.analysis === "shake" && isSound(r) && find(r, "shake")?.rows.some((row) => unsureWays(r)(row.label.key))) ? "limitation" : undefined,
  );
  method(
    "experts",
    has("content_items"),
    L("How did you use the opinion of the experts to keep, reword or drop an item?", "كيف استخدمت رأي المحكمين في إبقاء الفقرة أو تعديل صياغتها أو حذفها؟"),
    ({ result }) => {
      const [t, all] = [find(result, "content_items"), find(result, "content_scale")];
      return [
        ...rows(t, (i) => join(L(`${num("accepted", cell(t, i, "accepted"))} of ${num("experts", cell(t, i, "experts"))} experts approved`, `وافق ${num("accepted", cell(t, i, "accepted"))} من ${num("experts", cell(t, i, "experts"))}`), facts(is("CVR", "cvr", cell(t, i, "cvr"))), cell(t, i, "needed") === null ? null : named(L("needed to beat guessing", "العدد اللازم لتجاوز التخمين"), num("needed", cell(t, i, "needed"))))),
        all ? named(L("Average approval of all items", "متوسط الموافقة على كل الفقرات"), `${num("accepted_percent", cell(all, 0, "accepted_percent"))}%`) : null,
      ];
    },
    [
      L("Who the experts are, and why they can judge this subject.", "من المحكمون، ولماذا هم مؤهلون للحكم في هذا الموضوع."),
      L("What was changed after their comments.", "ما الذي تغير بعد ملاحظاتهم."),
      L("Approval by experts concerns the content. How people answer the items needs a check of its own.", "موافقة المحكمين تخص المحتوى، أما إجابات الناس عن الفقرات فتحتاج إلى فحص مستقل."),
    ],
  );
  const weak = used.some((i) => agreesWeakly(i.result));
  method(
    "raters",
    (r) => r.analysis === "readers" || (r.analysis === "raters" && has("kappa", "fleiss", "kendall_w", "icc")(r)),
    weak
      ? L("The agreement of your raters is weak, or may be weak. What does that mean for your results?", "الاتفاق بين المحكمين ضعيف، أو قد يكون ضعيفًا. ماذا يعني ذلك لنتائجك؟")
      : L("How do you know that the judgement does not depend on who gave it?", "كيف تعرف أن الحكم لا يتوقف على الشخص الذي أعطاه؟"),
    (i) => {
      const [icc, one, two] = [find(i.result, "icc"), find(i.result, "kappa") ?? find(i.result, "fleiss"), find(i.result, "readers")];
      const ICC: [string, string][] = [
        ["exact_single", L("The same mark, one rater", "نفس الدرجة، محكم واحد")],
        ["exact_average", L("The same mark, average of the raters", "نفس الدرجة، متوسط المحكمين")],
        ["alike_single", L("The same order, one rater", "نفس الترتيب، محكم واحد")],
        ["alike_average", L("The same order, average of the raters", "نفس الترتيب، متوسط المحكمين")],
      ];
      return [
        ...findingsOf(i.result, locale).map(told),
        ...(icc ? ICC.map(([key, name]) => (cell(icc, key, "icc") === null ? null : named(name, facts(is("ICC", "icc", cell(icc, key, "icc")), range(icc, key, "icc"))))) : []),
        cell(one, 0, "agree_percent") === null ? null : named(L("Same judgement", "نسبة الأحكام المتطابقة"), `${num("agree_percent", cell(one, 0, "agree_percent"))}%`),
        cell(one, 0, "luck_percent") === null ? null : named(L("Expected by chance", "النسبة المتوقعة بالصدفة"), `${num("luck_percent", cell(one, 0, "luck_percent"))}%`),
        ...rows(two, (row) => named(L("same judgement", "نسبة الأحكام المتطابقة"), `${num("percent", cell(two, row, "agreed"))}%`) ?? ""),
      ];
    },
    [
      L("They judged separately, with the same written rules.", "كل شخص حكم منفردًا، وبنفس القواعد المكتوبة."),
      L("Why this measure suits the kind of judgement: names, ordered steps or amounts.", "لماذا يناسب هذا المقياس نوع الحكم: تصنيفات أو درجات مرتبة أو كميات."),
      L("Agreement does not show that the judgement is right.", "الاتفاق لا يدل على أن الحكم صحيح."),
      L("What was done with the cases they judged differently.", "ماذا فعلت بالحالات التي اختلفوا فيها."),
    ],
    weak ? "limitation" : undefined,
  );
  method(
    "outcomes",
    kind("outcomes"),
    L("You tested several outcomes at once. How did you allow for the number of tests?", "اختبرت عدة نواتج معًا. كيف راعيت عدد الاختبارات؟"),
    (i) => {
      const t = find(i.result, "outcome_tests") ?? find(i.result, "outcome_relations");
      return [...stats(i), ...rows(t, (row) => join(named(L("before", "قبل التعديل"), pIs(cell(t, row, "p"))), named(L("after Holm", "بعد هولم"), pIs(cell(t, row, "p_holm")))))];
    },
    [
      L("The more tests, the larger the chance that one is significant by accident. Holm's method keeps that chance within .05 for all of them together.", "كلما زادت الاختبارات زاد احتمال ظهور دلالة بالصدفة. وطريقة هولم تبقي هذا الاحتمال ضمن 0.05 لها جميعًا."),
      L("Every outcome that was tested is reported, not only the significant ones.", "تُذكر كل النواتج التي اختُبرت، وليس الدالة منها فقط."),
      L("Which outcome was the main one before the results were seen.", "ما الناتج الأساسي الذي حددته قبل رؤية النتائج."),
    ],
  );
  method(
    "steadiness",
    kind("steadiness"),
    L("How do you know that the questionnaire measures steadily?", "كيف تعرف أن الاستبيان يقيس بثبات؟"),
    ({ result }) => {
      const [omega, halves, twice, icc] = ["omega", "halves", "twice", "twice_icc"].map((id) => find(result, id));
      return [
        omega ? join(named(L("Omega", "أوميغا"), num("omega", cell(omega, 0, "omega"))), range(omega, 0, "omega"), named(L("Cronbach's alpha", "ألفا كرونباخ"), num("alpha", cell(omega, 0, "alpha")))) : null,
        halves ? named(L("Odd items against even items (Spearman-Brown)", "الفقرات الفردية مقابل الزوجية (سبيرمان-براون)"), num("r", cell(halves, "odd_even", "spearman_brown_unequal"))) : null,
        twice ? named(L("The same people twice", "نفس الأشخاص مرتين"), `r = ${num("r", cell(twice, 0, "r"))}`) : null,
        icc ? join(named("ICC", num("icc", cell(icc, 0, "icc"))), range(icc, 0, "icc")) : null,
      ];
    },
    [
      L("Omega does not need the items to weigh the same, and alpha does.", "أوميغا لا تشترط أن يكون وزن الفقرات متساويًا، أما ألفا فتشترط ذلك."),
      L("With two times: how long the gap was, and why the thing measured should not change in it.", "عند التطبيق مرتين: كم كانت المدة بينهما، ولماذا لا يُتوقع أن يتغير ما نقيسه خلالها."),
      L("A steady questionnaire can still measure the wrong thing, so validity needs evidence of its own.", "الاستبيان الثابت قد يقيس شيئًا آخر، لذلك يحتاج الصدق إلى دليل خاص به."),
    ],
  );
  method(
    "manova",
    kind("manova"),
    L("Why did you test the results together, and not each on its own?", "لماذا اختبرت النتائج معًا، وليس كل نتيجة وحدها؟"),
    ({ result }) => findingsOf(result, locale).filter((f) => f.main || f.clear).map(told),
    [
      L("The results are sides of one thing, and the hypothesis is about that thing.", "النتائج جوانب لشيء واحد، والفرضية تسأل عن هذا الشيء."),
      L("Which of the tests was used, and why that one.", "أي الاختبارات استُخدم، ولماذا هذا الاختبار."),
      L("The groups are compared as they are: their sizes and how equally the results are spread in them.", "حجم كل مجموعة، ومدى تساوي انتشار النتائج في المجموعات."),
      L("A clear result together does not say in which result, or between which groups.", "وضوح النتيجة معًا لا يحدد في أي نتيجة، ولا بين أي مجموعات."),
    ],
  );
  method(
    "pair_links",
    kind("pair_links"),
    L("How do you know that the relationship differs between the two people of a pair?", "كيف تعرف أن العلاقة تختلف بين طرفي الزوج؟"),
    ({ result }) => findingsOf(result, locale).filter((f) => f.main).map(told),
    [
      L("The two relationships were compared with each other in one test. That one is clear and the other is not would show nothing.", "قورنت العلاقتان ببعضهما في اختبار واحد. أما أن تكون إحداهما واضحة والأخرى غير واضحة فلا يثبت شيئًا."),
      L("Why the two people of a pair cannot be counted as two separate people.", "لماذا لا يُحسب طرفا الزوج كشخصين منفصلين."),
      L("Whether the questions mean the same to both, because the comparison is in the units of the answers.", "هل تعني الأسئلة الشيء نفسه للطرفين، لأن المقارنة بوحدات الإجابات."),
    ],
  );
  method(
    "mixed_design",
    kind("mixed_design"),
    L("How do you know that the change comes from what was done with the group?", "كيف تعرف أن التغير سببه ما حدث مع المجموعة؟"),
    ({ result }) => {
      const [stats, gaps] = [find(result, "mixed_stats"), find(result, "mixed_gaps")];
      const first = gaps?.rows[0]?.label.names[0];
      return [
        ...findingsOf(result, locale).filter((f) => f.main || f.key.startsWith("change:")).map(told),
        ...(stats?.rows.flatMap((r, i) => (r.label.names.length > 1 ? [named(r.label.names.join(" - "), facts(is("M", "mean", cell(stats, i, "mean")), is("SD", "sd", cell(stats, i, "sd"))))] : [])) ?? []),
        ...(gaps?.rows.flatMap((r, i) => (r.label.names[0] === first ? [named(L(`Gap at the start (${r.label.names.join(" - ")})`, `الفرق في البداية (${r.label.names.join(" - ")})`), pIs(cell(gaps, i, "p")))] : [])) ?? []),
      ];
    },
    [
      L("The result to read is the change that differs between the groups, not the change of one group alone.", "النتيجة المهمة هي اختلاف التغير بين المجموعات، وليس تغير مجموعة واحدة."),
      L("How people were placed in the groups. Without chance assignment, other reasons stay possible.", "كيف تم توزيع الأشخاص على المجموعات. فبدون توزيع عشوائي تبقى أسباب أخرى ممكنة."),
      L("What else happened to the groups between the times.", "ما الذي حدث للمجموعات أيضًا بين المرات."),
    ],
  );
  method(
    "blocks",
    kind("blocks"),
    L("Why did the factors enter in this order?", "لماذا دخلت العوامل بهذا الترتيب؟"),
    (i) => findingsOf(i.result, locale).filter((f) => f.key.startsWith("step:")).map(told),
    [
      L("The order comes from theory or earlier studies, and was set before the results were seen.", "الترتيب مبني على نظرية أو دراسات سابقة، وتم تحديده قبل رؤية النتائج."),
      L("What a step adds depends on what entered before it.", "ما تضيفه الخطوة يعتمد على ما دخل قبلها."),
      L("Whether the added part is large enough to matter, not only significant.", "هل الجزء المضاف كبير بما يكفي ليكون مهمًا، وليس دالًا فقط."),
    ],
  );
  method(
    "partial",
    kind("partial"),
    L("Why were these columns held constant, and what may still explain the relationship?", "لماذا تم تثبيت هذه الأعمدة؟ وما الذي قد يفسر العلاقة غيرها؟"),
    ({ result }) => {
      const t = find(result, "partial_pairs");
      return [
        named(L("Held constant", "تم تثبيت"), result.notes.filter((n) => n.code === "kept_alike").map((n) => quote(n.detail.names[0] ?? n.detail.key)).join(", ")),
        ...rows(t, (i) => join(named(L("before", "قبل التثبيت"), num("r", cell(t, i, "r_plain"))), named(L("after", "بعد التثبيت"), num("r", cell(t, i, "r_partial"))), pIs(cell(t, i, "p_holm") ?? cell(t, i, "p")))),
      ];
    },
    [
      L("Each column held constant can affect both sides of the relationship.", "كل عمود تم تثبيته يمكن أن يؤثر في طرفي العلاقة."),
      L("A column that lies between the two takes away part of the relationship itself when it is held constant.", "إذا كان العمود يقع في الطريق بين الاثنين، فتثبيته يزيل جزءًا من العلاقة نفسها."),
      L("What was not measured could not be held constant.", "ما لم يتم قياسه لا يمكن تثبيته."),
    ],
  );
  method(
    "known_number",
    kind("known_number"),
    L("Where does the known number come from, and is it fair to compare with it?", "من أين جاء الرقم المعروف؟ وهل المقارنة به عادلة؟"),
    (i) => stats(i),
    [
      L("The source of the number: its people, its year and its measure.", "مصدر الرقم: من الأشخاص، وفي أي سنة، وبأي مقياس."),
      L("The middle of a scale is a point on paper. It does not mean that people are neutral.", "منتصف المقياس نقطة على الورق، ولا يعني أن الناس محايدون."),
      L("The number is treated as exact, although one from another sample is not.", "الرقم يُعامل كأنه مؤكد، مع أنه ليس كذلك إذا جاء من عينة أخرى."),
    ],
  );
  method(
    "many_answers",
    kind("many_answers"),
    L("Why this kind of regression, and what does its odds ratio mean?", "لماذا هذا النوع من الانحدار؟ وماذا تعني نسبة الأرجحية فيه؟"),
    ({ result }) => {
      const [counts, same, guesses] = ["answer_counts", "same_slopes", "answer_guesses"].map((id) => find(result, id));
      return [
        ...findingsOf(result, locale).filter((f) => f.main || f.clear).map(told),
        ...rows(counts, (row) => `${num("n", cell(counts, row, "n"))} (${num("percent", cell(counts, row, "percent"))}%)`),
        named(L("Brant's test of one slope for every limit", "اختبار برانت لتساوي العلاقة عند كل حد"), pIs(cell(same, 0, "p"))),
        guesses ? named(L("Its guess is right for", "يصيب توقعه مع"), `${num("percent", cell(guesses, 0, "right_percent"))}%`) : null,
      ];
    },
    [
      L("The answers have an order, or they do not, and the model has to follow that.", "إما أن الإجابات لها ترتيب أو ليس لها، والنموذج يتبع ذلك."),
      L("With an order: one odds ratio speaks of all limits between the answers, which has to be checked.", "مع الترتيب: نسبة أرجحية واحدة تصف كل الحدود بين الإجابات، ويجب فحص ذلك."),
      L("Without an order: each number compares one answer with the reference answer only.", "بدون ترتيب: كل رقم يقارن إجابة واحدة بإجابة المقارنة فقط."),
    ],
  );
  method(
    "counts",
    kind("counts"),
    L("Why not an ordinary linear regression for this count?", "لماذا لم تستخدم الانحدار الخطي العادي مع هذا العدد؟"),
    ({ result }) => {
      const [about, spread] = ["count_result", "count_spread"].map((id) => find(result, id));
      return [
        ...findingsOf(result, locale).filter((f) => f.main || f.clear).map(told),
        named(L("Average and variance of the count", "متوسط العدد وتباينه"), facts(num("mean", cell(about, 0, "mean")), num("variance", cell(about, 0, "variance")))),
        named(L("Zeros", "الأصفار"), `${num("percent", cell(about, 0, "zeros_percent"))}%`),
        spread ? named(L("More spread than the Poisson model allows", "تشتت أكبر مما يسمح به نموذج بواسون"), pIs(cell(spread, 0, "p"))) : null,
      ];
    },
    [
      L("A count cannot be below zero, and its spread grows with its size.", "العدد لا يقل عن صفر، وتشتته يزيد كلما زاد."),
      L("When the variance is larger than the average, Poisson errors are too small and the negative binomial model is the usual answer.", "عندما يكون التباين أكبر من المتوسط تكون أخطاء بواسون أصغر من الحقيقة، والحل المعتاد هو نموذج ذي الحدين السالب."),
      L("Whether everyone was counted over the same length of time.", "هل تم العد لكل الأشخاص خلال نفس المدة."),
    ],
  );
  method(
    "waiting",
    kind("waiting"),
    L("What did you do with the people to whom it had not happened yet?", "ماذا فعلت مع من لم يحدث لهم الأمر بعد؟"),
    ({ result }) => {
      const [people, same] = ["waiting_people", "same_hazards"].map((id) => find(result, id));
      return [
        ...findingsOf(result, locale).filter((f) => f.main || f.clear).map(told),
        ...(people?.rows.map((r, row) => named(r.label.names[0] ?? L("Everyone", "الجميع"), facts(is("n", "n", cell(people, row, "n")), `${L("happened", "حدث")} = ${num("happened", cell(people, row, "happened"))}`, cell(people, row, "median") === null ? null : `${L("median", "الوسيط")} = ${num("median", cell(people, row, "median"))}`))) ?? []),
        named(L("Does the relationship change with time?", "هل تتغير العلاقة مع الوقت؟"), pIs(cell(same, 0, "p"))),
      ];
    },
    [
      L("They stay in the calculation up to the last time they were seen. Leaving them out would make the time look shorter.", "يبقون في الحساب حتى آخر وقت لمتابعتهم. واستبعادهم يجعل المدة تبدو أقصر."),
      L("Why people left the follow-up, and whether that has to do with what was waited for.", "لماذا خرج بعض الأشخاص من المتابعة، وهل لذلك علاقة بالأمر المنتظر."),
      L("One hazard ratio describes the whole time only when it does not change with time.", "نسبة خطر واحدة تصف المدة كلها فقط إذا كانت لا تتغير مع الوقت."),
    ],
  );
  method(
    "who_missing",
    kind("who_missing"),
    L("Who is missing from your data, and could that have changed your results?", "من الغائب عن بياناتك؟ وهل كان ذلك سيغيّر نتائجك؟"),
    ({ result }) => {
      const [people, asked] = ["gone_people", "asked_people"].map((id) => find(result, id));
      const words = whoMissingWords(result, locale);
      const gaps = missingGaps(result);
      return [
        ...(people?.rows.map((r, row) => named(words[r.label.key] ?? r.label.key, `${num("n", cell(people, row, "n"))} (${num("percent", cell(people, row, "percent"))}%)`)) ?? []),
        asked ? named(words.rate_percent, `${num("percent", cell(asked, 0, "rate_percent"))}%`) : null,
        ...gaps.map((g) => named(g.name, facts(missingTest(result, g, num), pIs(g.p)))),
      ];
    },
    [
      L("Whom your results describe, and whom they do not.", "من الذين تصفهم نتائجك، ومن الذين لا تصفهم."),
      L("What nobody can judge from the file: how the missing people would have answered.", "ما لا يمكن الحكم عليه من الملف: كيف كان الغائبون سيجيبون."),
      L("What you did to reach everyone, such as reminders.", "ما فعلته للوصول إلى الجميع، مثل رسائل التذكير."),
      L("That no difference was found does not prove that their absence changes nothing.", "عدم ظهور فرق لا يثبت أن الغياب بلا أثر."),
    ],
  );
  method(
    "weighted",
    kind("weighted"),
    L("Where do the weights come from, and what did they change?", "من أين جاءت الأوزان؟ وماذا غيّرت؟"),
    ({ result }) => {
      const [shares, summary, means] = ["weight_shares", "weight_summary", "weighted_means"].map((id) => find(result, id));
      return [
        ...(shares?.rows.map((r, row) => named(r.label.names.join(": "), `${num("percent", cell(shares, row, "sample_percent"))}% ${L("in the sample", "في العينة")}, ${num("percent", cell(shares, row, "population_percent"))}% ${L("in the population", "في المجتمع")}`)) ?? []),
        named(L("Worth this many people without weights", "تعادل هذا العدد بدون أوزان"), num("effective_n", cell(summary, 0, "effective_n"))),
        ...(means?.rows.map((r, row) => named(r.label.names[0] ?? r.label.key, `${num("mean", cell(means, row, "plain_mean"))} ${L("before", "قبل")}, ${num("mean", cell(means, row, "weighted_mean"))} ${L("after", "بعد")}`)) ?? []),
        ...findingsOf(result, locale).filter((f) => f.main).map(told),
      ];
    },
    [
      L("The source of the real percentages, and its year.", "مصدر النسب الحقيقية وسنتها."),
      L("Weights correct only the columns they were made from.", "الأوزان تصحح فقط الأعمدة التي بُنيت عليها."),
      L("The price: a sample with weights says as much as a smaller one without.", "الثمن: العينة بالأوزان تعطي معلومات تعادل عينة أصغر بدونها."),
    ],
  );
  method(
    "many_choices",
    kind("many_choices"),
    L("Why do these percentages add up to more than 100%?", "لماذا يزيد مجموع هذه النسب عن 100%؟"),
    (i) => {
      const t = find(i.result, "choice_counts");
      return [...rows(t, (row) => `${num("people_percent", cell(t, row, "people_percent"))}%`), ...stats(i)];
    },
    [
      L("Each person could choose several answers, so the percentages are of the people and not of the choices.", "كان يمكن لكل شخص أن يختار أكثر من إجابة، فالنسب من الأشخاص وليست من الاختيارات."),
      L("Each choice was tested on its own, with a correction for their number.", "تم اختبار كل اختيار وحده، مع تصحيح لعدد الاختيارات."),
      L("What was done with people who chose nothing.", "ماذا حدث مع من لم يختاروا شيئًا."),
    ],
  );
  method(
    "test_items",
    kind("test_items"),
    L("How good are the items of your test?", "ما مدى جودة أسئلة الاختبار؟"),
    ({ result }) => {
      const [scale, t] = [find(result, "test_scale"), find(result, "test_items")];
      return [
        join(named("KR-20", num("kr20", cell(scale, 0, "kr20"))), range(scale, 0, "kr20")),
        ...rows(t, (i) => join(named(L("right", "الصحيحة"), `${num("percent", cell(t, i, "right_percent"))}%`), named(L("discrimination", "التمييز"), num("discrimination", cell(t, i, "discrimination"))))),
      ];
    },
    [
      L("What was done with items that were too hard, too easy, or could not tell high scorers from low ones.", "ماذا حدث مع الأسئلة الصعبة جدًا أو السهلة جدًا أو التي لا تميز."),
      L("Items that do well in numbers must still cover the content that was taught.", "السؤال الجيد في الأرقام يجب أن يغطي أيضًا المحتوى الذي تم تدريسه."),
      L("On whom the test was tried first.", "على من تمت تجربة الاختبار أولًا."),
    ],
  );
  method(
    "preferences",
    kind("preferences"),
    L("How sure is the order of the options?", "ما مدى التأكد من ترتيب الخيارات؟"),
    (i) => {
      const t = find(i.result, "worths");
      return [...stats(i), ...rows(t, (row) => `${num("percent", cell(t, row, "worth_percent"))}%`)];
    },
    [
      L("Two options that follow each other in the order may not be clearly apart.", "خياران متتاليان في الترتيب قد لا يكون الفرق بينهما واضحًا."),
      L("The order holds for the options that were offered. Another option could change it.", "الترتيب خاص بالخيارات التي عُرضت، وقد يتغير بإضافة خيار آخر."),
      L("People placed options, and this does not show how much they like any of them.", "الأشخاص رتبوا الخيارات فقط، وهذا لا يبين مدى حبهم لأي منها."),
    ],
  );
  method(
    "answer_map",
    kind("answer_map"),
    L("What does the map of answers show, and what does it leave out?", "ماذا تظهر خريطة الإجابات؟ وماذا تترك؟"),
    (i) => {
      const cells = find(i.result, "crossmap_cells");
      return [...stats(i), named(L("Shown by the map", "ما تظهره الخريطة"), `${num("percent", cell(find(i.result, "crossmap_axes"), 1, "cum_percent"))}%`), ...rows(cells, (row) => join(is("z", "residual", cell(cells, row, "residual")), pIs(cell(cells, row, "p_holm"))))];
    },
    [
      L("The distance between an answer of one column and one of the other has no exact meaning.", "المسافة بين إجابة من عمود وإجابة من العمود الآخر ليس لها معنى دقيق."),
      L("What goes together is read from the table of cells, where each cell has its own test.", "ما يجتمع معًا يُقرأ من جدول الخلايا، ولكل خلية اختبارها."),
    ],
  );
  method(
    "trend_change",
    kind("trend_change"),
    L("How do you know that the change made the difference, and not something else at that time?", "كيف تعرف أن التغيير هو السبب، وليس شيئًا آخر حدث في نفس الوقت؟"),
    ({ result }) => {
      const model = find(result, "trend_model");
      return [
        ...findingsOf(result, locale).map(told),
        join(named(L("Periods before", "الفترات قبل"), num("n", cell(model, 0, "before_n"))), named(L("after", "بعد"), num("n", cell(model, 0, "after_n")))),
      ];
    },
    [
      L("What else began in the same period, and why it is or is not a likely reason.", "ما الذي بدأ أيضًا في نفس الفترة، ولماذا هو سبب محتمل أو غير محتمل."),
      L("Whether the way of counting changed at the same time.", "هل تغيرت طريقة العد أو التسجيل في نفس الوقت."),
      L("The time of the change was known, and was not picked by looking at the numbers.", "وقت التغيير كان معروفًا، ولم يتم اختياره بعد رؤية الأرقام."),
    ],
  );
  method(
    "clusters",
    kind("clusters"),
    L("Are these groups real, or would any method have found some?", "هل هذه المجموعات حقيقية، أم أن أي طريقة ستجد مجموعات؟"),
    (i) => {
      const t = find(i.result, "cluster_sizes");
      return [...stats(i), ...(t?.rows.map((r, row) => `${L("Group", "المجموعة")} ${r.label.key.replace("cluster", "")}: ${num("n", cell(t, row, "n"))} (${num("percent", cell(t, row, "percent"))}%)`) ?? [])];
    },
    [
      L("Any such method always gives groups, so they were compared with samples that have none.", "أي طريقة كهذه تعطي مجموعات دائمًا، لذلك تمت مقارنتها بعينات ليس فيها مجموعات."),
      L("Why these columns were chosen. Others would give other groups.", "لماذا تم اختيار هذه الأعمدة، فأعمدة أخرى تعطي مجموعات أخرى."),
      L("The groups should differ in something that was not used to make them.", "يجب أن تختلف المجموعات في شيء لم يُستخدم في تكوينها."),
    ],
  );
  method(
    "must_have",
    kind("must_have"),
    L("You say the result needs this. How do you know?", "تقول إن النتيجة تحتاج إلى هذا العامل. كيف تعرف ذلك؟"),
    stats,
    [
      L("It was not seen without it among these people. Others may show an exception.", "النتيجة لم تظهر من دونه عند هؤلاء الأشخاص، وقد يوجد استثناء عند غيرهم."),
      L("Why theory expects this factor to be needed, and not only helpful.", "لماذا تتوقع النظرية أن هذا العامل لازم، وليس مفيدًا فقط."),
      L("Needed is not enough: people who have it can still have a low result.", "اللازم لا يكفي وحده: قد يوجد العامل وتبقى النتيجة منخفضة."),
      L("One person with a wrong answer can hide or make an empty corner, so the answers at the edge were looked at.", "إجابة خاطئة واحدة قد تخفي الركن الخالي أو تصنعه، لذلك تمت مراجعة الإجابات التي عند الحد."),
    ],
  );
  method(
    "recipes",
    kind("recipes"),
    L("How did you decide who belongs to each set, and would other marks change the recipes?", "كيف قررت من ينتمي إلى كل مجموعة؟ وهل تتغير الخلطات بعلامات أخرى؟"),
    (i) => {
      const t = find(i.result, "recipes");
      return [...stats(i), ...(t?.rows.map((r, row) => named(recipeName(r.label, locale), join(is(L("consistency", "الاتساق"), "consistency", cell(t, row, "consistency")), is(L("coverage", "التغطية"), "coverage", cell(t, row, "coverage"))))) ?? [])];
    },
    [
      L("The three marks of each set, and the reason for each of them outside this data.", "علامات كل مجموعة الثلاث، وسبب كل علامة من خارج هذه البيانات."),
      L("What happens to the recipes when the marks move a little.", "ماذا يحدث للخلطات عند تحريك العلامات قليلًا."),
      L("Several recipes can lead to the same result, so one of them is not better than the rest.", "قد تؤدي عدة خلطات إلى نفس النتيجة، فلا تكون إحداها أفضل من غيرها."),
    ],
  );
  method(
    "choices",
    kind("choices"),
    L("People chose on paper. Would they choose the same in real life?", "الأشخاص اختاروا على الورق. هل سيختارون نفس الشيء في الواقع؟"),
    (i) => {
      const t = find(i.result, "choice_importance");
      return [...stats(i), ...rows(t, (row) => `${num("percent", cell(t, row, "importance"))}%`)];
    },
    [
      L("The choices were not real, so they show what matters more, and not how many will buy or join.", "الاختيارات لم تكن حقيقية، فهي توضح ما يهم أكثر، ولا توضح كم شخصًا سيشتري أو يشارك."),
      L("How the parts and their levels were chosen, and what was left out.", "كيف تم اختيار العناصر ومستوياتها، وما الذي تُرك."),
      L("The importance of a part depends on how far apart its levels are.", "أهمية العنصر تعتمد على مدى تباعد مستوياته."),
    ],
  );
  method(
    "joint_model",
    has("joint_paths"),
    L("Each study measured only some of these relationships. Can one model stand on all of them?", "كل دراسة قاست بعض هذه العلاقات فقط. هل يصح بناء نموذج واحد عليها كلها؟"),
    (i) => {
      const t = find(i.result, "joint_pooled");
      return [...stats(i), ...rows(t, (row) => join(is("r", "r", cell(t, row, "r")), named(L("studies", "الدراسات"), num("n", cell(t, row, "studies")))))];
    },
    [
      L("Where the studies were looked for, and which ones were left out and why.", "أين تم البحث عن الدراسات، وما الذي استُبعد منها ولماذا."),
      L("Which correlations come from few studies.", "أي الارتباطات جاءت من دراسات قليلة."),
      L("The arrows come from theory. Correlations fit other directions just as well.", "الأسهم مبنية على النظرية، فالارتباطات تتفق أيضًا مع اتجاهات أخرى."),
    ],
  );
  method(
    "studies",
    has("meta_model"),
    L("How did you choose these studies, and can they be put together?", "كيف اخترت هذه الدراسات؟ وهل يصح تجميعها؟"),
    (i) => {
      const [t, spread] = [find(i.result, "meta_studies"), find(i.result, "meta_spread")];
      return [...stats(i), join(is("I²", "i2", cell(spread, 0, "i2")), pIs(cell(spread, 0, "p"))), ...rows(t, (row) => facts(num("effect", cell(t, row, "effect")), range(t, row, "effect")))];
    },
    [
      L("Where the studies were looked for, and which ones were left out and why.", "أين تم البحث عن الدراسات، وما الذي استُبعد منها ولماذا."),
      L("Whether they measured the same thing in people who are alike enough.", "هل قاست الدراسات نفس الشيء عند أشخاص متشابهين بما يكفي."),
      L("Studies without a clear result are published less often, so the average can be too high.", "الدراسات التي بلا نتيجة واضحة تُنشر أقل، لذلك قد يكون المتوسط أكبر من الحقيقة."),
    ],
  );
  const signs = used.filter((i) => i.result.analysis === "answer_signs");
  if (signs.length > 0) {
    signs.forEach((i) => asked.add(i.id));
    add(
      "questionnaire",
      "signs",
      L("How do you know that people read the questions before answering?", "كيف تعرف أن الناس قرؤوا الأسئلة قبل الإجابة؟"),
      signs.flatMap((i) => [...reason(i), from(i, L(`People with at least one sign: ${num("n", cell(find(i.result, "sign_counts"), "any_sign", "n"))} of ${i.result.rowsUsed}`, `من ظهرت عليهم علامة واحدة على الأقل: ${num("n", cell(find(i.result, "sign_counts"), "any_sign", "n"))} من ${i.result.rowsUsed}`))]),
      [L("A sign is a reason to look, not proof.", "العلامة سبب للفحص وليست دليلًا."), L("What was done with these people, and by which rule.", "ماذا حدث مع هؤلاء الأشخاص، وبأي قاعدة.")],
    );
  }
  // Counts and averages alone raise no question of method. Every other analysis gets at least the general one.
  const regressed = used.some((i) => i.result.analysis === "regression");
  for (const i of used) {
    // A question about a regression rests on the choices that were asked about already.
    if (i.result.analysis === "ask" && regressed) continue;
    if (asked.has(i.id) || ["descriptives", "item_table"].includes(i.result.analysis)) continue;
    const name = testName(i.result, locale) ?? buildReport(i.result, locale).title;
    const first = buildReport(i.result, locale).paragraphs[0];
    add("method", `method:${i.id}`, L(`Why did you choose this analysis: ${name}?`, `لماذا اخترت هذا التحليل: ${name}؟`), [...reason(i), ...(first ? [from(i, inThesisVoice(first, locale))] : [])], [
      L("The question that it answers.", "السؤال الذي يجيب عنه."),
      L("What it assumes, and how that was checked.", "ما يفترضه، وكيف تم التحقق من ذلك."),
    ]);
  }

  // Each hypothesis.
  const effectOf = (i: AnalysisItem) => {
    const t = find(i.result, "effect_size");
    const shown = buildReport(i.result, locale).tables[tableKeys(i.result).findIndex((k) => k.split("|")[0].endsWith("effect_size"))];
    return t?.rows.map((_, row) => `${shown?.rows[row]?.[0] ?? ""}: ${facts(num("value", cell(t, row, "value")), range(t, row, "value"))}`) ?? [];
  };
  const intervalOf = (i: AnalysisItem) => {
    const t = find(i.result, "t_test") ?? find(i.result, "paired_test");
    return t ? [`${L("The difference", "الفرق")}: ${facts(num("diff", cell(t, 0, "diff")), range(t, 0, "diff"))}`] : [];
  };
  /** What another result says about the same question, when it is the opposite. */
  const against = (f: Finding, i: AnalysisItem) => findingsOf(i.result, locale).filter((g) => g.about === f.about && !g.withheld && !f.withheld && g.clear !== f.clear);
  let tests = 0;
  for (const { h, linked, decision: whole } of decided) {
    const { kind: decision, why, open } = whole;
    const text = quote(h.text.trim());
    const id = `hypothesis:${h.id}`;
    /** The level that the results behind this hypothesis have. With two different ones no number is named. */
    const shown = (words: string) => {
      const said = [...new Set(linked.map((l) => sayLevel(words, l.item.result)))];
      return said.length > 1 ? L("Which values are still possible: the confidence interval shows them.", "ما القيم التي ما زالت ممكنة: فترة الثقة تعرضها.") : (said[0] ?? words);
    };
    /** What is chosen of a result can be no evidence although other parts of it are. */
    const about = (l: (typeof linked)[number], text: string): Piece => {
      const worths = new Set(l.chosen.map((f) => f.withheld ?? null));
      return { ...from(l.item, text), ...(worths.size === 1 && { doubt: [...worths][0] }) };
    };
    const numbers = linked.flatMap((l) => l.chosen.map((f) => withWorth(l.item, f)));
    const size = linked.flatMap((l) => [...effectOf(l.item), ...intervalOf(l.item)].map((s) => about(l, s)));
    tests += numbers.length;
    /** What the chapter says beside its decision, which an answer has to say too. */
    const words = documentText(locale, chapter?.feminine ?? false);
    const { said: reasons, small = [] } = reasonsOf(whole, linked, locale, words);
    const beside = words.beside(whole);
    const limiting = [...(beside ? [beside] : []), ...(reasons.length > 0 ? [L(`Say yourself what limits this answer: ${reasons.join("; ")}.`, `اذكر بنفسك ما يحد من هذه الإجابة: ${reasons.join("؛ ")}.`)] : []), ...(small.length > 0 ? [L(`Say yourself how large it is: ${small.join("; ")}.`, `اذكر بنفسك مقدار ما وجدته: ${small.join("؛ ")}.`)] : [])];
    if (decision === "untested") {
      if (h.kind !== "question") add("hypothesis", `${id}:test`, L(`How did you test this: ${text}?`, `كيف اختبرت هذا: ${text}؟`), [], [open ? L("Choose beside the result of the pairs which of its tests decides.", "حدد بجانب نتيجة الأزواج أي اختبار فيها يحسم.") : L("Link it to a result in the results chapter first.", "اربطه أولًا بنتيجة في فصل النتائج.")]);
      continue;
    }
    if (decision === "withheld" && why !== "rows") {
      add("hypothesis", `${id}:impossible`, L(`The model behind ${text} came to an impossible solution. What can you conclude from it?`, `النموذج الذي يستند إليه ${text} انتهى إلى حل مستحيل. ماذا يمكنك أن تستنتج منه؟`), [...numbers, ...size], [
        L("Nothing yet, for or against the hypothesis, however small its p is.", "لا شيء بعد، معه أو ضده، مهما صغرت القيمة الاحتمالية."),
        L("Say what may cause it, and what you did about it. The result names the usual causes.", "اذكر ما قد يسبب ذلك وما فعلته بشأنه. والنتيجة تذكر الأسباب المعتادة."),
      ], "defect");
      if (why === "impossible") continue;
    }
    if (decision === "withheld") {
      add("hypothesis", `${id}:rows`, L(`The test of ${text} takes every row for another person. Does that suit your data?`, `اختبار ${text} يعتبر كل صف شخصًا مختلفًا. هل يناسب ذلك بياناتك؟`), [...numbers, ...size], [
        L("No. Say which rows go together, and that this result is no evidence for or against the hypothesis.", "لا. اذكر أي الصفوف مرتبطة ببعضها، وأن هذه النتيجة ليست دليلًا معه أو ضده."),
        L("Better: answer the question with an analysis that allows for it, before the defence.", "والأفضل أن تجيب عن السؤال قبل المناقشة بتحليل يراعي ذلك."),
      ], "defect");
      continue;
    }
    if (decision === "unsettled") {
      add("hypothesis", `${id}:unsettled`, L(`The result behind ${text} names a reason why it settles nothing. What can you conclude from it?`, `النتيجة التي يستند إليها ${text} تذكر سببًا يجعلها لا تحسم شيئًا. ماذا يمكنك أن تستنتج منها؟`), [...numbers, ...size], [
        L("That it is not settled: the result is no evidence for the hypothesis and none against it, however small or large its p is.", "أن الأمر لم يُحسم: فالنتيجة ليست دليلًا معه ولا ضده، مهما صغرت القيمة الاحتمالية أو كبرت."),
        ...(reasons.length > 0 ? [L(`Give the reason yourself: ${reasons.join("; ")}.`, `اذكر السبب بنفسك: ${reasons.join("؛ ")}.`)] : []),
        L("Say what would settle it, such as another measure or more people. The result says what can be done.", "اذكر ما يمكن أن يحسمه، مثل مقياس آخر أو عدد أكبر من الأشخاص. والنتيجة تذكر ما يمكن فعله."),
      ], "defect");
      continue;
    }
    if (decision === "undecided") {
      add("hypothesis", `${id}:direction`, L(`${text} names a direction. Does the result go that way?`, `${text} يذكر اتجاهًا. هل النتيجة في هذا الاتجاه؟`), [...numbers, ...size], [
        L("Choose the direction beside the result in the results chapter first.", "حدد الاتجاه بجانب النتيجة في فصل النتائج أولًا."),
      ], "unassessed");
    }
    if (decision === "supported" || decision === "rejected" || decision === "partly" || decision === "partly_rejected") {
      add("hypothesis", `${id}:size`, decision.startsWith("partly") ? L(`Only a part of the results for ${text} is statistically significant. What do you conclude?`, `جزء فقط من نتائج ${text} دال إحصائيًا. ماذا تستنتج؟`) : L(`The result for ${text} is statistically significant. Is it large enough to matter?`, `نتيجة ${text} دالة إحصائيًا. هل هي كبيرة بقدر يجعلها مهمة؟`), [...numbers, ...size], [
        ...limiting,
        L("The p-value does not give the size. The difference, the relationship or the effect size does.", "القيمة الاحتمالية لا تعطي الحجم، بل الفرق أو العلاقة أو حجم الأثر."),
        L("What that size means in real life, and compared with earlier studies.", "معنى هذا الحجم في الواقع، ومقارنته بالدراسات السابقة."),
        ...(decision.startsWith("partly") ? [L("Which part of the results does not agree, and why.", "أي جزء من النتائج لا يتفق، ولماذا.")] : []),
      ]);
    }
    if (decision === "unsupported" || decision === "not_rejected") {
      add("hypothesis", `${id}:nothing`, L(`There was no sufficient evidence in the test of ${text}. Does that mean that there is nothing there?`, `لم توجد أدلة كافية عند اختبار ${text}. هل يعني هذا أنه لا يوجد شيء؟`), [...numbers, ...size], [
        ...limiting,
        L("No. Lack of evidence is not evidence of absence.", "لا. عدم كفاية الأدلة ليس دليلًا على عدم الوجود."),
        shown(L("Which values are still possible: the 95% interval shows them.", "ما القيم التي ما زالت ممكنة: فترة الثقة 95% تعرضها.")),
        L("Possible reasons: the size of the sample, the measurement, or a small or absent difference.", "أسباب محتملة: حجم العينة، أو القياس، أو أن الفرق صغير أو غير موجود."),
      ]);
    }
    if (decision === "opposite") {
      add("hypothesis", `${id}:opposite`, L(`The result for ${text} came out in the opposite direction. How do you explain it?`, `نتيجة ${text} جاءت في عكس الاتجاه المتوقع. كيف تفسر ذلك؟`), [...numbers, ...size], [
        ...limiting,
        L("That the hypothesis was written before the result, and stays as it was.", "أن الفرض كُتب قبل النتيجة، وبقي كما هو."),
        L("A check that no item or code is turned round.", "التحقق من عدم وجود فقرة أو ترميز معكوس."),
        L("Explanations, stated as ideas for a new study.", "تفسيرات محتملة تُقدم كأفكار لدراسة جديدة."),
      ]);
    }
    const others = disagreements(linked, items, locale);
    if (others.length > 0) {
      add("hypothesis", `${id}:disagree`, L(`Two of your tests give different answers about ${text}. Why did you rely on this one?`, `اختباران عندك يعطيان إجابتين مختلفتين عن ${text}. لماذا اعتمدت على هذا الاختبار؟`), [
        ...linked.flatMap((l) => [...reason(l.item), ...l.chosen.filter((f) => others.some((i) => against(f, i).length > 0)).map((f) => withWorth(l.item, f))]),
        ...others.flatMap((i) => linked.flatMap((l) => l.chosen.flatMap((f) => against(f, i).map((g) => withWorth(i, g))))),
      ], [
        L("A reason that does not depend on the result: the kind of data, or a plan made before.", "سبب لا يعتمد على النتيجة: نوع البيانات، أو خطة وُضعت مسبقًا."),
        L("That the other result is reported too.", "أن النتيجة الأخرى مذكورة أيضًا."),
      ]);
    }
  }

  // The limits of the whole. First the person's own sentences that go further than the study.
  const inWords = ({ said: { text }, at }: WideClaim) => quote(cutAround(text, Math.round(at * text.length), LONGEST_SENTENCE));
  const alsoIn = (rest: WideClaim[]): Piece[] => rest.map((c) => ({ item: null, text: L(`You also write: ${inWords(c)}`, `وكتبت أيضًا: ${inWords(c)}`) }));
  const itemOf = (c: WideClaim) => items.find((i): i is AnalysisItem => i.kind === "analysis" && i.id === c.item.id) ?? c.item;
  const causes = claims.filter((c): c is CauseClaim => c.kind === "cause");
  const idOf = (c: CauseClaim) => `${c.item.id}:${c.key}`;
  for (const id of new Set(causes.map(idOf))) {
    const [first, ...rest] = causes.filter((c) => idOf(c) === id);
    const item = itemOf(first);
    const names = quotedNames(first.names, locale);
    const out = findingsOf(item.result, locale).find((f) => f.key === first.key)?.withheld;
    add("limits", `wide:cause:${id}`, L(`You write: ${inWords(first)} Does your study show that one causes the other?`, `كتبت: ${inWords(first)} هل تُظهر دراستك أن أحد الأمرين سبب للآخر؟`), [
      ...findingsOf(item.result, locale).filter((f) => f.key === first.key).map((f) => withWorth(item, f)),
      ...alsoIn(rest),
    ], [
      first.clear === false && out
        ? L(`That the result about ${names} is ${noEvidence(out, locale)}. So there is nothing yet whose cause could be asked for.`, `أن النتيجة عن ${names} ${noEvidence(out, locale)}. فلا يوجد بعد ما يمكن السؤال عن سببه.`)
        : first.clear === false
        ? L(`That the result does not give enough evidence about ${names}, so there is nothing yet whose cause could be asked for.`, `أن النتيجة لا تعطي أدلة كافية عن ${names}، فلا يوجد بعد ما يمكن السؤال عن سببه.`)
        : first.link === "groups"
        ? first.chance
          ? L("That chance did not form these groups, as you said in “Prepare the questionnaire”. So they can differ in other things too.", "أن التوزيع على هذه المجموعات لم يكن عشوائيًا، كما ذكرت في «جهّز الاستبيان». ولذلك قد تختلف في أشياء أخرى أيضًا.")
          : L("How people came into the groups. Only when chance decided it are the groups alike in everything else.", "كيف توزع الأشخاص على المجموعات. فقط إذا كان التوزيع عشوائيًا تتشابه المجموعات في كل ما عدا ذلك.")
        : first.clear === null
        ? L(`That the result looks at several columns together and has no test of ${names} alone.`, `أن النتيجة تنظر إلى عدة أعمدة معًا، وليس فيها اختبار لـ ${names} وحدهما.`)
        : L("That the result shows the two going together. Which one comes first is your reasoning, and not a finding.", "أن النتيجة تُظهر أن الأمرين يتغيران معًا. أما أيهما يأتي أولًا فهو تفسيرك، وليس نتيجة."),
      L("What else could be behind this result.", "ما الذي قد يكون وراء هذه النتيجة غير ذلك."),
      first.clear
        ? L("The words that you would use instead, such as “is related to”.", "الكلمات التي ستستخدمها بدلًا من ذلك، مثل «يرتبط بـ».")
        : L("The words that you would use instead, so that they say what the result says.", "الكلمات التي ستستخدمها بدلًا من ذلك، بحيث تقول ما تقوله النتيجة."),
    ], "unsupported");
  }
  const [widest, ...alsoWide] = claims.filter((c): c is EveryoneClaim => c.kind === "everyone");
  if (widest) {
    const item = itemOf(widest);
    const people = widest.people === null ? L("a sample", "عينة") : L(`${widest.people} people`, `عينة عددها ${widest.people}`);
    const about = findingsOf(item.result, locale).filter((f) => (widest.key ? f.key === widest.key : f.main));
    add("limits", "wide:everyone", L(`You write: ${inWords(widest)} Your results come from ${people}. What lets you say it of everybody?`, `كتبت: ${inWords(widest)} ونتائجك مأخوذة من ${people}. ما الذي يسمح لك بقول ذلك عن الجميع؟`), [
      fact(item, ofTheFile(item)),
      ...about.map((f) => withWorth(item, f)),
      ...alsoIn(alsoWide),
    ], [
      L("Who could be chosen for the sample, and whether chance chose them.", "من كان يمكن اختياره في العينة، وهل كان الاختيار عشوائيًا."),
      L("Who could not be chosen: other places, and other kinds of people.", "من لم يكن يمكن اختياره: أماكن أخرى، وفئات أخرى من الناس."),
      L("The words that you would use instead: for whom the results hold.", "الكلمات التي ستستخدمها بدلًا من ذلك: على من تنطبق النتائج."),
    ], "unsupported");
  }
  const related = used.filter((i) => !NO_CAUSE.includes(i.result.analysis)).flatMap((i) => main(i).filter((f) => f.clear && !f.withheld).map((f) => withWorth(i, f)));
  if (related.length > 0) {
    const chances = used.flatMap((i) => i.result.preparation.chance ?? []);
    const decided = chances.some((c) => c.decided);
    // Without the name of a column every difference between groups can be one that chance formed.
    const unnamed = chances.some((c) => c.decided && c.groups === null);
    const formed = [...new Set(used.flatMap(effectsIn))];
    // A result can be one that the answer does not reach.
    const all = chances.length === used.length;
    add("limits", "cause", L("Do your results show that one thing causes the other?", "هل تدل نتائجك على أن أحد الأمرين سبب للآخر؟"), related, unnamed || formed.length > 0 ? [
      unnamed
        ? L("Only between the groups that chance formed. Everything else is a relationship.", "فقط بين المجموعات التي كان التوزيع عليها عشوائيًا. وكل ما عدا ذلك علاقة.")
        : all
        ? L(`Only for ${quotedNames(formed, locale)}, because chance formed these groups. Everything else is a relationship.`, `فقط في ${quotedNames(formed, locale)}، لأن التوزيع على هذه المجموعات كان عشوائيًا. وكل ما عدا ذلك علاقة.`)
        : L(`For ${quotedNames(formed, locale)}, because chance formed these groups. For the other results only when people were assigned to the groups at random.`, `في ${quotedNames(formed, locale)}، لأن التوزيع على هذه المجموعات كان عشوائيًا. أما النتائج الأخرى فلا، إلا إذا تم توزيع الأشخاص على المجموعات عشوائيًا.`),
      L("How the lots were drawn, and whether the groups were alike before the study began.", "كيف تم التوزيع العشوائي، وهل كانت المجموعات متشابهة قبل بدء الدراسة."),
      L("Who left before the end, and whether one group lost more people than the other.", "من ترك الدراسة قبل نهايتها، وهل فقدت مجموعة أشخاصًا أكثر من الأخرى."),
    ] : [
      all && decided
        ? L("No. Chance formed groups in this study, but none of these findings is about them. So they show relationships.", "لا. كان في الدراسة توزيع عشوائي على مجموعات، لكن لا تتعلق به أي نتيجة من هذه النتائج، فهي تُظهر علاقات.")
        : all
        ? L("No. The study did not assign people to groups by chance, so it shows a relationship.", "لا. لم يكن في الدراسة توزيع عشوائي على المجموعات، فهي تُظهر علاقة.")
        : L("Only when people were assigned to the groups at random. Otherwise it is a relationship.", "فقط إذا تم توزيع الأشخاص على المجموعات عشوائيًا، وإلا فهي علاقة."),
      L("Other causes that could be behind both.", "أسباب أخرى قد تكون وراء الاثنين."),
      L("The words of the thesis: “is related to”, not “leads to”.", "كلمات الرسالة: «ترتبط بـ» وليس «تؤدي إلى»."),
    ]);
  }
  if (tests > 2) {
    const chance = `${Math.round(100 * (1 - 0.95 ** tests))}%`;
    add("limits", "many", L(`Your hypotheses rest on ${tests} tests. Could some of them be significant by chance?`, `عدد الاختبارات التي بُنيت عليها قرارات فروضك ${tests}. هل يمكن أن يكون بعضها دالًا بالصدفة؟`), [
      { text: L(`If nothing were there, ${tests} separate tests at the 0.05 level would give at least one significant result with a probability of ${chance}.`, `لو لم توجد أي علاقة، فاحتمال أن يظهر اختبار دال واحد على الأقل هو ${ltr(chance)} (عدد الاختبارات ${tests}، وكل منها منفصل وعند مستوى ${ltr("0.05")}).`), item: null },
    ], [
      L("That the hypotheses were set before the analysis.", "أن الفروض وُضعت قبل التحليل."),
      L("That every test is reported, also those without a significant result.", "أن كل الاختبارات مذكورة، حتى غير الدال منها."),
      L("How the p-values were adjusted, or why they were not.", "كيف عُدلت القيم الاحتمالية، أو لماذا لم تُعدل."),
    ]);
  }
  // Newer rules of the app can also leave another version, with the same numbers, and the person can put the older one back. That is no change of the data.
  const earlierOf = (i: AnalysisItem) => i.earlier?.filter((e) => !isOtherWay(e, i) && !onlyNewerRules(e.result, i.result) && !onlyNewerRules(i.result, e.result)).at(-1);
  const repeated = used.filter((i) => earlierOf(i));
  if (repeated.length > 0) {
    let counts = false;
    add("limits", "changed", L("Your data changed after a first analysis. What changed, and what did it do to the results?", "تغيرت بياناتك بعد تحليل سابق. ماذا تغير؟ وكيف أثر ذلك في النتائج؟"), repeated.flatMap((i) => {
      const before = findingsOf(earlierOf(i)!.result, locale);
      return main(i).flatMap((f) => {
        const old = before.find((b) => b.key === f.key);
        counts ||= !!old && (!old.withheld || !f.withheld);
        // Each of the two is worth something of its own: often the first was impossible, and that is why it was changed.
        return old ? [{ ...from(i, L(`Before: ${statOf(old)}. Now: ${statOf(f)}`, `قبل: ${statOf(old)}. الآن: ${statOf(f)}`)), is: "fact" as const }] : [];
      });
    }), [
      L("What was corrected or added, and when.", "ما الذي تم تصحيحه أو إضافته، ومتى."),
      L("That it was not done to reach a result.", "أن ذلك لم يكن للوصول إلى نتيجة معينة."),
    ], counts ? undefined : "unassessed");
  }
  if (own.length > 0) {
    const { result } = own[own.length - 1];
    add("limits", "repeatable", L("If someone else had your data, would they get the same numbers?", "لو أخذ شخص آخر بياناتك، هل سيصل إلى نفس الأرقام؟"), [
      { text: L(`Calculated with R ${result.rVersion} and Thesis Studio ${result.appVersion}.`, `الحساب ببرنامج ${ltr(`R ${result.rVersion}`)} و${ltr(`Thesis Studio ${result.appVersion}`)}.`), item: null },
      ...[...new Set(own.map((i) => L(`${i.result.fileName}, fingerprint ${i.result.fileSha256.slice(0, 12)}`, `${i.result.fileName}، بصمته ${ltr(i.result.fileSha256.slice(0, 12))}`)))].map((text) => ({ text, item: null })),
    ], [
      L("The steps from the file to each table: codes, reversed items, scores and tests.", "الخطوات من الملف إلى كل جدول: الترميز والفقرات المعكوسة والدرجات والاختبارات."),
      L("Where the data and these steps are kept.", "أين تُحفظ البيانات وهذه الخطوات."),
    ]);
  }
  if (used.length > 0) {
    add("limits", "weakest", L("What is the weakest point of your study, and what would you do differently?", "ما أضعف نقطة في دراستك؟ وماذا كنت ستفعل بشكل مختلف؟"), [], [
      L("One real limit, and how far it reaches into the results.", "قيد حقيقي واحد، وإلى أي مدى يؤثر في النتائج."),
      L("What a next study should do about it.", "ما الذي ينبغي أن تفعله دراسة قادمة بشأنه."),
    ]);
    add("limits", "new", L("What does your study add to what was already known?", "ماذا تضيف دراستك إلى ما كان معروفًا من قبل؟"), [], [
      L("One sentence, then the result that supports it.", "جملة واحدة، ثم النتيجة التي تدعمها."),
      L("An earlier study that agrees, and one that does not.", "دراسة سابقة تتفق معها، وأخرى لا تتفق."),
    ]);
  }
  return out.map((q, i) => ({ q, i })).sort((a, b) => TOPICS.indexOf(a.q.topic) - TOPICS.indexOf(b.q.topic) || a.i - b.i).map(({ q }) => q);
}
