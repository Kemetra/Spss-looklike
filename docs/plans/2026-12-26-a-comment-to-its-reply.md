# A supervisor's comment, up to its reply

A stage of the [thesis map](2026-12-25-thesis-map.md), on top of the page of [comments](2026-12-25-comments-and-studies.md) and of [requests](2026-12-26-thesis-map-requests.md).

## The problem

A Word file comes back with twenty comments. Some ask for another analysis, some for people to be left out, and many are about the writing. Today each comment can be sent to the map as a request, one by one, and nothing comes back: after the change is made, the comment is still open, without its result and without a reply. The student writes the table of replies by hand and copies the numbers into it.

## The journey

1. **Read them all at once.** One button on the page of comments. The page shows what goes to the assistant: the open comments with the words that they mark, the hypotheses with their analyses, and the names of the columns. No name of a person, no result and no answer of a participant goes with it.
2. **See what each one asks.** A comment that asks for something the app can calculate says so, with a button. The others say that no number changes, and what the assistant noted. The reading stays with the comment, so nothing is sent twice.
3. **Approve one comment at a time.** The button opens the list of changes that the page of requests shows for every request: how many people leave, which analyses run again. Each comment has its own approval, its own record in Output, and its own way back.
4. **The reply is there.** After the numbers are new, the comment is linked to its results, marked as done, and its reply is filled in: what was changed, in the sentences that the chapter uses, and the numbers of the results that came with it. The page offers the next comment.
5. The student reads the reply, changes it as they like, adds the page, and saves the table for the supervisor.

Without the assistant, steps 3 to 5 are the same: the button of a comment opens the same list, and it is filled by hand.

## Rules

- The app writes in the reply only what was done and what R calculated. Why the student agrees or not, and what it means, is theirs to write.
- What the student wrote in the reply stays. The app adds under it.
- When something could not be calculated, has no change, or was taken out of the list before the approval, the comment stays open. Its reply holds only what was done, and the table for the supervisor calls it not finished.
- Going back takes the links and the app's sentences away again, if the student left them as they were, and opens the comment again.
- A comment that names something the file does not have leads to no change for it. As with every request, what does not fit is dropped and counted.
- A reading belongs to the data that were open. When it is opened later, it is checked against the file and the chapter as they are then.

## The parts

- `Task::Comments` in `crates/ai`: the comments in one request, and a reply with the changes of each. One comment has the same changes as a request, so both are read by the same code.
- `CommentCard.read` and `CommentCard.answers` in `src/views/comments.ts`: the reading, and the changes that answered the comment with what each brought to it. `src/views/commentReading.ts` keeps and checks the reading.
- `src/views/CommentChanges.tsx`: reading all at once, and what each comment asks for, on the page of comments.
- `src/views/commentReply.ts`: the reply from the record of the change in the chapter, and its removal.
- `Draft.comment` in `src/views/useMapChange.ts`: the comment that a request came from.

## Not here

- Comments about the writing are not rewritten. The page for the text of the thesis checks sentences, and the student writes.
- All comments in one approval. Two comments can ask for opposite things, and the student has to see each effect alone.
