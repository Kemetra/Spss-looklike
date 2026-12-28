# Who is missing from the data

A thesis is read by people who ask: who did not answer, and would they have changed the result? The app had a table of empty
cells and one regression with filled answers. It said nothing about people who left between two times, late answers, the
people who were asked, or what happens when the missing people differ from the others.

Two parts were added: an analysis, **Who is missing? (dropout and non-response)**, and two tables under the regression with
filled answers: **The factors, if the missing results were lower or higher**, and **From where the conclusion would
change**.

## Four questions, and what each one can show

| What is known | What is compared | What stays open |
|---|---|---|
| Something of the people who left something empty, such as their answers of the first time | Those who left with those who stayed, on every chosen column | Whether they differ in what they left empty |
| When each person answered: a number, a day, a reminder, or the order of the rows | Late answers with early ones | Whether people who never answered are like the late ones |
| How many were asked, of each group if it is known | The share that answered, and whether some groups answered more often | Everything about them that the list does not hold |
| The groups of the population, in percent | The groups of the sample with those of the population | Whether people of the same group differ |

Without a list of the people who were asked, and without anything known about the missing people, the page says that this
**cannot be judged**. It gives no mark for the study, and it never says that a bias is gone: no clear difference means only
that none was seen in what was measured. Beside each average stands the smallest difference that this many people usually
show, so that "no clear difference" with nine missing people is not read as "no difference".

## What is calculated

`src-tauri/resources/r_bridge/who_missing.R`, in base R.

- **Averages** are compared by Welch's test, with Cohen's d and its interval. **Groups** are compared by the chi-square
  test, by the N - 1 form for four cells, and by an exact test where few people are expected: the rule that the app has for
  every table of counts. One Holm correction covers all the columns, and the smallest difference that is usually seen
  allows for it and for sides of different size. Where everybody of one side gave one number and everybody of the other
  side another, no spread is left to test averages with, so the two numbers are compared as groups.
- **All the columns together**: a likelihood ratio test of a logistic regression. It needs at least 10 people on the
  smaller side for each column. In 4,000 made-up samples for each of seven cases without any difference it raised a false
  alarm in 5.2 to 5.9 of 100, where 5 is right. It is also given where a whole group left, and where the columns tell the
  two sides apart completely.
- **Groups of fewer than 5 people** are taken together in the sentences, beside the group with the highest and the lowest
  share. The table has each of them. A p-value belongs to the column and not to the two groups that are named.
- **Late answers** begin after the moment by which at least half of the people had answered, or at a number or a day that
  the person gives. Many people can share that moment, so the late ones can be far fewer than half, and the page says so.
  Written days are read as days. Only a number above 12 tells the day from the month; the order of the rows does not, because
  a file can be sorted by anything. Without such a number the days are used only if both readings put the people in the same
  order; otherwise the page asks for dates with the year first. One mistyped number above 12 can still decide for a whole
  column, and nothing in the file would show it.
- **The groups of those who were asked** are compared with those who answered; **the groups of the population** by the
  chi-square test of fit. Groups with nobody in the file can be added in one row, because they are the ones that matter most.
- Only people who left **all** of the chosen columns empty count as missing. Whoever answered one of them was there. The
  page counts those who answered some.

A study with two times leads there by itself: after two files are put together, the page of the measurements offers to
compare those who left with those who stayed, with the first measurement and what is known of the people already chosen.

## What if the missing people differ?

Filling the gaps assumes that a missing person would have answered like similar people who did. Nobody can test this with
the file. So the filled results are moved by a half and by a whole standard deviation, lower and higher, the same for every
missing person, and all copies are combined again (delta adjustment; Rubin, 1987; van Buuren, 2018, section 9.2). Then
the page names the smallest movement that turns a verdict, up to two standard deviations. For a group it is also looked for
where only the missing people of that group differ, and where only those of the group that it is compared with do. The
reader decides whether people as different as that are likely.

The verdict stays with the filled result. The moved ones are no findings of their own and get no hypothesis.

## How it was checked

- **A published example.** In a health survey of the United States 63 of 1,629 people had no weight eleven years later.
  Hernán and Robins (*Causal Inference: What If*, program 12.7) print the shares and averages of those people and of the
  others. All 14 printed numbers come out. This check is in the app, under the checks with published numbers.
- **Other packages.** `reference_missing.R` works out every number with `effectsize`, `vcd`, `mice` and the tests of
  `stats` on 40 made-up files: no difference. The gaps are filled again with the same draws, written out once more, so the
  moved results and the places where a conclusion turns have to be equal too. This finds slips and no wrong choice in the
  recipe itself: for amounts `mice` stands beside it with its own draws. For groups that was tried once and is not repeated.
- **The moved results with three groups** are set beside regressions that were worked out again in the same copies
  (`moved_answers.R`): equal to 15 digits, and p is .05 at each turning point.
- `who_missing_tests.rs`, `whoMissing.test.ts` and `e2e/who_missing.py` go through all four questions, and through the
  refusals: half a person, more answers than people who were asked, shares that do not add up to 100.

## Left out, on purpose

- **A score for the risk of bias.** It would weigh things that nobody measured.
- **Weights for people who stayed** (inverse probability of staying). The file already lets a person weigh a sample to
  known shares (`weighted`). Weights from a model of leaving need more people than most theses have, and invite the claim
  that the bias is gone.
- **Moved results for other analyses than the regression.** The averages of groups and the changes between two times can be
  written as this regression, with the group as its reason.
- **An automatic verdict on a low response rate.** A rate alone says little about bias (Groves, 2006), so the page shows
  the rate and says what cannot be seen from it.
