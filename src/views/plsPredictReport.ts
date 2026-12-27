import type { CellMark, DataAnalysisResult, ReportFigure, ResultLabel, ResultTable } from "../types/dataAnalysis";
import type { Grid, Pair } from "./printer";

/** How well a PLS-SEM model predicts the answers of people that it has not seen (PLSpredict and CVPAT). */

/** Folded on the screen, in the page and in the workbook. */
export const PREDICT_MORE: Record<string, Pair> = {
  pls_predict: ["Predicting people the model has not seen: items (PLSpredict)", "توقع إجابات أشخاص لم يرهم النموذج: الفقرات (PLSpredict)"],
  pls_predict_axes: ["Predicting people the model has not seen: axes (PLSpredict)", "توقع إجابات أشخاص لم يرهم النموذج: المحاور (PLSpredict)"],
  pls_cvpat_average: ["Is the model better than the average? Axes (CVPAT)", "هل النموذج أفضل من المتوسط؟ المحاور (CVPAT)"],
  pls_cvpat_lines: ["Is the model better than a linear regression? Axes (CVPAT)", "هل النموذج أفضل من الانحدار الخطي؟ المحاور (CVPAT)"],
  pls_cvpat_items_average: ["Is the model better than the average? Items (CVPAT)", "هل النموذج أفضل من المتوسط؟ الفقرات (CVPAT)"],
  pls_cvpat_items_lines: ["Is the model better than a linear regression? Items (CVPAT)", "هل النموذج أفضل من الانحدار الخطي؟ الفقرات (CVPAT)"],
};
/** On the page only. */
export const PREDICT_PRINTOUT: Record<string, Pair> = {
  pls_predict_items_left_seen: ["Errors of the predicted items: descriptives", "أخطاء توقع الفقرات: الوصف الإحصائي"],
  pls_predict_items_seen: ["Predicted items: descriptives", "القيم المتوقعة للفقرات: الوصف الإحصائي"],
  pls_predict_axes_left_seen: ["Errors of the predicted axes: descriptives", "أخطاء توقع المحاور: الوصف الإحصائي"],
  pls_predict_axes_seen: ["Predicted axes: descriptives", "القيم المتوقعة للمحاور: الوصف الإحصائي"],
};
export const PREDICT_GRIDS: Record<string, Grid> = {
  pls_predict_items_left: { title: ["Error of each prediction: the answer minus the prediction", "خطأ كل توقع: الإجابة ناقص القيمة المتوقعة"], people: true },
  pls_predict_items: { title: ["Predicted answers of each person", "الإجابات المتوقعة لكل شخص"], people: true },
  pls_predict_axes_left: { title: ["Error of each predicted score: the score minus the prediction", "خطأ كل درجة متوقعة: الدرجة ناقص القيمة المتوقعة"], people: true },
  pls_predict_axes_given: { title: ["Predicted scores of each person", "الدرجات المتوقعة لكل شخص"], people: true },
};
export const PREDICT_WORDS: Record<string, Pair> = {
  q2_predict: ["Q²predict", "Q²predict"],
  rmse_lm: ["Linear model (LM): RMSE", "الانحدار الخطي (LM RMSE)"],
  rmse_ia: ["Average (IA): RMSE", "المتوسط (IA RMSE)"],
  mae_lm: ["Linear model (LM): MAE", "الانحدار الخطي (LM MAE)"],
  mae_ia: ["Average (IA): MAE", "المتوسط (IA MAE)"],
  loss: ["Loss of the model", "خسارة النموذج (Loss)"],
  gap: ["Difference", "الفرق"],
  overall: ["All together", "الكل معًا"],
};
export function predictHeading(table: string, column: string): Pair | undefined {
  if (table === "pls_predict" && column === "rmse") return ["PLS-SEM: RMSE", "النموذج (PLS-SEM RMSE)"];
  if (table === "pls_predict" && column === "mae") return ["PLS-SEM: MAE", "النموذج (PLS-SEM MAE)"];
  if (table === "pls_predict_axes" && column === "rmse") return ["RMSE", "RMSE"];
  if (table === "pls_predict_axes" && column === "mae") return ["MAE", "MAE"];
  if (column !== "loss_other") return undefined;
  return table.endsWith("_lines") ? ["Loss of the linear model (LM)", "خسارة الانحدار الخطي (LM)"] : ["Loss of the average (IA)", "خسارة المتوسط (IA)"];
}
export const PREDICT_NOTES: Record<string, (names: string) => Pair> = {
  predict_few: (n) => [
    `How well the model predicts new people is not shown, because that needs at least ${n} people.`,
    `لا تظهر قدرة النموذج على توقع أشخاص جدد، لأن حسابها يحتاج إلى ${n} شخصًا على الأقل.`,
  ],
  predict_axes_of_axes: () => [
    "How well the model predicts new people is not shown, because this version does not calculate it for a model with an axis made of axes.",
    "لا تظهر قدرة النموذج على توقع أشخاص جدد، لأن هذه النسخة لا تحسبها لنموذج فيه محور مكوَّن من محاور.",
  ],
  predict_failed: () => [
    "How well the model predicts new people could not be calculated, because the model has no solution in some parts of the data.",
    "تعذر حساب قدرة النموذج على توقع أشخاص جدد، لأن النموذج ليس له حل في بعض أجزاء البيانات.",
  ],
  predict_no_lines: () => [
    "The model is not compared with a linear regression, because there are too few people for so many items, or some items repeat each other.",
    "لا تظهر مقارنة النموذج بالانحدار الخطي، لأن عدد الأشخاص قليل بالنسبة إلى عدد الفقرات، أو لأن بعض الفقرات تكرر بعضها.",
  ],
};

/** Two errors that are printed alike are neither better nor worse. */
const alike = (a: number, b: number) => a.toFixed(3) === b.toFixed(3);
const at = (t: ResultTable | undefined, row: string, col: string): number | null => t?.rows.find((r) => r.label.key === row)?.cells[t.columns.findIndex((c) => c.key === col)] ?? null;

/** The errors of the model beside those of the linear regression, and tests that go in favour of the model. */
export function predictMarks(id: string, columns: string[], numbers: (number | null)[][], locale: "ar" | "en"): { marks?: (CellMark | null)[][]; legend?: string } {
  const ar = locale === "ar";
  if (id === "pls_predict" || id === "pls_predict_axes") {
    const place = (key: string) => columns.indexOf(key);
    let compared = false;
    const marks = numbers.map((row) =>
      row.map((v, c): CellMark | null => {
        if (v === null) return null;
        if (columns[c] === "q2_predict") return v > 0 ? "good" : "low";
        const other = row[place(`${columns[c]}_lm`)] ?? null;
        if (!["rmse", "mae"].includes(columns[c]) || other === null || alike(v, other)) return null;
        compared = true;
        return v < other ? "good" : "high";
      }),
    );
    return {
      marks,
      legend: [
        ar ? "Q²predict: الأخضر أكبر من الصفر، أي أن التوقع أفضل من المتوسط، والأحمر ليس كذلك." : "Q²predict: green is above zero, so the prediction is better than the average; red is not.",
        ...(compared ? [ar ? "أخطاء النموذج: الأخضر أقل من خطأ الانحدار الخطي، والأحمر أكبر منه." : "Errors of the model: green is below that of the linear model, red is above it."] : []),
      ].join(" "),
    };
  }
  if (!id.startsWith("pls_cvpat_")) return {};
  const gap = columns.indexOf("gap");
  return {
    marks: numbers.map((row) => row.map((v, c): CellMark | null => (columns[c] !== "p" || v === null ? null : v < 0.05 && (row[gap] ?? 0) < 0 ? "good" : "unclear"))),
    legend: ar
      ? "الخسارة هي متوسط مربع الخطأ، والفرق السالب في صالح النموذج. الأخضر: خطأ النموذج أقل بوضوح (القيمة الاحتمالية أقل من \u200e0.05\u200e). الأحمر ليس كذلك."
      : "The loss is the average squared error, and a negative difference is in favour of the model. Green: the error of the model is clearly smaller (p < 0.05). Red: it is not.",
  };
}

interface Tools {
  locale: "ar" | "en";
  label: (l: ResultLabel) => string;
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
}

/** More results than this would bury the other sentences. */
const MOST_TOLD = 4;

export function describePredict(result: DataAnalysisResult, { locale, label, num, pText }: Tools) {
  const paragraphs: string[] = [];
  const notes: string[] = [];
  const figures: { id: string; figure: ReportFigure }[] = [];
  const L = ([en, ar]: Pair) => (locale === "ar" ? ar : en);
  const find = (id: string) => result.tables.find((t) => t.id === id);
  const [items, average, lines] = [find("pls_predict"), find("pls_cvpat_average"), find("pls_cvpat_lines")];
  if (!items || !average) return { paragraphs, notes, figures };
  const quote = (n: string) => L([`“${n}”`, `«${n}»`]);
  const axes = average.rows.filter((r) => r.label.key !== "overall");
  if (axes.length > MOST_TOLD) {
    // A large model says the same in fewer sentences, and leaves no axis out.
    const names = (which: (key: string) => boolean) => axes.filter((r) => which(r.label.key)).map((r) => quote(label(r.label))).join(L([", ", "، "]));
    const sure = (t: ResultTable | undefined, key: string) => ((p) => p !== null && p < 0.05)(at(t, key, "p"));
    const better = (t: ResultTable | undefined, key: string) => sure(t, key) && (at(t, key, "gap") ?? 0) < 0;
    const worse = (t: ResultTable | undefined, key: string) => sure(t, key) && (at(t, key, "gap") ?? 0) > 0;
    const told: [string, Pair][] = [
      [names((k) => better(average, k)), ["For people it has not seen, the model predicts these better than their average does", "مع أشخاص لم يرهم النموذج، توقعه أفضل من المتوسط لهذه المحاور"]],
      [names((k) => at(average, k, "p") !== null && !sure(average, k)), ["There is no sufficient evidence that it predicts these better than simply giving everyone the average", "لا توجد أدلة كافية على أن توقعه أفضل من إعطاء الجميع المتوسط لهذه المحاور"]],
      [names((k) => worse(average, k)), ["It predicts these less well than simply giving everyone the average", "توقعه أضعف من إعطاء الجميع المتوسط لهذه المحاور"]],
      [names((k) => worse(lines, k)), ["A linear regression on all the items predicts these better, so the items may hold more than the model uses", "الانحدار الخطي على كل الفقرات يتوقع هذه المحاور أفضل منه، فقد تكون في الفقرات معلومات لا يستخدمها النموذج"]],
    ];
    for (const [which, words] of told) if (which) paragraphs.push(`${L(words)}: ${which}.`);
  }
  for (const { label: axis } of axes.length > MOST_TOLD ? [] : axes) {
    const name = quote(label(axis));
    const [gap, p] = [at(average, axis.key, "gap"), at(average, axis.key, "p")];
    if (gap === null || p === null) continue;
    if (!(gap < 0 && p < 0.05)) {
      paragraphs.push(
        gap > 0 && p < 0.05
          ? L([
              `For people it has not seen, the model predicts ${name} less well than simply giving everyone the average (${pText(p)}).`,
              `مع أشخاص لم يرهم النموذج، توقعه لمحور ${name} أضعف من إعطاء الجميع المتوسط (${pText(p)}).`,
            ])
          : L([
              `There is no sufficient evidence that the model predicts ${name} for people it has not seen better than simply giving everyone the average (${pText(p)}).`,
              `لا توجد أدلة كافية على أن النموذج يتوقع ${name} لأشخاص لم يرهم أفضل من إعطاء الجميع المتوسط (${pText(p)}).`,
            ]),
      );
      continue;
    }
    const [more, q] = [at(lines, axis.key, "gap"), at(lines, axis.key, "p")];
    const beside =
      more === null || q === null
        ? L([".", "."])
        : q >= 0.05
          ? L([`. There is no sufficient evidence of a difference from a linear regression on all the items (${pText(q)}).`, `. ولا توجد أدلة كافية على اختلافه عن انحدار خطي على كل الفقرات (${pText(q)}).`])
          : more < 0
            ? L([`, and also better than a linear regression on all the items (${pText(q)}).`, `، وأفضل أيضًا من انحدار خطي على كل الفقرات (${pText(q)}).`])
            : L([
                `. A linear regression on all the items predicts it better (${pText(q)}), so the items may hold more than the model uses.`,
                `. لكن الانحدار الخطي على كل الفقرات يتوقعه أفضل منه (${pText(q)})، فقد تكون في الفقرات معلومات لا يستخدمها النموذج.`,
              ]);
    paragraphs.push(L([`For people it has not seen, the model predicts ${name} better than their average does (${pText(p)})${beside}`, `مع أشخاص لم يرهم النموذج، توقعه لمحور ${name} أفضل من المتوسط (${pText(p)})${beside}`]));
  }
  const at2 = items.columns.findIndex((c) => c.key === "q2_predict");
  const rows = items.rows.flatMap((r) => ((v) => (v === null ? [] : [{ name: label(r.label), value: v, text: num("q2_predict", v), low: v <= 0 }]))(r.cells[at2] ?? null));
  if (rows.length > 1) {
    figures.push({
      id: "q2_predict_bars",
      figure: {
        type: "levels",
        caption: L(["Above zero, the model predicts this item better than its average does.", "أعلى من الصفر: توقع النموذج لهذه الفقرة أفضل من متوسطها."]),
        x: "Q²predict",
        guides: [],
        rows,
      },
    });
  }
  const set = result.printout?.find((t) => t.id === "pls_settings");
  const [parts, times] = [at(set, "predict_parts", "value") ?? 10, at(set, "predict_times", "value") ?? 10];
  notes.push(
    L([
      `Prediction (PLSpredict): people are divided at random in ${parts} parts. Each part is hidden once, and its answers are predicted from the axes that no arrow leads to, by the model of the other people. This is done ${times} times. RMSE and MAE are the usual size of an error, in points of the answers. Three ways are compared: the model, a linear regression on all the items of those axes (LM), and the average of the other people (IA).`,
      `التوقع (PLSpredict): يُقسم الأشخاص عشوائيًا إلى ${parts} أجزاء. يُخفى كل جزء مرة، وتُتوقع إجاباته من المحاور التي لا يصل إليها سهم، بنموذج محسوب من باقي الأشخاص. ويتكرر ذلك ${times} مرات. RMSE وMAE هما حجم الخطأ المعتاد بنقاط الإجابات. والمقارنة بين ثلاث طرق: النموذج، وانحدار خطي على كل فقرات هذه المحاور (LM)، ومتوسط باقي الأشخاص (IA).`,
    ]),
    L([
      "Usual reading of PLSpredict (Shmueli et al., 2019): if Q²predict is above zero, compare the RMSE of the model with that of LM. Lower for all items means high predictive power, for most of them medium, for a few low, and for none that the model lacks predictive power.",
      "القراءة المعتادة لجدول PLSpredict (Shmueli et al., 2019): إذا كانت قيمة Q²predict أكبر من الصفر، فقارن RMSE للنموذج بقيمته في LM. إذا كان أقل في كل الفقرات فقدرة التوقع عالية، وفي معظمها متوسطة، وفي القليل منها ضعيفة، وإذا لم يكن أقل في أي فقرة فالنموذج يفتقر إلى قدرة التوقع.",
    ]),
    L([
      "CVPAT tests whether the average squared error of the model differs from that of the other way (Sharma et al., 2023). A negative t is in favour of the model; some programs print it without its sign. The divisions are random, so other programs give slightly different numbers.",
      "يختبر CVPAT هل يختلف متوسط مربع خطأ النموذج عن خطأ الطريقة الأخرى (Sharma et al., 2023). قيمة ت السالبة في صالح النموذج، وبعض البرامج تكتبها من دون إشارتها. والتقسيم عشوائي، لذلك تختلف الأرقام قليلًا في البرامج الأخرى.",
    ]),
  );
  return { paragraphs, notes, figures };
}
