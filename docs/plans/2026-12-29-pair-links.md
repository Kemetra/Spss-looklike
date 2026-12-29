# Is a relationship stronger for one of the two people of a pair?

A manager and the deputy of each branch answered the same questions. "Climate goes with stress for the deputies (p = .001) and not
for the managers (p = .20)" is what the two regressions of the ready plan can show, and it is no evidence that the two differ. The app
said so, and had no test for it. `pair_links` is that test. It stands **beside** the two regressions, which stay as they are.

## What it does

Every row is one pair. The result of each person is explained by the answers of **both** (the actor–partner model for two people who
can be told apart by their role). One model holds both results: the two errors of a pair may go together, and each role has its own
spread. For each factor two differences are tested: own answer with own result, and the answer of the other person.

- **Estimates.** Both results have the same factors, so the estimates are those of the two regressions (Zellner, 1962). Nothing in the
  present results changes.
- **Error of a difference.** From the spreads of both people and from how far their errors go together.
- **Degrees of freedom.** Satterthwaite (1946). The choice was made by the trials below, before the analysis was built.
- **Several differences.** The Holm correction counts all of them, and the corrected p decides. The intervals are not corrected, and
  the page says so.
- **No standardised coefficients.** They can differ only because one person's answers are more spread.
- **Words.** "Stronger for" only after the test of the difference. "The other way" only where both links are clear on their own. When
  one link is clear, the other is not, and the difference is not clear either, a warning says that this is no evidence.

## Held against another way of calculating

`nlme::gls` (restricted likelihood, `corSymm` and `varIdent`) on the eight made-up files of pairs in `scripts/compare_with_r`. Its own
degrees of freedom count the two people of a pair as strangers, so those of Satterthwaite are worked out by `numDeriv` from the same
likelihood, written out by hand. The app needs no search for them, because the exact formula exists here.

All 667 numbers of seven files agree within the usual distance (a hundred-millionth of the number, a ten-millionth for p). Both sides refuse the eighth file, which has
too few complete pairs.

## Trials with a known truth

How often is a difference reported (p < .05) where there is none? 4,000 made-up samples for each line, five in 100 is right, and the
chance of the trial itself is about 0.7. `scripts/pair_links_trials.R` repeats them with the formula of the app.

| Pairs | Satterthwaite (the app) | Normal curve | 2(n − q) | n − q |
| --- | --- | --- | --- | --- |
| 12 | 4.5 to 5.5 | 6.8 to 8.9 | 5.5 to 7.0 | 3.8 to 5.1 |
| 20 | 4.8 to 5.7 | 5.9 to 7.1 | 5.2 to 6.3 | 4.5 to 5.5 |
| 40 | 4.3 to 5.4 | 5.0 to 5.9 | 4.5 to 5.6 | 4.1 to 5.2 |

(One or two factors, equal and threefold spreads, errors that go together by 0 and .6.)

## Where it stands

- In the list of analyses and in the guide "Which analysis?", for data with each pair in one row. The form lists what the first person
  answered and takes the same questions of the second one by itself. Without joined pairs it says which step comes first.
- In the ready plan for a study of pairs, as the last question, when something is to be explained.
- Not among the steps that the assistant can propose: a step cannot name what belongs to whom. The assistant names it as an analysis
  that the person opens.

## In the results chapter

- The app reads a hypothesis about a pair only when it knows every word of it, from short lists, once the names of the columns are out.
  "Is related to" for one person leads to the link of that person, "differs" to the difference, and "stronger for" to the difference
  together with the question for whom.
- Any other word, such as "above all" or "only", leaves the hypothesis open. The app then decides nothing and asks the person to tick
  the test that decides. A list of words that must not be there would never end.
- That a link is clear for one person is no answer to a hypothesis that compares the two, also when it was ticked by hand.
- A relationship that goes one way for one person and the other way for the other counts for neither as the stronger one.

## What it does not do

- It does not check whether the questions mean the same to both people. The page says so beside the result.
- Pairs inside one place, such as branches of one company, are taken as independent of each other. The page says so.
- Two people without different roles (twins, friends) need another method: "People inside places".
- Only complete pairs are used.
- At most ten factors, because a table holds twenty columns. With more, the ready plan leaves the question out, and says so before.
- At least two more pairs than each model has numbers. With one more, what is left of the two people always lies on one line.
- It is a comparison of two relationships, not of causes.
