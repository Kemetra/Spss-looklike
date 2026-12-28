import type { About, Open, PairsState } from "../views/studyTemplate";
import { quoted } from "./mends";

type Roles = readonly [string, string];
const en = (text: string) => quoted(text, "en");
const ar = (text: string) => quoted(text, "ar");
const andEn = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Texts of the ready plan for a study of pairs. The questions go into the thesis, so they speak of the study and not to the person. */
const english = {
  title: "A ready plan for a study of pairs",
  about: "For two people in different roles who answered the same questions, such as the mother and the father of each family. Answer the questions below, and the app proposes a plan. Nothing runs before you approve it.",
  /** Why there is no plan yet. */
  state: {
    apart: "Each pair has to stand in one row first. That is step 3 of “Prepare the questionnaire”, after the axes are made.",
    nameless: "This plan needs a column that names the pair, such as the branch. You said that no column does, so the app cannot bring the two people together.",
    empty: "There is no score here that both people have, and no other column that is an amount beyond doubt. Go back to one row for each person (step 3), make the axes (step 2), and then put each pair in one row again.",
  } satisfies Record<Exclude<PairsState, "none" | "ready">, string>,
  roles: "It needs a column that says who each person is, such as manager or deputy. It is not for two people without different roles, such as twins or friends. For them, “People inside places” with the pair as the place allows for their being alike.",
  toJoin: "Put each pair in one row (step 3)",
  toStep: "Go to step 3",
  places: "This plan allows for the two people of a pair being alike. If several pairs come from one place, such as a school, they can be alike too, and this plan does not allow for that. Ask your supervisor what your study needs then.",
  measures: "What does your study look at?",
  measuresHint: "Scores and amounts that both people have. Not listed: answers to single items, and columns with few different numbers, such as the number of visits, because these could be codes. You can analyse them outside this plan.",
  total: "a total of other scores",
  aboutWhat: "What were their answers about?",
  kinds: {
    own: ["Each about themselves", "Such as the mother about her own stress, and the father about his."],
    same: ["Both about the same thing", "Such as the climate of their branch. The plan then also asks how closely they agree."],
    mixed: ["Some of each", "You tick what both answered about the same thing."],
  } satisfies Record<About, [string, string]>,
  same: "Both answered about the same thing in:",
  outcome: "Does your study want to explain one of them?",
  noOutcome: "No",
  by: "What may go with it?",
  byHint: "The plan then asks for each of the two roles whether it goes with these answers of both people.",
  open: {
    nothing: "Choose at least one thing to look at.",
    many: "This is more than one table can hold. Choose fewer.",
    overlap: "A total and a score that is part of it hold the same answers. Choose one of them.",
    about: "Say what the answers were about.",
    same: "Tick what both answered about the same thing.",
    by: "Choose what may go with it.",
  } satisfies Record<Exclude<Open, null>, string>,
  make: "Propose the plan",
  outdated: "The columns have changed since the plan was proposed, so the app took it away. Look at your answers and propose it again.",
  none: "No analysis of this plan fits these columns.",
  card: "Proposed plan: a study of pairs",
  caution: "The app made these questions from the names of your columns. It does not know what your study asks, and it cannot say whether this plan suits it. Put the questions in your own words, take out what your study does not ask, and show the plan to your supervisor before you approve it.",
  words: (n: number) => `Question ${n}, in your words`,
  wordsEmpty: "A question has no words. Write it, or take out its analysis.",
  wordsSame: "Two questions have the same words. Change one of them, or take out its analysis.",
  describes: "It describes the study, and answers no question.",
  record: "The app proposed the questions and the analyses from its ready plan for a study of pairs. A person could change them, and approved them.",
  before: "Before the questions: what describes the study.",
  ask: {
    agree: (name: string, [a, b]: Roles) => `How closely do ${en(a)} and ${en(b)} agree about ${en(name)}?`,
    differ: (name: string, [a, b]: Roles) => `Do ${en(a)} and ${en(b)} differ in ${en(name)}?`,
    related: ([a, b]: Roles, only: string | null) => (only ? `Does ${en(only)} of ${en(a)} go with ${en(only)} of ${en(b)}?` : `What goes together, for each person and between ${en(a)} and ${en(b)}?`),
    goesWith: (outcome: string, by: string[], own: string, other: string) => `Does ${en(outcome)} of ${en(own)} go with ${andEn(by.map(en))} of ${en(own)} and of ${en(other)}?`,
  },
  why: {
    sample: "It says who took part.",
    axes: "It gives the level of each axis for each of the two roles.",
    reliability: "Whether the items of an axis go together is looked at for each role by itself. They can for one of them and not for the other.",
    agree: "Both answered about the same thing, so this asks whether they say the same about it. Two people can go up and down together without saying the same.",
    differ: "The two people of a pair are not independent of each other. So their answers are compared inside each pair, and not as two separate groups. The analysis has its name from one person at two times, and it does the same for two people of one pair.",
    differSame: "It asks whether one of the two roles gives higher answers about the same thing. The answers are compared inside each pair, and not as two separate groups. The analysis has its name from one person at two times, and it does the same for two people of one pair.",
    related: "It shows what goes together for one person, and whether the answers of the two people of a pair go up and down together. That does not mean that their answers are the same. It does not show what causes what. Among many correlations, some come out by chance.",
    relatedOne: "It shows whether the answers of the two people of a pair go up and down together. That does not mean that their answers are the same.",
    goesWith: (role: string) => `This answers for ${en(role)} alone, from the answers of both people. It shows what goes together, and not what causes what. If something shows for one role and not for the other, that is no proof that the two roles differ: this plan has no test for it.`,
  },
};

const arabic: typeof english = {
  title: "خطة جاهزة لدراسة الأزواج",
  about: "لشخصين بصفتين مختلفتين أجابا عن الأسئلة نفسها، مثل الأم والأب في كل أسرة. أجب عن الأسئلة التالية، ويقترح البرنامج خطة. لا يعمل شيء قبل موافقتك.",
  state: {
    apart: "يجب أولًا أن يكون كل شخصين مرتبطين في صف واحد. وهذه هي الخطوة 3 في «جهّز الاستبيان»، بعد عمل المحاور.",
    nameless: "تحتاج هذه الخطة إلى عمود يحدد الزوج، مثل الفرع. وقد ذكرت أنه لا يوجد عمود يوضح ذلك، فلا يستطيع البرنامج أن يجمع الشخصين معًا.",
    empty: "لا توجد هنا درجة لدى الشخصين معًا، ولا عمود آخر يدل على كمية بلا شك. ارجع إلى صف لكل شخص (الخطوة 3)، واعمل المحاور (الخطوة 2)، ثم اجمع كل شخصين في صف واحد من جديد.",
  },
  roles: "تحتاج إلى عمود يبيّن صفة كل شخص، مثل مدير أو نائب. وهي لا تصلح لشخصين ليس لهما صفتان مختلفتان، مثل التوائم أو الأصدقاء. لهؤلاء استخدم «أشخاص داخل أماكن» واجعل الزوج هو المكان، فهو يراعي تشابههما.",
  toJoin: "اجمع كل شخصين في صف واحد (الخطوة 3)",
  toStep: "اذهب إلى الخطوة 3",
  places: "تراعي هذه الخطة أن الشخصين المرتبطين قد يتشابهان. وإذا جاءت عدة أزواج من مكان واحد، مثل مدرسة، فقد تتشابه هي أيضًا، وهذه الخطة لا تراعي ذلك. اسأل مشرفك عما تحتاجه دراستك في هذه الحالة.",
  measures: "ما الذي تدرسه؟",
  measuresHint: "الدرجات والكميات الموجودة لدى الشخصين معًا. ولا تظهر هنا إجابات الفقرات المفردة، ولا الأعمدة التي فيها أرقام مختلفة قليلة، مثل عدد الزيارات، لأنها قد تكون رموزًا. ويمكنك تحليلها خارج هذه الخطة.",
  total: "درجة كلية من درجات أخرى",
  aboutWhat: "عن ماذا كانت إجاباتهما؟",
  kinds: {
    own: ["كل واحد عن نفسه", "مثل الأم عن ضغوطها هي، والأب عن ضغوطه هو."],
    same: ["الاثنان عن الشيء نفسه", "مثل المناخ في فرعهما. وعندها تسأل الخطة أيضًا عن مدى اتفاقهما."],
    mixed: ["بعضها هكذا وبعضها هكذا", "وتحدد أنت ما أجاب عنه الاثنان عن الشيء نفسه."],
  },
  same: "أجاب الاثنان عن الشيء نفسه في:",
  outcome: "هل تريد دراستك أن تفسر واحدًا منها؟",
  noOutcome: "لا",
  by: "ما الذي قد يرتبط به؟",
  byHint: "وعندها تسأل الخطة، لكل صفة من الصفتين، هل يرتبط بهذه الإجابات عند الشخصين.",
  open: {
    nothing: "اختر شيئًا واحدًا على الأقل لتدرسه.",
    many: "هذا أكثر مما يتسع له جدول واحد. اختر عددًا أقل.",
    overlap: "الدرجة الكلية والدرجة الداخلة فيها لهما الإجابات نفسها. اختر واحدة منهما.",
    about: "حدد عن ماذا كانت الإجابات.",
    same: "حدد ما أجاب عنه الاثنان عن الشيء نفسه.",
    by: "اختر ما قد يرتبط به.",
  },
  make: "اقترح الخطة",
  outdated: "تغيّرت الأعمدة بعد اقتراح الخطة، لذلك أزالها البرنامج. راجع إجاباتك واقترحها من جديد.",
  none: "لا يوجد في هذه الخطة تحليل يناسب هذه الأعمدة.",
  card: "خطة مقترحة: دراسة أزواج",
  caution: "كتب البرنامج هذه الأسئلة من أسماء أعمدتك. وهو لا يعرف ما تسأل عنه دراستك، ولا يستطيع أن يقول هل تناسبها هذه الخطة. اكتب الأسئلة بكلامك، واستبعد ما لا تسأل عنه دراستك، واعرض الخطة على مشرفك قبل أن توافق عليها.",
  words: (n) => `السؤال ${n} بكلامك`,
  wordsEmpty: "يوجد سؤال بلا نص. اكتبه، أو استبعد تحليله.",
  wordsSame: "يوجد سؤالان بالنص نفسه. غيّر أحدهما، أو استبعد تحليله.",
  describes: "يصف الدراسة، ولا يجيب عن سؤال.",
  record: "اقترح البرنامج الأسئلة والتحليلات من خطته الجاهزة لدراسة الأزواج. وكان للباحث أن يغيّرها، ووافق عليها.",
  before: "قبل الأسئلة: ما يصف الدراسة.",
  ask: {
    agree: (name, [a, b]) => `ما مدى الاتفاق بين ${ar(a)} و${ar(b)} في ${ar(name)}؟`,
    differ: (name, [a, b]) => `هل يوجد فرق بين ${ar(a)} و${ar(b)} في ${ar(name)}؟`,
    related: ([a, b], only) => (only ? `هل توجد علاقة بين ${ar(only)} عند ${ar(a)} و${ar(only)} عند ${ar(b)}؟` : `ما العلاقات بين ما تدرسه الدراسة، عند كل شخص وبين ${ar(a)} و${ar(b)}؟`),
    goesWith: (outcome, by, own, other) => `هل توجد علاقة بين ${ar(outcome)} عند ${ar(own)} وبين ${by.map(ar).join(" و")} عند ${ar(own)} وعند ${ar(other)}؟`,
  },
  why: {
    sample: "يوضح من شارك في الدراسة.",
    axes: "يعطي مستوى كل محور لكل صفة من الصفتين.",
    reliability: "يُفحص اتفاق فقرات المحور معًا لكل صفة وحدها، فقد تتفق عند إحداهما ولا تتفق عند الأخرى.",
    agree: "أجاب الاثنان عن الشيء نفسه، لذلك يسأل هذا التحليل هل يقولان عنه الكلام نفسه. فقد ترتفع إجابات شخصين وتنخفض معًا من دون أن يتفقا.",
    differ: "الشخصان المرتبطان ليسا مستقلين عن بعضهما، لذلك تُقارن إجاباتهما داخل كل زوج، وليس كمجموعتين منفصلتين. واسم التحليل مأخوذ من قياس الشخص نفسه مرتين، وهو يصلح بالطريقة نفسها لشخصين مرتبطين.",
    differSame: "يسأل هل تعطي إحدى الصفتين إجابات أعلى عن الشيء نفسه. وتُقارن الإجابات داخل كل زوج، وليس كمجموعتين منفصلتين. واسم التحليل مأخوذ من قياس الشخص نفسه مرتين، وهو يصلح بالطريقة نفسها لشخصين مرتبطين.",
    related: "يوضح ما يرتبط ببعضه عند الشخص الواحد، وهل ترتفع إجابات الشخصين المرتبطين وتنخفض معًا. ولا يعني ذلك أن إجاباتهما متماثلة. ولا يوضح ما الذي يسبب الآخر. ومع كثرة معاملات الارتباط يظهر بعضها بالصدفة.",
    relatedOne: "يوضح هل ترتفع إجابات الشخصين المرتبطين وتنخفض معًا. ولا يعني ذلك أن إجاباتهما متماثلة.",
    goesWith: (role) => `يجيب هذا التحليل عن ${ar(role)} فقط، من إجابات الشخصين. وهو يوضح ما يرتبط ببعضه، ولا يوضح ما الذي يسبب الآخر. وإذا ظهر شيء عند إحدى الصفتين ولم يظهر عند الأخرى، فهذا ليس دليلًا على اختلافهما: لا يوجد في هذه الخطة اختبار لذلك.`,
  },
};

export const studyTemplateText = { en: english, ar: arabic };
