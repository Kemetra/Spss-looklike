# How often do the 95% intervals of the intraclass correlation hold the truth? Made-up marks whose true ICC is known,
# and the app's own functions: the interval from F and the percentile bootstrap.
#
#   Rscript icc_intervals.R BRIDGE_FOLDER [FILES_PER_CASE [JOBS]]
#
# One line for each case, for one rater. The truth is taken from 200,000 rows. The result is in
# docs/VERIFICATION-MATRIX.md; 1,000 files a case take some minutes.
args <- commandArgs(TRUE)
bridge <- args[[1L]]
files <- if (length(args) > 1L) as.integer(args[[2L]]) else 1000L
jobs <- if (length(args) > 2L) as.integer(args[[3L]]) else 1L
opts <- list()
for (f in c("models.R", "raters.R")) source(file.path(bridge, f), encoding = "UTF-8")
fail <- function(code, ...) stop(code)
note <- function(...) NULL
cells <- list()
put <- function(.table, .row, ...) if (.table == "icc") cells[[.row]] <<- c(...)
# The number of samples stays that of the app; each file has its own start, kept from the one that the app sets.
marks <- function(kind, n, k, icc) {
  own <- switch(kind, skewed = rexp(n) - 1, "far values" = rt(n, 4) / sqrt(2), rnorm(n))
  X <- sqrt(icc) * own + sqrt(1 - icc) * matrix(rnorm(n * k), n) + rep(c(0, .4, .2, -.2)[seq_len(k)], each = n)
  if (kind == "answers 1 to 5") pmin(pmax(round(3.7 + 1.1 * X), 1), 5) else X
}
intervals <- function(X) {
  cells <<- list()
  judge_amounts(X, seq_len(ncol(X)))
  c(cells$exact_single[c("ci_low", "ci_high", "boot_low", "boot_high")], cells$alike_single[c("ci_low", "ci_high", "boot_low", "boot_high")])
}
truth <- function(X) {
  n <- nrow(X); k <- ncol(X); m <- mean(X)
  b <- k * var(rowMeans(X)); j <- n * var(colMeans(X)); e <- (sum((X - m)^2) - b * (n - 1) - j * (k - 1)) / ((n - 1) * (k - 1))
  c((b - e) / (b + (k - 1) * e + k * (j - e) / n), (b - e) / (b + (k - 1) * e))
}
cases <- expand.grid(kind = c("normal", "answers 1 to 5", "skewed", "far values"), n = c(10, 20, 30, 100), k = c(2, 4), icc = c(.3, .8), stringsAsFactors = FALSE)
one <- function(i) {
  case <- cases[i, ]
  set.seed(i, kind = "Mersenne-Twister")
  true <- truth(marks(case$kind, 2e5, case$k, case$icc))
  ends <- vapply(seq_len(files), function(f) {
    set.seed(1000 * i + f, kind = "Mersenne-Twister")
    tryCatch(intervals(marks(case$kind, case$n, case$k, case$icc)), error = function(e) rep(NA_real_, 8L))
  }, numeric(8L))
  held <- function(at, t) mean(ends[at, ] <= t & ends[at + 1L, ] >= t, na.rm = TRUE)
  sprintf("%-15s rows %3d  raters %d  ICC(A,1) %.3f  F %.3f  bootstrap %.3f   ICC(C,1) %.3f  F %.3f  bootstrap %.3f", case$kind, case$n, case$k,
    true[[1L]], held(1L, true[[1L]]), held(3L, true[[1L]]), true[[2L]], held(5L, true[[2L]]), held(7L, true[[2L]]))
}
cat(unlist(parallel::mclapply(seq_len(nrow(cases)), one, mc.cores = jobs, mc.preschedule = FALSE)), sep = "\n")
