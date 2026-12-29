# A ready plan for a study of pairs, and what a thesis still has to report

Two parts of item B7. A **template** proposes a plan that a person has to approve. A **list** names what readers expect a thesis to
say, and what the saved results do not show. Neither calls a study suitable or a thesis ready.

## Before

- **Pairs.** Whoever said that the rows are pairs was led to put each pair in one row, and warned about tests that take rows for
  independent. After that they were alone: which analyses fit, in which order, and that each role needs a model of its own with the
  answers of both people, was nowhere. The thesis map reads hypotheses about one person at a time.
- **Reporting.** The results chapter names what *it* lacks (a sample, a level, a reliability, a result), and the draft of the method
  has three lines in brackets for the person. No page spoke of approval and consent, of how the number of people was decided, of who
  paid, of the limits or of whom the results are about. A search for these words in the code and in the texts found nothing.

## The ready plan

It stands above the list of analyses, and only when a person has said that the rows are pairs. What the file looks like is never enough.

| It asks | Why it cannot know |
| --- | --- |
| Which measures | A study need not use every column |
| Whether both people spoke about themselves or about the same thing | Agreement means something only about the same thing |
| Whether one measure is to be explained, and by which | That is the question of the study |

From the answers come, in this order:

1. What describes the study: the level of each scale and its reliability, for each role.
2. For each measure that both judged: how closely they agree (intraclass correlation).
3. For each measure: whether the two roles differ (paired test).
4. What goes together, for each person and between the two (correlations, corrected for their number).
5. If something is to be explained: for each role one regression with the answers of **both** people. This is the actor–partner model
   for two people in different roles, with the pair as the unit (Kenny, 2015).

**The plan waits.** Its questions are proposals and can be written anew in the plan itself. A question without words, or two with the
same, keep the plan from being approved. An analysis that is taken out takes its question with it. The approved plan is locked like
every other one, and it says that the app proposed it from a template (`template: "pairs"`, optional; a file without it is read as before).
When the columns change before the approval, such as an axis made anew or the two roles in the other order, the plan goes away and the
page says why: its questions would stand beside other columns. What the person had written stays on the page, also beside the next plan, until
one is approved or thrown away.

**Held against another way of calculating.** `e2e/study_template.py` makes 70 made-up branches, runs the plan in the app in both
languages, and fits one model of both people at once in R (`nlme::gls`, errors of a pair may go together, each role has its own
spread). All coefficients and standard errors of the two regressions agree within 0.00001.

### What it does not do

- The two regressions do not test whether the link of one role is stronger than that of the other. The one significant and the other not
  is no proof of a difference. Since 2026-12-29 the plan asks that as its last question ([pair links](2026-12-29-pair-links.md)).
- Two people without different roles (twins, friends) need another method. The page says so and names "People inside places".
- Pairs inside schools or companies: the plan allows for the two of a pair being alike, and not for the pairs of a place. The app cannot
  know whether it is so, and the page always says it.
- More measures than one table of levels can hold for both roles (15) are refused.
- Items of an axis, and columns with few different whole numbers, such as a number of visits, are not offered: they could be codes. The
  page says so. A study that has only such columns gets no ready plan.
- A link between the answers of the two people is not agreement, and the page says that beside it.
- It cannot tell whether the plan suits the study, and says that beside the plan.
- A plan that is not approved yet is kept only while the app is open. The plan says so.

### No further templates, and why

A template is worth its place where the app knows what a study is and the person cannot be expected to know what follows from it.

| Kind of study | What is there already |
| --- | --- |
| Hypotheses about one questionnaire | The thesis map reads the hypotheses and proposes a plan to approve |
| Before and after, or several times | "Compare the measurements" leads to the one analysis that fits |
| Groups, with or without chance | One comparison. The choice of the test has its own guide |
| People inside places | One analysis, "People inside places", named wherever the design asks for it |

More templates would repeat these roads under another name. A new one should come only with a kind of study that needs several
analyses which nobody is led to today.

## What is left to report

**Thesis**, then **Check**, then **What is left to report**. 26 points for every study with a questionnaire, and five that show only where they
apply: groups formed by chance, pairs, places, repeated answers, raters.

- **Only the person ticks.** The app does not read the written thesis for this. Words such as "consent" can stand in a sentence that
  says the opposite, and the check of wide claims has shown how little a list of words finds (14 of 90).
- **What the app adds** comes from the saved results: how the answers were collected, the scores, the tests, the version of R, who was
  left out, how many results are as planned, where a warning stands.
- **What it names as missing** is only what it looked for among the analyses of the app: how the answers were collected, a description of
  who took part (the size of the groups in a test is none: it counts only the people whom the test could use), an average and a
  reliability for each scale by its name, a result or a decision for each hypothesis. A tick does not hide this. Files of SPSS and
  scripts of R in Output are not looked into. Where there are some, the page says so and how many.
- **It decides by the words that were written.** Names in the other language are only shown.
- **As planned** is counted only where a plan can tell. Results beside a plan of an older version, or one that was changed outside the
  app, are counted apart.
- **A tick has a time.** When a result that the point rests on is calculated later, the page asks for another look.
- **No share, no bar, no "ready".** With every point ticked the page says that this does not make the thesis ready, and why.
  A test holds the texts to that.

The ticks are saved with the thesis in a part of their own (`reported`: the point and the time). It is there only once something is
ticked. An older version of the app keeps it without reading it.

### Where the points come from

Read on 28 December 2026. The page has the full references.

| Standard | For | State on that day |
| --- | --- | --- |
| STROBE (2007) | Studies that observe | Still the version in force |
| CROSS (2021) | Studies with a questionnaire | Still the version in force. The table of the article goes from 9a to 9c, so the page says 9c |
| JARS–Quant (2018; table 1 of the APA, 2024) | Quantitative studies in psychology | Still the version in force |
| CONSORT 2025 | Groups formed by chance | Takes the place of the version of 2010 |
| GRRAS (2011) | Raters and their agreement | Cited without numbers of items, because we read only its summary |
| APA policy on generative AI (2025) | The point about AI tools | A rule for journals of the APA. A university may have its own |

No standard for studies of pairs was found. That point follows a guide to analysing pairs (Kenny, 2015), and the page says so.
The translation of a questionnaire is not a point of its own, because none of the standards that we read names it.

### Limits

- The points are a short reminder in our own words. They are not the standards, and following them certifies nothing.
- They are for studies in which people answer questions. A review of published studies has other rules (PRISMA), and the page adds
  nothing from such results.
- A scale is known by its name. A check of reliability that does not say which scale it is about is counted and not matched. A mean that
  was calculated before the file was opened is not known to be a scale.
- "Who took part" is taken as described once any column that is no scale is described or counted. The page names these columns, and does not
  judge whether they are the right ones for the study.
- An older result that is linked to the chapter after the tick does not ask for another look. Only a later calculation does.
- What a person did with an AI tool outside the app is unknown to it, and the page says so.
- The list cannot be saved as a file of its own.

## Checks

`studyTemplate.test.ts`, `planTemplate.test.tsx`, `toReport.test.ts`, `ReportingView.test.tsx`, `useOutputs.test.ts`, `olderFiles.test.ts`
(with a file kept from the version before, `2026-12-28-before-templates`) and `e2e/study_template.py`, all with made-up answers.
