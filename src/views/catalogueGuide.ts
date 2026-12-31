import type { Kind } from "./catalogue";

/** What a person wants to know before opening an analysis: its name in the books, what it needs, what it gives and what to watch. */
type Pair = readonly [en: string, ar: string];
export interface Guide {
  method: Pair;
  needs: Pair;
  gives: Pair;
  mind: Pair;
}

export const GUIDE: Record<Kind, Guide> = {
  descriptives: {
    method: ["Descriptive statistics", "الإحصاء الوصفي"],
    needs: ["One or more columns of any kind", "عمود أو أكثر من أي نوع"],
    gives: ["Average, spread, quartiles, counts and percentages, and the shape of the distribution", "المتوسط والانحراف المعياري والربيعات والتكرارات والنسب وشكل التوزيع"],
    mind: ["It describes your sample. It tests nothing.", "يصف عينتك فقط، ولا يختبر شيئًا."],
  },
  item_table: {
    method: ["Item analysis of a scale: means and relative weights", "المتوسطات والأوزان النسبية لفقرات المحور"],
    needs: ["Axes made in “Prepare the questionnaire”", "محاور مكوّنة من «جهّز الاستبيان»"],
    gives: ["Counts, average, relative weight, rank and level of each item and of the axis", "التكرارات والمتوسط والوزن النسبي والترتيب والمستوى لكل فقرة وللمحور"],
    mind: ["The levels low, middle and high are a convention, not a test.", "المستويات منخفض ومتوسط ومرتفع عُرف وصفي، وليست اختبارًا."],
  },
  many_choices: {
    method: ["Multiple response analysis", "تحليل الاستجابات المتعددة"],
    needs: ["The columns of one question where people could tick several answers", "أعمدة سؤال واحد يمكن فيه اختيار أكثر من إجابة"],
    gives: ["How many chose each answer, as a share of people and of answers, also by group", "عدد من اختار كل إجابة، كنسبة من الأشخاص ومن الإجابات، وحسب المجموعات أيضًا"],
    mind: ["The shares of people add up to more than 100%.", "مجموع نسب الأشخاص يزيد على 100%."],
  },
  preferences: {
    method: ["Bradley-Terry and Plackett-Luce models of preference", "نماذج التفضيل (Bradley-Terry وPlackett-Luce)"],
    needs: ["Options that people put in order, or pairs they chose from", "خيارات رتبها الناس، أو أزواج اختاروا منها"],
    gives: ["Which option leads, by how much, and which pairs differ", "أي خيار يتقدم وبأي مقدار، وأي الأزواج مختلف"],
    mind: ["It says what these people prefer among these options only.", "يوضح ما يفضله هؤلاء الأشخاص بين هذه الخيارات فقط."],
  },
  answer_map: {
    method: ["Correspondence analysis", "تحليل التناظر"],
    needs: ["Two columns of categories", "عمودان من الفئات"],
    gives: ["One map of the answers that go together, with its table", "خريطة واحدة للإجابات التي تسير معًا، مع جدولها"],
    mind: ["Look at how much of the table the two directions show.", "انظر إلى نسبة ما يعرضه المحوران من الجدول."],
  },
  who_missing: {
    method: ["Attrition and non-response analysis", "تحليل التسرب وعدم الاستجابة"],
    needs: ["Columns that the missing people answered too, or when each person answered, or how many people were asked, or the percentages of the population", "أعمدة أجاب عنها الغائبون أيضًا، أو وقت إجابة كل شخص، أو عدد من وصلهم الاستبيان، أو نسب المجتمع"],
    gives: ["How the missing people differ from the others, with intervals, the response rate, and what cannot be judged", "كيف يختلف الغائبون عن غيرهم مع فترات الثقة، ونسبة الاستجابة، وما لا يمكن الحكم عليه"],
    mind: ["It never proves that their absence changes nothing. What the missing people did not answer stays unknown.", "لا يثبت أبدًا أن الغياب بلا أثر. فما لم يجب عنه الغائبون يبقى غير معروف."],
  },
  weighted: {
    method: ["Survey weighting (post-stratification and raking)", "ترجيح العينة (Raking)"],
    needs: ["The real shares of the population, or a column of weights", "النسب الحقيقية في المجتمع، أو عمود للأوزان"],
    gives: ["Averages and percentages as if the sample had the real shares", "متوسطات ونسب كأن العينة فيها النسب الحقيقية"],
    mind: ["Weights correct only what they were made from, and they widen the intervals.", "الأوزان تصحح ما بُنيت عليه فقط، وتجعل فترات الثقة أوسع."],
  },
  choices: {
    method: ["Discrete choice experiment (conditional logit)", "تجربة الاختيار (Conditional logit)"],
    needs: ["One row for each option shown, and which one was chosen", "صف لكل خيار معروض، مع تحديد الخيار المختار"],
    gives: ["What moves the choice, and the share of each feature", "ما يحرك الاختيار، ونصيب كل خاصية"],
    mind: ["It assumes that all people weigh the features alike.", "يفترض أن كل الناس يزنون الخصائص بالطريقة نفسها."],
  },
  reliability: {
    method: ["Internal consistency: Cronbach's alpha", "الاتساق الداخلي: ألفا كرونباخ"],
    needs: ["At least two items of one axis", "فقرتان على الأقل من محور واحد"],
    gives: ["Alpha with its interval, and what happens without each item", "معامل ألفا مع فترة الثقة، وما يحدث عند حذف كل فقرة"],
    mind: ["Reliability is not validity, and 0.70 is a guide, not a law.", "الثبات غير الصدق، و0.70 حد إرشادي وليس قانونًا."],
  },
  steadiness: {
    method: ["McDonald's omega, split halves, Guttman and test-retest", "أوميغا والتجزئة النصفية وجتمان وإعادة الاختبار"],
    needs: ["The items of one axis, or the same measure taken twice", "فقرات محور واحد، أو قياس واحد أُخذ مرتين"],
    gives: ["Several coefficients of reliability, and the smallest real change", "عدة معاملات للثبات، وأصغر تغير حقيقي"],
    mind: ["Decide on the coefficient before you see the numbers.", "حدد المعامل قبل أن ترى الأرقام."],
  },
  find_factors: {
    method: ["Exploratory factor analysis", "التحليل العاملي الاستكشافي"],
    needs: ["Items of a questionnaire, and about 100 people or more", "فقرات استبيان، ونحو 100 شخص أو أكثر"],
    gives: ["How many axes there are, which items load on each, and how the axes correlate", "عدد المحاور، والفقرات التي تتبع كل محور، وارتباط المحاور ببعضها"],
    mind: ["It suggests a structure. To confirm it, use new people and CFA.", "يقترح بناءً. ولتأكيده استخدم عينة جديدة والتحليل التوكيدي."],
  },
  fairness: {
    method: ["Measurement invariance (multi-group CFA)", "تكافؤ القياس بين المجموعات"],
    needs: ["Axes with two items or more, and a column of groups", "محاور لكل منها فقرتان أو أكثر، وعمود مجموعات"],
    gives: ["Whether the items work alike in the groups, step by step", "هل تعمل الفقرات بالطريقة نفسها في كل مجموعة، خطوة بخطوة"],
    mind: ["About 100 people or more in each group are better.", "الأفضل نحو 100 شخص أو أكثر في كل مجموعة."],
  },
  method_bias: {
    method: ["Harman's test and full collinearity", "اختبار هارمان والتداخل الكامل"],
    needs: ["Two axes or more, answered by the same people in one questionnaire", "محوران أو أكثر أجاب عنهما نفس الأشخاص في استبيان واحد"],
    gives: ["The share of one factor, the overlap of the axes, and how strong the bias would have to be", "نصيب العامل الواحد، وتداخل المحاور، وقوة التحيز التي تكفي لتفسير كل علاقة"],
    mind: ["Passing these checks does not show that there is no bias.", "اجتياز هذه الفحوص لا يثبت عدم وجود تحيز."],
  },
  test_items: {
    method: ["Classical item analysis: difficulty, discrimination, KR-20", "تحليل أسئلة الاختبار: الصعوبة والتمييز وKR-20"],
    needs: ["The answers to a test, and its key", "إجابات الاختبار ومفتاح التصحيح"],
    gives: ["How hard each item is, how it tells strong from weak, and the wrong answers", "صعوبة كل سؤال وقدرته على التمييز، وتوزيع الإجابات الخاطئة"],
    mind: ["The numbers belong to these students as much as to the items.", "الأرقام تخص هؤلاء الطلاب كما تخص الأسئلة."],
  },
  answer_signs: {
    method: ["Indices of careless responding", "مؤشرات الإجابة من غير قراءة"],
    needs: ["Many items with the same answer scale", "فقرات كثيرة لها سلّم إجابة واحد"],
    gives: ["People with unusual patterns, each with the reason", "الأشخاص أصحاب الأنماط الغريبة مع سبب كل حالة"],
    mind: ["A sign is no proof. The app removes nobody.", "العلامة ليست دليلًا، والبرنامج لا يحذف أحدًا."],
  },
  raters: {
    method: ["Interrater agreement: kappa, ICC, Kendall's W and content validity", "اتفاق المحكمين: كابا وICC وكندال وصدق المحتوى"],
    needs: ["One column for each rater, or the opinions of experts", "عمود لكل محكّم، أو آراء الخبراء"],
    gives: ["Agreement beyond chance with its interval, and the cases in dispute", "الاتفاق بعد استبعاد الصدفة مع فترة الثقة، والحالات المختلف عليها"],
    mind: ["Raters can agree and still be wrong together.", "قد يتفق المحكمون ويكونون مخطئين معًا."],
  },
  readers: {
    method: ["Cohen's kappa", "معامل كابا لكوهين"],
    needs: ["Two columns of decisions about the same cases", "عمودان لقرارات شخصين عن الحالات نفسها"],
    gives: ["Agreement beyond chance with its interval", "الاتفاق بعد استبعاد الصدفة مع فترة الثقة"],
    mind: ["Kappa falls when one answer is much more common.", "تقل كابا عندما تكون إجابة واحدة شائعة جدًا."],
  },
  agreement: {
    method: ["Polynomial regression with response surface", "الانحدار كثير الحدود وسطح الاستجابة"],
    needs: ["Two measures on the same scale, and a result", "قياسان بالسلّم نفسه، ونتيجة"],
    gives: ["Whether agreement itself goes with the result, on a map", "هل يرتبط الاتفاق نفسه بالنتيجة، على خريطة"],
    mind: ["Both measures must use the same units.", "يجب أن يكون القياسان بالوحدة نفسها."],
  },
  compare_groups: {
    method: ["Independent t test and one-way ANOVA (Welch), or ranks", "اختبار ت وتحليل التباين الأحادي (ولش)، أو الرتب"],
    needs: ["One number column, and one column of groups", "عمود أرقام واحد، وعمود مجموعات"],
    gives: ["The difference with its interval, the size of the effect, and which groups differ", "الفرق مع فترة الثقة وحجم الأثر، وأي المجموعات مختلفة"],
    mind: ["Each person belongs to one group only.", "كل شخص ينتمي إلى مجموعة واحدة فقط."],
  },
  factorial: {
    method: ["Two-way ANOVA and ANCOVA", "تحليل التباين الثنائي والمصاحب"],
    needs: ["One number column, and two columns of groups or a covariate", "عمود أرقام، وعمودا مجموعات أو عمود يتم تثبيته"],
    gives: ["Each effect, their interaction, and adjusted averages", "أثر كل عمود والتفاعل بينهما والمتوسطات المعدلة"],
    mind: ["Read the interaction before the single effects.", "اقرأ التفاعل قبل الآثار المنفردة."],
  },
  known_number: {
    method: ["One-sample t test and binomial test", "اختبار ت لعينة واحدة واختبار ذي الحدين"],
    needs: ["A column, and a number known from elsewhere", "عمود، ورقم معروف من مصدر آخر"],
    gives: ["The distance from the known number, with its interval", "البعد عن الرقم المعروف مع فترة الثقة"],
    mind: ["Say where the known number comes from.", "اذكر مصدر الرقم المعروف."],
  },
  mixed_design: {
    method: ["Mixed (split-plot) ANOVA", "تحليل التباين المختلط"],
    needs: ["The same measure at two times or more, and a column of groups", "القياس نفسه مرتين أو أكثر، وعمود مجموعات"],
    gives: ["Whether one group changed more than another", "هل تغيرت مجموعة أكثر من الأخرى"],
    mind: ["Without random assignment, the groups may differ from the start.", "من غير توزيع عشوائي قد تختلف المجموعات من البداية."],
  },
  manova: {
    method: ["Multivariate analysis of variance (MANOVA and MANCOVA), with discriminant functions", "تحليل التباين المتعدد (MANOVA وMANCOVA) مع الدوال التمييزية"],
    needs: ["Two to ten results that belong together, one or two columns of groups, and more people in each group than results", "من نتيجتين إلى عشر تنتمي إلى بعضها، وعمود مجموعات أو اثنان، وعدد أشخاص في كل مجموعة أكبر من عدد النتائج"],
    gives: ["Whether the groups differ in the results taken together, in which of them, and in what mix", "هل تختلف المجموعات في النتائج معًا، وفي أي منها، وفي أي تركيبة"],
    mind: ["If your hypotheses are about each result, test each result with a correction instead.", "إذا كانت فرضياتك عن كل نتيجة وحدها، فاختبر كل نتيجة مع التصحيح بدلًا من ذلك."],
  },
  outcomes: {
    method: ["One comparison for many results, with Holm's correction", "مقارنة واحدة لنتائج كثيرة مع تصحيح هولم"],
    needs: ["Several number columns, and one column to compare by", "عدة أعمدة أرقام، وعمود للمقارنة"],
    gives: ["One table with every result, its effect and its corrected p", "جدول واحد بكل نتيجة وحجم أثرها وقيمتها الاحتمالية المصححة"],
    mind: ["Choose the results before you see the numbers.", "اختر النتائج قبل أن ترى الأرقام."],
  },
  repeated: {
    method: ["Paired t test and repeated measures ANOVA, or ranks", "اختبار ت للعينات المترابطة والقياسات المتكررة، أو الرتب"],
    needs: ["The same measure of the same people, one column for each time, or of pairs, one column for each of the two", "القياس نفسه للأشخاص أنفسهم، وعمود لكل مرة، أو لأزواج، وعمود لكل طرف"],
    gives: ["The change with its interval and size, and which times differ", "التغير مع فترة الثقة وحجمه، وأي المرات مختلفة"],
    mind: ["Without a second group, time itself may explain the change.", "من غير مجموعة ثانية قد يكون الوقت نفسه هو السبب."],
  },
  growth: {
    method: ["Linear growth model (mixed model)", "نموذج النمو الخطي (نموذج مختلط)"],
    needs: ["Three times or more, one column for each", "ثلاث مرات أو أكثر، وعمود لكل مرة"],
    gives: ["The average change, how people differ in it, and what goes with it", "متوسط التغير، واختلاف الأشخاص فيه، وما يرتبط به"],
    mind: ["It draws a straight line through each person.", "يرسم خطًا مستقيمًا لكل شخص."],
  },
  trend_change: {
    method: ["Interrupted time series", "السلسلة الزمنية المتقطعة"],
    needs: ["One number for each period, before and after a known date", "رقم لكل فترة، قبل تاريخ معروف وبعده"],
    gives: ["The jump at the change, and the new direction", "القفزة عند التغيير، والاتجاه الجديد"],
    mind: ["Something else may have happened at the same time.", "ربما حدث شيء آخر في الوقت نفسه."],
  },
  waiting: {
    method: ["Survival analysis: Kaplan-Meier, log-rank and Cox", "تحليل البقاء: كابلان ماير وكوكس"],
    needs: ["How long each person was followed, and whether it happened", "مدة متابعة كل شخص، وهل حدث الأمر"],
    gives: ["The curve over time, the median time, and what goes with it", "المنحنى مع الوقت، والمدة الوسيطة، وما يرتبط بها"],
    mind: ["People who left must not differ from those who stayed.", "يُفترض أن من تركوا الدراسة لا يختلفون عمن بقوا."],
  },
  correlation: {
    method: ["Correlation: Pearson, Spearman, Kendall", "الارتباط: بيرسون وسبيرمان وكندال"],
    needs: ["Two number columns or more", "عمودا أرقام أو أكثر"],
    gives: ["Each correlation with its interval, and a matrix with averages", "كل ارتباط مع فترة الثقة، ومصفوفة بالمتوسطات"],
    mind: ["Going together is not proof of a cause.", "السير معًا ليس دليلًا على السبب."],
  },
  association: {
    method: ["Chi-square test of independence, with Cramer's V", "اختبار مربع كاي للاستقلال، مع كرامر V"],
    needs: ["Two columns of categories", "عمودان من الفئات"],
    gives: ["The cross table, the test, the strength, and the cells that stand out", "الجدول التقاطعي والاختبار وقوة العلاقة والخلايا البارزة"],
    mind: ["Cells with few expected people weaken the test.", "الخلايا ذات العدد المتوقع القليل تُضعف الاختبار."],
  },
  partial: {
    method: ["Partial correlation", "الارتباط الجزئي"],
    needs: ["Two number columns, and one or more to hold constant", "عمودا أرقام، وعمود أو أكثر يتم تثبيته"],
    gives: ["The correlation before and after, with its interval", "الارتباط قبل التثبيت وبعده مع فترة الثقة"],
    mind: ["Holding the wrong thing constant can create a link.", "تثبيت الشيء الخطأ قد يصنع علاقة غير حقيقية."],
  },
  pair_links: {
    method: ["Actor-partner model for two people in different roles, with a test of the difference", "نموذج الفاعل والشريك (Actor-partner) لشخصين بدورين مختلفين، مع اختبار الفرق"],
    needs: ["Pairs that stand in one row, such as a mother and the father, who answered the same questions", "أزواج كل زوج منها في صف واحد، مثل الأم والأب، أجابا عن الأسئلة نفسها"],
    gives: ["How each person's own answers, and those of the other, go with the result, and whether that differs between the two", "علاقة إجابات كل طرف وإجابات الطرف الآخر بالنتيجة، وهل تختلف بين الطرفين"],
    mind: ["A clear relationship for one person and none for the other is no evidence of a difference. The test of the difference is.", "وضوح العلاقة عند طرف وعدم وضوحها عند الآخر ليس دليلًا على فرق. الدليل هو اختبار الفرق نفسه."],
  },
  regression: {
    method: ["Multiple linear regression", "الانحدار الخطي المتعدد"],
    needs: ["A number as the result, and one factor or more", "نتيجة رقمية، وعامل واحد أو أكثر"],
    gives: ["Each factor with the others held constant, its interval, and what all explain together", "كل عامل مع تثبيت الباقي وفترة ثقته، وما تفسره العوامل معًا"],
    mind: ["It assumes straight lines. A check-up comes with the result.", "يفترض علاقات مستقيمة، والفحص موجود مع النتيجة."],
  },
  blocks: {
    method: ["Hierarchical multiple regression", "الانحدار المتعدد الهرمي"],
    needs: ["A number as the result, and factors in two steps or more", "نتيجة رقمية، وعوامل على خطوتين أو أكثر"],
    gives: ["What each step adds to what is explained", "ما تضيفه كل خطوة إلى التباين المفسَّر"],
    mind: ["The order must come from your theory.", "يجب أن يأتي الترتيب من نظريتك."],
  },
  importance: {
    method: ["Relative importance (LMG, Shapley)", "الأهمية النسبية (LMG)"],
    needs: ["A number as the result, and two factors or more", "نتيجة رقمية، وعاملان أو أكثر"],
    gives: ["The share of each factor, and how sure the order is", "نصيب كل عامل، ومدى الثقة في الترتيب"],
    mind: ["A share says how much it predicts, not how much it causes.", "النصيب يقيس التنبؤ، لا التأثير السببي."],
  },
  turning: {
    method: ["Segmented (threshold) regression", "الانحدار بنقطة تحول"],
    needs: ["Two number columns, and about 50 people or more", "عمودا أرقام، ونحو 50 شخصًا أو أكثر"],
    gives: ["Where the relationship changes, with an interval, and both slopes", "مكان تغير العلاقة مع فترة ثقة، وميل الجزأين"],
    mind: ["A point is always found. The test says whether to believe it.", "تظهر نقطة دائمًا، والاختبار يوضح هل تصدقها."],
  },
  logistic: {
    method: ["Binary logistic regression", "الانحدار اللوجستي الثنائي"],
    needs: ["A result with two answers, and one factor or more", "نتيجة لها إجابتان، وعامل واحد أو أكثر"],
    gives: ["Odds ratios with their intervals, and how well it tells the two apart", "نسب الأرجحية مع فترات الثقة، وقدرة النموذج على التمييز"],
    mind: ["An odds ratio of 2 is not twice the chance.", "نسبة أرجحية 2 لا تعني ضعف الاحتمال."],
  },
  many_answers: {
    method: ["Ordinal and multinomial logistic regression", "الانحدار اللوجستي الترتيبي والمتعدد"],
    needs: ["A result with three answers or more, and factors", "نتيجة لها ثلاث إجابات أو أكثر، وعوامل"],
    gives: ["What goes with each answer, as odds ratios and as chances", "ما يرتبط بكل إجابة، كنسب أرجحية واحتمالات"],
    mind: ["Say whether the answers have an order.", "حدد هل للإجابات ترتيب."],
  },
  counts: {
    method: ["Poisson and negative binomial regression", "انحدار بواسون وذي الحدين السالب"],
    needs: ["A result that counts, such as days absent, and factors", "نتيجة عبارة عن عدد مثل أيام الغياب، وعوامل"],
    gives: ["How many times more or fewer, with intervals", "كم مرة أكثر أو أقل، مع فترات الثقة"],
    mind: ["Wide spread needs the negative binomial. The app checks it.", "التشتت الكبير يحتاج إلى ذي الحدين السالب، والبرنامج يفحص ذلك."],
  },
  missing_answers: {
    method: ["Regression after multiple imputation", "الانحدار بعد التعويض المتعدد"],
    needs: ["A regression where people left gaps", "انحدار فيه إجابات ناقصة"],
    gives: ["The result with everyone, beside the one without them", "النتيجة مع الجميع، بجانب النتيجة من دونهم"],
    mind: ["It assumes that the gaps go with what is in the file.", "يفترض أن النقص مرتبط بما في الملف."],
  },
  nested: {
    method: ["Multilevel (mixed) model", "النموذج متعدد المستويات"],
    needs: ["A number as the result, a column of places, and factors", "نتيجة رقمية، وعمود للأماكن، وعوامل"],
    gives: ["How much depends on the place, and each factor inside places", "ما يرجع إلى المكان، وكل عامل داخل الأماكن"],
    mind: ["Ten places or more are better.", "الأفضل عشرة أماكن أو أكثر."],
  },
  mediation: {
    method: ["Mediation analysis with bootstrap", "تحليل الوساطة مع إعادة المعاينة"],
    needs: ["A factor, one to three mediators, and a result", "عامل، ووسيط إلى ثلاثة، ونتيجة"],
    gives: ["Total, direct and indirect effects with intervals, and a drawing", "الأثر الكلي والمباشر وغير المباشر مع فترات الثقة، ورسم"],
    mind: ["The order of the arrows is your claim, not a finding.", "ترتيب الأسهم افتراض منك، وليس نتيجة."],
  },
  moderation: {
    method: ["Moderation analysis (interaction)", "تحليل المتغير المعدِّل (التفاعل)"],
    needs: ["A factor, a moderator, and a result", "عامل ومعدِّل ونتيجة"],
    gives: ["The relationship at low, middle and high values, and where it is clear", "العلاقة عند القيم المنخفضة والمتوسطة والمرتفعة، وأين تتضح"],
    mind: ["Interactions need larger samples than single effects.", "التفاعل يحتاج إلى عينة أكبر من الآثار المنفردة."],
  },
  pls: {
    method: ["Partial least squares structural equation modelling", "النمذجة بالمعادلات البنائية بالمربعات الصغرى (PLS-SEM)"],
    needs: ["Axes with their items, and the arrows between them", "محاور بفقراتها، والأسهم بينها"],
    gives: ["Paths, loadings, reliability, validity, R², Q² and prediction, on a drawing to explore", "المسارات والتشبعات والثبات والصدق وR² وQ² والتنبؤ، على رسم تستكشفه"],
    mind: ["It predicts well, but has no exact test of the whole model.", "قوي في التنبؤ، لكن ليس له اختبار دقيق للنموذج كله."],
  },
  sem: {
    method: ["Confirmatory factor analysis and covariance-based SEM, by maximum likelihood, with everybody who skipped an item (FIML) if you choose so, or for ordered answers (WLSMV)", "التحليل العاملي التوكيدي والنمذجة البنائية (CB-SEM)، بالأرجحية العظمى، ومع إبقاء من ترك فقرة (FIML) إذا اخترت ذلك، أو للإجابات المرتبة (WLSMV)"],
    needs: ["Axes with their items, arrows if you wish, and about 200 people", "محاور بفقراتها، وأسهم إن أردت، ونحو 200 شخص"],
    gives: ["Fit of the model, loadings, validity and paths, on a drawing to explore, and whether the paths differ between groups if you ask", "مطابقة النموذج والتشبعات والصدق والمسارات، على رسم تستكشفه، وهل تختلف المسارات بين المجموعات إذا طلبت ذلك"],
    mind: ["A model that fits is possible, not proved.", "النموذج المطابق ممكن، وليس مثبتًا."],
  },
  cause_map: {
    method: ["Causal graph with sensitivity analysis", "الرسم السببي مع تحليل الحساسية"],
    needs: ["Your own picture of what affects what", "تصورك أنت لما يؤثر في ماذا"],
    gives: ["What to hold constant, the effect, and what could overturn it", "ما يجب تثبيته، والأثر، وما يمكن أن يقلبه"],
    mind: ["The answer is as good as the drawing.", "الإجابة بقدر صحة الرسم."],
  },
  theories: {
    method: ["Bayesian comparison of informative hypotheses", "المقارنة البايزية بين الفرضيات"],
    needs: ["Two theories written as an order of groups or factors", "نظريتان مكتوبتان كترتيب لمجموعات أو عوامل"],
    gives: ["How much more the data support one of them", "مقدار دعم البيانات لإحداهما أكثر من الأخرى"],
    mind: ["Both can be wrong. The app shows that too.", "قد تكون النظريتان خطأ، والبرنامج يوضح ذلك أيضًا."],
  },
  must_have: {
    method: ["Necessary condition analysis", "تحليل الشرط الضروري"],
    needs: ["A result, and conditions as numbers", "نتيجة، وشروط رقمية"],
    gives: ["What a high result was never seen without, and how much of it", "ما لم تظهر نتيجة مرتفعة من دونه، ومقداره"],
    mind: ["Needed does not mean enough. A few people can decide it.", "الضروري ليس كافيًا، وقد يحسمه عدد قليل من الأشخاص."],
  },
  recipes: {
    method: ["Fuzzy-set qualitative comparative analysis", "التحليل المقارن النوعي (fsQCA)"],
    needs: ["A result and a few conditions", "نتيجة وعدد قليل من الشروط"],
    gives: ["Which combinations lead to the result", "التوليفات التي تؤدي إلى النتيجة"],
    mind: ["The limits of “in” and “out” are yours to defend.", "حدود «داخل» و«خارج» قرار عليك أن تبرره."],
  },
  clusters: {
    method: ["K-means cluster analysis", "التحليل العنقودي (K-means)"],
    needs: ["Two number columns or more", "عمودا أرقام أو أكثر"],
    gives: ["Groups of people who resemble each other, and whether they are real", "مجموعات من الأشخاص المتشابهين، وهل هي حقيقية"],
    mind: ["It always finds groups, so read the check first.", "يجد مجموعات دائمًا، فاقرأ الفحص أولًا."],
  },
  profiles: {
    method: ["Latent profile analysis", "تحليل البروفايل الكامن"],
    needs: ["Two number columns or more, and about 200 people", "عمودا أرقام أو أكثر، ونحو 200 شخص"],
    gives: ["How many kinds there are, their averages, and how sure each person's place is", "عدد الأنواع ومتوسطاتها، ومدى الثقة في مكان كل شخص"],
    mind: ["Kinds are a summary, not labels for people.", "الأنواع تلخيص، وليست أوصافًا للأشخاص."],
  },
};
