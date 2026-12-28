/**
 * The words with which a thesis reports a result. A word that is not here and is no name of a saved result may be a
 * variable that the app does not know, so a number beside it is not taken as checked. Words that are often a variable
 * themselves, such as "trust", "support" or "performance", are left out on purpose. Words for people and places may
 * describe the sample, but may also tell groups or variables apart, so they have a list of their own (`isDividing`).
 */

const list = (words: string) => new Set(words.split(/\s+/).filter(Boolean));

const WHOLE = list(`
  a an the this that these those it its they them their he she his her we our us i you your who whom whose which what each every both all any some no none not nor neither either one ones two three four five six seven eight nine ten
  is are was were be been being am has have had having do does did done can could may might must shall should will would let
  and or but if then than so as because since while whereas although though however therefore thus hence also too only just even still yet again already very much more most less least many few several other others another same such own
  of in on at by for from to into onto with without within between among amongst across over under above below through throughout during before after about around against toward towards per via up down out off near beyond upon apart along
  here there where when whether how why once now today first second third fourth fifth sixth seventh eighth ninth tenth last next further whole entire total overall general main major minor alone together rather quite almost nearly fully partly partially largely mostly mainly clearly directly indirectly slightly highly strongly weakly moderately positively negatively respectively simply finally lastly additionally moreover furthermore similarly likewise accordingly consequently surprisingly interestingly notably importantly
  strong weak moderate medium large small high low higher lower highest lowest larger smaller greater greatest stronger weaker strongest weakest big bigger biggest little enough sufficient clear unclear good better best poor worse worst equal unequal similar alike different direct indirect positive negative inverse linear simple multiple single double new old usual ordinary common typical real actual true false right wrong exact likely unlikely possible apparent present absent known unknown remaining rest
  people person persons individual individuals participant participants respondent respondents member members class classes year years month months week weeks day days
  mean means average averages median mode sd se ci df n m r t f p b d v h u z w sig alpha beta kappa omega cronbach pearson spearman kendall welch fisher levene tukey scheffe scheffé bonferroni holm games howell dunn cohen eta squared square squares adjusted anova ancova manova ols pls sem cfa efa htmt ave cr vif spss smartpls amos excel jasp
  data dataset set answer answers item items question questions questionnaire survey scale scales score scores point points level levels unit units value values number numbers figure figures table tables row column amount size sizes rate rates ratio percent percentage share part parts portion proportion count counts frequency range interval intervals confidence limit limits bound bounds degree degrees freedom error errors standard deviation deviations variance variances variation variability residual residuals constant intercept slope slopes coefficient coefficients estimate estimates parameter weight weights loading loadings path paths route routes
  study studies research thesis paper chapter section heading aim objective purpose hypothesis hypotheses null alternative test tests tested testing analysis analyses model models method procedure step steps block blocks stage phase result results finding findings outcome outcomes evidence conclusion interpretation theory literature sample samples population group groups category categories pair pairs case cases variable variables factor factors predictor predictors dependent independent mediator mediators moderator moderators mediating moderating mediation moderation covariate covariates construct constructs dimension dimensions domain subscale term terms
  effect effects impact influence role relation relations relationship relationships association associations correlation correlations link links connection difference differences change changes gap gaps increase decrease gain rise fall drop interaction interactions prediction significance importance strength direction magnitude reliability consistency validity normality homogeneity
  time times place places way ways order side line kind type form fact respect regard contrast comparison view words word example instance note hand addition
  due post hoc hsd sds non grow grows grew grown tied closely uncertain tiny located fairly ahead fell fallen far away like
  drives beat beats beaten lacked lay lies pattern patterns excludes exclude lose loses lost turn turns turned moved moves placed
  accept accepts accepted supports supported lead leads led leading depend depends depended agree agrees agreed controls controlled controlling express expressed rises risen raise raises raised
  determination reliable reliably valid consistent high-order overall-model whereby namely approximately roughly exactly merely barely considerably substantially markedly noticeably marginally modestly statistically practically theoretically empirically jointly independently separately individually simultaneously
  previous following current former latter above-mentioned aforementioned said mentioned noted seen given shown listed stated discussed detailed tabulated
  group-level first-year
  interviewed surveyed sampled answered completed participated selected randomly drawn collected gathered entered added removed excluded included retained kept
  contrary expectation expectations largest smallest rated coded held
  matter matters mattered chance rose extra inside itself themselves nothing reason reasons important close round rows random allow allows allowing partial scored scoring yes reached reach giving gives give gave take takes taken taking make makes made making put puts keep keeps hold holds holding go goes going went gone come comes came get gets got see sees saw look looks looked say says tell tells told read reads use used using uses tend tends tended need needs
  earlier file files missing left end ends spread everyone likelihood maximum correction corrections corrected text zero cannot divided named half halves percentile percentiles chi chosen
  choose bootstrap bootstrapped counted percentages minus beside nobody normal curve shares repeated fixed start lists mixed reml fit fits fitted cell cells cfi tli rmsea srmr kmo icc
  equation equations modelling modeling paired unpaired separate root add adds sum sums weighted unweighted often outside behind empty sets descriptive inferential
  quartile quartiles tie ties middle logistic odds rotation kaiser conditional wide narrow intraclass absolute permutation sphericity continuity hierarchical multilevel latent covariance
  acceptable unacceptable adequate inadequate satisfactory excellent questionable final initial guideline guidelines threshold thresholds cutoff cut-off benchmark convention conventional recommended recommendation multicollinearity concern problem issue holder holders affects affected affecting
  mislead misleading treat treats treated preferred alike gap gaps loading starting stricter longer adding linked linking unlike belong belongs belonged refer refers stand stands stood apply applies versus vs
  completely turning straight description hardly trend trends moment option options separation quadratic fleiss agreement jump jumps jumped log
  prove proves proved proven everything everyone nothing certain certainly
  noteworthy noting holding aside times double twice thrice triple single-item comparable substantial modest negligible trivial sizeable sizable noticeable marked pronounced meaningful means
  pillai wilks hotelling lawley roy johansen harman collinearity multivariate mancova trace
  satterthwaite greenhouse geisser huynh feldt friedman kruskal wallis mann whitney wilcoxon shapiro wilk kolmogorov smirnov sobel poisson
`);
/** The start of words with many forms. A start that a variable can share, such as "lead" in "leadership", stands above as whole words instead. */
const STARTS =
  /^(?:account|analy[sz]|appear|assess|associat|assum|based|becam|becom|calculat|carr(?:y|ied)|caus|compar|comput|conclud|conduct|confirm|consist|contribut|correlat|correspond|decreas|demonstrat|describ|determin|differ|display|emerg|establish|estimat|examin|exceed|exert|exhibit|exist|expect|explain|explor|follow|found|find|hypothes|illustrat|includ|increas|indicat|influenc|interpret|investigat|measur|mediat|moderat|negativ|observ|obtain|occur|positiv|predict|present|prov(?:e|ed|es|en)$|rank|record|reduc|reflect|regress|reject|relat|remain|report|reveal|show|signific|statistic|suggest|summar|vari|verif|yield|insignific|nonsignific|unrelat|uncorrelat|approximat|averag|standardi[sz]|unstandardi[sz]|multivaria|bivaria|univaria|parametr|nonparametr|homosced|heterosced|robust|adjust)/;

const WHOLE_AR = list(`
  في من علي الي عن مع بين عند لدي حتي منذ خلال ضمن حول نحو ضد عبر فوق تحت امام بعد قبل اثناء دون بدون سوي غير الا ان انه انها انهم بان بانه لان لانه حيث اذ اذا لو لولا كي حين حينما عندما كلما بينما لكن لكنه لكنها اما او ام ثم بل كما كذلك ايضا فقط قد لقد سوف هل ما ماذا لا لم لن ليس ليست ليسوا
  هذا هذه ذلك تلك هؤلاء اولئك الذي التي الذين اللذين اللتين اللاتي هو هي هم هما نحن كل كلا كلتا كلها كله جميع جميعها كافه بعض بعضها اي ايه احد احدي واحد واحده اثنان اثنين اثنتين ثلاثه اربعه خمسه سته سبعه ثمانيه تسعه عشره ذات ذو ذي نفس نفسه نفسها ذاته ذاتها مثل مثلا
  كان كانت كانوا يكون تكون يكونون يكن تكن يكونوا اصبح اصبحت صار ظل مازال هناك هنا الان وهو وهي فهو فهي به بها بهم له لها لهم فيه فيها منه منها منهم عنه عنها عليه عليها اليه اليها معه معها بينهما بينهم بينها عنده عندها لدينا لديهم وفق وفقا تبعا طبقا نظرا بسبب نتيجه بناء عدم وجود وجوده وجودها
  اول اولي ثان ثاني ثانيه ثالث ثالثه رابع رابعه خامس خامسه سادس سادسه سابع سابعه ثامن ثامنه تاسع تاسعه عاشر عاشره اخير اخيرا اخر اخري اخرين باقي بقيه سائر عام عامه عموما خاص خاصه اجمالي اجمالا كلي وحده وحدها معا سويا تقريبا تماما جدا نسبيا جزئيا كليا مباشر مباشره
  قوي قويه ضعيف ضعيفه كبير كبيره صغير صغيره عالي عاليه مرتفع مرتفعه منخفض منخفضه متوسط متوسطه معتدل اعلي اقل اكثر اكبر اصغر اقوي اضعف ادني اقصي افضل اسوا كاف كافيه كافي واضح واضحه بسيط بسيطه متعدد متعدده مختلف مختلفه متساو متساويا متشابه جديد جديده قديم معروف معتاد عادي حقيقي فعلي ممكن محتمل صحيح صحيحه ايجابي ايجابيا ايجابيه سلبي سلبيا سلبيه موجب موجبه سالب سالبه طردي طرديا طرديه عكسي عكسيا عكسيه خطي خطيه جوهري جوهريا جوهريه
  شخص اشخاص فرد افراد ناس مشارك مشاركين مشاركون مستجيب مستجيبين مبحوث مبحوثين سنه سنوات سنوي اعوام شهر اشهر اسبوع يوم ايام
  متوسطات حسابي وسيط منوال انحراف انحرافات معياري معياريه خطا اخطاء تباين تباينات قيمه قيم معامل معاملات نسبه نسب مئويه المائه المئه درجه درجات حريه مستوي مستويات حد حدود فتره فترات ثابت ميل مقدار مقادير حجم عدد اعداد تكرار تكرارات وزن اوزان رتب رتبه وحدات نقطه نقاط مسار مسارات تشبع تشبعات بوتستراب الفا بيتا كرونباخ بيرسون سبيرمان كندال ولش ليفين توكي شيفيه بونفيروني هولم كوهين ايتا اوميغا كابا مربع كاي ف ت ر ب م ع ن د
  دراسه دراسات بحث رساله فصل مبحث قسم هدف غرض فرض فرضيه فرضيات فروض صفري صفريه بديل بديله اختبار اختبارات تحليل تحليلات نموذج نماذج طريقه اسلوب خطوه خطوات مرحله نتائج دليل ادله استنتاج عينه عينات مجتمع مجموعه مجموعات مجموعتين مجموعتان فئه فئات زوج ازواج حاله حالات متغير متغيرات متغيرين متغيران عامل عوامل مستقل مستقله تابع تابعه ابعاد محور محاور مقياس مقاييس قياس قياسات قياسين فقره فقرات بند بنود عباره عبارات سؤال اسئله استبانه استبيان اجابه اجابات بيانات جدول شكل رقم ارقام قائمه برنامج
  انحدار انحدارا اثر اثار تاثير تاثيرا تاثيرات دور علاقه علاقات علاقتان ارتباط ارتباطا ارتباطات ارتباطيه صله فرق فرقا فروق فروقا اختلاف اختلافا اختلافات تغير تغيرا تفاعل زياده نقص نقصان ارتفاع انخفاض تحسن قوه اتجاه دلاله داله دالا دال معنويه معنوي احصائيا احصائيه احصائي احصاء احتماليه احتمال اهميه ثبات صدق اتساق داخلي تجانس اعتداليه وساطه توسط تعديل تنبؤ تنبؤيه تنبؤا تفسير صالح لصالح
  بلغ بلغت يبلغ تبلغ دل دلت يدل تدل تم يتم زاد زادت يزيد تزيد يزيدان قل قلت يقل تقل اكد اكدت يؤكد تؤكد ثبت ثبتت يثبت تثبت حسب حسبت حقق حققت دعمت قبلت نقبل تقبل رفضت نرفض ترفض قبول رفض عد يعد تعد يمكن وجد وجدت يوجد توجد نجد وصل وصلت يصل تصل سجل سجلت حصل حصلت جري اجري اجريت طبق طبقت يعني تعني يعكس تعكس يعود تعود يرجع ترجع يميل تميل يميلان يتجه تتجه يتفق تتفق مدعوم مدعومه يقابلها يقابله يبدو نري شمل شملت ضم ضمت يقع تقع يضرب تضرب
  تحديد محدد تعزي يعزي عزو سابق سابقه تالي تاليه حالي حاليه مذكور مذكوره موضح موضحه مبين مبينه وارد وارده ادناه اعلاه يلاحظ نلاحظ جدير فيما يتعلق متعلق متعلقه خصوص حسبما مرتبه مراتب محسوب محسوبه جدولي جدوليه معنويا مقبول مقبوله مناسب مناسبه جيد جيده ممتاز صادق صادقه متسق متسقه معني معناه مفاد وجه صوره صفه تقديرات تقدير استجابه استجابات اراء نظر محل قيد ميداني ميدانيه تطبيقي تطبيقيه
  ثانوي ثانويه ابتدائي ابتدائيه اعدادي اعداديه اعضاء عضو هيئه تدريس
  تنص ينص ترد يرد تفاصيل مشترك معروض خارج سبب اسباب توافق توافقا بعيدا مره مرات دقيق تثبيت مرجعي مرجعيه داخل صف صفوف عشوائي عشوائيا مهم مهمه مما كاملا اساسي زائد غالب بقدر قدر
  اثرت اثرا مؤثر مؤثره زمن وقت مكان جانب شان ضوء صدد خلاف مقارنه بالمقارنه مقابل اضافه حساب مثال نعم توالي ترتيب ياتي جاء جاءت بمقدار
  ملف جداول تدعم يدعم مستبعد معتمد يعطي تعطي تصحيح بدايه نهايه تتم ناقص تحسب يحسب شيء شيئا صفر متوقع متوقعه مجموع صدفه اعاده مقسوم مقسوما مقسومه تفترض يفترض افتراض افتراضات تشمل يشمل معاينه
  تشتت شائع حدين اجاب اجابوا عمود اعمده جمعت مدي ارجحيه يعرض تعرض ارشادي ارشاديه توزيع طبيعي طبيعيا يستند تستند عظمي عشوائيه مقارنات يجب موجود موجوده بنائيه معادله معادلات عده جذر تربيعي نصف
  نصفيه مئين مئينات جزئي جزئيه مرتبطه مترابطه مراعاه تراعي ثنائي ثنائيه صيغه بدلا مصفوفه لوجستي متكرره مختلط هرمي فريدمان كروسكال والاس مان ويتني ويلكوكسون شابيرو ويلك كولموجوروف سميرنوف
  بيلاي ويلكس هوتلنج روي جوهانسن هارمان مانوفا
  بواسون كرويه بواقي وصفي وصفيه استدلالي
  ايجابا سلبا رغم معظم تلتها تلاها تلته سواء ظلت ظل يكاد تكاد متنبئ متنبئا متنبئات ثلاث ضابط ضابطا ادخال يعدل تعدل يغير فاق فاقت يفوق تفوق
  اسهام اسهاما اسهامات تخص يخص قليلا كثيرا بقليل بكثير فاقرا كوصف فيكفي مقابله يجد يضيف مبني مبنيه بدونها يصعب صعب تختلف يختلفون مختلفتان ياخذ مستقيم خط وصف يصف تماما فجاه لحظه تقيس يذكر انواع نوعين حقيقيه موزونه تربيعيه
  منبئ منبئه منبئات احادي احاديه ثنائيه قريب قريبه يليها يليه تليها تليه متعارف مقبول موصي حمله حملت اضيفت ادخلت اجمالا باختصار بعباره بمعني ملحوظ ملحوظه طفيف طفيفه ضئيل ضئيله محدود محدوده نهائي نهائيه اولي مضاعف ضعف اضعاف
`);
const STARTS_AR = /^[وفل]?(?:س?[ياتن])?(?:رتبط|ترابط|تعلق|ختلف|تباين|ظهر|تضح|تبين|شير|شار|ساوي|تساوي|فسر|تنبا|تنبؤ|ؤثر|تاثر|سهم|ساهم|زداد|رتفع|نخفض|كشف|وضح|اوضح|ستخدم|ختبر|تراوح|توصل|تحقق|توقع|لاحظ|ستنتج|توسط|تغير|عتمد|ضاف|ضيف|قارن|عتبر|ستطيع|حتفظ|حتاج)/;

/** Words that are also the names of answers and of groups, so that they are taken for such a name only between quotes. */
const LOOSE = list(`
  first second third fourth fifth sixth low middle high medium yes no other others none one two three four before after start end new old group score total level model result test time value mean number item question
  اول اولي ثاني ثانيه ثالث ثالثه رابع رابعه خامس خامسه سادس منخفض متوسط مرتفع عالي نعم لا اخري غير قبل بعد جديد قديم مجموعه درجه مجموع كلي مستوي نموذج نتيجه اختبار زمن وقت قيمه رقم سؤال فقره
`);

/** Kinds of people and of places. "Teachers and managers did not differ" compares groups that the saved result may not have, and "customer satisfaction" is not "job satisfaction". */
const DIVIDING = list(`
  resident residents inhabitants student students pupil pupils teacher teachers employee employees worker workers staff patient patients nurse nurses doctor doctors customer customers user users visitor visitors adult adults child children undergraduate undergraduates graduate graduates learner learners professionals citizen citizens client clients consumer consumers manager managers leader leaders supervisor supervisors colleague colleagues parent parents family families household households
  school schools university universities college colleges company companies hospital hospitals organisation organisations organization organizations institution institutions firm firms bank banks sector sectors public private government governmental department departments faculty faculties city cities country countries region regions district urban rural
  طالب طالبه طلاب طلبه طالبات تلاميذ تلميذ معلم معلمه معلمين معلمات معلمون مدرس مدرسين موظف موظفين موظفون موظفات عاملين عاملون عميل عملاء مريض مرضي ممرض ممرضين زائر زوار مديرين مديري مدير مشرفين مشرف اسر اسره اسري اسريه اباء امهات مواطنين مستهلكين مستهلك زملاء
  مدرسه مدارس جامعه جامعات كليه كليات شركه شركات مستشفي مستشفيات مؤسسه مؤسسات مؤسسي منظمه منظمات بنك بنوك قطاع حكومي حكوميه اهلي اهليه حكومه وزاره محافظه محافظات مدينه مدن ريف ريفي حضري منطقه مناطق دوله دول
`);
/** What may stand between "between" and the names of groups, or instead of them: "between the two groups". */
const OF_GROUPS = list(`
  the a two three four five both all these those them each either any one another group groups category categories mean means average averages score scores variable variables factor factors construct constructs scale scales dimension dimensions axis axes column columns result results value values number numbers model models of in on for and or their its same different other most many several remaining rest data measurement measurements measure measures time times study studies answers people
  بيانات قياس قياسين قياسات مره مرات دراسات اجابات اشخاص مجموعه مجموعات مجموعتين فئه فئات فئتين معا جميعا اجابه متوسط متوسطات متوسطين متوسطي درجه درجات متغير متغيرات متغيرين بعد ابعاد محور محاور محورين عامل عوامل نتيجه نتائج قيمه قيم نموذج نماذج هذا هذه هذين هاتين كل جميع اي بعض كلا كلتا اثنين ثلاث ثلاثه اربع اربعه باقي بقيه سائر معظم افراد عينه من في و او
`);
const COMPARED = /(?<!\p{L})(?:between|among|across|بين)\s[^.,،;؛:()=<>]{1,80}?(?=\s(?:as|was|were|is|are|when|if)\s|\s?[.,،;؛:()=<>]|$)|(?<!\p{L})(?:before and after|after than before|قبل وبعد|بعد وقبل)(?!\p{L})/gu;
/** Where a sentence compares groups, and by which words: "between new and old members". */
export const comparedIn = (text: string) => [...text.matchAll(COMPARED)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
export const isOfGroups = (word: string) => word.length === 1 || /^(?:between|among|across|بين)/.test(word) || formsOf(word).some((w) => OF_GROUPS.has(w));
export const isDividing = (word: string) => formsOf(word).some((w) => DIVIDING.has(w));

/** Ordinary words that name a column when groups are told apart "by" them: "it differed by study year". */
const GROUPING = list("year years class classes grade سنه عام صف مرحله وظيفه قسم");
const isGrouping = (word: string) => formsOf(word).some((w) => GROUPING.has(w));
const BY = /(?<!\p{L})(?:by|according to|depending on|تبعا|وفقا|حسب|باختلاف|تعزي(?: الي)?)\s(?:(?:the|their|متغير|لمتغير)\s)?(?:\p{L}+\s)?$/u;
/** Whether a word names what the groups are told apart by, after what stands before it. */
export const isGroupedBy = (before: string, word: string) => isGrouping(word) && BY.test(before);

/** Words that say nothing about which column is meant. */
const FILLERS = list("the a an of and or in to for with on by mean average score scores total scale متوسط متوسطات درجه درجات محور مجموع كلي كليه مقياس بعد في من علي الي عن مع و");
export const isFiller = (word: string) => FILLERS.has(word);
/** Words that stand with a name and only say what it is a name of: "the control group", "students of arts", "those with a master". */
const KINDS = list("those people person persons participant participants respondent respondents subject subjects holder holders level degree degrees certificate certificates sample samples respectively اشخاص مشاركين مشاركون مستجيبين حمله حاملي ذوي اصحاب سنه مستوي");
export const isKind = (word: string) => KINDS.has(word) || isFiller(word) || isOfGroups(word) || isDividing(word);
/** One name for the words that thesis and file use for the same groups. */
const SAME: Record<string, string> = {
  women: "female", woman: "female", females: "female", girls: "female", girl: "female", men: "male", man: "male", males: "male", boys: "male", boy: "male", sex: "gender",
  اناث: "انثي", نساء: "انثي", بنات: "انثي", طالبات: "انثي", ذكور: "ذكر", رجال: "ذكر", بنين: "ذكر", جنس: "نوع",
};
const alias = (word: string) => SAME[word] ?? word;

/** What is left of a word without its ending, when that is long enough to know it again. */
const ENDINGS = /(?<=\p{L}{3})['’]s$|(?<=\p{L}{4})(?:es|s)$|(?<=[\u0600-\u06ff]{3})(?:هما|هم|ها|نا|ات|ين|ون|ان|يه|ه|ا|ي)$/u;
/** The forms that a word can have: with and without the letters that Arabic joins to it, and without its ending. */
export function formsOf(word: string): string[] {
  const starts = [word];
  const add = (w: string) => w.length > 1 && !starts.includes(w) && starts.push(w);
  for (const letters of [/^[وف]/, /^(?:لل|[بلك])/, /^ال/]) for (const w of [...starts]) if (letters.test(w)) add(w.replace(letters, ""));
  return [...new Set(starts.flatMap((w) => [w, w.replace(ENDINGS, ""), w.replace(/ت(?:ه|ها|هم|هما|نا)$/, "ه")]).map(alias))].filter((w) => w.length > 1 || w === word);
}

/** "Committed" and "satisfied" say that somebody has much of what "commitment" and "satisfaction" name. */
const ABOUT = /(?:ment|ation|action|ion|ance|ence|t?ed|d|ied|ating|ing)$/;
export function isFormOf(word: string, name: string): boolean {
  const stem = name.replace(ABOUT, "");
  return stem.length >= 5 && stem !== name && word !== name && /^(?:t?ed|d|ied|ating|ing)$/.test(word.startsWith(stem) ? word.slice(stem.length) : "");
}

/** The letter that alone tells a name from others: "Vitamin C" and "Vitamin D", "Group A" and "Group B". */
export function markOf(tokens: string[]): string {
  const last = tokens[tokens.length - 1] ?? "";
  return /^\p{L}$/u.test(last) && tokens.slice(0, -1).some((w) => w.length > 1 && !FILLERS.has(w.replace(/^ال/, ""))) ? last : "";
}
/** The words of a name that count, each in its forms. */
export function wordsOfName(tokens: string[]): string[][] {
  const bare = tokens.map((w) => alias(w.replace(/^ال(?=\p{L}{3})/u, "")));
  const mark = markOf(tokens);
  const own = bare.filter((w, i) => (mark && i === bare.length - 1) || ((w.length > 1 || /\p{N}/u.test(w)) && !FILLERS.has(w)));
  return (own.length > 0 ? own : bare).map(formsOfPart);
}
export const formsOfPart = (word: string) => [...new Set([word, alias(word.replace(ENDINGS, ""))])];
/** A letter inside a name or in front of it, with the word that it stands with: "Vitamin C intake", "Hepatitis B knowledge", "T cells", "attitude to e-learning". */
export function lettersIn(name: string, tokens: string[]): { at: number; anchor: number; letter: string }[] {
  const end = markOf(tokens) ? tokens.length - 1 : tokens.length;
  const counts = (w: string | undefined) => w !== undefined && w.length > 1 && !FILLERS.has(w);
  return tokens.slice(0, end).flatMap((letter, at) => {
    if (!/^\p{L}$/u.test(letter) || letter === "و") return [];
    const isTied = new RegExp(`(?<!\\p{L})${letter}-${tokens[at + 1]}`, "u").test(name);
    const anchor = !isTied && counts(tokens[at - 1]) ? at - 1 : counts(tokens[at + 1]) ? at + 1 : -1;
    return anchor < 0 ? [] : [{ at, anchor, letter }];
  });
}
export const isLoose = (words: string[][]) => words.every((forms) => forms.some((w) => w.length === 1 || LOOSE.has(w) || FILLERS.has(w) || /^\d+$/.test(w)));
/** With these words before it, a name is what its statement is about: "The effect of workload was …", and not "Next to workload the effect was …". */
const LEADING = list(`
  the a an for as and or but yet so while whereas however also only both neither nor not similarly likewise finally first second secondly third thirdly then next in contrast of there is are was were no that
  effect effects impact influence role contribution coefficient coefficients slope relation relations relationship relationships correlation correlations association associations link between mean means average averages score scores total overall
  predictor predictors variable factor strongest best strong weak moderate positive negative significant direct higher high low lower clear small large medium
  و اما بينما فقد لقد كان كانت يكون لم لا لن ليس ليست هناك وجود توجد يوجد وجد وجدت ان كذلك ايضا كما في المقابل بين حيث تبين اتضح ل هو هي
  علاقه علاقات ارتباط اثر اثرا تاثير تاثيرا دور معامل معاملات قيمه متوسط متوسطات حسابي بيتا انحدار درجات درجه داله دال احصائيه احصائيا دلاله ذو ذات ذي موجب موجبه سالب سالبه ايجابي ايجابيه قوي قويه ضعيف ضعيفه اقوي متغيرات متغير
  اثرت يؤثر تؤثر بلغ بلغت حقق حققت ارتبط ارتبطت يرتبط ترتبط اسهم اسهمت يسهم تسهم ساهم ساهمت يساهم تساهم تنبا تنبات يتنبا تتنبا فسر فسرت يفسر تفسر جاء جاءت
`);
const TO_THE_NEXT = /\b(?:followed by|(?:correlated|associated) with|related to)\b/g;
export const isLeading = (before: string) => [...before.replace(TO_THE_NEXT, " ").matchAll(/[\p{L}\p{N}]+/gu)].every(([word]) => /^(?:h?\d+[a-z]?|\p{L})$/u.test(word) || formsOf(word).some((w) => LEADING.has(w)));

/** What makes another name of a known one: "role commitment", "commitment to change", "الالتزام المعياري", "عدم الالتزام". */
const BEFORE_A_NAME = /^(?:role|value|group|class|individual|personal|[وفبل]?عدم)$/;
const AFTER_A_NAME = /^(?: to change\b| to (?:the )?(?:group|time|role)\b| (?:ال(?:معياري|قيمي|زمني|جماعي|فردي|شخصي|لفظي|داخلي|خارجي|عام)ه?|بال(?:قيم|وقت|زمن|تغيير|تغير|مواعيد|معايير))(?!\p{L}))/u;
export const isLonger = (before: string | undefined, after: string) => (before !== undefined && BEFORE_A_NAME.test(before)) || AFTER_A_NAME.test(after);

/** Words that only look like those of a report: "relatedness" is no relation, and "نفسي" no form of "نفس". */
const LOOKS_SO = /^(?:relational|relatedness|variety|accountability|appearance|existential|reflective|rejection|followership|[وف]?(?:لل|[بلك])?(?:ال)?(?:نفسي|زوجي|ذاتي)(?:ه|ا)?)$/;
export const isReportWord = (word: string) => {
  if (LOOKS_SO.test(word)) return false;
  const forms = formsOf(word);
  return forms.some((w) => WHOLE.has(w) || WHOLE_AR.has(w) || DIVIDING.has(w) || STARTS.test(w)) || (/[\u0600-\u06ff]/.test(word) && forms.some((w) => STARTS_AR.test(w)));
};

/** Said of the numbers themselves although a word of it could be a variable: "فترة الثقة" is no trust. */
export const PHRASES = /°\s?[cf](?!\p{L})|(?:فتره|فترات|مستوي|حدود|درجه|بدرجه|حد) (?:ال)?ثقه|معامل (?:ال)?ثبات|(?:ال)?قوه (?:ال)?احصائيه|statistical power|(?:ال)?(?:اثر|اثران|اثرين|تاثير|تاثيران|تاثيرين|اثار|تاثيرات) (?:ال)?رئيس\p{L}*|بعد ضبط|\bmain drivers?\b|\b(?:is|are) concerned\b|\bthe picture\b|\bas well(?: as)?\b|goodness of fit|model fit|\bstructural (?:equation|model|path|relation|regression|part|weight|coefficient)\p{L}*|\bprincipal (?:component|ax[ei]s|factor)\p{L}*|\brejection of (?:the )?(?:null|hypothes\p{L}*|h\d)|مقارن(?:ه|ات) (?:ال)?زوجيه|ارتباط (?:ال)?ذاتي|internal consistency|(?<=(?:علاقه|علاقات|درجه|قيمه|اثار|تاثيرات) )(?:ال)?كليه|(?<=عند )جمع|\bin (?:plain|simple|other) words\b|\b(?:simply put|put simply|worth (?:noting|mentioning))\b|\bin support of\b|\bsupport(?= (?:for )?(?:(?:the|this|our|these|both|all) )?(?:\p{L}+ )?(?:hypothes|h\d|idea|view|claim|theory|model|finding|assumption))|\bcontrol variables?\b|\bto control for\b|(?<=\b(?:not|to|can|could|may|might|will|would|do|does|did|also|\p{L}{2,}ly) )affect\b/gu;
