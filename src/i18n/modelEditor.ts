/** Texts of the model that is changed on its drawing: axes, and arrows between them. */
const en = {
  start: "Choose an axis to draw an arrow from it, or an arrow to turn it or take it away.",
  tools: "What can be done with the choice",
  drawing: "The drawing of your model. The arrow keys go from one part to the next, and Enter chooses it.",
  axis: (name: string) => `Axis “${name}”`,
  arrow: (from: string, to: string) => `Arrow from “${from}” to “${to}”`,
  arrowTo: "Arrow to...",
  aim: (from: string) => `Now choose the axis that “${from}” leads to.`,
  cancel: "Cancel",
  turn: "Turn it",
  remove: "Take it away",
  undo: "Undo",
  empty: "no items yet",
  noItems: (name: string) => `“${name}” has no items yet. The model can be calculated once it has some.`,
  toItems: "Choose its items",
  added: (from: string, to: string) => `Drawn: an arrow from “${from}” to “${to}”.`,
  turned: (from: string, to: string) => `Turned: now “${from}” leads to “${to}”.`,
  removed: (from: string, to: string) => `Taken away: the arrow from “${from}” to “${to}”.`,
  undone: "The last change was taken back.",
  no: {
    itself: "An axis cannot lead to itself. Choose another one.",
    there: (from: string, to: string) => `“${from}” leads to “${to}” already.`,
    back: (from: string, to: string) => `“${to}” leads to “${from}” already, and two axes cannot lead to each other here.`,
    orTurn: "You can turn that arrow.",
    circle: (way: string) => `This arrow would close a circle, which this method cannot calculate: ${way}.`,
  },
};
export type ModelEditorWords = typeof en;

const ar: ModelEditorWords = {
  start: "اختر محورًا لترسم سهمًا منه، أو اختر سهمًا لتعكسه أو تحذفه.",
  tools: "ما يمكن عمله بما اخترته",
  drawing: "رسم نموذجك. أسهم لوحة المفاتيح تنقلك من جزء إلى آخر، ومفتاح Enter يختاره.",
  axis: (name) => `محور «${name}»`,
  arrow: (from, to) => `سهم من «${from}» إلى «${to}»`,
  arrowTo: "سهم إلى...",
  aim: (from) => `اختر الآن المحور الذي يؤدي إليه «${from}».`,
  cancel: "إلغاء",
  turn: "اعكسه",
  remove: "احذفه",
  undo: "تراجع",
  empty: "بلا فقرات بعد",
  noItems: (name) => `«${name}» ليس له فقرات بعد، ولا يُحسب النموذج قبل اختيارها.`,
  toItems: "اختر فقراته",
  added: (from, to) => `رُسم سهم من «${from}» إلى «${to}».`,
  turned: (from, to) => `انعكس السهم: الآن «${from}» يؤدي إلى «${to}».`,
  removed: (from, to) => `حُذف السهم من «${from}» إلى «${to}».`,
  undone: "أُلغي آخر تغيير.",
  no: {
    itself: "لا يؤدي المحور إلى نفسه. اختر محورًا آخر.",
    there: (from, to) => `«${from}» يؤدي إلى «${to}» بالفعل.`,
    back: (from, to) => `«${to}» يؤدي إلى «${from}» بالفعل، ولا يؤدي محوران كل منهما إلى الآخر هنا.`,
    orTurn: "يمكنك أن تعكس ذلك السهم.",
    circle: (way) => `هذا السهم يغلق دائرة، وهذه الطريقة لا تستطيع حسابها: ${way}.`,
  },
};

export const modelEditorText = { ar, en };
