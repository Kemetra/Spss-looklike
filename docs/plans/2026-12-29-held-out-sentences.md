# Sentences that nobody wrote for the rules

The check of the written thesis was so far tried mostly on sentences that were written together with its rules. That says little about a
sentence that nobody had in mind. So somebody who knew nothing of the rules wrote 240 passages, 120 in English and 120 in Arabic, beside the
made-up results of the app, and said of each what a supervisor would say:

| Label | Meaning | Passages |
| --- | --- | --- |
| right | the saved result says this | 110 |
| wrong | the saved result says something else | 89 |
| wide | the numbers are right, and the sentence claims more than the study can show | 19 |
| open | the saved results cannot tell | 22 |

The labels were given before the check read the passages, and none was changed afterwards. About fifteen are a matter of judgement.
The writer was an AI assistant and no supervisor. The passages with their reasons are in `src/views/testData/heldOut.json`, and `src/views/heldOut.test.ts` keeps the counts.

## What the check says, before and after

The passages with an odd number were read to find out what goes wrong. Those with an even one were only counted, so they show what a
repair does for a text that it was not made for.

| | Remark | Could not be checked | Its numbers fit | Nothing said |
| --- | --- | --- | --- | --- |
| Wrong, odd (47), before | 2 | 20 | 7 | 18 |
| Wrong, odd, after | 5 | 18 | 6 | 18 |
| Wrong, even (42), before and after | 3 | 19 | 7 | 13 |
| Wide, all (19), before and after | 3 | 4 | 9 | 3 |
| Right, all (110), before and after | **0** | 45 | 28 | 37 |
| Open, all (22), before and after | 0 | 6 | 8 | 8 |

- **No right sentence is blamed,** before or after, in either language.
- **Most wrong sentences get no remark.** After the repairs 8 of 89 do, and in 13 the app counts the numbers among those that fit, because
  the numbers are right and the words around them are not.
- **The repairs below changed nothing in the half that they were not made for.** They close named gaps. They do not show that the check has
  become better on texts in general.
- 45 of 110 right sentences are left open, for the person to look at.

A passage without a remark is therefore not a passage that was found right.

## What was repaired

| Sentence | Before | Now |
| --- | --- | --- |
| "Trust predicted commitment. Workload was not significant. Its only predictor was trust (B = 0.475)." The last sentence may mean either outcome | taken as fitting | could not be checked |
| "The effect of study year was significant, F(2, 119) = 5.89, p = .004." The table has 117 | taken as fitting | the F and its degrees of freedom as they are |
| "The logistic model was statistically significant, χ²(2) = 0.155, p = .925." | could not be checked | goes against its own p |

A claim is only held against a p when nothing but the test stands between the two, when the p is in the saved results, and when it is far
from the line: .10 or more for "significant", under .001 for "not significant". Words such as "none", "if", "would", "only", "earlier" or
"claims" before the claim keep the check quiet.

## What it still does not notice

Seen in the odd half: a direction or a group said the wrong way round without its name beside the number ("men were in the majority"), a full
mediation or a moderation told from the wrong line, a share told from a coefficient ("r = .505, so 50.5%"), a limit of an interval that lost its
minus, and causes in words of every day ("will therefore raise", "makes students").
