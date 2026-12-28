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

## The limits, written before anything was built

### Four kinds of sentence are caught

1. **A cause beside a relationship.** As before: words of cause or of effect about two columns that only a correlation covers.
2. **A cause beside a model or a comparison.** Only the plain words of cause: causes, caused, leads to, led to, results in more,
   brings about; يسبب، سبب في، يؤدي إلى. One of the two columns stands before the word and the other behind it. "Effect" and
   "influences" (أثر، يؤثر) are the usual names of a coefficient beside a regression, and get no remark there.
3. **Results that are said to hold for everybody.** Results or findings that apply, extend, hold or can be generalised (تنطبق، تسري،
   تصلح، تعميم) to all, every or any people or places, or to everyone.
4. **A result that is told of everybody in a country or in the world.** A sentence that names two columns of one result and says
   all, every or everyone together with the country, the nation, the kingdom, the world or everywhere.

Read are the abstract, the results, the discussion, the conclusion and the recommendations.

### Nothing is said where

- the sentence denies it, doubts it, asks it, recommends something, or cites somebody else;
- it repeats a hypothesis of the chapter;
- it speaks of the people who took part, of the sample or of the population of the study, or of one place such as "this
  university" or a city;
- the method says that people were assigned to the groups at random, and the sentence is about those groups;
- the method names the same people as the population, and says that the sample was drawn from them at random or that all of them
  took part.

### These are not caught, and stay limits

- A cause in other words: improves, raises, increases, because of, due to, thanks to; يحسّن، يرفع، يزيد، بسبب، نتيجة لـ، يعود إلى.
- A cause whose two columns do not both stand in the sentence ("It leads to more satisfaction"), or stand there under other names.
- People without all, every or everyone ("Students need easy sites"), a country by its name without results that "apply"
  ("All nurses in Jordan are satisfied"), and kinds of people that the list does not know.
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
