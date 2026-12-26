import type { DataAnalysisResult, DatasetSummary } from "../types/dataAnalysis";
import type { Choices } from "./analysisChoices";
import { testKey } from "./findings";
import { headingOf, saysHow, sentencesOf, type PlanSection } from "./planText";
import { plainText } from "./questionnaire";

/** The methods that a plan names, beside the analyses that are there. All of it is found here: nothing is sent. */

/** Descriptions that a chapter holds only when the plan names them. */
const EXTRAS = ["shape", "omega", "factors", "relations", "ranks"] as const;
export type Extra = (typeof EXTRAS)[number];
export const isExtra = (kind: string): kind is Extra => EXTRAS.some((e) => e === kind);

interface Method {
  /** Read in a sentence after `plainText`: no signs, one form of alef, and ه for ة. */
  words: RegExp;
  /** The sentence speaks of something else that has the same name. */
  unless?: RegExp;
  /** The analyses that are this method, by the keys of `findings.ts`, or "shape" and "vif" for a part of one. */
  is: string[];
  /** Analyses that answer the same question in another way. */
  near?: string[];
  /** The description that brings it, without a choice by the person. */
  extra?: Extra;
}

const ITEMS = /فقر|بنود|عبارات|الاتساق الداخلي|الصدق|\bitems?\b|validity/;
const RESIDUALS = /بواقي|البواقي|اخطاء|residual|errors?\b/;
/** "ت", "تي" and "T" are one test in Arabic. */
const T = "(?:ت|تي|t)(?: test)?(?!\\p{L})";

const METHODS = {
  means: { words: /المتوسطات?(?: \S+)? ?الحسابي|المتوسط الحسابي|انحرافات? (?:ال)?معياري|الاحصاء الوصفي|\bmeans? and standard deviations?\b|\bdescriptive statistics?\b/u, is: ["descriptives", "item_table"] },
  counts: { words: /التكرارات|النسب المئويه|\bfrequenc(?:y|ies)\b|\bpercentages\b/, is: ["descriptives"] },
  alpha: { words: /كرونباخ|كرنباخ|الفا كرو|\bcronbach\b/, is: ["reliability", "steady_once"] },
  omega: { words: /اوميجا|اوميغا|mcdonald s omega|\bomega\b/, is: ["steady_once"], extra: "omega" },
  halves: { words: /التجزئه النصفيه|\bsplit half\b|سبيرمان براون|\bspearman brown\b/, is: ["steady_once"], extra: "omega" },
  items: { words: /(?:بيرسون|معاملات? (?:ال)?ارتباط|\bcorrelations?\b).*(?:فقر|بنود|عبارات|\bitems?\b)|(?:فقر|بنود|عبارات|\bitems?\b).*(?:بيرسون|معاملات? (?:ال)?ارتباط|\bcorrelations?\b)/, is: ["reliability", "steady_once"] },
  shape: { words: /التوزيع الطبيعي|اعتدالي|كول?[مو]+[جغق]روف|كولموجوروف|كولمجروف|شابيرو|الالتواء|\bkolmogorov\b|\bshapiro\b|\bskewness\b|\bnormality\b|\bnormal distribution\b|\bnormally distributed\b/, unless: RESIDUALS, is: ["shape"], extra: "shape" },
  factors: { words: /التحليل العاملي(?! (?:ال)?(?:توكيدي|تاكيدي))|\bexploratory factor\b|\befa\b|\bprincipal components?\b/, is: ["find_factors", "components"], extra: "factors" },
  cfa: { words: /العاملي (?:ال)?(?:توكيدي|تاكيدي)|\bconfirmatory factor\b|\bcfa\b/, is: ["cfa", "sem", "fairness"], near: ["pls"] },
  pearson: { words: /بيرسون|(?:معاملات?|مصفوف\S+) (?:ال)?ارتباط(?!(?: \S+){0,2} (?:ل|لل|ال)?(?:سبيرم|كندال|جزئي|داخل))|\bpearson\b|(?<!intraclass |rank |spearman |partial )\bcorrelation (?:coefficients?|matrix|analysis)\b/, unless: ITEMS, is: ["pearson", "outcomes_relation"], near: ["spearman", "kendall"], extra: "relations" },
  spearman: { words: /سبيرم[اي]?ن(?! براون)|\bspearman\b(?! brown)/, unless: ITEMS, is: ["spearman"], near: ["pearson", "kendall"], extra: "ranks" },
  partial: { words: /الارتباط الجزئي|\bpartial correlations?\b/, is: ["partial", "partial_ranks"] },
  t_pair: { words: new RegExp(`(?<!\\p{L})${T}(?: \\S+){0,2} (?:ال)?(?:مرتبط|مترابط|مزدوج)|\\bpaired(?: samples?)? t\\b|\\bdependent(?: samples?)? t\\b`, "u"), is: ["paired_test"], near: ["wilcoxon"] },
  t_one: { words: new RegExp(`(?<!\\p{L})${T} (?:ل|لل)?(?:ال)?عينه (?:ال)?واحده|\\bone sample t\\b`, "u"), is: ["known_mean"] },
  t_two: {
    words: new RegExp(`(?<!\\p{L})اختبار(?:ات)? ${T}|\\bt tests?\\b`, "u"),
    unless: new RegExp(`(?<!\\p{L})${T}(?: \\S+){0,2} (?:ال)?(?:مرتبط|مترابط|مزدوج)|(?<!\\p{L})${T} (?:ل|لل)?(?:ال)?عينه (?:ال)?واحده|\\b(?:paired|dependent|one)(?: samples?)? t\\b`, "u"),
    is: ["welch", "outcomes_two"],
    near: ["mann_whitney"],
  },
  anova: { words: /تحليل التباين(?! (?:ال)?(?:ثنائي|متعدد|مصاحب|مختلط|مشترك)| للانحدار)|\banova\b|\bone way analysis of variance\b/, unless: /قياسات (?:ال)?متكرره|repeated measures|\btwo way\b|ثنائي|المصاحب|انحدار|regression/, is: ["welch_anova", "outcomes_many"], near: ["kruskal"] },
  anova_two: { words: /التباين (?:ال)?ثنائي|\btwo way (?:anova|analysis of variance)\b/, is: ["two_way", "two_way_ancova"] },
  ancova: { words: /التباين (?:ال)?مصاحب|\bancova\b|\banalysis of covariance\b/, is: ["ancova", "two_way_ancova"] },
  repeated: { words: /قياسات (?:ال)?متكرره|\brepeated measures\b/, is: ["repeated_anova", "mixed_design", "mixed_design_gg"], near: ["friedman"] },
  mann_whitney: { words: /م[اه]ن ?وي?تن[يى]|\bmann whitney\b/, is: ["mann_whitney"], near: ["welch", "outcomes_two"] },
  kruskal: { words: /كروسك[اي]?ل|\bkruskal\b/, is: ["kruskal"], near: ["welch_anova", "outcomes_many"] },
  wilcoxon: { words: /وي?لكوكس[وا]?ن|\bwilcoxon\b/, is: ["wilcoxon"], near: ["paired_test"] },
  friedman: { words: /فريدمان|\bfriedman\b/, is: ["friedman", "preferences_rank"], near: ["repeated_anova"] },
  chi_square: { words: /مربع كاي|كاي تربيع|(?<!\p{L})كا ?2(?!\p{N})|\bchi squared?\b|χ ?2/u, unless: /مطابقه|\bfit\b|\bdf\b/, is: ["n_minus_1", "pearson_chi2", "fisher", "fisher_simulated", "mcnemar", "mcnemar_exact", "many_choices_groups"] },
  simple: { words: /انحدار (?:ال)?(?:خطي )?(?:ال)?بسيط|\bsimple (?:linear )?regressions?\b/, is: ["simple"], near: ["multiple", "blocks"] },
  multiple: { words: /انحدار (?:ال)?(?:خطي )?(?:ال)?متعدد|\bmultiple (?:linear )?regressions?\b/, unless: /تدريجي|متدرج|هرمي|\bstepwise\b|\bhierarchical\b/, is: ["multiple", "blocks", "importance"], near: ["simple"] },
  stepwise: { words: /انحدار(?: \S+){0,2} (?:ال)?(?:تدريجي|متدرج)|\bstepwise\b/, is: [], near: ["multiple", "blocks", "simple"] },
  blocks: { words: /انحدار(?: \S+){0,2} (?:ال)?هرمي|\bhierarchical (?:multiple |linear )*regressions?\b/, is: ["blocks"], near: ["multiple"] },
  vif: { words: /تضخم التباين|(?:تداخل|ازدواج|ازدواجيه|تعدديه) (?:ال)?خطي|\bvif\b|\bmulticollinearity\b/, is: ["vif"] },
  logistic: { words: /انحدار (?:ال)?لوجستي|\blogistic regressions?\b/, is: ["logistic", "ordered", "unordered"] },
  mediation: { words: /تحليل (?:ال)?(?:وساطه|متغير الوسيط)|الاثر غير المباشر|الاثار غير المباشره|سوبل|\bsobel\b|\bmediation analys[ei]s\b|\bindirect effects?\b/, is: ["mediation", "pls", "sem"] },
  moderation: { words: /تحليل (?:ال)?(?:متغير (?:ال)?معدل|تفاعل)|انحدار(?: \S+){0,2} (?:ال)?تفاعلي|\bmoderation analys[ei]s\b|\bmoderated regressions?\b/, is: ["moderation"], near: ["pls"] },
  pls: { words: /المربعات الصغري الجزئيه|\b(?:smart ?)?pls\b|\bpartial least squares\b/, is: ["pls"], near: ["sem"] },
  sem: { words: /المعادلات (?:ال)?(?:بنائيه|هيكليه)|تحليل المسار|\bstructural equations?\b|\bamos\b|\bpath analysis\b/, unless: /المربعات الصغري الجزئيه|\bpls\b|partial least squares/, is: ["sem", "pls"], near: ["mediation"] },
} satisfies Record<string, Method>;
export type MethodId = keyof typeof METHODS;
/** In the order of a results chapter. */
export const METHOD_IDS = Object.keys(METHODS) as MethodId[];
/** Methods that the app offers for every study, whether its plan names them or not. */
export const isUsual = (id: MethodId) => id === "means" || id === "counts" || id === "alpha" || id === "items";
export const isMethodId = (id: string): id is MethodId => Object.hasOwn(METHODS, id);
const methodOf = (id: MethodId): Method => METHODS[id];

/** A method that the plan names, with its own words and the heading above them. */
export interface Named {
  id: MethodId;
  text: string;
  section: string;
  /** The person said that it is not needed. */
  off: boolean;
}

/** What is not done, or done only when something else fails, was not promised. */
const NOT = /(?<!\p{L})(?:لم|لن|بدلا|دون|بدون|لا يستخدم|لا يمكن|اذا|اذ لم|في حال|في حاله|عند عدم)(?!\p{L})|\b(?:not|never|without|instead|rather than|if|unless|in case|otherwise|were it)\b/u;
/** A finished thesis: where a table stands, or what came out. */
const TOLD = /(?:\b(?:tables?|figures?)|جدول|الجداول|شكل)\s*[(\d٠-٩]|=|[.٫][\d٠-٩]{2,}.*[.٫][\d٠-٩]{2,}/i;
const LONGEST = 160;

/** The methods that a plan names where it tells how the study is analysed, each once. */
export function methodsIn(sections: PlanSection[]): Named[] {
  const found = new Map<MethodId, Named>();
  for (const s of sections)
    s.lines.forEach((line, i) => {
      if (!saysHow(s, i)) return;
      for (const said of sentencesOf(line)) {
        const text = plainText(said);
        if (NOT.test(text) || TOLD.test(said)) continue;
        for (const id of METHOD_IDS) {
          const { words, unless } = methodOf(id);
          if (found.has(id) || !words.test(text) || unless?.test(text)) continue;
          found.set(id, { id, text: said.length > LONGEST ? `${said.slice(0, LONGEST).replace(/\s\S*$/, "")}…` : said, section: headingOf(s, i), off: false });
        }
      }
    });
  return METHOD_IDS.flatMap((id) => found.get(id) ?? []);
}

/** What a result is, by the keys of the methods. */
export function keysOfResult(result: DataAnalysisResult): string[] {
  const key = testKey(result);
  return [...(key ? [key] : []), ...(result.details?.shape ? ["shape"] : []), ...(key === "multiple" || key === "blocks" ? ["vif"] : [])];
}

/** What the result of these choices will be, before R has run. */
export function keysOfChoices({ kind, chosen, group, second, ranks, method, shape, askedTwice, covariates, task, constructs, paths }: Choices, data: DatasetSummary): string[] {
  const groups = data.columns.find((c) => c.key === group)?.distinct ?? 0;
  if (kind === "descriptives") return shape ? ["descriptives", "shape"] : ["descriptives"];
  if (kind === "compare_groups") return [groups > 2 ? (ranks ? "kruskal" : "welch_anova") : ranks ? "mann_whitney" : "welch"];
  if (kind === "repeated") return [chosen.length > 2 ? (ranks ? "friedman" : "repeated_anova") : ranks ? "wilcoxon" : "paired_test"];
  if (kind === "association") return [askedTwice ? "mcnemar" : "pearson_chi2"];
  if (kind === "correlation") return [method];
  if (kind === "regression") return chosen.length > 1 ? ["multiple", "vif"] : ["simple"];
  if (kind === "blocks") return ["blocks", "vif"];
  if (kind === "factorial") return [!second ? "ancova" : covariates.length > 0 ? "two_way_ancova" : "two_way"];
  if (kind === "outcomes") return [data.columns.some((c) => c.key === group && c.kind === "numeric" && !c.categorical) ? "outcomes_relation" : groups > 2 ? "outcomes_many" : "outcomes_two"];
  if (kind === "steadiness") return [task === "twice" ? "steady_twice" : "steady_once"];
  if (kind === "known_number") return [task === "share" ? "known_share" : "known_mean"];
  if (kind === "sem") return [constructs.length > 0 && paths.length === 0 ? "cfa" : "sem"];
  return [kind];
}

export interface Compared extends Named {
  /** there: an analysis is this method. other: one answers the same question in another way. */
  state: "there" | "other" | "missing";
  /** The keys of the analyses that stand in its place. */
  instead: string[];
  extra?: Extra;
}

/** Each named method beside the analyses that are there, by their keys. */
export const compareMethods = (named: Named[], keys: ReadonlySet<string>): Compared[] =>
  named.map((n) => {
    const { is, near = [], extra } = methodOf(n.id);
    const instead = near.filter((k) => keys.has(k));
    const state = is.some((k) => keys.has(k)) ? "there" : instead.length > 0 ? "other" : "missing";
    return { ...n, state, instead: state === "other" ? instead : [], ...(extra && { extra }) };
  });

/** The descriptions that the plan names and that are not there, without those that the person took off. */
export const extrasOf = (named: Named[], keys: ReadonlySet<string>): Set<Extra> => new Set(compareMethods(named, keys).flatMap((m) => (m.off || m.state === "there" ? [] : (m.extra ?? []))));

/** The list as it was saved. What cannot be read is left out. */
export function readNamed(raw: unknown): Named[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((x: unknown) => {
    const { id, text, section, off } = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    if (typeof id !== "string" || !isMethodId(id) || seen.has(id) || typeof text !== "string" || typeof section !== "string") return [];
    seen.add(id);
    return [{ id, text, section, off: off === true }];
  });
}
