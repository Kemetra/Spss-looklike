# Optional AI assistant: design

Status: built. "Help me choose" was replaced on 2026-12-25 by plans with approval; that and the other new abilities are in the [second wave](../../plans/2026-12-25-assistant-second-wave.md).

## Intent
The app does everything by itself with R, from menus or scripts. AI is a separate extra that a user turns on with their own API key. It helps choose an analysis, explains a result, and drafts the results paragraph.

Asked for by the owner: AI in the app, as organised extra abilities, with an API key as the example; the app must work without it.
Everything else below is a proposal.

## Goals
1. Off by default. With no key, no internet or a failed service, every other feature works unchanged.
2. The user sees exactly what will be sent before it goes, and nothing is sent without a click.
3. Usable by a student with no technical knowledge, in Arabic and English.

## Not included
- AI calculating, changing data, running an analysis by itself, or choosing a test after seeing p-values.
- Writing the discussion chapter (ruled out by the statistics council).
- A free chat window, an account or a server of ours.
- The app's own script support, which belongs to the analysis work.

## What the user sees
**Settings, "AI assistant (optional)":** a switch, a service (Gemini, ChatGPT, Claude, or a model on this computer), a key field, "Test the key", "Delete the key".

**Switch off:** no AI button anywhere, only this settings section.

**Switch on, three buttons:**

| Button | Where | Sent | Comes back |
|---|---|---|---|
| Help me choose | Analysis screen | The typed question; each column's name, SPSS description, type and number of distinct values | One of the app's analyses with columns filled in and a one-sentence reason. The user presses Run. |
| Explain this | Under a result | That result's tables and notes, including group names | Plain-language explanation |
| Draft the paragraph | Under a result | Same | An editable paragraph marked as an AI draft |

Never sent: data rows, the preview, unusual cell values, the file name or path, the key to any service but its own.
Group names come from the data, so the "what will be sent" panel shows them.

## Rules
- A suggestion must name an existing analysis and existing columns, and pass the same checks as a manual choice. Otherwise: "No suitable suggestion". The rules in the statistics requirements win over the AI.
- Every number in an explanation or draft is compared with the result's tables, allowing for rounding. Numbers not found are highlighted with "check this number". This does not prove the sentence is right, so the draft label stays.
- Column names and labels are data. Text inside them cannot trigger an action, because replies only fill a form or a text box.
- AI text is never added to Word automatically. If the user inserts it, a visible note reminds them to check their university's rule on AI use.
- The existing offline explanation stays and needs no key.

## Errors, in plain words
Wrong key; no internet; quota or balance used up; service busy; reply stopped or refused; reply not understood. Each one says that the app still works without AI. "Stop waiting" drops the reply but cannot recall a request already sent. There is no automatic retry that could cost money.

## Approaches considered
1. **Chosen: calls from Rust, with the user's key.** One small module, two request formats: OpenAI-style (ChatGPT, Gemini, local) and Claude's own. The key never reaches the screen code.
2. **Calls from the React screen.** Less code, but exposes the key and needs the app's content security policy opened to the internet.
3. **Our own server and key.** Easiest for students, but the owner pays for everyone and receives their data. Conflicts with the user bringing a key.

Claude gets its own format because Anthropic says its OpenAI-compatible layer is not meant for production ([docs](https://platform.claude.com/docs/en/api/openai-sdk)).

## For the builder
- New crate `crates/ai`: request building, the two formats, reply checking. Nothing in `core` depends on it. The older `explainer.rs` and its local-model mode are unchanged.
- Hosts are a fixed HTTPS list, plus loopback. No custom internet address in the first version.
- Key: Windows Credential Manager through `keyring-core` and `windows-native-keyring-store`. Never in SQLite, logs, exports or error text. The screen can only ask whether a key exists.
- `ureq` with the operating system's own TLS, so that university proxies and antivirus certificates work; run off the main thread with a timeout.
- Default model per service is one named constant; check current names when building. If a model has been retired, list the service's models.
- Suggestions use the service's JSON-schema output where available, and are always validated in Rust.
- The screens build on the analysis branch, which contains the redesign of PR 5, so this merges after them.
- Update ADR, threat model and README: they currently say no cloud contact. This also replaces the technical plan's "Do not build: cloud, AI interpretation" line, by the owner's decision.

## Order of work
1. Key storage, settings screen, "Test the key".
2. Explain and draft, with the number check.
3. Help me choose.
4. One real-key check per service, on fictional data.
5. Later, once the app has a script editor (step 7b of the technical plan): draft an R script into the editor. The AI never runs it; the user reads it and presses Run.

## Done when
- With the switch off, a test shows no connection is opened and no AI button is present.
- A test with a marker value in the rows proves it never appears in any request.
- An invented number is highlighted; an unknown column or analysis is rejected.
- The key is absent from the database, logs and exports.
- Automated tests use a fake server. Real services need a real key, which the owner enters in the app and never sends in chat.

## Checked on 2026-12-24
- Egypt is listed by [OpenAI](https://developers.openai.com/api/docs/supported-countries), [Anthropic](https://anthropic.com/supported-countries) and [Google](https://ai.google.dev/available_regions).
- Google lists free Flash models; on the free plan content is "used to improve our products", on the paid plan it is not ([pricing](https://aistudio.google.com/docs/pricing)). The settings screen must say so beside Gemini.
- Not checked: quality of Arabic answers, real cost per use.
