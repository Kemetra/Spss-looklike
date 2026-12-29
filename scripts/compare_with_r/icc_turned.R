# How often does the F interval of the ICC end below the lowest agreement that k judges can have? VERIFICATION-MATRIX.md, "Does the
# bootstrap interval of the ICC hold what it promises?". The calculation of the app itself; run it from the root of the repository.
ENDS <- c(0.025, 0.975)
LEVEL <- 0.95
opts <- list()
note <- function(...) NULL
fail <- function(...) stop(...)
source("src-tauri/resources/r_bridge/raters.R")
icc_again <- function(X) list(exact = c(NA_real_, NA_real_), alike = c(NA_real_, NA_real_))
put <- function(table, row, ...) if (table == "icc" && row == "exact_single") low <<- c(...)[["ci_low"]]
set.seed(20261229)
# `agree`: the spread between the rows beside a spread of 1 within them. `strict`: how far the judges differ in strictness.
for (rows in c(5, 10, 30)) for (judges in c(2, 3, 4, 6)) {
  share <- outer(c(0, 0.5, 1), c(0, 1), Vectorize(function(agree, strict) mean(replicate(4000, {
    low <<- NA_real_
    judge_amounts(matrix(rnorm(rows * judges), rows) + agree * rnorm(rows) + strict * rep(rnorm(judges), each = rows), seq_len(judges))
    !is.na(low) && 1 + (judges - 1) * low <= 0
  }))))
  cat(rows, "rows,", judges, "judges:", sprintf("%.1f", 100 * range(share)), "of 100\n")
}
