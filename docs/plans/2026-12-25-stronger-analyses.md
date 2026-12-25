# Must-haves, recipes, a model on published studies, and how people choose

Base R (plus `stats`), offline, from menus, in Arabic and English. No code was copied from another program.

| On the screen | Method | Script |
|---|---|---|
| Find the must-haves | Necessary condition analysis: the step border (CE-FDH) and the line through its corners (CR-FDH), size of the empty corner, permutation test with Holm's correction, the least of each factor at each level of the result | `must_have.R` |
| Recipes for a result | Fuzzy-set qualitative comparative analysis: direct calibration by three marks, truth table, consistency, PRI, coverage; the short, the intermediate (shown first) and the long answer; a permutation test of what the combinations cover | `recipes.R` |
| How do people choose? | Conditional logit model by maximum likelihood, errors clustered by person, importance of each part with its interval, Wald tests | `choices.R` |
| Your model on other people's studies (under "Analyse a published study") | Two-stage meta-analytic structural equation modelling: random effects with a diagonal spread by maximum likelihood, then weighted least squares; fit, indirect relationships, each study left out | `joint_model.R` |
| Choice questions (under "Before you collect") | Coordinate exchange for a D-optimal design with no assumption about preferences | none; `src/views/choiceQuestions.ts` |

## Rules

- Must-haves: a factor is read as one from a size of .10 and p < .05, both. The text says "was not seen without", never "is impossible without". When one person carries the size, it says so.
- Recipes: the person sets the three marks of each set. The suggested marks come from the file (a tenth, a half and nine tenths of the people), and the screen says that a meaning outside the data is better. A combination counts by its number of people, its consistency and a PRI of .50. Someone exactly on the middle mark counts as just inside, and the result names these columns.
- Choices: the titles of the questions hold the design, such as `A: price = 100; place = hall | B: price = 150; place = online | C: none of these`. So the analysis needs no second file. A file with one row for each option also works.
- Choice questions: no question repeats an option or another question. Because no preference is assumed, an option can be better in everything; the screen asks the person to read the questions first. The number of people is a rule of thumb (500 × most levels ÷ questions × options).
- Published model: a study may leave out some correlations. Every pair needs one study at least. Arrows cannot go round in a circle.
- `;` in the titles of a CSV file no longer hides that a comma separates its columns: the mark that cuts the rows evenly is taken.

## What was compared

- Must-haves: the published example of 28 countries (Dul, 2016), in `stronger_tests.rs`.
- Recipes: the published solution for the breakdown of democracy in 18 countries (Lipset's data), in `stronger_tests.rs`.
- Must-haves, recipes and choices: a second calculation in Python (`scripts/reference_values.py`), on the "How we checked the numbers" page.
- By hand while building, not repeated by the tests: choices against `survival::coxph`; stage one of the published model against `metafor::rma.mv`, stage two against a numeric search.

The R packages NCA, QCA and metaSEM were not run, and nothing was compared with SPSS. In stage two, the standard errors use the expected and not the observed information, so they can differ a little from metaSEM (.0213 against .0221 in one check).

## Limits

- Must-haves: one factor at a time, 9,999 shuffles (1,999 in large files). An error in one answer can fill the empty corner.
- Recipes: the answer rests on the marks. With more factors than about five, most combinations have nobody.
- Choices: one set of preferences for everybody (no mixed logit or groups of people), no interactions between parts, no willingness to pay.
- Choice questions: two to six parts, two to six levels, up to twenty questions, two or three options, one version for everybody.
- Published model: up to eight measured variables and sixty studies; no items behind the measures, no factors that explain the differences between studies.
