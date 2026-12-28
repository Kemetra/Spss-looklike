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
| Not in the plan | The same, for a kind of analysis that a plan of the app cannot hold (such as PLS-SEM or MANOVA). The app cannot know whether the research plan has it, so it does not judge |
| Before the plan | It ran before the plan of the hypotheses was approved |
| Plan without a known time | The thesis comes from an older version, which kept the plan only as a note |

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
(`planLine` in `chapterPlan.ts`). Such a file has no part about later changes of the data, so there every difference is named. When the text
of the plan does not fit its fingerprint, the line says only that this plan proves nothing. The chapter does not say that yet.

The answer to [how the answers were collected](2026-12-27-how-answers-were-collected.md) is a part of the preparation, so the
locked text has it. Whoever gives it only after the plan has changed nothing in the plan, because the app asks for it at any
time. Another answer than the one in the plan is a difference.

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
before the first run, also when that run fails), `olderFiles.test.ts` (files that older versions saved), and
`e2e/locked_plan.py` in the whole app.

## Not built

- Locking a plan without running it.
- Going on with a plan after a restart (B2 of the ledger). The locked text has every choice that this needs.
- The plan among what an assistant is told about the results.
