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

## What the check says

The passages with an odd number were read to find out what goes wrong. Those with an even one were only counted, so that they show what a
repair does for a text that it was not made for.

| | Remark | Could not be checked | Its numbers fit | Nothing said |
| --- | --- | --- | --- | --- |
| Wrong, odd (47) | 2 | 20 | 7 | 18 |
| Wrong, even (42) | 3 | 19 | 7 | 13 |
| Wide, all (19) | 3 | 4 | 9 | 3 |
| Right, all (110) | **0** | 45 | 28 | 37 |
| Open, all (22) | 0 | 6 | 8 | 8 |

- **None of these 110 right sentences is blamed,** in either language. That is no proof for others.
- **Most wrong sentences get no remark.** 5 of 89 do, and in 14 the app counts the numbers among those that fit, because the numbers are
  right and the words around them are not.
- 45 of 110 right sentences are left open, for the person to look at.

A passage without a remark is therefore not a passage that was found right.

## What was repaired, and what was taken out again

"Trust predicted commitment. Workload was not significant. Its only predictor was trust (B = 0.475)." was taken as fitting. The last sentence may
mean either outcome, so it is left open now. "F(2) = 6.96", which leaves the second degrees of freedom out, is no longer called wrong. Neither
changes a count above.

Two rules raised the wrong sentences with a remark in the odd half from 2 to 5, and changed nothing in the half kept aside. A second reader wrote right sentences
against them, and both blamed some, also after a repair. So both were taken out:

| Rule | It caught | It also blamed |
| --- | --- | --- |
| "Significant" does not go with the p beside it | "The logistic model was statistically significant, χ²(2) = 0.155, p = .925." | "The effect of trust was significant (workload: p = .126)." |
| The second degrees of freedom of an F in a one-way analysis of variance | "F(2, 119) = 5.89", where the table has 117 | "The tabulated value of F for commitment by study year is F(2, 117) = 3.07 at the .05 level." |

The right sentences of that reader are in `src/views/numberClaims.test.ts`. A new rule has to leave them alone.

## What it still does not notice

Seen in the odd half: the two cases above, a direction or a group said the wrong way round without its name beside the number ("men were in the majority"), a full
mediation or a moderation told from the wrong line, a share told from a coefficient ("r = .505, so 50.5%"), a limit of an interval that lost its
minus, and causes in words of every day ("will therefore raise", "makes students").

One right sentence is known to be blamed, and was before: "F(2, 238) = 0.08, p = .927", the line without the correction for sphericity, is taken for a wrong
one of the corrected line.
