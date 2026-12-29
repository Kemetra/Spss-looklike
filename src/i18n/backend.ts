import { shortNameById } from "../study/names";
import { coreError } from "./unknownError";

/** Arabic for the fixed English sentences written by the Rust core and the bundled sample studies. */
const EXACT: Record<string, string> = {
  "Execution blocked by scientific or operational gate: This model runs on the servers of Ollama and not on this computer. Choose a model without 'cloud' in its name.":
    "هذا النموذج يعمل على خوادم Ollama وليس على جهازك. اختر نموذجًا ليس في اسمه كلمة cloud.",
  // Gate titles
  "Read-only or unavailable method": "للاطلاع فقط، لا يعمل من هنا",
  "Active study job in progress": "يوجد تحليل يعمل الآن",
  "Rscript runtime unavailable": "برنامج R غير موجود",
  "Synthetic smoke runner ready (R absent)": "الفحص التجريبي جاهز، ولا يحتاج إلى R",
  "Missing required R packages": "حزم R ناقصة",
  "Runtime & concurrency checks passed": "برنامج R جاهز",
  "Checkpoint fingerprint verified": "نقطة الحفظ مطابقة",
  "Incompatible checkpoint": "نقطة الحفظ غير متوافقة",
  "Frozen manifest hashes match": "ملفات الدراسة لم تتغير",
  "Workspace integrity on HOLD": "ملفات الدراسة تغيّرت",
  "Incomplete provenance manifest": "ملفات الدراسة غير مكتملة",
  "No separate approval flag required": "لا يحتاج إلى موافقة خاصة",
  "Prerequisite stages not scientifically verified": "مراحل سابقة لم تُعتمد",
  "Declared dependencies satisfied": "المراحل السابقة معتمدة",
  "Recorded scientific status: Verified": "النتائج مؤكَّدة",
  "Latest output marked Inadmissible": "آخر نتيجة غير مقبولة",
  "Interpretation review required": "النتائج تنتظر المراجعة",
  "Incomplete or unknown scientific outcome": "النتائج غير مكتملة",
  "No blocking prior interpretation": "لا توجد نتائج سابقة تنتظر المراجعة",
  // Gate details
  "This catalog entry is disabled.": "هذا التحليل غير متاح.",
  "Configured R installation was not found. Non-smoke analyses never fall back to alternative engines.":
    "لم نجد برنامج R على الجهاز. التحليلات تعمل ببرنامج R فقط.",
  "Deterministic fixture smoke test permitted on synthetic workspace only; zero inferential calculations executed.":
    "فحص على البيانات التجريبية فقط، ولا يحسب أي نتائج.",
  "One or more manifest-tracked files differ from expected SHA256 or escaped root.":
    "ملف أو أكثر يختلف عن النسخة المسجّلة عند تثبيت الدراسة.",
  "Manifest is missing or expected files are absent.": "ملف بيان الدراسة أو بعض ملفاتها غير موجود.",
  "No external authorization record found. Failing closed.": "لم نجد أي موافقة مسجّلة، لذلك يبقى التحليل متوقفًا.",
  "Deterministic smoke test does not run inferential thesis models.": "هذا فحص تقني لا يشغّل نماذج الرسالة.",
  "No standalone approval flag declared by adapter.": "الدراسة لا تشترط موافقة منفصلة لهذا التحليل.",
  "All prerequisite stages meet adapter rules.": "كل ما يعتمد عليه هذا التحليل معتمد.",
  "Verified from authoritative metadata (not inferred from exit code).": "التأكيد مأخوذ من سجل الدراسة نفسه.",
  "Preserved verbatim as negative evidence; cannot satisfy downstream admissibility.":
    "محفوظة كما هي، ولا يصح البناء عليها في المراحل التالية.",
  "Process completion alone never promotes results to Verified.": "انتهاء الحساب لا يعني اعتماد النتيجة.",
  "Some expected indices or continuation outputs are unavailable.": "بعض المؤشرات أو المخرجات المتوقعة غير موجودة.",
  "Output will enter Review Required after execution; never auto-approved.":
    "بعد التشغيل ستنتظر النتائج مراجعتك، ولا تُعتمد وحدها.",
  // Next safe actions
  "Inspect existing evidence or request a formal scientific amendment.": "اطّلع على النتائج الموجودة.",
  "Wait for the active job to finish or cancel it safely from Monitor.": "انتظر انتهاء التحليل الجاري أو ألغِه.",
  "Install or configure your existing R executable on Windows and re-scan in Settings.":
    "ثبّت برنامج R، ثم أعد البحث عنه من الإعدادات.",
  "Review command preview and confirm launch if desired.": "شغّله متى أردت.",
  "Verify your local R library manually before launching.": "ثبّت الحزم الناقصة من داخل R قبل التشغيل.",
  "Proceed to provenance and approval checks.": "راجع بقية الشروط.",
  "Safe to continue if approval gate passes.": "يمكن الاستكمال بعد الموافقة.",
  "Select a compatible checkpoint matching the current source SHA256.": "اختر نقطة حفظ من نسخة الملفات الحالية.",
  "Source files remain read-only.": "البرنامج لا يعدّل ملفات الدراسة.",
  "Inspect modified files on the Research Overview before executing any analysis.":
    "افحص الملفات المعدّلة في صفحة الدراسة أولًا.",
  "Verify the selected local root contains manifest.json and required scripts.":
    "تأكد أن المجلد يحتوي على ملف البيان وملفات التحليل.",
  "Confirm launch parameters explicitly.": "راجع إعدادات التشغيل قبل البدء.",
  "Obtain genuine supervisor/researcher approval outside Thesis Studio before updating the authoritative config.":
    "خذ موافقة مشرفك أولًا، ثم سجّلها في ملف إعدادات الدراسة.",
  "Document genuine approval externally; UI state cannot unlock this gate.":
    "سجّل الموافقة في ملف إعدادات الدراسة. لا يمكن فتح هذا الشرط من داخل البرنامج.",
  "Review other gates before launching.": "راجع بقية الشروط قبل التشغيل.",
  "Complete academic measurement review of prior outputs before unlocking downstream stages.":
    "راجع نتائج المراحل السابقة مع مشرفك.",
  "Inspect scientific interpretation state below.": "راجع حالة النتائج.",
  "Historical verified artifact remains read-only.": "النتيجة محفوظة للاطلاع.",
  "Review diagnostic warnings and documented measurement revisions.": "راجع التحذيرات والنماذج البديلة.",
  "Inspect evidence tables, intervals, and warnings.": "راجع الجداول وفترات الثقة والتحذيرات.",
  "Check partial output logs before planning any continuation.": "افحص المخرجات الناقصة قبل الاستكمال.",
  "Execute only when all other gates pass and confirmation is given.": "شغّله بعد استيفاء بقية الشروط.",
  Researcher: "الباحث",
  "Researcher / Supervisor": "الباحث والمشرف",
  "Supervisor / Researcher": "المشرف والباحث",
  // Sample-study analysis descriptions
  "Aggregate student cohort means, SDs, and missingness counts.": "متوسطات الدفعة وانحرافاتها المعيارية وعدد القيم المفقودة.",
  "Blocked until separate CV scientific authorization is documented.": "متوقف حتى تُسجَّل موافقة علمية منفصلة.",
  "Completed baseline sample audit imported read-only from timestamped output directories.":
    "تدقيق العيّنة والاستبعادات والمطابقة، منفَّذ من قبل.",
  "Conditional method absent from approved script pack; requires scientific amendment and validated R script.":
    "غير موجود في حزمة التحليل المعتمدة، ويحتاج إلى تعديل علمي وملف R محقَّق.",
  "Conditional on separate approval_stage08_cv and exploratory gate.": "يحتاج إلى موافقة منفصلة بعد المرحلة الاستكشافية.",
  "Continues MI01 from a verified compatible checkpoint folder using exact source/config fingerprints. 3 CFA block workers max.":
    "يفحص هل يفهم المديرون ونوابهم الأسئلة بالطريقة نفسها، ويُستكمل من آخر نقطة حفظ متوافقة.",
  "Deferred conditional inference specification.": "تحليل مؤجَّل.",
  "Deferred conditional missing-data sensitivity procedure.": "إجراء مؤجَّل للتعامل مع البيانات المفقودة.",
  "Demonstrates catalog extensibility: unsupported methods stay visibly disabled, never simulated.":
    "طريقة غير مدعومة حاليًا.",
  "Deterministic non-research smoke check verifying worker dispatch, logging, and checkpoints without running thesis inference.":
    "فحص تقني يتأكد أن التشغيل والسجل ونقاط الحفظ تعمل، ولا يحسب نتائج الرسالة.",
  "Diagnostic comparison of JOINT6, LSQ5, and OP1 measurement structures.": "مقارنة تشخيصية بين ثلاثة نماذج قياس بديلة.",
  "Disabled pending missingness mechanism review and approved R script.": "متوقف حتى تُراجَع آلية فقد البيانات ويُعتمد ملف التحليل.",
  "External PLS tables may be registered read-only in Comparison Studio; engine execution is never performed by Thesis Studio.":
    "يمكن مقارنة جداول PLS الخارجية فقط، والبرنامج لا يشغّل هذا التحليل.",
  "External reference evidence only; never replaces approved R estimators.": "مرجع خارجي للمقارنة، ولا يحل محل تحليل R المعتمد.",
  "Gated multilevel model configured declaratively via study_config.json.": "نموذج متعدد المستويات معرّف في ملف إعدادات الدراسة.",
  "HC3 regression evaluating advising frequency and belonging associations with retention intention.":
    "انحدار بخطأ معياري متين لعلاقة الإرشاد والانتماء بنية الاستمرار.",
  "Historical completed stage. Preserved read-only; never automatically rerun to populate dashboards.":
    "مرحلة منتهية محفوظة للاطلاع، ولا يعيد البرنامج تشغيلها.",
  "Historical diagnostic output imported read-only.": "نتائج تشخيصية سابقة محفوظة للاطلاع.",
  "Historical diagnostic output preserved read-only. OP facet overlap requires researcher review.":
    "نتائج سابقة محفوظة للاطلاع. تداخل أبعاد الأداء يحتاج إلى مراجعتك.",
  "Historical diagnostic output preserved read-only. Weak agreement warnings remain visible.":
    "نتائج سابقة محفوظة للاطلاع، مع تحذير من ضعف الاتفاق.",
  "Historical inadmissible CFA preserved verbatim as immutable negative evidence.":
    "نتيجة غير مقبولة محفوظة كما هي دون تعديل.",
  "Historical output imported read-only.": "نتائج سابقة محفوظة للاطلاع.",
  "Manager/deputy paired ICC(2,1) agreement diagnostics.": "إلى أي درجة تتفق إجابات المدير ونائبه في الفرع نفسه.",
  "McDonald's Omega, Cronbach's Alpha, and HTMT2 construct overlap diagnostics.":
    "هل بنود كل مقياس متسقة؟ وهل الأبعاد متمايزة عن بعضها؟",
  "Missingness profile and descriptive screening.": "فحص القيم المفقودة والإحصاءات الوصفية.",
  "Non-research smoke check verifying EduWell adapter orchestration inside the shared core.": "فحص تقني لا يحسب نتائج الدراسة.",
  "Non-response weighting sensitivity analysis (currently unavailable).": "ترجيح لتعويض عدم الاستجابة، غير متاح حاليًا.",
  "Not defined in the approved Statistical Analysis Plan.": "غير معرّف في خطة التحليل المعتمدة.",
  "Original eight-factor ordinal CFA (WLSMV). Scaled and Robust fit reported separately.":
    "التحليل العاملي التوكيدي الأصلي بثمانية عوامل.",
  "Prerequisites absent; requires documented clustering structure and approved R script.":
    "يحتاج إلى توثيق بنية التجميع وملف R معتمد.",
  "Primary regression/bootstrap inference (conventional OLS + HC3 + Holm). Blocked until measurement review & approval_stage06 are documented.":
    "الانحدار الذي يختبر الفرضيات. يبقى متوقفًا حتى تُراجَع فحوص القياس وتُسجَّل الموافقة.",
  "Read-only artifact inventory inside the workspace. Explicitly NOT statistical approval.":
    "حصر لملفات النتائج داخل مجلد الدراسة، ولا يعني اعتمادها.",
  "Requires separate explicit exploratory approval. CV option additionally requires approval_stage08_cv.":
    "تحليلات إضافية خارج الفرضيات الأساسية، وتحتاج إلى موافقة منفصلة.",
  "Requires separate scientific amendment before activation.": "يحتاج إلى تعديل علمي منفصل قبل إتاحته.",
  "Resumes Stage 06 from a validated compatible checkpoint without overwriting prior evidence. 4 workers max.":
    "يستكمل النموذج الأساسي من نقطة حفظ متوافقة دون المساس بالنتائج السابقة.",
  "Specification robustness checks. Blocked until Stage 06 is reviewed and approval_stage07 is verified TRUE.":
    "هل تتغير النتائج إذا تغيرت طريقة التحليل؟ يبقى متوقفًا حتى يُراجَع النموذج الأساسي.",
  "Technical screen recorded read-only. Academic measurement review remains required.":
    "الفحص التقني مسجَّل، والمراجعة العلمية لا تزال مطلوبة.",
  "Unsupported method: requires validated lme4 script and formal scientific amendment.":
    "طريقة غير مدعومة، تحتاج إلى ملف R محقَّق وتعديل علمي.",
  "Zero-code generic study adapter smoke check.": "فحص تقني لا يحسب نتائج الدراسة.",
  // Run warnings and table notes in the sample studies
  "Weak inter-rater ICC agreement observed; review required before aggregation.": "الاتفاق ضعيف، ويحتاج إلى مراجعة قبل دمج الإجابات",
  "Strong internal consistency but elevated OP facet overlap (HTMT2).": "الاتساق قوي، لكن بُعدَي الأداء متداخلان بشدة",
  "Original 8-factor CFA inadmissible (Heywood case / non-PD covariance). Preserved verbatim.":
    "ظهر تباين سالب في أحد البنود، فلا يصح اعتماد النموذج",
  "Technical screen passed; academic measurement review pending.": "اجتازت الفحص التقني، ولم تُراجَع علميًا بعد",
  "Partial MI01: constrained robust indices unavailable; later stages blocked.": "النتائج ناقصة: لم تُحسب المؤشرات المتينة المقيّدة",
  "Historical synthetic demo comparison output — active Stage 06 remains gated.":
    "نتيجة تجريبية سابقة للمقارنة. التشغيل الفعلي لا يزال متوقفًا",
  "External SPSS 20 aggregate OLS reference table.": "جدول مرجعي من برنامج SPSS 20",
  "External SmartPLS composite path reference (different estimand than OLS).":
    "جدول مرجعي من برنامج SmartPLS، ويقيس كمية مختلفة عن الانحدار",
  "Restricted confidential artifact — hidden by default.": "ملف سري مخفي",
  "Aggregate fictional regression awaiting human review.": "نتائج تجريبية تنتظر المراجعة",
  "Missingness on SHIFT_HRS exceeds 5% in fictional fixture.": "القيم المفقودة في ساعات المناوبة أكثر من 5%",
  "Synthetic generic adapter output; review required.": "نتائج تجريبية تنتظر المراجعة",
  "Checkpoint binary placeholder recorded by SHA256 only.": "ملف نقطة حفظ، نسجّل بصمته فقط.",
  "Restricted artifact hidden by default; excluded from standard reports and archives.": "ملف سري مخفي، ولا يدخل في التقارير.",
  // Notices
  "Read-only audit. Thesis Studio never auto-installs or modifies R packages; review and run commands manually in your R console if desired.":
    "هذا فحص فقط. البرنامج لا يثبّت حزم R ولا يغيّرها. إن أردت، انسخ الأوامر وشغّلها بنفسك داخل R.",
  "Detected read-only via Rscript --version and installed.packages().": "وجدنا برنامج R على جهازك.",
  "This R is too old. The app needs R 4.0 or newer.": "نسخة R على جهازك قديمة. يحتاج البرنامج إلى R 4.0 أو أحدث.",
  "R was found, but it did not start.": "برنامج R موجود، لكنه لم يعمل.",
  "Rscript not found. Thesis Studio never installs or modifies R automatically; configure an existing R installation or use synthetic fixture smoke tests.":
    "لم نجد برنامج R على جهازك. تصفّح النتائج يعمل دونه، وتشغيل التحليلات يحتاج إليه.",
  "CONFIDENTIALITY NOTICE: Aggregate evidence summary only. Individual/branch-level restricted artifacts, raw data, and RDS binaries are excluded. Verify before sharing externally.":
    "التقرير يحتوي على نتائج مجمّعة فقط، دون البيانات الخام أو الملفات السرية. راجعه قبل مشاركته.",
  "Matching hashes and runtime versions support reproducibility, but do NOT prove identical numeric results; verify numeric parity in Comparison Studio.":
    "تطابق البصمات والإصدارات لا يثبت تطابق الأرقام. قارن الأرقام من صفحة المقارنة.",
  "Equivalence checks and percent differences intentionally suppressed because estimands, SE types, sample sizes, or metadata differ.":
    "لم نحكم على التطابق لأن المصدرين يقيسان كميتين مختلفتين أو يختلفان في العيّنة أو نوع الخطأ المعياري.",
  "No automatic winner selection by fit index, significance, or p-value.": "البرنامج لا يختار النتيجة الأفضل بدلًا منك.",
  "Read-only reconciliation over stored precision strings; no models re-estimated.": "المقارنة على الأرقام المحفوظة، دون إعادة حساب.",
  "Aggregate-only · RestrictedConfidential & RDS blocked · Absolute workspace path scrubbed · Zero external cloud calls.":
    "نتائج مجمّعة فقط، دون ملفات سرية، ولا يُرسل شيء إلى الإنترنت.",
  "Several new output folders appeared during this run; none was linked to it automatically. Check them manually.":
    "ظهرت عدة مجلدات نتائج أثناء التشغيل، ولم نربط أيًا منها به. راجعها بنفسك.",
  "Historical run — not active.": "تشغيل سابق.",
  "Run is not active.": "هذا التحليل لا يعمل الآن.",
  "Unknown metadata": "بيانات وصفية غير معروفة",
};

function analysisName(id: string): string {
  return shortNameById(id, "ar") ?? id;
}

const DEPENDENCY_STATE: Record<string, string> = {
  "not run": "لم يعمل بعد",
  ReviewRequired: "ينتظر المراجعة",
  Inadmissible: "غير مقبول",
  Unknown: "غير مكتمل",
};

/** "R/config.R (read-only)" names the file and how it was opened; only the file matters here. */
const fileOf = (origin: string) => origin.replace(/ \([^)]*\)$/, "");

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Missing documented approval \((.+)=(.+)\)$/, () => "موافقة المشرف غير مسجّلة"],
  [/^Approval record absent \((.+)\)$/, () => "موافقة المشرف غير مسجّلة"],
  [/^Recorded approval flag '(.+)' is TRUE$/, () => "موافقة المشرف مسجّلة"],
  [
    /^Flag '(.+)' is '(.+)' in (.+)\. Absence, FALSE, or unknown values strictly block launch\.$/,
    (m) => `بعد موافقة المشرف، افتح الملف \u2066${fileOf(m[3])}\u2069 في مجلد الدراسة واكتب فيه \u2066${m[1]} = TRUE\u2069. البرنامج يقرأ الملف ولا يعدّله.`,
  ],
  [/^Source: (.+)\. Application never alters R\/config\.R\.$/, () => "الموافقة مقروءة من ملف إعدادات الدراسة."],
  [
    /^Dependent analyses remain unverified\/inadmissible\/pending review: (.+)\.$/,
    (m) =>
      m[1]
        .split(/, (?=[\w-]+ \()/)
        .map((part) => {
          const d = part.match(/^(\S+) \((.+)\)$/);
          return d ? `${analysisName(d[1])} (${DEPENDENCY_STATE[d[2]] ?? d[2]})` : part;
        })
        .join("، ") + ".",
  ],
  [/^Freeze ID (.+) verified read-only\.$/, (m) => `النسخة المثبّتة \u2066${m[1]}\u2069 مطابقة.`],
  [/^No competing job active; adapter worker cap is (\d+)\.$/, () => "لا يوجد تحليل آخر يعمل الآن."],
  [/^One active study-analysis job is permitted at a time.*$/, () => "يمكن تشغيل تحليل واحد فقط في المرة الواحدة."],
  [
    /^Missing packages in current R installation: (.+)\. Thesis Studio never auto-installs packages\.$/,
    (m) => `الحزم الناقصة: \u2066${m[1]}\u2069.`,
  ],
  [/^Checkpoint '(.+)' matches current config\/manifest\.$/, () => "نقطة الحفظ من نسخة الملفات الحالية."],
  [/^Checked (\d+) manifest-tracked files read-only\.$/, (m) => `فحصنا ${m[1]} من ملفات الدراسة، دون تعديلها.`],
  [/^Artifact (.+) has no associated parent run\.$/, () => "ملف نتائج غير مرتبط بأي تشغيل."],
  [/^Heywood case: negative residual variance on (\S+) \((.+)\)$/, (m) => `تباين سالب في البند \u2066${m[1]}\u2069 (\u2066${m[2]}\u2069)`],
];

/** Plainer English for the sentences a researcher meets most. Anything else shows as the core wrote it. */
const PLAIN_ENGLISH: Record<string, string> = {
  "Execution blocked by scientific or operational gate: This model runs on the servers of Ollama and not on this computer. Choose a model without 'cloud' in its name.":
    "This model runs on the servers of Ollama and not on this computer. Choose a model without “cloud” in its name.",
  "Rscript runtime unavailable": "R was not found",
  "Configured R installation was not found. Non-smoke analyses never fall back to alternative engines.":
    "The app could not find R on this computer. Analyses run with R only.",
  "Install or configure your existing R executable on Windows and re-scan in Settings.":
    "Install R, then find it again in Settings.",
  "Prerequisite stages not scientifically verified": "Earlier stages are not approved yet",
  "Declared dependencies satisfied": "Earlier stages are approved",
  "Complete academic measurement review of prior outputs before unlocking downstream stages.":
    "Review the earlier results with your supervisor.",
  "Obtain genuine supervisor/researcher approval outside Thesis Studio before updating the authoritative config.":
    "Get your supervisor's approval first, then record it in the study's settings file.",
  "Document genuine approval externally; UI state cannot unlock this gate.":
    "Record the approval in the study's settings file. It cannot be unlocked from inside the app.",
  "No external authorization record found. Failing closed.": "No recorded approval was found, so the analysis stays stopped.",
  "Frozen manifest hashes match": "The study files have not changed",
  "Workspace integrity on HOLD": "The study files have changed",
  "Source files remain read-only.": "The app never edits the study files.",
  "Interpretation review required": "The results are waiting for review",
  "Process completion alone never promotes results to Verified.": "A finished run does not mean an approved result.",
  "Preserved verbatim as negative evidence; cannot satisfy downstream admissibility.":
    "Kept as it is. Later stages cannot build on it.",
  "Original 8-factor CFA inadmissible (Heywood case / non-PD covariance). Preserved verbatim.":
    "One item has a negative variance, so this model cannot be accepted.",
  "Weak inter-rater ICC agreement observed; review required before aggregation.":
    "Agreement is weak. Review it before combining the answers.",
  "Strong internal consistency but elevated OP facet overlap (HTMT2).":
    "Consistency is strong, but the two performance scales overlap heavily.",
  "Technical screen passed; academic measurement review pending.":
    "Passed the technical check. Not reviewed academically yet.",
  "Rscript not found. Thesis Studio never installs or modifies R automatically; configure an existing R installation or use synthetic fixture smoke tests.":
    "R was not found on this computer. You can browse results without it, but running an analysis needs it.",
  "Detected read-only via Rscript --version and installed.packages().": "Found on this computer.",
  "Read-only audit. Thesis Studio never auto-installs or modifies R packages; review and run commands manually in your R console if desired.":
    "This is only a check. The app never installs or changes R packages. If you want them, copy the commands and run them in R.",
  "CONFIDENTIALITY NOTICE: Aggregate evidence summary only. Individual/branch-level restricted artifacts, raw data, and RDS binaries are excluded. Verify before sharing externally.":
    "The report holds grouped results only, without raw data or restricted files. Check it before you share it.",
  "Matching hashes and runtime versions support reproducibility, but do NOT prove identical numeric results; verify numeric parity in Comparison Studio.":
    "Matching fingerprints and versions do not prove the numbers are the same. Compare the numbers on the comparison page.",
};

const PLAIN_ENGLISH_PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Missing documented approval \((.+)=(.+)\)$/, () => "Supervisor approval is not recorded"],
  [/^Approval record absent \((.+)\)$/, () => "Supervisor approval is not recorded"],
  [/^Recorded approval flag '(.+)' is TRUE$/, () => "Supervisor approval is recorded"],
  [
    /^Flag '(.+)' is '(.+)' in (.+)\. Absence, FALSE, or unknown values strictly block launch\.$/,
    (m) => `Once your supervisor approves, open ${fileOf(m[3])} in the study folder and write ${m[1]} = TRUE. The app reads the file and never changes it.`,
  ],
  [
    /^Dependent analyses remain unverified\/inadmissible\/pending review: (.+)\.$/,
    (m) =>
      m[1]
        .split(/, (?=[\w-]+ \()/)
        .map((part) => {
          const d = part.match(/^(\S+) \((.+)\)$/);
          return d ? `${shortNameById(d[1], "en") ?? d[1]} (${DEPENDENCY_STATE_EN[d[2]] ?? d[2]})` : part;
        })
        .join(", ") + ".",
  ],
];

const DEPENDENCY_STATE_EN: Record<string, string> = {
  "not run": "not run yet",
  ReviewRequired: "awaiting review",
  Inadmissible: "not acceptable",
  Unknown: "incomplete",
};

export function plainEnglish(text: string): string {
  const known = PLAIN_ENGLISH[text];
  if (known) return known;
  for (const [pattern, render] of PLAIN_ENGLISH_PATTERNS) {
    const match = text.match(pattern);
    if (match) return render(match);
  }
  return coreError(text, "en") ?? text;
}

/** Falls back to the original English, isolated left-to-right, when no Arabic exists. */
export function translateBackendText(text: string): string {
  const known = EXACT[text];
  if (known) return known;
  for (const [pattern, render] of PATTERNS) {
    const match = text.match(pattern);
    if (match) return render(match);
  }
  const error = coreError(text, "ar");
  if (error) return error;
  return /[A-Za-z]/.test(text) && !/[\u0600-\u06FF]/.test(text) ? `\u2066${text}\u2069` : text;
}
