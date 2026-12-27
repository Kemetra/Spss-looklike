# How often does the comparison on several results report a difference between groups that do not differ? 5 in 100 is
# right. The tables in docs/plans/2026-12-27-manova.md. Base R, with the tests of the app itself; run it from the root of
# the repository. About five minutes.
for (part in parse("src-tauri/resources/r_bridge/manova.R")) eval(part)
set.seed(1)

# People whose results share 40% of their variance, with the spread of each group, in answers of `choices` steps. No
# steps (0) stands for a measured amount, or an average of many items. `high` moves most people towards the top answers.
answers <- function(sizes, spreads, choices, results, high = 0) {
  g <- rep(seq_along(sizes), sizes)
  y <- (sqrt(0.6) * matrix(rnorm(length(g) * results), length(g)) + sqrt(0.4) * rnorm(length(g))) * spreads[g] + high
  if (choices > 0) y <- matrix(findInterval(y, qnorm(seq_len(choices - 1) / choices)), length(g))
  list(y = y, g = g)
}

# The p values of one sample: Pillai's, Johansen's (empty where the app does not show it), the one that the app goes
# by, and the smallest corrected one of each result alone, first in the usual way and then as the app decides.
p_values <- function(sample) {
  y <- sample$y; g <- sample$g; group <- factor(g); size <- tabulate(g)
  rest <- y - (rowsum(y, g) / size)[g, ]
  inside <- crossprod(rest)
  between <- crossprod(sweep(y, 2, colMeans(y))) - inside
  pillai <- manova_criteria(between, inside, length(size) - 1, nrow(y) - length(size))$pillai$p
  w <- if (min(size) >= WELCH_PEOPLE) unequal_manova(y, g)
  johansen <- if (!is.null(w) && w$df2 >= WELCH_DF * w$df1) w$p else NA
  own <- function(v, equal) oneway.test(v ~ group, var.equal = equal)$p.value
  uneven <- any(apply(rest, 2, function(v) own(abs(v - ave(v, g, FUN = median)), TRUE)) < 0.05)
  alone <- function(equal) min(p.adjust(apply(y, 2, own, equal = equal), "holm"))
  usual <- alone(TRUE)
  c(pillai, johansen, if (uneven && !is.na(johansen)) johansen else pillai, usual, if (uneven) alone(FALSE) else usual)
}

# False alarms in 100. A sample in which a group has no spread is drawn again.
alarms <- function(sizes, spreads, choices, results, high, trials = 1000) {
  p <- replicate(trials, repeat {
    one <- tryCatch(p_values(answers(sizes, spreads, choices, results, high)), error = function(e) NULL)
    if (!is.null(one) && !anyNA(one[-2])) return(one)
  })
  shown <- mean(!is.na(p[2, ]))
  c(sprintf("%.1f", 100 * rowMeans(p < 0.05, na.rm = TRUE)[c(1, 3, 4, 5)]), sprintf("%.0f%%", 100 * shown))
}
line <- function(...) cat("|", paste(c(...), collapse = " | "), "|\n")
kinds <- c("2" = "2 choices", "3" = "3 choices", "4" = "4 choices", "5" = "5 choices", "7" = "7 choices", "0" = "an amount")
runs <- function(cases, results, scales, high = 0) for (r in results) for (case in cases) for (choices in scales) {
  line(r, paste(case[[1]], collapse = ", "), paste(case[[2]], collapse = ", "), paste0(kinds[[as.character(choices)]], if (high > 0) ", mostly high"), alarms(case[[1]], case[[2]], choices, r, high))
}
line("Results", "People", "Spreads", "Answers", "Pillai", "The app", "Each alone, usual", "Each alone, the app", "Johansen shown")
line(rep("---", 9))
runs(list(list(c(20, 40, 80), c(2, 1, 1)), list(c(20, 40, 80), c(1, 1, 2))), 4, c(2, 3, 4, 5, 7, 0))
runs(list(list(c(40, 40, 40), c(1, 1, 1)), list(c(40, 40, 40), c(1, 1, 2)), list(c(20, 40, 80), c(1, 1, 1)), list(c(40, 60), c(2, 1)), list(c(12, 24, 36), c(2, 1, 1))), 4, c(5, 0))
runs(list(list(c(16, 40, 80), c(1, 1, 1))), 4, 5, high = 1)
runs(list(list(rep(16, 10), rep(1, 10)), list(rep(30, 8), rep(1, 8)), list(rep(c(20, 60), 4), rep(c(2, 1), 4))), c(2, 4), c(5, 0))
runs(list(list(rep(32, 4), rep(1, 4)), list(c(50, 100, 100, 100), c(2, 1, 1, 1))), 8, c(5, 0))
