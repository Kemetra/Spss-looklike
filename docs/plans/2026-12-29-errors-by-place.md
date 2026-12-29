# Errors that take each place as one piece

"People inside places" gives each place a level of its own, and every place the same line. Where a factor matters more in some places
than in others, the errors of the model count people as if they had one line, and come out too small. The app already said so
(`changes_by_place`) and had no remedy. This is one: an **optional** second set of errors for the same coefficients.

## What was asked first: does it answer something that "People inside places" does not?

How often is a relationship reported (p < .05) that is not there on average? Five in 100 is right. 2,000 made-up samples for each
line, so the chance of the trial itself is about one in 100 either way. `scripts/place_errors_trials.R` repeats them with the calculation of the app.

| The factor | Places | Errors of the model | Errors by place |
| --- | --- | --- | --- |
| differs between people, the same line everywhere | 6 | 5.0% | 5.2% |
| differs between people, matters more in some places (spread .2) | 6 | 14.0% | 6.2% |
| differs between people, matters more in some places (spread .4), places of unequal size | 6 | 37.5% | 5.4% |
| belongs to whole places | 6 | 5.0% | 3.1% |
| belongs to whole places, places of unequal size | 6 | 6.7% | 3.7% |
| a category of whole places, places of unequal size | 6 | 7.4% | 5.8% |
| differs between people, the same line everywhere | 12 | 5.8% | 5.0% |
| differs between people, matters more in some places (spread .2) | 12 | 13.9% | 5.4% |
| differs between people, matters more in some places (spread .4), places of unequal size | 12 | 35.9% | 6.8% |
| belongs to whole places | 12 | 4.9% | 4.0% |
| belongs to whole places, places of unequal size | 12 | 5.0% | 3.4% |
| a category of whole places, places of unequal size | 12 | 4.7% | 4.4% |
| differs between people, the same line everywhere | 30 | 5.4% | 5.5% |
| differs between people, matters more in some places (spread .2) | 30 | 12.8% | 5.5% |
| differs between people, matters more in some places (spread .4), places of unequal size | 30 | 38.6% | 5.3% |
| belongs to whole places | 30 | 5.7% | 5.3% |
| belongs to whole places, places of unequal size | 30 | 5.7% | 5.3% |
| a category of whole places, places of unequal size | 30 | 5.1% | 5.3% |

So the model is right where its picture is right, also when the factor belongs to whole places, and only errors by place stay right
where relationships differ. With 6 places of unequal size the errors of the model are a little too small for what belongs to whole
places (6.7 and 7.4%). With 6 places errors by place find less than they could for a factor that belongs to whole places.

For ordinary regression and comparisons of groups the answer is another one: with people from the same places, "People inside places" is
the analysis to use, and the app already says so. Errors by place are therefore not offered there. That would be a second way to the
same place, and a worse one with few places.

## What it does

- **Off unless asked for.** Without it nothing changes, neither a number nor a table; the advice under a factor that matters more in some places now names this choice. It is a choice of its own: a tick for HC3 that
  stayed in the form, or in a study saved earlier, does not ask for it.
- **Beside, not in place of.** The table of the model stays as it is. The errors by place stand in two tables of their own
  (`nested_by_place`, `nested_place_tests`). An older version of the app that opens such a result does not know these tables, and still
  reads the table of the model for what it is.
- **The sentences and the decision about a hypothesis** follow the errors by place, because the person asked for them. The page says
  where the errors of the model alone would lead to another conclusion.
- **How it is calculated.** The CR2 correction of Bell and McCaffrey (2002), with the model as the starting point. Degrees of freedom
  after Satterthwaite; a category with several groups is tested as a whole by Hotelling's T² (Pustejovsky and Tipton, 2018).
- **No new number format, no higher `ENGINE`.** The choice travels in the field `robust`, which this analysis had always left empty.

## How few places are too few

- Under 5 places the analysis itself stops, as before.
- When a coefficient has fewer than 4 degrees of freedom, a warning names it: its p-values and intervals are only a description. This
  depends on how the factor is spread over the places, and not only on their number. Five places give 4 at most, and
  fewer as soon as a factor is not spread alike over them. Two groups of three places each have 4.
- The test of a category with several groups as a whole needs more places than each group alone. When it has fewer than 4 degrees of
  freedom, or cannot be calculated, a warning of its own names the category.
- When one place alone decides a coefficient, for example the only private school among eight, no such error exists. The app says
  so and names the column, and gives no number.

## Held against another program

`clubSandwich` 0.5.10 (`coef_test` with `CR2` and `Satterthwaite`, `Wald_test` with `HTZ`) on the same `lme4` model, in the comparison
of the 40 made-up questionnaires (`nesp`), and on the children of Potthoff and Roy (1964) in the tests. It works with whole matrices of each place.
The app needs only as many directions as there are factors, so 20,000 people in 400 places take a tenth of a second.

## What it does not do

- A coefficient is still the average of these places. How far they differ is another question, and a line of its own for every place
  is not offered.
- It does not repair a place that is not in the file, or people who chose their place because of the result.
- People inside classes inside schools need one level more. Give the larger unit as the place.
