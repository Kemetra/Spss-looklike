/** The same letter in the ways that people write it, without vowels and stretched lines. */
const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\u064b-\u065f\u0670\u0640\u200e\u200f\u2066-\u2069]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .toLowerCase();

const words = (list: string) => list.trim().split(/\s+/).join("|");
/** What a part of a text may begin with before its verb. */
const POLITE = `(?:(?:من فضلك|لو سمحت|لو تسمح|رجاء|ارجو|يرجي|برجاء|الرجاء|فضلا|ممكن|هل يمكنك|هل يمكن|يمكنك|عايزك|عاوزك|اريدك|اريد|عايز|عاوز|يجب|لا بد من|ينبغي|please|kindly|can you|could you|would you|i want to|i want you to|i would like to|i'd like to|you should|you need to|you must)(?: ان| انك)?,? )*`;
/** Verbs that ask for a change in the study or for an analysis. */
const DO = words(`
  استبعد استبعدي استبعدوا تستبعد نستبعد استبعاد اضف اضيف اضيفي تضيف نضيف اضافه اضافة احذف احذفي تحذف نحذف حذف شيل تشيل اشطب
  ضم تضم نضم ادمج ادمجي تدمج ندمج دمج اجمع تجمع ارجع رجع ترجع اعد اعيد تعيد نعيد اعاده اعادة بدل تبدل استبدل غير تغير غيرلي
  قارن قارني تقارن نقارن مقارنه مقارنة اختبر اختبري تختبر نختبر اختبار حلل تحلل نحلل احسب احسبي تحسب نحسب حساب استخدم تستخدم استخدام
  اعمل اعملي تعمل نعمل عمل قسم تقسم زود تزود اعزل افصل
  add remove leave exclude drop delete compare test merge combine join put use run redo recode include replace change calculate compute bring return split`);
/** Verbs that ask to be told something, not for a change. */
const TELL = words(`اشرح اشرحلي وضح وضحلي فسر فسرلي قل قولي اخبرني لخص لخصلي اذكر افهم اعرف explain tell summarise summarize describe know understand`);
const ASK = words(`
  هل لماذا ليه لم لما كيف ازاي ما ماذا ماهو ماهي ايه اي ايهما ايهم ايها كم كام من متي اين فين
  why what how which who when where is are was were do does did can could should has have`);

const TO_TELL = new RegExp(`^و?${POLITE}(?:${TELL})(?![\\p{L}\\p{N}])`, "u");
const TO_DO = new RegExp(`^(?:و|ثم |and |then |also )?${POLITE}(?:${DO})(?![\\p{L}\\p{N}])`, "u");
const TO_ASK = new RegExp(`^و?(?:${ASK})(?![\\p{L}\\p{N}])`, "u");
/** "غير دالة" is "not significant", and no order to change something. */
const NOT = /^و?غير (?:دال|معنوي|كاف|واضح|مدعوم|صحيح)/u;

/** Whether the person asks about the results, or wants something changed. A guess from the words: both pages lead to the other one. */
export function isQuestion(text: string): boolean {
  const all = plain(text).trim();
  const parts = all.split(/[.!?؟؛;\n،,:]+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  if (parts.some((p) => TO_DO.test(p) && !NOT.test(p))) return false;
  return /[?؟]/.test(all) || TO_ASK.test(parts[0]) || TO_TELL.test(parts[0]);
}

const ORDINALS: [RegExp, number][] = [
  "الاول|الاولي|الاولاني|first|1st", "ال[ثت]اني|ال[ثت]اني[هة]|second|2nd", "ال[ثت]ال[ثت]|ال[ثت]ال[ثت][هة]|third|3rd", "الرابع|الرابع[هة]|fourth|4th", "الخامس|الخامس[هة]|fifth|5th",
  "السادس|السادس[هة]|sixth|6th", "السابع|السابع[هة]|seventh|7th", "ال[ثت]امن|ال[ثت]امن[هة]|eighth|8th", "التاسع|التاسع[هة]|ninth|9th", "العاشر|العاشر[هة]|tenth|10th",
].map((forms, i) => [new RegExp(`^و?(?:${forms})$`, "u"), i + 1]);
const KINDS = [
  { question: false, word: /^(?:و|ب|لل?)?(?:ال)?(?:فرضي[هة]|فرضيات|فرضيتين|فرض|فروض|hypothesis|hypotheses)$/u },
  { question: true, word: /^(?:و|ب|لل?)?(?:ال)?(?:سءال|سوال|سؤال|اسئل[هة]|questions?)$/u },
];
/** Words that say nothing about which hypothesis is meant. */
const EMPTY = new Set("في من عن علي الي بين مع او ثم هل ما لا لم لماذا ليه كيف مش غير توجد يوجد وجود دال داله دلاله احصاييه علاقه فروق فرق اثر تاثير نتيجه نتايج فرضيه مدعومه تدعم the and are for not was why how does did there with between difference differences relationship effect result results hypothesis supported significant".split(" "));
const wordsOf = (text: string) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** What the words of a text are about: without "the", and with one spelling of an ending. */
const topicsOf = (text: string) =>
  new Set(wordsOf(text).map((w) => w.replace(/^(?:[وبلك]?ال|لل)(?=\p{L}{2})/u, "").replace(/ة$/u, "ه").replace(/[ئؤ]/g, "ي")).filter((w) => w.length > 2 && !EMPTY.has(w)));

/** The hypotheses that a question names: by their place among their own kind, or else by the words that they share with it. */
export function namedIn<T extends { h: { text: string; kind: string } }>(question: string, entries: T[]): T[] {
  const words = wordsOf(question);
  const kind = KINDS.find((k) => words.some((w) => k.word.test(w)));
  if (kind || words.some((w) => /^h\d+$/.test(w))) {
    const places = words.flatMap((w, i) => {
      const ordinal = ORDINALS.find(([form]) => form.test(w))?.[1];
      const teen = /^عشر[هة]?$/u.test(words[i + 1] ?? "");
      if (ordinal) return [teen ? ordinal + 10 : ordinal];
      if (teen && /^و?الحادي[هة]?$/u.test(w)) return [11];
      const number = /^h?(\d{1,2})$/.exec(w);
      const before = words[i - 1] ?? "";
      return number && (w.startsWith("h") || ["رقم", "number", "no"].includes(before) || KINDS.some((k) => k.word.test(before))) ? [Number(number[1])] : [];
    });
    const own = entries.filter((e) => (e.h.kind === "question") === (kind?.question ?? false));
    const named = [...new Set(places)].flatMap((n) => own[n - 1] ?? []);
    if (named.length > 0) return named;
  }
  const asked = topicsOf(question);
  const shared = entries.map((entry) => ({ entry, n: [...topicsOf(entry.h.text)].filter((w) => asked.has(w)).length }));
  const most = Math.max(0, ...shared.map((s) => s.n));
  // One word in common is the name of an axis that many hypotheses have.
  return most < 2 ? [] : shared.filter((s) => s.n === most).map((s) => s.entry).slice(0, 2);
}
