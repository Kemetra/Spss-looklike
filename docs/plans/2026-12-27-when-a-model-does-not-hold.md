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

- **Far from the others** means here: such a place would come up in fewer than 1 of 100 files of this size, if the values
  had the shape of a bell. It can be the place in the factors or the distance of the result from the line of the others.
  Groups, and columns of two values, have no such shape, so nobody is far out by their group.
- **Uneven errors**: Koenker's test below .01, and HC3 errors at least 1.15 times as large. If the person who weighs most
  is far from the others, it also has to be there without them, because one person is no uneven spread of everybody.
  Nothing is said when HC3 was chosen.
- **Bent relationship**: a square explains at least 5% more, with p below .01 divided by the number of tests. If the person
  at the end of the curve is far from the others, it also has to be there without them. In a model that is found by its
  likelihood that person is always left out once, and the share is that of Cox and Snell. In a mediation the total
  relationship is not judged, because its curve is that of its arrows.
- **One person who decides**: the model is found again without the three who weigh most. A warning needs two things
  together. The person is far from the others. And without them a number moves by at least one standard error of the
  others, and that matters: its test at .05 or its direction turns (`one_person_turns`), or a clear relationship changes by
  a third of its size, or the number moves by two errors (`one_person_pulls`). With HC3 these are HC3 errors, but never
  smaller than the usual ones, because HC3 errors of two or three people can come out near zero by chance.
- **One person between the model and no answer** (`one_person_holds`): leaving out one person is enough to lose a number. In
  a logistic regression, ordered answers, choices and counts, the others can be divided completely by a factor, wherever
  this person stands. The factor that is named is one without which the others do have an answer. In every model it can also
  be an amount that only one person has, or a group of two that gets a line of its own.
- **A group of one person** (`one_person_group`): the number of that group is the answer of that person. It is said of groups
  alone, and only when somebody is the only one in theirs.
- **A curve that looks like an interaction** is now looked for in a mediation with a moderator as well.

A number gets the heaviest of these warnings about one person, and only one. In a mediation the way from the first factor to
the result stands in two equations, with the mediators and without them. Both are looked at, and the arrow is named once.

A warning names the factor or the arrow. It never says which row it is, nor the group or the answer of the person, because
a result can be handed in. For a regression the page "Can it be trusted?" shows inside the app the rows that weigh most; it
does not show somebody who is alone in a group, whose weight cannot be compared.

A check can never take a result away: where one stops, the result says that this could not be looked for.

## What has no check says so

Each result says under its tables what was looked for, and that no warning is no proof. It also says what could not be
looked for in these data, for example with too few people. Analyses without one of these checks say so themselves:

- **None of the three**: comparing theories, the map of causes, missing answers, importance, relationships with something
  held (by ranks: only no bent relationship), prediction, people inside places, several results against one number,
  the relationships between axes in common-method bias, and a changed trend, which speaks of periods and not of people.
- **No uneven errors and no one person**: correlation (Pearson), agreement of two people, turning point, growth, and how far
  amounts agree between judges or between two times (ICC).
- **No bent relationship and no one person**: waiting times with factors, PLS-SEM and SEM with arrows, and two or more
  groupings or several results together when a number is held.
- **No one person**: comparisons of averages between groups, over time or with a known number, several results between
  groups, two or more groupings with no number held, the axes of a scale alone (CFA), weighted answers, groups over time,
  averages of another column between hidden groups, fairness of a scale, choice experiments.

Comparisons and correlations by ranks, and tests of shares, say nothing here, because one far value has no more weight there
than any other. Neither do the pages that describe, count, sort or find axes, although one person far out can move an
average or an alpha there too. When HC3 was chosen, uneven errors are allowed for and are not named as missing.

One exception is not said on the page: the analyses of published studies work from printed numbers. There are no people in
them to look at, and a bent relationship between two columns cannot be seen in a correlation. Those pages leave out each
study in turn instead.

The list is `NEVER` in `src/views/modelChecks.ts`. It holds every kind of analysis, so a new one does not compile before
somebody has sorted it; whoever adds a check takes it out of the list.

## How often the warnings are right

`Rscript scripts/compare_with_r/cautions.R src-tauri/resources/r_bridge` counts it with the app's own functions, 400 files
for each case, two factors of which one matters (a share of .05 is then sure to about .02, one of .50 to .05).

In files where nothing is wrong, the share with a warning, with 40 / 150 / 400 people. The first column is the larger share of
the two shapes:

| Model | Factors like a bell, or five answers | Very skewed factors (such as income) |
| --- | --- | --- |
| Regression | uneven .01 / .01 / .00, bent .01 / .00 / .00, one person .00 / .00 / .00 | uneven .01 / .00 / .01, bent .01 / .00 / .00, one person .10 / .03 / .03 |
| Mediation (three regressions) | uneven .03 / .03 / .01, bent .01 / .01 / .00, one person .01 / .00 / .00 | uneven .02 / .01 / .01, bent .00 / .00 / .00, one person .17 / .07 / .04 |
| Logistic | bent .02 / .01 / .00, one person .00 / .00 / .00 | bent .01 / .01 / .00, one person .04 / .03 / .01 |
| Ordered answers | bent .01 / .01 / .00, one person .00 / .00 / .00 | bent .01 / .01 / .00, one person .06 / .03 / .01 |
| Choices without an order | bent .01 / .02 / .00, one person .00 / .00 / .00 | bent .02 / .01 / .00, one person .03 / .04 / .01 |
| Counts | bent .00 / .01 / .00, one person .03 / .00 / .00 | bent .01 / .00 / .00, one person .15 / .09 / .03 |

With very skewed factors somebody really does stand far from all the others, so some of these warnings are true.

**Awkward data where the model is still right.** What the factors leave over can be skewed or have heavy tails (three
degrees of freedom). Then the warning of one person comes far more often in small files, because one far result really can
decide a number there:

| Model | Skewed errors: one person | Heavy tails: one person | Skewed errors with HC3: one person |
| --- | --- | --- | --- |
| Regression | .12 / .05 / .02 | .08 / .03 / .02 | .10 / .03 / .01 |
| Mediation (three regressions) | .35 / .19 / .06 | .21 / .10 / .05 | .30 / .17 / .06 |

With a factor of five groups, the smallest with 4 of 100 people (so one or two of 40), nobody is blamed for being in a small
group: one person who turns or pulls a number is found in none of the files, except with counts (.12 / .03 / .00). The
two warnings about small groups come as often as such groups do, and both are facts and no guesses:

| Model | A group of one person | One person between the model and no answer |
| --- | --- | --- |
| Regression | .37 / .02 / .00 | none in these files |
| Mediation (three regressions) | .37 / .02 / .00 | none in these files |
| Logistic | .00 / .00 / .00 | .93 / .56 / .20 |
| Ordered answers | .22 / .01 / .00 | .35 / .17 / .01 |
| Choices without an order | .00 / .00 / .00 | 1 / .83 / .31 |
| Counts | .37 / .01 / .00 | .05 / .00 / .00 |

The shares are of the files that the app calculates at all. Where a group leaves no answer it refuses the model, and that is
most of the small files here: 87 / 263 / 374 of 400 were left in the logistic model, 17 / 161 / 335 with choices.

In files with a fault, the share with its warning:

| Model | Uneven errors: 40 / 150 / 400 people | A clear curve | One person 8 standard deviations out, on the wrong side | The same, 14 out |
| --- | --- | --- | --- | --- |
| Regression | .46 / .99 / 1 | .98 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 |
| Mediation (three regressions) | .48 / .99 / 1 | .96 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 |
| Logistic |  | .39 / 1 / 1 | .35 / .85 / .00 | .36 / .94 / .12 |
| Ordered answers |  | .56 / 1 / 1 | .56 / .40 / .00 | .64 / .97 / .00 |
| Choices without an order |  | .17 / .94 / 1 | .29 / .85 / .00 | .31 / .86 / .84 |
| Counts |  | .58 / 1 / 1 | .47 / .09 / .00 | .54 / .94 / .00 |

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
- **A person is only called far against a bell shape.** That is why skewed factors and skewed errors give more warnings, up
  to a third of the files in a mediation of 40 people with skewed errors.
- The limits were chosen by counting. In regressions of 40 people one error alone would warn in 9 of 100 good files,
  and in 24 of 100 with very skewed factors (the mean of bell-shaped, heavy-tailed and skewed errors); two errors
  alone would say nothing about most files of 150 people where one person makes a logistic coefficient about 40%
  smaller. So one error counts only when it changes what a reader would take away.
- **Time**: 50,000 people and 8 factors take 0.6 seconds more in a regression, 2.5 in a logistic one, 4 with choices, 7
  with ordered answers and 8 with counts.
