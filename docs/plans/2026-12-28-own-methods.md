# A method of one's own, with its source and one example

The app cannot have every method. For the rest there is a screen for any command of R
([how it works](2026-12-25-command-screens.md)). Until now such a screen said nothing about where its method comes from, nothing
showed whether it gives the right numbers, and it stayed on one computer: a thesis that was opened elsewhere had the result
and not the screen.

Now a screen can carry five things, and it stays with the thesis:

| | Who says it |
| --- | --- |
| What the method does | The person |
| Its source, such as a book with the page | The person |
| When it does not suit | The person |
| An example: a small table, and the numbers that the source prints for it | The person types it, the app runs it and compares |
| The versions of the library and of R that the example ran with | R |

## What the example proves, and what not

The example runs through the same command and with the same choices as the screen. Only its table and its columns are its own.
The app lists the numbers of the result with their places (`statistic / Quade F`, `summary / coefficients / Estimate / age`), the
person says which of them the source prints, and the app compares.

- **A printed number agrees** when the number of R, rounded to as many decimals, is the printed one: 3.83 stands for 3.829, and
  3.830 does not. `< .001` and `> .05` are read as they are written, and so are Arabic digits.
- **It fails** when one number is another one, when R no longer gives a number at that place, or when R stops with an error.
- **It is not clear** while a number that was written cannot be read, or stands without its place. Then nothing is said to agree.
- **It says nothing** about choices that it did not run with, and the page names them. That holds for how columns go in too: number codes that are
  groups in the example and amounts in the study are another test. How many columns there are is not compared.
- **It is old** when the library or R has another version now. The page names both versions and asks to run it again.
- It is one example. The app compares numbers; it did not read the source, and it says so in the same line.

None of these judgements is saved. The table, the expected numbers, what R gave and the versions are saved, and the
judgement is worked out each time (`standingOfCase` in `src/views/ownMethod.ts`), as with a locked plan.

## With the result

A result keeps the method as it was when the button was pressed, and says it on the page, in Word, in Excel, in PDF and in the page for
the browser: a method that the researcher added, its source, when it does not suit, what its example said, and what is missing. When the result
was calculated with another version than the example, that is said there too.

It never looks like an analysis of the menu. It is still the result of a script: it is called one, it says that the app did not check its
numbers, and the results chapter, the plan and the evidence pack treat it as before. The example itself is no result
of the thesis and does not enter the list.

## Nothing runs by itself

A thesis can come from somebody else, and a command of R can do anything that R can.

- Opening a thesis or a screen runs nothing. The screen and its example each run on their own button.
- A screen that this computer does not know shows its whole code first, with the code of the example. Before the person says that they
  read it, there is no button to run it, to save it or to move it to the script page.
  The code is wrapped and stands in its full length, so nothing of it is hidden to the side or below.
- A screen is known when one that would run the same is saved on this computer, or when the person let it in since the app was started.
  The comparison takes the command, all its boxes and what they hold, and the example. It does not take the name of the screen, so a known name
  opens nothing.
- What the file says about a run of the example is not repeated as a judgement. Until this computer saw a run of the
  example, the page says that it did not, and a new result carries no run from elsewhere.
- What cannot be shown as code does not come in: an example whose table cannot be read loses what its boxes were filled with.

## In the file

Two optional additions to `.tsout`, in formats 1 and 2: `screens`, and `screen` beside the result of a script. An older version opens the
thesis, does not show them, and keeps them when it saves. A screen that this version cannot read, such as one with a kind of box
that it does not know, stays in the file as it was. A thesis that holds only a screen counts as work: the app asks before it goes. It also asks before a screen takes
the name of another one, and before the only copy of a described method is deleted or closed. No number of an
existing analysis changes, so the calculation rules keep their number.

## Checked

`e2e/own_method.py` does it as a person would, with a method that the app does not have:

1. Quade's test, with the example of Conover (1999), which the help of R prints too: F = 3.8293 with 4 and 24 degrees of freedom,
   p = 0.01519. The script calculates both numbers without R, by the formulas of the book.
2. A number that the source does not print is noticed at once.
3. A made-up study runs through the same screen. F and p are compared with the script's own calculation.
4. The page and the Word file name the method, the source, the limits and the example.
5. A made-up library goes from version 1.0 to 1.1 and gives another number. The page first says that the version changed, and after the next run that
   the example failed.
6. A second computer opens the thesis: the screen is there, nothing has run, the code is shown, and the example gives the same after the
   person let it in. A screen with code far to the right and far below shows all of it, and one that no version knows stays in the file.

`ownMethod.test.ts`, `commandScreens.test.tsx` and `useOutputs.test.ts` hold the rules, among them 24 forms of a damaged or harmful screen.

## Limits

- One example for each screen, with at most 500 rows and 40 columns.
- The list has the first 200 numbers of a result. Columns of more than 50 numbers are not in it, and neither are the parts of a model that repeat its data
  (such as residuals, fitted values, weights, `x` and `y`).
- A command that needs the result of another command is not a screen, so it has no example either.
- The version is that of the library of the command and of R. A library that this one uses can change without a word.
- Someone who edits the saved file by hand can write any numbers into it, also beside a result. Running the example again shows it for the screen; the
  note beside a result says what the file says.
- The table of an example is saved in the thesis. The page asks to leave out answers of people from the study, and cannot check it.
