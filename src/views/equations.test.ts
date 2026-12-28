import { describe, expect, it } from "vitest";
import { equationsIn, isNumber, sameDf } from "./equations";
import { spelled } from "./thesisSentences";

const read = (text: string) => equationsIn(spelled(text));
const brief = (text: string) => read(text).map((e) => `${e.statistic}${e.df.length > 0 ? `(${e.df.join(",")})` : ""}${e.bound ?? "="}${e.value}`);

describe("the statistics in a sentence", () => {
  it.each([
    ["r(118) = .505, p < .001", ["r(118)=0.505", "p<0.001"]],
    ["F(2, 76.77) = 6.96, partial η² = 0.11, ΔR² = 0.04", ["f(2,76.77)=6.96", "eta=0.11", "added=0.04"]],
    ["Trust (M = 3.43, SD = 0.86) and a standard deviation of 0.85", ["mean=3.43", "sd=0.86", "sd=0.85"]],
    ["The means were 3.43 and 3.46, respectively.", ["mean=3.43", "mean=3.46"]],
    ["The means were (3.24) and (3.32), respectively.", ["mean=3.24", "mean=3.32"]],
    ["بلغ المتوسط 3.24 و3.32 بالترتيب.", ["mean=3.24", "mean=3.32"]],
    ["The means were 3.44 (SD = 0.84) and 3.48 (SD = 0.87), respectively.", ["mean=3.44", "sd=0.84", "mean=3.48", "sd=0.87"]],
    ["The model explained 27.1% of the variance; Cronbach's alpha was .754", ["r2=0.271", "alpha=0.754"]],
    ["ر(118) = 0.505، والقيمة الاحتمالية (0.003)", ["r(118)=0.505", "p=0.003"]],
    ["بلغ المتوسط الحسابي (٣٫٤٣) بانحراف معياري (٠٫٨٦)", ["mean=3.43", "sd=0.86"]],
    ["بلغت قيمة (ت) المحسوبة 5.93، وفسر النموذج 27.1% من التباين", ["t=5.93", "r2=0.271"]],
    ["The correlation was -.067, and then –.21; r = –.08", ["r=-0.067", "r=-0.08"]],
    ["(ر = 0.067-) وكان معامل الارتباط (-0.21)", ["r=-0.067", "r=-0.21"]],
    ["ب = 0.137، الدلالة = 0.126، ومستوى المعنوية (0.003) والاحتمال = 0.021", ["b=0.137", "p=0.126", "p=0.003", "p=0.021"]],
    ["p-value: .003; Sig. (2-tailed) = .126; p value of .021", ["p=0.003", "p=0.126", "p=0.021"]],
    ["r = minus .067 (ر = 0.21 -) ر = 0.067–، ر = سالب 0.35", ["r=-0.067", "r=-0.21", "r=-0.067", "r=-0.35"]],
    ["ر = 0.453- وهي متوسطة; r = .505 – a strong one; the correlation —.232— was low", ["r=0.453", "r=0.505", "r=0.232"]],
    ["B = 0.137 (Sig. = 0.126), rs = .232, τb = .345", ["b=0.137", "p=0.126", "r=0.232", "r=0.345"]],
  ])("reads %s", (text, found) => {
    expect(brief(text)).toEqual(found);
  });
  it.each(["The tests used a level of significance of α = .05.", "دالة عند مستوى دلالة (0.05)", "Averages above 3.40 are high.", "The answers ranged from 1.25 to 4.75.", "In 2019, 45.5 people answered.", "Table 4.12 shows this.", "“Mean trust 3.43” is its name.", "The interval was 0.36-0.63 – .505 lies in it.", "كانت الروح المعنوية 0.85", "بفترة ثقة باحتمال 0.95"])("reads no statistic in: %s", (text) => {
    expect(brief(text)).toEqual([]);
  });
  it("knows where a minus may be a dash", () => {
    const dashed = (text: string) => read(text).map((e) => e.dashed);
    expect(dashed("ر = 0.067-) ر = –0.21، r = .505 - a strong one")).toEqual([true, true, true]);
    expect(dashed("r = -.067, r = .505, p < .001")).toEqual([false, false, false]);
  });
  it("compares a number as it was rounded", () => {
    const [r, p, t] = ["r = .51", "p = .001", "t(112) = 0.21"].map((x) => read(x)[0]);
    expect([0.505, 0.5149, 0.5161, -0.505].map((x) => isNumber(r, x))).toEqual([true, true, false, false]);
    // Often written for everything below it.
    expect([0.00002, 0.0012, 0.003].map((x) => isNumber(p, x))).toEqual([true, true, false]);
    // Which group is taken from which decides the sign.
    expect(isNumber(t, -0.213)).toBe(true);
    expect([sameDf(t, [111.71]), sameDf(t, [118]), sameDf(r, [118])]).toEqual([true, false, false]);
  });
});
