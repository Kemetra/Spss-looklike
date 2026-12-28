import type { DataAnalysisResult, ResultLabel, ResultTable } from "../types/dataAnalysis";

/** Words and sentences for the people who are missing from the data: those who left something empty beside those who
    answered it, late answers beside early ones, and the sample beside those who were asked or the population.
    It never gives a mark for the study and never says that a bias is gone. What the file cannot show is said each time. */
type Pair = readonly [en: string, ar: string];
type Locale = "ar" | "en";
type Task = "left" | "late" | "asked" | "population";

export const WHO_MISSING_TITLE: Pair = ["Who is missing from the data?", "من الغائب عن البيانات؟"];

export const WHO_MISSING_TABLES: Record<string, Pair> = {
  gone_people: ["The two sides that are compared", "الطرفان في هذه المقارنة"],
  gone_means: ["The averages of the two sides", "متوسطات الطرفين"],
  gone_gaps: ["How far apart the averages are", "الفرق بين المتوسطات"],
  gone_shares: ["The groups on the two sides", "المجموعات في الطرفين"],
  gone_tests: ["Do the two sides have the same groups?", "هل المجموعات متشابهة في الطرفين؟"],
  gone_together: ["All the columns together (logistic regression)", "كل الأعمدة معًا (الانحدار اللوجستي)"],
  asked_people: ["How many were asked and how many answered", "عدد من وصلهم الاستبيان وعدد من أجابوا"],
  asked_groups: ["Each group in the sample and in the numbers that are known", "كل مجموعة في العينة وفي الأرقام المعروفة"],
  asked_tests: ["Does the sample differ from those numbers?", "هل تختلف العينة عن هذه الأرقام؟"],
};
export const WHO_MISSING_COUNTS = ["n_here", "n_gone", "asked"];
export const WHO_MISSING_ONE_DECIMAL = ["gap_points"];

const SIDES: Record<"left" | "late", { here: Pair; gone: Pair; lost: Pair; diff: Pair }> = {
  left: { here: ["Answered", "من أجابوا"], gone: ["Missing", "الغائبون"], lost: ["Missing in this group %", "الغائبون من هذه المجموعة %"], diff: ["Missing minus answered", "الغائبون ناقص من أجابوا"] },
  late: { here: ["Early", "المبكرون"], gone: ["Late", "المتأخرون"], lost: ["Late in this group %", "المتأخرون من هذه المجموعة %"], diff: ["Late minus early", "المتأخرون ناقص المبكرين"] },
};
const pick = (pair: Pair, locale: Locale) => pair[locale === "ar" ? 1 : 0];
const taskOf = (result: DataAnalysisResult) => (result.more?.task ?? "left") as Task;

/** The names of rows and columns, which hang on what was compared. */
export function whoMissingWords(result: DataAnalysisResult, locale: Locale): Record<string, string> {
  const task = taskOf(result);
  const words: Record<string, Pair> = {
    cohen_w: ["Cohen's w", "كوهين (w)"],
    asked: ["Asked", "من وصلهم الاستبيان"],
    rate_percent: ["Response rate %", "نسبة الاستجابة %"],
    sample_percent: ["In the sample %", "في العينة %"],
    low_percent: ["95% CI, Lower", "فترة الثقة 95%: من"],
    high_percent: ["95% CI, Upper", "فترة الثقة 95%: إلى"],
    known_percent: task === "asked" ? ["Among those asked %", "بين من وصلهم الاستبيان %"] : ["In the population %", "في المجتمع %"],
    gap_points: ["Difference (points)", "الفرق (نقطة مئوية)"],
  };
  if (task === "asked") words.answered = ["Answered", "من أجابوا"];
  if (task === "left" || task === "late") {
    const { here, gone, lost, diff } = SIDES[task];
    const of = (side: Pair, en: string, ar: string): Pair => [`${side[0]}: ${en}`, `${side[1]}: ${ar}`];
    Object.assign(words, {
      here, gone, diff, lost_percent: lost,
      n_here: of(here, "N", "العدد"), mean_here: of(here, "Mean", "المتوسط"), sd_here: of(here, "Std. Deviation", "الانحراف المعياري"), here_percent: of(here, "%", "النسبة %"),
      n_gone: of(gone, "N", "العدد"), mean_gone: of(gone, "Mean", "المتوسط"), sd_gone: of(gone, "Std. Deviation", "الانحراف المعياري"), gone_percent: of(gone, "%", "النسبة %"),
      least_d: ["Smallest d that this many people usually show", "أصغر d يظهر عادة مع هذا العدد"],
      together: ["All the columns together", "كل الأعمدة معًا"],
    } satisfies Record<string, Pair>);
  }
  return Object.fromEntries(Object.entries(words).map(([key, pair]) => [key, pick(pair, locale)]));
}

const groupName = (l: ResultLabel) => l.names[1] ?? l.names[0] ?? l.key;

export function whoMissingRow(id: string, l: ResultLabel, locale: Locale): string | null {
  if (id === "asked_people") return pick(["Everyone", "الجميع"], locale);
  // The groups that nobody came from stand together in one row. Our words begin it, so that a name in the other language stays in its place.
  if (l.key.endsWith("|nobody")) return pick([`Groups of “${l.names[0]}” with nobody in the file`, `مجموعات «${l.names[0]}» التي لا يوجد منها أحد في الملف`], locale);
  return id === "gone_shares" || id === "asked_groups" ? `${l.names[0]}: ${groupName(l)}` : null;
}

const tableOf = (result: DataAnalysisResult, id: string) => result.tables.find((t) => t.id === id);
const at = (t: ResultTable | undefined, row: number, column: string): number | null => t?.rows[row]?.cells[t.columns.findIndex((c) => c.key === column)] ?? null;

export interface MissingGap {
  /** The table that decides, and its row. */
  table: "gone_gaps" | "gone_tests" | "asked_tests";
  row: number;
  key: string;
  name: string;
  /** Corrected for the number of columns. */
  p: number;
  clear: boolean;
}

/** One comparison for each column, in the order of the tables. */
export function missingGaps(result: DataAnalysisResult): MissingGap[] {
  return (["gone_gaps", "gone_tests", "asked_tests"] as const).flatMap((table) => {
    const t = tableOf(result, table);
    return (t?.rows ?? []).map((r, row) => {
      const p = at(t, row, "p_holm") ?? at(t, row, "p") ?? 1;
      return { table, row, key: r.label.key, name: r.label.names[0] ?? r.label.key, p, clear: p < 0.05 };
    });
  });
}

/** One person moves the percentage of a smaller group by more than twenty points. */
const FEWEST_IN_GROUP = 5;

interface Share {
  /** Null for the small groups, taken together. */
  name: string | null;
  some: number;
  all: number;
}

/** The groups of one column with the highest and the lowest percentage, and how many of how many people that is. A few people
    in small groups can make the whole difference, so those stand beside them, taken together. */
function endsOf(t: ResultTable | undefined, key: string, counts: (row: number) => [some: number, all: number]): Share[] {
  const groups = (t?.rows ?? []).flatMap((r, row) => {
    const [some, all] = counts(row);
    return r.label.key.startsWith(`${key}|`) && !r.label.key.endsWith("|nobody") ? [{ name: groupName(r.label), some, all }] : [];
  }).sort((a, b) => b.some / b.all - a.some / a.all);
  const small = groups.filter((g) => g.all < FEWEST_IN_GROUP);
  const large = groups.filter((g) => g.all >= FEWEST_IN_GROUP);
  const ends = (of: Share[]) => (of.length > 1 ? [of[0], of[of.length - 1]] : of);
  if (large.length === 0) return ends(groups);
  const sum = (of: "some" | "all") => small.reduce((n, g) => n + g[of], 0);
  return [...ends(large), ...(small.length > 1 ? [{ name: null, some: sum("some"), all: sum("all") }] : small)];
}

/** The numbers of one test, as a thesis writes them. */
export function missingTest(result: DataAnalysisResult, gap: MissingGap, plain: (key: string, v: number | null) => string): string {
  const t = tableOf(result, gap.table);
  const of = (column: string) => at(t, gap.row, column);
  if (gap.table === "gone_gaps") return `t(${plain("df", of("df"))}) = ${plain("t", of("t"))}`;
  return `χ²(${plain("df", of("df"))}) = ${plain("chi2", of("chi2"))}`;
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
  range: (t: ResultTable | undefined, i: number, low?: string, high?: string, key?: string) => string | null;
  notes: (code: string) => string[];
}

/** "60.0% of “home” (12 of 20), 20.0% of “campus” (8 of 40)". */
function sharesIn(ends: Share[], percent: (v: number | null) => string, quote: (s: string) => string): Pair {
  const each = ends.map(({ name, some, all }): Pair => {
    const share = percent((100 * some) / all);
    return [
      `${share} of ${name === null ? `the groups of fewer than ${FEWEST_IN_GROUP} people, taken together` : quote(name)} (${some} of ${all})`,
      `${share} من ${name === null ? `المجموعات التي فيها أقل من ${FEWEST_IN_GROUP} أشخاص معًا` : quote(name)} (${some} من ${all})`,
    ];
  });
  return [each.map((x) => x[0]).join(", "), each.map((x) => x[1]).join("، ")];
}

/** More sentences than this about single columns say less than the table. */
const MOST_SENTENCES = 6;
const MORE_IN_TABLE: Pair = ["The tables show the others.", "والباقي في الجداول."];

export function describeWhoMissing(result: DataAnalysisResult, tools: Tools) {
  const task = taskOf(result);
  if (task === "left" || task === "late") describeSides(result, tools, task);
  else describeKnown(result, tools, task);
}

function describeSides(result: DataAnalysisResult, { ar, plain, pText, ltr, say, warn, foot, quote, list, range, notes }: Tools, task: "left" | "late") {
  const [people, means, gaps, shares, together] = ["gone_people", "gone_means", "gone_gaps", "gone_shares", "gone_together"].map((id) => tableOf(result, id));
  const left = task === "left";
  const rowOf = (key: string) => people?.rows.findIndex((r) => r.label.key === key) ?? -1;
  const [here, gone] = [rowOf("here"), rowOf("gone")].map((i) => at(people, i, "n") ?? 0);
  const lost = at(people, rowOf("gone"), "percent") ?? 0;
  const percent = (v: number | null) => ltr(`${plain("percent", v)}%`);
  const empty = (result.further?.others ?? []).map(quote);
  if (left) {
    say(
      `Of ${here + gone} people, ${gone} (${percent(lost)}) left ${empty.length > 1 ? `all of these empty: ${list(empty)}` : `${empty[0] ?? ""} empty`}. Here they are called missing.`,
      `عدد الأشخاص هنا ${here + gone}، ومنهم ${gone} (${percent(lost)}) تركوا ${empty.length > 1 ? `كل هذه الخانات فارغة: ${list(empty)}` : `${empty[0] ?? ""} فارغًا`}. ونسميهم هنا الغائبين.`,
    );
    const [part] = notes("partly_answered");
    if (part) say(`People who answered some of these and not all count as people who were there: ${part}.`, `من أجابوا عن بعض هذه الخانات فقط يُحسبون من الحاضرين، وعددهم ${part}.`);
  } else {
    const by = result.group ? quote(result.group) : null;
    const start = by ? (result.more?.day ?? result.more?.number?.toString() ?? null) : null;
    // Where most people share the last moment, the engine takes that moment itself as the late one.
    const how: Pair =
      start !== null ? [`from ${ltr(start)} on in ${by}`, `من ${ltr(start)} وما بعده في ${by}`]
      : lost > 50 ? [`the last moment in ${by}, which most people share`, `آخر وقت في ${by}، وفيه أجاب أغلب الأشخاص`]
      : by ? [`after the moment in ${by} by which at least half of them had answered`, `بعد الوقت الذي كان نصفهم على الأقل قد أجابوا عنده حسب ${by}`]
      : ["the later half of the rows", "النصف الأخير من الصفوف"];
    say(`${gone} people (${percent(lost)}) answered late and ${here} early. Late means ${how[0]}.`, `عدد من أجابوا متأخرين ${gone} (${percent(lost)})، ومن أجابوا مبكرين ${here}. والمتأخر هنا: ${how[1]}.`);
    const [away] = notes("excluded_rows");
    if (away) say(`Left out, because nothing says when they answered: ${away}.`, `تم استبعاد من لا يُعرف وقت إجابتهم، وعددهم ${away}.`);
  }

  const [them, others]: [Pair, Pair] = left ? [["the missing people", "الغائبين"], ["those who answered", "من أجابوا"]] : [["the late ones", "المتأخرين"], ["the early ones", "المبكرين"]];
  const all = missingGaps(result);
  const [clear, unclear] = [all.filter((g) => g.clear), all.filter((g) => !g.clear)];
  if (clear.length > 0) {
    say(
      `There is a clear difference between ${them[0]} and ${others[0]} in ${list(clear.map((g) => quote(g.name)))}.`,
      `يوجد فرق واضح بين ${them[1]} و${others[1]} في ${list(clear.map((g) => quote(g.name)))}.`,
    );
    for (const g of clear.slice(0, MOST_SENTENCES)) {
      if (g.table === "gone_gaps") {
        const m = means?.rows.findIndex((r) => r.label.key === g.key) ?? -1;
        const [theirs, rest] = [plain("mean", at(means, m, "mean_gone")), plain("mean", at(means, m, "mean_here"))].map(ltr);
        const d = ltr(`d = ${plain("cohen_d", at(gaps, g.row, "cohen_d"))}`);
        const [diff, interval] = [ltr(plain("diff", at(gaps, g.row, "diff"))), range(gaps, g.row)];
        say(
          `${quote(g.name)}: ${them[0]} average ${theirs}, and ${others[0]} ${rest}. The difference is ${diff} (95% interval ${interval}, ${pText(g.p)}, ${d}).`,
          `${quote(g.name)}: متوسط ${them[1]} ${theirs}، ومتوسط ${others[1]} ${rest}. والفرق ${diff} (فترة الثقة 95% ${interval}، ${pText(g.p)}، ${d}).`,
        );
      } else {
        const ends = endsOf(shares, g.key, (row) => {
          const [away, there] = ["n_gone", "n_here"].map((c) => at(shares, row, c) ?? 0);
          return [away, away + there];
        });
        const told = sharesIn(ends, percent, quote);
        say(
          `${quote(g.name)} (${pText(g.p)}). ${left ? "Missing" : "Answered late"}: ${told[0]}.`,
          `${quote(g.name)} (${pText(g.p)}). نسبة ${them[1]}: ${told[1]}.`,
        );
      }
    }
    if (clear.length > MOST_SENTENCES) say(...MORE_IN_TABLE);
    if (left) {
      warn(
        "A result that uses only those who answered describes people like them, and not everybody who was there at the start.",
        "النتيجة التي تعتمد على من أجابوا فقط تصف من يشبهونهم، ولا تصف كل من كانوا في البداية.",
      );
    }
  }
  if (unclear.length > 0) {
    const least = unclear.flatMap((g) => (g.table === "gone_gaps" ? [at(gaps, g.row, "least_d") ?? 0] : []));
    const most = Math.max(0, ...least);
    say(
      `There is no sufficient evidence of a difference in ${list(unclear.map((g) => quote(g.name)))}. This does not prove that the two sides are alike.${most > 0 ? ` With this many people, a difference in averages smaller than about ${ltr(`d = ${plain("cohen_d", most)}`)} can easily go unseen.` : ""}`,
      `لا توجد أدلة كافية على وجود فرق في ${list(unclear.map((g) => quote(g.name)))}. وهذا لا يثبت أن الطرفين متشابهان.${most > 0 ? ` ومع هذا العدد من الأشخاص، من السهل ألا يظهر فرق في المتوسطات أصغر من ${ltr(`d = ${plain("cohen_d", most)}`)} تقريبًا.` : ""}`,
    );
  }
  const joint = at(together, 0, "p");
  if (joint !== null) {
    const numbers = `${ltr(`χ²(${plain("df", at(together, 0, "df"))}) = ${plain("chi2", at(together, 0, "chi2"))}`)}${ar ? "، " : ", "}${pText(joint)}`;
    if (joint < 0.05) say(`Taken together, these columns tell the two sides apart (${numbers}).`, `وعند النظر إلى هذه الأعمدة معًا، فهي تفرق بين الطرفين (${numbers}).`);
    else say(`Taken together, these columns do not clearly tell the two sides apart (${numbers}).`, `وعند النظر إلى هذه الأعمدة معًا، لا يظهر أنها تفرق بوضوح بين الطرفين (${numbers}).`);
  }

  const named = (code: string) => list(notes(code).map(quote));
  const unknown = named("unknown_of_gone");
  if (unknown) warn(`Every one of ${them[0]} left this empty, so whether they differ in it cannot be judged: ${unknown}.`, `كل ${them[1]} تركوا هذا فارغًا، لذلك لا يمكن الحكم هل يختلفون فيه: ${unknown}.`);
  const [blank] = notes("nothing_known");
  if (blank) {
    say(
      `People with nothing in any of the columns compared here: ${blank}. They count in the percentages above and in no comparison.${left ? " Somebody who joined only later looks like this too." : ""}`,
      `عدد من ليس لديهم أي إجابة في الأعمدة التي نقارن بها: ${blank}. وهم محسوبون في النسب بالأعلى، ولا يدخلون في أي مقارنة.${left ? " ومن انضم لاحقًا فقط يظهر هكذا أيضًا." : ""}`,
    );
  }
  const skipped = named("skipped_outcome");
  if (skipped) say(`Not compared, because the answers are all alike or one side has fewer than two people: ${skipped}.`, `لم تتم المقارنة هنا لأن الإجابات كلها متشابهة أو لأن في أحد الطرفين أقل من شخصين: ${skipped}.`);
  if (notes("few_missing").length > 0) warn("One of the two sides has fewer than 10 people in at least one column. One person can change such a comparison.", "في أحد الطرفين أقل من 10 أشخاص في عمود واحد على الأقل. وشخص واحد يمكن أن يغيّر هذه المقارنة.");
  if (left) {
    warn(
      `What the missing people would have answered in ${list(empty)} cannot be judged. Nobody measured it, and no comparison here can show it.`,
      `ما كان الغائبون سيجيبون به في ${list(empty)} لا يمكن الحكم عليه، فلم يقسه أحد، ولا تكشفه أي مقارنة هنا.`,
    );
    say(
      "People who never took part are not in the file, so nothing about them can be judged here either. That needs the number of people who were asked, or the percentages of the population.",
      "من لم يشاركوا من البداية ليسوا في الملف، فلا يمكن الحكم على شيء يخصهم هنا أيضًا. ويلزم لذلك عدد من وصلهم الاستبيان، أو نسب المجتمع.",
    );
  } else {
    warn(
      "Late answers are only a hint about the people who never answered. That these are like the late ones is an assumption, and whether it holds cannot be judged from this file.",
      "الإجابات المتأخرة مجرد إشارة إلى من لم يجيبوا أبدًا. والقول إنهم يشبهون المتأخرين افتراض، ولا يمكن الحكم على صحته من هذا الملف.",
    );
  }

  if (gaps) {
    foot(
      `Averages by Welch's t-test, which does not need equal spreads. A difference is ${left ? "missing minus answered" : "late minus early"}. The last column has the smallest Cohen's d that this test finds at .05 in four studies of five with this many people. ${all.length > 1 ? "It allows for the number of columns that are compared. " : ""}It hangs on the numbers of people and not on what was found.`,
      `المتوسطات باختبار ولش (Welch) الذي لا يشترط تساوي الانتشار. والفرق هو ${left ? "الغائبون ناقص من أجابوا" : "المتأخرون ناقص المبكرين"}. والعمود الأخير فيه أصغر قيمة لكوهين د يجدها الاختبار عند مستوى 0.05 في أربع دراسات من كل خمس بهذا العدد من الأشخاص${all.length > 1 ? "، بعد التصحيح حسب عدد الأعمدة" : ""}، وهو يعتمد على العدد لا على النتيجة.`,
    );
  }
  shareNotes({ foot, notes, named }, Boolean(shares));
  if (all.length > 1) foot("The p-values are corrected for the number of columns that were compared (Holm).", "القيم الاحتمالية مصححة حسب عدد الأعمدة التي تمت مقارنتها (هولم).");
  const [needed] = notes("few_for_together");
  if (needed) foot(`There is no test of all the columns together: it needs at least ${needed} people on each side who answered all of them. With fewer it finds too much.`, `لا يوجد هنا اختبار لكل الأعمدة معًا، لأنه يحتاج في كل طرف إلى ${needed} شخصًا على الأقل أجابوا عنها كلها. ومع عدد أقل يُظهر فروقًا أكثر من اللازم.`);
  if (notes("together_unsettled").length > 0) foot("There is no test of all the columns together, because its calculation did not come to an end with these answers.", "لا يوجد هنا اختبار لكل الأعمدة معًا، لأن حسابه لم يصل إلى نهاية مع هذه الإجابات.");
  if (notes("apart_together").length > 0) foot("Together the columns separate the two sides completely: they tell of everybody here on which side they are.", "الأعمدة معًا تفصل بين الطرفين تمامًا، فمنها يُعرف كل شخص هنا في أي طرف هو.");
}

/** How the tests of groups were done. */
function shareNotes({ foot, notes, named }: Pick<Tools, "foot" | "notes"> & { named: (code: string) => string }, shown: boolean) {
  if (!shown) return;
  const exact = named("exact_used");
  if (exact) foot(`Some groups are too small for chi-square, so these have an exact p-value: ${exact}.`, `بعض المجموعات أصغر مما يحتاجه مربع كاي، لذلك فالقيمة الاحتمالية هنا دقيقة: ${exact}.`);
  const [seed] = notes("simulation_seed");
  if (seed) foot(`Exact values that cannot be counted one by one come from 100,000 random tables, seed ${seed}. The same file gives the same number every time.`, `القيم الدقيقة التي لا يمكن حسابها كاملة تأتي من 100,000 جدول بالمحاكاة وبداية ثابتة ${seed}. نفس الملف يعطي نفس الرقم كل مرة.`);
}

function describeKnown(result: DataAnalysisResult, { ar, plain, pText, ltr, say, warn, foot, quote, list, notes }: Tools, task: "asked" | "population") {
  const [people, groups] = ["asked_people", "asked_groups"].map((id) => tableOf(result, id));
  const percent = (v: number | null) => ltr(`${plain("percent", v)}%`);
  const asked = task === "asked";
  const [all, answered, rate] = ["asked", "answered", "rate_percent"].map((c) => at(people, 0, c));
  const everybody = asked && all !== null && all === answered && notes("totals_differ").length === 0;
  if (everybody) {
    say(`All of the ${all} people who were asked answered, so nobody is missing among them.`, `كل من وصلهم الاستبيان أجابوا، وعددهم ${all}، فلا يوجد بينهم غائب.`);
  } else if (people) {
    say(`Of the ${all} people who were asked, ${answered} answered. The response rate is ${percent(rate)}.`, `عدد من وصلهم الاستبيان ${all}، ومن أجابوا ${answered}. ونسبة الاستجابة ${percent(rate)}.`);
  }
  const gaps = missingGaps(result);
  const [clear, unclear] = [gaps.filter((g) => g.clear), gaps.filter((g) => !g.clear)];
  const nobody = groups?.rows.some((r) => r.label.key.endsWith("|nobody")) ?? false;
  for (const g of clear.slice(0, MOST_SENTENCES)) {
    const numbers = `${ltr(missingTest(result, g, plain))}${ar ? "، " : ", "}${pText(g.p)}`;
    if (asked) {
      const told = sharesIn(endsOf(groups, g.key, (row) => [at(groups, row, "n") ?? 0, at(groups, row, "asked") ?? 0]), percent, quote);
      say(
        `The groups of ${quote(g.name)} did not answer equally often (${numbers}). Answered: ${told[0]}.`,
        `لم تتساوَ مجموعات ${quote(g.name)} في نسبة الاستجابة (${numbers}). نسبة من أجابوا: ${told[1]}.`,
      );
    } else {
      const gapOf = (row: number) => Math.abs(at(groups, row, "gap_points") ?? 0);
      const far = (groups?.rows ?? []).flatMap((r, row) => (r.label.key.startsWith(`${g.key}|`) ? [{ row, label: r.label }] : [])).sort((a, b) => gapOf(b.row) - gapOf(a.row))[0];
      if (!far) continue;
      const [ours, known] = [at(groups, far.row, "sample_percent"), at(groups, far.row, "known_percent")];
      if (far.label.key.endsWith("|nobody")) {
        say(
          `The sample does not look like the population in ${quote(g.name)} (${numbers}). The widest gap is that some groups have nobody here at all. Together they are ${percent(known)} of the population.`,
          `العينة لا تشبه المجتمع في ${quote(g.name)} (${numbers}). وأكبر فرق أن بعض المجموعات لا يوجد منها أحد هنا، وهي معًا ${percent(known)} من المجتمع.`,
        );
        continue;
      }
      const name = quote(groupName(far.label));
      say(
        `The sample does not look like the population in ${quote(g.name)} (${numbers}). The widest gap: ${name} is ${percent(ours)} of the sample and ${percent(known)} of the population.`,
        `العينة لا تشبه المجتمع في ${quote(g.name)} (${numbers}). وأكبر فرق: نسبة ${name} هي ${percent(ours)} في العينة و${percent(known)} في المجتمع.`,
      );
    }
  }
  if (clear.length > MOST_SENTENCES) say(...MORE_IN_TABLE);
  groups?.rows.forEach((r, i) => {
    if (!r.label.key.endsWith("|nobody")) return;
    const [name, count, known] = [quote(r.label.names[0] ?? ""), at(groups, i, "asked"), percent(at(groups, i, "known_percent"))];
    warn(
      asked ? `From some groups of ${name} nobody answered. Together they are ${count} of the people who were asked (${known}), and nothing about them can be judged.` : `Some groups of ${name} have nobody in the sample. Together they are ${known} of the population, and nothing about them can be judged.`,
      asked ? `بعض مجموعات ${name} لم يجب منها أحد. وعدد من وصلهم الاستبيان منها ${count} (${known})، ولا يمكن الحكم على شيء يخصهم.` : `بعض مجموعات ${name} لا يوجد منها أحد في العينة. وهي معًا ${known} من المجتمع، ولا يمكن الحكم على شيء يخصها.`,
    );
  });
  if (clear.length > 0) {
    if (nobody) {
      say(
        "“Correct the sample” can do nothing for groups that have nobody here. For the others it needs their percentages without those groups, so that they add up to 100. The result then speaks only of the groups that are here.",
        "تحليل «تصحيح العينة» لا يستطيع شيئًا للمجموعات التي لا يوجد منها أحد هنا. أما الباقي فيحتاج إلى نسبه بدون تلك المجموعات، بحيث يكون مجموعها 100. وعندها تتكلم النتيجة عن المجموعات الموجودة فقط.",
      );
    } else {
      say(
        "“Correct the sample” can give each group its real share in averages and percentages. It corrects only what is known here.",
        "يمكن لتحليل «تصحيح العينة» أن يعطي كل مجموعة نسبتها الحقيقية في المتوسطات والنسب. وهو يصحح ما نعرفه هنا فقط.",
      );
    }
  }
  if (unclear.length > 0) {
    const names = list(unclear.map((g) => `${quote(g.name)} (${pText(g.p)})`));
    say(
      asked ? `There is no sufficient evidence that the groups answered more or less often than one another in ${names}. This does not prove that they answered alike.` : `There is no sufficient evidence that the sample differs from the population in ${names}. This does not prove that the two are alike.`,
      asked ? `لا توجد أدلة كافية على أن بعض المجموعات أجابت أكثر من غيرها في ${names}. وهذا لا يثبت أنها متساوية.` : `لا توجد أدلة كافية على أن العينة تختلف عن المجتمع في ${names}. وهذا لا يثبت أنهما متشابهان.`,
    );
  }

  const named = (code: string) => list(notes(code).map(quote));
  const others = notes("totals_differ");
  if (others.length > 0) warn(`The numbers of people asked do not give one total. The response rate above uses ${all}, and other numbers here add up to ${list(others)}. Check them.`, `أعداد من وصلهم الاستبيان لا تعطي مجموعًا واحدًا. فنسبة الاستجابة بالأعلى محسوبة على ${all}، ومجموع أعداد أخرى هنا ${list(others)}. راجعها.`);
  const without = named("group_unknown");
  if (without) {
    warn(
      asked ? `Some people left this empty, so nobody knows their group, and the rates of its groups look lower than they were: ${without}.` : `Some people left this empty and are not in its percentages: ${without}.`,
      asked ? `بعض الأشخاص تركوا هذا فارغًا فلا تُعرف مجموعتهم، ولذلك تبدو نسب الاستجابة لمجموعاته أقل من الحقيقة: ${without}.` : `بعض الأشخاص تركوا هذا فارغًا، ولا يدخلون في نسبه: ${without}.`,
    );
  }
  const open = named("group_unknown_open");
  if (open) {
    say(
      `Whether the groups answered equally often cannot be said for ${open}. Some people left it empty, and which group they belong to may decide it.`,
      `لا يمكن القول هل تساوت المجموعات في نسبة الاستجابة في ${open}، فبعض الأشخاص تركوه فارغًا، وقد تتوقف الإجابة على المجموعات التي ينتمون إليها.`,
    );
  }
  const even = named("group_unknown_even");
  if (even) {
    foot(
      `The test counts the people who left it empty in the groups that answered least, so its difference is the smallest that there can have been: ${even}.`,
      `الاختبار يحسب من تركوه فارغًا ضمن المجموعات الأقل استجابة، فالفرق فيه هو أصغر فرق ممكن: ${even}.`,
    );
  }
  if (everybody) {
    warn(
      "Whether the people who were asked stand for everybody that the study is about cannot be judged from these numbers. That hangs on how they were chosen.",
      "لا يمكن الحكم من هذه الأعداد هل يمثل من وصلهم الاستبيان كل من تتكلم عنهم الدراسة، فهذا يعتمد على طريقة اختيارهم.",
    );
  } else if (asked) {
    warn(
      groups
        ? "Inside each group, whether the people who did not answer think like those who did cannot be judged. Nobody measured them."
        : "Whether the people who did not answer differ from those who did cannot be judged: the number alone does not say who they are. If you know how many of each group were asked, such as each branch, write it too.",
      groups
        ? "داخل كل مجموعة لا يمكن الحكم هل من لم يجيبوا يفكرون مثل من أجابوا، فلم يقسهم أحد."
        : "لا يمكن الحكم هل يختلف من لم يجيبوا عمن أجابوا، فالعدد وحده لا يخبرنا من هم. إذا كنت تعرف عدد من وصلهم الاستبيان من كل مجموعة، مثل كل فرع، فاكتبه أيضًا.",
    );
    foot(
      "A response rate alone says nothing about bias: a low one can do little harm, and a high one can hide much (Groves, 2006).",
      "نسبة الاستجابة وحدها لا تدل على التحيز: قد تكون منخفضة وضررها قليل، وقد تكون مرتفعة وتخفي الكثير (Groves, 2006).",
    );
  } else {
    warn(
      "How many people were asked and did not answer is not known here, so whether they differ from those who answered cannot be judged. A sample can look like the population in these columns and differ from it in what the study asks about.",
      "لا نعرف هنا عدد من وصلهم الاستبيان ولم يجيبوا، لذلك لا يمكن الحكم هل يختلفون عمن أجابوا. وقد تشبه العينة المجتمع في هذه الأعمدة وتختلف عنه في موضوع الدراسة.",
    );
  }
  if (groups && gaps.length > 0) {
    foot(
      asked ? "Chi-square on who answered and who did not in each group. The intervals are Wilson's, for the share of each group in the sample." : "Chi-square for goodness of fit. It takes the percentages of the population as exact. The intervals are Wilson's.",
      asked ? "مربع كاي على من أجابوا ومن لم يجيبوا في كل مجموعة. وفترات الثقة بطريقة ويلسون (Wilson) لنسبة كل مجموعة في العينة." : "مربع كاي لحسن المطابقة، وهو يعتبر نسب المجتمع دقيقة. وفترات الثقة بطريقة ويلسون (Wilson).",
    );
  } else if (groups) {
    foot("The intervals are Wilson's, for the share of each group in the sample.", "فترات الثقة بطريقة ويلسون (Wilson) لنسبة كل مجموعة في العينة.");
  }
  shareNotes({ foot, notes, named }, Boolean(groups));
  // A column of which nothing can be said was compared too, and counts in the correction.
  if (gaps.length > 0 && gaps.length + notes("group_unknown_open").length > 1) foot("The p-values are corrected for the number of columns that were compared (Holm).", "القيم الاحتمالية مصححة حسب عدد الأعمدة التي تمت مقارنتها (هولم).");
}
