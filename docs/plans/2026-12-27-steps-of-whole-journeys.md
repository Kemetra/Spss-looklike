# How many steps a whole study takes

Item B6 of the roadmap: count first, then repair. This page has the numbers from opening a file to the saved thesis
that is opened again, for four made-up studies, an empty app and four things that go wrong. No page of the app was
changed for it. The repairs at the end are a proposal, in the order of what they are worth.

`python e2e/journeys.py` walks every journey in both languages and counts again. After a repair, compare with the
table here. A repair that changes the way itself needs a script that walks the new way. It takes about three and a half minutes, and stops with a picture when a journey no longer reaches its end.

## The journeys

| Journey | What the person does |
| --- | --- |
| questionnaire | 160 students, answers in words, two axes, one question worded in reverse, one age of 230. Three analyses, three hypotheses, the chapter in Word, the thesis saved and opened again |
| pairs | A manager and a deputy in each of 60 branches, one under the other. Two axes, both people in one row, a comparison and a correlation, two hypotheses, then as above |
| supervisor | The finished questionnaire comes back: leave out everybody below 20. By hand, without the assistant |
| model | 12 axes, 18 arrows (PLS), a hypothesis for each arrow, then as above |
| empty | From eight pages of an app without a file, to the window that opens one |
| wrong | A file that is no table; a column where everybody gave the same answer; a folder that is gone; data that moved |

Each time after opening the thesis again, in an app that knows nothing, every table is compared with the one before.
They were the same in all journeys.

## The numbers

Window of 1366 x 768. Both languages gave the same counts, so one number stands for both, and two numbers are
English / Arabic.

| Journey | Steps | Out of view | No way on | Missing thing not named | Errors shown | Cautions shown | App, seconds | Hands, seconds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| questionnaire | 40 | 8 | 0 | 1 | 1 | 0 | 7 / 7 | 108 / 108 |
| pairs | 39 | 10 | 0 | 2 | 1 | 0 | 5 / 5 | 107 / 106 |
| supervisor | 18 | 1 | 0 | 0 | 0 | 1 | 3 / 3 | 60 / 56 |
| model | 47 | 8 | 0 | 1 | 0 | 0 | 22 / 23 | 127 / 127 |
| wrong | 27 | 3 | 0 | 0 | 4 | 1 | 3 / 3 | 73 / 73 |

- **Steps:** each press, tick, choice from a list or text written. The file window of Windows counts as one more.
- **Out of view:** the next thing to press was not on the screen, so the person had to scroll and look for it. Something else that lies on top of it counts too.
- **No way on:** a dead end. The shortest way had to leave the page by the menu, because the page has no button to the
  next step.
- **Missing thing not named:** the analysis cannot run yet, and the page says only "Complete the choices above this
  button first."
- **Errors:** the one in the first two journeys is the useful question whether an item is worded in reverse.
- **App:** waiting for the app, in a debug build, so the installed app is faster. It differs a little each time.
- **Hands:** an estimate by the keystroke-level model (Card, Moran and Newell, 1980): deciding, pointing, pressing and
  writing. Scrolling, reading and thinking about the study are not in it, so a real person needs much longer. It is good for
  comparing two versions and not for telling somebody how long it takes.

These are the numbers before any repair. After all ten repairs, on 28 December 2026:

| Journey | Steps | Out of view | Missing thing not named | Hands, seconds |
| --- | --- | --- | --- | --- |
| questionnaire | 40 → 39 | 8 → 7 | 1 → 0 | 108 → 106 |
| pairs | 39 → 36 | 10 → 9 | 2 → 0 | 107 → 98 |
| model | 47 → 48 | 8 → 8 | 1 → 0 | 127 → 129 |
| wrong | 27 → 26 | 3 → 3 | 0 → 0 | 73 → 70 |

"supervisor" and "empty" have the numbers that they had. "wrong" shows three errors instead of four. "model" has one step more, because the way before was a short cut: it
passed over the 12 axes that the page asked for, two presses each. Whoever followed the page needed 24 presses for them,
and needs one now. The gain in steps is small elsewhere too. What the first four repairs are worth is that nothing misleads any more.

**The empty app.** The window that opens a file is one press away on Start, Thesis map, My data and Analysis, and two on
Output, Thesis and R scripts. The Plan page has no way to a file. It needs none: it is for the time before the data.

**What goes wrong.** Each of the four is said in plain words, names the way out, and the saved results are the same afterwards.

| What went wrong | Steps until the person is on the way again |
| --- | --- |
| The file is no table | 3 (open the right file) |
| Everybody gave the same answer | 4 (another column) |
| The folder for the thesis is gone | 2 ("Save in another place") |
| The data moved | 2 (show the file); it was 3, with a second message on the way |

## What was found: ten repairs

First what can mislead, then what costs steps. All were seen in both languages, but the eighth only in English. The last column says how to see that a repair worked.

**Done:**

- **1.** Each analysis has only the columns of its own places, also when the app looks whether it was run already. An
  analysis that no plan can name, such as PLS, is called as its result is. "supervisor" fails if a foreign name comes back.
- **2.** The button before the questionnaire leads to "How were these answers collected?" while nobody has answered it.
- **3.** "Check the data" says when several rows have the same branch, person or place, with a button to that question.
- **4.** Once a question has its answer, the next one from the list, the chooser or the search begins without its columns.
  One press takes them again. "pairs" has no press on "Clear".
- **5.** The page says how many columns or axes are still missing, and which axes have no arrow. "Missing thing not named" is 0 in every journey.
- **6.** One press makes all suggested axes of which everything is known. An axis waits for the person, by name, when an
  item goes against the others or hardly goes with them, when R cannot tell, when the answers do not show where the scale
  begins and ends, when a 99 stands among them, or when the name is a whole question.
- **7.** Where two people or two times stand in one row, the comparison offers the two halves of each axis: one press for two ticks.
- **8.** "Deputies" and "deputy" are one word. "pairs" matches 2 of 2 in English too.
- **9.** The notice names the missing file, and "Show where it is" opens the file window. Whoever closes the window stays
  where they were, with the notice. Not repaired: whoever chooses another file gets a warning, but that file has then taken
  the place of the missing one in the list of data files. "wrong" has one data file and always chooses the right one, so it
  cannot show this.
- **10.** The box lies above the notices.

| | Repair | What happens now | Where | How to see that it worked |
| --- | --- | --- | --- | --- |
| 1 | Name an analysis by its own columns | After the supervisor's change, a correlation of two axes is called "Satisfaction, Year, Satisfaction, Ease of use". Two of the names are left from the comparison before. The numbers are right, and Output names the result rightly. The wrong name is on the page that lists what was changed | `partsOf` in `src/views/assistantPlan.ts` gives the outcome and the group of any kind | The journey "supervisor" finds no such name |
| 2 | Lead to "How were these answers collected?" | The page says that the right analysis depends on this question, and the button before it jumps past it to the axes. Whoever goes on from there can miss it. For rows that share a branch, a correlation says only beside its result that it looks surer than it is | `goPrepare` in `src/views/DataAnalysisView.tsx` | The question is in view after the button; one "out of view" fewer in "questionnaire" and in "pairs" |
| 3 | Say on "Check the data" that rows belong together | "We found nothing unusual" for the file of pairs, while the next page has noticed that branches repeat | The findings of "Check the data" | The file of pairs shows it there, with a button to the question |
| 4 | Begin a new question without the columns of the last one, or say that they are there | After the paired comparison its two columns are still chosen in the correlation. Adding two gives a table of four, and the app then offers this table for the wrong hypothesis | The choices kept from one kind of analysis to another | No press on "Clear" in "pairs": 38 steps |
| 5 | Name what is missing beside "Run the analysis" | "Complete the choices above this button first." for correlation, for the same people measured more than once and for PLS. Other analyses do name it | `still.rest` in `src/i18n/dataAnalysis.ts` | "Missing thing not named" is 0 |
| 6 | Make all the suggested axes with one press on My data, and lead on from there | The page offers 12 axes one by one, two presses each, and the button at the end of the page to the analyses is gone until they are made. The one that is left stands far up, out of view. The PLS page makes all 12 with one press, but nothing on My data says so | The suggested axes in `src/views/PreparePanel.tsx` | One "out of view" fewer in "model". A person who follows the page saves more than 20 presses, which the journey does not count, because it takes the short way |
| 7 | Offer the two columns that belong together | Right after two people are put in one row, the comparison lists 31 columns, and the person looks for the two halves of one axis | "Same people measured more than once" | Two ticks become one press |
| 8 | Know a word in another form when results are matched with hypotheses | "Managers and deputies differ in trust" is not matched with "Trust (Manager), Trust (Deputy)". In Arabic the same hypothesis is | The matching of hypotheses in the Thesis page | "pairs" matches 2 of 2 in English too |
| 9 | Let "Show where it is" open the file window | It opens the Analysis page, which says "The file was not found" and has a second button with the same meaning | `src/components/ThesisNotices.tsx` | 2 steps, and one error fewer in "wrong" |
| 10 | Keep a passing notice off an open box | "survey is open now." lies over the lower half of "Ask or change" for up to 12 seconds | `.thesis-notice` in `src/styles/ease.css` and `.rq-pop` in `src/styles/thesis-map.css` have the same height | The box is whole when it is opened right after a thesis |

Seen, but not worth a place among the ten: after "Use this file" the page opens a little scrolled; "Save the axis" and
"link it to its hypothesis" lie below the edge of a small window; the 18 arrows of the model need 8 folds and 18
ticks, which is what a model of this size asks for.

## What was good

All 18 hypotheses of the model and the 3 of the questionnaire found their results by themselves. The supervisor's change
needs 14 steps from the closed thesis to the new chapter in Word, and repeats every analysis with one press. Both languages are
equally long.

## Limits

- The journeys take the shortest way that was found by walking them by hand. A new person takes detours, which a
  script cannot count. Only watching people can, and nobody was watched.
- Pressing with a mouse in one window size. The keyboard and screen readers were not tried; for what a program can see of them, read on below.
- "Out of view" looks at the middle of the thing to press, so something that is half covered counts as seen. That is why
  repair 10 is in the list and not in the table.
- The short fixed pauses of the script are not in the seconds of the app.
- A caution that comes and goes between two steps can be missed.

## Barriers: what axe-core finds

`python e2e/barriers.py` lets axe-core look at every page of an empty app, at the way of the questionnaire from the file to
the chapter, at the form of every analysis in the list and at a method of one's own, in both languages, light and dark: 292 looks. It uses the rules of WCAG 2.2
AA and those that it calls best practice.

It found no barrier. Three things that it reports are none here, and the script names each with its reason: the hint on the
cards of the thesis map, which a screen reader hears as a description; the empty corner of a table; and a tick box with
little free space around it, where the whole row can be pressed. Anything new stops the script, which runs every night.

It could not decide about some 200 places, nearly all of them the contrast of text over another layer. These do not stop the script. They
are written to `barriers.json`, and no person has looked at them yet. Not looked at are menus and dialogs that are open, narrow windows,
and the pages that begin from a result. Such a program finds a part of the barriers. Whether the app can be used with a
screen reader or without a mouse is shown only by trying.

axe-core 4.14.1 has the licence MPL-2.0. axe-playwright-python 0.1.10, which carries it for Python, is MIT. Its version is
fixed in `.github/requirements.txt`. It is used only in the checks and is not in the installer, so the list of licences beside
the app stays as it is.
