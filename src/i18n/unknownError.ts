import { isolated } from "./direction";

type Words = readonly [en: string, ar: string];
type Said = Words | ((detail: string) => Words);

/** What Windows says about a file, by its number: the words beside the number come in the language of Windows. */
const FILE_TROUBLE: Record<string, Words> = {
  "2": ["A file or a folder that is needed is no longer in its place.", "ملف أو مجلد نحتاج إليه لم يعد في مكانه."],
  "3": ["A file or a folder that is needed is no longer in its place.", "ملف أو مجلد نحتاج إليه لم يعد في مكانه."],
  // Also what Windows says when a new file cannot take the place of one that is open.
  "5": [
    "Windows did not allow it. If the file is open in another program, close it there. If not, choose another folder, such as Documents.",
    "لم يسمح ويندوز بذلك. إذا كان الملف مفتوحًا في برنامج آخر فأغلقه هناك. وإن لم يكن مفتوحًا فاختر مجلدًا آخر، مثل «المستندات».",
  ],
  "13": ["The computer did not allow it. Choose another folder, such as Documents.", "لم يسمح الجهاز بذلك. اختر مجلدًا آخر، مثل «المستندات»."],
  "32": ["The file is open in another program. Close it there, then try again.", "الملف مفتوح في برنامج آخر. أغلقه هناك، ثم حاول مرة أخرى."],
  "33": ["The file is open in another program. Close it there, then try again.", "الملف مفتوح في برنامج آخر. أغلقه هناك، ثم حاول مرة أخرى."],
};

/** The kinds of errors in src-tauri/crates/core/src/error.rs that have no code of their own, by how each begins. */
const KINDS: readonly (readonly [start: string, said: Said])[] = [
  [
    "I/O error: ",
    (detail) => FILE_TROUBLE[/\(os error (\d+)\)/.exec(detail)?.[1] ?? ""] ?? ["A file could not be read or written.", "تعذرت قراءة ملف أو كتابته."],
  ],
  ["Database error: ", ["The app could not write in its own folder. Close other copies of the app and make sure that the disk is not full.", "لم يستطع البرنامج الكتابة في مجلده. أغلق أي نسخة أخرى منه، وتأكد أن القرص غير ممتلئ."]],
  ["Not found: ", ["Something that is needed is no longer there. Open the page again.", "شيء نحتاج إليه لم يعد موجودًا. افتح الصفحة من جديد."]],
  ["File exceeds safety limit ", ["This file is too large for the app.", "هذا الملف أكبر مما يقرأه البرنامج."]],
  ["Unsupported format or schema: ", ["The app does not know files of this kind.", "لا يعرف البرنامج هذا النوع من الملفات."]],
  ["Serialization error: ", ["The contents of a file are not as they should be. It may be damaged.", "محتوى أحد الملفات ليس كما ينبغي، وقد يكون تالفًا."]],
  ["CSV error: ", ["A table could not be read. Its file may be damaged.", "تعذرت قراءة أحد الجداول، وقد يكون ملفه تالفًا."]],
  ["Archive error: ", ["The compressed file could not be read. It may be damaged.", "تعذرت قراءة الملف المضغوط، وقد يكون تالفًا."]],
  ["Checksum mismatch for ", ["A file is not the same as when it was saved.", "أحد الملفات تغيّر بعد حفظه."]],
  ["Collision detected ", ["There is already a file with this name, and the app does not write over it. Choose another name.", "يوجد ملف بهذا الاسم، والبرنامج لا يكتب فوقه. اختر اسمًا آخر."]],
  ["Path escapes authorized workspace root: ", ["This place is outside the folder of the study.", "هذا المكان خارج مجلد الدراسة."]],
  ["Symlink or reparse point escapes authorized root: ", ["This place is outside the folder of the study.", "هذا المكان خارج مجلد الدراسة."]],
  ["Competing active job is already running ", ["Another analysis of the study is running. Wait until it ends.", "يعمل الآن تحليل آخر من الدراسة. انتظر حتى ينتهي."]],
  ["Execution blocked by scientific or operational gate: ", ["This analysis is still waiting for one of its conditions.", "لا يزال هذا التحليل ينتظر أحد شروطه."]],
  ["Process control or identity verification failed: ", ["A program that the app started did not answer as expected.", "برنامج فرعي شغّله البرنامج لم يستجب كما ينبغي."]],
  ["Invalid argument: ", ["The app did not understand one of the choices. Choose it again.", "لم يفهم البرنامج أحد الاختيارات. اختره مرة أخرى."]],
];

/** Whether a calculation, a file or the work that the app keeps found no more room on the disk. Every page can meet it. */
export const isDiskFull = (error: unknown) => errorWords(error).startsWith("data_error|disk_full|");
const DISK_FULL: Words = [
  "The disk is full, so this did not work. What was saved before is unchanged. Free some space, then try again. If you were saving a file, you can also choose a place on another disk.",
  "القرص ممتلئ، فلم تتم العملية. وما كان محفوظًا من قبل لم يتغير. أفرغ بعض المساحة ثم حاول مرة أخرى. وإن كنت تحفظ ملفًا فيمكنك أيضًا اختيار مكان على قرص آخر.",
];

/** The words of an error itself, without the "Error:" that a browser puts before them. */
export const errorWords = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/^(?:\w*Error: )+/, "");

/**
 * A sentence for an error of the core that has no code, or null when it is not one. What the computer said stands after
 * it, for whoever is asked for help: it is always English, so on an Arabic page it is set apart and named.
 */
export function coreError(error: unknown, locale: "ar" | "en"): string | null {
  const raw = errorWords(error);
  const kind = KINDS.find(([start]) => raw.startsWith(start));
  if (!kind) return null;
  const said = typeof kind[1] === "function" ? kind[1](raw) : kind[1];
  return `${said[locale === "ar" ? 1 : 0]} ${technical(raw, locale)}`;
}

const technical = (raw: string, locale: "ar" | "en") => (locale === "ar" ? `(للدعم الفني: ${isolated(raw, "ar")})` : `(For support: ${raw})`);

/** An error that nothing else explains. */
export function unknownError(error: unknown, locale: "ar" | "en"): string {
  if (isDiskFull(error)) return DISK_FULL[locale === "ar" ? 1 : 0];
  const said = locale === "ar" ? "حدث خطأ لم نتوقعه. حاول مرة أخرى." : "Something went wrong. Try again.";
  return coreError(error, locale) ?? `${said} ${technical(errorWords(error), locale)}`;
}
