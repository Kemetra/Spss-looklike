import type { Offer, SheetConflict } from "../views/sheetDesign";

/** Texts of the offer to take from the sheet for the answers what it said of the people. */
const quoted = (all: string[]) => all.map((x) => `“${x}”`).join(", ");
const en = {
  title: "The sheet for the answers of this study already says it",
  says: {
    pairs: (name) => `People answer in pairs, by “${name}”.`,
    places: (name) => `People belong to places, by “${name}”.`,
    apart: (name) => `Each person has one code, “${name}”, and the sheet names no pairs and no places.`,
  } as Record<Offer["rows"], (name: string) => string>,
  role: (name: string, [first, second]: [string, string]) => `“${name}” tells who of the two answered: first “${first}”, then “${second}”.`,
  take: {
    pairs: "Yes, some rows are pairs",
    places: "Yes, the people come from places",
    apart: "Yes, every row is another person",
  } as Record<Offer["rows"], string>,
  confirm: "Nothing is taken over before you press. If it was different, answer below.",
  two: "The answer for a file can hold one of the two. Choose it here, and name the other among the limits of your study.",
  otherwise: "The sheet for the answers of this study says something else:",
  conflict: (c: SheetConflict): string => {
    switch (c.code) {
      case "gone":
        return `The sheet has a column “${c.name}” ${{ pair: "for the pair", place: "for the place", role: "for who of the two answered" }[c.holds]}, and this file has none with that name.`;
      case "alone":
        return `The sheet says that people go together by “${c.name}”, but no two rows of this file have the same one.`;
      case "one":
        return `The sheet says that people go together by “${c.name}”, but this file has only one answer there, or none.`;
      case "more":
        return `A pair has two people, but “${c.name}” has ${c.rows} rows for ${c.codes} pairs. Some pairs have more than two rows.`;
      case "roles":
        return `In “${c.name}” the sheet knows ${quoted(c.said)}, and this file has ${c.found.length > 0 ? quoted(c.found) : "other answers"}. So the app does not choose the two people for you in step 3.`;
      case "repeated":
        return `The sheet gives each person one code, but in “${c.name}” one code stands in several rows. Say below what these rows are.`;
      case "sign":
        return `The sheet names no pairs and no places, but several rows of this file have the same “${c.name}”. Say below what these rows are.`;
    }
  },
  join: (first: string, second: string) => `The two people are filled in from the sheet for the answers: first “${first}”, then “${second}”. Look at them before you go on.`,
  coverage: "The sheet for the answers of this study already says how people answer:",
  coverageTake: "Use what the sheet says",
  coverageOther: (names: string[]) => `The sheet for the answers names another column than you chose here: ${quoted(names)}.`,
  coveragePeople: (name: string, said: string[], found: string[], chosen: boolean) =>
    chosen
      ? `In “${name}” the sheet for the answers knows ${quoted(said)}, and you wrote ${quoted(found)}.`
      : `In “${name}” the sheet for the answers knows ${quoted(said)}, and this file has ${quoted(found)}. So the app does not fill in the two people for you.`,
};

const quotedAr = (all: string[]) => all.map((x) => `«${x}»`).join("، ");
const ar: typeof en = {
  title: "ورقة الإجابات لهذه الدراسة فيها الإجابة",
  says: {
    pairs: (name) => `الناس يجيبون أزواجًا، حسب «${name}».`,
    places: (name) => `الناس من أماكن، حسب «${name}».`,
    apart: (name) => `لكل شخص كود واحد في «${name}»، وليس في الورقة أزواج ولا أماكن.`,
  },
  role: (name, [first, second]) => `«${name}» يبين من الذي أجاب: الأول «${first}» والثاني «${second}».`,
  take: { pairs: "نعم، بعض الصفوف أزواج", places: "نعم، الأشخاص من أماكن", apart: "نعم، كل صف لشخص مختلف" },
  confirm: "لا يأخذ البرنامج شيئًا قبل أن تضغط. وإن كان الأمر مختلفًا فأجب في الأسفل.",
  two: "إجابة الملف تتسع لواحد منهما فقط. اختره هنا، واذكر الآخر ضمن حدود دراستك.",
  otherwise: "ورقة الإجابات لهذه الدراسة تقول شيئًا آخر:",
  conflict: (c) => {
    switch (c.code) {
      case "gone":
        return `في الورقة عمود «${c.name}» ${{ pair: "للزوج", place: "للمكان", role: "لمن أجاب من الاثنين" }[c.holds]}، ولا يوجد في هذا الملف عمود بهذا الاسم.`;
      case "alone":
        return `تقول الورقة إن الناس مرتبطون حسب «${c.name}»، لكن لا يوجد في هذا الملف صفان لهما القيمة نفسها فيه.`;
      case "one":
        return `تقول الورقة إن الناس مرتبطون حسب «${c.name}»، لكن ليس في هذا الملف هناك إلا إجابة واحدة، أو لا شيء.`;
      case "more":
        return `الزوج شخصان، لكن عدد الصفوف في «${c.name}» هو ${c.rows} وعدد الأزواج ${c.codes}. فلبعض الأزواج أكثر من صفين.`;
      case "roles":
        return `في «${c.name}» تعرف الورقة ${quotedAr(c.said)}، وفي هذا الملف ${c.found.length > 0 ? quotedAr(c.found) : "إجابات أخرى"}. لذلك لن يختار البرنامج الشخصين بدلًا منك في الخطوة 3.`;
      case "repeated":
        return `تعطي الورقة لكل شخص كودًا واحدًا، لكن في «${c.name}» كودًا متكررًا في عدة صفوف. حدد في الأسفل ما هذه الصفوف.`;
      case "sign":
        return `ليس في الورقة أزواج ولا أماكن، لكن عدة صفوف في هذا الملف لها نفس «${c.name}». حدد في الأسفل ما هذه الصفوف.`;
    }
  },
  join: (first, second) => `الشخصان مأخوذان من ورقة الإجابات: الأول «${first}» والثاني «${second}». راجعهما قبل أن تكمل.`,
  coverage: "ورقة الإجابات لهذه الدراسة تبين كيف يجيب الناس:",
  coverageTake: "استخدم ما في الورقة",
  coverageOther: (names) => `في ورقة الإجابات عمود غير الذي اخترته هنا: ${quotedAr(names)}.`,
  coveragePeople: (name, said, found, chosen) =>
    chosen
      ? `في «${name}» تعرف ورقة الإجابات ${quotedAr(said)}، وأنت كتبت ${quotedAr(found)}.`
      : `في «${name}» تعرف ورقة الإجابات ${quotedAr(said)}، وفي هذا الملف ${quotedAr(found)}. لذلك لن يكتب البرنامج الشخصين بدلًا منك.`,
};

export const sheetDesignText = { en, ar };
