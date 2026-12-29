# The way for assistant apps

One server, `src-tauri/crates/link/extension/index.js`, lets an assistant app on this computer read columns and saved results, and propose analyses that the person approves in Thesis Studio. It speaks the Model Context Protocol (MCP) over standard input and output. Every client gets the same six tools, instructions and answers. Why it is built like this is in the [architecture decision](ADR-001-Architecture.md), and what can go wrong in threats T11, T13 and T16 of the [threat model](THREAT-MODEL.md).

## What a client can rely on

| Subject | Contract |
| :--- | :--- |
| **Start** | The client starts `node index.js LINK-FILE`. Claude gets this from the extension file (`.mcpb`); another client gets the command and its arguments from Settings. Node.js 18 or newer. |
| **Versions** | 2026-07-28, where each request names its version and its abilities in `_meta`, and 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05, which begin with `initialize`. `server/discover` lists them. The version of the server is the one of the app. |
| **Tools** | `list_columns`, `list_analyses`, `list_results`, `read_result`, `check_proposal` only read. `propose_analyses` shows a list to the person. No tool returns a row of the data or runs anything. |
| **Session** | None. The server keeps nothing but the name that the client gives itself. It reads the port and the token again for each call, so it goes on after Thesis Studio is closed and opened. |
| **Name of the client** | Shown to the person, and kept in the plan that they approve, as what the app calls itself: at most 40 letters, digits, spaces, dots, lines and dashes. It is no proof, and nothing depends on it: new work is saved as that of “an assistant app”, whatever the name. |
| **The same call again** | Reading changes nothing. The same `propose_analyses` again gives the proposal that is there while it waits, runs or was interrupted. After it finished or was dismissed, the same call makes a new one, which again waits for the person. |
| **Another list** | Is refused while one waits, runs or was interrupted. |
| **Approval** | Only in the window of Thesis Studio, and the same for each client. |
| **Limits** | 12 steps in a list, 256 KB in a call, 16 calls at once, 25 seconds for an answer. |

## Errors

| What happened | Answer |
| :--- | :--- |
| A line that is no JSON, or no message; an id that is neither a text nor a number | `-32700`, `-32600` |
| A message without an id, or with an empty one | No answer: it counts as a notification |
| No version, or no abilities, in a request that stands alone | `-32602` |
| A version that is not in the list | `-32022`, with the list. `initialize` is answered with 2025-11-25 instead, and the client decides |
| An unknown method, an unknown tool | `-32601`, `-32602` |
| Arguments that do not fit the tool, or a call that is too long | A result with `isError` that says what is wrong. Nothing reaches the app. |
| Thesis Studio is closed, or its switch is off | A result with `isError` that asks the person to open it |
| Steps that do not fit the analysis or the columns | A result with `isError` that names the steps. The person sees nothing of the list. |

## What was tried with each client

PASS, NOT RUN, NOT SUPPORTED or BLOCKED, each for what was really run.

| | Claude for this computer | ChatGPT for this computer | ChatGPT in the browser |
| :--- | :--- | :--- | :--- |
| Pretend client that begins as this one does, with the real server | PASS (`tests/link.rs`, 2025-11-25) | PASS (`tests/link.rs`, 2025-06-18) | NOT SUPPORTED |
| The whole way with the real app page and R: propose, approve, read, stop | PASS with a pretend client (`e2e/same_by_claude.py`, `e2e/ai_abilities.py`) | PASS with a pretend client (`e2e/same_by_claude.py`) | NOT SUPPORTED |
| The real assistant app | NOT RUN | NOT RUN | NOT SUPPORTED |

ChatGPT in the browser takes only servers with a public address. Thesis Studio has none, and gets no tunnel.

## Connecting by hand

What the makers of the two apps say was read on 29 December 2026.

**Claude for this computer** ([extensions](https://support.claude.com/en/articles/10949351)). Node.js is part of it.
1. In Thesis Studio, open Settings, turn on “Let your assistant use this app while it is open”, and save the extension file.
2. Double-click the file, and install it in Claude. An administrator of a Team or Enterprise account can forbid this.
3. Ask: “Which analyses suit my data in Thesis Studio?” The last calls are listed in Settings.
4. After an update of Thesis Studio, save and install the file again. An older extension goes on working.

**ChatGPT for this computer** ([MCP servers](https://learn.chatgpt.com/docs/extend/mcp.md)). Node.js has to be installed; the page of its maker does not say that the app brings it.
1. In Thesis Studio, open Settings, turn on the same switch, and open “ChatGPT for this computer, or another app that takes a command”.
2. In ChatGPT, open Settings, MCP servers, Add server, and choose STDIO. Copy the command and the two arguments, save, and restart.
3. Ask the same question. People [report](https://github.com/openai/codex/issues/38162) that a normal chat does not get the tools of such a server and that Work does.

**To check with each real app**: the six tools are listed; a proposal appears in Thesis Studio and nothing runs before the approval; the results are read after it; Stop is told as a stop; with the switch off the assistant says that Thesis Studio is not reachable; the name in the plan is the one that the app gives itself.
