# Who has answered so far (R3-D2)

**What was missing.** While a questionnaire is open, the app counted rows. A study of pairs needs whole pairs, and 60 rows can be 30 pairs or 60 single halves. Nothing stood beside the number of people who were asked, so a place that never answered was not seen until the analysis.

**What there is now**, in "Follow the responses", under the count:

1. The person says which column holds the code of the pair, which one says who of the two answered, and which one holds the place. Each is optional.
2. They write how many are on their list (eligible) and how many got the questionnaire (invited), for all and for each place. A place from which nobody answered can be added by name.
3. The page shows whole pairs, single halves by side, the share that answered, and a list to read before collecting stops. Each line says **fits**, **look at this** or **cannot be judged**.

## Rules

- **Without a number there is no share.** The page says "cannot be judged". It guesses no total, also not from the sum of the places.
- **Numbers that contradict one another give no share either**, and are named: more answers than questionnaires, more questionnaires than people on the list, places that do not add up to the total. When the places contradict the total, no place shows a share.
- **Pairs are set beside pairs, and people beside people.** With a column for pairs the numbers of the person are numbers of pairs. Both sets are kept, so no number changes its meaning.
- **Every code is counted once:** whole, one half, one role twice, more than two answers, or a role that is not clear. Only the first is a whole pair.
- **Without the two roles** two answers count as a pair, and the page says that two answers of the same side would look like one.
- Codes that differ only in writing (`P-04`, `p4`) stay two codes and are counted. A pair in two places is whole and belongs to neither place.
- A row is no answer when everything is empty beside an e-mail address and the chosen columns for pair, role and place. Another column that is filled, such as a name, still makes it one.
- **Nobody is named.** Only counts, and the names of places and roles, leave the file: no code, no address, no row. A column is only offered for places when its answers stand there three times on average and none holds an `@`. The page does not say whom to write to.
- **Nobody is left out** of the file by this page, and there is no mark for the study. A low share is shown, not judged; "Who is missing?" compares people.
- When the code of the pair is also what tells that somebody answered twice, the second half of each pair would be left out on adding. The page names this.

## Limits

- Pairs only, no families of three. One row is one person: a file with both people in one row shows nothing about pairs.
- The numbers of those who were asked are taken as they are written. The app has no list of people, and cannot see that a questionnaire never arrived.
- A place is not offered while the file is small, or when there are more than 60. A column of names that come back three times on average, such as the name of a supervisor, or the codes of families of three, is offered, and shown if it is chosen.
- What the person wrote is kept with the followed questionnaire on this computer, and is no part of a thesis file. An older version of the app drops it when it saves its own list.
- Each change of a column or a role reads the file again, one reading at a time. With 100,000 rows and 48 columns that took half a minute in a build for developers; the installed app was not measured.
- No share gets an interval: these are the people of one list, not a sample of them.

## Where it is

`coverage.rs` (counts), `coverage.ts` (comparison with the numbers of the person), `i18n/coverage.ts` (sentences), `CoveragePanel.tsx` (the page). Tests with planted mistakes: `coverage_tests.rs`, `coverage.test.ts`, `e2e/coverage.py`.
