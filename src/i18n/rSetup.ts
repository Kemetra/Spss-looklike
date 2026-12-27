/** How to get R, for a person who has never installed a program for statistics. */
const en = {
  missing: "One more program: R",
  too_old: "R needs an update",
  broken: "R does not start",
  why: {
    missing: "The app calculates with R, a free program that universities all over the world use. It is not on this computer yet. You need it once, and it takes a few minutes. You can open your file and prepare it now.",
    too_old: "The R on this computer is older than the app needs. Install the newest one beside it; the old one can stay.",
    broken: "R is on this computer, but it did not answer. If it is being installed now, wait until it finishes. If not, install it again.",
  },
  get: "Get R and install it",
  getWhy: "The app downloads R from its official site (about 90 MB) and installs it for you. You can go on working meanwhile.",
  downloading: "Downloading R...",
  megabytes: (done: number, total: number) => `${done} of ${total} MB`,
  installing: "Installing R. This takes a minute or two...",
  stop: "Stop",
  finished: "R is installed. Looking for it...",
  problem: {
    offline: "The site of R could not be reached. Check the internet connection, then try again.",
    refused: "The site of R is busy and did not give the file. This usually passes after a while, so try again in a few minutes.",
    wrong_file: "The file that came is not the known file of R, so it was not opened. Try again, or install R by hand.",
    disk: "The file of R could not be saved. Make room on the disk, then try again.",
    installer: "R was downloaded, but its installer did not finish. Try again, or install R by hand.",
    not_windows: "The app can install R only on Windows. Install R by hand.",
  },
  byYourself: "Or install it by hand",
  steps: [
    ["Download R", "The file is about 90 MB, from the official site of R. Your browser opens and the download begins."],
    ["Open the downloaded file", "It is in your Downloads folder, and its name begins with R. If Windows asks whether to allow it, choose Yes."],
    ["Press Next until the end", "Change nothing, then press Finish. You do not need to open R."],
    ["Come back here", "The app finds R by itself. There is no need to restart anything."],
  ] as [string, string][],
  download: "Download R",
  byHand: "If the browser does not open, write this address in it:",
  again: "Look again",
  looking: "Looking for R...",
  notYet: "R is not here yet. If you have just installed it, wait a minute and look again.",
  elsewhere: "R is already installed in another folder",
  chooseFolder: "Choose the folder of R",
  notThere: "There is no R in that folder. Choose the folder whose name looks like R-4.6.2.",
  ready: (version: string) => `R ${version} is ready. You can run any analysis now.`,
};

const ar: typeof en = {
  missing: "ينقصك برنامج واحد: R",
  too_old: "برنامج R يحتاج إلى تحديث",
  broken: "برنامج R لا يعمل",
  why: {
    missing: "يحسب البرنامج الأرقام باستخدام R، وهو برنامج مجاني تستخدمه الجامعات في كل العالم، وغير موجود على جهازك بعد. تثبّته مرة واحدة في دقائق قليلة. ويمكنك الآن أن تفتح ملفك وتجهّزه.",
    too_old: "نسخة R على جهازك أقدم مما يحتاجه البرنامج. ثبّت النسخة الجديدة بجانبها، ولا داعي لحذف القديمة.",
    broken: "برنامج R موجود على جهازك لكنه لم يستجب. إن كنت تثبّته الآن فانتظر حتى ينتهي، وإلا فثبّته مرة أخرى.",
  },
  get: "أحضر R وثبّته",
  getWhy: "ينزّل البرنامج R من موقعه الرسمي (حوالي 90 ميجابايت) ويثبّته لك. يمكنك أن تكمل شغلك في هذه الأثناء.",
  downloading: "ننزّل R...",
  megabytes: (done, total) => `${done} من ${total} ميجابايت`,
  installing: "نثبّت R. يستغرق ذلك دقيقة أو دقيقتين...",
  stop: "أوقف",
  finished: "تم تثبيت R. نبحث عنه...",
  problem: {
    offline: "تعذّر الوصول إلى موقع R. تأكد من اتصال الإنترنت ثم حاول مرة أخرى.",
    refused: "موقع R مشغول الآن ولم يعطنا الملف. يزول هذا عادة بعد وقت قصير، فحاول مرة أخرى بعد دقائق.",
    wrong_file: "الملف الذي وصل ليس ملف R المعروف، فلم نفتحه. حاول مرة أخرى، أو ثبّت R بنفسك.",
    disk: "تعذّر حفظ ملف R. وفّر مساحة على القرص ثم حاول مرة أخرى.",
    installer: "تم تنزيل R، لكن تثبيته لم يكتمل. حاول مرة أخرى، أو ثبّت R بنفسك.",
    not_windows: "يستطيع البرنامج تثبيت R على Windows فقط. ثبّت R بنفسك.",
  },
  byYourself: "أو ثبّته بنفسك",
  steps: [
    ["نزّل R", "حجم الملف حوالي 90 ميجابايت، من الموقع الرسمي. سيفتح المتصفح ويبدأ التنزيل."],
    ["افتح الملف الذي نزل", "ستجده في مجلد التنزيلات (Downloads)، واسمه يبدأ بحرف R. إن سألك Windows عن السماح له، اختر نعم (Yes)."],
    ["اضغط Next حتى النهاية", "لا تغيّر أي شيء، ثم اضغط Finish. ولا تحتاج إلى فتح R نفسه."],
    ["ارجع إلى هنا", "سيجد البرنامج R وحده، ولا داعي لإعادة تشغيل أي شيء."],
  ],
  download: "نزّل R",
  byHand: "إن لم يفتح المتصفح، اكتب فيه هذا العنوان:",
  again: "ابحث مرة أخرى",
  looking: "نبحث عن برنامج R...",
  notYet: "لم نجد R بعد. إن كنت ثبّته الآن، فانتظر دقيقة ثم ابحث مرة أخرى.",
  elsewhere: "برنامج R مثبّت عندي في مجلد آخر",
  chooseFolder: "اختر مجلد R",
  notThere: "لا يوجد R في هذا المجلد. اختر المجلد الذي يشبه اسمه R-4.6.2.",
  ready: (version) => `برنامج R ${version} جاهز، ويمكنك الآن تشغيل أي تحليل.`,
};

export const rSetupText = { en, ar };

/** `4.6.2` out of `Rscript (R) version 4.6.2 (2026-10-31)`. */
export const shortVersion = (text?: string | null) => text?.match(/\d+(\.\d+)+/)?.[0] ?? "";
