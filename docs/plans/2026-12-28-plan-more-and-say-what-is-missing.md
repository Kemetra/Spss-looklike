# The assistant plans more kinds, and says what the app lacks

Three things that belong together: the limits of an analysis stand in one list, a plan can hold three more kinds of analysis,
and a method that the app does not have gets a plain answer instead of silence or a neighbour under its name.

## One list for how many columns an analysis takes

`src-tauri/resources/analyses/needs.json` already said what a row is for each analysis. Now it also says how many columns each
analysis takes at least and at most (`takes`), and which forms it has (`forms`). The engine reads it through `register.rs`, the pages
and the plan of the assistant through `src/views/register.ts`. Neither keeps a number of its own beside it.

Counted before (`3e2bc37`) and after. A rule here is one number, for one part of one analysis in one of its forms; a constant
that several analyses share counts for each of them.

| Rule | Rules that stood in more than one place | Places before | Places now |
| --- | --- | --- | --- |
| The fewest columns, axes, steps or groups to look for | 60 | 145 | 60 |
| The most of them | 53 | 106 | 53 |
| The forms of an analysis, and which one is the usual one | 12 | 24 | 12 |
| **Together** | **125** | **275** | **125** |

Nine of them stood in four places: the engine, the form, the plan of the assistant and the sentence that says what is still to do.
18 more limits stood in the engine alone; they moved into the list too, so that the assistant and the page can know them.
`register_tests.rs` goes through the analyses and holds the engine to the list: one column too few and one too many are refused.
It tries this with the first and the second list of columns. The other parts (mediators, control variables, axes, steps) are read from the
same list and are not tried one by one there.

Requests that no page can make are treated a little differently from before: counting and weighing with two columns in the second list
are refused, people inside places ignores a second list that it does not use, and some requests with several faults name another one first.

**Still said twice:** how many groups or different answers one column may have (such as 20 groups in a comparison, or 6 in a check of
fairness), in the page and in the R script; and the four kinds of raters. These are rules about what is inside a column.
Where the two differ, the page is the narrower one: it offers columns with up to 10 groups for waiting times, and the script takes 20.

## Three more kinds in a plan

A plan held 15 of the 50 analyses that a person can pick. It holds 18 now:

| Kind | Why this one |
| --- | --- |
| Several results together (MANOVA) | Named in many research plans. Before, the assistant could only offer each result alone |
| Groups measured more than once (mixed design) | The question of nearly every study with a taught group and a control group. Before, a plan could hold only half of it |
| People inside places | Where people come from schools or companies, the app already said that the usual test does not suit. Now the plan can hold the one that does |

- People inside places is offered to the assistant only when a column of the file can name places, and when nobody said that the
  rows go together in another way. Where the person said that people come from places, that is a column with five different answers or more,
  because the calculation refuses fewer places, and the very column that the person named for them, if there is one. Otherwise it is a
  column of names with eight or more: a sex or an opinion on a short scale is no place. A proposed step that takes another column for
  the place is dropped, and so is one without a factor, because then it asks nothing. What the person fills in follows the form.
- A step with more columns than its analysis takes is dropped before the person sees it, by the same list as above.
- A hypothesis about a factor is answered by the factor and not by the differences between the places. That the places differ would have
  confirmed a hypothesis about something else. Where its words name no column, the places answer only when the words speak of schools,
  companies or the like, and where they say what a difference goes by, that part decides: "differences by sex among school pupils" is
  about sex. The result knows a group by its answer ("girl") and not by its column ("sex"), so without this rule the places would have
  answered. A saved thesis with such a hypothesis beside this analysis can show another decision than before; the person can still pick
  the finding. Words that speak of departments and teams, of a school behind "بـ" ("يتأثر التحصيل بالمدرسة"), or of schools together
  with boys or girls can still be read wrongly. A direction in the words is held to the sign, as with a regression.
- The other 32 need parts that a step cannot name, such as axes with arrows, weights or a map. The assistant gets the list of
  their names and must say that the person opens them, not that the app lacks them.

**Older plans.** Beside a result, "Not in the plan" means that a plan could not hold this kind of analysis, and "Exploratory" that it could
and did not. So a locked plan now says which kinds it could hold (`holds`, inside the locked text). A plan from before does not say
it, and is read with the 15 kinds of that time. A MANOVA beside such a plan stays "Not in the plan". A kept file of the last version
without it is in `tests/data/saved` (`2026-12-28-before-more-kinds`).

## What the app lacks

`src/views/plannedMethods.ts` knows the names of 18 methods that the app does not have, in English and Arabic.
`src/i18n/notHere.ts` says why for each. Another analysis is offered **only where it answers the same question**:

| Asked for | Offered | Why it is the same question |
| --- | --- | --- |
| Cochran's Q | The same people, by ranks (Friedman) | On 1 and 0 it is the same number. A test of the engine holds it to the formula of Cochran |
| LSD, Duncan, Newman-Keuls | Comparison of groups | Every pair is compared, and the level of the person is kept |
| Dunnett | Comparison of groups | The same differences stand among all pairs. It is a little stricter, and says so |
| Difference in differences | Groups measured more than once | Whether one group changed more than the other, when the same people were measured |
| Matching (propensity scores) | Analysis of covariance | How groups differ with the same things held constant. Both allow only for what was measured, and it says so |
| Item response models | Questions of a test | How hard each question is and whether it tells strong from weak. Its numbers belong to these people, and it says so |
| Probit | Logistic regression | The same question on another scale |

These get their reason and **no** offer: stepwise regression, analysis of variance by three columns, forecasting, tests for long series, panel
models, instrumental variables, machine learning, weighing by experts (AHP and the like), data envelopment, quantile regression and
canonical correlation. Each has a neighbour in the app that answers another question. Two of them deserve a word:

- **Panel data.** People inside places looks alike, and would take the years of one company for unrelated once the company is allowed for.
  They are not, so its intervals would be too narrow.
- **Quantile regression.** The regressions of the app are about the average result, and this one is about the low and the high ones.

The offer opens the form and chooses nothing about the people. Whether the same people were measured twice is asked there.

**A choice in the form is no missing method.** Spearman, Kendall, Mann-Whitney, Kruskal-Wallis, Wilcoxon, Friedman, ANCOVA and MANCOVA are in
the app, but a step of a plan always takes the usual form of its analysis. Whoever asks for one of them reads that, with a button that
opens the form with this choice made. For MANCOVA the person still picks the control variables there.

A test holds these offers to what the app itself takes for the same method when it compares a research plan with the results. An
offer that this comparison would call missing stops the tests.

Where it is said:

- beside a plan of the assistant or of Claude, from the words of the request and not from the model. So it stands there also when the
  model is silent, and nothing is sent for it. Claude gets the same reasons with its proposal;
- in the search of all analyses, which used to answer "nothing found";
- beside a change that is asked for and beside a comment of the supervisor;
- in the thesis map and the chapter, where a research plan names such a method.

The button opens an empty form. Nothing is chosen for the person and nothing runs.

The instructions of the assistant say the same: a method that is not in its list goes into the note as one that no step can hold, and another
analysis is planned only when it answers the same question, with that said in its aim.

## When a name is a method

Many names are also something else: Cochran's formula for the size of a sample, a book of Duncan, a decision tree as a way of teaching,
omega-3. So in a sentence a name counts only beside a word that makes it a method, such as "test" or "model". An independent reviewer
found the sentences that an earlier version took wrongly; they are in `plannedMethods.test.ts`. In the search of all analyses the name alone is
enough, because whoever types only "Duncan" there looks for the method.

What a request refuses is not answered: "without LSD", "do not use Duncan's test", "بدون اختبار دنكان". A refusal counts only straight
before or behind the method. "The data are not normal, so use quantile regression", "replace Tukey with LSD" and "I do not know how to run a
Rasch analysis" are wishes, and an answer too many does less harm than silence. A name with a year behind it is a source.

## Limits

- The names are a closed list of words. A method that is written in a way that the list does not know, or one that it lacks,
  gets no answer from the page. Then only the assistant can say it, and the search says that no analysis has this name.
- The words that must stand beside a name are a closed list too. "Compare them with Duncan" gets no answer from the page, and an unusual
  sentence can still be taken for a method.
- "الانحدار الكمي" is left out on purpose: some write it for quantile regression, and it also just means a quantitative one.
- No real AI service was asked. The tests use a pretend one, so how well a real model picks between the 18 kinds is not known.
- The list of absent methods must follow the app: whoever builds one of them takes it out of the list.

## What was tested

- `register_tests.rs`, `data_analysis_tests.rs` (Friedman on yes and no is Cochran's Q), `crates/ai/tests/assistant.rs`.
- `notHere.test.tsx`, `plannedMethods.test.ts`, `assistant.test.tsx`, `planRecord.test.ts`, `mapChange.test.ts`, `further.test.ts`,
  `thesisMap.test.ts`, `olderFiles.test.ts`.
- `e2e/ai_abilities.py`: a proposal with a MANOVA runs in the app, and the two methods beside it that the app lacks are named, one with
  an offer and one without.
