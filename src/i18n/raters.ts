/** Texts of the forms for the agreement of raters, and for one question asked of many results. */
const en = {
  task: "What did the raters give?",
  tasks: {
    names: ["Answers without an order", "For example types or codes: visual, verbal, mixed."],
    ordered: ["Answers with an order", "For example low, middle, high. A near answer counts as part agreement."],
    amounts: ["Marks or amounts", "For example a mark out of 20."],
    experts: ["Experts rated the items of my questionnaire", "Each row is an expert, and each column is an item."],
  },
  judges: "The raters, each in a column",
  judgesHint: "Each row is one thing that all of them rated, such as a student, an essay or an interview.",
  items: "The items that the experts rated",
  accepted: "Which answers mean that the expert approves the item?",
  acceptedNeed: "Choose at least one answer that means approval.",
  by: "The groups, or the amount, that every result is compared with",
  byHint: "A column of groups gives a comparison in every result. A column of amounts gives a relationship with every result.",
  results: "The results, one row for each",
  resultsHint: "Choose at least two columns of numbers.",
};

const ar: typeof en = {
  task: "ماذا أعطى المحكمون؟",
  tasks: {
    names: ["إجابات ليس لها ترتيب", "مثل الأنواع أو الأكواد: بصري، لفظي، مختلط."],
    ordered: ["إجابات لها ترتيب", "مثل ضعيف، متوسط، قوي. والإجابة القريبة تُحسب اتفاقًا جزئيًا."],
    amounts: ["درجات أو كميات", "مثل درجة من 20."],
    experts: ["خبراء حكّموا فقرات الاستبيان", "كل صف خبير، وكل عمود فقرة."],
  },
  judges: "المحكمون، كل واحد في عمود",
  judgesHint: "كل صف شيء حكم عليه الجميع، مثل طالب أو مقال أو مقابلة.",
  items: "الفقرات التي حكم عليها الخبراء",
  accepted: "أي الإجابات تعني أن الخبير يقبل الفقرة؟",
  acceptedNeed: "اختر إجابة واحدة على الأقل تعني القبول.",
  by: "المجموعات أو الكمية التي نقارن بها كل نتيجة",
  byHint: "عمود المجموعات يعطي مقارنة في كل نتيجة، وعمود الكميات يعطي علاقة مع كل نتيجة.",
  results: "النتائج، لكل واحدة صف",
  resultsHint: "اختر عمودين من الأرقام على الأقل.",
};

export const ratersText = { en, ar };
