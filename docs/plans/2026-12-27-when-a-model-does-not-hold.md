# Saying when a model does not hold

A regression already said when its errors were uneven or its relationship was bent. A mediation with the same fault said
nothing, and a logistic regression said nothing when one person far out changed its answer. Both cases were made again on
made-up data before anything was written, and both are tests now (`assumption_tests.rs`).

No number changes, nothing is repaired and nobody is left out. The result says what is wrong, what it means and what can be
done. The person decides.

## What is looked for

| Analysis | Uneven errors | Bent relationship | One person who decides |
| --- | --- | --- | --- |
| Regression, regression in steps, moderation, "ask" | yes | yes | yes |
| Mediation, with a moderator too | yes, by arrow | yes, by arrow | yes, by arrow |
| Logistic, ordered answers, choices, counts | no such errors | yes | yes |

- **Uneven errors**: Koenker's test below .01, and HC3 errors at least 1.15 times as large. It also has to be there without
  the person who weighs most, because one person is no uneven spread of everybody. Nothing is said when HC3 was chosen.
- **Bent relationship**: a square explains at least 5% more, with p below .01 divided by the number of tests, and it is
  there without the person at the end of the curve. In a model that is found by its likelihood, the share is that of Cox
  and Snell. In a mediation the total relationship is not judged, because its curve is that of its arrows.
- **One person**: the model is found again without the three who weigh most. A warning needs two things together. The
  person is far from the others, in the factors or in the result: such a place would come up in fewer than 1 of 100 files
  of this size. And without the person a number moves by at least one standard error of the others, and that matters: its
  test at .05 or its direction turns (`one_person_turns`), or a clear relationship changes by a third of its size, or the
  number moves by two errors (`one_person_pulls`). Somebody who is alone in a group is named too, because the number of
  that group is that person.
- **A curve that looks like an interaction** is now looked for in a mediation with a moderator as well.

A warning never says which row it is or what the person answered, because a result can be handed in. For a regression the
page "Can it be trusted?" shows the row, inside the app.

## What has no check says so

Each result says under its tables what was looked for, and that no warning is no proof. With too few people it says what
could not be looked for. These analyses have no such check yet and say it themselves: comparing theories, the map of
causes, missing answers, agreement of two people, turning point, importance, relationships with something held, waiting
times, people inside places, growth, covariance analysis and designs of two groups, PLS-SEM and SEM. The list is `NEVER`
in `src/views/modelChecks.ts`; whoever adds a check takes the analysis out of it.

## How often the warnings are right

`Rscript scripts/compare_with_r/cautions.R src-tauri/resources/r_bridge` counts it with the app's own functions, 400 files
for each case, two factors of which one matters (a share of .05 is then sure to about .02, one of .50 to .05).

In files where nothing is wrong, the share with a warning:

| Model | Factors like a bell, or five answers: 40 / 150 / 400 people | Very skewed factors (such as income): 40 / 150 / 400 |
| --- | --- | --- |
| Regression, any warning at most | .00 / .00 / .00 | uneven .01 / .00 / .00, one person .10 / .03 / .03 |
| Mediation (three regressions) | one person .01 / .00 / .00, the others below .01 | uneven .01 / .01 / .01, one person .18 / .08 / .05 |
| Logistic | bent .02 / .01 / .00, one person .00 | bent .01 / .01 / .00, one person .04 / .03 / .01 |
| Ordered answers | bent .01 / .01 / .00, one person .00 | bent .01 / .01 / .00, one person .06 / .03 / .02 |
| Choices without an order | bent .02 / .02 / .00, one person .00 | bent .02 / .01 / .00, one person .03 / .04 / .01 |
| Counts | bent .00 / .01 / .00, one person .03 / .00 / .00 | bent .01 / .00 / .00, one person .15 / .09 / .03 |

With very skewed factors somebody really does stand far from all the others, so some of these warnings are true.

In files with a fault, the share with its warning:

| Model | Uneven errors: 40 / 150 / 400 people | A clear curve | One person 8 standard deviations out, on the wrong side | The same, 14 out |
| --- | --- | --- | --- | --- |
| Regression, mediation | .30 / .99 / 1 | .94 to .97 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 |
| Logistic | | .39 / 1 / 1 | .35 / .85 / .00 | .36 / .94 / .12 |
| Ordered answers | | .56 / 1 / 1 | .56 / .40 / .00 | .64 / .97 / .00 |
| Choices without an order | | .18 / .94 / 1 | .29 / .85 / .00 | .31 / .86 / .84 |
| Counts | | .58 / 1 / 1 | .47 / .09 / .00 | .54 / .95 / .00 |

A curve also makes the errors look uneven, and whoever stands at its end weighs much, so such a file often gets two or
three warnings at once.

The app leaves out only the three who weigh most by a quick guess. On 100 files of 50 people for each model, leaving out
everybody in turn gave no warning that the app did not give.

## What they miss, and why the limits are where they are

- **One person in a model of answers or counts pulls less than in a regression**, because one answer can only be wrong by so
  much. The zeros with 400 people in the table are files where the answer stays: in the logistic model the person 8 out
  makes the coefficient 16 to 20% smaller, and the one 14 out about 30%. So where nothing is said, a clear relationship
  can still be about a third smaller because of one person.
- **With 40 people** a number and its error are both so uncertain that one person often changes neither the answer nor
  anything clear.
- **Several people who stand together** hide each other. Nobody is left out in pairs.
- **A person is only called far against a bell shape.** That is why skewed factors give more warnings.
- The limits were chosen by counting. In regressions of 40 people one error alone would warn in 9 of 100 good files,
  and in 24 of 100 with very skewed factors (the mean of bell-shaped, heavy-tailed and skewed errors); two errors
  alone would say nothing about most files of 150 people where one person makes a logistic coefficient about 40%
  smaller. So one error counts only when it changes what a reader would take away.
- **Time**: 50,000 people and 8 factors take 0.6 seconds more in a regression, 2.5 in a logistic one, 4 with choices, 7
  with ordered answers and 8 with counts.
