# The right test for each hypothesis, and a decision that explains itself

A results chapter made with the app on real work was held against an agreed chapter. The calculations were right. Some decisions stood on the wrong evidence, and the person could not see it. Nothing of that work is in this repository: every case below is repeated with invented data.

## What went wrong, and what the app does now

| What was seen | Why | Now |
|---|---|---|
| Several hypotheses shared one regression, and each showed the test of all factors together | The words of a hypothesis often do not repeat the name of its column, and then the whole model answered | The map remembers the factor of each hypothesis, and the chapter takes its line (`ownLines`, `ownFactors`). Where neither the map nor the words tell it, no test is chosen and the person is asked (`isUnclear`) |
| A hypothesis in the chapter was a raw row of a table | A plan keeps its hypotheses in a table, and the row was quoted as it stood | A row becomes the sentence that it stands for (`statementOf`), and "H1a–c" becomes three hypotheses |
| A method that the plan refuses was said to be planned | The word was found, and the "not" beside it was not | `refusedOf` decides first, also for plans saved before |
| Two people answered for one place, and each row counted as a person of its own | The note under the result said it, and the decision did not listen | The map asks what the rows are before anything runs, and can put the two people in one row. In a new result, rows that may go together leave every test open until somebody says what they are |
| "Supported" and a line of symbols | Nothing said what they mean | Each decision is explained in plain words on the screen, with the meaning of the symbols beside it. The saved chapter stays as it was |

## Decided by the owner

On 2027-01-02: no "supported" while rows may belong together and nobody has said whether they do, or while the app cannot tell which factor is meant. It says "not settled" and asks. Saved results keep their decision, and the chapter says what the rules of today would give.

So `ENGINE` is 16. Every number is as before; only what may be concluded changes. A link between a hypothesis and a result that was saved earlier keeps its test.

What the map knows of a hypothesis says more than its words. Without it, as with a result that is linked by hand, the words choose a factor only where they name it as a whole and make a plain claim. The app has a list of the words that a plain claim is made of (`PLAIN` in `findings.ts`). The claim also has to name the outcome, and it may not ask about a route, a condition, a comparison of groups or an effect on a relationship (`ASKS_MORE`). Several factors are chosen only where their names stand side by side: apart, one may change what the other does. Any other word, such as a second factor, a condition or an unusual way to name a control, makes it ask the person. This is on purpose: no list can hold every way to say "controlled for", and one question too many is better than a wrong "supported". The test of all factors together counts only where such a plain sentence asks for all of them.

An analysis that was made for one hypothesis alone answers it as a whole, unless a part of a name makes one factor likely; then the app asks. A row of a table gets its name from the first cell that no other row has, or from several cells where only these tell the rows apart.

## Limits

- Several hypotheses on one table of correlations are still found by the names in their words alone.
- Where one unit has more than two rows, such as pupils of a school, the map does not offer to join them, and leads to My data.
- The map joins two people with the mean of their two scores. Other ways, such as a difference or two columns, are on My data.
- Units without both people are left out and counted. When the plan keeps them, the analysis has to be made on My data.
- The level of each axis is described for each of the two people, and not for their mean.
- How far the two people agree is not added by itself. The analysis of agreement is there.
- A correction for several hypotheses in one regression is neither made nor offered. Whether it should be is for the owner.
- The direction in plain words is said for correlations and regressions only. Other analyses have the meaning of the decision.
- **NOT RUN:** the real work again with the new version, and a trial with somebody who never studied statistics.
