# Reference values for the same people measured more than once, for the two people of one family and for raters.
# Read by reference.R and reference_files.R. `X` holds the complete rows, one column for each measurement.
# effectsize gives the effect sizes and their intervals, coin the exact chance of the signed ranks, psych the agreement.

two_of <- function(X, take = combn(names(X), 2)) lapply(seq_len(ncol(take)), function(i) list(row = paste(take[, i], collapse = "|"), a = X[[take[1, i]]], b = X[[take[2, i]]]))
own <- function(case, X) for (v in names(X)) put(case, "repeated_stats", v, n = nrow(X), mean = mean(X[[v]]), sd = sd(X[[v]]), se = sd(X[[v]]) / sqrt(nrow(X)))

two_times <- function(case, X) {
  own(case, X); two <- two_of(X)[[1]]; d <- two$a - two$b; w <- t.test(two$a, two$b, paired = TRUE); r <- cor.test(two$a, two$b)
  put(case, "paired_correlation", two$row, n = nrow(X), r = r$estimate[[1]], p = r$p.value)
  put(case, "paired_test", two$row, diff = w$estimate[[1]], sd = sd(d), se = w$stderr, df = w$parameter[[1]], t = w$statistic[[1]], p = w$p.value, ci_low = w$conf.int[1], ci_high = w$conf.int[2])
  z <- effectsize::cohens_d(two$a, two$b, paired = TRUE); put(case, "effect_size", "cohen_dz", value = z$Cohens_d); put_ends(case, "effect_size/cohen_dz/ci_", ends_of_d(w$statistic[[1]], w$parameter[[1]], 1 / sqrt(nrow(X))), z)
}

more_times <- function(case, X) {
  own(case, X); tests <- lapply(two_of(X), function(two) c(two, list(w = t.test(two$a, two$b, paired = TRUE)))); p <- vapply(tests, function(x) x$w$p.value, 0)
  for (i in seq_along(tests)) { w <- tests[[i]]$w; put(case, "repeated_pairs", tests[[i]]$row, diff = w$estimate[[1]], se = w$stderr, t = w$statistic[[1]], p = p[i], ci_low = w$conf.int[1], ci_high = w$conf.int[2], p_holm = p.adjust(p, "holm")[i], p_bonferroni = p.adjust(p, "bonferroni")[i]) }
  long <- data.frame(y = unlist(X, use.names = FALSE), time = factor(rep(names(X), each = nrow(X))), who = factor(rep(seq_len(nrow(X)), length(X))))
  a <- summary(aov(y ~ time + Error(who / time), long))[["Error: who:time"]][[1]]; put(case, "effect_size", "partial_eta_squared", value = a[1, 2] / sum(a[, 2])); put(case, "repeated_anova", "sphericity", f = a[1, 4], df1 = a[1, 1], df2 = a[2, 1], epsilon = 1, p = a[1, 5])
  # Greenhouse and Geisser's epsilon, from the spreads of differences that stand apart from each other.
  roots <- eigen(cov(as.matrix(X) %*% svd(contr.sum(length(X)))$u), only.values = TRUE)$values; e <- sum(roots)^2 / length(roots) / sum(roots^2); put_low_high(case, "effect_size", "partial_eta_squared", ends_of_eta(a[1, 4], e * a[1, 1], e * a[2, 1]))
}

# People without a change are left out, as Wilcoxon wrote and SPSS does.
moved_ranks <- function(a, b, exact) {
  d <- round(a - b, 9); d <- d[d != 0]; r <- rank(abs(d)); test <- coin::wilcoxsign_test(a ~ b, zero.method = "Wilcoxon", distribution = if (exact) "exact" else "asymptotic")
  list(up = r[d > 0], down = r[d < 0], z = -abs(as.numeric(coin::statistic(test))), p = as.numeric(coin::pvalue(test)), effect = effectsize::rank_biserial(d, mu = 0, ci = NULL)$r_rank_biserial, ends = ends_of_moved(d))
}
middles <- function(case, X) for (v in names(X)) put(case, "repeated_medians", v, n = nrow(X), median = median(X[[v]]), q1 = quantile(X[[v]], .25, type = 6)[[1]], q3 = quantile(X[[v]], .75, type = 6)[[1]])
two_times_by_ranks <- function(case, X) {
  middles(case, X); two <- two_of(X)[[1]]; w <- moved_ranks(two$a, two$b, FALSE); up <- length(w$up); down <- length(w$down); table <- paste0("signed_ranks@", two$row)
  put(case, table, "first_higher", n = up, sum_ranks = sum(w$up), mean_rank = if (up) mean(w$up) else NA); put(case, table, "second_higher", n = down, sum_ranks = sum(w$down), mean_rank = if (down) mean(w$down) else NA)
  put(case, table, "same_value", n = nrow(X) - up - down); put(case, table, "total", n = nrow(X))
  put(case, "wilcoxon", "wilcoxon", z = w$z, p = w$p, p_exact = if (up + down <= 50) moved_ranks(two$a, two$b, TRUE)$p else NA); put(case, "effect_size", "matched_rank_biserial", value = w$effect); put_low_high(case, "effect_size", "matched_rank_biserial", w$ends)
  put(case, "sign_test", "sign_test", n = up + down, p = binom.test(up, up + down)$p.value); if (up + down > 25) { z <- min(0, (min(up, down) + .5 - (up + down) / 2) / sqrt((up + down) / 4)); put(case, "sign_test", "sign_test", z = z, p_approx = 2 * pnorm(z)) }
}
# By hand: Dunn's comparisons on the average ranks.
more_times_by_ranks <- function(case, X) {
  middles(case, X); n <- nrow(X); k <- length(X); R <- t(apply(X, 1, rank)); for (v in names(X)) put(case, "repeated_medians", v, mean_rank = mean(R[, v]))
  w <- friedman.test(as.matrix(X)); put(case, "friedman", "friedman", chi2 = w$statistic[[1]], df = w$parameter[[1]], p = w$p.value); put(case, "effect_size", "kendall_w", value = effectsize::kendalls_w(as.matrix(X), ci = NULL, verbose = FALSE)$Kendalls_W); put_low_high(case, "effect_size", "kendall_w", ends_of_w(as.matrix(X)))
  two <- two_of(X); tests <- lapply(two, function(x) moved_ranks(x$a, x$b, n <= 50)); p <- vapply(tests, `[[`, 0, "p")
  z <- vapply(two, function(x) { v <- strsplit(x$row, "|", fixed = TRUE)[[1]]; (mean(R[, v[1]]) - mean(R[, v[2]])) / sqrt(k * (k + 1) / (6 * n)) }, 0); q <- 2 * pnorm(-abs(z))
  for (i in seq_along(two)) {
    put(case, "signed_rank_pairs", two[[i]]$row, z = tests[[i]]$z, p = p[i], p_holm = p.adjust(p, "holm")[i], rank_r = tests[[i]]$effect); put_low_high(case, "signed_rank_pairs", two[[i]]$row, tests[[i]]$ends, "effect")
    put(case, "friedman_dunn", two[[i]]$row, z = z[i], rank_diff = z[i] * sqrt(k * (k + 1) / (6 * n)), p = q[i], p_holm = p.adjust(q, "holm")[i], p_bonferroni = p.adjust(q, "bonferroni")[i])
  }
}

# By hand, same draws: the rows are drawn 5,000 times, and each time the squares are added up cell by cell.
icc_by_drawing <- function(case, table, X) {
  n <- nrow(X); k <- ncol(X); same_draws(20251225)
  one <- function(Y) {
    m <- mean(Y); b <- k * sum((rowMeans(Y) - m)^2) / (n - 1); j <- n * sum((colMeans(Y) - m)^2) / (k - 1); e <- (sum((Y - m)^2) - b * (n - 1) - j * (k - 1)) / ((n - 1) * (k - 1))
    if (b + e < 1e-12) c(NA, NA) else c((b - e) / (b + (k - 1) * e + k * (j - e) / n), (b - e) / (b + (k - 1) * e))
  }
  again <- vapply(1:5000, function(i) one(X[sample.int(n, replace = TRUE), , drop = FALSE]), c(0, 0))
  for (i in 1:2) { q <- quantile(again[i, ], c(.025, .975), type = 6, names = FALSE, na.rm = TRUE); kind <- c("exact", "alike")[i]
    put(case, table, paste0(kind, "_single"), boot_low = q[1], boot_high = q[2])
    # Spearman and Brown's formula turns the interval of one judge into that of their average.
    q <- k * q / (1 + (k - 1) * q); put(case, table, paste0(kind, "_average"), boot_low = q[1], boot_high = q[2]) }
}

raters <- function(case, X, tables = c("judge_stats", "icc", "judge_gap")) {
  for (v in names(X)) put(case, tables[1], v, n = nrow(X), mean = mean(X[[v]]), sd = sd(X[[v]]), min = min(X[[v]]), max = max(X[[v]]))
  a <- suppressMessages(psych::ICC(X, lmer = FALSE))$results; kinds <- c(exact_single = 2, alike_single = 3, exact_average = 5, alike_average = 6)
  for (i in names(kinds)) { l <- a[kinds[[i]], ]; put(case, tables[2], i, icc = l$ICC, ci_low = l$`lower bound`, ci_high = l$`upper bound`, f = l$F, df1 = l$df1, df2 = l$df2, p = l$p) }
  icc_by_drawing(case, tables[2], as.matrix(X))
  if (length(X) == 2) { two <- two_of(X)[[1]]; w <- t.test(two$a, two$b, paired = TRUE); s <- sd(two$a - two$b); put(case, tables[3], two$row, diff = w$estimate[[1]], ci_low = w$conf.int[1], ci_high = w$conf.int[2], sd = s, limit_low = w$estimate[[1]] + qnorm(.025) * s, limit_high = w$estimate[[1]] + qnorm(.975) * s) }
}
