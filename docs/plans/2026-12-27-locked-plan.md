# The plan stays as it was approved

Before this, an approved plan was a note in the list: free text that anyone could change later, and no result said whether
it had been planned. Now every approved plan is locked, and each result is compared with it.

## What is kept

A plan is locked at the moment of the approval, before its first analysis runs. This holds for the thesis map, a request in
the person's own words, a proposal of Claude, and a change that is asked for later. What is kept (`src/views/planRecord.ts`):

- the hypotheses, each analysis with all its choices, the columns, and how the answers were prepared;
- which file it was: the fingerprint of the file and of its answers, and the number of rows. No name or place of a file,
  and no row;
- the time, who proposed it (the app, or an assistant with its service and model), and how many tests of the same answers
  were in the list already;
- the SHA-256 of exactly this text. The page works it out again each time it shows the plan, and says so when the text is
  not the one that was locked.

The saved thesis (`.tsout`) gets one more part, `plans`. An older version of the app keeps this part without reading it.
The draft of an assistant gets `draftBy`: the service, the model and the time.

## What a result says

| Beside the result | When |
| --- | --- |
| As planned | Nothing differs from the plan |
| Planned after other tests | The plan was approved when tests of the same answers were in the list already, or this one was |
| Not as planned | The plan has this analysis, and something differs. Each difference is named: a setting with both values, a column, the preparation, people left out, one group alone, other answers |
| Exploratory | No plan of the thesis that was approved in the app has it. **It still runs, and nothing asks twice** |
| Not in the plan | The same, for a kind of analysis that this plan could not hold (such as PLS-SEM). The app cannot know whether the research plan has it, so it does not judge. A plan says which kinds it could hold; one from before that is read with [the 15 kinds of that time](2026-12-28-plan-more-and-say-what-is-missing.md) |
| Before the plan | It ran before the plan of the hypotheses was approved |
| Plan without a known time | The thesis comes from an older version, which kept the plan only as a note |
| The plan was changed outside the app | The text of a plan does not fit its fingerprint ([what follows](#a-plan-that-was-changed-outside-the-app)) |

This is worked out each time and never saved, so it cannot disagree with the plan. The first numbers of a result decide
whether it was planned; numbers that were calculated again later can still be those of a later plan, and the page names both.
Whoever approves a change of the data, such as leaving people out, approves the new numbers and does not choose the tests that
are calculated again: a test that nobody planned stays exploratory. The locked text marks these analyses with `again`.
Once a thesis has a plan of its hypotheses, that is the plan everywhere: what was only asked of the assistant is held against
it like any other test, and the page of the plan says so beside the question.

What describes or checks the data (means, reliability, factor analysis and the like) gets no such line, and is never taken
for the plan of a test of the same columns. A thesis without a plan gets none either, and a change that is asked for later is
no plan that a test could be missing from. The results chapter is stricter still: it speaks of plans only when one of them
says how the hypotheses are tested, so one question to the assistant does not make the rest of a thesis exploratory. Beside
such a plan it is never silent about a test that is not in it: a kind that no plan can hold is "not in the plan", without the
word exploratory, and so is one whose only other plan is an old note.

The same is said on the page of the plan (**Output → More → Analysis plan**), where a number of the chapter came from, in
the results chapter, and in the evidence pack, which also holds the exact text of each plan (`plans/01.json`). A pack without
answers leaves out a text that names what people answered, keeps its fingerprint, and says so. The words of a request, which
can be a comment of the supervisor, are in no pack; the exact text of such a plan is left out for the same reason.

A file of single results says it too: Word, Excel, PDF and the page for a browser, from the list, from the publication view
and from the page of the analysis. The line is the last but one of the notes, and no choice about the file takes it out
(`planLine` in `chapterPlan.ts`). Such a file has no part about later changes of the data, so there every difference is named.

The answer to [how the answers were collected](2026-12-27-how-answers-were-collected.md) is a part of the preparation, so the
locked text has it. Whoever gives it only after the plan has changed nothing in the plan, because the app asks for it at any
time. Another answer than the one in the plan is a difference.

### A plan that was changed outside the app

When the text of a plan does not fit its fingerprint, it proves nothing, and nothing is said on its word. `standingOf` gives such a
result the state `broken`, so every place says the same: the mark beside the result, the page of the plan, where a number of the
chapter came from, a file of single results, the results chapter and the evidence pack with its tables for programs.

- Where a plan of the hypotheses is as it was locked, a result that is exactly in it, or in an untouched later change that chose the
  analysis, keeps its word.
- Everything else rests on all plans: that no plan has the analysis, that it differs, that it ran before the plan. When one of them was
  changed, nobody can tell what it was before, so every such result gets this state, also when the changed one was only a question to
  the assistant or a plan for the made-up answers of the app. It still stands under the plan that it was found in, without a word there.
- Who proposed a changed plan is not known either, and the pack says so.
- A plan of a newer version cannot be read either, but its text fits its fingerprint. It counts as unreadable and not as changed.
- The fingerprint shows that a text was changed, and not by whom. Whoever changes the text and the fingerprint together is found only
  by the fingerprint that was sent to somebody on the day of the plan.

## Going on after the app was closed

A plan of a thesis map, of a request, of the hypotheses or of Claude can be interrupted: the app is closed, the computer goes
off, or another file is opened while R works. Until such a plan has come to its end, the thesis keeps beside its locked text
what is needed to go on (`rest`, written and read by `src/views/planRest.ts`): the filled form of each analysis, the result of
each one that ran, the hypotheses of the chapter that it is about, new names of columns, the data as they were prepared, where the file is on this
computer (a saved thesis has this place for its data anyway), the number of the calculation rules, and whether the person
pressed Stop. It is not a part of the locked text and proves nothing. When the last analysis has ended, also with an error,
`rest` goes and the plan stays. Only when R itself is not there does the plan go on waiting.

At the next start a line above every page says that a plan is not finished. **Nothing runs by itself.** "Look at it" opens the
data of the plan and the plan itself: what ran, with its result, and what is left.

| What the app finds | What it does |
| --- | --- |
| Everything is as it was approved | "Go on" runs what is left, as a part of the same plan. A result that is there is never calculated again |
| The person pressed Stop, or the app calculates by other rules now | It says so and asks for the approval again. The plan stays the same one |
| Other answers in the file, another preparation, a column that is gone | Each analysis that is left names what differs. After a new approval, what is left is locked as a second plan, and the first one stays word for word. Its results are "not as planned" beside the first plan, with the approval of the change named. What a column means changes no number, so writing that down does not ask again |
| The text is not the one that was locked | Nothing runs. It says so, and only a new approval locks what is left as a second plan |
| An analysis does not fit the data any more | It says so and does not run it. Once the others have run, it is not offered again |
| The person ran the very same analysis since, by hand or in another plan | It counts as done, and its hypothesis gets it at once, also after Stop. When nothing is left, the plan has come to its end |
| The person gave a column a new name after a newer file was opened | The plan follows the name, and knows the first file by its first name |
| A hypothesis has other words in the chapter by now | The plan shows both. Whoever goes on gives the result to the hypothesis as it is now. A result that was run by hand is not given to it, because nobody saw both. A second plan keeps the words of the first one |
| A hypothesis was taken out of the chapter | The plan says so, and the result goes to Output only |
| The data file is not in its place | The message of the app for a file that is gone. The offer stays |

"Leave the rest" ends the offer for good; the plan and its results stay. A stopped plan waits on the page of the analysis and
does not come forward by itself. While a plan is not finished, Claude cannot put another list in its place.

An older version of the app keeps `rest` without reading it, and a thesis that an older version saved has none, so nothing of
it is offered. This part never goes into the evidence pack.

**Not offered again: a change that is asked for later** (such as "leave out people with less than a year"). It calculates
results again in their place, so a half of it cannot be told from the whole by the list alone. Its plan is locked and the
chapter names the change, which can be taken back there and asked for once more.

## Results of older calculation rules

`src/views/engineRules.ts` says which analyses each change of the rules could reach. A result of older rules whose numbers
can differ now says so and offers to calculate it again. The others only name the rules, in a quiet line. A test holds the
number of the rules equal to `ENGINE` in Rust.

## What this does not prove

- **The time comes from the clock of the computer.** Whoever can change the file can write another plan with a fingerprint
  that fits. The fingerprint proves something only when it was sent to somebody on that day, and the page and the pack say this.
- What a person ran outside the app, or deleted before the plan, is not known.
- When two analyses of a plan are alike, a changed result stands with the one that it is nearest to.
- With a new data file, a choice that the form derives from the data can be named as a difference beside the new answers.

## Checks

`planRecord.test.ts` (comparison), `planRecordPage.test.tsx` (page, both languages), `chapterPlan.test.ts`,
`evidencePack.test.ts`, `engineRules.test.ts`, `useOutputs.test.ts` (saved and opened again), `thesisMapPage.test.tsx` (locked
before the first run, also when that run fails, and an interrupted map that ends like a whole one), `goingOn.test.tsx`
(everything about going on), `olderFiles.test.ts` (files that older versions saved), and
`e2e/locked_plan.py` and `e2e/going_on.py` (closed in the middle of the second of four analyses) in the whole app.

## Not built

- Locking a plan without running it.
- Going on with an interrupted change of the data or the chapter (see above).
- The plan among what an assistant is told about the results.
