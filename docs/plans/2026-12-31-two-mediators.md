# Two mediators side by side

**Baseline:** `367f29a` (2026-12-31). Made-up data only.

**The gap.** In a covariance model, two axes with the same causes were taken to share nothing else. Usually they do: with two mediators that go together, a model that is right in everything else is refused (made-up file: chi-square 74.51 with 50 degrees of freedom), and nothing on the page named the reason. lavaan and AMOS let what is left unexplained in the two go together (`M ~~ N`).

## What it is

- **A choice, off by itself.** Under the arrows of the covariance model stands a pair for each two axes that arrows lead to and that no way of arrows connects. A saved model without the choice has the same request, key and numbers as before.
- **One more number.** The covariance of the two unexplained parts, with its error, z and p, and its correlation with an interval from the same samples as every other number. For ordered answers (WLSMV) the errors and the interval come from the robust covariance, as for the arrows.
- **Offered.** Where the choice is not made, the link stands in a table of its own beside the arrows that could be added, with what chi-square would fall by. Where the two axes have the same causes, an arrow either way and the link lower chi-square by the same amount. Only then, when both arrows are worth the same as the link, does the page say that the data cannot choose, and that the link claims less.
- **Drawn.** A curve with two heads between the two axes, with the correlation, in the page, the saved files and two versions side by side.

## Rules

- **Only side by side.** Where a way of arrows leads from one of the two to the other, the link is refused (by the form and by the core), because it would then stand in for a cause that they share, and the numbers may not be determined.
- **It decides no hypothesis.** The sentence says how large the link is, whether there is evidence of it, and that the number does not say what the two share. It is no finding of the chapter and is not counted among the arrows.
- **A solution that cannot be** (a negative variance) gives no sentence about the link, as for every other number.
- While an arrow stands between the two, the link is out of the model and of the form. It waits, as pairs of items do: without the arrow it is there again, ticked, for everybody to see. An axis that is taken away takes the link with it.
- **Lost samples.** A sample in which nothing of one of the two is left unexplained has no such correlation. It still counts for every other number, and where more samples are like that than the interval leaves out at one end (2.5% at the 95% level), the link has no interval and its p decides, because all of them could belong at that end.
- **Not worse than without it.** The search for the model with the link also starts where the model without it ends, and the lower point counts. When that search finds nothing, the first solution stays, and it can be the worse one (seen in one of 280 trial files, where the page warns about the solution anyway). Only a request that holds a link takes this way: every older request is searched as before, so the rules of the app keep their number (15).

## Compared

| What | With | Where |
|---|---|---|
| Chi-square, degrees of freedom, arrows, the link, what is offered | lavaan 0.6-17, on the made-up file `two_mediators.csv`, also for ordered answers | `two_mediators_tests.rs` |
| Every number of the model with the link and without it, on 40 made-up files | lavaan, and the written-out solution for the samples | cases `cfat` and `cfau` |
| The model of ordered answers with the link, on 8 made-up files | lavaan WLSMV | case `wlsr` |

## Not built

- No link in PLS-SEM: that method has no such number.
- No modification indices for ordered answers, as before.
- `e2e/two_mediators.py` walks the page in both languages and reads the saved Word file. It was not opened in Word itself.
