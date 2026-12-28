# Does the comparison of designs in "Rehearse the study" say what other calculations say? Made-up answers only.
#
#   Rscript scripts/design_comparison.R        about a minute on four cores; needs lme4 and lmerTest
#
# Nothing here is taken from the app: the exact values come from the noncentral t distribution, and the
# invented studies are made and tested in another way (whole scores and lmerTest instead of the
# app's own model). planning_tests.rs holds the app to these numbers.
suppressMessages(library(lmerTest))
RNGkind("L'Ecuyer-CMRG")
set.seed(20261227)
runs <- 1200

t_power <- function(ncp, df) pt(qt(.025, df), df, ncp) + pt(qt(.975, df), df, ncp, lower.tail = FALSE)

# Two groups of whole places, as many places in each: a t test of the averages of the places.
whole_places <- function(places, each, alike, d) t_power(d / sqrt(4 / places * (alike + (1 - alike) / each)), places - 2)
# Two equal groups when everybody leaves with the same chance: the average over who is left.
with_leaving <- function(people, leave, d) {
  half <- people / 2
  left <- 2:half
  chance <- dbinom(left, half, 1 - leave)
  sum(outer(chance, chance) * outer(left, left, function(a, b) t_power(d / sqrt(1 / a + 1 / b), a + b - 2)))
}
cat(sprintf("exact: 20 classes of 10: %.1f%%, 10 classes of 20: %.1f%%, 200 people one by one: %.1f%%\n",
  100 * whole_places(20, 10, .1, .5), 100 * whole_places(10, 20, .1, .5), 100 * t_power(.5 / sqrt(4 / 200), 198)))
cat(sprintf("exact: 20 classes of 10 when alike is .05: %.1f%%, .20: %.1f%%\n", 100 * whole_places(20, 10, .05, .5), 100 * whole_places(20, 10, .2, .5)))
cat(sprintf("exact: 120 people of whom 30%% leave: %.1f%%\n", 100 * with_leaving(120, .3, .5)))

# A scale score as the axis with error, so that its reliability is `alpha` and its ICC is `alike`.
studies <- function(places, each, alike, alpha, leave) {
  one <- function(i) {
    place <- rep(seq_len(places), each = each)
    # Between places, inside places and error add up to 1.
    axis <- function(shift = 0) rnorm(places, sd = sqrt(alike))[place] + rnorm(places * each, sd = sqrt(alpha - alike)) + sqrt(alpha) * shift
    error <- function() rnorm(places * each, sd = sqrt(1 - alpha))
    treated <- sample(rep(0:1, places / 2))[place]
    y <- axis(.5 * treated) + error()
    # Two other axes go together by .3, between the places and inside them.
    first <- axis()
    x <- .3 * first + sqrt(1 - .3^2) * axis() + error()
    d <- data.frame(y, z = first + error(), x, treated, place)[runif(length(y)) >= leave, ]
    p <- function(formula) suppressWarnings(suppressMessages(summary(lmer(formula, d))$coefficients[2L, 5L]))
    c(p(y ~ treated + (1 | place)), p(z ~ x + (1 | place)))
  }
  found <- do.call(rbind, parallel::mclapply(seq_len(runs), one, mc.cores = max(1L, parallel::detectCores())))
  share <- colMeans(found < .05)
  sprintf("%.1f%% (±%.1f)", 100 * share, 196 * sqrt(share * (1 - share) / runs))
}
cat("lmerTest, scales with alpha .80, alike .10: two groups of whole classes (d = .5), a relationship (r = .3)\n")
cat("  20 classes of 10:            ", studies(20, 10, .1, .8, 0), "\n")
cat("  10 classes of 20:            ", studies(10, 20, .1, .8, 0), "\n")
cat("  20 classes of 10, 30% leave: ", studies(20, 10, .1, .8, .3), "\n")
