import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for groups that are compared on several results at once (MANOVA). */
type Pair = readonly [en: string, ar: string];

export const MANOVA_TITLE: Pair = ["Groups compared on several results at once (MANOVA)", "مقارنة المجموعات في عدة نتائج معًا (MANOVA)"];

export const MANOVA_TABLES: Record<string, Pair> = {
  manova_stats: ["The average of each result in each group", "متوسط كل نتيجة في كل مجموعة"],
  manova_tests: ["Multivariate tests (all the results together)", "الاختبارات المتعددة المتغيرات (كل النتائج معًا)"],
  manova_follow: ["Each result on its own (tests of between-subjects effects)", "كل نتيجة وحدها (اختبارات الأثر بين الأشخاص)"],
  manova_functions: ["The mixes of the results that set the groups apart (discriminant functions)", "تركيبات النتائج التي تفرق بين المجموعات (الدوال التمييزية)"],
  manova_structure: ["What each mix is made of", "مكونات كل تركيبة"],
  manova_centroids: ["Where each group stands on each mix", "موقع كل مجموعة على كل تركيبة"],
  manova_levene: ["Levene's test for each result", "اختبار ليفين لكل نتيجة"],
  manova_box: ["Box's test of equal covariance matrices", "اختبار بوكس لتساوي مصفوفات التغاير (Box's M)"],
  manova_slopes: ["Does what is held constant work alike in every group?", "هل يعمل ما تم تثبيته بنفس الشكل في كل مجموعة؟"],
};

export const MANOVA_WORDS: Record<string, Pair> = {
  value: ["Value", "القيمة"],
  partial_eta2: ["Partial eta squared", "مربع إيتا الجزئي"],
  effect_low: ["Effect size, 95% CI, Lower", "حجم الأثر، فترة الثقة 95%: من"],
  effect_high: ["Effect size, 95% CI, Upper", "حجم الأثر، فترة الثقة 95%: إلى"],
  eigenvalue: ["Eigenvalue", "الجذر الكامن"],
  percent: ["% of the difference", "% من الفرق"],
  canonical_r: ["Canonical correlation", "الارتباط القانوني (Canonical)"],
  wilks: ["Wilks' lambda", "لامدا ويلكس"],
  chi2: ["Chi-square", "مربع كاي"],
  structure: ["Correlation with the mix", "ارتباطها بالتركيبة"],
  coefficient: ["Standardised coefficient", "المعامل المعياري"],
  centroid: ["Average of the group", "متوسط المجموعة"],
  m: ["Box's M", "Box's M"],
  f_welch: ["Welch's F", "قيمة ف لولش (Welch)"],
  df2_welch: ["Welch's df2", "درجات الحرية 2 لولش"],
  p_welch: ["Sig. (Welch)", "القيمة الاحتمالية (ولش)"],
  p_welch_holm: ["Sig. (Welch, Holm)", "القيمة الاحتمالية (ولش، هولم)"],
  f_median: ["F, around the median", "قيمة ف حول الوسيط"],
  p_median: ["Sig., around the median", "القيمة الاحتمالية حول الوسيط"],
  box: ["All the results together", "كل النتائج معًا"],
};

const CRITERIA: Record<string, Pair> = {
  pillai: ["Pillai's trace", "أثر بيلاي (Pillai)"],
  wilks: ["Wilks' lambda", "لامدا ويلكس (Wilks)"],
  hotelling: ["Hotelling's trace", "أثر هوتلنج (Hotelling)"],
  roy: ["Roy's largest root", "أكبر جذر لروي (Roy)"],
  welch: ["Johansen's test, for unequal spreads", "اختبار جوهانسن، للانتشار غير المتساوي (Johansen)"],
};

type Locale = "ar" | "en";
const pick = (pair: Pair, locale: Locale) => pair[locale === "ar" ? 1 : 0];

export function manovaRow(id: string, l: ResultLabel, locale: Locale): string | null {
  const parts = l.key.split("|");
  if (id === "manova_tests") {
    const how = CRITERIA[parts[parts.length - 1]];
    return how ? `${l.names.join(" × ")}: ${pick(how, locale)}` : null;
  }
  if (id === "manova_stats") return `${l.names.slice(0, -1).join(" - ")}: ${l.names[l.names.length - 1]}`;
  if (id === "manova_follow") return `${l.names.slice(0, -1).join(" × ")}: ${l.names[l.names.length - 1]}`;
  if (id === "manova_functions" || id === "manova_structure" || id === "manova_centroids") {
    const name = `${locale === "ar" ? "التركيبة" : "Mix"} ${parts[0].replace("function", "")}`;
    return l.names.length > 0 ? `${name}: ${l.names.join(" - ")}` : name;
  }
  return null;
}

const tableOf = (result: DataAnalysisResult, id: string) => result.tables.find((t) => t.id === id);
const at = (t: ResultTable | undefined, row: number, column: string): number | null => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

export interface ManovaTerm {
  /** The columns whose groups are compared: one, or two for the way one changes with the other. */
  names: string[];
  key: string;
  /** A column that is held constant, and not a question. */
  held: boolean;
  /** The row of `manova_tests` that decides, and Pillai's row. */
  lead: number;
  pillai: number;
  welch: number;
  clear: boolean;
  /** Pillai's test and the one for unequal spreads fall on two sides of .05, and the second decides. */
  split: boolean;
  /** The rows of `manova_follow` that belong to it, with the test that decides about each: Welch's where the spreads differ. */
  follow: { row: number; name: string; clear: boolean; welch: boolean; f: number | null; df1: number | null; df2: number | null; p: number | null }[];
}

/** The columns whose groups are compared, one or two. A second one brings a test that names them both. */
export function manovaGroups(result: DataAnalysisResult): string[] {
  const both = tableOf(result, "manova_tests")?.rows.find((r) => r.label.names.length > 1);
  return both ? both.label.names : result.group ? [result.group] : [];
}

/** The results that are not equally spread in the groups, by Levene's test around the median. */
export function manovaUneven(result: DataAnalysisResult): ResultLabel[] {
  const levene = tableOf(result, "manova_levene");
  return levene?.rows.flatMap((r, i) => ((at(levene, i, "p_median") ?? 1) < 0.05 ? [r.label] : [])) ?? [];
}

/** What was tested, in the order of the tables, with the test that decides about each. */
export function manovaTerms(result: DataAnalysisResult): ManovaTerm[] {
  const [tests, follow] = [tableOf(result, "manova_tests"), tableOf(result, "manova_follow")];
  const rowOf = (key: string) => tests?.rows.findIndex((r) => r.label.key === key) ?? -1;
  const p = (row: number) => at(tests, row, "p") ?? 1;
  const terms = (tests?.rows ?? []).flatMap((r) => (r.label.key.endsWith("|pillai") ? [{ key: r.label.key.slice(0, -"|pillai".length), names: r.label.names }] : []));
  const asked = manovaGroups(result);
  const uneven = manovaUneven(result).length > 0;
  return terms.map(({ key, names }) => {
    const [pillai, welch] = [rowOf(`${key}|pillai`), rowOf(`${key}|welch`)];
    const lead = uneven && welch >= 0 ? welch : pillai;
    const split = p(pillai) < 0.05 !== p(lead) < 0.05;
    return {
      key, names, held: names.some((n) => !asked.includes(n)), pillai, welch, split, lead, clear: p(lead) < 0.05,
      follow: (follow?.rows ?? []).flatMap((r, row) => {
        if (r.label.key.split("|").slice(0, -1).join("|") !== key) return [];
        const own = uneven && at(follow, row, "p_welch") !== null;
        const [f, df2] = (own ? ["f_welch", "df2_welch"] : ["f", "df2"]).map((c) => at(follow, row, c));
        // The correction counts all the results, also one that has the usual test only.
        const value = (uneven ? at(follow, row, "p_welch_holm") : null) ?? at(follow, row, "p_holm");
        return [{ row, name: r.label.names[r.label.names.length - 1], clear: (value ?? 1) < 0.05, welch: own, f, df1: at(follow, row, "df1"), df2, p: value }];
      }),
    };
  });
}

interface Tools {
  ar: boolean;
  plain: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  ltr: (s: string) => string;
  say: (en: string, arabic: string) => void;
  warn: (en: string, arabic: string) => void;
  foot: (en: string, arabic: string) => void;
  quote: (s: string) => string;
  list: (names: string[], most?: number) => string;
  find: (id: string) => ResultTable | undefined;
}

export function describeManova(result: DataAnalysisResult, { ar, plain, pText, ltr, say, warn, foot, quote, list, find }: Tools) {
  const [tests, follow, functions, structure, centroids, box, slopes] =
    ["manova_tests", "manova_follow", "manova_functions", "manova_structure", "manova_centroids", "manova_box", "manova_slopes"].map(find);
  const terms = manovaTerms(result);
  const asked = terms.filter((t) => !t.held);
  const held = terms.filter((t) => t.held).map((t) => quote(t.names.join(" ")));
  const results = asked[0]?.follow.map((f) => quote(f.name)) ?? [];
  const same = held.length > 0 ? [`, with ${list(held)} held constant`, `، بتثبيت ${list(held)}`] : ["", ""];
  const told = (name: string, f: number | null, df1: number | null, df2: number | null, p: number | null, eta: number | null) =>
    [
      ...(name ? [ltr(name)] : []),
      ltr(`F(${plain("df", df1)}, ${plain("df", df2)}) = ${plain("f", f)}`),
      pText(p ?? 1),
      ...(eta === null ? [] : [ltr(`ηp² = ${plain("partial_eta2", eta)}`)]),
    ].join(ar ? "، " : ", ");
  const numbers = (row: number) => {
    const value = at(tests, row, "value");
    const [f, df1, df2, p, eta] = ["f", "df1", "df2", "p", "partial_eta2"].map((c) => at(tests, row, c));
    return told(value === null ? "Johansen" : `Pillai's V = ${plain("value", value)}`, f, df1, df2, p, eta);
  };
  const crossed = asked.find((t) => t.names.length > 1);
  // What depends on both columns is read first: it says how the other two are to be read.
  for (const t of [...asked].sort((a, b) => b.names.length - a.names.length)) {
    const [a, b] = t.names.map(quote);
    if (t.names.length > 1) {
      say(
        t.clear ? `The difference between the groups of ${a} in the results taken together (${list(results)}) changes with ${b}${same[0]} (${numbers(t.lead)}).` : `There is no sufficient evidence that the difference between the groups of ${a} in the results taken together (${list(results)}) changes with ${b}${same[0]} (${numbers(t.lead)}).`,
        t.clear ? `الفرق بين مجموعات ${a} في النتائج معًا (${list(results)}) يتغير حسب ${b}${same[1]} (${numbers(t.lead)}).` : `لا توجد أدلة كافية على أن الفرق بين مجموعات ${a} في النتائج معًا (${list(results)}) يتغير حسب ${b}${same[1]} (${numbers(t.lead)}).`,
      );
    } else {
      const [en, arabic] = crossed ? ["", ""] : [` (${list(results)})`, ` (${list(results)})`];
      say(
        t.clear ? `The groups of ${a} differ in the results taken together${en}${same[0]} (${numbers(t.lead)}).` : `There is no sufficient evidence that the groups of ${a} differ in the results taken together${en}${same[0]} (${numbers(t.lead)}). This does not prove that they are alike.`,
        t.clear ? `تختلف مجموعات ${a} في النتائج معًا${arabic}${same[1]} (${numbers(t.lead)}).` : `لا توجد أدلة كافية على أن مجموعات ${a} تختلف في النتائج معًا${arabic}${same[1]} (${numbers(t.lead)}). وهذا لا يثبت أنها متشابهة.`,
      );
    }
    if (t.split) {
      warn(
        `Two tests disagree here. The usual one, Pillai's, takes the spreads as equal in the groups (${numbers(t.pillai)}), and they are not. The answer above follows Johansen's, which does not need that.`,
        `يختلف اختباران هنا. الاختبار المعتاد (بيلاي) يفترض تساوي الانتشار في المجموعات (${numbers(t.pillai)})، وهو غير متساوٍ. والنتيجة المكتوبة بالأعلى تتبع اختبار جوهانسن الذي لا يشترط ذلك.`,
      );
    }
    const [found, rest] = [t.follow.filter((f) => f.clear), t.follow.filter((f) => !f.clear)];
    const each = (all: typeof found) => list(all.map((f) => `${quote(f.name)} (${told(f.welch ? "Welch" : "", f.f, f.df1, f.df2, f.p, f.welch ? null : at(follow, f.row, "partial_eta2"))})`));
    const unclear = list(rest.map((f) => quote(f.name)));
    if (t.names.length > 1 && t.clear && found.length > 0) {
      say(
        `One by one, the difference changes clearly in ${each(found)}.${rest.length > 0 ? ` There is no sufficient evidence of a change in ${unclear}.` : ""}`,
        `وعند النظر إلى كل نتيجة وحدها، يتغير الفرق بوضوح في ${each(found)}.${rest.length > 0 ? ` ولا توجد أدلة كافية على تغيره في ${unclear}.` : ""}`,
      );
    } else if (t.names.length > 1 && t.clear) {
      say(
        "The difference does not change clearly in any single result. What changes is the way the results go together, so the test of all of them is the one to report, and not any one of them.",
        "ولا يتغير الفرق بوضوح في أي نتيجة وحدها. فالذي يتغير هو شكل النتائج معًا، لذلك يُذكر اختبار النتائج معًا، وليس نتيجة واحدة منها.",
      );
    } else if (t.names.length > 1 && found.length > 0) {
      warn(
        `On its own, the difference does change clearly in ${each(found)}. The test that decides is the one that the hypothesis asked about: all the results together, or each of them.`,
        `لكن عند النظر إلى كل نتيجة وحدها يتغير الفرق بوضوح في ${each(found)}. والاختبار الذي يحسم هو الذي تسأل عنه الفرضية: النتائج معًا، أو كل نتيجة وحدها.`,
      );
    } else if (t.clear && found.length > 0) {
      say(
        `One by one, there is a clear difference in ${each(found)}.${rest.length > 0 ? ` There is no sufficient evidence of one in ${unclear}.` : ""}`,
        `وعند النظر إلى كل نتيجة وحدها، يوجد فرق واضح في ${each(found)}.${rest.length > 0 ? ` ولا توجد أدلة كافية على فرق في ${unclear}.` : ""}`,
      );
    } else if (t.clear) {
      say(
        "No single result shows a clear difference on its own. The groups differ in the way the results go together, so the test of all of them is the one to report, and not any one of them.",
        "ولا توجد نتيجة بعينها فيها فرق واضح وحدها. فالمجموعات تختلف في شكل النتائج معًا، لذلك يُذكر اختبار النتائج معًا، وليس نتيجة واحدة منها.",
      );
    } else if (found.length > 0) {
      warn(
        `On its own, ${each(found)} does show a clear difference. The test that decides is the one that the hypothesis asked about: all the results together, or each of them.`,
        `لكن عند النظر إلى كل نتيجة وحدها يظهر فرق واضح في ${each(found)}. والاختبار الذي يحسم هو الذي تسأل عنه الفرضية: النتائج معًا، أو كل نتيجة وحدها.`,
      );
    }
  }
  if (crossed?.clear) {
    const [a, b] = crossed.names.map(quote);
    say(`Because of that change, the overall differences by ${a} and by ${b} are averages that may describe no group well. The first table has the average of each group.`, `وبسبب هذا التغير، فإن الفرق العام حسب ${a} وحسب ${b} مجرد متوسط قد لا يصف أي مجموعة. وفي الجدول الأول متوسط كل مجموعة.`);
  }

  const only = asked.length === 1 ? asked[0] : null;
  if (only?.clear && functions && functions.rows.length > 0) {
    const mine = (t: ResultTable | undefined, column: string) => (t?.rows ?? []).flatMap((r, i) => (r.label.key.startsWith("function1|") ? [{ name: r.label.names.join(" - "), value: at(t, i, column) ?? 0 }] : []));
    const parts = mine(structure, "structure").sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    const places = mine(centroids, "centroid").sort((a, b) => b.value - a.value);
    if (parts.length > 0 && places.length > 1) {
      const [top, last] = [places[0], places[places.length - 1]];
      const strongest = `${quote(parts[0].name)} (${ltr(`r = ${plain("r", parts[0].value)}`)})`;
      const share = ltr(`${plain("percent", at(functions, 0, "percent"))}%`);
      say(
        `${functions.rows.length > 1 ? `One mix of the results holds ${share} of what sets the groups apart.` : "One mix of the results sets the two groups apart."} It goes most with ${strongest}; ${quote(top.name)} stands highest on it and ${quote(last.name)} lowest.`,
        `${functions.rows.length > 1 ? `تركيبة واحدة من النتائج تحمل ${share} مما يفرق بين المجموعات.` : "تركيبة واحدة من النتائج تفرق بين المجموعتين."} وأقوى ارتباط لها مع ${strongest}، وأعلى مجموعة عليها ${quote(top.name)} وأقلها ${quote(last.name)}.`,
      );
    }
    if (places.length > 2) say("These tests do not say which groups differ from which. The comparison of groups for one result shows each pair.", "هذه الاختبارات لا تحدد أي مجموعة تختلف عن أي مجموعة. ومقارنة المجموعات في نتيجة واحدة تعرض كل زوج.");
  }

  const noted = (code: string) => result.notes.filter((n) => n.code === code).map((n) => n.detail);
  const uneven = list(manovaUneven(result).map((l) => quote(l.names.join(" ") || l.key)));
  // Which of the two kinds of test there is a version of that allows for unequal spreads.
  const [whole, single] = [asked.some((t) => t.lead === t.welch), asked.some((t) => t.follow.some((f) => f.welch))];
  // A result without any spread in one group has the usual test only.
  const some = single && asked.some((t) => t.follow.some((f) => !f.welch));
  if (uneven && whole && single) {
    say(
      `These results are not equally spread in the groups: ${uneven}. So the text follows Johansen's test for the results together and Welch's for each one, because neither needs equal spreads.`,
      `انتشار هذه النتائج غير متساوٍ في المجموعات: ${uneven}. لذلك يتبع النص اختبار جوهانسن للنتائج معًا واختبار ولش لكل نتيجة وحدها، لأنهما لا يشترطان تساوي الانتشار.`,
    );
  } else if (noted("uneven_groups").length > 0) {
    warn(
      `The groups differ in size, and these results are not equally spread in them: ${uneven}. ${single ? "The test of the results together" : "These tests"} can then find far too many differences where the small groups are the widely spread ones, and too few where the large groups are.${single ? ` The tests of each result alone are Welch's${some ? " where they can be calculated" : ""}, which allow for it. With these groups there is no dependable test of all the results together that does.` : ""}`,
      `أحجام المجموعات مختلفة، وانتشار هذه النتائج غير متساوٍ فيها: ${uneven}. وعندها قد ${single ? "يُظهر اختبار النتائج معًا" : "تُظهر هذه الاختبارات"} فروقًا أكثر من اللازم بكثير إذا كانت المجموعات الصغيرة هي الأوسع انتشارًا، وأقل من اللازم إذا كانت الكبيرة هي الأوسع.${single ? ` أما اختبارات كل نتيجة وحدها فهي اختبارات ولش التي تراعي ذلك${some ? "، حيث يمكن حسابها" : ""}. ولا يوجد مع هذه المجموعات اختبار للنتائج معًا يراعي ذلك ويمكن الاعتماد عليه.` : ""}`,
    );
  } else if (uneven) {
    const small = noted("tiny_groups").length > 0;
    say(
      `These results are not equally spread in the groups: ${uneven}.${small ? "" : " The groups have nearly the same size, so this usually does little harm, unless one group is spread far more widely than the others."}`,
      `انتشار هذه النتائج غير متساوٍ في المجموعات: ${uneven}.${small ? "" : " وأحجام المجموعات متقاربة جدًا، لذلك يكون تأثيره قليلًا في العادة، إلا إذا كانت مجموعة أوسع انتشارًا بكثير من غيرها."}`,
    );
  }
  const [far] = noted("far_people");
  if (far) {
    warn(
      `People whose answers together are very unusual for their group: ${far.key}. A few such people can change this test.`,
      `عدد الأشخاص الذين إجاباتهم معًا غير معتادة جدًا في مجموعتهم: ${ltr(far.key)}. وعدد قليل منهم قد يغيّر هذا الاختبار.`,
    );
  }
  const alike = noted("results_alike").map((l) => l.names.map(quote).join(ar ? " و" : " and "));
  if (alike.length > 0) {
    warn(
      `These results say nearly the same thing: ${alike.join(ar ? "؛ " : "; ")}. What each one adds beside the other is hard to tell, so their coefficients in a mix are not dependable.`,
      `هذه النتائج تقول الشيء نفسه تقريبًا: ${alike.join("؛ ")}. ويصعب معرفة ما تضيفه كل واحدة مع وجود الأخرى، لذلك لا يُعتمد على معاملاتها في التركيبات.`,
    );
  }
  const bent = slopes?.rows.flatMap((r, i) => ((at(slopes, i, "p") ?? 1) < 0.05 ? [`${quote(r.label.names.join(" "))} (${pText(at(slopes, i, "p") ?? 1)})`] : [])) ?? [];
  if (bent.length > 0) {
    warn(
      `What is held constant does not go with the results in the same way in every group: ${list(bent)}. One comparison “with everything else alike” then does not describe everyone.`,
      `ما تم تثبيته لا يرتبط بالنتائج بنفس الشكل في كل مجموعة: ${list(bent)}. وعندها لا تصف مقارنة واحدة «مع تساوي كل شيء آخر» الجميع.`,
    );
  }

  foot(
    "Four tests answer the same question in the first table of tests. Of these, the text uses Pillai's trace, because it is the least disturbed when the groups are not equally spread (Olson, 1974). With two groups all four give the same p-value.",
    `في جدول الاختبارات أربعة اختبارات تجيب عن السؤال نفسه. والنص يعتمد منها على أثر بيلاي لأنه الأقل تأثرًا عندما لا يتساوى الانتشار في المجموعات (Olson, 1974). ومع مجموعتين فقط تعطي الأربعة نفس القيمة الاحتمالية.`,
  );
  if (asked.some((t) => t.welch >= 0)) {
    foot(
      "Johansen's test (1980) lets every group keep its own spread. The text follows it, and Welch's test for each result, where Levene's test around the median finds unequal spreads. It is shown for one column of groups with nothing held constant, where the smallest group has at least 10 people and df2 is at least twice df1.",
      `اختبار جوهانسن (1980) يترك لكل مجموعة انتشارها الخاص. ويتبعه النص، ومعه اختبار ولش لكل نتيجة، عندما يُظهر اختبار ليفين حول الوسيط أن الانتشار غير متساوٍ. ويظهر عند المقارنة بعمود واحد وبدون تثبيت شيء، وعندما يكون في أصغر مجموعة 10 أشخاص على الأقل، وتكون ${ltr("df2")} ضعف ${ltr("df1")} على الأقل.`,
    );
  }
  if (asked.some((t) => (at(tests, t.pillai, "df1") ?? 0) > t.follow.length)) {
    foot(
      "The p-value of Roy's largest root is smaller than it should be, because its F is an upper limit. It does not decide anything here.",
      "القيمة الاحتمالية لأكبر جذر لروي أصغر مما يجب، لأن قيمة F فيه حد أعلى. لذلك لا يُعتمد عليها هنا.",
    );
  }
  foot(
    "The tests of each result alone are corrected for the number of results (Holm). A clear test of all the results together does not make that correction unnecessary.",
    "اختبارات كل نتيجة وحدها مصححة حسب عدد النتائج (هولم). ووضوح اختبار النتائج معًا لا يُغني عن هذا التصحيح.",
  );
  if (functions) {
    foot(
      "Correlation with the mix: how each result goes with it inside the groups. The coefficient says what a result adds when the others are there, and can change sign for results that overlap.",
      "الارتباط بالتركيبة: علاقة كل نتيجة بها داخل المجموعات. أما المعامل فيوضح ما تضيفه النتيجة مع وجود الباقي، وقد تتغير إشارته عندما تتداخل النتائج.",
    );
  }
  if (asked.length > 1 || held.length > 0) foot("Every row is tested with the others in the model (Type III), as SPSS does.", `كل صف مختبر مع وجود باقي الصفوف في النموذج (${ltr("Type III")})، كما يفعل SPSS.`);
  if (box) {
    foot(
      "Box's test notices small and harmless differences in large samples, and misses large ones in small samples. The app does not let it decide which test to use.",
      "اختبار بوكس يلتقط فروقًا صغيرة لا تضر في العينات الكبيرة، ولا يلتقط الكبيرة في العينات الصغيرة. لذلك لا يحدد البرنامج به أي اختبار يُستخدم.",
    );
  } else if (noted("box_left_out").length > 0) {
    foot("Box's test cannot be calculated here: a group has too few people, or answers that do not differ.", "لا يمكن حساب اختبار بوكس هنا: توجد مجموعة عدد أفرادها قليل جدًا، أو لا تختلف إجاباتها.");
  }
}
