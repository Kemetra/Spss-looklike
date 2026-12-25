# The files that are handed in

Word, Excel, PDF and slides are what a student hands in, so they matter more than the screen. A number
must never look as if it belongs to another row, and a drawing must explain itself without the app.

## What a file holds

- The same results in Word, Excel and PDF, from one description (`SimpleDoc` in `export_docs.rs`).
- Every drawing of the app, as a picture with its title above and how to read it below. Before, drawings
  stayed on the screen. `src/drawPicture.tsx` draws the app's own component, so there is one drawing and not two.
- In a chapter, drawings are numbered like tables: "Figure 4-1".

## Tables

- One place decides widths, letter size and the place of numbers for Word and PDF: `table_shape.rs`.
  The screen's headings that share one above them (`sharedHeadings`) are the same in the files.
- The app's own look has lines between all rows and columns, a shade behind every second row, and a
  stronger line after the names of the rows. SPSS, APA and thesis keep their own rules.
- Decimal points stand under one another. In Excel the number format leaves that room, so the cell
  still holds the full number.
- A table of up to fifteen rows is not cut between pages. A longer one repeats its headings.
- An English part inside an Arabic line, such as "(Sig.)", is a run of its own, so its brackets stay in place.

## Text

- The rules of the screen ("Text of a result" in `docs/UX-SPECIFICATION.md`), as far as a file allows. The
  letters are Arial, because every Windows has it with Arabic; a font of the app would be missing elsewhere.
- The answer stands out, an English name stands under the Arabic one without brackets, a bracket of numbers
  such as "(B = 0.480, p < .001)" is one piece from left to right, and the source of the numbers comes last
  after a thin line.

## PDF

- Written by [Typst](https://typst.app), a library in Rust: it sets Arabic from the right, needs no
  other program, and uses the fonts of the computer. Every text goes in as a quoted string, so words in
  a file of data cannot become commands.
- The price is size: the program grows by some tens of megabytes before it is packed.
- Rejected: printing from the window of the app (a dialog, and no control over pages), and turning the
  Word file into PDF (needs Word).

## Limits

- Checked in LibreOffice and with the tools of Poppler, not in Word, Excel or PowerPoint themselves.
- A drawing in a file is a picture: it can be made smaller or larger there, but not edited.
