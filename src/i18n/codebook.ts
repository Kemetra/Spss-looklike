import type { Rows } from "../types/dataAnalysis";
import type { Different, Open } from "../views/codebook";

/** Words about what the columns of a file mean: in the table of definitions, in the pack of evidence and beside a number. */
const en = {
  comma: ", ",
  semicolon: "; ",
  /** Who said what a column means. */
  from: { file: "the data file", person: "the researcher" },
  holds: { words: "words", ordered: "words, from the lowest to the highest", codes: "codes, as they are written", numbers: "numbers", names: "numbers that stand for answers" },
  noAnswer: "no answer",
  /** All numbers or days from one to another. null: there is no end on that side. */
  between: (from: string | null, to: string | null) => (from === null && to === null ? "every number" : from === null ? `${to} and lower` : to === null ? `${from} and higher` : `${from} to ${to}`),
  turned: (name: string) => `${name} (turned round)`,
  coded: (from: string) => `The answers to “${from}” as numbers`,
  reversed: (from: string, sum: number) => `The answers to “${from}” turned round: ${sum} minus the answer`,
  theme: (from: string) => `Whether the written answer to “${from}” mentions it: 1 yes, 0 no`,
  score: (items: string, low: number, high: number, share: string) => `The mean of: ${items}. From ${low} to ${high}, for people who answered at least ${share} of them`,
  total: (items: string) => `The mean of these scores, each with the same weight: ${items}`,
  /** What a column names that several rows share. `apart`: when nobody said what that is. */
  unit: {
    apart: "names what several rows share",
    pairs: "names the people who belong together",
    times: "names the person, who answered more than once",
    places: "names the place that several people share",
  } satisfies Record<Rows, string>,
  /** In place of the names themselves. */
  ofUnit: "A name or a number for each",
  /** `times`: the same person answered twice, and the two names are of times. */
  person: (first: string, second: string, times: boolean) => `says which of the two ${times ? "times a row is from" : "people a row is about"}: ${first}, ${second}`,
  /** Several ways of writing one answer, or a group of answers. */
  same: (to: string, texts: string) => `“${to}” stands for: ${texts}`,
  open: {
    meaning: "what it means",
    names: "whether its numbers are amounts or stand for something",
    code: "whether a number far from the others means “no answer”",
  } satisfies Record<Open, string>,
  different: {
    new: "new",
    gone: "not there any more",
    meaning: "its meaning",
    unit: "what it is counted in",
    names: "what its numbers stand for",
    order: "the order of its answers",
    rewritten: "how its answers are written",
    noAnswer: "which numbers mean “no answer”",
    axes: "its axes, or whether it is turned round",
    made: "what it is made of",
    role: "what it says about the rows",
  } satisfies Record<Different, string>,
  /** Under the table of definitions. */
  pairs: (first: string, second: string, unit: string, times: boolean) =>
    times
      ? `Each row holds one person, named by “${unit}”, at two times: ${first} and ${second}. A difference is the answer at “${first}” minus the answer at “${second}”.`
      : `Each row holds two people with the same “${unit}”: ${first} and ${second}. A difference is the answer of ${first} minus the answer of ${second}.`,
  who: (role: string, times: boolean) => (times ? `“${role}” says which of the two times an answer is from.` : `“${role}” says which of the two a person is.`),
  shared: (unit: string) => `Rows with the same “${unit}” go together.`,
  version: (v: string) => `Version of these definitions: ${v}. The evidence pack names the version behind each result.`,
  /** Beside a number. */
  road: (v: string) => `What the columns mean: version ${v}`,
  sameToday: "the same as today",
  otherToday: (v: string) => `today it is version ${v}`,
  /** Where the person writes what a column means. */
  ask: {
    title: "Write what the columns mean",
    waiting: (n: number) => (n === 1 ? "One column is not clear yet" : `${n} columns are not clear yet`),
    clear: "Every column has a meaning",
    hint: "Write it once: it goes into this table, the evidence pack and the file for SPSS. It changes no answer and no result.",
    meaning: (name: string) => `What “${name}” asks or measures`,
    unit: (name: string) => `What “${name}” is counted in`,
    unitExample: "Such as years",
    empty: "Nothing in the file says what it means.",
    names: (list: string) => `Its numbers have no names (${list}). If they are amounts, write what they are counted in. If they stand for something, write it, such as “1 = public, 2 = private”.`,
    code: (list: string, n: number) => (n === 1 ? `${list} is far from the other numbers. If it means “no answer”, say so when you choose this column for an analysis.` : `${list} are far from the other numbers. If they mean “no answer”, say so when you choose this column for an analysis.`),
    more: (n: number) => `Show the others (${n})`,
    less: "Show only what is not clear",
    save: "Save the meanings",
    saved: "Saved.",
  },
};

const ar: typeof en = {
  comma: "، ",
  semicolon: "؛ ",
  from: { file: "ملف البيانات", person: "الباحث" },
  holds: { words: "كلمات", ordered: "كلمات مرتبة من الأقل إلى الأعلى", codes: "أكواد كما هي مكتوبة", numbers: "أرقام", names: "أرقام ترمز إلى إجابات" },
  noAnswer: "بلا إجابة",
  between: (from, to) => (from === null && to === null ? "كل الأرقام" : from === null ? `${to} فأقل` : to === null ? `${from} فأكثر` : `من ${from} إلى ${to}`),
  turned: (name) => `${name} (معكوسة)`,
  coded: (from) => `إجابات «${from}» بالأرقام`,
  reversed: (from, sum) => `إجابات «${from}» معكوسة: ${sum} ناقص الإجابة`,
  theme: (from) => `هل ذُكر هذا في الإجابة المكتوبة عن «${from}»: 1 نعم، 0 لا`,
  score: (items, low, high, share) => `متوسط: ${items}. من ${low} إلى ${high}، لمن أجاب عن ${share} منها على الأقل`,
  total: (items) => `متوسط هذه الدرجات، ولكل منها الوزن نفسه: ${items}`,
  unit: {
    apart: "اسم ما تشترك فيه عدة صفوف",
    pairs: "يبيّن الأشخاص المرتبطين ببعضهم",
    times: "يبيّن صاحب الإجابة، وقد أجاب أكثر من مرة",
    places: "اسم المكان الذي يجمع عدة أشخاص",
  },
  ofUnit: "اسم أو رقم لكل منها",
  person: (first, second, times) => `${times ? "يبيّن من أي المرتين هذا الصف" : "يبيّن أي الشخصين يخصه الصف"}: ${first}، ${second}`,
  same: (to, texts) => `«${to}» تشمل: ${texts}`,
  open: {
    meaning: "معناه",
    names: "هل أرقامه مقادير أم ترمز إلى شيء",
    code: "هل الرقم البعيد عن الباقي معناه «بلا إجابة»",
  },
  different: {
    new: "جديد",
    gone: "لم يعد موجودًا",
    meaning: "معناه",
    unit: "وحدة قياسه",
    names: "ما ترمز إليه أرقامه",
    order: "ترتيب إجاباته",
    rewritten: "طريقة كتابة إجاباته",
    noAnswer: "الأرقام التي معناها «بلا إجابة»",
    axes: "محاوره، أو كونه معكوسًا",
    made: "ما يتكون منه",
    role: "ما يقوله عن الصفوف",
  },
  pairs: (first, second, unit, times) =>
    times
      ? `في كل صف شخص واحد يحدده «${unit}»، وإجاباته في مرتين: ${first} و${second}. والفرق هو الإجابة في «${first}» ناقص الإجابة في «${second}».`
      : `في كل صف شخصان لهما نفس «${unit}»: ${first} و${second}. والفرق هو إجابة ${first} ناقص إجابة ${second}.`,
  who: (role, times) => (times ? `«${role}» يبيّن من أي المرتين الإجابة.` : `«${role}» يبيّن أيهما صاحب الإجابة.`),
  shared: (unit) => `الصفوف التي لها نفس «${unit}» مرتبطة ببعضها.`,
  version: (v) => `نسخة هذه التعريفات: \u200e${v}\u200e. وتذكر حزمة الأدلة نسخة التعريفات وراء كل نتيجة.`,
  road: (v) => `معنى الأعمدة: النسخة \u2066${v}\u2069`,
  sameToday: "وهي نفس نسخة اليوم",
  otherToday: (v) => `ونسخة اليوم هي \u2066${v}\u2069`,
  ask: {
    title: "اكتب معنى الأعمدة",
    waiting: (n) => (n === 1 ? "عمود واحد غير واضح بعد" : n === 2 ? "عمودان غير واضحين بعد" : `أعمدة غير واضحة بعد: ${n}`),
    clear: "كل عمود له معنى",
    hint: "اكتبه مرة واحدة: يظهر في هذا الجدول وفي حزمة الأدلة وفي ملف SPSS. ولا يغيّر أي إجابة ولا أي نتيجة.",
    meaning: (name) => `عمّ يسأل «${name}» أو ماذا يقيس`,
    unit: (name) => `وحدة قياس «${name}»`,
    unitExample: "مثل: سنة",
    empty: "لا شيء في الملف يذكر معناه.",
    names: (list) => `أرقامه بلا أسماء (${list}). إن كانت مقادير فاكتب وحدة قياسها. وإن كانت ترمز إلى شيء فاكتبه، مثل «1 = حكومي، 2 = خاص».`,
    code: (list, n) => (n === 1 ? `الرقم ${list} بعيد عن باقي الأرقام. إن كان معناه «بلا إجابة» فاذكر ذلك عندما تختار هذا العمود في تحليل.` : `الأرقام ${list} بعيدة عن باقي الأرقام. إن كان معناها «بلا إجابة» فاذكر ذلك عندما تختار هذا العمود في تحليل.`),
    more: (n) => `اعرض الباقي (${n})`,
    less: "اعرض غير الواضح فقط",
    save: "احفظ المعاني",
    saved: "تم الحفظ.",
  },
};

export const codebookText = { en, ar };
