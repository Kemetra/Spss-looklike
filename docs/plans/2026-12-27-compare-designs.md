# Compare ways to collect, before anyone has answered

"Rehearse the study" tried other numbers of people, and nothing else. It said itself that everybody answers every item and that
nobody sits inside places. For 200 students in 20 classes, where whole classes get a program or not, it said that a medium
difference (d = .5) is found in 94% of studies. With classes that are alike by .10 the right number is 68%, and with 10 classes of 20
it is 45%.

## What it does

Step 4 of the rehearsal has a button, **Compare ways to collect**. It opens a table with two to four designs beside each other:

| What differs | Range |
| --- | --- |
| People one by one, or places and people in each | 10 to 5,000 people; 5 to 1,000 places of 2 or more |
| How alike people of one place answer (ICC of the scores) | 0 to .50 |
| Each question that divides people: does it divide whole places, or the people inside them? | |
| People who leave or never answer | 0 to 90% |
| Single answers left empty | 0 to 50% |
| Alpha of all scales, when it differs from step 1 | .30 to .97 |

The hypotheses and what the person supposes to be true are the same for all designs. The result shows, for each hypothesis and
design, how often it is found, how far the other designs are from the first, the range in which 80 of 100 single studies would land, and
how many people are left for a test. A design can also stay the same while only an assumption changes, such as an ICC of
.05 beside .20.

Without a comparison the page works as before, with the same numbers for the same start. New is only the error beside each chance.

## Rules

- **Invented answers never pass as real.** They live only inside R while it works, as in every rehearsal. The comparison has no button to save
  it, does not enter the outputs, and carries the stamp. Only the designs are kept, the number where the chance starts, and the decision.
- **The same start gives the same numbers.** Each design has a start of its own, so a change in one design leaves the others as they
  are. The start belongs to the column: when a design is deleted, those after it move to other starts. The page keeps the start with the
  study and takes the next one only when nothing was changed.
- **Every chance has its error.** The number after ± is 1.96 standard errors of a share, with two found and two missed added first (Agresti and
  Coull), because 0% and 100% are not free of chance either. A difference counts as clear only when it passes the limit for all
  differences looked at together (Bonferroni). Close to 80% the page says that other rehearsals could decide otherwise. A rehearsal with too few
  people for a test counts as not found, and the page says how many there were. The range of single studies uses only the others, and
  stays empty when they are fewer than 100.
- **The test is the one of the app.** Inside places it is the model of the analysis **People inside places** (average of its own for each
  place, restricted maximum likelihood, Satterthwaite's degrees of freedom), written again with exact derivatives because
  it runs thousands of times. A person gets a score with 80% of the items of an axis, as the app suggests, and is left out of a test
  without one.
- **Nothing is worked out from results that are there already.** The page asks for supposed sizes, not for found ones.

## The paper for the decision (R3-D3, 2026-12-28)

A person chooses between designs with a supervisor, and the reasons were lost afterwards. Under a comparison of two designs or more stands
a paper that can be copied as text (`decisionPaper.ts`): the designs, what is supposed, how often each design finds it, what the rehearsal
shows, what to find out first, the decision and its reason.

- Its second line and the titles above the chances say that the answers are invented. It leaves the app only when the person copies it.
- What to find out first follows from the designs: where the sizes, the ICC and the alpha come from, how many people leave, what it costs. When
  every design takes the same ICC, it asks for a lower and a higher one.
- When chance alone could make the differences, it says that the rehearsal does not choose. When nothing is supposed to be there, it
  says that this cannot be judged. The app never proposes a design.
- The paper is there only while the comparison is about the study on the page. A decision counts for the study in which it was made: after a
  change of the study it is "not decided yet" again, and a reason that was written before the change says so.

Limits: text only, no file. Nobody signs it, and it holds no date.

## What it takes for granted

- Places have the same size at the start, all axes are equally alike inside a place, and a relationship is as strong between places
  as inside them.
- The ICC is the one of the scores, as studies report it, apart from the differences between the groups. The axes behind the scores are more
  alike, because error is not shared: the app divides by alpha. When that is impossible, it says so.
- **A group of whole places that moves two axes** makes their averages rise and fall together. The app puts this step between the places and
  not inside them, so that the relationship has the supposed size on both sides. Taken out of the whole
  relationship, the step would turn the answers inside a class the opposite way, and "nothing" would be found in 36% of the rehearsals (d = .8 on both axes, 20 classes of 10).
  When little else tells the places apart, the averages go together as the group moves them, and another relationship cannot be true. The
  app then refuses and says what to change. This happens with d = .8 on both axes and "nothing" between them at an ICC of .10,
  with d = .5 at .05, and always at an ICC of 0. Only relationships in a hypothesis count: axes that no hypothesis connects may go
  together as they must, because no figure depends on it. Three results of one program are therefore never refused for this.
- A factor supposed to do nothing is found more often than 5 times out of 100 when it stands beside a factor that matters and is measured with
  error: 13% with 1,000 people and alpha .80. That is how regression works on real scales too, so the number stays and the page explains it.
- People leave one by one and by chance. A whole class that leaves is a design with fewer classes. When those who leave differ from those who stay, the
  results are shifted, and no number of people repairs that. The page says this and does not try to calculate it.
- Answers stay empty by chance.

## What was compared

`scripts/design_comparison.R` takes nothing from the app. Its exact values come from the noncentral t distribution, and its
invented studies are made in another way and tested with `lmerTest`.

Two groups, d = .5, one measured number, 1,000 rehearsals in the app:

| Design | Exact | App |
| --- | --- | --- |
| 20 classes of 10, whole classes, ICC .10 | 68.0% | 67.4% (±2.9) |
| 10 classes of 20, whole classes, ICC .10 | 44.7% | 44.1% (±3.1) |
| 20 classes of 10, ICC .05 | 79.3% | 79.3% (±2.5) |
| 20 classes of 10, ICC .20 | 51.6% | 50.9% (±3.1) |

Scales of 8 items with alpha .80, ICC .10, whole classes (d = .5) and a relationship (r = .3). The app ran 4,000 rehearsals and `lmerTest` 1,200:

| Design | Groups: `lmerTest` | Groups: app | Relationship: `lmerTest` | Relationship: app |
| --- | --- | --- | --- | --- |
| 20 classes of 10 | 56.8% (±2.8) | 56.6% | 92.0% (±1.5) | 92.0% |
| 10 classes of 20 | 37.7% (±2.7) | 38.4% | 92.7% (±1.5) | 92.2% |
| 20 classes of 10, 30% leave | 51.2% (±2.8) | 50.4% | 80.8% (±2.2) | 80.1% |

So the decision is the same in all three calculations: with 200 students, more classes are worth far more than larger ones when whole classes are compared, and
the choice hardly matters for a relationship between two answers of the same student.

Two measured numbers that both differ by the same program (d = .5, whole classes, ICC .10), 1,000 rehearsals of the app. The columns say how
often a relationship between the two is found:

| Design | Nothing | r = .1 | r = .3 |
| --- | --- | --- | --- |
| 20 classes of 10, the program divides the students of each class | 4.6% | 32.8% | 98.8% |
| 20 classes of 10, whole classes | 4.8% | 30.5% | 99.4% |
| 60 classes of 10, whole classes | 5.3% | 70.4% | 100% |

- On 60 made-up files with 6 to 40 places, the quick model gives the p-values of `mixed.R` to 0.000000002. `lmerTest` gives the
  same p for single coefficients. For three groups together it divides the test in another way, which moves p by up to 0.003 with six places.
- A plain rehearsal gives every number of the version before. It also takes studies that it refused without need, such as one axis with
  strong relationships to four others: relationships that nobody supposed no longer count as "nothing" there. They
  still do when the size of a relationship follows from the factors of a regression, and the page shows that size.
- `planning_tests.rs` holds the exact values, the same start, the independence of the designs, the parts of the model and what is refused. 18 parts
  of the script were broken on purpose, one at a time, and each time a test failed. `e2e/planning.py` goes through the
  comparison in the app, in both languages.

With a few hypotheses one design takes 1 to 3 seconds. The largest one (5,000 people, 20 axes of 10 items, 30 hypotheses) took 31 seconds, and Stop ends it.

## Not built

- Places of different size, places inside places, pairs, and the same people more than once.
- People who leave for a reason that has to do with the answers.
- A search for the best design, or its price. The person knows what a class or a person costs.
- An effect size of one's own. The sizes are the three of the rehearsal; **How many people?** takes any size.
