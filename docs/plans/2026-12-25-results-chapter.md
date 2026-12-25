# Results chapter, living thesis, viva room

**Goal:** the person writes the hypotheses, and the app turns the saved results into a results chapter in Word: for each hypothesis its text, the test, its tables, a neutral interpretation and the decision. Works for any thesis, in Arabic and English, with no AI and no new calculation.

Three steps, each its own pull request.

## 1. Results chapter

- Opened from the Output page. The person pastes hypotheses, one to a line. For each, the app suggests saved results that mention the same columns; **the person links them**. The app never guesses silently.
- A linked result offers its *findings* (`findings.ts`): one for a comparison, one for each pair of a correlation, one for each factor of a regression, each route of a mediation, each arrow of a PLS-SEM model. Each has a name, the test, its numbers, whether p < .05 (or the interval leaves out zero), and a direction. The leading p is always the one that the result page itself uses.
- The decision follows from the chosen findings only: supported, partly (n of m), no sufficient evidence, or significant in the other direction. Never "accepted" or "proved". A null hypothesis is rejected or not rejected. A question gets no decision.
- Interpretation: the sentences of the result page in the voice of a thesis (`thesisVoice.ts` turns advice to the person, such as "judge whether it matters", into statements). The person's own comment follows, or an empty line in brackets.
- The chapter ends with a table of all hypotheses and the notes on how the numbers were calculated, each once. It opens with the tests that were really used.
- A result shown for two hypotheses has its tables once, and is referred to by number after that.
- An optional note, "why did you choose this analysis?", stands under each result on the Output page. It goes into the chapter, and later into the viva room.
- The chapter is kept in the output file, beside the list. A result that is linked or has a note is not overwritten by an automatic update to a different analysis.
- The page warns when a linked result is older than the data, was deleted, or when another saved result of the same question leads to a different decision.

Word: real headings and captions, so Word can make its own table of contents and list of tables; the chosen look for tables applies.

**Rejected:** writing a discussion or linking to earlier studies (the person's own work); finding hypotheses in the text of the thesis; choosing the test from the wording of a hypothesis.

## 2. Living thesis

From the page that checks the numbers of a thesis: numbers that come from an earlier version of a result are listed with the new value. The person ticks changes, and the app writes a **new** Word file. The original is only read. Text in the thesis is changed only where a number stands; numbers in running text are listed, never changed without a tick.

## 3. Viva room

Questions a committee may ask about the results that are in the list, from fixed rules, each with its evidence and the person's own reason. The person writes an answer, and can put all of it in a Word file.

**Limits:** drawings are not in the chapter, since they are not in Word anywhere yet. Tables of R scripts are not linked to hypotheses.
