# Templates of "R code"

One file for each menu analysis that has a script of its own. `crates/core/src/r_code.rs` puts the
data steps and the chosen columns before it and a comparison with the app's numbers after it.

- `<<عربي|English>>` keeps the text of the person's language.
- `#use name` copies a helper function from the app's own analysis (`resources/r_bridge`).
- `result(id, title, table)` prints a table. Its rows and columns stand in the order of the app's
  table with that id; the second table about another column is `id:2`. Tables that belong to a
  subject always carry their place, so the first is `id:1`.
- Every number of the app's result needs a place here: `tests/r_code_tests.rs` checks that.
