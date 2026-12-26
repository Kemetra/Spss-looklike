import type { PlanFile, PlanLine } from "../types/dataAnalysis";

/** The invented study that shows the way through the thesis map. Its answers are the made-up questionnaire of the app. */
export interface MapExample {
  open: string;
  hint: string;
  note: string;
  own: string;
  plan: PlanFile;
  questionnaire: PlanFile;
}

/** A text as if it had been read from a Word file. Lines that begin with # are headings. */
function file(fileName: string, text: string): PlanFile {
  const lines = text.split("\n").flatMap((l): PlanLine[] => {
    const said = l.trim();
    return said ? [{ text: said.replace(/^# /, ""), level: said.startsWith("# ") ? 1 : null, bold: false, table: false }] : [];
  });
  return { fileName, words: lines.flatMap((l) => l.text.split(/\s+/)).length, lines };
}

export const mapExample: Record<"en" | "ar", MapExample> = {
  en: {
    open: "See it with a ready example",
    hint: "An invented plan, questionnaire and answers about a learning platform. You can also try your assistant key on it before you send your own plan.",
    note: "This is an example with made-up answers. Do not use its numbers in your thesis.",
    own: "Start with my own thesis",
    plan: file(
      "Example plan",
      `# Research problem
      Students work on a learning platform every week, and nobody has asked what makes them satisfied with it.
      # Research hypotheses
      There is a positive relationship between ease of use and interaction with the teacher.
      Ease of use has a positive effect on satisfaction with the platform.
      Interaction with the teacher has a positive effect on satisfaction with the platform.
      Satisfaction with the platform differs by study year.
      Interaction with the teacher differs by gender.
      # Statistical analysis
      Cronbach's alpha is calculated for each axis.
      Skewness and kurtosis show whether the answers follow a normal distribution.
      A multiple regression tests the two factors together.
      A chi-square test relates gender to the study year.`,
    ),
    questionnaire: file(
      "Example questionnaire",
      `# Section 1: Ease of use
      1. The platform is easy to use
      2. I reach the lessons quickly
      3. The instructions are clear
      4. I find the platform confusing
      5. It works well on my phone
      # Section 2: Interaction with the teacher
      1. The teacher answers my questions
      2. I take part in discussions
      3. The teacher encourages dialogue
      4. I get useful feedback
      # Section 3: Satisfaction with the platform
      1. I am satisfied with the experience
      2. I recommend it to colleagues
      3. It met my expectations
      4. I want to repeat it`,
    ),
  },
  ar: {
    open: "شاهدها بمثال جاهز",
    hint: "خطة واستبيان وإجابات خيالية عن منصة تعليمية. ويمكنك أن تجرّب عليها مفتاح المساعد قبل أن ترسل خطتك.",
    note: "هذا مثال بإجابات خيالية. لا تستخدم أرقامه في رسالتك.",
    own: "ابدأ برسالتي",
    plan: file(
      "خطة المثال",
      `# مشكلة البحث
      يستخدم الطلاب منصة تعليمية كل أسبوع، ولم يسألهم أحد عمّا يجعلهم راضين عنها.
      # فرضيات البحث
      توجد علاقة إيجابية بين سهولة الاستخدام والتفاعل مع المعلم.
      تؤثر سهولة الاستخدام إيجابيًا في الرضا عن المنصة.
      يؤثر التفاعل مع المعلم إيجابيًا في الرضا عن المنصة.
      توجد فروق في الرضا عن المنصة حسب المستوى الدراسي.
      توجد فروق في التفاعل مع المعلم حسب النوع.
      # الأساليب الإحصائية
      يُحسب معامل ألفا كرونباخ لكل محور.
      يُفحص التوزيع الطبيعي بالالتواء والتفرطح.
      يختبر الانحدار المتعدد العاملين معًا.
      يُستخدم مربع كاي للعلاقة بين النوع والمستوى الدراسي.`,
    ),
    questionnaire: file(
      "استبيان المثال",
      `# المحور الأول: سهولة الاستخدام
      1. المنصة سهلة الاستخدام
      2. أصل إلى الدروس بسرعة
      3. التعليمات واضحة
      4. أجد المنصة مربكة
      5. تعمل جيدًا على هاتفي
      # المحور الثاني: التفاعل مع المعلم
      1. يرد المعلم على أسئلتي
      2. أشارك في المناقشات
      3. يشجعنا المعلم على الحوار
      4. أحصل على ملاحظات مفيدة
      # المحور الثالث: الرضا عن المنصة
      1. أنا راضٍ عن التجربة
      2. أنصح زملائي بها
      3. حققت ما توقعته
      4. أريد تكرارها`,
    ),
  },
};
