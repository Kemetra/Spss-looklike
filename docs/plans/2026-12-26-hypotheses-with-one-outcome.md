# Several hypotheses with one outcome: each alone, or all together

A stage of the [thesis map](2026-12-25-thesis-map.md), after [what stands out in the file](2026-12-26-what-stands-out-in-the-file.md).

Many theses have a list such as "A affects Y", "B affects Y", "C affects Y". There are two honest ways to test it, and they answer different questions:

- **each one alone**: how A goes with Y, whatever B and C do;
- **together in one regression**: what A adds while B and C are held constant.

When the factors go with each other, the second can say "no evidence" where the first says "supported". The map ran a regression for each hypothesis and said nothing about it, so a person whose plan has one model got other decisions than the plan meant. The chapter made it worse: it said "the other factors held constant" also for a regression with a single factor.

## On the map

Above the map stands one question for each such outcome, with both ways explained in a line each. **Nothing runs before it is answered**, because the answer can change the decisions and must not be chosen by its results. It can be changed until the approval, and the record in Output keeps it with the time.

- Where the plan itself says how, the app quotes the sentence with its heading ("Multiple linear regression tests ..."). Only sections about the method and the hypotheses are searched: earlier studies used many methods that are not the plan's own. The app quotes and does not decide.
- Where the plan says nothing, the app advises to ask the supervisor before the results are seen.
- A factor that shares items with the others stays alone, and the map says so. This is the main hypothesis beside its own dimensions: a total cannot stand in one model with its parts. The smaller axes come first, so the total is what stays out.
- Each row goes on showing its own two columns.
- A hypothesis whose analysis the person changes by hand goes its own way. One that is added later joins the others.

It is asked for regressions with one numeric outcome. A correlation has no other factors to hold constant. A hypothesis with two regressions of the same outcome is left alone.

## After the approval

- The shared analysis runs **once**. Every hypothesis has the same result behind it, and reads the line of its own factor: the numbers, the decision and the small drawing.
- The chapter has its tables and its general sentences once, at the first of these hypotheses. The others name the same tables.
- "The other factors held constant" is said only where the model has other factors. This holds for every model of the app. Two groups of one factor are one factor.

A second map with the other answer adds its analysis beside the first one, and the chapter shows both. The app does not replace one result by another without a word.

## Parts

| Part | Work |
|---|---|
| `sharedOutcome.ts` | finds the outcomes and their factors, puts the shared analysis in the rows and takes it out again, and finds the sentence of the plan |
| `useThesisMap.ts` | keeps the answer, counts it among the open questions, runs equal analyses once |
| `MapBoard.tsx` | the question |
| `MiniResult.tsx` | draws only the lines that a hypothesis is about |
| `findings.ts` | says what is held constant, and only then |

## Checks

`sharedOutcome.test.ts`, the page tests and `chapter.test.ts`. `e2e/thesis_map_together.py` walks both answers in Arabic and in English with factors that go with each other, compares B, t and the degrees of freedom of every hypothesis with a least squares regression of its own, and counts the tables in the saved Word file.

## Not covered

- Columns that are only held constant, such as age or the branch, are chosen in the form of the analysis and not here.
- The level of .05 is not corrected for the number of hypotheses.
