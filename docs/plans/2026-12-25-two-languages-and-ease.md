# Two languages, one file for each thesis, and less searching

Seven additions. None of them changes a number, none needs AI or the internet, and none sends anything anywhere.

## What the person gets

1. **The language of the files is a choice of its own.** "Same as the screen", Arabic, English, or both.
2. **Each name in both languages.** An axis, an item, a hypothesis or a title is translated once, by the person, on the page "Names and words". It then changes by itself, on the screen and in the files.
3. **Two copies at once.** With "both", one save writes an Arabic file and an English one with the same numbers.
4. **The supervisor's words.** "البعد" instead of "المحور", written once and used in every table, drawing and file.
5. **A file for each thesis.** Data place, results, chapter, names, words and look go together. The start page lists the last ones.
6. **What do I do now?** Two or three usual next steps under each result, from fixed rules.
7. **Dragging.** A file onto the window; a column onto its place in the form. The lists and check boxes stay.

## Decisions

- **Saved with the output list** (`words` in `OutputFile` and in the draft), so they travel with the thesis. Older files open as before; older versions of the app ignore the field.
- **Names are replaced as whole texts, before a report is built** (`src/views/thesisWords.ts`). The saved result never changes: the number checker, repeating, R code and the comparison of versions all work with the names in the data file.
- **Two names that would read the same in one result stay as they are there**, and the page says so. Otherwise two rows of a table could not be told apart.
- **The decision for a hypothesis cannot depend on the language.** Which findings it rests on is settled with the words as written, and only then are the texts exchanged.
- **The supervisor's words are exchanged last, in the finished report,** as whole words. What the person wrote stays as written. In Arabic a word may follow و ف ب ك ل.
- **The second file never replaces another one.** The save window asks about the first name only, so the second takes a free name.
- **No translation by the app.** Names without one stand as they were written, and the page counts them before the file is saved.
- **The thesis file holds where the data is, never its rows.** That rule stays, so the data file must move with it.
- **Next steps never suggest another test because p was large.** They are about reading, checking and writing. Going to another analysis is offered only where the method itself asks for it.
- **Dragging uses pointer events.** The window takes the file drops of Windows for itself, and then the usual dragging inside a page does not work there.

## Checks

Unit tests: names, words, equal numbers and decisions in both languages, old files, next steps for every kind of analysis. Browser script: `e2e/two_languages.py`.
