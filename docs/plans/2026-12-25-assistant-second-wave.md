# The assistant, second wave

Seven abilities on top of the [optional assistant](../superpowers/specs/2026-12-24-optional-ai-assistant-design.md). All of them stay off until a person turns them on, and the app does everything it did before without them.

## What stays true

- The assistant plans, explains and asks. R calculates. The app checks.
- Rows of the data file are never sent. There is one exception below, and it never leaves the computer.
- Nothing is sent before the person presses Send, and "Show exactly what will be sent" shows all of it.
- Nothing runs before the person approves it.
- A number in a reply that is not in what was sent is marked.
- With the assistant off, no part of the app shows a button of it.

## The abilities

| | What it does | What is sent | What the app checks |
|---|---|---|---|
| Ask in words | A request becomes a list of steps from the app's own analyses. The person ticks, answers the questions that only they can answer, and approves once. | The request, names and types of columns, the list of analyses | Every step must be one that the form would accept. The others are left out and counted. |
| From hypotheses to a plan | One proposed analysis for each hypothesis. | The hypotheses instead of the request | As above. The approved plan is kept in Output with its time and with how many results existed then. The results are linked to their hypotheses in the chapter. |
| Ask my thesis | Answers a question from the saved results that the person ticked. | The question and those results | Each sentence names its results and opens them. Its numbers are looked up in those results only. A sentence without a source is marked. |
| Read the chapter first | Finds sentences that say more than the numbers allow. | The text of the chapter, or text pasted from Word, and the results of the chapter | A finding must quote the chapter word for word, or it is dropped. Nothing is changed in the chapter. |
| The examiner answers back | In the viva room, comments on the person's own answer, lists what is missing and asks the next question. It never writes the answer. | The question, its evidence, the person's answers | Numbers are looked up in the evidence and the answers. The talk is not saved. |
| Group written answers | Proposes topics for an open question. The person accepts each. | The question, and what people wrote | Works with every service. The person is shown the answers and asked to check for names and phone numbers, and nothing goes before Send. A reply can only name answers that were sent. |
| The app inside Claude | The Claude desktop app can see the names of columns, read saved results and propose analyses. | What Claude asks for, through the person's own Claude account | A switch of its own. A proposal waits in the app until the person approves it. |

## The app inside Claude

Claude for desktop starts small programs on the computer and talks to them over standard input and output (Model Context Protocol). It installs one from an `.mcpb` file and has Node.js inside, so the app writes such a file and needs no program of its own beside it.

```
Claude  <- stdio ->  index.js in the .mcpb  <- 127.0.0.1, one line each way ->  the app
```

- While the switch is on, the app listens on a free port of 127.0.0.1 and writes the port and a new random token to a file in its own data folder. The extension reads that file for every call. Without the right token a caller gets nothing.
- The page answers the calls, because it holds the data and the results. The Rust part only passes them on (`crates/link`).
- Tools: `list_columns`, `list_analyses`, `propose_analyses`, `check_proposal`, `list_results`, `read_result`. None of them runs an analysis, changes a choice or returns a row. Settings show the last calls.
- The extension speaks both forms of the protocol: 2025-11-25 and earlier with `initialize`, and 2026-07-28 with `server/discover`.
- Tables with a row for each person are left out, as in every other use of the assistant.

## Left out on purpose

- A free chat. Every question is about a chosen set of results.
- Writing the discussion chapter, or an answer for the viva.
- Choosing a test after seeing p: a plan is made from names, never from results. Claude can read results, so its extension tells it not to propose another test because p was large, and the person sees each proposal first.
- Changing Claude's own settings file. The person installs the extension with a double click, and removes it in Claude.

## The same by hand and from Claude (2026-12-29)

- The same call of `propose_analyses` again, while its proposal is not finished, gives that proposal back and shows nothing
  twice. Another list is refused as before.
- `check_proposal` says that the person stopped a list, and why an analysis failed. The words of R and the name of a group
  stay out, because they could be an answer of one person.
- The notice about a proposal is there while an analysis is open too, and leads past it to the proposal.
- `e2e/same_by_claude.py` does three analyses by hand and through the real extension with a pretend client, and compares the
  tables. A real Claude or ChatGPT client: not run.
