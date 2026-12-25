# Ready-made looks for tables and outputs

**Goal:** one choice on the Output page sets how every table and drawing looks, on the screen, in Word and in Excel, and is remembered.

- **App** (the default, unchanged), **SPSS** (Arial 9, full black grid), **APA** (three rules, number above the title, black and white drawings), **Thesis** (grid with a grey heading; the person sets the font and sizes, because each faculty has its own rules). The app serves many theses, so it keeps a named setup for each.
- APA and Thesis number the tables through the whole list, from a number the person sets. One result alone keeps the number it has in the list.
- A look never touches a number. The report is built first; the look only adds a table number to the title and picks fonts, lines and colours.
- The choice is kept on this computer, not in the output file.
- `src/look.ts` holds the choice and the numbering, `src/styles/looks.css` the screen, `core/src/look.rs` Word and Excel.

Rejected: a look for each result (a thesis needs one), and Word templates made by the person (later, if asked).

**Limits:** pictures drawn by the person's own R script keep R's look. Drawings are still shown on the screen only. Tables with more than seven columns get smaller letters in Word, so that they fit the page.
