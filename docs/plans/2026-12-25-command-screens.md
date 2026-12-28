# A screen for any R command: implementation plan

**Goal:** Pick any command of any installed R library and fill in a screen with boxes and choices, as in SPSS, instead of writing code.

**Architecture:** A tab on the "R scripts" page. R describes its own commands (`resources/r_bridge/describe_commands.R`), the screen turns the filled boxes into a short script (`src/views/commandForm.ts`), and the existing script runner runs it. Nothing new runs code, and menu analyses are untouched.

## Decisions
- **A screen is a script.** The person can read the code, and move it to the script page. Results, plots, stopping, missing libraries and the "not checked by the app" label come from the script runner.
- **Every box is a guess** from R's help and the usual value of the option. The type of any box can be changed, down to plain R code. Without that, a wrong guess would block the command.
- **An option left as usual is left out of the code**, so R's own default applies.
- **Two arrangements.** Commands such as `t.test` take columns or a formula, with different options. Each gets its own form. The formula form also offers the options it hands on, except `paired`, which newer R refuses there.
- **Number codes for groups.** ANOVA on a column written 1, 2, 3 silently gives a different test. For the common group tests the screen marks such a column as groups; elsewhere it asks beside the column.
- **Common commands have Arabic names** and small corrections (`COMMON_COMMANDS`, `HINTS`). Everything else shows R's own English help.
- **Names and texts are quoted** by `rName` and `rText`. Only boxes of type "R code" are passed on as typed.
- **Reading a command loads its library** but never calls the command. It runs beside a script in its own R, for two minutes at most.
- **A saved screen** keeps the choices and column names, never data of the study, with the thesis and on this computer. It can also hold the source of its method and one example with a known answer: [a method of one's own](2026-12-28-own-methods.md). With another file, columns that are absent are named and must be chosen again.
- **Tables** come from the `broom` library where it knows the kind of result.

## Checked
- `e2e/command_screens.py`: ANOVA, t test and alpha give the numbers of the app's own checked menus.

## Not in this version
- A command that needs the result of another command (such as `TukeyHSD`) needs R code in its first box.
- Arabic explanations of every option.
