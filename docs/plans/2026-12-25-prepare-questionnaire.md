# Questionnaire preparation and data check: implementation plan

**Goal:** Turn answers in words into numbers, reverse items, score each axis and see problems in the data, inside **Analyse my data**, without changing the file.

**Architecture:** The person's decisions are one small record, the *preparation*. Rust replays it on the opened file and adds columns to the copy in memory. Every existing analysis can use the new columns. R computes the axis table. Undoing a decision means replaying without it.

## Rules
- The app proposes; nothing is converted, reversed or left out until the person confirms it. The file's own columns stay as they are, except values the person marked as "no answer".
- "Don't know" and "not applicable" become missing, never the midpoint. An answer without a number blocks the conversion.
- Reversed value = declared minimum + declared maximum - x. The declared range comes from the questionnaire, not from the answers seen.
- A value outside the declared range blocks the axis and is named.
- Axis score = mean of the answered items if at least 80% are answered (can be changed), else missing. Results say how many scores used fewer items.
- Every result lists the conversions, reversals, scores and "no answer" values behind it.
- Saved work keeps the preparation (column keys, answer words, numbers), never rows.

## Record
```
Preparation { missing[{column,value}], codings[{columns[],answers[{text,value|null}]}],
              axes[{key,name,items[],reversed[],min,max,minAnswered}], words{coded,reversed} }
```
Keys: `V4` in the file, `C4` its numbers, `R4` reversed, `S1` an axis score.

## Axis table (`item_table`, computed by R)
Per item: count and percent of each option, n, mean, SD, relative weight (mean / k, only for scales starting at 1), rank, level. Levels use bands of width (k-1)/k for 3 and 5 options and are labelled a convention. Counts of a reversed item show what people answered; its mean is calculated after reversing.

## Data check (counting only, in Rust)
Missing per column and row, repeated rows, the same answer to every item, values far outside the scale or the rest, group sizes, one word written in two ways. Each finding names the rows as the spreadsheet numbers them. Nothing is removed.

## Tasks
- [x] `core/src/prepare.rs`, `core/src/data_check.rs`, new fields in `dataset.rs`; tests in `core/tests/prepare_tests.rs`
- [x] `item_table` in `analyze_data.R`, `data_analysis.rs`, `analysisReport.ts`; compared with an independent Python calculation
- [x] Commands `prepare_dataset`, `check_dataset`
- [x] Tabs *Check*, *Prepare*, *Analyse*; suggestions in `questionnaire.ts`; saved work
- [x] Browser test in Arabic and English

Not included: total scores (sum instead of mean), knowledge cut-offs, leaving out whole people, editing cells.
