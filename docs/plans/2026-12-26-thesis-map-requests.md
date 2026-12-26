# Requests on the thesis map

The second stage of the [thesis map](2026-12-25-thesis-map.md). The person writes what they want in their own words, or pastes a supervisor's comment, from any page. The app shows everything that would change, and does it after one approval.

## The journey

1. **Ask.** A field at the foot of the map, and a button in the top bar that opens the same field on every page.
2. **Send.** The page shows what goes to the service: the request, the names of the columns, the hypotheses and their analyses. No result and no answer of a participant goes with it.
3. **See.** "What will change?" lists each change with its effect: how many people leave, which groups disappear, which analyses run again, which hypothesis is new.
4. **Approve, change or leave.** A change can be taken out or set by hand. Without the assistant, the same list is filled by hand.
5. **Done.** The numbers of the chapter are new. A hypothesis whose answer changed is marked, with its answer before. One button brings everything back.

## The changes that a request can become

| Change | What the reply names | What the app adds |
|---|---|---|
| Leave people out | A column, and the words of the request that say who | The answers of that column to tick, or a limit for a number. The number of people. |
| Bring people back | A column | What was left out before |
| Answers put together | A column, the words of the request for its answers, and a name when it gives one | The answers of that column to tick, the number of people in the group, and the groups that are left. Ways of writing one answer keep the way that most people wrote. |
| New analysis | An analysis with its columns, as on the map | The sentence of the hypothesis, which the person can write anew |
| Another analysis for a hypothesis | The hypothesis, and an analysis with its columns | A note that the first result stays in Output |
| Items of an axis | The axis, and the items to take out or to add | Which analyses use the axis |
| Something the app cannot do here | The words of the request | The page where it can be done, when there is one |

A change that does not fit is dropped and counted, never repaired, as on the map.

## Honesty

- The time, the request, the changes and their effect go to Output before anything runs again.
- People left out, and analyses added, after a first result exists are said in the chapter, with the reason that the person gives.
- Taking a hypothesis away because of its result is not one of the changes. The person can still do it in the chapter by hand.
- The numbers from before stay with each result, as they do when an analysis is repeated.

## The parts

- `Task::Change` in `crates/ai`: one request, with a reply that is a list of changes.
- `Exclusion::Numbers` in `prepare.rs`: people below or above a limit in a column of numbers.
- `Mend::Same` in `mend.rs`, with `grouped` for different answers under one name. The same form stands under "Small groups" on the page that checks the data.
- `src/views/repeat.ts`: makes a result again with another preparation of the same file. Joined answers give the others new numbers, so a chosen answer is followed by its words, and a result about another answer is refused.
- `src/views/mapChange.ts`: the list of changes, the preparation that follows from it, and what it touches. `try_preparation` counts the people and the groups without changing the open data.
- `src/views/useMapChange.ts`: approves, runs the touched results again in their place (`addRepeated`), and adds the new ones.
- `Chapter.changes`: what was changed after the results, for the sentences in the chapter and for the way back.
