import type { Changed } from "../views/decisions";
import type { Decided } from "../views/replay";
import { quoted, shortList } from "./mends";

/** Texts for a data file that changed after the app read it, for the results from before, and for decisions that changed since. */
const en = {
  newer: (file: string) => `“${file}” was changed after the app read it.`,
  rows: (now: number, had: number | null) => (had === null ? `It has ${now} rows now.` : now === had ? `It has ${now} rows, as before.` : `It had ${had} rows, and now it has ${now}.`),
  open: "Open the new version",
  keeps: "Your decisions and choices stay.",
  oldOnes: (n: number) => (n === 1 ? "1 saved result is from the older version of the data file." : `${n} saved results are from the older version of the data file.`),
  again: "Calculate again",
  lookFirst: "Look through the new answers here first.",
  later: "Not now",
  goneColumns: (names: string) => `Columns that are no longer in the file: ${names}.`,
  lost: (steps: string) => `These decisions do not fit the file as it is now, so they were left out: ${steps}.`,
  lostWords: "Say what the new words mean in “Check the data”, and the rest comes back by itself.",
  old: "The data file changed after this result, so its numbers are old.",
  since: (what: string) => `Since this result you decided in another way about: ${what}.`,
  sinceHint: "Its numbers are from before that.",
  mark: "Its numbers are old. Calculate it again.",
  /** The numbers stay as they are. */
  markCheck: "The check of its model is old, and its numbers are not. Calculate it again.",
  markRule: "The rule for what may be concluded from it is newer than this result, and its numbers stay. Calculate it again.",
  /** `had`, `now`: the number of the rules in the app. */
  otherRules: (had: number, now: number) => `An older version of the app calculated this by other rules (rules ${had}, today ${now}). Calculated again, its numbers can come out a little different.`,
  /** The numbers stay, and only the check of them is a new one. */
  sameNumbers: (had: number, now: number) => `An older version of the app calculated this by other rules (rules ${had}, today ${now}). Calculated again, its numbers stay the same.`,
  halfChecked: "But that version did not always notice when the numbers of such a model cannot be right together. If that is so here, a new calculation says it, and a hypothesis that was called supported can then not be judged from this result.",
  canBeOpen: "But by the rules of today a relationship is “not settled” where the result itself names a reason why its number is no evidence for it, for example that one person alone decides it. That is neither “supported” nor “not supported”. Until you calculate this again, a hypothesis that rests on it keeps its decision.",
  sharedUnsaid: "But a score that came with your file is held here against answers that are part of it, and this result does not say so. By the rules of today such a relationship is “not settled”, which is neither “supported” nor “not supported”. Until you calculate this again, a hypothesis that rests on it keeps its decision.",
  sameRules: (had: number, now: number) => `An older version of the app calculated this (rules ${had}, today ${now}). What changed in the rules since then changes none of these numbers.`,
  unsure: {
    /** `as`: what the model calls the part that has the questions; null in a check of an axis. */
    one: (axis: string, as: string | null) => `The axis ${axis} was changed or taken away since. ${as === null ? "This check" : `${as} in this model`} has questions of it, but keeps its own list of questions, so the app does not know whether the change belongs here too.`,
    hint: "If it does, change the questions in this analysis itself. If not, calculate it again as it is, and this message goes away.",
    again: "Keep its questions and calculate again",
    mark: "The app does not know whether a changed axis belongs in this result.",
    some: (n: number) => (n === 1 ? "1 result has questions of a changed axis in a list of its own, so the app does not know whether the change belongs in it. It has a question mark in the list of results." : `${n} results have questions of a changed axis in lists of their own, so the app does not know whether the change belongs in them. They have a question mark in the list of results.`),
    would: (n: number) => `Saved results where the app cannot know whether this belongs in them: ${n}.`,
  },
  touched: {
    what: (what: string) => `You decided in another way about: ${what}.`,
    count: (n: number, all: number) => (n === all ? (all === 1 ? "Your saved result is from before that." : `All your saved results are from before that: ${all}.`) : `Saved results from before that: ${n} of ${all}. The others stay as they are.`),
    hypotheses: (n: string) => `Hypotheses that rest on them: ${n}.`,
    again: (n: number) => (n === 1 ? "Calculate only this one again" : `Calculate only these ${n} again`),
    /** Before a change is saved. */
    would: (n: number, all: number) => `Saved results that this reaches: ${n} of ${all}. Their numbers stay until you calculate them again.`,
    none: "This reaches none of your saved results.",
    /** `n`: how many of several; null for a result by itself. */
    own: (n: number | null) => `${n === null ? "It asks" : n === 1 ? "1 of them asks" : `${n} of them ask`} for something that is no longer in your data, so calculating again would give the same numbers. Bring it back, or run the analysis anew with what you have now.`,
  },
  keptNumbers: (words: string) => `The numbers that you gave before are in their places. New: ${words}.`,
  isNewer: (file: string) => `Is this a newer version of “${file}”?`,
  sameColumns: "It has the same columns.",
  sameAnswers: "It has the same columns and exactly the same answers.",
  /** The file of the work could not be opened, and the person showed another one. `gone`: how many of `all` columns this one lacks. */
  shownInstead: (gone: number, all: number, names: string) => `This is not exactly the table that your work was made from. ${gone === 0 ? "It has all the columns of the older one." : `Columns that it does not have: ${gone} of ${all} (${names}).`}`,
  whatInstead: "A newer version takes the place of the older file. Your decisions about columns that are in both go along; the others are left out unless you match their names. One button then calculates the saved results again. Another file stands beside it on its own, and the older one stays in the list until you find it. Your saved results keep their numbers either way.",
  found: (had: number, here: number, added: number, changed: number) => `Rows in the older file: ${had}. Of these here: ${here}${changed > 0 ? `, with ${changed} answers changed` : ""}. New: ${added}.`,
  likely: (isNewer: boolean): string => (isNewer ? "So it is most likely a newer version." : "So it is most likely another file."),
  sameAgain: (n: number, by: string) => `By “${by}”, ${n} people are in both files, with other answers. So these are most likely the same people, measured again.`,
  whatNewer: "A newer version takes the place of the older file with all your decisions, and one button then calculates the saved results again. The same people, measured again, go into one new file with a row for each person, so that before and after can be compared. Another file, such as another group, stands beside it on its own.",
  yesNewer: "Yes, a newer version",
  noOther: "No, another file",
  otherNames: {
    title: "Do these columns have another name now?",
    ask: "Your work uses columns that are no longer in the file under their names. If one of the new columns is the same question, choose it, and your decisions go on with it. If you are not sure, look at the questionnaire first.",
    axes: (list: string) => `Until then these are calculated from fewer items: ${list}.`,
    axis: (name: string, now: number, was: number) => (now === 0 ? `${name} (not at all: fewer than two items are left)` : `${name} (${now} of ${was})`),
    use: "Use these names",
    none: "They are other questions",
    /** Beside the results that are calculated again. */
    without: (axes: string) => `As it is prepared today, ${axes} does not hold a column that you matched above. “As it was for each result” keeps it.`,
  },
};
type Texts = typeof en;
const ar: Texts = {
  newer: (file) => `تغيّر ملف «${file}» بعد أن قرأه البرنامج.`,
  rows: (now, had) => (had === null ? `عدد صفوفه الآن ${now}.` : now === had ? `عدد صفوفه ${now} كما كان.` : `كان عدد صفوفه ${had}، وأصبح ${now}.`),
  open: "افتح النسخة الجديدة",
  keeps: "قراراتك واختياراتك تبقى كما هي.",
  oldOnes: (n) => `${n === 1 ? "نتيجة محفوظة واحدة" : n === 2 ? "نتيجتان محفوظتان" : n <= 10 ? `${n} نتائج محفوظة` : `${n} نتيجة محفوظة`} من النسخة القديمة من ملف البيانات.`,
  again: "أعد الحساب",
  lookFirst: "راجع الإجابات الجديدة هنا أولًا.",
  later: "ليس الآن",
  goneColumns: (names) => `أعمدة لم تعد في الملف: ${names}.`,
  lost: (steps) => `هذه القرارات لا تناسب الملف كما هو الآن، فتركناها: ${steps}.`,
  lostWords: "حدّد معنى الكلام الجديد في «راجع البيانات»، ويرجع الباقي وحده.",
  old: "تغيّر ملف البيانات بعد هذه النتيجة، فأرقامها قديمة.",
  since: (what) => `بعد هذه النتيجة غيّرت قرارك في: ${what}.`,
  sinceHint: "أرقامها من قبل هذا التغيير.",
  mark: "أرقامها قديمة. أعد حسابها.",
  markCheck: "فحص نموذجها قديم، أما أرقامها فلا تتغيّر. أعد حسابها.",
  markRule: "القاعدة التي تحدد ما يمكن استنتاجه منها أحدث من هذه النتيجة، أما أرقامها فلا تتغيّر. أعد حسابها.",
  otherRules: (had, now) => `حسبت هذه النتيجة نسخة أقدم من البرنامج بقواعد حساب أخرى (قواعد رقم ${had}، واليوم رقم ${now}). إعادة الحساب قد تعطي أرقامًا مختلفة قليلًا.`,
  sameNumbers: (had, now) => `حسبت هذه النتيجة نسخة أقدم من البرنامج بقواعد حساب أخرى (قواعد رقم ${had}، واليوم رقم ${now}). وإذا أُعيد الحساب تبقى الأرقام كما هي.`,
  halfChecked: "لكن تلك النسخة لم تكن تنتبه دائمًا إلى أن أرقام نموذج كهذا لا يمكن أن تكون صحيحة معًا. فإن كان ذلك هو الحال هنا، يذكره الحساب الجديد، وعندها لا يمكن الحكم من هذه النتيجة على فرض كان يوصف بأنه مدعوم.",
  canBeOpen: "لكن حسب قواعد اليوم توصف العلاقة بأنها «لم تُحسم» إذا ذكرت النتيجة نفسها سببًا يجعل رقمها لا يصلح دليلًا عليها، مثل أن يحسمها شخص واحد وحده. وهذا ليس «مدعومًا» ولا «غير مدعوم». وحتى تعيد الحساب يبقى قرار الفرض الذي يستند إليها كما هو.",
  sharedUnsaid: "لكن فيها درجة جاءت مع ملفك تُقارن بإجابات هي جزء منها، والنتيجة لا تذكر ذلك. وحسب قواعد اليوم توصف علاقة كهذه بأنها «لم تُحسم»، وهذا ليس «مدعومًا» ولا «غير مدعوم». وحتى تعيد الحساب يبقى قرار الفرض الذي يستند إليها كما هو.",
  sameRules: (had, now) => `حسبت هذه النتيجة نسخة أقدم من البرنامج (قواعد رقم ${had}، واليوم رقم ${now}). وما تغيّر في القواعد بعدها لا يغيّر أي رقم هنا.`,
  unsure: {
    one: (axis, as) => `تغيّر محور ${axis} أو حُذف بعد هذه النتيجة. ${as === null ? "هذا الفحص فيه" : `${as} في هذا النموذج فيه`} أسئلة منه، لكن قائمة أسئلته خاصة به، فلا يعرف البرنامج هل يخصه هذا التغيير أم لا.`,
    hint: "إن كان يخصه فغيّر الأسئلة داخل هذا التحليل نفسه. وإن لم يكن فأعد حسابه كما هو، وتختفي هذه الرسالة.",
    again: "أبقِ أسئلته وأعد حسابه",
    mark: "لا يعرف البرنامج هل يخص تغيير المحور هذه النتيجة.",
    some: (n) => `نتائج فيها أسئلة من محور تغيّر، لكن قائمة أسئلتها خاصة بها، فلا يعرف البرنامج هل يخصها التغيير: ${n}. بجانبها علامة استفهام في قائمة النتائج.`,
    would: (n) => `نتائج محفوظة لا يمكن للبرنامج أن يعرف هل يخصها هذا التغيير: ${n}.`,
  },
  touched: {
    what: (what) => `غيّرت قرارك في: ${what}.`,
    count: (n, all) => (n === all ? (all === 1 ? "نتيجتك المحفوظة من قبل هذا التغيير." : `كل نتائجك المحفوظة من قبل هذا التغيير، وعددها ${all}.`) : `نتائج محفوظة من قبل هذا التغيير: ${n} من ${all}. والباقي كما هو.`),
    hypotheses: (n) => `الفرضيات التي تعتمد عليها: ${n}.`,
    again: (n) => (n === 1 ? "أعد حساب هذه وحدها" : `أعد حساب هذه وحدها (${n})`),
    would: (n, all) => `نتائج محفوظة يصل إليها هذا التغيير: ${n} من ${all}. تبقى أرقامها حتى تعيد حسابها.`,
    none: "لا يصل هذا التغيير إلى أي نتيجة محفوظة.",
    own: (n) => `${n === null ? "هي تسأل" : n === 1 ? "واحدة منها تسأل" : n === 2 ? "اثنتان منها تسألان" : `${n} منها تسأل`} عن شيء لم يعد في بياناتك، فإعادة الحساب تعطي الأرقام نفسها. أرجعه كما كان، أو شغّل التحليل من جديد بما لديك الآن.`,
  },
  keptNumbers: (words) => `الأرقام التي كتبتها من قبل في مكانها. الجديد: ${words}.`,
  isNewer: (file) => `هل هذا نسخة أحدث من «${file}»؟`,
  sameColumns: "أعمدة الملفين واحدة.",
  shownInstead: (gone, all, names) => `هذا ليس نفس الجدول الذي عملت عليه بالضبط. ${gone === 0 ? "وفيه كل أعمدة القديم." : `أعمدة ليست فيه: ${gone} من ${all} (${names}).`}`,
  whatInstead: "النسخة الأحدث تأخذ مكان الملف القديم. تنتقل معها قراراتك عن الأعمدة الموجودة في الملفين، أما قراراتك عن غيرها فتُترك إلا إذا حددت أسماءها الجديدة. ثم تعيد حساب النتائج المحفوظة بزر واحد. أما الملف الآخر فيبقى وحده بجانب القديم، ويبقى القديم في القائمة حتى تجده. وفي الحالتين تبقى أرقام نتائجك المحفوظة كما هي.",
  sameAnswers: "أعمدة الملفين واحدة، والإجابات هي نفسها تمامًا.",
  found: (had, here, added, changed) => `صفوف الملف القديم: ${had}. الموجود منها هنا: ${here}${changed > 0 ? `، وعدد ما تغيّر من إجاباتها: ${changed}` : ""}. الجديد: ${added}.`,
  likely: (isNewer) => (isNewer ? "فالأغلب أنه نسخة أحدث." : "فالأغلب أنه ملف آخر."),
  sameAgain: (n, by) => `حسب «${by}» يوجد في الملفين ${n === 2 ? "شخصان" : n <= 10 ? `${n} أشخاص` : `${n} شخصًا`} بإجابات مختلفة، فالأغلب أنهم نفس الأشخاص في قياس آخر.`,
  whatNewer: "النسخة الأحدث تأخذ مكان الملف القديم ومعها كل قراراتك، ثم تعيد حساب النتائج المحفوظة بزر واحد. ونفس الأشخاص في قياس آخر يجتمعون في ملف جديد فيه صف لكل شخص، لتقارن قبل وبعد. أما الملف الآخر، مثل مجموعة أخرى، فيبقى وحده بجانب القديم.",
  yesNewer: "نعم، نسخة أحدث",
  noOther: "لا، ملف آخر",
  otherNames: {
    title: "هل لهذه الأعمدة اسم آخر الآن؟",
    ask: "يستخدم عملك أعمدة لم تعد في الملف بأسمائها. إذا كان أحد الأعمدة الجديدة هو السؤال نفسه فاختره، وتستمر قراراتك معه. وإذا لم تكن متأكدًا فراجع الاستبيان أولًا.",
    axes: (list) => `وحتى ذلك تُحسب هذه المحاور من فقرات أقل: ${list}.`,
    axis: (name, now, was) => (now === 0 ? `${name} (لا يُحسب، لأن الباقي أقل من فقرتين)` : `${name} (${now} من ${was})`),
    use: "استخدم هذه الأسماء",
    none: "هي أسئلة أخرى",
    without: (axes) => `كما هو مجهّز اليوم، لا يضم ${axes} عمودًا اخترت اسمه الجديد بالأعلى. اختيار «كما كان عند كل نتيجة» يُبقيه.`,
  },
};
export const fileNowText = { en, ar };

type Locale = "ar" | "en";
const list = (names: string[], locale: Locale) => shortList(names.map((n) => quoted(n, locale)), locale);

/** Names a decision in the middle of a sentence. */
export function sayDecided({ what, names, detail = "" }: Decided, locale: Locale): string {
  const [where, isArabic] = [list(names, locale), locale === "ar"];
  switch (what) {
    case "words": return isArabic ? `أرقام الكلام في ${where}` : `the numbers for the words in ${where}`;
    case "names": return isArabic ? `أسماء الأرقام في ${where}` : `the names of the numbers in ${where}`;
    case "ways": return isArabic ? `أشكال كتابة ${quoted(detail, locale)} في ${where}` : `the ways of writing ${quoted(detail, locale)} in ${where}`;
    case "group": return isArabic ? `مجموعة ${quoted(detail, locale)} في ${where}` : `the group ${quoted(detail, locale)} in ${where}`;
    case "order": return isArabic ? `ترتيب الإجابات في ${where}` : `the order of the answers in ${where}`;
    case "rows": return isArabic ? `استبعاد الصفوف ${detail}، لأن أرقام الصفوف قد تتغير في ملف جديد` : `leaving out rows ${detail.split("، ").join(", ")}, because rows can have other numbers in a new file`;
    case "answer": return isArabic ? `استبعاد من إجابته ${quoted(detail, locale)} في ${where}` : `leaving out those who answered ${quoted(detail, locale)} in ${where}`;
    case "range": return isArabic ? `استبعاد أشخاص بحد في ${where}` : `leaving out people by a limit in ${where}`;
    case "missing": return isArabic ? `أن ${detail} في ${where} تعني بلا إجابة` : `that ${detail} in ${where} means no answer`;
    case "numbers": return isArabic ? `أرقام الإجابات في ${where}` : `the numbers of the answers in ${where}`;
    case "written": return isArabic ? `أفكار الإجابات المكتوبة في ${where}` : `the ideas in the written answers of ${where}`;
    case "axis": return isArabic ? `محور ${where}` : `the axis ${where}`;
    case "pairs": return isArabic ? "جمع كل شخصين في صف واحد" : "two people in one row";
    case "design": return isArabic ? "كيف جُمعت الإجابات" : "how the answers were collected";
    case "meaning": return isArabic ? `ما كتبته عن معنى ${where}` : `what you wrote about the meaning of ${where}`;
  }
}

/** An axis by its name, and by the one that a model gives it. */
const sayAxis = ({ name, as }: Changed, locale: Locale) => (as === undefined ? quoted(name, locale) : `${quoted(name, locale)} ${locale === "ar" ? `(اسمه في النموذج ${quoted(as, locale)})` : `(${quoted(as, locale)} in the model)`}`);

/** Names what was decided in another way since a result. `called`: what the page calls a column that is known by its name in the file. */
export function sayChanged(changed: Changed[], locale: Locale, called: (name: string) => string = (name) => name): string {
  const isArabic = locale === "ar";
  const of = (what: Changed["what"]) => changed.filter((c) => c.what === what).map((c) => (c.what.startsWith("axis") ? sayAxis(c, locale) : quoted(called(c.name), locale)));
  const parts: [string[], string, string][] = [
    [[...of("axis"), ...of("axis_gone")], "المحاور", "the axes"],
    [of("words"), "الكلام الذي صحّحته في", "the words you mended in"],
    [of("names"), "أسماء الأرقام في", "the names of the numbers in"],
    [of("groups"), "الإجابات التي جمعتها في", "the answers you put together in"],
    [of("order"), "ترتيب الإجابات في", "the order of the answers in"],
    [of("numbers"), "أرقام الإجابات في", "the numbers of the answers in"],
    [of("missing"), "ما يعني بلا إجابة في", "what means no answer in"],
    [of("written"), "أفكار الإجابات المكتوبة في", "the ideas in the written answers of"],
  ];
  const said = parts.filter(([names]) => names.length > 0).map(([names, inArabic, inEnglish]) => `${isArabic ? inArabic : inEnglish} ${shortList(names, locale)}`);
  if (changed.some((c) => c.what === "people")) said.push(isArabic ? "من استبعدتهم" : "the people you left out");
  if (changed.some((c) => c.what === "pairs")) said.push(isArabic ? "جمع كل شخصين في صف" : "two people in one row");
  if (changed.some((c) => c.what === "design")) said.push(isArabic ? "كيف جُمعت الإجابات" : "how the answers were collected");
  return said.join(isArabic ? "، و" : "; ");
}
