# Organised screens

The app grew to 44 analyses and many tools. The analyses stood in one long list of radio buttons, the writing tools were buttons on
Output, and the first pages of the menu belonged to folder studies that most work does not use.

## Decisions

- **The menu is the order of the work**: Start, Plan, My data, Analysis, Output, Thesis. The folder study is one entry with its own
  pages inside it. `menuOf` in `AppShell.tsx` says which entry a page belongs to.
- **My data and Analysis are two sides of one open file** (`DataAnalysisView`), so the choices and the result stay as they are when the
  person moves between them.
- **The list of analyses** (`catalogue.ts`, `CataloguePanel.tsx`) has eight groups on one screen, a search that forgives spelling, the
  last three used, and one line of help for the analysis under the pointer.
- **Choices at the side, the result beside them.** Rare choices are folded. What can be asked about a result is a tab beside it.
- **A drawing first**: comparing groups draws the average of each group with its 95 % interval. For two groups SPSS prints no such
  interval, so R sends it in `group_ranges`, which is drawn and never shown as a table or used as a source for the thesis checker.
- **Thesis** gathers every tool that comes after the analysis under Write, Check and Defend.

## A new part of the app

- An analysis needs its place in `catalogue.ts`. A page needs its entry in `menuOf`, and in `places` in `App.tsx` so that it is found.
- Browser scripts move around with `e2e/shell.py`, never by the place of a button.

## Checked

Every script in `e2e/`, `verify_ui.py`, and every page in both languages at 1366 and 1024 px, and at 150 % text. Not checked: a real
screen reader.
