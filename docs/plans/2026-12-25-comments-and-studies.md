# The supervisor's comments and the earlier studies

Two pages opened from Output. Both work from fixed rules, without AI, and both are saved with the output list.

## 1. The supervisor's comments

The person opens the Word file that came back with comments. Every comment becomes a card: what was said, on which words, under
which heading, and the replies in Word. A card has a state, a reply, a page number and links to saved results. At the end the page
saves the table of comments and replies that a supervisor or an examiner asks for.

- **Reading** (`comments_file.rs`): `comments.xml`, the marks in `document.xml`, and `commentsExtended.xml` for replies and for
  comments that were resolved in Word. The parts are found through the relationships of the document. The file is only read.
- **Typed comments**: remarks from a meeting, paper or a message, one to a line, become the same cards.
- **A new round**: opening the next file adds only what is new. A comment is the same when its author, time and words are the same;
  equal ones are told apart by the words they mark, then by their order. State, reply and links always stay. A new reply in Word
  is pointed out and never changes a state by itself. Comments that are missing from the new file stay.
- **Links**: a comment on a table (or on its title) is linked by itself to the saved result that more than half of the
  recognised numbers of the table come from, when there are at least three of them. The card says so, and the link can be taken away. Words
  only lead to a suggestion that waits for a click.
- **Hints**: a few subjects that supervisors raise often (effect size, assumptions, reliability, references...) lead to the page of
  the app that helps. They are worded as possible help.
- **Reply**: the person writes it. A button adds the numbers of a linked result to it, as the result page shows them.
- **States**: to do, done, left as it is (the reply gives the reason), to ask the supervisor. The table says what has no reply yet.
- **Privacy**: the cards hold the text of comments and up to 300 letters around them, on this computer and in the output file. The page
  says so. They are never part of what the optional AI is shown.

Limits: changes that were tracked in the text are not comments; the page says when the file has some. Comments in PDF files are not read.

## 2. The earlier studies

One card for each question that a saved result answers. Under it, what each earlier study found; beside each, whether it agrees.

| This study | Earlier study | Shown as |
|---|---|---|
| clear, one direction | the same direction | agrees |
| clear, one direction | the opposite direction | differs: opposite direction |
| clear | no sufficient evidence | differs |
| not clear | no sufficient evidence | agrees: neither found enough evidence |
| not clear | found something | differs |
| any | mixed results | agrees in part |

- "Significant here, not there" is not a difference between two studies in itself (Gelman and Stern, 2006,
  https://doi.org/10.1198/000313006X152649). So for a Pearson correlation and for two groups, the person can add the size and the number
  of people of a study, and R tests whether the two sizes differ. This is the existing test of spread between studies
  (`published_studies`, Cochran's Q) with two studies, which equals the test of two Fisher z values. The page has no formula of its own.
- A comparison of sizes is kept with the numbers it was made from. When any of them changes, it is no longer shown.
- Each entry remembers what the result was about. When another run changes that (other groups, another order), nothing is judged
  until the person confirms the entries, because "higher" could now mean the other group.
- A study is written once and can stand under several questions: name, year, place and sample, people, tool.
- **Word file**: for each question the result, the table of studies and one sentence that says who agrees and who differs. The reason
  is the person's: a line in square brackets marks its place. The app does not write the discussion.

## Checks

Rust tests on invented Word files, also on one that python-docx wrote; unit tests in both languages; the size test against Fisher's
formula calculated by hand; `e2e/comments_studies.py` in both languages and at every supported size.
