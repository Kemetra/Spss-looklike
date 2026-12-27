# How often do the 95% intervals of the effect sizes hold the truth? Made-up answers whose true size is known, and the
# app's own functions.
#
#   Rscript effect_intervals.R BRIDGE_FOLDER [FILES_PER_CASE [KINDS]]     KINDS: two,moved,groups,order,table,times
#
# One line for each case: the truth, the share of intervals that hold it, the share that lie wholly above it, and the
# usual width. The result is in docs/VERIFICATION-MATRIX.md; 2,000 files a case take some minutes for all kinds.
args <- commandArgs(TRUE)
bridge <- args[[1L]]
files <- if (length(args) > 1L) as.integer(args[[2L]]) else 2000L
kinds <- if (length(args) > 2L) strsplit(args[[3L]], ",")[[1L]] else c("two", "moved", "groups", "order", "table", "times")
for (f in c("analyze_data.R", "tests.R")) for (e in parse(file.path(bridge, f), keep.source = FALSE)) {
  if (is.call(e) && identical(e[[1L]], as.name("<-")) && is.call(e[[3L]]) && identical(e[[3L]][[1L]], as.name("function"))) eval(e)
}

# Answers from 1 to 5 around an average.
answers <- function(n, mean, sd = 1.1) pmin(5, pmax(1, round(rnorm(n, mean, sd))))
count <- function(case, truth, interval) {
  ends <- replicate(files, tryCatch(interval(), error = function(e) c(NA, NA)))
  ends <- ends[, !is.na(ends[1L, ])]
  held <- ends[1L, ] <= truth + 1e-9 & ends[2L, ] >= truth - 1e-9
  cat(sprintf("%-44s truth %6.3f  held %.3f  above %.3f  width %.3f  files %d\n", case, truth, mean(held), mean(ends[1L, ] > truth + 1e-9), median(ends[2L, ] - ends[1L, ]), ncol(ends)))
}
rank_share <- function(y, g) { r <- rank(y); sum(table(g) * (tapply(r, g, mean) - mean(r))^2) / sum((r - mean(r))^2) }
ordered_ranks <- function(X) t(apply(X, 1L, rank))
order_of <- function(R) sum((colMeans(R) - (ncol(R) + 1) / 2)^2) * nrow(R) / sum((R - (ncol(R) + 1) / 2)^2)

set.seed(2026)
if ("two" %in% kinds) for (n in list(c(10, 10), c(30, 30), c(15, 60))) for (at in list(c(3, 3, 1.1, 1.1), c(3.8, 3, 1.1, 1.1), c(4.2, 2.2, .8, .8), c(3.6, 3, 1.6, .6))) {
  big <- lapply(1:2, function(i) table(factor(answers(1e6, at[[i]], at[[i + 2L]]), 1:5)) / 1e6)
  truth <- sum(outer(big[[1L]], big[[2L]]) * sign(outer(1:5, 1:5, "-")))
  count(paste("two groups", paste(n, collapse = "/"), "spreads", at[[3L]], at[[4L]]), truth, function() rank_biserial_ci(answers(n[[1L]], at[[1L]], at[[3L]]), answers(n[[2L]], at[[2L]], at[[4L]])))
}
if ("moved" %in% kinds) for (n in c(10, 30, 80)) for (by in c(0, .5, 1.3)) {
  change <- function(n) { own <- rnorm(n); d <- answers(n, 3 + by / 2 + own, .6) - answers(n, 3 - by / 2 + own, .6); d[d != 0] }
  big <- change(1e6)
  r <- rank(abs(big))
  count(paste("same people twice", n), if (by == 0) 0 else sum(sign(big) * r) / sum(r), function() matched_ranks_ci(change(n)))
}
if ("groups" %in% kinds) for (n in c(10, 30, 80)) for (at in list(c(3, 3, 3), c(3, 3.3, 3.6), c(2.2, 3, 4))) {
  some <- function(n) answers(3 * n, rep(at, each = n))
  count(paste("three groups of", n), if (at[[3L]] == 3) 0 else rank_share(some(3e5), rep(1:3, each = 3e5)), function() {
    e <- rank_share(some(n), rep(1:3, each = n))
    partial_eta_ci(e / 2 / ((1 - e) / (3 * n - 3)), 2, 3 * n - 3)
  })
}
if ("order" %in% kinds) for (n in c(10, 30, 80)) for (at in list(c(3, 3, 3, 3), c(3, 3.2, 3.4, 3.6), c(2.2, 2.8, 3.4, 4.2), c(1.5, 2.5, 3.5, 4.5))) {
  some <- function(n) { own <- rnorm(n, 0, .8); ordered_ranks(vapply(at, function(m) answers(n, m + own, .8), numeric(n))) }
  count(paste("four times by ranks", n), if (at[[4L]] == 3) 0 else order_of(some(5e4)), function() { R <- some(n); kendall_w_ci(R, order_of(R)) })
}
if ("table" %in% kinds) for (n in c(40, 100, 300)) for (P in list(matrix(1, 2, 2), matrix(c(3, 2, 2, 3), 2), matrix(c(42, 8, 8, 42), 2), matrix(c(5, 15, 10, 70), 2), matrix(1, 3, 4), 1 + 2 * diag(4)[1:3, ], .2 + 4 * diag(4)[1:3, ])) {
  P <- P / sum(P)
  chi <- function(T) { E <- outer(rowSums(T), colSums(T)) / sum(T); sum((T - E)^2 / E) }
  most <- min(dim(P)) - 1
  count(paste("table", paste(dim(P), collapse = " x "), "with", n), sqrt(chi(P) / most), function() { T <- matrix(rmultinom(1L, n, P), nrow(P)); cramer_v_ci(chi(T), prod(dim(P) - 1), n * most) })
}
if ("times" %in% kinds) for (n in c(12, 30, 80)) for (spread in c("even", "uneven")) for (by in c(0, .4, 1.2)) {
  s <- c(.5, .7, 1.2, 2)
  L <- chol(if (spread == "even") diag(4) * .5 + .5 else outer(s, s) * .8^abs(outer(1:4, 1:4, "-")))
  parts <- function(X) {
    rest <- X - outer(rowMeans(X), colMeans(X), "+") + mean(X)
    C <- diag(4) - 1 / 4
    S <- C %*% cov(X) %*% C
    c(nrow(X) * sum((colMeans(X) - mean(X))^2), sum(rest^2), sum(diag(S))^2 / (3 * sum(S^2)))
  }
  some <- function(n) matrix(rnorm(n * 4), n) %*% L + rep(by * c(0, .3, .7, 1), each = n)
  big <- parts(some(2e5))
  count(paste("four times", n, spread, "spreads"), if (by == 0) 0 else big[[1L]] / sum(big[1:2]), function() { x <- parts(some(n)); partial_eta_ci(x[[1L]] / (x[[2L]] / (n - 1)), 3 * x[[3L]], 3 * (n - 1) * x[[3L]]) })
}
