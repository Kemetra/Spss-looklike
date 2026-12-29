# Rows that stand there twice

When a file was put into itself, or a part of it was entered twice, every test takes the copies for other people. Thirty made-up people with r = .238 have p = .20; the same thirty, each four times, have the same r and p = .009. The page "My data" compared rows only in 8 or more columns of choices, so a file with two scores said nothing.

## The rule

`copies` in `data_check.rs` compares whole rows, in every column that could tell people apart. Left out are the columns that the app made, those with one answer for everybody, those about the reply itself (its time, its number), and a running number such as 1, 2, 3. A column with something else for everybody, such as a name or an amount, does tell people apart: then no two rows are equal, and nothing is said. At least two columns are needed, and a row with half of them empty is not compared.

Equal rows are said in two cases:

1. **The whole file was multiplied.** There are 10 different rows or more, and at least 90% of them stand there equally often, twice or more.
2. **A part was entered twice.** At least 5 different rows come back, their copies are 5% of all rows or more, and at most a third of these rows has a neighbour: another row in the file that differs in one column only.

The neighbours are what keeps short scales quiet. Where many people give the same answers by chance, many others give nearly the same. Copies have no such neighbours. In the second case rows with one answer to nearly everything do not count either.

It is only a note (`rows_repeat`), at the result and as a reason beside a decision: how many rows repeat an earlier one, what that would mean, and where to see them. The answer stays, no number changes, and nobody is left out by the app. It is said where the analysis takes every row for another person. "My data" lists the rows under "Repeated answers".

## How often it speaks

The share of 1,000 files (200 with 2,000 people) of 40 / 120 / 400 / 2,000 rows. `cargo test --release --test repeated_rows_tests -- --ignored --nocapture` counts it again in the app itself.

| Files without any copy | Said, though wrong |
| --- | --- |
| 8 items of five answers, very alike | .000 / .004 / .000 / .000 |
| 4 items of seven answers | .001 / .000 / .000 / .000 |
| Sex, group and 3 items | .001 / .000 / .000 / .000 |
| 34 other kinds: 3 to 25 items, yes or no, means of items, age and sex, marks, amounts, one answer to everything, people who left early, empty cells | .000 everywhere |

| Files with copies | Said |
| --- | --- |
| Two amounts, everybody four times or twice | 1 / 1 / 1 / 1 |
| Three axes of 4 items, everybody twice | 1 / 1 / 1 / 1 |
| The same, 10% of the people twice | .000 / 1 / 1 / 1 |
| Five axes of 5 items, 6% of the people twice | .000 / 1 / 1 / 1 |
| Age, sex and 3 items, everybody twice | 1 / 1 / 1 / .000 |
| Two means of 4 items, everybody four times | .770 / .464 / .000 / .000 |
| 3 items alone, everybody twice | .040 / .000 / .000 / .000 |
| 3 items alone, 30% of the people four times | .000 / .000 / .000 / .000 |

## Limits

- On short scales alone copies cannot be told from chance, so nothing is said, as the last rows show.
- Fewer than 5 people entered twice are not said at the result. "My data" still lists them where a file has 8 columns of choices.
- A copy that got another number, name or time is another row, unless the number only counts the rows.
- The note is about the whole file, also where a result uses one group of it.
- Real twins of data, such as a machine that measures the same things in the same steps, would be said too. So the sentence says "if".
