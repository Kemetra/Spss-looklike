# The reviewer's copy: promised methods, the part of the assistant, and the plan in single files

A supervisor who opens the evidence pack could see the locked plan, but not three things: whether the methods of the written
research plan were used, what an assistant did in the study, and, in a Word or Excel file of one result, whether that result
was planned at all.

## Methods of the written research plan

The app reads the names of methods when a research plan is opened on the thesis map (`plannedMethods.ts`), and the chapter
already used them. The pack now holds each one beside the results (`evidenceMethods.ts`):

| In the pack | When |
| --- | --- |
| Used, with its results | A result is this method |
| Another method for the same kind of question was used, with its results | Such as Pearson's correlation where the plan names Spearman's |
| No result in this pack | Neither |

What the researcher marked as not needed stays in the list, with that remark. A test by a method that the plan does not name
is listed, beside the promised method when it answers the same kind of question, and so is a test by a method whose name the app does not look for, as "not known". The result of a hypothesis
says itself which method the plan names instead of it. Descriptions and checks of the data are held against nothing.

The words of the plan are the researcher's own, so only the names of the methods are in the pack.

## The part of the assistant

`evidenceAssistant.ts` lists what the app kept: the plans that an assistant proposed, and its texts beside results, with the
service, the model, the time, and whether the researcher changed the words. The pack says that R calculated the numbers, that
the assistant is a tool and no author, and that the researcher answers for the study. The texts themselves stay out.

Other help leaves no trace in a thesis, and the pack says this in every case, also when nothing was kept: an analysis that an
assistant suggested and the person ran by hand from the form, what else it said about the results or the text (questions, review,
examiner), topics for written answers, copied words, and an assistant outside the app. A comment that an assistant read is
named only when a change came of it. An older version kept a plan only as a note, so the pack says that nobody can tell who
proposed it.

## The plan beside a single result

See [the locked plan](2026-12-27-locked-plan.md). The line is there in every kind of file and with every choice about the
file. A thesis without a plan gets none.

## What this does not do

- Related forms count as one method: Fisher's exact test as chi-square, a structural equation model as confirmatory factor
  analysis. A model without a route over a third concept is no mediation analysis.
- The app finds the names of methods and does not understand the plan. "Another method" is a reason to ask, not a fault.
- A method counts as used when any result of the pack is it, also one that no hypothesis rests on. The results are linked, so
  a reader can see which.
- A pack of a study whose plan was never opened in the app says that nothing was compared.
