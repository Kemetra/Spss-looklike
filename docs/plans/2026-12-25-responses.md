# Follow the responses as they come

**Goal:** While a questionnaire is open, the person adds each new export of Google Forms (or another form). The app keeps all
responses in one file, once each, and says how many of the needed people have answered. A fourth tab of **Before you collect**.

## What happens
1. The first export and a place for the *file of all responses* (an Excel file of the person, not of the app).
2. Each later export is read and compared, and the page says what would change. Nothing is written before the person agrees.
3. The page shows the count against the target, each group against its own target, responses by day, and the pace of the last week.

## Decisions
- **No answers in the app's database.** It keeps the place of the file, the target, the choices, and for each addition its time, file name
  and counts. The answers are in the person's file only. Exports are never changed.
- **A file, not a store:** the same file opens in Analyse my data, where the preparation made for it earlier is used again.
- **Rows keep their places.** New people go to the end.
- Google's own download is a `.zip` with a `.csv` in it, so both can be added as they are.

## When are two rows one response?
| Case | Rule |
|---|---|
| Same moment (within a second), same answers | One response. Kept once, without asking |
| Same moment, at least 60 % of the answers alike | One response whose answers changed. The person chooses the old or the new |
| Another moment, but the old row is gone from an export that holds at least 80 % of the earlier ones, and the person is the same or 80 % of the answers are alike | An edited response (Google writes the time of the edit over the old time). The same choice |
| Same person at another moment (the e-mail or a column the person chooses) | A second response: first, last, or both are kept |
| All answers alike at another moment, five answers or more | Only pointed out, because two people can answer alike. The person can choose to keep one |
| No time column | Rows are counted by their contents: only as many as the new file has more are new |

- Rows that are gone from a later export stay, and are pointed out.
- **Times** of different exports are written differently (Google Forms, Sheets, Excel; Arabic or English). They are read as times and kept
  as `2026-12-25 13:02:03`. A date such as 6/5/2026 is read
  both ways, and the way that finds more of the earlier responses is taken. If both find the same, a number above 12 or rows that rise or
  fall in time in one reading only settle it. If nothing does, the time stays as it was written.
- **Times that never agree**, as when one file leaves out the seconds: when at least 80 % of the earlier responses (five or more) are
  there with the same answers, and those differ from person to person, the answers decide.
- **Another clock:** Forms and Sheets can use different time zones. When no response matches, but at least three with the same answers, and
  80 % of all such pairs, differ by the same number of quarter hours, that difference is removed.
- **Columns** are matched by name. A renamed question is recognised when the responses in both files have the same answers in it.
  Otherwise the page warns that the question will take two columns.

## Limits
- The file of all responses holds one sheet. With other sheets in it the app stops, because writing would lose them. Colours are lost.
- The pace is the last seven days carried on. It is not a forecast.
- No connection to Google: the person downloads the export.

Who belongs together, and how many were asked, is on the same page: [Who has answered so far](2026-12-28-who-has-answered.md).
