import type { Cause, Form, HypothesisPair } from "../views/twoRuns";
import { documentText } from "./chapter";
import { quoted, shortList } from "./mends";
import { sayDifference } from "./planRecord";

type Locale = "ar" | "en";

/** Texts of the page that holds two saved runs of one study beside each other. */
const en = {
  tab: "The whole study",
  dataTab: "The data file",
  tabs: "What to compare",
  title: "What changed between two runs?",
  subtitle: "Choose an earlier copy of this thesis. The app says what differs in the study itself, such as a code, a missing answer or a way of calculating, and leaves aside what only looks different. Neither file is changed.",
  before: "The earlier run",
  now: "The open thesis",
  pick: "Choose a saved thesis",
  none: "No file chosen",
  kind: "Saved thesis",
  results: (n: number) => (n === 1 ? "1 result" : `${n} results`),
  unsaved: "Not saved yet",
  comparing: "Comparing...",
  nothingOpen: "The open thesis has no results yet. Open the later run first, then choose the earlier one here.",
  nothingShared: "The two have no result about the same question, so there is nothing to compare. Are they two runs of one study?",
  allSame: (n: number) => `No difference in the study: ${n === 1 ? "the one result in both runs came from the same choices and has" : `all ${n} results in both runs came from the same choices and have`} the same numbers.`,
  partSame: (n: number) => `No difference was found in the results of both runs (${n}), but the app could not compare everything. “What the app could not see” says what is left.`,
  summary: (other: number, all: number) => `Results in both runs: ${all}. With a difference in the study: ${other}.`,
  unexplained: "Other numbers, and nothing recorded says why",
  unexplainedHint: "The question, the choices and the answers are the same in both runs as far as the app knows, but the numbers are not. Calculate these results again before you rely on either run.",
  otherR: (was: string, is: string) => `Calculated with ${was} before and ${is} now, which can be the reason.`,
  decisions: "Hypotheses",
  causes: "What differs in the study",
  moved: "other numbers",
  still: "the same numbers",
  numbers: (title: string) => `The numbers before and now: ${title}`,
  gone: "Only in the earlier run",
  added: "Only in the open thesis",
  same: (n: number) => `The same in both runs: ${n}`,
  form: "Differences that change no result",
  open: "What the app could not see",
  unknown: "An older version of the app kept nothing of the choices behind these results, so only their numbers were compared:",
  more: "Only one of the two runs has some of the tables or columns of these results. Those were not compared:",
  reordered: "The answers in words of the same file were put in order by another way. That can change the numbers of results that use such columns, and the app cannot tell whether it did here:",
  unseen: "The data files of these results differ, and the app could not open both to see how. The numbers are the same:",
  limits: "Numbers count as the same when they agree to about six digits. A change in a column that no result uses, or in a result that was deleted, is not named here. When a result has several differences, the app names all of them and does not say how much each one moved the numbers. Where random samples or an order explain a number, the app does not check how far it may move.",
  forms: {
    order: "The results stand in another order.",
    titles: "Results have other titles.",
    notes: "The notes between the results are not the same.",
    columns: "Columns have other names.",
    names: "Axes have other names.",
    saved: "The data file was saved again, with the same answers.",
    rows: "The rows of the data file stand in another order.",
    moved: "The data file was in another place.",
    digits: "Some numbers differ only in their last digits.",
    rules: "The app has newer rules for calculating, which moved no number here.",
    r: "R had another version, which moved no number here.",
    drafts: "The reasons or the drafts written beside the results are not the same.",
    wordOrder: "Answers in words were put in order by another way, which moved no number here.",
  } satisfies Record<Form, string>,
};

const ar: typeof en = {
  tab: "الدراسة كلها",
  dataTab: "ملف البيانات",
  tabs: "ما الذي تقارنه",
  title: "ماذا تغيّر بين تشغيلين للدراسة؟",
  subtitle: "اختر نسخة سابقة من هذه الرسالة. يذكر البرنامج ما اختلف في الدراسة نفسها، مثل رقم إجابة أو إجابة ناقصة أو طريقة حساب، ويترك ما اختلف في الشكل فقط. لا يتغير شيء في الملفين.",
  before: "التشغيل السابق",
  now: "الرسالة المفتوحة",
  pick: "اختر رسالة محفوظة",
  none: "لم تختر ملفًا بعد",
  kind: "رسالة محفوظة",
  results: (n) => `عدد النتائج: ${n}`,
  unsaved: "لم تُحفظ بعد",
  comparing: "جارٍ المقارنة...",
  nothingOpen: "لا توجد نتائج في الرسالة المفتوحة. افتح التشغيل الأحدث أولًا، ثم اختر السابق من هنا.",
  nothingShared: "لا توجد في الملفين نتيجة عن السؤال نفسه، فلا يوجد ما يُقارن. هل هما تشغيلان لدراسة واحدة؟",
  allSame: (n) => `لا اختلاف في الدراسة. عدد النتائج الموجودة في التشغيلين: ${n}، وكلها من الاختيارات نفسها وبالأرقام نفسها.`,
  partSame: (n) => `لم يظهر اختلاف في النتائج الموجودة في التشغيلين (${n})، لكن البرنامج لم يستطع مقارنة كل شيء. تجد الباقي تحت «ما لم يستطع البرنامج رؤيته».`,
  summary: (other, all) => `النتائج الموجودة في التشغيلين: ${all}. منها ما فيه اختلاف في الدراسة: ${other}.`,
  unexplained: "أرقام مختلفة ولا يوجد سبب مسجّل",
  unexplainedHint: "السؤال والاختيارات والإجابات واحدة في التشغيلين حسب ما يعرفه البرنامج، لكن الأرقام مختلفة. احسب هذه النتائج من جديد قبل أن تعتمد على أي من التشغيلين.",
  otherR: (was, is) => `حُسبت من قبل على ${was} والآن على ${is}، وقد يكون هذا هو السبب.`,
  decisions: "الفرضيات",
  causes: "ما اختلف في الدراسة",
  moved: "أرقام مختلفة",
  still: "الأرقام نفسها",
  numbers: (title) => `الأرقام من قبل والآن: ${title}`,
  gone: "في التشغيل السابق فقط",
  added: "في الرسالة المفتوحة فقط",
  same: (n) => `لم يختلف في التشغيلين: ${n}`,
  form: "اختلافات لا تغيّر أي نتيجة",
  open: "ما لم يستطع البرنامج رؤيته",
  unknown: "لم تحفظ نسخة أقدم من البرنامج الاختيارات وراء هذه النتائج، لذلك قورنت أرقامها فقط:",
  more: "بعض جداول هذه النتائج أو أعمدتها موجود في أحد التشغيلين فقط، فلم يُقارن:",
  reordered: "الملف واحد، لكن طريقة ترتيب الإجابات المكتوبة بالكلمات مختلفة. قد يغيّر ذلك أرقام النتائج التي تستخدم هذه الأعمدة، ولا يستطيع البرنامج أن يعرف هل حدث هذا هنا:",
  unseen: "ملفا البيانات لهذه النتائج مختلفان، ولم يستطع البرنامج فتحهما معًا ليعرف الاختلاف. لكن الأرقام واحدة:",
  limits: "تُعد الأرقام واحدة إذا اتفقت في ستة أرقام تقريبًا. ولا يُذكر هنا تغيير في عمود لا تستخدمه أي نتيجة، ولا في نتيجة حُذفت. وإذا كان في النتيجة أكثر من اختلاف، يذكرها البرنامج كلها ولا يحدد كم غيّر كل واحد منها الأرقام. وإذا كان السبب عينات عشوائية أو ترتيبًا، فلا يفحص البرنامج إلى أي حد يمكن أن يتحرك الرقم.",
  forms: {
    order: "ترتيب النتائج مختلف.",
    titles: "عناوين بعض النتائج مختلفة.",
    notes: "الملاحظات بين النتائج مختلفة.",
    columns: "أسماء بعض الأعمدة مختلفة.",
    names: "أسماء بعض المحاور مختلفة.",
    saved: "حُفظ ملف البيانات مرة أخرى بالإجابات نفسها.",
    rows: "ترتيب الصفوف في ملف البيانات مختلف.",
    moved: "كان ملف البيانات في مكان آخر.",
    digits: "بعض الأرقام تختلف في خاناتها الأخيرة فقط.",
    rules: "في البرنامج قواعد حساب أحدث، ولم تغيّر أي رقم هنا.",
    r: "نسخة R مختلفة، ولم تغيّر أي رقم هنا.",
    drafts: "الأسباب أو المسودات المكتوبة بجانب النتائج مختلفة.",
    wordOrder: "استُخدمت طريقة أخرى في ترتيب الإجابات المكتوبة بالكلمات، ولم يغيّر ذلك أي رقم هنا.",
  },
};
export const twoRunsText = { en, ar };

/** What makes a result another one than before, as a part of a sentence. `called`: what the page calls a column. */
export function sayCause(c: Cause, locale: Locale, called: (name: string) => string = (name) => name): string {
  const L = (inEnglish: string, inArabic: string) => (locale === "ar" ? inArabic : inEnglish);
  const list = (names: string[]) => shortList(names.map((n) => quoted(called(n), locale)), locale);
  const semi = L("; ", "؛ ");
  const number = (n: number) => (locale === "ar" ? `\u200e${n}\u200e` : String(n));
  const numbers = (all: number[]) => (all.length > 0 ? shortList(all.map(number), locale) : L("none", "لا يوجد"));
  const both = (was: string, is: string) => L(`${was} before, ${is} now`, `من قبل ${was}، والآن ${is}`);
  switch (c.what) {
    case "codes": {
      const value = (n: number | null | undefined) => (n === undefined ? L("without a number", "بلا رقم") : n === null ? L("no answer", "بلا إجابة") : numbers([n]));
      const said = c.answers.map((a) => L(`${quoted(a.text, locale)} was ${value(a.was)}, now ${value(a.is)}`, `${quoted(a.text, locale)} كانت ${value(a.was)} وصارت ${value(a.is)}`));
      return L(`the numbers of the answers in ${list(c.names)}: ${shortList(said, locale)}`, `أرقام الإجابات في ${list(c.names)}: ${shortList(said, locale)}`);
    }
    case "missing":
      if (c.was.join() === c.is.join()) return L(`${numbers(c.was)} means no answer in ${list(c.names)} in both runs, but was taken out at another step`, `${numbers(c.was)} يعني «بلا إجابة» في ${list(c.names)} في التشغيلين، لكنه استُبعد في خطوة أخرى`);
      return L(`the numbers that mean no answer in ${list(c.names)}: ${both(numbers(c.was), numbers(c.is))}`, `الأرقام التي تعني «بلا إجابة» في ${list(c.names)}: ${both(numbers(c.was), numbers(c.is))}`);
    case "axis": {
      const range = (r: string) => (locale === "ar" ? `\u200e${r}\u200e` : r);
      const parts = [
        c.added.length > 0 && L(`items added: ${list(c.added)}`, `فقرات أُضيفت: ${list(c.added)}`),
        c.gone.length > 0 && L(`items left out: ${list(c.gone)}`, `فقرات تُركت: ${list(c.gone)}`),
        c.turned.length > 0 && L(`turned in one run only: ${list(c.turned)}`, `فقرات قُلبت في تشغيل واحد فقط: ${list(c.turned)}`),
        c.range && L(`answers from ${both(range(c.range[0]), range(c.range[1]))}`, `مدى الإجابات: ${both(range(c.range[0]), range(c.range[1]))}`),
        c.least && L(`fewest answered items ${both(number(c.least[0]), number(c.least[1]))}`, `أقل عدد فقرات مُجابة: ${both(number(c.least[0]), number(c.least[1]))}`),
      ].filter(Boolean);
      return `${L(`the axis ${list([c.name])}`, `محور ${list([c.name])}`)}${parts.length > 0 ? `: ${parts.join(semi)}` : ""}`;
    }
    case "form": return L(`used in another form, as numbers, as words or turned: ${list(c.names)}`, `استُخدم بصورة أخرى، كأرقام أو كلمات أو مقلوبًا: ${list(c.names)}`);
    case "data":
      return [
        c.added + c.removed > 0 && L(`the people in the data file: ${c.added} came, ${c.removed} left`, `الأشخاص في ملف البيانات: دخل ${c.added} وخرج ${c.removed}`),
        c.columns.length > 0 && L(`answers changed in the data file: ${list(c.columns)}`, `إجابات تغيّرت في ملف البيانات: ${list(c.columns)}`),
        c.isOrder && L("the rows of the data file stand in another order, and this result goes by it", "ترتيب الصفوف في ملف البيانات مختلف، وهذه النتيجة تعتمد عليه"),
      ].filter(Boolean).join(semi);
    case "order": return L("the order of the rows in the data file, which decides whom random samples take, and who is listed among equals", "ترتيب الصفوف في ملف البيانات، وهو يحدد من يدخل العينات العشوائية ومن يُذكر بين المتساوين");
    case "places": return L("the order of the columns in the question, and some numbers of this analysis go by it", "ترتيب الأعمدة في السؤال، وبعض أرقام هذا التحليل تعتمد عليه");
    case "files": return L(`the data files are not the same, and the app could not open both to see what differs (rows before: ${c.was}, now: ${c.is})`, `ملفا البيانات ليسا واحدًا، ولم يستطع البرنامج فتحهما معًا ليعرف الاختلاف (عدد الصفوف من قبل: ${c.was}، والآن: ${c.is})`);
    case "rules": return L("the app's own rules for this analysis, which a newer version changed", "قواعد البرنامج نفسه في هذا التحليل، وقد غيّرتها نسخة أحدث");
    case "shake": return L("what was tried in other ways", "ما جُرّب بطرق أخرى");
    case "sources": return L("results in this table have other numbers", "نتائج داخل هذا الجدول أرقامها مختلفة");
    case "inside": return L("this table holds other results", "هذا الجدول يضم نتائج أخرى");
    case "read": return L("the data file that the script read", "ملف البيانات الذي قرأه السكربت");
    case "typed": return L("the numbers that were typed from the studies", "الأرقام المكتوبة من الدراسات");
    case "check":
      if (c.part === "measures") return L("the check of the model: only the newer version of the app noticed that the measurement model alone, the same axes without the arrows, came to an impossible solution, so its own numbers are no evidence. The other numbers do not come from it", "فحص النموذج: النسخة الأحدث من البرنامج وحدها انتبهت إلى أن نموذج القياس وحده، أي نفس المحاور بدون الأسهم، انتهى إلى حل مستحيل، لذلك أرقامه هو ليست دليلًا. باقي الأرقام لا تأتي منه");
      if (c.part === "errors") return L("the check of the model: only the newer version of the app noticed that the step that also holds the errors of the items equal came to an impossible solution, so its own numbers are no evidence. The other numbers do not come from it", "فحص النموذج: النسخة الأحدث من البرنامج وحدها انتبهت إلى أن خطوة تثبيت تساوي أخطاء الفقرات انتهت إلى حل مستحيل، لذلك أرقامها هي ليست دليلًا. باقي الأرقام لا تأتي منها");
      return L("the check of the model: only the newer version of the app noticed that these numbers cannot be right together, so they are no evidence", "فحص النموذج: النسخة الأحدث من البرنامج وحدها انتبهت إلى أن هذه الأرقام لا يمكن أن تكون صحيحة معًا، لذلك فهي ليست دليلًا");
    case "open": return L("the rule for a decision: the newer version of the app calls a relationship not settled where the result itself says that its number is no evidence for it", "قاعدة القرار: النسخة الأحدث من البرنامج تقول عن علاقة إنها لم تُحسم إذا ذكرت النتيجة نفسها أن رقمها لا يصلح دليلًا عليها");
    case "code": return L("the code of the script", "كود السكربت");
    case "names": return L(`another name for the same numbers: ${shortList(c.pairs.map(([a, b]) => `${quoted(called(a), locale)} is ${quoted(called(b), locale)} now`), locale)}`, `اسم آخر للأرقام نفسها: ${shortList(c.pairs.map(([a, b]) => `${quoted(called(a), locale)} صار ${quoted(called(b), locale)}`), locale)}`);
    case "decided": return sayDifference({ what: "prepared", changed: [c.changed] }, locale, called, true);
    default: return sayDifference(c, locale, called, true);
  }
}

/** What became of a hypothesis. `feminine`: how the thesis calls one in Arabic. */
export function sayHypothesis({ what, was, is, byCheck, byRule }: HypothesisPair, locale: Locale, feminine: boolean): string {
  const L = (inEnglish: string, inArabic: string) => (locale === "ar" ? inArabic : inEnglish);
  const { short } = documentText(locale, feminine);
  const f = <T,>(yes: T, no: T) => (feminine ? yes : no);
  switch (what) {
    case "decision": {
      if (!was || !is) return "";
      const isDigits = byCheck === "digits";
      const why = L(
        ` The numbers of the model are the same in both runs${isDigits ? ", apart from their last digits" : ""}. Only the newer version of the app noticed that they cannot be right together.`,
        ` أرقام النموذج واحدة في التشغيلين${isDigits ? "، ما عدا خاناتها الأخيرة" : ""}. والنسخة الأحدث من البرنامج وحدها انتبهت إلى أنها لا يمكن أن تكون صحيحة معًا.`,
      );
      const isAlmost = byRule === "digits";
      const rule = L(
        ` The numbers are the same in both runs${isAlmost ? ", apart from their last digits" : ""}. Only the rule for the decision is a newer one.`,
        ` الأرقام واحدة في التشغيلين${isAlmost ? "، ما عدا خاناتها الأخيرة" : ""}. وقاعدة القرار وحدها هي الأحدث.`,
      );
      return `${L(`Decision before: ${short(was)}. Now: ${short(is)}.`, `القرار من قبل: ${short(was)}. والآن: ${short(is)}.`)}${short(was) === short(is) ? "" : `${byCheck ? why : ""}${byRule ? rule : ""}`}`;
    }
    case "words": return L("Its words are not the same.", f("كلماتها مختلفة.", "كلماته مختلفة."));
    case "added": return L("Only in the open thesis.", "في الرسالة المفتوحة فقط.");
    case "gone": return L("Only in the earlier run.", "في التشغيل السابق فقط.");
  }
}
