import type { DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";
import { intervalPercent, isClear } from "./chosenSettings";
import type { ShownTable } from "./spssOrder";

/**
 * Words and sentences for two people about one thing, the share of each factor, turning points,
 * careless answers, numbers of a published study, and the smallest difference that matters.
 */
type Locale = "ar" | "en";
type Pair = readonly [en: string, ar: string];

export const SIX_TITLES: Record<string, Pair> = {
  agreement: ["When two people disagree", "عندما يختلف شخصان"],
  importance: ["The share of each factor", "نصيب كل عامل"],
  turning: ["Turning point", "نقطة التحول"],
  answer_signs: ["Who really answered?", "من أجاب بجدية؟"],
  published: ["Numbers of a published study", "أرقام من بحث منشور"],
};

export const SIX_TABLES: Record<string, Pair> = {
  agreement_tests: ["Do the two people matter, and how? (polynomial regression)", "هل للشخصين علاقة بالنتيجة؟ (انحدار كثير الحدود)"],
  agreement_lines: ["Along agreement and disagreement (response surface)", "عند الاتفاق وعند الاختلاف (سطح الاستجابة)"],
  agreement_model: ["Coefficients of the second-degree model", "معاملات نموذج الدرجة الثانية"],
  agreement_groups: ["How far apart they are", "مدى اختلافهما"],
  surface: ["The expected result for each pair of answers", "النتيجة المتوقعة لكل إجابتين"],
  importance: ["The share of each factor (LMG)", "نصيب كل عامل (LMG)"],
  importance_gap: ["The first factor against the second", "العامل الأول مقابل الثاني"],
  turning_point: ["Where the relationship changes", "أين تتغير العلاقة"],
  turning_slopes: ["The relationship before and after it", "العلاقة قبلها وبعدها"],
  turning_fit: ["One line or two", "خط واحد أم خطان"],
  sign_counts: ["Signs of answering without reading", "علامات الإجابة من غير قراءة"],
  signed_people: ["People with a sign", "الأشخاص الذين عليهم علامة"],
  published_slopes: ["The regression behind the table", "الانحدار المحسوب من الجدول"],
  published_tests: ["Does each p-value fit its test?", "هل تناسب كل قيمة احتمالية اختبارها؟"],
  published_means: ["Is each mean possible?", "هل كل متوسط ممكن؟"],
};

export const SIX_WORDS: Record<string, Pair> = {
  both_people: ["Both people, everything together", "الشخصان معًا بكل الحدود"],
  beyond_lines: ["What the curves add", "ما تضيفه المنحنيات"],
  top_on_agreement: ["Is the top away from agreement?", "هل القمة بعيدة عن الاتفاق؟"],
  first_alone: ["First person, the second held constant", "الأول، مع تثبيت الثاني"],
  second_alone: ["Second person, the first held constant", "الثاني، مع تثبيت الأول"],
  first_minus_second: ["First minus second", "الأول ناقص الثاني"],
  agree_slope: ["Agreement: slope (a1)", "الاتفاق: الميل (a1)"],
  agree_curve: ["Agreement: curve (a2)", "الاتفاق: الانحناء (a2)"],
  differ_slope: ["Disagreement: slope (a3)", "الاختلاف: الميل (a3)"],
  differ_curve: ["Disagreement: curve (a4)", "الاختلاف: الانحناء (a4)"],
  ridge: ["Tilt of the ridge (a5)", "ميل القمة (a5)"],
  first_sq: ["First, squared", "مربع الأول"],
  product: ["First × second", "الأول × الثاني"],
  second_sq: ["Second, squared", "مربع الثاني"],
  first: ["First", "الأول"],
  second: ["Second", "الثاني"],
  about_equal: ["About the same", "متقاربان"],
  share_percent: ["Share of the result %", "نصيبه من تباين النتيجة %"],
  of_explained_percent: ["Out of what is explained %", "من جملة ما تفسره العوامل %"],
  leads_percent: ["First in % of samples", "كان الأول في % من العينات"],
  difference_percent: ["Difference (points)", "الفرق (نقطة مئوية)"],
  together: ["All together", "كل العوامل معًا"],
  whole_line: ["One line for everyone", "خط واحد للجميع"],
  before_turn: ["Before the point", "قبل النقطة"],
  after_turn: ["After the point", "بعد النقطة"],
  straight: ["One straight line", "خط مستقيم واحد"],
  bent: ["Two lines that meet", "خطان يلتقيان"],
  same_answer: ["A long run of one answer", "إجابة واحدة متكررة على التوالي"],
  against_itself: ["Same answer to a sentence and its opposite", "نفس الإجابة على الجملة وعكسها"],
  unusual: ["Unusual mix of answers", "خليط إجابات غير معتاد"],
  any_sign: ["At least one sign", "علامة واحدة على الأقل"],
  two_signs: ["Two signs or more", "علامتان أو أكثر"],
  signs: ["Signs", "عدد العلامات"],
  longest: ["Longest run", "أطول تكرار"],
  same: ["One answer", "إجابة واحدة"],
  against: ["Against itself", "تناقض"],
  odd: ["Unusual", "غير معتاد"],
  reported: ["Printed", "المكتوب"],
  reported_p: ["Printed p", "القيمة الاحتمالية المكتوبة"],
  p_low: ["Lowest it can be", "أقل قيمة ممكنة"],
  p_high: ["Highest it can be", "أعلى قيمة ممكنة"],
  answers: ["Answers behind it", "عدد الإجابات وراءه"],
  nearest: ["Nearest possible mean", "أقرب متوسط ممكن"],
  verdict: ["Does it fit?", "هل يناسب؟"],
};

const VERDICTS: Record<string, Pair> = {
  "0": ["No", "لا"],
  "1": ["Yes", "نعم"],
  "2": ["Cannot tell", "لا يمكن الحكم"],
  "3": ["Only if one-sided", "فقط لو كان الاختبار باتجاه واحد"],
};

/** Longer lists stay in the result; the page shows the clearest cases. */
const LISTED = 60;
const word = (text: string): ResultLabel[] => [{ key: text, names: [text] }];
const columnOf = (t: ResultTable, key: string) => t.columns.findIndex((c) => c.key === key);

/** The table as people read it: a grid for the surface, and words for yes, no and "p < .05". */
export function shapeSix(t: ShownTable, locale: Locale): ShownTable {
  const L = (pair: Pair) => pair[locale === "ar" ? 1 : 0];
  const at = (key: string) => t.columns.findIndex((c) => c.format === key);
  if (t.id === "surface") {
    const [a, b, e] = ["first_says", "second_says", "expected"].map(at);
    const marks = [...new Set(t.rows.map((r) => r.cells[a] as number))].sort((x, y) => x - y);
    const text = (v: number) => String(Number(v.toFixed(2)));
    return {
      ...t,
      columns: marks.map((m) => ({ label: { key: text(m), names: [text(m)] }, format: "mean" })),
      rows: [...marks].reverse().map((m) => ({
        label: { key: text(m), names: [text(m)] },
        cells: marks.map((x) => t.rows.find((r) => r.cells[a] === x && r.cells[b] === m)?.cells[e] ?? null),
      })),
    };
  }
  if (t.id === "signed_people") {
    const flags = ["same", "against", "odd"].map(at);
    return {
      ...t,
      rows: t.rows.slice(0, LISTED).map((r) => ({
        ...r,
        label: { ...r.label, names: [`${L(["Row", "الصف"])} ${r.label.key.replace("row", "")}`] },
        cells: r.cells.map((v, i) => (flags.includes(i) ? (v === 1 ? word(L(VERDICTS["1"])) : null) : v)),
      })),
    };
  }
  if (t.id === "published_tests" || t.id === "published_means") {
    const [verdict, relation, p] = ["verdict", "relation", "reported_p"].map(at);
    const hidden = [relation, at("changes")];
    const keep = <T,>(list: T[]) => list.filter((_, i) => !hidden.includes(i));
    return {
      ...t,
      columns: keep(t.columns),
      rows: t.rows.map((r) => ({
        ...r,
        cells: keep(
          r.cells.map((v, i) => {
            if (i === verdict) return word(L(VERDICTS[String(v)] ?? VERDICTS["2"]));
            // "< .05" is a limit, not a value.
            if (i === p && r.cells[relation] !== 0) return word(`${r.cells[relation] === -1 ? "<" : ">"} ${String(v).replace(/^0/, "")}`);
            return v;
          }),
        ),
      })),
    };
  }
  return t;
}

interface Tools {
  locale: Locale;
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
  formatNumber: (key: string, v: number | null) => string;
}

export interface SixReport {
  paragraphs: string[];
  footnotes: string[];
  figures: ReportFigure[];
  /** Those of `paragraphs` that warn about something. */
  cautions: string[];
}

/** Gives the cells of a result by name, and collects sentences in one language. */
function writer(result: DataAnalysisResult, locale: Locale) {
  const report: SixReport = { paragraphs: [], footnotes: [], figures: [], cautions: [] };
  const find = (id: string) => result.tables.find((t) => t.id === id);
  return {
    report,
    find,
    L: (pair: Pair) => pair[locale === "ar" ? 1 : 0],
    say: (en: string, ar: string) => void report.paragraphs.push(locale === "ar" ? ar : en),
    foot: (en: string, ar: string) => void report.footnotes.push(locale === "ar" ? ar : en),
    warn: (en: string, ar: string) => void (report.paragraphs.push(locale === "ar" ? ar : en), report.cautions.push(locale === "ar" ? ar : en)),
    note: (code: string) => result.notes.find((n) => n.code === code)?.detail.key,
    value: (id: string, row: string | number, col: string): number | null => {
      const t = find(id);
      const r = typeof row === "number" ? t?.rows[row] : t?.rows.find((x) => x.label.key === row);
      return t && r ? (r.cells[columnOf(t, col)] ?? null) : null;
    },
  };
}
type Writer = ReturnType<typeof writer>;

const clear = (p: number | null) => p !== null && p < 0.05;

function agreement(result: DataAnalysisResult, w: Writer, { num, pText, locale }: Tools) {
  const { say, foot, value, note } = w;
  const y = result.outcome ?? "";
  const [a, b] = [result.model?.focal ?? "", result.model?.moderator ?? ""];
  const line = (row: string) => ({ b: value("agreement_lines", row, "b") ?? 0, p: value("agreement_lines", row, "p") });
  const both = value("agreement_tests", "both_people", "p");
  if (both !== null && !clear(both)) {
    say(
      `There is no sufficient evidence that “${y}” goes with the answers of either of them (${pText(both)}). This does not prove that there is none.`,
      `لا توجد أدلة كافية على أن «${y}» يرتبط بإجابات أي منهما (${pText(both)}). وهذا لا يثبت عدم وجود علاقة.`,
    );
  } else {
    const [curve, tilt] = [line("differ_curve"), line("differ_slope")];
    const direction = clear(tilt.p);
    const top = value("agreement_tests", "top_on_agreement", "p");
    if (clear(curve.p) && curve.p !== null) {
      if (curve.b < 0) {
        say(
          `Agreement matters: “${y}” gets lower as “${a}” and “${b}” move apart (${pText(curve.p)}).`,
          `الاتفاق له علاقة بالنتيجة: كلما ابتعد «${a}» عن «${b}» قل «${y}» (${pText(curve.p)}).`,
        );
        if (!direction && top !== null && !clear(top)) {
          say(
            "There is no sign that it matters which of them is higher, so this fits the idea that agreement is best.",
            "ولا يوجد ما يدل على أن من منهما أعلى يفرق، وهذا يناسب فكرة أن الاتفاق هو الأفضل.",
          );
        } else if (!direction) {
          say(
            "But the best place is not exactly where both say the same, so agreement is not the whole story.",
            "لكن أفضل نقطة ليست عند تساويهما تمامًا، فالاتفاق وحده لا يفسر كل شيء.",
          );
        }
      } else {
        say(
          `“${y}” gets higher as “${a}” and “${b}” move apart (${pText(curve.p)}). This is the opposite of the idea that agreement is best.`,
          `كلما ابتعد «${a}» عن «${b}» زاد «${y}» (${pText(curve.p)}). وهذا عكس فكرة أن الاتفاق هو الأفضل.`,
        );
      }
    } else {
      say(
        "There is no sufficient evidence that agreement between them matters in itself.",
        "لا توجد أدلة كافية على أن الاتفاق بينهما مهم في حد ذاته.",
      );
    }
    if (direction && tilt.p !== null) {
      const [high, low] = tilt.b > 0 ? [a, b] : [b, a];
      say(
        `Which of them is higher matters: “${y}” is higher when “${high}” is above “${low}” than the other way round (${pText(tilt.p)}).`,
        `اتجاه الاختلاف يفرق: «${y}» أعلى عندما يكون «${high}» أعلى من «${low}» منه في الحالة العكسية (${pText(tilt.p)}).`,
      );
    }
    const level = line("agree_slope");
    if (clear(level.p) && level.p !== null) {
      say(
        `When both say the same, “${y}” is ${level.b > 0 ? "higher" : "lower"} the higher they both are (${pText(level.p)}).`,
        `عندما يتساويان، ${level.b > 0 ? "يزيد" : "يقل"} «${y}» كلما ارتفع الاثنان معًا (${pText(level.p)}).`,
      );
    }
    const alone = [
      [a, b, line("first_alone")],
      [b, a, line("second_alone")],
    ] as const;
    for (const [who, other, s] of alone) {
      if (!clear(s.p) || s.p === null) continue;
      say(
        `On the whole, among cases with the same “${other}”, “${y}” goes ${s.b > 0 ? "up" : "down"} with “${who}” (B = ${num("b", s.b)}, ${pText(s.p)}).`,
        `إجمالًا، عند تثبيت «${other}»، ${s.b > 0 ? "يزيد" : "يقل"} «${y}» كلما زاد «${who}» (المعامل ${num("b", s.b)}، ${pText(s.p)}).`,
      );
    }
    const gap = line("first_minus_second");
    if (gap.p !== null) {
      if (clear(gap.p)) say(`The two relationships are different (${pText(gap.p)}).`, `والعلاقتان مختلفتان (${pText(gap.p)}).`);
      else say("There is no sufficient evidence that one of them has a different relationship from the other.", "ولا توجد أدلة كافية على أن علاقة أحدهما تختلف عن علاقة الآخر.");
    }
  }
  if (note("people_mostly_agree") !== undefined) {
    say(
      "Fewer than one case in ten shows a clear difference between the two, so there is little to learn here about disagreement.",
      "الحالات التي اختلفا فيها بوضوح أقل من 10%، فالمعلومات عن الاختلاف قليلة.",
    );
  }
  if (note("scales_look_different") !== undefined) {
    say(
      "The two columns do not seem to use the same scale. This comparison has a meaning only when a number means the same in both.",
      "يبدو أن العمودين ليسا على مقياس واحد. ولا معنى لهذه المقارنة إلا إذا كان للرقم نفس المعنى في الاثنين.",
    );
  }
  say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
  foot(
    `Second-degree polynomial regression with response surface analysis (Edwards, 2002). Both columns are measured from one shared middle, ${note("shared_middle") ?? ""}.`,
    `انحدار كثير الحدود من الدرجة الثانية مع تحليل سطح الاستجابة (Edwards, 2002). العمودان محسوبان من نقطة وسط مشتركة: \u200e${note("shared_middle") ?? ""}\u200e.`,
  );
  foot(
    "“About the same” means less than half a standard deviation apart. These three groups only describe; no test uses them.",
    "«متقاربان» تعني أن الفرق أقل من نصف انحراف معياري. هذه المجموعات الثلاث للوصف فقط ولا يعتمد عليها أي اختبار.",
  );
  foot(
    result.robust ? "Standard errors: HC3, which allow for unequal spread." : "Standard errors assume equal spread of the errors.",
    result.robust ? "الأخطاء المعيارية بطريقة HC3، وهي لا تفترض تساوي التشتت." : "الأخطاء المعيارية تفترض تساوي تشتت الأخطاء.",
  );
  foot(
    `In the table of expected results, a column is a value of “${a}” and a row a value of “${b}”. An empty cell means that nobody is near it.`,
    `في جدول النتيجة المتوقعة، العمود قيمة لـ«${a}» والصف قيمة لـ«${b}». الخلية الفارغة تعني أنه لا يوجد أحد قريب منها.`,
  );

  const grid = w.find("surface");
  if (grid) {
    const shown = shapeSix({ ...grid, columns: grid.columns.map((c) => ({ label: c, format: c.key })) }, locale);
    w.report.figures.push({
      type: "surface",
      caption: w.L([
        "The expected result for each pair of answers: the darker, the higher. The framed squares are where both say the same.",
        "النتيجة المتوقعة لكل إجابتين: كلما كان اللون أغمق كانت أعلى. المربعات ذات الإطار هي التي يتساوى فيها الاثنان.",
      ]),
      x: a,
      y: b,
      marks: shown.columns.map((c) => c.label.key),
      cells: shown.rows.map((r) => r.cells.map((v) => (typeof v === "number" ? { value: v, text: v.toFixed(2) } : null))).reverse(),
    });
  }
}

function importance(result: DataAnalysisResult, w: Writer, { label, pText, formatNumber, locale }: Tools) {
  const { say, foot, value, note, find } = w;
  const y = result.outcome ?? "";
  const rows = find("importance")?.rows.filter((r) => r.label.key !== "together") ?? [];
  const percent = (v: number | null) => {
    const text = `${formatNumber("percent", v)}%`;
    return locale === "ar" ? `\u200e${text}\u200e` : text;
  };
  const share = (row: string, col = "share_percent") => value("importance", row, col);
  const p = value("model_fit", 0, "p");
  if (rows.length < 2 || p === null) return;
  say(
    `Together, these factors account for ${percent(share("together"))} of the differences in “${y}” (${pText(p)}).`,
    `تفسر هذه العوامل معًا ${percent(share("together"))} من التباين في «${y}» (${pText(p)}).`,
  );
  if (!clear(p)) {
    say(
      "There is no sufficient evidence that they explain anything, so do not rely on their shares.",
      "ولا توجد أدلة كافية على أنها تفسر شيئًا، فلا تعتمد على أنصبتها.",
    );
  } else {
    const [first, second] = rows.map((r) => label(r.label));
    say(
      `The largest share belongs to “${first}”: ${percent(share(rows[0].label.key))} of the differences, which is ${percent(share(rows[0].label.key, "of_explained_percent"))} of what they explain together.`,
      `أكبر نصيب لـ«${first}»: ${percent(share(rows[0].label.key))} من التباين، أي ${percent(share(rows[0].label.key, "of_explained_percent"))} مما تفسره العوامل معًا.`,
    );
    const low = value("importance_gap", 0, "ci_low_percent");
    if (low !== null && low > 0) {
      say(`Its lead over “${second}” is clear.`, `وتقدمه على «${second}» واضح.`);
    } else {
      say(
        `Its lead over “${second}” is not certain: “${first}” came first in ${percent(share(rows[0].label.key, "leads_percent"))} of the repeated samples.`,
        `لكن تقدمه على «${second}» غير مؤكد: كان «${first}» الأول في ${percent(share(rows[0].label.key, "leads_percent"))} من العينات المعادة.`,
      );
    }
    w.report.figures.push({
      type: "shares",
      caption: w.L(["How what the factors explain together is shared between them.", "كيف يتوزع ما تفسره العوامل معًا بينها."]),
      bars: rows.map((r) => {
        const part = share(r.label.key, "of_explained_percent") ?? 0;
        return { name: label(r.label), percent: part, text: `${formatNumber("percent", part)}%`, other: false };
      }),
    });
  }
  say(
    "The shares belong to this list of factors. Adding or removing a factor changes them, and a large share is not a cause.",
    "هذه الأنصبة تخص هذه القائمة من العوامل. إضافة عامل أو حذفه يغيرها، والنصيب الكبير ليس دليلًا على السبب.",
  );
  foot(
    "Each share is what the factor adds to R², averaged over every order of entering the factors (Lindeman, Merenda and Gold, 1980).",
    "نصيب كل عامل هو ما يضيفه إلى معامل التحديد، كمتوسط لكل ترتيب ممكن لدخول العوامل (Lindeman, Merenda & Gold, 1980).",
  );
  foot(
    `95% intervals: percentile bootstrap, ${note("boot_samples")} samples, seed ${note("boot_seed")}. A share cannot be below zero, so an interval that stays above zero proves nothing by itself.`,
    `فترات الثقة 95% بإعادة المعاينة (Percentile bootstrap)، بعدد \u200e${note("boot_samples")}\u200e عينة وبداية ثابتة \u200e${note("boot_seed")}\u200e. النصيب لا يكون أقل من الصفر، لذلك بقاء الفترة فوق الصفر لا يثبت شيئًا وحده.`,
  );
  const dropped = note("boot_dropped");
  if (dropped !== undefined) foot(`${dropped} of these samples could not be calculated and were left out.`, `تعذر حساب \u200e${dropped}\u200e من هذه العينات فتم استبعادها.`);
}

function turning(result: DataAnalysisResult, w: Writer, { num, pText }: Tools) {
  const { say, warn, foot, value, note } = w;
  const y = result.outcome ?? "";
  const x = result.model?.focal ?? "";
  const p = value("turning_point", 0, "p");
  if (p === null) return;
  const slope = (row: string) => ({ b: value("turning_slopes", row, "b") ?? 0, p: value("turning_slopes", row, "p") });
  const tell = (row: string, en: string, ar: string) => {
    const s = slope(row);
    if (clear(s.p)) {
      say(
        `${en}, each extra 1 in “${x}” goes with ${num("b", Math.abs(s.b))} ${s.b > 0 ? "more" : "less"} in “${y}”.`,
        `${ar}، كل زيادة بمقدار 1 في «${x}» يقابلها ${s.b > 0 ? "زيادة" : "نقص"} بمقدار ${num("b", Math.abs(s.b))} في «${y}».`,
      );
    } else {
      say(`${en}, there is no sufficient evidence of a relationship with “${y}”.`, `${ar}، لا توجد أدلة كافية على وجود علاقة مع «${y}».`);
    }
  };
  if (clear(p)) {
    const [at, low, high] = ["value", "ci_low", "ci_high"].map((c) => num("mean", value("turning_point", 0, c)));
    say(
      `The relationship between “${x}” and “${y}” changes at about ${at} (${pText(p)}). The 95% confidence interval of this place runs from ${low} to ${high}.`,
      `العلاقة بين «${x}» و«${y}» تتغير عند ${at} تقريبًا (${pText(p)}). وفترة الثقة 95% لهذه النقطة من ${low} إلى ${high}.`,
    );
    tell("before_turn", "Before it", "قبلها");
    tell("after_turn", "After it", "بعدها");
    if (note("turn_at_the_edge") !== undefined) {
      say(
        "The place is not well known, because it could be at the edge of what was searched.",
        "مكان النقطة غير محدد جيدًا، لأنه قد يكون عند طرف المدى الذي تم البحث فيه.",
      );
    }
    const point = (row: string, end: string): [number, number] => [value("lines", row, `x_${end}`) ?? 0, value("lines", row, `y_${end}`) ?? 0];
    w.report.figures.push({
      type: "lines",
      caption: w.L(["The expected result before and after the point.", "النتيجة المتوقعة قبل النقطة وبعدها."]),
      x,
      y,
      ordered: false,
      lines: ["before_turn", "after_turn"].map((row) => ({ name: w.L(SIX_WORDS[row]), from: point(row, "low"), to: point(row, "high") })),
    });
  } else {
    say(
      `There is no sufficient evidence of a turning point (${pText(p)}), so one straight line is enough to describe these people. This does not prove that there is none.`,
      `لا توجد أدلة كافية على وجود نقطة تحول (${pText(p)})، فيكفي خط مستقيم واحد لوصف هؤلاء الأشخاص. وهذا لا يثبت عدم وجودها.`,
    );
    tell("whole_line", "On the whole", "إجمالًا");
  }
  if (note("small_for_turn") !== undefined) {
    warn("Finding a turning point needs many people. With fewer than 100, a real one is easy to miss.", "البحث عن نقطة تحول يحتاج إلى عدد كبير. مع أقل من 100 شخص، قد توجد النقطة ولا تظهر.");
  }
  say("This compares different people. It does not show that stopping at this point is enough for one person.", "هذه مقارنة بين أشخاص مختلفين، ولا تثبت أن التوقف عند هذه النقطة يكفي لشخص بعينه.");
  foot(
    `Two straight lines that meet at an unknown place (Hansen, 2017). The p-value allows for the search, with ${note("boot_samples")} random samples and seed ${note("boot_seed")}.`,
    `خطان مستقيمان يلتقيان عند نقطة غير معروفة (Hansen, 2017). القيمة الاحتمالية تراعي أن النقطة تم البحث عنها، بعدد \u200e${note("boot_samples")}\u200e عينة عشوائية وبداية ثابتة \u200e${note("boot_seed")}\u200e.`,
  );
  foot("The point was looked for where at least a tenth of the people are on each side.", "البحث عن النقطة كان حيث يوجد على كل جانب عُشر الأشخاص على الأقل.");
}

function signs(result: DataAnalysisResult, w: Writer, { num, formatNumber, locale }: Tools) {
  const { say, foot, value, note, find } = w;
  const count = (row: string) => num("n", value("sign_counts", row, "n"));
  const share = `${formatNumber("percent", value("sign_counts", "any_sign", "percent"))}%`;
  const any = value("sign_counts", "any_sign", "n") ?? 0;
  const two = (value("sign_counts", "two_signs", "n") ?? 0) > 0;
  if (any === 0) {
    say(`None of the ${result.rowsUsed} people shows a sign of answering without reading.`, `لا توجد أي علامة على الإجابة من غير قراءة عند ${result.rowsUsed} شخصًا.`);
  } else {
    say(
      `${any} of ${result.rowsUsed} people (${share}) show at least one sign of answering without reading${two ? `, and ${count("two_signs")} show two or more` : ""}.`,
      `عدد من ظهرت عليهم علامة واحدة على الأقل ${any} من ${result.rowsUsed} (${locale === "ar" ? `\u200e${share}\u200e` : share})${two ? `، ومنهم ${count("two_signs")} عليهم علامتان أو أكثر` : ""}.`,
    );
    say(
      "A sign is a reason to look, not proof. Honest people can show one too, and the app removes nobody.",
      "العلامة سبب للمراجعة وليست دليلًا. قد تظهر عند شخص أجاب بصدق، والبرنامج لا يحذف أحدًا.",
    );
  }
  if (note("no_opposite_items") !== undefined) {
    say(
      "No axis here has both a sentence and its opposite, so that sign was not checked.",
      "لا يوجد هنا محور فيه جملة وعكسها، لذلك لم تُفحص هذه العلامة.",
    );
  }
  if (note("no_distance") !== undefined) {
    say("There are too few complete answers to look for unusual mixes.", "الإجابات الكاملة أقل من أن تسمح بالبحث عن خليط غير معتاد.");
  }
  const skipped = note("not_judged");
  if (skipped !== undefined) say(`Not judged, because they left most items empty: ${skipped}.`, `لم يُحكم عليهم لأنهم تركوا معظم الفقرات فارغة: ${skipped}.`);
  const listed = find("signed_people")?.rows.length ?? 0;
  if (listed > LISTED) foot(`The table shows the first ${LISTED} of ${listed} people, those with most signs first.`, `الجدول يعرض أول ${LISTED} من ${listed} شخصًا، والأكثر علامات أولًا.`);
  foot(
    `One answer: ${note("run_limit")} or more items in a row with the same answer, in the order of the file.`,
    `إجابة واحدة: ${note("run_limit")} فقرات متتالية أو أكثر بنفس الإجابة، حسب ترتيب الأعمدة في الملف.`,
  );
  if (note("no_opposite_items") === undefined) {
    foot("Against itself: clearly agreeing, or clearly disagreeing, with items and with the reversed items of the same axis.", "تناقض: موافقة واضحة، أو رفض واضح، على الفقرات وعلى الفقرات المعكوسة من نفس المحور.");
  }
  if (note("no_distance") === undefined) {
    foot("Unusual: Mahalanobis distance with p < .001, for people who answered every item.", "غير معتاد: مسافة ماهالانوبيس عند مستوى أقل من 0.001، لمن أجاب عن كل الفقرات.");
  }
}

function published(result: DataAnalysisResult, w: Writer, { label, num, pText, locale }: Tools) {
  const { say, foot, find, value } = w;
  const quote = (s: string) => (locale === "ar" ? `«\u2068${s}\u2069»` : `“${s}”`);
  const list = (names: string[]) => names.map(quote).join(locale === "ar" ? "، " : ", ");
  const pick = (id: string, col: string, wanted: number) => {
    const t = find(id);
    return t ? t.rows.filter((r) => r.cells[columnOf(t, col)] === wanted).map((r) => label(r.label)) : [];
  };
  const [tests, means] = [find("published_tests"), find("published_means")];
  if (tests || means) {
    const wrong = [...pick("published_tests", "verdict", 0), ...pick("published_means", "verdict", 0)];
    const total = (tests?.rows.length ?? 0) + (means?.rows.length ?? 0);
    if (wrong.length === 0) say(`Checked: ${total}. None of them contradicts itself.`, `تم فحص ${total}، ولا يوجد رقم يناقض نفسه.`);
    else say(`Checked: ${total}. These do not fit: ${list(wrong)}.`, `تم فحص ${total}. أرقام لا تتناسب مع بعضها: ${list(wrong)}.`);
    const changes = pick("published_tests", "changes", 1);
    if (changes.length > 0) say(`The conclusion itself would change in: ${list(changes)}.`, `والحكم نفسه (دال أو غير دال) يتغير في: ${list(changes)}.`);
    const oneSided = pick("published_tests", "verdict", 3);
    if (oneSided.length > 0) say(`These fit only a one-sided test. See whether the study says that it used one: ${list(oneSided)}.`, `أرقام لا تناسب إلا اختبارًا باتجاه واحد، فانظر هل ذكر البحث أنه استخدمه: ${list(oneSided)}.`);
    const unknown = pick("published_means", "verdict", 2);
    if (unknown.length > 0) say(`With this many answers every mean is possible, so nothing can be said about: ${list(unknown)}.`, `مع هذا العدد من الإجابات كل المتوسطات ممكنة، فلا يمكن الحكم على: ${list(unknown)}.`);
    if (wrong.length > 0) {
      say(
        "A number that does not fit is often a typing error, or a correction that the table does not mention. It is not proof of anything worse.",
        "الرقم غير المناسب سببه في الغالب خطأ كتابة، أو تصحيح لم يذكره الجدول. وليس دليلًا على ما هو أسوأ.",
      );
    }
    foot("Every value that rounds to the printed number was allowed for.", "الفحص يسمح بكل قيمة يمكن تقريبها إلى الرقم المكتوب.");
    if (means) foot("Means: possible only for answers that are whole numbers (the GRIM test, Brown and Heathers, 2017).", "فحص المتوسطات يصلح فقط للإجابات التي هي أرقام صحيحة (اختبار GRIM، Brown & Heathers, 2017).");
    return;
  }
  const slopes = find("published_slopes");
  const [p, r2] = [value("model_fit", 0, "p"), value("model_fit", 0, "r2")];
  if (!slopes || p === null || r2 === null) return;
  const y = result.outcome ?? "";
  const share = `${(100 * r2).toFixed(1)}%`;
  say(
    `From these correlations, the factors together account for ${share} of the differences in “${y}” (${pText(p)}).`,
    `بحساب هذه الارتباطات، تفسر العوامل معًا ${locale === "ar" ? `\u200e${share}\u200e` : share} من التباين في «${y}» (${pText(p)}).`,
  );
  const found = slopes.rows.filter((r) => clear(value("published_slopes", r.label.key, "p")));
  for (const r of found) {
    const [beta, own] = [value("published_slopes", r.label.key, "beta") ?? 0, value("published_slopes", r.label.key, "p") ?? 1];
    say(
      `“${label(r.label)}” goes with ${beta > 0 ? "a higher" : "a lower"} “${y}” when the other factors are alike (Beta = ${num("beta", beta)}, ${pText(own)}).`,
      `«${label(r.label)}» ترتبط زيادته ${beta > 0 ? "بارتفاع" : "بانخفاض"} «${y}» عند تساوي باقي العوامل (بيتا = ${num("beta", beta)}، ${pText(own)}).`,
    );
  }
  if (found.length === 0) say("No factor stands out clearly on its own.", "ولا يوجد عامل بعينه تظهر علاقته بوضوح.");
  say("This shows a relationship, not a cause.", "هذه علاقة، وليست دليلًا على السبب.");
  foot(
    "Linear regression from the correlation table. The printed numbers are rounded, so the last digits can differ from those of the study.",
    "انحدار خطي محسوب من جدول الارتباط. الأرقام المنشورة مقربة، لذلك قد تختلف الأرقام الأخيرة عما في البحث.",
  );
}

export function describeSix(result: DataAnalysisResult, tools: Tools): SixReport {
  const w = writer(result, tools.locale);
  if (result.analysis === "agreement") agreement(result, w, tools);
  if (result.analysis === "importance") importance(result, w, tools);
  if (result.analysis === "turning") turning(result, w, tools);
  if (result.analysis === "answer_signs") signs(result, w, tools);
  if (result.analysis === "published") published(result, w, tools);
  return w.report;
}

/** What an interval says about the smallest difference that matters. */
export const verdictOf = (low: number, high: number, matters: number): "matters" | "small" | "unknown" =>
  low >= matters || high <= -matters ? "matters" : low > -matters && high < matters ? "small" : "unknown";

/** The intervals that can be held against the smallest difference that matters. `clear`: there is a difference, by the interval or by p when the interval has another level. */
function intervalsOf(result: DataAnalysisResult): { table: ResultTable; rows: { row: ResultTable["rows"][number]; low: number; high: number; clear: boolean }[] } | null {
  const source = [
    ["t_test", "welch"],
    ["games_howell", null],
    ["paired_test", null],
    ["repeated_pairs", null],
    ["correlation_pairs", null],
  ].find(([id]) => result.tables.some((t) => t.id === id));
  const t = source && result.tables.find((x) => x.id === source[0]);
  // The correlations of a published table stand beside a regression, which has its own sentences.
  if (!t || !["compare_groups", "repeated", "correlation"].includes(result.analysis)) return null;
  const [low, high, holm, single] = ["ci_low", "ci_high", "p_holm", "p"].map((c) => columnOf(t, c));
  const rows = t.rows
    .filter((r) => source[1] === null || r.label.key === source[1])
    .flatMap((r) => {
      const [a, b] = [r.cells[low] ?? null, r.cells[high] ?? null];
      return a === null || b === null ? [] : [{ row: r, low: a, high: b, clear: isClear(result, a, b, r.cells[holm] ?? r.cells[single] ?? null) }];
    });
  return rows.length > 0 ? { table: t, rows } : null;
}

/** Whether the result would say more if the person had written the smallest difference that matters. */
export const asksForLimit = (result: DataAnalysisResult) => (result.matters ?? null) === null && (intervalsOf(result)?.rows.some((r) => !r.clear) ?? false);

/** No difference, or not enough information? Read from the 95% intervals that the tables show. */
export function describeLimits(result: DataAnalysisResult, { locale, label, num }: Tools): { paragraphs: string[]; footnotes: string[] } {
  const { report, say, foot } = writer(result, locale);
  const found = intervalsOf(result);
  if (!found) return report;
  const rows = found.rows.map(({ row, low, high, clear }) => ({ name: label(row.label), low, high, clear }));
  const relation = found.table.id === "correlation_pairs";
  const format = relation ? "r" : "diff";
  const thing = relation ? (["relationship", "للعلاقة", "علاقة"] as const) : (["difference", "للفرق", "فرق"] as const);
  const limit = result.matters ?? null;
  const crosses = rows.some((r) => !r.clear);
  if (limit === null) {
    // What the person can do about it is a next step, not a part of the result.
    if (crosses && rows.length === 1) {
      const [from, to] = [num(format, rows[0].low), num(format, rows[0].high)];
      say(
        `No ${thing[0]}, or not enough information? The 95% confidence interval for the ${thing[0]} runs from ${from} to ${to}. Values outside it are less compatible with these answers. If all the values inside it are small to you, there is no ${thing[0]} that matters. If some are large, these people are not enough to tell.`,
        `هل لا ${relation ? "توجد" : "يوجد"} ${thing[2]}، أم أن المعلومات لا تكفي؟ فترة الثقة 95% ${thing[1]} من ${from} إلى ${to}، والقيم خارجها أقل توافقًا مع هذه الإجابات. إذا كانت كل القيم داخلها صغيرة في نظرك، فلا ${relation ? "توجد" : "يوجد"} ${thing[2]} مهم${relation ? "ة" : ""}. وإذا كان بعضها كبيرًا، فهؤلاء الأشخاص لا يكفون للحكم.`,
      );
    }
    return report;
  }
  const l = num(format, limit);
  /** An interval beyond the limit says nothing yet while p says that there may be no difference at all. */
  const judged = (r: (typeof rows)[number]) => (verdictOf(r.low, r.high, limit) === "matters" && !r.clear ? "doubtful" : verdictOf(r.low, r.high, limit));
  if (rows.length === 1) {
    const [row] = rows;
    const [from, to] = [num(format, row.low), num(format, row.high)];
    const verdict = judged(row);
    if (verdict === "doubtful") {
      say(
        `It is not possible to tell yet: the whole 95% confidence interval for the ${thing[0]}, from ${from} to ${to}, is beyond ${l}, but p is not below .05. More people could settle it.`,
        `لا يمكن الحكم بعد: فترة الثقة 95% ${thing[1]} من ${from} إلى ${to}، وكلها أبعد من ${l}، لكن القيمة الاحتمالية ليست أقل من \u200e.05\u200e. عدد أكبر من الأشخاص قد يحسم الأمر.`,
      );
    }
    if (verdict === "matters") say(`The ${thing[0]} matters: the whole interval is beyond ${l}, the smallest that matters to you.`, `${relation ? "العلاقة مهمة" : "الفرق مهم"}: فترة الثقة كلها أبعد من ${l}، وهو أصغر ما يهمك.`);
    if (verdict === "small") {
      say(
        `${crosses ? `There is no ${thing[0]} that matters to you` : `There is a ${thing[0]}, but it is too small to matter to you`}: the 95% confidence interval, from ${from} to ${to}, is all within ${l}.`,
        `${crosses ? `لا ${relation ? "توجد علاقة تهمك" : "يوجد فرق يهمك"}` : relation ? "توجد علاقة، لكنها أصغر من أن تهمك" : "يوجد فرق، لكنه أصغر من أن يهمك"}: فترة الثقة 95% من ${from} إلى ${to}، وكلها أقل من ${l}.`,
      );
    }
    if (verdict === "unknown") {
      say(
        `It is not possible to tell yet: the 95% confidence interval for the ${thing[0]} runs from ${from} to ${to}, which includes values below and above ${l}. More people could settle it.`,
        `لا يمكن الحكم بعد: فترة الثقة 95% ${thing[1]} من ${from} إلى ${to}، وفيها قيم أصغر من ${l} وأكبر منه. عدد أكبر من الأشخاص قد يحسم الأمر.`,
      );
    }
  } else {
    const names = (...wanted: ReturnType<typeof judged>[]) => {
      const found = rows.filter((r) => wanted.includes(judged(r))).map((r) => r.name);
      const comma = locale === "ar" ? "، " : "; ";
      return found.length === 0 ? "" : found.slice(0, 12).join(comma) + (found.length > 12 ? (locale === "ar" ? "، وغيرها" : "; and others") : "");
    };
    const [big, small, unknown] = [names("matters"), names("small"), names("unknown", "doubtful")];
    if (big) say(`Beyond ${l}, the smallest that matters to you: ${big}.`, `أكبر من ${l}، وهو أصغر ما يهمك: ${big}.`);
    if (small) say(`Too small to matter to you: ${small}.`, `أصغر من أن يهمك: ${small}.`);
    if (unknown) say(`Not enough information to tell: ${unknown}.`, `المعلومات لا تكفي للحكم: ${unknown}.`);
  }
  const usual = intervalPercent(result) === 95;
  foot(
    `Smallest ${thing[0]} that matters, chosen by the researcher: ${l}. It has a meaning only when it was chosen before seeing the result.${usual ? " The 95% interval is stricter than the usual equivalence test (TOST), which uses 90%." : ""}`,
    `أصغر ${thing[2]} مهم${relation ? "ة" : ""} حسب اختيار الباحث: ${l}. لا معنى له إلا إذا اختير قبل رؤية النتيجة.${usual ? " وفترة الثقة 95% أشد من اختبار التكافؤ المعتاد (TOST) الذي يستخدم 90%." : ""}`,
  );
  return report;
}
