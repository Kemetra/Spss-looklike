# One field for a question and a request

The fourth stage of the [thesis map](2026-12-25-thesis-map.md), after [requests](2026-12-26-thesis-map-requests.md) and [what the chapter lacks](2026-12-26-what-the-chapter-lacks.md). The field at the foot of the map and in the top bar took requests only. "Why is the third hypothesis not supported?" ended in a page that said "No change was found". The page that answers questions was elsewhere, did not know the hypotheses, and its numbers led nowhere.

## What happens

1. The person writes in the one field. The app reads from the words whether it is a question or a request. No assistant is asked for that.
2. A request opens the page of changes, as before. A question opens "Ask my results", ready to send.
3. Each of the two pages has a link to the other, because the app can be wrong, and because the two send different things: a question sends the tables of the results, and a request sends none.
4. In the answer every number that stands in a table can be pressed. Its road shows below it: the hypothesis, the data, the analysis in R, the table and the row.
5. When the results do not answer the question and an analysis could, the assistant words a request for it. The button beside it opens the page of changes with that text. Nothing runs before the person agrees there.

## What the app answers by itself

When a question names a hypothesis, by its place ("the third hypothesis") or by enough of its words, the page shows at once what the chapter says of it: its words, the decision and the first statistic, with a way to its place in the chapter. Nothing is sent for that, and it works without the assistant.

## Question or request

A text is a request when a sentence or a part of one begins with a word such as "leave out", "add" or "compare", also after "please" or "can you". Otherwise it is a question when it has a question mark, or begins with a word such as "why", "which" or "explain". Everything else is a request, as before.

## What is sent for a question

As before: the question, and the tables and notes of the results that are ticked, without rows of the file, without the name of the file and without tables of persons. New:

- the hypotheses in their order, each with the decision that the app took and the results behind it, so that "the third hypothesis" means something. The assistant is told to take no decision of its own;
- the sentences of the chapter on what changed in the study, such as who was left out;
- the names of the columns and of the analyses, for the wording of a request.

## What stays as it was

- Each question stands alone. This is no chat.
- A number that is not in the results that its sentence names is marked.
- No interpretation for the chapter, and no answer for the viva. The answers are not saved.
- Without the assistant the page says so, below what the app knows itself. The rest of the map works.

An answer that rests on numbers that changed since says so, and can be asked again.

## The parts

- `src/views/questionOrRequest.ts`: reads which of the two a text is, and which hypotheses it names.
- `src/views/askStudy.ts`: what is sent, the questions that the app offers, and whether an answer is old.
- `src/views/chapterEntries.ts`: the hypotheses with their names and decisions, for the map and for a question.
- `src/components/NumberRoad.tsx`: a number to press, and its road. Moved from the results of the map.
- `src/views/AskResultsView.tsx`: the page.
- `src-tauri/crates/ai/src/task.rs`: `Task::Answer` with the study, and `suggestion` in its reply.
