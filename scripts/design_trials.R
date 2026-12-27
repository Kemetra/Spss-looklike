# How often do the usual tests go wrong when rows of a file go together? Made-up answers only.
#
#   Rscript scripts/design_trials.R        about 20 seconds
#
# The numbers stand in docs/plans/2026-12-27-how-answers-were-collected.md.
set.seed(20261227)
runs <- 4000

# `alike`: the share of the differences between people that lies between their units (ICC).
answers <- function(units, people, alike) {
  rep(rnorm(units), each = people) * sqrt(alike) + rnorm(units * people) * sqrt(1 - alike)
}
found <- function(p) sprintf("%.1f%%", 100 * mean(p < .05))

# Nothing is related here, so a sound test finds something in 5% of the runs.
nothing_there <- function(units, people, alike) {
  inside <- rep(seq_len(people), units) %% 2
  whole <- rep(seq_len(units) %% 2, each = people)
  p <- replicate(runs, {
    x <- answers(units, people, alike)
    y <- answers(units, people, alike)
    c(
      correlation = cor.test(x, y)$p.value,
      groups_inside = t.test(y ~ inside)$p.value,
      groups_of_whole_units = if (people > 2) t.test(y ~ whole)$p.value else NA
    )
  })
  cat(sprintf("%d units of %d, alike %.2f:", units, people, alike), apply(p, 1, found), "\n")
}
cat("Nothing is there: correlation, two groups inside each unit, two groups of whole units\n")
for (alike in c(.3, .5, .7)) nothing_there(60, 2, alike)
for (alike in c(.05, .1, .2, .3)) nothing_there(12, 15, alike)

cat("The two people of 60 pairs differ by .35: rows taken for independent, pairs in one row\n")
for (alike in c(.3, .5, .7)) {
  p <- replicate(runs, {
    y <- answers(60, 2, alike) + rep(c(0, .35), 60)
    first <- y[c(TRUE, FALSE)]
    second <- y[c(FALSE, TRUE)]
    c(t.test(first, second)$p.value, t.test(first, second, paired = TRUE)$p.value)
  })
  cat(sprintf("alike %.2f:", alike), apply(p, 1, found), "\n")
}
