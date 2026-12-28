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
  it: one question for each pair of columns that is said to be cause and result, and one for everybody. Without the file, it does
  so for what the person wrote below the results of the chapter.
- When the method says that chance decided who came into which group, the sentence may speak of a cause. When it says "experiment"
  without saying how people came into the groups, the remark is "Could not be checked" and names what is missing.
- The rules are in `src/views/wideClaims.ts`. No number changes.

## The limits, written before anything was built

### Four kinds of sentence are caught

1. **A cause beside a relationship.** As before: words of cause or of effect about two columns that only a correlation covers.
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

- the sentence denies it, doubts it, asks it, recommends something, or cites somebody else;
- it repeats a hypothesis of the chapter;
- it speaks of the people who took part, of the sample or of the population of the study, or of one place such as "this
  university";
- the method says that people were assigned to the groups at random. Then no sentence about a cause gets a remark, except about two
  columns that only a correlation covers. The app does not know which columns the experiment is about;
- a map of causes, a recipe analysis or a must-have analysis covers the two columns, because there the person or the method speaks of
  causes;
- the method names the same people as the population, and says that the sample was drawn from them at random or that all of them
  took part.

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
| Chapters that the app writes from each saved result alone, in both languages | 14,756 paragraphs | no remark |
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

### How long it takes

A thesis of 2,000 long paragraphs beside 40 results: 0.2 seconds more, in a check that takes 5.6 seconds.
