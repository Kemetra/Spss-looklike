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

A result that was made before the answer is marked, and every page that shows results and every file that is handed over read it by the answer at
once (`readToday.ts`). After "pairs" the chapter decides nothing from an older test either. The same holds once two people
have been put in one row, whatever the answer was, because that says that their separate rows were pairs. After "places" an older result is no evidence about a column that a whole place shares.
Its numbers stay, and so does the saved result. Three results only a new calculation can judge:

- One group of the file, such as the managers alone. It gets a warning after "pairs", and it still counts.
- A result that uses the column of the pairs or places itself. It stays as it was, with its mark.
- A result of the first versions, which kept no request with it. It stays as it was.

When a saved analysis is repeated on another file, the app says which answer it took for that file.

**A guess is never an answer.** The app looks for a sign. With a column that tells the rows of a unit apart, such as manager and
deputy, five full units are enough. In larger files some may lack their second person. Without such a column it looks for a code whose
units stand equally often in the file, from 2 to 10 rows each, in at least ten units and nine rows of ten. The app then
says "if they are pairs" and asks. Only a person's answer changes what a result is worth.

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
| The analysis only describes, such as averages or the reliability of a scale | It goes on. For pairs and times a line says that the numbers count rows. For places a line warns about the intervals, where they can be set; a p-value beside a description, as in a test of normality, gets no line |
| Each place holds one person only | "People inside places" is refused, because it cannot be calculated |

For pairs and times the app offers what suits them: both people in one row (step 3 of the preparation) and then
**The same people more than once**, or **People inside places**. When only one person of each pair is analysed, nothing goes
together and nothing is said.

A column counts as one value for a whole place only when it differs inside the places far less often than chance would
make it differ. Without this rule a rare answer, which most places do not have at all, looks like a property of the place.
What changed from one time to the next in the same people still counts, because it compares nobody with another place.
It does not where the measure itself is the same for the whole place, such as the budget of a school.

A withheld result stays out of the decision on a hypothesis, the count of findings, the drawing of the claim, the
slides, the comparison with earlier studies and the check of the written thesis. Where its numbers are quoted, as in
an answer to a comment or to the committee, the sentence says that they are no evidence. No number changes, so the calculation
rules (`ENGINE`) keep their number.

## The second question: did chance decide the groups?

Once the rows are answered, the same place asks: "Did chance decide who came into which group?" The person says yes or no, and after a
yes names up to four columns that hold the groups, or says that no column does. It is a question of its own, because a random
assignment says nothing about how the rows go together, and the other way round.

- It is kept inside the same answer, as `preparation.design.chance`. Nothing in the file is taken for a sign of it, and nobody has to answer it.
- It changes no number and no warning about the rows, and it makes no result out of date. The engine keeps it and does nothing with it.
- It decides which sentences may speak of an effect, in the check of the written thesis and in the viva room
  ([what follows](2026-12-28-claims-wider-than-the-study.md#asking-instead-of-reading)). The method chapter says it in a sentence.
- When the file changes, the named columns go along. When all of them are gone, the question is open again and the answer about the rows stays.
  The other way round it does not hold: when the column of the pairs or places is gone, both answers are asked again, because the second stands inside the first.
- When several measurements are put together, both answers go along where every file has the column of the pairs or places. After "the same people several times" the rows are others, so both are asked again.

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

How many columns an analysis takes, and its forms, came into the same list later
([both counts](2026-12-28-plan-more-and-say-what-is-missing.md)). Which kinds of columns suit still stands in the pages and in the engine.

## What was tested

- `design_tests.rs`: a made-up study of 60 branches with a manager and a deputy each goes through every analysis that takes rows
  for independent, and each one says so. The same file with the answer "every row is another person" says nothing. A rare
  answer is not taken for a property of the place, and a code with two rows each is a sign also without a column of roles.
- `studyDesign.test.ts`, `decisions.test.ts`, `limitsStay.test.ts`: the decision, the chapter, the slides, the summary, the
  questions of the committee, the answers to comments and the comparison with earlier studies.
- `rows_told.json`: what the engine says of each of the 54 analyses for ten answers. `design_tests.rs` holds the engine to it, and
  `readToday.test.ts` holds the reading of older results to it. The same file has the cases above for older results.
- `repeat.test.ts`: what is said when an analysis is repeated on a file that was collected in another way.
- `e2e/study_design.py`: the whole journey in the app, in both languages. Its last step answers the question about chance with yes and with no, and
  reads what the check of a made-up thesis and the viva room say then.
- The question about chance: `design_tests.rs` (kept, and no number changes), `readToday.test.ts`, `wideClaims.test.ts`,
  `viva.test.ts`, `repeat.test.ts`, and a thesis that the version before it saved (`2026-12-28-before-chance`).

## Not built

- Corrections of the usual tests for places (cluster-robust errors). **People inside places** is the analysis for that.
- Two answers at once, such as pairs inside places.
- A sign for pairs without a column of roles, of which many lack their second person. The question can be answered at any time.
- The question in **Before you collect**: the plan of a study asks for pairs only by itself.
