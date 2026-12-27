# How were these answers collected?

Most tests take every row of a file for another person who has nothing to do with the others. When a manager and the
deputy of the same branch are two rows, or when whole classes answered, that is not so, and the usual tests go wrong.
Until now the app noticed this only in a comparison of groups. It asked about two groups at a time and kept no answer.

## One answer, kept with the data

**Prepare the questionnaire** asks once for the whole file, and the form of an analysis asks too while the file shows a sign:

| Answer | Meaning |
| --- | --- |
| Every row is another person | Nothing goes together |
| Pairs | Two people answered about the same thing, such as a manager and a deputy of one branch |
| The same people several times | One person has several rows |
| People inside places | Students in classes, employees in companies |

The last three name the column that tells the units apart. The answer stands in the saved choices of the file, in every
result (`preparation.design`) and in the method chapter.

A result that was made before the answer is marked, and it is read by the answer at once (`readToday.ts`): after "pairs"
the chapter decides nothing from an older test either. Its numbers stay, and so does the saved result. Where only a new
calculation can tell, such as a test of one group of the file, the result stays as it was, with its mark. When a saved
analysis is repeated on another file, the app says that the other file has an answer of its own, or none.

**A guess is never an answer.** The app looks for a sign: a code whose units stand equally often in the file, from 2 to 10
rows each, in at least ten units and nine rows of ten. A column of roles, such as manager and deputy, makes the sign
clearer but is not needed. The app then says "if they are pairs" and asks. Only a person's answer changes what a result is worth.

## What follows from the answer

| The answer and the analysis | What the app does |
| --- | --- |
| Every row is another person | No warning, also where the file shows a sign |
| Nobody said it, and the file shows a sign | A warning. The result counts |
| Pairs or times, and the analysis takes rows for independent | It says so before the analysis runs. The result is shown, but its first sentence says that it is no evidence, and no hypothesis is decided by it |
| The same, but fewer than one row in twenty goes together | A warning. The result counts |
| Places, and the analysis takes rows for independent | A warning. The result counts |
| Places, and a column that has one value for everybody in a place, such as the type of the school | The result is no evidence about that column |
| The analysis allows for the design | It goes on |
| The analysis only describes, such as averages or the reliability of a scale | It goes on, with a line: the numbers count rows, and intervals and p-values look surer than they are |
| Each place holds one person only | "People inside places" is refused, because it cannot be calculated |

For pairs and times the app offers what suits them: both people in one row (step 3 of the preparation) and then
**The same people more than once**, or **People inside places**. When only one person of each pair is analysed, nothing goes
together and nothing is said.

A column counts as one value for a whole place only when it differs inside the places far less often than chance would
make it differ. Without this rule a rare answer, which most places do not have at all, looks like a property of the place.

A withheld result stays out of the decision on a hypothesis, the count of findings, the drawing of the claim, the
slides, the comparison with earlier studies and the check of the written thesis. Where its numbers are quoted, as in
an answer to a comment or to the committee, the sentence says that they are no evidence. No number changes, so the calculation
rules (`ENGINE`) keep their number.

## Why pairs are withheld and places only warned about

`scripts/design_trials.R` makes 4,000 files for each row. **Nothing is there**, so a sound test finds something in 5% of them.
"Alike" is the share of the differences that lies between the units.

| Units and people | Alike | Correlation | Two groups inside each unit | Two groups of whole units |
| --- | --- | --- | --- | --- |
| 60 pairs | .30 | 6.5% | 2.2% | |
| 60 pairs | .50 | 7.9% | 0.4% | |
| 60 pairs | .70 | 10.6% | 0.1% | |
| 12 places of 15 | .05 | 5.9% | 4.7% | 14.6% |
| 12 places of 15 | .10 | 6.4% | 3.9% | 20.5% |
| 12 places of 15 | .20 | 10.4% | 2.6% | 31.8% |
| 12 places of 15 | .30 | 17.9% | 1.9% | 39.5% |

When the two people of a pair really differ (by .35 of a standard deviation), a test that takes them for independent
finds it in 46% to 48% of the files. With both in one row it is 61%, 76% and 94%.

So a comparison of whole places is wrong at any resemblance, and it is withheld.

The usual test is also wrong for pairs, in both directions: too many findings in a correlation, and too few in a comparison
inside the pairs. There the better analysis is always at hand, because the file already names the pairs, and it finds real
differences more often (the numbers above). That is why the app does not let the usual test decide.

For what differs inside the places the error depends on how alike the people are, and that can be close to nothing. The
app cannot know it beforehand, and the better analysis needs enough places. So it warns and names the
analysis that allows for places. With 12 places and a strong resemblance (.30) even a correlation is wrong in 18% of
the files, which is why the warning stays in the results chapter.

## One register of what each analysis takes

`src-tauri/resources/analyses/needs.json` has one entry for each of the analyses: what a row is for it (`apart`,
`shared`, `counted`, ...), whether its intervals can have another level, and which analysis suits pairs or places
instead. The engine (`design.rs`) and the pages (`studyDesign.ts`) read the same file. The form, the plan of the
assistant and the results take their rules from it. A new analysis without an entry stops the tests.

| Rule | Places that held it before | Now |
| --- | --- | --- |
| Analyses whose intervals are always 95% | 2 (a list in Rust, a list in TypeScript) | 1 |
| Analyses that take rows for independent | 1 list of seven in Rust, and none for the others, the form or the assistant | 1 for all, read by four |

The other rules (kinds of columns, how many columns) still stand in `analysisChoices.ts`, `chooser.ts` and in Rust.

## What was tested

- `design_tests.rs`: a made-up study of 60 branches with a manager and a deputy each goes through every analysis that takes rows
  for independent, and each one says so. The same file with the answer "every row is another person" says nothing. A rare
  answer is not taken for a property of the place, and a code with two rows each is a sign also without a column of roles.
- `studyDesign.test.ts`, `decisions.test.ts`, `limitsStay.test.ts`: the decision, the chapter, the slides, the summary, the
  questions of the committee, the answers to comments and the comparison with earlier studies.
- `readToday.test.ts`: results from before the answer, for each answer, and the cases where they stay as they were.
- `repeat.test.ts`: what is said when an analysis is repeated on a file that was collected in another way.
- `e2e/study_design.py`: the whole journey in the app, in both languages.

## Not built

- Corrections of the usual tests for places (cluster-robust errors). **People inside places** is the analysis for that.
- Two answers at once, such as pairs inside places.
- A sign for pairs of which many lack their second person: below nine rows of ten the app does not ask by itself. The question can
  be answered at any time.
- The question in **Before you collect**: the plan of a study asks for pairs only by itself.
