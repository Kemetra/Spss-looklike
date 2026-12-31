# Holding a whole chapter against agreed numbers

A results chapter that was calculated somewhere else can be held against the app, number by number: the app calculates the study, a clean R calculates it again, and `scripts/rehearsal/accept.R` compares every number that the chapter needs with the one that was agreed before. It uses R alone, runs on one computer, and sends nothing anywhere.

**State.** This has run on two made-up studies: pairs of people from one family, and one questionnaire with five hypotheses (`e2e/whole_program.py`). **The acceptance of the real chapter is BLOCKED / NOT RUN.** It needs the approved data, the approved plan and the approved numbers, which stay on the researcher's own computer and are never part of this repository. That both made-up studies pass says nothing about the numbers of a real thesis.

## The steps, on your own computer

The order matters. The list of targets and the agreed numbers are written, and `expected.csv` gets its fingerprint, **before you look at the numbers of the app**. A number that is copied from the app would only be compared with itself.

1. **Turn the assistant off** in the settings while the real answers are open.
2. **Make your inventory.** From the approved chapter and its approved outputs, count the tables and the figures yourself and write the two counts down.
3. **Copy** `scripts/rehearsal/blank.R` and `scripts/rehearsal/accept.R` into a folder of its own, outside the repository, and put a copy of the chapter (Word) there.
4. **Calculate the study in the app** by its approved plan, then save the evidence pack with everyone's answers in it (Results, More, "Evidence pack for your supervisor"). Unpack it into that folder, and **rename the unpacked folder to `pack`** (the app suggests the name "Evidence pack"). Do not read the numbers of the results, on the screen or in the pack. Open PowerShell **in the folder of step 3**, the folder that holds `pack`, and note the fingerprint of the pack's list of files at once: `Get-FileHash pack\manifest-sha256.txt`. Without it nobody can tell later whether somebody changed the pack and its list together.
5. **Get the blank list.** Give the files plain names (English letters, no spaces), such as `thesis.docx`. First tell PowerShell where R is. This is the R that came with the app; the `Rscript.exe` in the `bin` folder of any other R from version 4 on works the same way. The line holds until you close the window, so write it again in a new one.

   ```
   $R = "$env:LOCALAPPDATA\Thesis Studio\r-runtime\bin\Rscript.exe"
   & $R --vanilla blank.R pack thesis.docx blank.csv
   ```

   It writes one line for each table and figure whose caption it found, one for each number of the pack, spelled as `accept.R` needs it, and one, `W-preparation`, for [how the data were prepared](#how-the-data-were-prepared). It never writes or shows a number of the app, the number of people neither, and it never writes over a file. Compare its count of captions with yours, and add what is missing. It says how many paragraphs look like a caption and were not understood. It does not see a caption whose number Word makes from a numbered list, or one in a footnote or header.
6. **Fill it in** and save it as `expected.csv` (in Excel: "CSV UTF-8"). Take every number from the approved outputs. If Excel shows the whole list in one column, close it and open the file from an empty workbook with Data, From Text/CSV; in the window that opens choose "Do not detect data types", so that every column stays text. Excel can then put a line of its own above the headings, `Column1`, `Column2` and so on (`عمود1` in an Arabic Excel): you may leave it, `accept.R` passes over it. It passes over no other line above the headings: it stops, because a line of numbers may have been sorted up there. On some computers Excel saves with `;` between the columns, which `accept.R` reads too. Write every number with a point, such as `0.5`, also where your computer writes a comma: a number with a comma is not guessed at, and the command says how many lines have one.
   - For each number that the chapter needs, find its line by `analysis`, `title`, `table`, `row` and `column`. Fill in `label`, `expected`, `tolerance`, `source`, and if you like `claim`, and `kind` and `target` (copy the target from the line of its table).
   - In `settings` of that line, type each value from the approved plan in the place of its `?`: `people=?; request.method=?` becomes, for example, `people=186; request.method=pearson`. If the plan has a choice that the line does not name, such as a group, a weight, a control or gaps filled, write it in. [The settings](#the-settings-that-blankr-writes) are explained below, also how to fill them down for all lines of one result. Delete a setting that the plan says nothing about, but never `people`. A line with a `?` left never passes. A title with `(without ? people)` needs that number typed too.
   - On the line `W-preparation`, give it a `label`, [hold the preparation against the plan](#how-the-data-were-prepared), and write `yes` or `no` in `seen` and in `source` who looked at what. Without this line the end is INCOMPLETE.
   - Leave every other line of a number as it came, with its `?` and nothing filled in. It is not judged and not counted as passed; the command says how many there were.
   - Every line of a table or figure needs a `label`. Once all numbers of a table have their own lines with its `kind` and `target`, delete its line with `none`. Keep that line if some number of the table is covered by nothing. Never delete the only line of a target.
   - Add the lines that the pack cannot give: `script` lines, and numbers that `blank.R` said it left out.
7. **Keep its fingerprint**, so that nobody can say later that the numbers were fitted: `Get-FileHash expected.csv`.
8. **Compare**:

   ```
   & $R --vanilla accept.R pack expected.csv thesis.docx --sha256=FINGERPRINT --pack-sha256=FINGERPRINT-OF-THE-LIST --details=details.csv
   ```

   The thesis is optional.
9. **Read `details.csv` yourself.** It has the numbers of the study, so it stays with you. What the command prints has only counts and fingerprints, and can be shown to others. The pack itself is not changed: a copy of it is calculated in the temporary folder of R and deleted again.

A line that differs is a question and not a fault of either side: another data file, another rule for empty answers, another version of a package or another estimator all give other numbers. Change neither the thesis nor the tolerance to make a line pass. Find the reason and write it down.

## The columns of `expected.csv`

| Column | What it holds |
|---|---|
| `id` | A name of your own for the line, such as `4-2-H1-b`. No two lines have the same one |
| `label` | `confirmatory`, `exploratory` or `supplementary`, as the approved plan has it. They are counted apart |
| `cover` | `app`: the app calculates it from its own screens. `script`: an R script of yours does, and wrote a CSV file, usually on the page "R scripts" of the app. `person`: only a person can look at it, such as a figure, a page or a way of working. `none`: nothing does yet, so the line stays open and is counted |
| `analysis` | The kind of analysis, as `results.csv` in the pack writes it, such as `mediation` |
| `title` | The title of the result in the same file. It can stay empty when the pack has one result of this kind. For `script`: the CSV file, beside `expected.csv` |
| `settings` | What has to be true of the result, with `;` between, and always `people`: without it a line never passes, because nobody knows that it is about the same sample. For `app`: `people=186; plan=planned; request.method=pearson; code.seeds=20261229`. A value of `?`, as `blank.R` writes it, is never passed: the line is SETTINGS NOT CHECKED until you type the value or delete the setting. Every key of `settings.json` can stand here, with a point between the levels. Several values have a `+` between them. `people`, `plan` and `old` come from `results.csv`. `people` is a whole number above 0. Two numbers are compared as numbers, so `100000` is `1e+05`. A line that names the sample and nothing of the method can pass, and is counted apart: name the method too, such as `request.method`. For `script`: `people=186; clusters=12; draws=4096; enumerated=yes; seed=none`, where each key is a column of the CSV file and is compared with the cell in the same row, so let your script write these columns. Those are the values that `places.R` writes for 12 places. `file.sha256=...` is the fingerprint of the CSV file, and finds a file that was written again |
| `table` | The title of the table. It can stay empty when only one table has this row and column |
| `row`, `column` | The row and the column in `tables.csv`: `row_key` and `column_key`, or the words that are shown. For `script`: what stands in the first column, and the name of the column |
| `expected` | The agreed number, with a decimal point. `0,412` is not read |
| `tolerance` | How far the two can be apart. For a number printed with three digits that is 0.0005. For intervals from random samples it is wider, and the source should say why. The command counts the lines with a tolerance of more than a tenth of their number |
| `source` | Where the agreed number stands: the table, the page, the output. A line without a source is not judged |
| `claim` | The words of the thesis with this one number, such as `B = 0.476`, `t(184) = 2.31`, `27.1%` or `p < .001`. Its number has to be the expected one, as exactly as it is written there, and the words have to be in the Word file. It can stay empty; the command counts such lines. More about it below |
| `kind`, `target` | Can be left out, but then nothing is ACCEPTED, because the line `W-preparation` needs them. What the line is part of: `analysis`, `table`, `figure`, `claim`, `appendix` or `workflow`, and its name, such as `Table 4-7`. A line names both or neither. `Table 4-1`, `table 4.1`, `Table (4-1)` and the same in Arabic digits are one target. Write the headings `kind`, `target` and `seen` in small letters. The command then says for each kind how many targets passed out of all of them; a target passes only when all its lines pass |
| `seen` | Can be left out. Only for `person`: `yes`, `no` or empty. `yes` needs a `source` that says who looked at what. `analysis`, `table`, `row`, `column`, `expected`, `tolerance` and `claim` stay empty for such a line; with something there, nothing is compared |

**One number in each claim.** Of `B = 0.476, p < .001` make two lines, one for B and one for p. With two numbers nobody could say which one is meant. The whole claim has to have one of these forms: the name of a statistic with its number, or a limit. A claim with any other word is CLAIM NOT UNDERSTOOD and never passed, because a word such as "not" or "negative" can turn it round:

- A value, with its name or alone: `B = 0.476`, `B = -0.254`, `r (184) = .371`, `F(1, 184) = 26.4`, `χ²(2, N = 186) = 8.1`, `R² = .27`, `p = .031`. The degrees of freedom behind the letter of a test do not count. The name is not held against the column, so look at it yourself.
- A limit, only for a p, and held against the agreed number and the number of the app before it is rounded (an agreed number that is the limit itself, such as .050, is taken as rounded): with .0504 `p < .05` is not true, although a table prints .050. For a `script` line whose row says `draws`, a p of 0 means that no draw was as large, so a limit below 1 divided by the draws cannot be said: with 199 draws `p < .001` cannot, and `p < .005026` or `p < .05` can; with 1000 draws `p < .001` can. `p < .001`, `0.001 > p`, "less than", "أقل من", "أكبر من", and `significant at the .05 level` or `دالة عند مستوى 0.05`. With a denial, as in `غير دالة عند مستوى 0.05`, or with a sign on both sides, as in `p = 0.18 > 0.05`, it stays open: write `p > .05` or `p = 0.18` if the thesis has it.
- A percentage: of R squared (`27.1%` for .271; only the number, not "27.1% of the variance") and of a column of percentages (`43.5%` for 43.5). For another number of 1 or less it stays open.

Arabic digits are read, and a decimal comma after a leading 0, as in `0,37`; `3,48` stays open. A minus before the number, also with a space between, or as in some Arabic files right behind it, belongs to the number, so it has to be in the claim as well. What the sentence around a claim says, such as "a negative relation", is for the reader: the command does not judge it.

## The settings that `blank.R` writes

For each result it writes `people`, `plan` where the pack has a word for it, and each choice under `request` and `code` in `settings.json` of that result that has a value. It does not ask for a choice that stands empty (`null`, `[]` or `{}`), for `false` of a choice that this kind of analysis cannot make, for what the kind of analysis already says, for what changes only what is shown or drawn or for what says how the R code of the pack was checked. It asks for `request.method` only for correlation, partial correlation and a correlation tried again, because the app writes one for every analysis.

**If the approved plan has a choice that the line does not name (a group, a weight, a control, gaps filled), write it in.** When the app did not make that choice, the line is then OTHER SETTINGS. A choice that stands empty in the app and is not written in is not compared. A setting that `blank.R` asks for and that you delete is not compared either: the command says how many lines leave one out.

The table below is not the whole list: an analysis can have keys of its own, and any key of `settings.json` can be typed, with a point between the levels. Spaces round `=`, `;` and `+` do not matter. Capitals do not matter in the names of the settings in this table, or in words that are chosen from a list, such as `pearson`, `planned`, `true` or `webb`. They do matter in a column, such as `V3`, and in words of your study, such as the name of a group. `none` stands for what `settings.json` writes as `null`, `[]` or `{}`. A column is written as `settings.json` writes it: `V3` is the third column of the data file. Several values have a `+` between them. Where `settings.json` has a list of groups of things, such as the constructs of a model, each group has its number after the name of the list, counted from 1: `request.structure.constructs.1.items=V1+V2; request.structure.constructs.2.items=V3+V4+V5`, and the same for `request.missingCodes.1.column` and `request.missingCodes.1.value`. The title of a result can be your own, so the chosen columns are asked for too.

| Setting | What it asks | What to type |
|---|---|---|
| **The sample and the plan** | | |
| `people` | How many people the number is about | A whole number above 0. Never delete it |
| `plan` | How the result stands beside the plans that were approved in the app | `planned`: as approved, before any test of these data. `late`: as approved, when tests of these data were there already. `changed`: something is not as approved. `exploratory`: there was a plan, and this is not in it. `outside`: a kind of analysis that no plan of the app can hold. `before`: calculated before any plan. `unknown`: the plan is from an older version. `broken`: the text of a plan was changed outside the app. Delete it if your approved plan is not one that was approved in the app |
| **Who is counted** | | |
| `request.completeRows` | Whether only people who answered every chosen column count | `true` or `false` |
| `request.missingCodes.1.column` and `.1.value`, then `.2` and so on | Numbers that mean "no answer" | The column and the number |
| `request.only.column`, `request.only.text` | The one group that the analysis was run on | The column and the answer |
| `request.leaveOut` | Rows that were left out. For a result of one group of a run group by group, these are the rows of everybody else | The numbers of the rows, with `+` between them |
| `request.details.fillMeans` | Whether gaps are filled with the mean of the column | `true` or `false` |
| **The columns** | | |
| `request.variables`, `request.outcome`, `request.group`, `request.second` | The chosen columns | The columns |
| `request.event` | Logistic regression and the like: the answer whose chances are asked about | The code, and not its label. Where the file has numbers, it is the number in the file, such as `1`. Where the file has words, such as `Yes` and `No`, the app numbered them itself: `code.R` of the result shows the number, as in `"V1=2" = "Yes"` |
| `request.categories` | Columns of numbers that are taken as categories | The columns |
| `request.model`, `request.structure`, `request.map`, `request.theories` | A model, constructs, a drawing of causes or two theories | The keys under them, such as `request.model.focal`. In `request.structure.paths` each arrow is two numbers, from and to, and **here the constructs are counted from 0**: with Trust, Climate and Effort in this order, the arrows Trust to Climate, Trust to Effort and Climate to Effort are `0+1+0+2+1+2`. `moderations` (from, by, to), `rests` and `parts` count the same way |
| **The method** | | |
| `request.method` | Which correlation | `pearson`, `spearman` or `kendall` |
| `request.ranks` | Whether ranks are compared instead of averages | `true` or `false` |
| `request.robust` | Whether the standard errors allow uneven spread (HC3); for people inside places, whether the errors go by place | `true` or `false`. It changes numbers in regression, regression in steps, two factors, people inside places when they have factors, mediation and moderation, and in what is asked, checked or tried again about a regression or such a model. For these it is written when it is `false` too |
| `request.model.serial` | Mediation: whether the mediators act in a chain | `true` or `false` |
| `request.factoring.count`, `.rule` | Looking for axes: how many, or what finds the number | A number; `parallel` or `eigenvalue` |
| `request.factoring.extraction`, `.rotation` | Looking for axes: how they are taken out and turned | `axis` or `components`; `promax`, `oblimin`, `varimax` or `none` |
| `request.paired` | Whether two columns of categories are one question asked twice of the same people | `true` or `false` |
| `request.scheffe` | Whether Scheffé's comparisons are shown too | `true` or `false` |
| `request.further.split`, `.times`, `.others`, `.count` | Choices of some later analyses | `true` or `false` for `split`; otherwise the values |
| **Small choices** | | |
| `request.details.level` | The level of the intervals instead of 95 | `90` or `99` |
| `request.details.oneSided` | Whether the test is one-sided | `true` or `false` |
| `request.details.seed`, `.samples`, `.corrected` | The start and the number of the random samples, and whether their interval is corrected | The numbers; `true` or `false` |
| **Seeds of the R code** | | |
| `code.seeds` | The numbers that the random draws of the code start from | The number. Where your plan names none, the app used its own, 20251225: type that |

A choice that was not made is often not in `settings.json` at all. The app leaves out what is as it does by itself, and these can still be asked for: `false` for `request.details.aroundMean`, `contrasts`, `shape`, `corrected`, `oneSided`, `factorScheme`, `fillMeans`, `ordered` or `everyone`; `request.details.level=95` for an analysis that has intervals; `request.details.seed=20251225` and `request.details.samples=5000` for mediation, PLS-SEM and CB-SEM where the intervals come from random samples; and `request.factoring.rule=parallel` where no number of axes was typed. Any other key that is not there makes the line OTHER SETTINGS.

All lines of one result have the same `settings`, and their `id` starts the same way, such as `r03-`. Fill in the first of them. Then, in Excel, select that cell together with the cells under it up to the last line of the result, and press Ctrl+D. Do not drag the small square at the corner of the cell: Excel can count the last number up.

## How the data were prepared

Reversed items, the number of answers that a score needs, codes that mean "no answer" and the way the file was read all change numbers, and no setting says them. `blank.R` writes one line for them, `W-preparation`, and nothing is ACCEPTED without a passed line of `cover` `person`, `kind` `workflow` and `target` `Preparation`: a person has written `seen` as `yes` with a `source`. Without it the end is INCOMPLETE, and the command says what is missing. Hold these against the approved plan, without reading the numbers of the results:

| What to hold against the plan | Where the pack shows it |
|---|---|
| Who is included: rows left out, one group only | `preparation.left_out` in `results/NN/settings.json`, and `request.only` |
| Reversed items, and which items make each score | `preparation.scales` in `settings.json`: `items` and `reversed`. The codebook (`codebook/`, column `made`) says in words what each score was made from |
| How many answers a score needs | `preparation.scales`: `minAnswered`, such as `0.8` for 80%. The codebook says it in the column `made` |
| Codes that mean "no answer", and other changed codes | The column `no_answer` of the codebook, and `preparation.no_answer`, `codes`, `changed_answers` and `order_of_answers` |
| Which row is which person of a pair | `preparation.two_people`, and the column `role` of the codebook |
| How the file was read, such as a decimal comma or where the headings stand | `data_file.reading` in `settings.json` |

The keys, and the headings of the codebook, are in English. Do not take the number of people for your line from `settings.json`: it comes from the plan.

## What comes of a line

| Word | Meaning |
|---|---|
| PASS | The settings are as said and name `people`, the number is within the tolerance, a clean R gave it again, and the claim has the number and is in the thesis |
| PASS (R SCRIPT) | The same for a `script` line, except that nothing calculates the number again. It counts as passed, and is never mixed with what the app calculated |
| SEEN BY A PERSON | A `person` line with `seen` = `yes`. It counts as passed, on a line of its own |
| REFUSED BY A PERSON | A `person` line with `seen` = `no`. It is wrong |
| DECISION DIFFERS | The number is within the tolerance, and yet the conclusion is another one: of the agreed p and the p of the app one is below .05, .01 or .001 and the other is not (an agreed number that is the limit itself, such as .050, is taken as rounded), or an estimate has the opposite sign. It stays open: read both and decide |
| DIFFERS | The number is further away |
| OTHER SETTINGS | The result was calculated in another way than the line says, so the number was not compared |
| NOT FOUND, AMBIGUOUS | No result, or no number, or more than one fits the line. Also AMBIGUOUS: a title, table, row or column that a spreadsheet would read like another one, such as `1.10` and `1.1` |
| CLAIM HAS ANOTHER NUMBER | The app has the expected number, and the words of the thesis say another one |
| CLAIM NOT IN THESIS | The number is right, and the thesis does not have these words |
| NOT CALCULATED AGAIN | The number is right, and the pack has no code that gave it again. The app says in the pack why a result has none. For the p in a table of correlations name the row of the pair in the table of details, whose numbers all come out again |
| NO REFERENCE, NOT COVERED, CLAIM NOT UNDERSTOOD, CLAIM NOT CHECKED, RESULT IS NO EVIDENCE, SETTINGS NOT CHECKED | It could not be judged. It is never counted as passed. A line of your own with nothing filled in is NO REFERENCE |

It ends with **ACCEPTED** only when every line passed (PASS, PASS (R SCRIPT) or SEEN BY A PERSON) and a clean R gave again every number that the pack has code for. One wrong line, or a pack that is not as its list of files says, is **NOT ACCEPTED**; no code of such a pack runs. It also counts the lines whose result is marked as old or is not as planned: these can pass, so look at them. A confirmatory line never passes on a result that is no evidence, because its model came to an impossible solution, its rows go together, or a warning leaves the question not settled: it is RESULT IS NO EVIDENCE. Averages and counts of such a result can pass, and so can the other lines; they are counted. A line that could not be judged leaves it **INCOMPLETE**, and so does a list in which no number was compared.

## A regression for people inside few places

`scripts/rehearsal/places.R` is a ready script for a linear regression of people inside few places, such as regions or branches. It gives errors that take each place as one piece (CR2, with Satterthwaite degrees of freedom) and a restricted wild cluster bootstrap. Neither is in the menu for a plain regression. Open it on the page "R scripts", fill in the block at the top, and run it on your file. Save `places.csv` beside `expected.csv`: its lines are `script`, with the file name as `title`, the coefficient as `row`, and a heading such as `p_boot` as `column`. Each row also says how many people and places there were, the model (`result`, `factors`, `controls`, `categories`, with `+` between names, and `fixed`), the weights, the draws and the seed, so that `settings` can ask for them. With Rademacher weights and so few places that 2 to the power of their number is no more than `draws` (13 places or fewer for 9999), it uses every pattern of +1 and -1 once instead of random draws: the row then says `draws` = that power (4096 for 12 places), `enumerated` = `yes` and `seed` = `none`. With more places it says the `draws` and the `seed` that you filled in, and `enumerated` = `no`. A column whose name has `;` is refused, because `;` separates settings. A `p_boot` of 0 means that no draw was as large as what was found, not that p is 0: it is below 1 divided by the draws, and a claim of a limit under that does not pass. It gives no bootstrap interval, and tests one coefficient at a time. `scripts/rehearsal/check_places.py` holds it against clubSandwich and a second calculation in Python.

## What the made-up studies show

| Study | Method and design | Held against | On its way |
|---|---|---|---|
| Pairs: 70 families, a mother and a father in each, both languages | Two regressions, one for each person of a pair, with the partner's answers as predictors | One model of both people at once, `gls` of the package nlme: 16 numbers | Plan, warning about rows that go together, results, chapter in Word, sentence of the thesis, pack |
| One questionnaire of teachers, in Arabic | Pearson correlation, mediation, and Cronbach's alpha of three axes | numpy, without any code of the app: 5 numbers | The same, from a written research plan |

In both, a changed number, other settings, a missing row, another number in the sentence, a sentence that the thesis does not have, a changed file of expected numbers, a changed pack and foreign code in the pack are each planted, and each stops the acceptance.

Other methods are held against other programs in a check of their own; [the verification matrix](VERIFICATION-MATRIX.md) says for each kind of analysis what it was compared with.

## Limits

- **NOT RUN:** the comparison on Windows itself. It was run with R 4.3 on Linux, in a UTF-8 and in a plain C locale.
- On some Windows computers, names with Arabic letters do not reach R reliably as arguments of a command. So open the terminal in the folder of the files and use plain names, as in the steps. The test runs the two commands that way, in a folder with Arabic letters.
- It finds a number by its place. It does not judge whether the plan suits the question; that stays with the researcher and the supervisor.
- A pack that was changed together with its list of files is only found with `--pack-sha256`.
- A claim is found by its words anywhere in the main text. Footnotes and endnotes are not read, and text that only a style hides counts as text. Whether the sentence around it says the right thing is what "Check the numbers in my thesis" looks at.
- Results of your own R scripts are not in the pack with their numbers. Their lines are `script`: the command reads the CSV file that lies beside `expected.csv`, and nothing calculates it again. `people` and the other settings are what the script wrote into that file, not something that was checked against the data, and `file.sha256` only says that the file did not change since you wrote its fingerprint down.
- A `person` line is as good as the person who looked. The command holds only that `seen` says `yes` and that `source` is not empty.
- Targets are what `expected.csv` lists. A table or a figure that has no line is not counted as missing. `blank.R` lists the captions that it finds; hold them against your own count.
- `blank.R` leaves out tables with a line for each person, results that only join other results, two results with the same kind and title (give each its own title in the app), and numbers that no row, column and table title tell apart, such as the p and N in a matrix of correlations. It also leaves out a number that could only be named by words that a spreadsheet writes back in another way, such as a date, `TRUE`, `007` or `1.10` (where the row has another name, that one is written). It says how many.
- `blank.R` knows captions that begin with Table, Figure, Fig., Chart, Exhibit, جدول or شكل and a number or a Roman number. Another paragraph that is numbered or styled as a caption, or one of which only a part was understood, is counted as not understood. After a dash with spaces, the digits belong to the number where Word's numbering field shows it, or where a colon, a full stop, a bracket or the end follows: `Table 4 - 2: Means` is Table 4-2, `Table 2 - 12 items` is Table 2. A paragraph that is neither, and begins with other words, is not seen at all.
- **The order of several values counts**, and the app keeps the order in which they were chosen. For predictors, items and constructs the calculation is the same: `V3+V4` for `V4+V3` is OTHER SETTINGS all the same, so look at `request` in `settings.json` of the result, see that they are the same columns, and type them in its order. For mediators in a chain, measurements over time, and from and to in an arrow, the order is part of the analysis: another order there is a real difference, so do not change the line.
- A setting that the app left at its default is not asked for. If the plan has another level, seed or number of samples than the app usually takes, write it into the line.
- `accept.R` cannot see whether you looked at the numbers of the app before the fingerprint. That rests on you.
- An estimate agreed as exactly 0 has no sign, and DECISION DIFFERS looks only at .05, .01 and .001.
