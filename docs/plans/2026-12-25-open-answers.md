# Written answers, read by hand

For questions that people answered in their own words. It is a part of "Prepare the questionnaire".

## What it does

- The person reads each different answer once, writes the ideas that come back, and ticks them. An answer
  can hold several ideas. "None of the ideas" is a decision of its own.
- Each idea becomes a column with "mentioned" and "not mentioned", which every analysis can use like any
  other category. Counting the ideas gives a table with the share of the answers that were read.
- The words that most people used are listed. Pressing one shows its answers, also in other spellings of
  Arabic. It is a way to search, not a suggestion of ideas.
- A second person can read the same answers in a mixed order without seeing the first ticks. The two are
  then compared with the share of equal decisions and Cohen's kappa.
- The comparison is also an analysis of its own, "Do two people agree?", for any two columns of judgements
  (`readers.R`).

## Decisions

- The app never gives an idea to an answer, and the optional AI has no part in it.
- An answer that nobody has read, and a blank one, is missing. It is never "not mentioned".
- Deleting an idea takes the answers that had only this idea back to "not read".
- The saved decisions do not hold the words of the answers. They hold a short fingerprint (the first 12
  characters of SHA-256). This keeps the words out of files that are passed on, but it is not encryption:
  someone who guesses an answer can check the guess.
- In another data file, answers with the same words keep their ideas. New ones wait to be read, and
  repeating a result says how many there are.
- An R script made from a result does hold the words, because it repeats every step. Its data file holds
  them too.
- All the ticks of one reading are one step in "Go back in time", so they do not push older steps out.
- Names for the size of kappa (Landis and Koch) are shown as a convention.

## What was compared

| Compared with | What | Result |
| --- | --- | --- |
| `vcd` in R | kappa, standard error and interval for the film critics table in Agresti's book | equal to 10 digits |
| Python, written separately | the same table, standard error by the delta method | every digit in `checks.json` |

The package was used only to compare, and the app does not need it.

## Not covered

- More than two readers, weighted kappa for ordered choices, and ideas inside ideas.
- Marking a part of an answer; an idea belongs to the whole answer.
- More than 5,000 different answers or 60 ideas for one question.
