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

## Code

`src-tauri/crates/core/src/file_scores.rs` finds copies and scores; `spss_file.rs` reads the letters and the names. `src/views/foundScores.ts` makes axes of them, and `src/views/ScoresInFile.tsx` shows them. `e2e/old_spss.py` writes an invented file as an old SPSS left it (`e2e/sav.py`), walks the whole way in Arabic and English, and compares the results with ones calculated apart.
