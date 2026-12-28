# Claims wider than the study

A result can be calculated rightly and said rightly, and the sentence beside it can still claim more than the study can show.
The check of the written thesis and the viva room notice two such claims: that one thing **causes** the other, and that a
result holds for **everybody**.

## Before

Tried on the made-up results of the app, under the heading "Discussion":

| Sentence | Saved result | Said about it |
| --- | --- | --- |
| "These results apply to every student in the country." | any | nothing |
| "تنطبق هذه النتائج على كل طالب في الدولة." | any | nothing |
| "Mean ease causes higher Mean satisfaction." | correlation | only a relationship |
| The same, also in Arabic | regression | nothing |

The viva room asked its general questions only ("whom do they represent?", "does one cause the other?").

## Now

- All four sentences get the remark "Says more than the study shows", with the reason, a milder wording and a link to the result.
- While the thesis file is open, the viva room asks about such a sentence. It quotes it and shows the numbers of the result behind
  it: one question for each finding that sentences about a cause go beyond, and one for everybody. Without the file, it does so for
  what the person wrote below the results of the chapter.
- When the abstract, the method or the results say that chance decided who came into which group, or the sentence itself does, it may
  speak of a cause. When the method says
  "experiment" without saying how people came into the groups, and the result compares groups, the remark is "Could not be checked"
  and names what is missing.
- **The person can say it**, and then the text is not asked: see "Asking instead of reading" below.
- When the test did not find enough evidence, the remark says so and does not advise "is related to". The same where the result has no
  test of these two columns alone, such as the shares of several factors. For one step of a model with several columns, its own p in
  the tables counts, and not that of the whole model.
- The rules are in `src/views/wideClaims.ts`. No number changes.

## The limits, written before anything was built

### Four kinds of sentence are caught

1. **A cause beside a relationship.** As before: words of cause or of effect about two columns that only a correlation covers. Only a
   sentence that takes this very claim back ("it would be wrong to say that ...", "neither ... nor ... affects") no longer gets a
   remark. Everything else that the version before marked is still marked in all sentences that we tried, also where it was wrong to.
2. **A cause beside a model or a comparison.** Only the plain words of cause: causes, caused, leads to, led to, results in more,
   brings about, *because of, due to, thanks to, as a result of, responsible for, the reason for*; يسبب، سبب في، يؤدي إلى،
   *يقود إلى، يعود إلى، يرجع إلى، ينتج عن، ناتج عن، نتيجة لـ، بسبب، بفضل*. One of the two columns stands before the word and the
   other behind it. "Effect" and "influences" (أثر، يؤثر) are the usual names of a coefficient beside a regression, and get no
   remark there.
3. **Results that are said to hold for everybody.** Results or findings that apply, extend, hold or can be generalised (تنطبق، تسري،
   تصلح، تعميم) to all, every or any people or places, or to everyone.
4. **A result that is told of everybody in a country or in the world.** A sentence that names two columns of one result and says
   all, every or everyone together with the country, the nation, the kingdom, the world or everywhere.

Read are the abstract, the results, the discussion, the conclusion and the recommendations.

The words in italics came later, see "What changed after the first trial".

### Nothing is said where

- the sentence denies it, doubts it, asks it or recommends something;
- it says what others found: a year or a number in brackets, "who found that", "agrees with", "some argue"; تتفق مع، دراسة ... التي
  وجدت، يرى بعضهم. A name alone is not recognised;
- it repeats a hypothesis of the chapter in the same words, or names it ("H1", "the hypothesis");
- it speaks of the people who took part, of the sample or of the population of the study, or of one place such as "this
  university";
- the abstract, the method, the results or the sentence itself say that people of this study were assigned to the groups at random, by
  lot, with a coin or a card. Then no sentence about a cause gets a remark, except about two columns that only a correlation covers.
  The app does not know which columns the experiment is about. A sentence that,
  in the usual words, wishes for random assignment, denies it, explains it, tells of another study, or speaks of
  questionnaires, residuals, a split of the data or a random sample does not count;
- a map of causes, a recipe analysis or a must-have analysis covers the two columns, because there the person or the method speaks of
  causes;
- the method names the same people as the population, or as those that the sample was drawn from, and says that it was drawn at
  random or that all of them took part;
- the results are useful to all or held against a number for all ("higher than the average of all students in the country").

### These are not caught, and stay limits

- A cause in other words: improves, raises, increases, reduces, makes more satisfied; يحسّن، يرفع، يزيد، يقلل، يجعل. They are also
  how the coefficient of a model is read out. "تُعزى إلى" is the fixed name of a difference between groups, and gets no remark.
- "Differences in satisfaction due to gender" beside a comparison, for the same reason.
- A cause whose two columns do not both stand in the sentence ("It leads to more satisfaction"), or stand there under other names.
- People without all, every or everyone ("Students need easy sites"), a country by its name without results that "apply"
  ("All nurses in Jordan are satisfied"), and kinds of people that the list does not know.
- One relationship or one model that "applies to all students". It can mean all those in the table. With a country, the world or
  every society in the sentence it is marked.
- "Holds in all schools" or "in all countries", which a study in several of them may say.
- The app does not know a city by its name. "The results apply to all teachers in Cairo" gets the remark, unless the method says that
  the sample was drawn at random from the teachers.
- Words of proof ("this proves", أثبتت), of time ("always") and advice that goes further than the results.
- A claim about a smaller place than a country that is still wider than the sample.
- Whether the sample really was drawn at random, and whether a random assignment was done well. The app takes the text's word.
- A sentence of more than 3,000 letters, which is a list or a pasted table. The first of the four kinds is still looked for there.
- Two columns in one clause that belong to different statements can still be taken for cause and result. A new clause begins at a
  semicolon, a colon, a comma with "and", "but" or "which", and in Arabic at a comma with "و".
- Right sentences of these kinds can still get a remark: what the people who were asked or another author said, when it is told in words
  that the list does not know; a possible explanation in such words; a step of the work ("because of the skewed distribution");
  "all" people of a place or a list that the app does not take for the study's own; and a column whose name is also an ordinary word
  ("the second test led to the same result for ease").
- Random assignment in words that the list does not know, or told only in the discussion. Then the remark says that the app did not
  find it in the method.
- Texts of the assistant, comments of the supervisor and text outside the parts above.

### How many false alarms are acceptable

- **None on the sample chapters**: the chapters that the app writes itself from every kind of saved result, in both languages, and
  the made-up theses without a fault in `thesisWording.test.ts` and `e2e/thesis_whole.py`.
- **At most 2 in 100** on right sentences written by somebody who has not seen the rules, half of them in each language.
- Of the wide sentences of the four kinds, written by the same person, **at least half** are caught. The share is written down
  here, whatever it is.

### What stops the merge, and what does not

A right sentence that is marked beyond the numbers above, a remark that the version before gave and that is lost, damage
elsewhere, or a text that promises more than this page. A new way to write a wide claim that is not caught is written down as
a limit, and does not hold up the merge.

## What came out

All sentences and studies are made up.

| Tried | Sentences | Result |
| --- | --- | --- |
| Chapters that the app writes from each saved result alone, in both languages, once as a general result and once under a hypothesis, read as results and as discussion | 14,756 paragraphs | no remark |
| The same beside all saved results together | 6,264 paragraphs | no remark |
| Sentences kept from the check of numbers in sentences | 58,737 | 52 remarks, all on real words of cause ("Trust led to more commitment") |
| Remarks on causes that the version before gave there | 24 | none lost |
| First set by a writer who had not seen the rules, first run | 150 right | 1 remark; the version before gives the same one |
| | 90 wide | 14 caught |
| Second set by another such writer, with other studies, first run | 150 right | no remark |
| | 90 wide | 14 caught: 14 of the 45 plain ones, none of the 45 that were meant to be hard |

**The share of wide sentences is small, and that is what the check is: it knows the usual words and not the meaning.** The writers
were asked for every way to claim too much, so most of their sentences are of kinds that stand under "not caught". By our own reading
23 of the 90 in the second set are of the four kinds above, and 14 of those were caught. The page says that the app does not
understand every way of writing.

### What changed after the first trial

- Once, more words of cause were added (in italics above), each with a test sentence, and with right sentences that use the same words
  about the work itself ("Ease was included because of its relation with satisfaction").
- "Although ...," and "without exception" no longer count as doubt.
- After the second set, three repairs: "فقد أدت" ("it has led to") was taken for "it may lead to"; a column can be named by the first
  part of its name or without its word of measure ("sleep" for "Sleep quality"), as long as no other column shares it; and the
  column of the groups can be named by an answer and half of its name ("the new method" for "Teaching method"). With them 21 of the 90
  are caught, and still none of the 150 is marked. That number is not a fair trial, because the repairs were made after reading the set.

### What the review found

Somebody who had not written the rules read them and then wrote sentences against them, three times.

- **First look.** In 139 ordinary right sentences about 30 kinds of result, 3 got a remark, one of which the version before gives too.
  But 10 of 16 long Arabic sentences with several clauses did, and 17 of 18 methods that describe random assignment in other words
  were not understood.
- **Second look, after the repairs.** Of 142 ordinary right sentences, 2 got a remark, one of which the version before gives too. Of 200
  that were aimed at the rules, 77 did. Four things held up the merge. The most usual words for random assignment were taken for a
  random sample. A single sentence such as "Experiments with random assignment are needed" silenced every remark about a cause. 18 of 34
  remarks of the version before were lost, because the words that take a claim back counted anywhere in the sentence. And two texts
  spoke of a relationship that the test had not found.

- **Third look.** Of the same 142 right sentences, 140 were quiet. Three things were left: "وزع الباحث الاستبانة عشوائيًا" (handing out a
  questionnaire) was taken for random assignment; a change of everybody was taken for a difference between the groups; and general
  sentences about experiments in the discussion still silenced the remarks.
- **Fourth look, at these three only.** They are repaired. Random assignment in Arabic without a word for the groups ("وُزع الطلاب عشوائيًا")
  had been lost on the way and is back. In the method, 10 of 51 sentences that only speak about random assignment in general or in
  another study are still taken for it.

All of these are repaired. Whether chance decided the groups is now read from a statement about people of this study, and only where the
study says what it did. We tried 246 sentences, 116 that say so and 130 that do not, and all are read rightly now; 51 of them were new
when the rules were written, and 43 of the 51 were right at the first run. Beside a correlation, the version before gives 44 remarks on
274 sentences. They are all still given, except on 9 sentences that take the claim back. The two sets above give the same numbers as
before: 1 of 150 and none of 150 right sentences, 28 of 90 and 21 of 90 wide ones.

Each rule was also switched off once. Those that no test noticed got a test or were taken out.

## Asking instead of reading

Reading random assignment from the method has two weak sides. It depends on the wording, and it cannot tell which columns the
experiment is about, so one sentence silences the remarks about all of them. So **Prepare the questionnaire** asks, below the
question [how the answers were collected](2026-12-27-how-answers-were-collected.md): "Did chance decide who came into which group?"

| Answer | What follows in the check of the thesis and in the viva room |
| --- | --- |
| Yes, and these columns hold the groups (up to four) | A sentence that names one of these columns and an outcome beside a word of cause may do so, also beside a correlation. Every other sentence gets its remark, whatever the method says |
| Yes, and no column holds them | As when the method says it: no remark about a cause, except beside a correlation alone |
| No, or there are no such groups | Every such sentence gets its remark, also where the method or the sentence speaks of random assignment. Beside a comparison of groups the remark names the answer |
| Nobody said it | The method is read as before. Beside a comparison of groups the remark tells where to say it |

- When no saved result finds anything between the column of the groups and the outcome, "led to" still gets a remark, also after a yes. It says that
  there is not enough evidence. Words such as "the effect of the programme" get none.
- **Another column in the same sentence is not taken for the cause.** After a yes for the teaching, "After controlling for ease, the new teaching led to higher
  scores" gets no remark about ease. The price is that "ease and the new teaching led to higher scores" gets none either.
- The answer belongs to the data file. It holds at once for every result of this file that knows how it was made, also from before
  the answer. Results of the first versions, which kept no request, are read by the method as before. So are, after a yes with named columns, those that use a column
  which has another name today or is gone, until they are calculated again. The app cannot tell whether it is the same column.
- It changes no number, makes no result out of date, and the engine only keeps it. It is saved as `chance` in the answer about the rows.
  An older version of the app opens such a thesis and does not show the answer. It can get lost when the preparation is changed there.
- It can also be given while two people stand in one row, unless they were put there before the app asked how the answers were collected.
- The method chapter says it in a sentence, which the check itself understands. After a yes the general question of the viva room names the columns for which a
  result finds something, and asks how the lots were drawn and who left, instead of for a milder word.
- When an analysis is repeated on another file, a yes goes along and the app says so, with the columns that it was taken for.

**Limits.** The app takes the person's word. It does not know whether chance was used well, whether people left one group more than the
other, or whether whole classes were assigned. For classes, the answer "people inside places" gives its own warnings. A
column that the person made outside the app from the column of the groups has to be named too. A regression and "People inside places" name a column with two answers
only by one of them. The check knows such a column when it is named here, and not otherwise. It looks for the name that another table of
the result gives it, or else for its name in the file, which is the short one in a file of SPSS. The assistant is told the answer only as the examiner, with the
points of the question that it asks, and nowhere else.

### How long it takes

2,000 paragraphs of three sentences beside 40 results take 0.2 to 0.5 seconds. The whole check of such a text takes 5 to 6 seconds, as
before.
