# An SPSS file from an earlier study

Many researchers do not begin with a fresh Excel file but with a `.sav` that somebody worked on already: a student some years ago, or a statistician who was paid for it. Such a file holds more than answers. It holds the questions, scores that were calculated, items that were turned round, a choice of people, and sometimes letters that no program reads any more. An app that shows only its columns makes the person do that work again, or lets them use a wrong score without knowing.

## What the app does

1. **The letters.** An old Arabic SPSS wrote its texts in the letters of the computer and did not say which. They are read with Western letters then: "ÇáäæÚ" for "النوع". When the words of a file turn into Arabic words that way, the app reads it as Arabic and says so.
2. **The names.** SPSS has a short name for a column (`a1`) and the whole question beside it. The question becomes the name on every page and in every saved file, and the short name stands beside it. One press shows the short names instead.
3. **The scores.** The app looks for columns that are the mean or the sum of others, and calculates them again for every person. They are offered as axes, with their items, their turned items and the rule for people who left items empty. After that the reliability, the methods and the results chapter know what the score is made of.
4. **The mistakes.** A score is shown with a warning, and waits until the person has looked at it, when it counts a number such as 99 as an answer, when it takes an item as it was answered although the file has a turned copy of it, or when a sum left empty answers out.
5. **The choice of people.** SPSS keeps a choice of cases in `filter_$`, and a program that does not know it counts everybody. The app says how many people were chosen, and by which condition, and leaves the others out when the person wants that.
6. **Other files of SPSS.** Commands (`.sps`) and the old `.por` form are not read, and the message says which file to choose or how to make one.

## Rules

- A score counts as found only when its items give it again for at least 95 of 100 people, and at least 20 people have it. Its name or its place in the file is never enough. The people whose score differs are named by their rows.
- The app proposes and never decides: no axis, no missing value and nobody left out without a press.
- An axis is always a mean, from the lowest to the highest answer. For a score that is a sum the app says so.
- The items of an axis are the answers as people gave them, with the mark that an item is turned. A turned copy in the file is not an item of its own, and the app says so where it is chosen.
- The names on the page are for reading. Saved work goes by the short names of the file, so results, axes and repeats fit whichever names are shown. R scripts and saved `.sav` files have the short names too, with the questions as labels.
- Work from before this way of reading keeps the names it had.
- Two equal questions cannot both be a name. The first has it, and the other keeps its short name.

## Results with such a score

A score has a relationship with its own items, and with every other score that holds some of them, also when people answer by pure chance. The app said so only about scores that it made itself. Since 2026-12-29 a result says it about the scores and the copies that it finds in the file as well, in the same words: `part_of_whole` when all answers of one stand in the other, `same_answers` when only some do. It also says it about an arrow of PLS-SEM or CB-SEM between two axes with the same answers. No number and no decision changes (`overlapping_columns` in `data_analysis.rs`).

In 2,100 made-up files without any calculated column (20 to 200 people, 4 to 40 columns with answers of three, five and seven steps, yes and no, ages, amounts and marks) no column was taken for a score. In one of them, with 20 people and 40 columns, two columns were taken for copies because they held the same answers for everybody.

Where nothing is said, nothing was found, and that is no proof. What it is known to miss:

- **Scattered missing answers.** The search needs 20 people who answered all items of the file that could belong to a score. In 20 made-up files each with two scores, 38 to 40 of 40 were found with 100 people, 12 or 20 items and 5% missing, 25 with 150 people and 30 items, and 21 with 300 people and 40 items.
- A file with fewer than 20 people, or with hardly more people than items, and a score of about 200 items.
- A score whose items are not in the file, have more than 11 different answers (such as marks from 0 to 20), or came as words that were given numbers later.
- A score with weights or of standardised items, one that was brought to 0 to 100, a sum of means, a mean of means of means, and a mean of items and scores together.
- A score that was changed afterwards for more than 5 of 100 people, or that left out a number such as 99 which still stands in the file.
- An item of two answers, such as yes and no, that was turned round: it is not taken for a copy, because two such columns are often each other's opposite by nature.
- The scores of the file after two rows were joined to a pair, because the search is not repeated there.
- A difference of two columns that somebody calculated in the file.

Some relationships are not compared, for scores of the app neither, such as those between mediators in a row, between a factor and its moderator, and between a column that is held constant and the others. And of a mean and a sum of the same items one is called a part of the other, although they are the same thing twice.

## Code

`src-tauri/crates/core/src/file_scores.rs` finds copies and scores; `spss_file.rs` reads the letters and the names. `src/views/foundScores.ts` makes axes of them, and `src/views/ScoresInFile.tsx` shows them. `e2e/old_spss.py` writes an invented file as an old SPSS left it (`e2e/sav.py`), walks the whole way in Arabic and English, and compares the results with ones calculated apart.
