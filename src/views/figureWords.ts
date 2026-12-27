import type { ReportFigure } from "../types/dataAnalysis";

/** The first sentence, and what follows it. A point inside a number ends nothing. */
function firstSentence(text: string): [string, string[]] {
  const end = text.search(/[.:](\s|$)/);
  const rest = text.slice(end + 1).trim();
  return end < 0 ? [text, []] : [text.slice(0, end), rest ? [rest[0].toUpperCase() + rest.slice(1)] : []];
}

export const howToRead = (locale: "en" | "ar") => (locale === "ar" ? "كيف تقرأ الرسم:" : "How to read it:");

/** What a drawing shows, as its title, and how to read it. The caption of the figure says what is special about it. */
export function figureWords(figure: ReportFigure, locale: "en" | "ar"): { title: string; reading: string[] } {
  const words = wordsOf(figure, locale);
  return figure.title ? { ...words, title: figure.title } : words;
}

function wordsOf(figure: ReportFigure, locale: "en" | "ar"): { title: string; reading: string[] } {
  const L = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const own = [figure.caption];
  switch (figure.type) {
    case "structure":
      if (figure.items) return { title: L("The whole model with its items", "النموذج كله بفقراته"), reading: own };
      return { title: L("The model and the strength of each arrow", "النموذج وقوة كل سهم"), reading: own };
    case "paths":
      return { title: L("The model and the strength of each arrow", "النموذج وقوة كل سهم"), reading: own };
    case "measurement":
      return { title: L("How strongly each item belongs to its axis", "مدى ارتباط كل فقرة بمحورها"), reading: own };
    case "map": {
      const [title, rest] = firstSentence(figure.caption);
      return { title, reading: rest };
    }
    case "shares":
    case "waiting": {
      const [title, rest] = firstSentence(figure.caption);
      if (figure.type === "waiting") rest.push(L("Each step down is a time when it happened to someone.", "كل نزلة في الخط هي وقت حدث فيه ذلك لشخص أو أكثر."));
      return { title, reading: rest };
    }
    case "lines":
      return {
        title: L(`${figure.y}, by ${figure.x}`, `${figure.y} حسب ${figure.x}`),
        reading: [
          ...own,
          figure.lines.length > 1
            ? L("Lines with different slopes suggest that the relationship may differ. The test in the table decides.", "اختلاف ميل الخطوط يعني أن العلاقة قد تختلف من مجموعة لأخرى، والحكم للاختبار الموجود في الجدول.")
            : L("The steeper the line, the more the result changes.", "كلما زاد ميل الخط، زاد تغيّر النتيجة."),
        ],
      };
    case "means":
      return { title: L(`${figure.y}, by ${figure.x}`, `${figure.y} حسب ${figure.x}`), reading: own };
    case "change":
      return { title: L(`${figure.y} at two values of ${figure.x}`, `${figure.y} عند قيمتين من ${figure.x}`), reading: own };
    case "profiles":
      return {
        title: L("How the groups differ", "كيف تختلف المجموعات"),
        reading: [...own, L("Above zero is higher than the average, and below it is lower.", "ما فوق الصفر أعلى من المتوسط، وما تحته أقل.")],
      };
    case "surface":
      return { title: L("The expected result for each pair of answers", "النتيجة المتوقعة لكل إجابتين"), reading: firstSentence(figure.caption)[1] };
    case "ways":
      return { title: L("The result with every way", "النتيجة بكل طريقة"), reading: own };
    case "matrix": {
      const two = figure.ends[0] < 0;
      return { title: figure.title ?? "", reading: [...own, two ? L("Below zero the colour is another one.", "وما تحت الصفر له لون آخر.") : L("The darker a cell, the larger its number.", "كلما كانت الخانة أغمق كان رقمها أكبر.")] };
    }
    case "stacked":
    case "boxes":
    case "histogram":
    case "cloud":
    case "dots":
      return { title: figure.title ?? "", reading: own };
    case "forest": {
      const interval = figure.percent === "mixed" ? L("its interval, of 95% unless its name says another level", "فترة ثقته، ومستواها 95% إلا إذا ذكر الاسم مستوى آخر") : L(`its ${figure.percent ?? 95}% interval`, `فترة الثقة ${figure.percent ?? 95}%`);
      if (figure.none === null && figure.title) return { title: figure.title, reading: own };
      if (figure.none === null)
        return {
          title: L(`${figure.x} in each group`, `${figure.x} في كل مجموعة`),
          reading: [
            L(`The circle is the average, and the line around it is ${interval}. A shorter line is a more precise average.`, `الدائرة هي المتوسط، والخط حولها هو ${interval}. وكلما كان الخط أقصر كان المتوسط أدق.`),
            L("Lines that overlap do not prove that there is no difference. The test in the table decides.", "تداخل الخطوط لا يثبت أنه لا يوجد فرق، والحكم للاختبار الموجود في الجدول."),
          ],
        };
      const marks = figure.rows.some((r) => r.total) || /illed|ممتلئة/.test(figure.caption)
        ? []
        : [L("A filled circle is a clear result; a hollow one means not enough evidence.", "الدائرة الممتلئة نتيجة واضحة، والمفرغة تعني أنه لا توجد أدلة كافية.")];
      return {
        title: figure.x,
        reading: [
          ...(figure.caption === figure.x ? [L(`The circle is the size, and the line around it is ${interval}.`, `الدائرة هي المقدار، والخط حولها هو ${interval}.`)] : own),
          figure.guide ?? L(`The dashed line at ${figure.none} means no effect.`, `الخط المتقطع عند ${figure.none} يعني أنه لا يوجد أثر.`),
          ...marks,
        ],
      };
    }
    case "places":
      return { title: L("Which answers go together", "أي الإجابات تسير معًا"), reading: own };
    case "trend":
      return { title: L(`${figure.y} before and after the change`, `${figure.y} قبل التغيير وبعده`), reading: own };
    case "corner": {
      const [title, rest] = firstSentence(figure.caption);
      return { title, reading: rest };
    }
    case "levels":
      return {
        title: figure.x,
        reading: [...own, ...(figure.rows.some((r) => r.low) ? [L("A hollow bar lies below it.", "العمود المفرغ أقل من الحد.")] : [])],
      };
    case "spread":
      return { title: L("How the path coefficients vary from sample to sample", "كيف تتغير معاملات المسار من عينة لأخرى"), reading: own };
    case "scree":
      return { title: L("How many axes are in the data?", "كم محورًا في البيانات؟"), reading: own };
    case "guesses":
      return { title: L("The guess beside the real value", "التوقع مقابل القيمة الحقيقية"), reading: own };
    case "priorities": {
      const [title, rest] = firstSentence(figure.caption);
      return { title, reading: rest };
    }
  }
}
