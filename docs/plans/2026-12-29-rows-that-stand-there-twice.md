# Rows that stand there twice

When a file was put into itself, or a part of it was entered twice, every test takes the copies for other people. Thirty made-up people with r = .238 have p = .20; the same thirty, each four times, have the same r and p = .009. The page "My data" compared rows only in 8 or more columns of choices, so a file with two scores said nothing.

## The rule

`copies` in `data_check.rs` compares whole rows, in every column that could tell people apart. Left out are:

- the columns that the app made, and those with one answer in every row;
- a number that only counts the rows, such as 1, 2, 3, upwards or downwards, also after somebody was left out;
- what a survey program notes of a reply, such as its time or how long it took. A name, an address or a number of a person stays, because it does tell people apart: where everybody has another one, no two rows are equal and nothing is said.

A choice that was ticked or left empty counts as an answer. At least two columns are needed, and a row with half of them empty is not compared.

Equal rows are said in two cases:

1. **The whole file was multiplied.** There are 10 different rows or more, and at least 90% of them stand there equally often, twice or more.
2. **A part was entered twice.** At least 5 different rows come back and their copies are 5% of all rows or more. Rows with one answer to nearly everything do not count. Then three questions keep short scales quiet:
   - **Would chance bring as many?** Pairs that differ in one column only show how many equal pairs to expect. At least three times as many have to be there.
   - **Do the equal rows have neighbours?** Where many people give the same answers by chance, others give nearly the same. At most a third of the rows that come back may have such a neighbour. A column of amounts is not asked, because hardly anybody shares an amount.
   - **Do they have neighbours in two columns, but none in one?** Then the columns depend on each other: in a ranking two places change together, and a mean changes with an answer in words. If more than half of the rows that come back have such a neighbour, and fewer than half as many people differ in one column as columns bring that do not depend on each other, nothing is said.

In the first two questions a column that follows from others is left out: a mean, a sum or a percentage beside what it was calculated from, a grade beside the mark, the price of a product. With it nobody would differ in one column alone, and chance would look like copies.

It is only a note (`rows_repeat`), at the result and as a reason beside a decision: how many rows repeat an earlier one, what that would mean, and that "My data" shows them. The answer stays, no number changes, and nobody is left out by the app. It is said where the analysis takes every row for another person. Whoever said that the rows are the same people at another time, or two of a pair, is told of that instead.

"My data" shows at least the rows that the note counts. It can show more, because in a file with 8 columns of choices or more it also lists people who are equal in those alone. A group that already stands under "Repeated answers" or "One person in the file twice" is not listed again.

## How often it speaks

The share of 1,000 files (200 with 2,000 people) of 40 / 120 / 400 / 2,000 rows. `cargo test --release --test repeated_rows_tests -- --ignored --nocapture` counts it again in the app itself. A small part of the count runs with the other tests.

| Files without any copy | Said, though wrong |
| --- | --- |
| A mark and its grade, nothing else | .047 / .000 / .000 / .000 |
| Weight, height and body mass index | .000 / .001 / .000 / .000 |
| Two axes of 3 items in words, 2 means and the total | .000 / .001 / .000 / .000 |
| 70 other kinds: 3 to 25 items in numbers or words, yes or no, ticks and their number, means, sums, turned items, rankings, products, age and sex, marks, amounts, one answer to everything, people who left early, empty cells | .000 everywhere |

| Files with copies | Said |
| --- | --- |
| Two amounts, everybody twice | 1 / 1 / 1 / 1 |
| Two amounts, everybody four times | 1 / 1 / 1 / 1 |
| Two amounts, 20% of the people twice | .945 / 1 / 1 / 1 |
| Three axes of 4 items, everybody twice | 1 / 1 / 1 / 1 |
| The same, 10% of the people twice | .000 / 1 / 1 / .985 |
| The same with three means and the total, everybody or 20% twice | 1 / 1 / 1 / 1 |
| Five axes of 5 items, 6% of the people twice | .000 / .999 / 1 / 1 |
| Age, income with cents, satisfaction, 10% of the people twice | .000 / 1 / 1 / 1 |
| The same, 80% of the people twice | .002 / 1 / 1 / 1 |
| Sex, age and three means of 4 items, 10% of the people twice | .001 / .527 / .916 / .000 |
| 10 items in words and their mean, 10% of the people twice | .062 / .989 / .595 / .000 |
| Age, sex and 3 items, everybody twice | 1 / 1 / 1 / .000 |
| Two means of 4 items, everybody four times | .704 / .473 / .000 / .000 |
| Sex, class and a score, 40% of the people twice | .184 / .716 / .000 / .000 |
| 3 items alone, everybody twice | .045 / .000 / .000 / .000 |
| 3 items alone, 30% of the people four times | .000 / .000 / .000 / .000 |

## Limits

- On short scales alone copies cannot be told from chance, so nothing is said, as the last rows show. The more people a file has, the more of them are alike by chance, so in files of thousands this is also true of sex, age and a few means.
- In a file of about 40 rows with only a mark and its grade, the note is wrong about once in 21 files.
- Fewer than 5 people entered twice are not said at the result. "My data" still lists them where a file has 8 columns of choices.
- A copy that got another number, name or address is another row, unless the number only counts the rows. A code of 16 or more letters and digits that a program could have written counts only under a name that says it is a person's.
- The note is about the whole file, also where a result uses one group of it.
- Whether a column follows from others is seen in the first 2,000 rows, and only for sums and means of numbers and for columns that go together one to one. Other dependence is seen only by the question about two columns, so a file where one answer always changes three columns or more, and nothing else, can still be told wrongly.
- Two readings that agree almost perfectly count as one column. A file with nothing else says nothing.
- Real twins of data, such as a machine that measures the same things in the same steps, would be said too. So the sentence says "if".
