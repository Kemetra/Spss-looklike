import { causeMapText } from "../i18n/causeMap";
import type { CauseMapRecord, DataAnalysisResult, DiagramNode, ReportFigure, ResultTable } from "../types/dataAnalysis";
import { rolesOf } from "./causeMap";

type Locale = "ar" | "en";
interface Words {
  num: (key: string, v: number | null) => string;
  pText: (p: number) => string;
}

const MAX_LISTED = 5;
const WEAK_R = 0.1;

const tableOf = (result: DataAnalysisResult, id: string) => result.tables.find((t) => t.id === id);
const cell = (t: ResultTable | undefined, row: number, col: string): number | null => {
  const c = t?.columns.findIndex((x) => x.key === col) ?? -1;
  return c < 0 ? null : (t?.rows[row]?.cells[c] ?? null);
};

/** The answer of a cause map in sentences: the effect, what could overturn it, and where the data disagree. */
export function mapParagraphs(result: DataAnalysisResult, map: CauseMapRecord, locale: Locale, { num, pText }: Words): string[] {
  const ar = locale === "ar";
  const out: string[] = [];
  const say = (en: string, arabic: string) => out.push(ar ? arabic : en);
  const list = (names: string[]) => names.map((n) => (ar ? `«${n}»` : `“${n}”`)).join(ar ? "، " : ", ");
  const names = (places: number[]) => list(places.map((i) => map.nodes[i].name));
  const [x, y] = [map.nodes[map.focal].name, map.nodes[map.outcome].name];

  const effects = tableOf(result, "map_effect");
  const last = (effects?.rows.length ?? 1) - 1;
  const [b, low, high, p] = ["b", "ci_low", "ci_high", "p"].map((c) => cell(effects, last, c));
  if (b === null || low === null || high === null || p === null) return out;
  const clear = low > 0 || high < 0;
  const interval = `${num("b", low)} ${ar ? "إلى" : "to"} ${num("b", high)}`;
  const held = map.held.length > 0 ? (ar ? ` بعد تثبيت ${names(map.held)}` : `, holding ${names(map.held)} constant`) : "";
  const complete = map.lacking.length === 0;
  const size = num("b", Math.abs(b));
  const [group] = result.notes.filter((n) => n.code === "two_groups").map((n) => n.detail.names[0]);
  const [other] = result.notes.filter((n) => n.code === "reference_group").map((n) => n.detail.names[0]);
  const ifRight = complete ? (ar ? "إذا كانت خريطتك صحيحة، ف" : "If your map is right, ") : "";

  if (!clear) {
    say(
      `There is no sufficient evidence that “${x}” affects “${y}”${held} (${pText(p)}). This does not prove that it has no effect: the 95% interval runs from ${interval}.`,
      `لا توجد أدلة كافية على أن «${x}» يؤثر في «${y}»${held} (${pText(p)}). وهذا لا يثبت عدم التأثير: فترة الثقة 95% من ${interval}.`,
    );
  } else if (group && other) {
    say(
      `${ifRight}“${y}” is ${size} ${b > 0 ? "higher" : "lower"} on average for “${group}” than for “${other}”${held} (95% interval ${interval}, ${pText(p)}).`,
      `${ifRight}متوسط «${y}» ${b > 0 ? "أعلى" : "أقل"} بمقدار ${size} عند «${group}» منه عند «${other}»${held} (فترة الثقة 95% من ${interval}\u200f، ${pText(p)}).`,
    );
  } else {
    say(
      `${ifRight}${ifRight ? "each" : "Each"} point more of “${x}” ${b > 0 ? "raises" : "lowers"} “${y}” by ${size} on average${held} (95% interval ${interval}, ${pText(p)}).`,
      `${ifRight}كل درجة زيادة في «${x}» ${b > 0 ? "تزيد" : "تقلل"} «${y}» بمقدار ${size} في المتوسط${held} (فترة الثقة 95% من ${interval}\u200f، ${pText(p)}).`,
    );
  }
  if (last > 0) {
    const alone = num("b", cell(effects, 0, "b"));
    say(`Without holding anything constant, the number would have been ${alone} instead of ${num("b", b)}.`, `دون تثبيت شيء كان الرقم سيكون ${alone} بدلًا من ${num("b", b)}.`);
  }
  if (!complete) {
    say(
      `This number is not complete, because ${names(map.lacking)} affects both sides and is not in your file.`,
      `هذا الرقم غير مكتمل، لأن ${names(map.lacking)} يؤثر في الناحيتين وليس في ملفك.`,
    );
  }

  if (clear) {
    const [gone, unclear] = ["to_gone", "to_unclear"].map((c) => `${num(c, cell(tableOf(result, "overturn"), 0, c))}%`);
    say(
      `What could overturn it: a missing cause that explains ${gone} of what is left of both “${x}” and “${y}” would remove this result, and ${unclear} would be enough to make it unclear.`,
      `ما الذي قد يقلب النتيجة: سبب ناقص يفسر ${gone} مما تبقى من «${x}» ومن «${y}» معًا يلغي هذه النتيجة، و${unclear} تكفي لجعلها غير واضحة.`,
    );
    const limits = tableOf(result, "hidden_limit");
    const [nearest] = (limits?.rows ?? [])
      .map((r, i) => ({ name: r.label.names[0] ?? "", unclear: cell(limits, i, "times_unclear"), gone: cell(limits, i, "times_gone") }))
      .flatMap((r) => (r.unclear === null ? [] : [{ ...r, unclear: r.unclear }]))
      .sort((r, s) => r.unclear - s.unclear);
    if (nearest) {
      const [some, all] = [num("times_unclear", nearest.unclear), num("times_gone", nearest.gone)];
      // Close to the point where a cause explains everything, both happen at the same strength.
      const same = some === all;
      say(
        `Compared with “${nearest.name}”, that cause must be ${some} times as strong to ${same ? "remove the result" : `make the result unclear${all && `, and ${all} times to remove it`}`}.`,
        `بالمقارنة مع «${nearest.name}»: يجب أن تكون قوة السبب الناقص ${some} مرة من قوته ${same ? "لتختفي النتيجة" : `لتصبح النتيجة غير واضحة${all && `، و${all} مرة لتختفي`}`}.`,
      );
    }
  }

  const checks = tableOf(result, "map_checks");
  const tested = checks?.rows.length ?? 0;
  const against = (checks?.rows ?? []).map((r, i) => ({ names: r.label.names, r: cell(checks, i, "r") ?? 0, p: cell(checks, i, "p_holm") ?? 1 })).filter((c) => c.p < 0.05);
  for (const c of against.slice(0, MAX_LISTED)) {
    const [one, two, ...given] = c.names;
    const weak = Math.abs(c.r) < WEAK_R;
    say(
      `Your map says that “${one}” and “${two}” are unrelated${given.length > 0 ? ` once ${list(given)} is held constant` : ""}, but in the data they are related (r = ${num("r", c.r)}, ${pText(c.p)})${weak ? ", although very weakly" : ""}. An arrow or a shared cause may be missing.`,
      `خريطتك تقول إنه لا علاقة بين «${one}» و«${two}»${given.length > 0 ? ` بعد تثبيت ${list(given)}` : ""}، لكن في البيانات علاقة${weak ? " ضعيفة جدًا" : ""} بينهما (\u200er = ${num("r", c.r)}\u200e، ${pText(c.p)}). ربما ينقص سهم أو سبب مشترك.`,
    );
  }
  if (against.length > MAX_LISTED) say("The other disagreements are in the table.", "وباقي الاختلافات في الجدول.");
  if (tested > 0 && against.length === 0) {
    say(
      `The data do not contradict the map in what could be tested (pairs without an arrow: ${tested}). Another map may fit just as well.`,
      `البيانات لا تعارض الخريطة فيما أمكن اختباره (أزواج لا سهم بينها: ${tested}). وقد تناسبها خريطة أخرى بنفس القدر.`,
    );
  }
  const [untested] = result.notes.filter((n) => n.code === "checks_left_out").map((n) => n.detail.key);
  if (untested) {
    say(
      `Pairs that your map calls unrelated but that could not be checked: ${untested}. Too few people have all the answers that this needs, or one column says the same as the others.`,
      `أزواج تقول خريطتك إنه لا علاقة بينها وتعذر فحصها، وعددها ${untested}: إما أن من أجابوا عن كل ما يحتاجه الفحص قليلون جدًا، أو أن عمودًا يكرر ما تقوله الأعمدة الأخرى.`,
    );
  } else if (tested === 0) say("The data cannot test this map, because it leaves no pair of columns that could be checked.", "لا تستطيع البيانات اختبار هذه الخريطة، لأنه لا يوجد فيها زوج أعمدة يمكن فحصه.");
  out.push(causeMapText[locale].assumption);
  return out;
}

/** The map as it was when the result was calculated, with the answer on its arrow if that arrow is the only way. */
export function mapFigure(result: DataAnalysisResult, map: CauseMapRecord, locale: Locale, format: (key: string, v: number | null) => string): ReportFigure {
  const m = causeMapText[locale];
  const ids = map.nodes.map((_, i) => String(i));
  const arrows = map.arrows.map(([from, to]) => ({ from: ids[from], to: ids[to] }));
  const [x, y] = [ids[map.focal], ids[map.outcome]];
  const graph = { nodes: ids, arrows, hidden: ids.filter((_, i) => map.nodes[i].hidden) };
  const roles = rolesOf(graph, x, y, { hold: map.held.map((i) => ids[i]), lacking: map.lacking.map((i) => ids[i]) });
  const direct = ids.every((id) => roles[id] !== "between");
  const effects = tableOf(result, "map_effect");
  const answer = format("b", cell(effects, (effects?.rows.length ?? 1) - 1, "b"));
  return {
    type: "map",
    caption: direct
      ? { en: "Your map. The number is the answer above.", ar: "خريطتك. الرقم هو الإجابة المذكورة أعلاه." }[locale]
      : { en: "Your map. The answer above adds up all ways from the cause to the result.", ar: "خريطتك. الإجابة أعلاه تجمع كل الطرق من السبب إلى النتيجة." }[locale],
    nodes: map.nodes.map((n, i): DiagramNode => {
      const end = i === map.focal ? m.focalNote : i === map.outcome ? m.outcomeNote : "";
      const note = end || (n.hidden ? m.hiddenNote : m.notes[roles[ids[i]]]);
      return {
        id: ids[i], label: n.name, note: note || undefined, x: n.x, y: n.y, dashed: n.hidden,
        tone: end ? "strong" : roles[ids[i]] === "hold" ? "accent" : roles[ids[i]] === "lacking" ? "warn" : "plain",
      };
    }),
    arrows: arrows.map((a) => (direct && a.from === x && a.to === y ? { ...a, text: answer } : a)),
  };
}
