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
| Correlation of two columns | yes, by pair | yes, by pair | Pearson: yes, by pair |

- **Far from the others** means here: such a place would come up in fewer than 1 of 100 files of this size, if the values
  had the shape of a bell. It can be the place in the factors or the distance of the result from the line of the others.
  Groups, and columns of two values, have no such shape, so nobody is far out by their group.
- **Uneven errors**: Koenker's test below .01, and HC3 errors at least 1.15 times as large. If the person who weighs most
  is far from the others, it also has to be there without them, because one person is no uneven spread of everybody.
  Nothing is said when HC3 was chosen.
- **Bent relationship**: a square explains at least 5% more, with p below .01 divided by the number of tests. Where the
  errors are amounts, both the usual test and the one with HC3 errors have to say so: uneven errors alone looked like a
  curve in 9 of 100 files, and now in 1 or 2. If the person at the end of the curve is far from the others, it also has to
  be there without them. In a model that is found by its likelihood that person is always left out once, and the share is
  that of Cox and Snell. In a mediation the total relationship is not judged, because its curve is that of its arrows.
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

### Comparisons, correlations, places and the end of a scale

Trials with difficult data showed results that are sure too often without a word. These are looked for since:

- **A small group that is spread more widely** (`uneven_by_group`), in comparisons of averages and of ranks. One spread for
  all groups is then too small for the small one. Said when Welch's error is at least 1.15 times the usual one and the
  spreads around the medians differ at .05 (Brown and Forsythe). The page says that Welch's test allows for it, and that the
  interval of the size of the difference and the test on ranks do not.
- **A small group of answers that lean to one side** (`leaning_small_group`), such as income with 10 people against 150.
  So few people rarely include one of the far answers, and Welch's test, the best one otherwise, then finds too much. Said
  when the difference of two averages of these sizes leans by more than .3, reckoned from how far the answers lean in all
  groups together, and still does without the person farthest out. With groups of one size it cancels out.
- **An uneven spread in a correlation** (`uneven_pair`): the rule of the uneven errors above, each column taken once for the
  result, and only where it matters: with the larger error p is no longer below .05, or the error is half as large again.
  Two answers that go together near the end of a scale are always a little uneven, and a table holds many pairs. Without
  this second part nearly every other pair of satisfaction items was named. A curve is said first, and then alone.
- **People left out of one pair** (`pair_left_out`): with more than two columns, when more than a fifth of the people have
  no answer to one of the two. With two columns the number of people who were left out is always given.
- **A factor that matters differently in each place** (`changes_by_place`), for people inside places. The model gives every
  place the same line. Said when lines of their own fit better (p below .01 divided by the number of factors, by the
  answers and by their ranks) and errors that take each place as one piece are at least 1.15 times as large. Only factors
  of one number that differ inside places are looked at, not the groups of a category.
- **An interaction at the end of a scale** (`end_of_scale`), in a moderation and in a mediation with a moderator: the
  interaction is clear, it is no mere curve, at least a quarter of the people have the highest or the lowest value of the
  result, and in the model of ordered answers it is gone (p of .05 or more). That model asks only which result is higher,
  so neither the end of a scale nor uneven steps can make an interaction in it.

### The axes of PLS-SEM

PLS-SEM chooses how much each item counts so that the axes go together well. Where nothing is there, it finds the chance
that is. And its axes keep the errors of the items. So trials found arrows that are not there too often, and true arrows
too small. Four things are looked for since the repair of [the sign of an axis](2026-12-25-pls-sem.md#the-sign-of-an-axis-in-the-samples-2026-12-28-engine-11):

- **An arrow that rests on the weights** (`arrow_from_weights`). The model is worked out once more with plain averages, in
  which every item of an axis counts the same. An arrow that PLS-SEM calls clear, and whose p is .05 or more there, may be
  only chance. The errors of the averages are HC3 errors, because the samples of PLS-SEM allow for an uneven spread too.
- **An arrow whose size is not dependable** (`arrow_size_unsure`). The reliability (alpha) of the two axes says how much of
  an arrow the errors of the items leave. It is said of a clear arrow of which less than .70 is left, the usual guide for one
  axis, and not beside the first warning. The arrow of a single cause then comes out about 30% or more too small in a large
  sample. Beside other causes of the same result the arrow of a weaker one often comes out too large instead, and can be
  significant although nothing is there, because the errors of one cause leave a part of its work to the others. With few
  people it can be off either way. A first form of this warning reckoned from the file which of these it was, and was often
  wrong, so the page says them all.
  Under every model with arrows one more line says that these errors stay in the axes.
- **An item that does not go along with the others** (`item_against`), although its loading runs along the axis. It has that
  loading only because it goes along with the other axes. The samples then do not agree which way the axis runs, and the
  errors of its arrows can be far too large. The smaller part of the items is named, and between two equal parts the one
  with the smaller loadings: one odd item can lead a whole axis.
- **A loading against the axis that does not come from the wording** (`loading_unclear`). An item with a loading against the
  rest was always called "worded in reverse". Where its answers go along with the others, this was wrong. Either the item
  hardly belongs to the axis, or another item leads the axis, or the axis hardly leads anywhere, so that its weights are
  chance. The page says all three and asks nobody to reverse the item. Where an item is named, and not a part of an axis made
  of axes, it also names the analysis that helps to tell them apart. `negative_loading` stays for items whose answers go
  against the others as well.

**The fit of a covariance model** has no new check, but its page said too little. It now says that the exact test finds a
difference too often in small samples, and not only that it finds small ones in large samples, and that with very few
people the measures of fit blame right models too. Beside a good fit it says
that these measures often stay good when an arrow is missing or an item belongs to another axis as well. And where the
bias-corrected interval can be chosen, it says that this one gives more false alarms for an indirect relationship. The
counts are in [the trials](2026-12-27-difficult-data.md#what-each-failure-becomes).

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
  held (by ranks: only no bent relationship), prediction, people inside places (except what is said above), several results against one number,
  the relationships between axes in common-method bias, and a changed trend, which speaks of periods and not of people.
- **No uneven errors and no one person**: agreement of two people, turning point, growth, and how far
  amounts agree between judges or between two times (ICC).
- **No bent relationship and no one person**: waiting times with factors, PLS-SEM and SEM with arrows, and two or more
  groupings or several results together when a number is held.
- **An axis that its items make up** (formative) in PLS-SEM: nobody looks at its weights. A plain average is no measure for
  it, because its items need not agree. PLS-SEM chooses these weights most freely, and the more items there are, the more
  often an arrow that is not there is clear (see the table below). The page says so.
- **Interactions and indirect relationships** in PLS-SEM are not looked at for the weights of the items.
- **Ordered answers in a model of axes** (WLSMV) say one thing more: that nobody looked whether the opinions behind the
  answers have the shape of a bell, which that way takes for granted.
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

**One person in a correlation (Pearson).** Neither column is the result, and there is no slope to look at, so the rule of the
models is put into words about r itself, from 6 people on. The person is far from the others, in one of the columns or from
the line of one on the other, and without them r moves by an error on Fisher's scale at least. Then:

- `one_person_turns`: the answer that the table shows is another one without them. That is the p of the table: to one side
  where that was asked for, and with several pairs Holm's, for which the whole table is calculated again.
- `one_person_pulls`: r is another one by .10 at least, and by a third of its size or by two errors.
- `one_person_holds`: all the others gave one answer in one of the columns.

The note names the two columns and never the person. In 700 made-up files, with everybody left out in turn, all 470 notes
of the first kind were true of the shown answer, and r moved by .10 or more in all 532 of the second kind.

The share of 1,000 files with each, with 40 / 100 / 300 people:

| Columns | One person turns the answer | One person pulls r |
| --- | --- | --- |
| Nothing between them | .001 / .000 / .000 | .001 / .000 / .000 |
| A line between them | .001 / .000 / .000 | .003 / .000 / .000 |
| Two items with five answers, or two means of four items | .000 / .000 / .000 | .000 / .000 / .000 |
| Two skewed scores, such as satisfaction | .027 / .001 / .000 | .028 / .001 / .000 |
| Nothing between two columns like income | .066 / .037 / .032 | .095 / .123 / .012 |
| A line between two columns like income | .185 / .038 / .000 | .145 / .203 / .140 |
| Nothing, spread unevenly (named as such too) | .078 / .077 / .032 | .153 / .138 / .001 |
| A curve (named as such too) | .138 / .184 / .097 | .173 / .269 / .016 |
| Nothing, but one person stands 5 standard deviations out in both | .783 / .559 / .255 | .216 / .441 / .000 |
| Nothing, but one person stands 8 out in both | .979 / .975 / .904 | .021 / .025 / .096 |
| A line, and one person stands 8 out against it | 1 / 1 / .004 | .000 / .000 / .996 |
| Ten pairs of five columns, nothing between them: any of them | .002 / .001 / .000 | .031 / .001 / .000 |
| Ten pairs of five columns like income, nothing between them: any of them | .240 / .179 / .122 | .742 / .739 / .190 |

Where one person stands 5 or 8 out in both, p is below .05 in .784 / .557 / .251 and 1 / .998 / .900 of the files, although
nothing is there: the first note comes about as often as the false answer does. Between columns like income the notes are
common, because the few with the most income carry much of such a coefficient. Ranks (Spearman and Kendall) give a far
value no more weight than any other, so nobody is looked for there. On a perfect line nobody is named.

Two things are not said. In about 2 of 100 pairs where somebody far out turns the shown answer, r moves by less than one
error, and nobody is named. And with several pairs somebody can turn the answer of a pair in which they are ordinary, because
Holm's p depends on the other pairs too.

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
| Regression | .46 / .99 / 1 | .94 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 |
| Mediation (three regressions) | .48 / .99 / 1 | .88 / 1 / 1 | 1 / 1 / 1 | 1 / 1 / 1 |
| Logistic |  | .39 / 1 / 1 | .35 / .85 / .00 | .36 / .94 / .12 |
| Ordered answers |  | .56 / 1 / 1 | .56 / .40 / .00 | .64 / .97 / .00 |
| Choices without an order |  | .17 / .94 / 1 | .29 / .85 / .00 | .31 / .86 / .84 |
| Counts |  | .58 / 1 / 1 | .47 / .09 / .00 | .54 / .94 / .00 |

A curve also makes the errors look uneven, and whoever stands at its end weighs much, so such a file often gets two or
three warnings at once.

The app leaves out only the three who weigh most by a quick guess. On 100 files of 50 people for each model, leaving out
everybody in turn gave no warning that the app did not give.

### Comparisons, correlations, places and the end of a scale

The same script counts these with `groups`, `pairs`, `places` and `ends`, 400 files for each case. In every file here nothing
is there to be found, so p should be below .05 in 5 of 100.

| Two groups, no difference | p below .05: usual test / Welch / ranks | Wider small group | Leaning small group |
| --- | --- | --- | --- |
| 10 and 150, like a bell | .04 / .06 / .06 | .01 | .00 |
| 10 and 150, seven answers | .06 / .07 / .07 | .01 | .00 |
| 10 and 150, the small group twice as wide | .27 / .06 / .12 | .73 | .00 |
| 20 and 60, the small group twice as wide | .15 / .06 / .11 | .87 | .00 |
| 10 and 150, the large group twice as wide | .00 / .05 / .00 | .00 | .00 |
| 10 and 150, like income | .05 / .14 / .06 | .03 | 1 |
| 10 and 150, half give the highest of five answers | .04 / .08 / .05 | .01 | .91 |
| 20 and 60, like income | .05 / .06 / .04 | .05 | .27 |
| 20 and 60, half give the highest of five answers | .06 / .07 / .05 | .01 | .00 |
| 80 and 80, each of these | .03 to .08 | .00 | .00 |

With three groups of 10, 40 and 150 the shares are about the same. What Welch's test finds too often with leaning answers is
nearly always on the same side.

| Correlation of 40 / 100 / 300 people | Pearson: p below .05 | Uneven spread said | Curve said |
| --- | --- | --- | --- |
| Nothing between them, like a bell | .06 / .04 / .07 | .01 / .00 / .00 | .01 / .01 / .00 |
| A line, like a bell or five answers in the middle | it is there | .01 / .00 / .00 | .00 / .01 / .00 |
| A line, half give the highest of five answers | it is there | .11 / .07 / .01 | .01 / .02 / .00 |
| Nothing between them, uneven spread | .19 / .22 / .23 | .31 / .54 / .72 | .06 / .10 / .04 |
| A curve | .28 / .28 / .28 | .02 / .00 / .00 | .93 / 1 / 1 |
| A line between two columns like income | it is there | .11 / .27 / .60 | .02 / .08 / .14 |

Two columns like income that go together really are spread more widely at the high end, so the last line is no false alarm.
By Spearman the uneven spread gives .09 / .09 / .11 instead of about .20, and it is named in at most .03 of these files.

| People inside places, the factor matters nothing on average | p below .05 | Said |
| --- | --- | --- |
| 12 or 30 places of 15, the same in each | .05 / .04 | .01 / .00 |
| The same, skewed errors | .04 / .05 | .02 / .01 |
| Differs by .2 (a standard deviation) | .11 / .13 | .10 / .22 |
| Differs by .4 | .26 / .28 | .62 / .94 |

| Two factors, 150 / 400 people | The interaction has p below .05 | End of the scale said | Curve said |
| --- | --- | --- | --- |
| They add up, 15% at the highest answer | .05 / .10 | .00 / .00 | .00 / .01 |
| They add up, 30% | .14 / .34 | .10 / .30 | .00 / .02 |
| They add up, 40% | .27 / .65 | .23 / .55 | .01 / .07 |
| They add up, 55% | .52 / .90 | .42 / .66 | .08 / .21 |
| They really weaken each other, 30% / 40% / 55% | .99 to 1 | .04 / .07 / .16 with 150, .00 with 400 | .02 / .00 |
| They really strengthen each other, 30% / 40% / 55% | .25 to .94 | .00 | .00 |

### The axes of PLS-SEM

The same script counts these with `axes`: three axes of three items, 400 files for each case, each with 300 samples of its
own. The first axis leads to the third. The second goes together with the first (.3) and leads nowhere, so its arrow should be
clear in 5 of 100. Each cell holds 60 / 150 / 400 people. "Not smaller" is the share of the clear arrows that got the
warning about their size and are not smaller than the truth in this file. The shares after "Of these" for the other arrow
rest on 25 to 99 arrows each, so they are sure to about .10 to .20 only.

| Items (their loadings) | The true arrow is clear | Of these: from the weights | Of these: size not dependable | Of these: not smaller | The other arrow is clear | Of these: from the weights | Of these: size not dependable |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Good (.80, .75, .70), arrow .4 | .74 / .99 / 1 | .10 / .02 / .00 | .00 / .00 / .00 | .00 / .00 / .00 | .09 / .12 / .12 | .31 / .41 / .41 | .03 / .00 / .00 |
| Good, arrow .2 | .26 / .48 / .88 | .27 / .14 / .03 | .02 / .00 / .00 | .02 / .00 / .00 | .07 / .10 / .08 | .45 / .26 / .27 | .03 / .00 / .00 |
| Strong (.90), arrow .4 | .85 / 1 / 1 | .07 / .00 / .00 | .00 / .00 / .00 | .00 / .00 / .00 | .07 / .09 / .07 | .27 / .31 / .18 | .00 / .00 / .00 |
| All .70, arrow .4 | .70 / .96 / 1 | .10 / .02 / .00 | .17 / .07 / .01 | .07 / .00 / .00 | .09 / .13 / .13 | .42 / .35 / .46 | .08 / .00 / .00 |
| Weak (.60, .50, .40), arrow .4 | .36 / .67 / .98 | .18 / .09 / .01 | .82 / .91 / .99 | .31 / .03 / .00 | .08 / .11 / .13 | .43 / .39 / .36 | .57 / .61 / .64 |
| Weak, arrow .6 | .67 / .95 / 1 | .10 / .02 / .00 | .90 / .98 / 1 | .02 / .00 / .00 | .10 / .16 / .25 | .34 / .42 / .41 | .66 / .58 / .59 |
| One of three weak (.80, .75, .30), arrow .4 | .64 / .92 / 1 | .18 / .04 / .00 | .77 / .95 / 1 | .37 / .14 / .02 | .08 / .11 / .13 | .40 / .32 / .43 | .60 / .68 / .57 |
| The third item of the first axis is about something else that leads there too (.4 and .4) | .66 / .81 / .96 | .21 / .13 / .11 | .72 / .86 / .89 | .55 / .51 / .39 | .09 / .11 / .10 | .23 / .24 / .26 | .03 / .00 / .00 |
| The same, and it leads the axis (.1 and .6) | .62 / .90 / 1 | .27 / .12 / .01 | .65 / .87 / .99 | .65 / .87 / .99 | .06 / .07 / .06 | .28 / .39 / .56 | .08 / .04 / .04 |
| The third item measures nothing, arrow .4 | .63 / .94 / 1 | .25 / .07 / .00 | .69 / .92 / 1 | .36 / .15 / .04 | .08 / .12 / .14 | .15 / .18 / .14 | .03 / .00 / .00 |

Two arrows that are both there, and causes that go together (.5; in the last line .7). The second arrow is the weaker one:

| Items, first and second arrow | The first is clear | Size not dependable | Not smaller | The second is clear | From the weights | Size not dependable | Not smaller |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Good, .4 and .2 | .77 / .99 / 1 | .00 / .00 / .00 | .00 / .00 / .00 | .46 / .72 / .97 | .31 / .15 / .01 | .00 / .00 / .00 | .00 / .00 / .00 |
| Middling (.70, .60, .50), .4 and .2 | .64 / .92 / 1 | .74 / .91 / 1 | .29 / .07 / .01 | .38 / .63 / .96 | .32 / .16 / .04 | .62 / .83 / .96 | .62 / .63 / .38 |
| Weak, .4 and .2 | .48 / .80 / 1 | .76 / .86 / .99 | .27 / .02 / .00 | .29 / .54 / .89 | .30 / .22 / .09 | .70 / .78 / .91 | .70 / .62 / .23 |
| Middling, .5 and .15 | .71 / .96 / 1 | .77 / .94 / 1 | .10 / .01 / .00 | .42 / .66 / .96 | .31 / .16 / .02 | .62 / .82 / .98 | .62 / .82 / .81 |

Axes that their items make up. The first and the second axis are made this way, and the first leads to the third (.4):

| Items of each axis | The true arrow is clear | The other arrow is clear | Of these: from the weights of the third axis |
| --- | --- | --- | --- |
| 2 | .67 / .96 / 1 | .11 / .13 / .12 | .10 / .12 / .11 |
| 3 | .76 / 1 / 1 | .14 / .17 / .19 | .04 / .02 / .18 |
| 5 | .86 / 1 / 1 | .23 / .25 / .25 | .08 / .04 / .08 |
| 7 | .89 / 1 / 1 | .26 / .31 / .38 | .02 / .02 / .11 |

| Items | A loading against the axis, not from the wording | An item asked the other way round | An item that does not go along |
| --- | --- | --- | --- |
| Good (.80, .75, .70), arrow .4 | .09 / .06 / .02 | .00 / .00 / .00 | .00 / .00 / .00 |
| Good, arrow .2 | .12 / .09 / .06 | .00 / .00 / .00 | .00 / .00 / .00 |
| Strong (.90), arrow .4 | .02 / .02 / .00 | .00 / .00 / .00 | .00 / .00 / .00 |
| All .70, arrow .4 | .13 / .08 / .03 | .00 / .00 / .00 | .00 / .00 / .00 |
| Weak (.60, .50, .40), arrow .4 | .44 / .32 / .21 | .03 / .00 / .00 | .04 / .00 / .00 |
| Weak, arrow .6 | .35 / .27 / .10 | .03 / .00 / .00 | .05 / .00 / .00 |
| One of three weak (.80, .75, .30), arrow .4 | .30 / .22 / .11 | .06 / .00 / .00 | .03 / .00 / .00 |
| The third item of the first axis is about something else that leads there too (.4 and .4) | .09 / .05 / .01 | .08 / .01 / .00 | .44 / .51 / .53 |
| The same, and it leads the axis (.1 and .6) | .36 / .34 / .22 | .08 / .00 / .00 | .44 / .51 / .53 |
| The third item measures nothing, arrow .4 | .20 / .21 / .14 | .37 / .36 / .39 | .15 / .12 / .14 |

With a weak item or weak items, every arrow that is clear and not there got one of the two warnings about arrows. Where one
item is about something else, a part of the arrow is its own, so most warned arrows are not smaller than the truth there.
An item that measures nothing goes by chance with the others or against them, so it gets each of the three words about items.

## What they miss, and why the limits are where they are

- **PLS-SEM: with good items most arrows that are not there get no word**, 64 of 100 (sure to about 6; the 229 such arrows of
  the first two lines together). They are clear with plain averages too. With weak items each of them gets one of the two warnings: where it does not rest on the weights, the warning about its
  size says that such an arrow can be significant although nothing is there.
- **PLS-SEM: a true arrow is doubted too.** Of the clear ones with 150 people it is 2 of 100 with good items and 9 with weak
  ones, 14 where the arrow is weak (.2) and 12 to 13 where one item is about something else. Of the weaker one of two arrows
  that are both there it is 15 to 22. With 60 people it is up to 27, and up to 32 for that weaker one.
- **PLS-SEM: which way the size of an arrow is off** is not said of a single arrow, because the file does not show it. With
  weak items and one cause nearly all warned arrows are too small from 150 people on, and with 60 people 38 of 100 are not (an arrow of .4).
  Of the weaker one of two causes, 25 to 100 of 100 warned arrows are not smaller than the truth, and with 60 people it is
  all of them. A first form of the warning
  called every such arrow too small.
- **PLS-SEM: the limit of .70** leaves good items alone, although their arrows come out about a fifth too small: the line
  under the model says that. Items that all have .70 are named in 17 / 7 / 1 of 100 clear arrows, weak ones in 82 / 91 / 99.
- **PLS-SEM: an odd item is found in about half of the files.** In the others its answers go along with the rest by chance.
- **PLS-SEM: an item that measures nothing** is called one that goes against the rest in 36 to 39 of 100 files, with the advice
  to reverse it if it is worded in reverse. The calculation cannot know the words; whoever reads the item can.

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
- **Places that differ a little** are found in a tenth to a fifth of the files, although p is then below .05 twice as often
  as it should be. With 400 people an interaction can come from the end of a scale even where only 15% stand there.
- **A real interaction can be doubted** when it is weak, the file is small and many people stand at the end of the scale: in
  the review 20 of 100 weak ones with 120 people of whom 30% stood there, and 9 of 100 with 300. The warning says "may".
- **Time**: 50,000 people and 8 factors take 0.6 seconds more in a regression, 2.5 in a logistic one, 4 with choices, 7 with
  ordered answers and 8 with counts. In a table of 50 columns
  (1,225 pairs) looking for one person adds 0.1 to 0.4 seconds to 0.9 to 1.9 with five answers and 100 to 2,000 people, and
  0.3 to 0.8 to 1.1 to 2.3 with very skewed columns.

## A solution that cannot be (2026-12-29)

A model of axes can end at a variance below zero, at two axes that come out as one, or at axes that cannot go together. The
measures of fit can still look perfect. The report now says, straight after the reason, that the fit and the relationships
come from the same solution, what can be done, and that the choice is the person's; the thesis keeps only the limit. The
page for the family or the workplace then gives no finding. A calculation that did not settle says the same kind of thing.
How a model is judged did not change. Check: `e2e/model_that_failed.py`.
